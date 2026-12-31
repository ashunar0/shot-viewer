import { env } from "cloudflare:workers";
import { UnsecuredJWT, type JWTPayload } from "jose";
import { describe, expect, it } from "vitest";
import { buildApp } from "#/main";
import {
  accessToken,
  appWith,
  commitOf,
  forgedKey,
  hashOf,
  pullRequestClaims,
  pushClaims,
  request,
  uploaderToken,
} from "./fixtures";

const past = Math.floor(Date.now() / 1000) - 60;
const pages = ["/", "/runs.json", "/runs/1", "/runs/1/report.json", "/runs/1/image/after/a.png"];

describe("画面のログイン", () => {
  const statusOf = async (path: string, token?: string) =>
    (await request(path, { headers: token ? { "Cf-Access-Jwt-Assertion": token } : {} })).status;

  it.each(pages)("%s は、証明がなければ表示しない", async (path) => {
    expect(await statusOf(path)).toBe(401);
    expect(await statusOf(path, await accessToken())).not.toBe(401);
  });

  it.each([
    ["署名が違う", () => accessToken({ key: forgedKey })],
    ["期限が切れている", () => accessToken({ expiresAt: past })],
    ["別のアプリケーションの証明", () => accessToken({ audience: "other" })],
    ["別のチームの証明", () => accessToken({ issuer: "https://other.cloudflareaccess.com" })],
    ["サービストークンの証明", () => accessToken({}, { common_name: "ci" })],
    ["CI のトークン", () => uploaderToken()],
    ["署名がない", () => new UnsecuredJWT({ sub: "user", email: "a@example.com" }).encode()],
    ["JWT ではない", () => "abc"],
  ])("%s場合は拒否する", async (_, token) => {
    expect(await statusOf("/runs.json", await token())).toBe(401);
  });

  it("Cookie だけでは表示しない", async () => {
    const headers = { Cookie: `CF_Authorization=${await accessToken()}` };
    expect((await request("/runs.json", { headers })).status).toBe(401);
  });

  it.each([
    ["チーム", { teamDomain: "", audience: "access-aud" }],
    ["AUD", { teamDomain: "https://team.cloudflareaccess.com", audience: "" }],
  ])("%sが未設定なら、正しい証明があっても拒否する", async (_, access) => {
    for (const token of [await accessToken(), await accessToken({ audience: "" })]) {
      const headers = { "Cf-Access-Jwt-Assertion": token };
      const res = await appWith(access).request(
        "https://vrt.example.com/runs.json",
        { headers },
        env,
      );
      expect(res.status).toBe(401);
    }
  });
});

describe("CI の認証", () => {
  const statusOf = async (token?: string, method = "POST", path = "/api/runs") =>
    (
      await request(path, {
        method,
        headers: {
          "Content-Type": path.includes("images") ? "image/png" : "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: method === "GET" ? undefined : JSON.stringify({ images: [], commits: [] }),
      })
    ).status;

  it("許可したリポジトリの push と PR を受け付ける", async () => {
    expect(await statusOf(await uploaderToken())).toBe(200);
    expect(await statusOf(await uploaderToken(pullRequestClaims(1)))).toBe(200);
  });

  it("すべての API が、トークンを確認する", async () => {
    const hash = await hashOf("auth");
    const forged = await uploaderToken(pushClaims(), { key: forgedKey });
    for (const [method, path] of [
      ["POST", "/api/runs"],
      ["POST", "/api/runs/find-baseline"],
      ["POST", "/api/runs/1/finish"],
      ["PUT", `/api/images/${hash}`],
      ["GET", `/api/images/${hash}`],
    ] as const) {
      expect(await statusOf(undefined, method, path)).toBe(401);
      expect(await statusOf(forged, method, path)).toBe(401);
    }
  });

  it.each([
    ["期限が切れている", { expiresAt: past }],
    ["ほかのサーバーに宛てた", { audience: "https://other.example.com" }],
    ["発行元が違う", { issuer: "https://example.com" }],
  ])("%sトークンは拒否する", async (_, signing) => {
    expect(await statusOf(await uploaderToken(pushClaims(), signing))).toBe(401);
  });

  it("署名のないトークンと、Access の証明は拒否する", async () => {
    const unsigned = new UnsecuredJWT(pushClaims())
      .setIssuer("https://token.actions.githubusercontent.com")
      .setAudience("https://vrt.example.com")
      .setExpirationTime("5m")
      .encode();
    expect(await statusOf(unsigned)).toBe(401);
    expect(await statusOf(await accessToken())).toBe(401);
  });

  const commit = commitOf("a");
  it.each<[string, JWTPayload]>([
    ["許可していないリポジトリ", pushClaims(commit, "main", "9999")],
    [
      "名前だけが同じリポジトリ",
      { ...pushClaims(commit, "main", "9999"), repository: "owner/repo-1001" },
    ],
    ["pull_request_target", { ...pushClaims(), event_name: "pull_request_target" }],
    ["workflow_run", { ...pushClaims(), event_name: "workflow_run" }],
    ["タグの push", { ...pushClaims(), ref: "refs/tags/v1" }],
  ])("%sは拒否する", async (_, claims) => {
    expect(await statusOf(await uploaderToken(claims))).toBe(403);
  });
});

it("設定の初期値では、画面も送信もすべて拒否する", async () => {
  const app = buildApp();
  const origin = "https://vrt.example.com";
  for (const path of pages) {
    const headers = { "Cf-Access-Jwt-Assertion": await accessToken() };
    expect((await app.request(`${origin}${path}`, { headers }, env)).status).toBe(401);
  }
  const init = {
    method: "POST",
    headers: {
      Authorization: `Bearer ${new UnsecuredJWT(pushClaims()).encode()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ images: [] }),
  };
  expect((await app.request(`${origin}/api/runs`, init, env)).status).toBe(401);
});
