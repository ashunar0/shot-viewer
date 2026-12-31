import { importPKCS8, SignJWT } from "jose";
import { err, ok } from "hono-kit/result";
import type { Failure } from "hono-kit";

const API_URL = "https://api.github.com";
const TIMEOUT_MS = 10_000;

type AppSettings = { clientId: string; privateKey: string; fetch?: typeof fetch };
/** id はトークンの範囲の限定に、name（owner/repo）は URL に使う */
export type GithubRepository = { id: string; name: string };
export type CommitState = "success" | "failure" | "pending";
type CommitStatus = {
  state: CommitState;
  context: string;
  description: string;
  target_url: string;
};

export const GithubUnavailable = {
  code: "GITHUB_UNAVAILABLE",
  message: "GitHub に反映できませんでした",
} as const satisfies Failure;

/** GitHub App として API を呼び出す。リクエストごとに作り、トークンはその間だけ使い回す */
export const makeGithub = ({ clientId, privateKey, fetch: send = fetch }: AppSettings) => {
  const request = async (path: string, token: string, body?: unknown): Promise<unknown> => {
    const response = await send(`${API_URL}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        // User-Agent がないと、GitHub は拒否する
        "User-Agent": "shot-viewer",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return response.json();
    await response.body?.cancel();
    throw new Error(`${path}: ${response.status}`);
  };

  const issueToken = async ({ id, name }: GithubRepository) => {
    const key = await importPKCS8(privateKey, "RS256");
    const jwt = await new SignJWT()
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(clientId)
      // GitHub との時計のずれを見込む
      .setIssuedAt("-60s")
      .setExpirationTime("5m")
      .sign(key);
    const installation = (await request(`/repos/${name}/installation`, jwt)) as { id: number };
    const { token } = (await request(`/app/installations/${installation.id}/access_tokens`, jwt, {
      repository_ids: [Number(id)],
      permissions: { statuses: "write", pull_requests: "read" },
    })) as { token: string };
    return token;
  };
  const tokens = new Map<string, Promise<string>>();
  const call = async (repository: GithubRepository, path: string, body?: unknown) => {
    const token = tokens.get(repository.id) ?? issueToken(repository);
    tokens.set(repository.id, token);
    return request(`/repos/${repository.name}${path}`, await token, body);
  };

  /** 通信の失敗と、GitHub のエラーを、戻り値にする。鍵とトークンは記録しない */
  const attempt = async <T>(run: () => Promise<T>) => {
    try {
      return ok(await run());
    } catch (error) {
      console.error(JSON.stringify({ kind: "github-failed", reason: String(error) }));
      return err(GithubUnavailable.code);
    }
  };

  return {
    /** PR の最後のコミット */
    findPullRequestHead: (repository: GithubRepository, number: number) =>
      attempt(async () => {
        const pull = (await call(repository, `/pulls/${number}`)) as { head: { sha: string } };
        return pull.head.sha;
      }),
    /** コミットを branch に取り込んだ PR の番号。なければ null */
    findMergedPullRequest: (repository: GithubRepository, commit: string, branch: string) =>
      attempt(async () => {
        const pulls = (await call(repository, `/commits/${commit}/pulls`)) as {
          number: number;
          merged_at: string | null;
          base: { ref: string; repo: { id: number } };
        }[];
        const merged = pulls.find(
          ({ merged_at, base }) =>
            merged_at !== null && base.ref === branch && String(base.repo.id) === repository.id,
        );
        return merged?.number ?? null;
      }),
    createCommitStatus: (repository: GithubRepository, commit: string, status: CommitStatus) =>
      attempt(() => call(repository, `/statuses/${commit}`, status)),
  };
};
export type Github = ReturnType<typeof makeGithub>;
