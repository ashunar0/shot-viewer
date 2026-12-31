import { execFile } from "node:child_process";
import { promisify } from "node:util";

const ATTEMPTS = 3;
const EXPIRY_MARGIN_MS = 60_000;

/** cloud/ の Worker を呼び出す。認証には、GitHub Actions の OIDC トークンを使う */
export function createClient({ server, env, cwd }) {
  const { origin } = new URL(server);
  let token;
  const readToken = async () => {
    // 画像の送信に時間がかかると期限が切れるので、残りが少なければ取得し直す
    if (!token || token.expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
      token = env.GITHUB_ACTIONS ? await requestToken(env, origin) : await localToken(cwd);
    }
    return token.value;
  };

  const call = async (method, path, { type, body } = {}) => {
    const headers = { Authorization: `Bearer ${await readToken()}`, ...(type && { "Content-Type": type }) };
    const response = await fetchWithRetry(new URL(path, origin), { method, headers, body });
    if (response.ok) return response;
    const { error } = await response.json().catch(() => ({}));
    const message =
      response.status === 401
        ? `認証できません。${env.GITHUB_ACTIONS ? "--server の URL が正しいか確認してください" : "手元からの送信は、手元で起動したサーバーだけが受け付けます"}`
        : `${origin} でエラーが発生しました（${method} ${path}: ${response.status} ${error?.message ?? ""}）`;
    throw Object.assign(new Error(message), { code: error?.code });
  };
  return {
    urlOf: (path) => new URL(path, origin).href,
    postJson: async (path, body) =>
      (await call("POST", path, { type: "application/json", body: JSON.stringify(body) })).json(),
    putImage: (hash, type, body) => call("PUT", `/api/images/${hash}`, { type, body }),
    getImage: async (hash) => Buffer.from(await (await call("GET", `/api/images/${hash}`)).arrayBuffer()),
  };
}

/** 接続できない場合と、サーバーのエラーの場合は、間を空けてやり直す */
export async function fetchWithRetry(url, init) {
  for (let attempt = 1; ; attempt++) {
    const result = await fetch(url, init).catch((error) => error);
    const isFailed = result instanceof Error || result.status >= 500;
    if (!isFailed || (attempt === ATTEMPTS && !(result instanceof Error))) return result;
    if (attempt === ATTEMPTS) {
      const { cause } = result;
      throw new Error(`${url.origin} に接続できません: ${cause?.message || cause?.code || result.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 300));
  }
}

async function requestToken(env, audience) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL) {
    throw new Error("OIDC トークンを取得できません。ワークフローの permissions に id-token: write を追加してください");
  }
  const url = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set("audience", audience);
  const response = await fetchWithRetry(url, {
    headers: { Authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
  });
  if (!response.ok) throw new Error(`OIDC トークンを取得できません（${response.status}）`);
  const { value } = await response.json();
  const { exp } = JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString());
  return { value, expiresAt: exp * 1000 };
}

/** 手元で起動したサーバーに送るための、署名のないトークン。中身は git から読む */
async function localToken(cwd) {
  const [origin, branch, commit] = await Promise.all([
    git(cwd, "remote", "get-url", "origin"),
    git(cwd, "branch", "--show-current"),
    git(cwd, "rev-parse", "HEAD"),
  ].map((result) => result.catch(() => "")));
  const claims = {
    event_name: "push",
    ref: `refs/heads/${branch || "-"}`,
    repository: origin.match(/([^/:]+\/[^/]+?)(\.git)?$/)?.[1] ?? "-",
    repository_id: "0",
    sha: commit || "0".repeat(40),
  };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return { value: `${encode({ alg: "none" })}.${encode(claims)}.`, expiresAt: Infinity };
}

export async function git(cwd, ...args) {
  const { stdout } = await promisify(execFile)("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout.trim();
}

/** 同時に実行する数を抑えて、すべての要素を処理する */
export async function mapLimit(items, run) {
  const results = [];
  const queue = items.entries();
  const work = async () => {
    for (const [index, item] of queue) results[index] = await run(item);
  };
  await Promise.all(Array.from({ length: 8 }, work));
  return results;
}
