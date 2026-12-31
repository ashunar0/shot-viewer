import { env } from "cloudflare:workers";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import type { z } from "zod";
import { makeSessionUser } from "#/auth";
import { repositoriesSchema, type repositorySchema } from "#/domains/run/rules";
import { buildApp, makeDeps } from "#/main";

export const ORIGIN = "https://vrt.example.com";
const TEAM_DOMAIN = "https://team.cloudflareaccess.com";
const AUDIENCE = "access-aud";
export const REPOSITORY_ID = "1001";
export const OTHER_REPOSITORY_ID = "1002";

const pair = await generateKeyPair("RS256");
/** 同じ kid を名乗る、別の鍵 */
export const forgedKey = (await generateKeyPair("RS256")).privateKey;
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(pair.publicKey)), kid: "test", alg: "RS256" }],
});

type Signing = { key?: CryptoKey; issuer?: string; audience?: string; expiresAt?: number };
const sign = (claims: JWTPayload, { key, issuer, audience, expiresAt }: Signing) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(issuer ?? "")
    .setAudience(audience ?? "")
    .setExpirationTime(expiresAt ?? Math.floor(Date.now() / 1000) + 300)
    .sign(key ?? pair.privateKey);

export const commitOf = (character: string) => character.repeat(40);

export const pushClaims = (commit = commitOf("a"), branch = "main", id = REPOSITORY_ID) => ({
  event_name: "push",
  ref: `refs/heads/${branch}`,
  repository: `owner/repo-${id}`,
  repository_id: id,
  sha: commit,
});
export const pullRequestClaims = (number: number) => ({
  ...pushClaims(commitOf("e")),
  event_name: "pull_request",
  ref: `refs/pull/${number}/merge`,
  head_ref: "feature",
});

export const uploaderToken = (claims: JWTPayload = pushClaims(), signing: Signing = {}) =>
  sign(claims, {
    issuer: "https://token.actions.githubusercontent.com",
    audience: ORIGIN,
    ...signing,
  });
export const accessToken = (
  signing: Signing = {},
  claims: JWTPayload = { email: "a@example.com" },
) => sign({ sub: "user", ...claims }, { issuer: TEAM_DOMAIN, audience: AUDIENCE, ...signing });

type Deps = ReturnType<typeof makeDeps>;
/** 送信を許可したリポジトリ。方針は、渡した項目だけを変える */
export const repositoriesWith = (policy: Omit<z.input<typeof repositorySchema>, "id"> = {}) =>
  repositoriesSchema.parse([REPOSITORY_ID, OTHER_REPOSITORY_ID].map((id) => ({ id, ...policy })));

export const appWith = (
  access = { teamDomain: TEAM_DOMAIN, audience: AUDIENCE },
  now?: Date,
  deps: Partial<Deps> = {},
) =>
  buildApp(
    (environment) => ({
      ...makeDeps(environment),
      sessionUser: makeSessionUser({ ...access, keys, isLocal: false }),
      githubKeys: keys,
      repositories: repositoriesWith(),
      ...deps,
    }),
    now && (() => now),
  );

export const request = (path: string, init: RequestInit = {}, now?: Date, deps?: Partial<Deps>) =>
  appWith(undefined, now, deps).request(`${ORIGIN}${path}`, init, { ...env, APP_URL: ORIGIN });

/** ログインした人として、画面を開く */
export const open = async (path: string, deps?: Partial<Deps>) =>
  request(path, { headers: { "Cf-Access-Jwt-Assertion": await accessToken() } }, undefined, deps);

type Operator = { email?: string; now?: Date; deps?: Partial<Deps>; headers?: HeadersInit };

/** ログインした人として、画面から操作する */
export const operate = async (
  method: "PUT" | "POST",
  path: string,
  body: unknown,
  { email = "a@example.com", now, deps, headers }: Operator = {},
) =>
  request(
    path,
    {
      method,
      headers: headers ?? {
        "Cf-Access-Jwt-Assertion": await accessToken({}, { email }),
        Origin: ORIGIN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    now,
    deps,
  );

type Sender = {
  claims?: JWTPayload;
  /** PR の最後のコミット */
  headCommit?: string;
  now?: Date;
  deps?: Partial<Deps>;
};

/** CI として、送信用の API を呼び出す */
export const send = async (path: string, body: unknown = {}, { claims, now, deps }: Sender = {}) =>
  request(
    path,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${await uploaderToken(claims)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    now,
    deps,
  );

export const hashOf = async (content: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const sendImage = async (
  content: string,
  { hash, type = "image/png", now }: { hash?: string; type?: string; now?: Date } = {},
) =>
  request(
    `/api/images/${hash ?? (await hashOf(content))}`,
    {
      method: "PUT",
      headers: { Authorization: `Bearer ${await uploaderToken()}`, "Content-Type": type },
      body: content,
    },
    now,
  );

/** 名前と内容の組を「追加」として送り、完了した実行の ID を返す */
export const uploadRun = async (images: Record<string, string>, sender: Sender = {}) => {
  const input = await Promise.all(
    Object.entries(images).map(async ([name, content]) => ({
      kind: "added",
      name,
      after: await hashOf(content),
    })),
  );
  const { id, missing } = await (
    await send("/api/runs", { images: input, headCommit: sender.headCommit }, sender)
  ).json<{ id: string; missing: string[] }>();
  for (const content of new Set(Object.values(images))) {
    if (missing.includes(await hashOf(content))) await sendImage(content, { now: sender.now });
  }
  const finished = await send(`/api/runs/${id}/finish`, {}, sender);
  if (!finished.ok) throw new Error(await finished.text());
  return id;
};
