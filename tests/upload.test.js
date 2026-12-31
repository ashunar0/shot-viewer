import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { upload } from "../upload.mjs";

const hashOf = (body) => createHash("sha256").update(body).digest("hex");
const env = { GITHUB_ACTIONS: "true", GITHUB_REPOSITORY: "owner/repo", GITHUB_REF_NAME: "main", GITHUB_SHA: "abc" };

let root;
let server;
let address;
let received;
let saved;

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
    const reply = (status, json) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
    if (req.headers.authorization !== "Bearer secret") return reply(401, { error: {} });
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
    reply(200, { url: "https://example.com/runs/1" });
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
  const first = await upload(path, { server: address, token: "secret", env });

  expect(first).toEqual({ url: "https://example.com/runs/1", sent: 4, total: 4 });
  expect(received.input).toEqual({
    repository: "owner/repo",
    branch: "main",
    commit: "abc",
    images: [
      { kind: "changed", name: "a.png", before: hashOf("before a"), after: hashOf("after a") },
      { kind: "added", name: "added.png", after: hashOf("added") },
      { kind: "deleted", name: "deleted.png", before: hashOf("deleted") },
      { kind: "passed", name: "passed.png", after: hashOf("before a") },
    ],
  });
  expect(saved.get(hashOf("added"))).toEqual({ body: "added", type: "image/png" });

  received = [];
  expect((await upload(path, { server: address, token: "secret", env })).sent).toBe(0);
  expect(received.filter((line) => line.startsWith("PUT"))).toEqual([]);
});

test("認証できない場合と、接続できない場合は、エラーにする", async () => {
  const path = await writeReport("reg.json", items);
  await expect(upload(path, { server: address, token: "wrong", env })).rejects.toThrow("認証できません");
  await expect(upload(path, { server: "http://127.0.0.1:1", token: "secret", env })).rejects.toThrow("接続できません");
});

test("画像がない場合と、フォルダの外を指す場合は、何も送らない", async () => {
  await writeFile(join(root, "outside.png"), "outside");
  for (const name of ["missing.png", "../outside.png"]) {
    const path = await writeReport("invalid.json", { failedItems: [name] });
    await expect(upload(path, { server: address, token: "secret", env })).rejects.toThrow(`画像がありません: ${name}`);
  }
  expect(received).toEqual([]);
});
