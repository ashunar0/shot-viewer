import { createRemoteJWKSet, decodeJwt, type JWTVerifyGetKey } from "jose";
import { err, guard, Unauthorized } from "hono-kit";
import { SourceNotAllowed, toSource } from "#/domains/run/rules";
import { verifyJwt } from "#/lib/jwt";

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
export const githubKeys: JWTVerifyGetKey = createRemoteJWKSet(
  new URL(`${GITHUB_ISSUER}/.well-known/jwks`),
);

/** Access の公開鍵。チームが未設定なら undefined */
export const accessKeysOf = (teamDomain: string): JWTVerifyGetKey | undefined =>
  URL.canParse(teamDomain)
    ? createRemoteJWKSet(new URL("/cdn-cgi/access/certs", teamDomain))
    : undefined;

type AccessSettings = {
  teamDomain: string;
  audience: string;
  keys: JWTVerifyGetKey | undefined;
  isLocal: boolean;
};
type User = { id: string; name: string; email: string };

/** 画面を開いている人。Cloudflare Access を通った証明を確認する。requireAuth から呼ばれる */
export const makeSessionUser =
  ({ teamDomain, audience, keys, isLocal }: AccessSettings) =>
  async (headers: Headers): Promise<User | null> => {
    if (isLocal) return { id: "local", name: "local", email: "local@localhost" };
    const token = headers.get("Cf-Access-Jwt-Assertion");
    if (!token || !keys || !URL.canParse(teamDomain)) return null;
    const claims = await verifyJwt(token, keys, { issuer: new URL(teamDomain).origin, audience });
    // サービストークンには email がない。画面は人だけが開く
    if (!claims?.sub || typeof claims.email !== "string") return null;
    return { id: claims.sub, name: claims.email, email: claims.email };
  };

/** 結果の送信元（CI）の認証。GitHub Actions の OIDC トークンを確認し、中身を c.var.source に入れる */
export const requireUploader = guard({ 401: Unauthorized, 403: SourceNotAllowed }, async (c) => {
  const { isLocal, githubKeys: keys, repositories } = c.var.deps;
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return err(Unauthorized.code);
  const claims = isLocal
    ? decodeWithoutVerifying(token)
    : // ほかのサーバーに宛てたトークンを使い回されないように、宛先をこのサーバーの URL に限る
      await verifyJwt(token, keys, { issuer: GITHUB_ISSUER, audience: new URL(c.req.url).origin });
  if (!claims) return err(Unauthorized.code);
  const source = toSource(claims, isLocal ? "any" : repositories);
  if (!source) return err(SourceNotAllowed.code);
  return { source };
});

/** 手元の開発だけで使う */
const decodeWithoutVerifying = (token: string) => {
  try {
    return decodeJwt(token);
  } catch {
    return null;
  }
};
