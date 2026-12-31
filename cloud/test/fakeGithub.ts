import { exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import { makeGithub } from "#/lib/github";

// テストのたびに生成する鍵。保存しない
const pair = await generateKeyPair("RS256", { extractable: true });
const privateKey = await exportPKCS8(pair.privateKey);
const CLIENT_ID = "test-client";
const TOKEN = "installation-token";

type Status = { commit: string; state: string; context: string; description: string; url: string };
type MergedPull = { number: number; branch?: string; repositoryId?: number; isOpen?: boolean };

/** GitHub の代わり。届いた内容を記録し、権限の限定と署名も確認する */
export const fakeGithub = () => {
  const statuses: Status[] = [];
  const requests: string[] = [];
  const heads = new Map<number, string>();
  const merged = new Map<string, MergedPull[]>();
  const state = {
    /** この文字列を含むパスを、エラーにする */
    failing: undefined as string | undefined,
    /** 状態を受け取ったあと、応答を返す前に実行する */
    onStatus: undefined as (() => Promise<unknown>) | undefined,
  };

  const reply = async (path: string, token: string, body: unknown): Promise<unknown> => {
    if (path.endsWith("/installation") || path.startsWith("/app/")) {
      const { payload } = await jwtVerify(token, pair.publicKey, { issuer: CLIENT_ID });
      if (payload.exp! - payload.iat! > 600) throw new Error("JWT の期限が長すぎます");
    } else if (token !== TOKEN) {
      throw new Error(`トークンが違います: ${path}`);
    }
    if (path.endsWith("/installation")) return { id: 77 };
    if (path === "/app/installations/77/access_tokens") {
      requests.push(`token ${JSON.stringify(body)}`);
      return { token: TOKEN };
    }
    const [, , , , kind, id = "", rest] = path.split("/");
    if (kind === "pulls") return { head: { sha: heads.get(Number(id)) ?? "f".repeat(40) } };
    if (kind === "commits" && rest === "pulls") {
      return (merged.get(id) ?? []).map(({ number, branch = "main", repositoryId, isOpen }) => ({
        number,
        merged_at: isOpen ? null : "2027-01-01T00:00:00Z",
        base: { ref: branch, repo: { id: repositoryId ?? 1001 } },
      }));
    }
    if (kind === "statuses") {
      const { target_url: url, ...status } = body as { target_url: string } & Status;
      statuses.push({ ...status, commit: id, url });
      const run = state.onStatus;
      state.onStatus = undefined;
      await run?.();
      return {};
    }
    throw new Error(`想定していないリクエスト: ${path}`);
  };

  const send: typeof fetch = async (input, init) => {
    const { pathname, origin } = new URL(input as string);
    if (origin !== "https://api.github.com") throw new Error(origin);
    const headers = new Headers(init?.headers);
    if (!headers.get("User-Agent")) return new Response("", { status: 403 });
    requests.push(`${init?.method} ${pathname}`);
    if (state.failing && pathname.includes(state.failing)) return new Response("", { status: 500 });
    const token = headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    return Response.json(await reply(pathname, token, body));
  };
  return {
    statuses,
    requests,
    heads,
    merged,
    state,
    /** 本番と同じように、リクエストごとに作る */
    create: () => makeGithub({ clientId: CLIENT_ID, privateKey, fetch: send }),
  };
};
