import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createClient } from "../client.mjs";
import { upload } from "../upload.mjs";

const hashOf = (body) => createHash("sha256").update(body).digest("hex");
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** OIDC トークンの代わり。宛先と期限だけを入れる */
const tokenOf = (aud, exp) => `${encode({ alg: "RS256" })}.${encode({ aud, exp })}.x`;

let root;
let server;
let address;
let received;
let saved;
let tokenRequests;
let tokenSeconds;
let finishFailures;

// 受け取った画像を覚えておく、送信先の代わりのサーバー
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "shot-viewer-"));
  for (const dir of ["before", "after"]) await mkdir(join(root, dir));
  const files = {
    "before/a.png": "before a",
    "after/a.png": "after a",
    "after/added.png": "added",
    "before/deleted.png": "deleted",
    "before/passed.png": "before a",
    "after/passed.png": "わずかに違う",
  };
  for (const [path, body] of Object.entries(files)) await writeFile(join(root, path), body);
  server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, address);
    const reply = (status, json) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
    if (url.pathname === "/token") {
      tokenRequests.push(req.headers.authorization);
      return reply(200, { value: tokenOf(url.searchParams.get("audience"), Date.now() / 1000 + tokenSeconds) });
    }
    const [, claims] = (req.headers.authorization ?? "").split(".");
    if (JSON.parse(Buffer.from(claims, "base64url")).aud !== address) return reply(401, { error: {} });
    received.push(`${req.method} ${req.url.split("/").slice(0, 3).join("/")}`);
    if (req.url === "/api/runs") {
      received.input = JSON.parse(body);
      const hashes = received.input.images.flatMap(({ before, after }) => [before, after]).filter(Boolean);
      return reply(200, { id: "1", missing: [...new Set(hashes)].filter((hash) => !saved.has(hash)) });
    }
    if (req.method === "PUT") {
      saved.set(req.url.split("/").at(-1), { body, type: req.headers["content-type"] });
      return reply(200, { ok: true });
    }
    if (finishFailures-- > 0) return reply(502, { error: { code: "GITHUB_UNAVAILABLE", message: "" } });
    reply(200, { ok: true, githubStatus: "synced" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  server?.close();
  await rm(root, { recursive: true, force: true });
});

beforeEach(() => {
  received = [];
  saved = new Map();
  tokenRequests = [];
  tokenSeconds = 300;
  finishFailures = 0;
});

const clientFor = (server, env = {}) =>
  createClient({
    server,
    cwd: root,
    env: {
      GITHUB_ACTIONS: "true",
      ACTIONS_ID_TOKEN_REQUEST_URL: `${address}/token?api-version=2`,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request",
      ...env,
    },
  });

const writeReport = async (name, items) => {
  await writeFile(join(root, name), JSON.stringify({ expectedDir: "before", actualDir: "after", ...items }));
  return join(root, name);
};
const items = {
  failedItems: ["a.png"],
  newItems: ["added.png"],
  deletedItems: ["deleted.png"],
  passedItems: ["passed.png"],
};

test("一覧を送り、サーバーにない画像だけを 1 回ずつ送る", async () => {
  const path = await writeReport("reg.json", items);
  const first = await upload(path, clientFor(address));

  expect(first).toEqual({ url: `${address}/runs/1`, githubStatus: "synced", sent: 4, total: 4, diffCount: 3 });
  expect(received.input).toEqual({
    images: [
      { kind: "changed", name: "a.png", before: hashOf("before a"), after: hashOf("after a") },
      { kind: "added", name: "added.png", after: hashOf("added") },
      { kind: "deleted", name: "deleted.png", before: hashOf("deleted") },
      { kind: "passed", name: "passed.png", after: hashOf("before a") },
    ],
  });
  expect(saved.get(hashOf("added"))).toEqual({ body: "added", type: "image/png" });

  received = [];
  expect((await upload(path, clientFor(address))).sent).toBe(0);
  expect(received.filter((line) => line.startsWith("PUT"))).toEqual([]);
});

test("以前の画像に置き換えた画像は、以前の画像のハッシュと内容を送る", async () => {
  const path = await writeReport("reg.json", items);
  await writeFile(join(root, "previous.png"), "以前の画像");
  await upload(path, clientFor(address), { replacements: new Map([["a.png", join(root, "previous.png")]]) });

  expect(received.input.images[0]).toEqual({
    kind: "changed", name: "a.png", before: hashOf("before a"), after: hashOf("以前の画像"),
  });
  expect(saved.get(hashOf("以前の画像")).body).toBe("以前の画像");
  expect(saved.has(hashOf("after a"))).toBe(false);
});

test("認証できない場合と、接続できない場合は、エラーにする", async () => {
  const path = await writeReport("reg.json", items);
  // 宛先が違うトークン
  const other = address.replace("127.0.0.1", "localhost");
  await expect(upload(path, clientFor(other))).rejects.toThrow("認証できません");
  await expect(upload(path, clientFor("http://127.0.0.1:1"))).rejects.toThrow("接続できません");
  const env = { ACTIONS_ID_TOKEN_REQUEST_URL: undefined };
  await expect(upload(path, clientFor(address, env))).rejects.toThrow("id-token: write");
});

test("GitHub への反映だけが失敗したら、やり直す。それでも失敗したら、結果の URL を示してエラーにする", async () => {
  const path = await writeReport("reg.json", items);
  finishFailures = 2;
  expect((await upload(path, clientFor(address))).githubStatus).toBe("synced");
  expect(received.filter((line) => line === "POST /api/runs")).toHaveLength(4); // 開始 1 回と、完了 3 回

  finishFailures = 3;
  await expect(upload(path, clientFor(address))).rejects.toThrow(`画面から再送信できます: ${address}/runs/1`);
});

test("OIDC トークンは使い回し、期限が近ければ取得し直す", async () => {
  const path = await writeReport("reg.json", items);
  await upload(path, clientFor(address));
  expect(tokenRequests).toEqual(["Bearer request"]);

  tokenSeconds = 30;
  await upload(path, clientFor(address));
  expect(tokenRequests.length).toBeGreaterThan(2);
});

test("画像がない場合と、フォルダの外を指す場合は、何も送らない", async () => {
  await writeFile(join(root, "outside.png"), "outside");
  for (const name of ["missing.png", "../outside.png"]) {
    const path = await writeReport("invalid.json", { failedItems: [name] });
    await expect(upload(path, clientFor(address))).rejects.toThrow(`画像がありません: ${name}`);
  }
  expect(received).toEqual([]);
});
