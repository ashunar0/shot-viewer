import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createViewer } from "../server.mjs";

let root;
let server;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "shot-viewer-"));
  for (const dir of ["dist/assets", "shots/before", "shots/after/sub", "outside", "shots/after-old"]) {
    await mkdir(join(root, dir), { recursive: true });
  }
  const files = {
    "dist/index.html": "page",
    "dist/assets/index.js": "script",
    "dist/third-party-licenses.md": "licenses",
    "shots/before/changed.png": "before",
    "shots/before/deleted.png": "deleted",
    "shots/before/added.png": "old added",
    "shots/after/changed.png": "after",
    "shots/after/added.png": "added",
    "shots/after/sub/日本語 100% #1.png": "sub",
    "shots/after/passed.png": "passed",
    "shots/after/notes.txt": "notes",
    "shots/after-old/secret.png": "secret",
    "outside/secret.png": "secret",
    "secret.png": "secret",
  };
  for (const [path, body] of Object.entries(files)) await writeFile(join(root, path), body);
  await symlink(join(root, "secret.png"), join(root, "shots/after/link.png"));
  await symlink(join(root, "outside"), join(root, "shots/after/linked-dir"));
  await symlink(join(root, "shots/after/added.png"), join(root, "shots/after/link-inside.png"));
  await writeFile(
    join(root, "shots/reg.json"),
    JSON.stringify({
      failedItems: ["changed.png", "sub/日本語 100% #1.png", "notes.txt", "../../secret.png", "../after-old/secret.png", join(root, "secret.png")],
      newItems: ["added.png", "link.png", "linked-dir/secret.png", "link-inside.png", "missing.png"],
      deletedItems: ["deleted.png"],
      passedItems: ["passed.png"],
      expectedDir: "before",
      actualDir: "after",
    }),
  );
  server = await createViewer(join(root, "shots/reg.json"), { dist: join(root, "dist") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterAll(async () => {
  server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

// fetch は ".." を取り除いてから送るので、書いたとおりのパスを送れる request を使う
const get = (path, headers = {}) =>
  new Promise((resolve, reject) => {
    request({ host: "127.0.0.1", port: server.address().port, path, headers }, async (res) => {
      let body = "";
      for await (const chunk of res) body += chunk;
      resolve({ status: res.statusCode, type: res.headers["content-type"], body });
    })
      .on("error", reject)
      .end();
  });
const image = (side, name) => `/image/${side}/${encodeURIComponent(name)}`;

test.each([
  ["/", "text/html; charset=utf-8", "page"],
  ["/?image=a.png", "text/html; charset=utf-8", "page"],
  ["/assets/index.js", "text/javascript; charset=utf-8", "script"],
  [image("before", "changed.png"), "image/png", "before"],
  [image("after", "changed.png"), "image/png", "after"],
  [image("after", "added.png"), "image/png", "added"],
  [image("before", "deleted.png"), "image/png", "deleted"],
  [image("after", "sub/日本語 100% #1.png"), "image/png", "sub"],
  [image("after", "link-inside.png"), "image/png", "added"],
])("%s を配信する", async (path, type, body) => {
  expect(await get(path)).toEqual({ status: 200, type, body });
});

test.each([
  ["JSON に載っていない画像", image("after", "unlisted.png")],
  ["差分のない画像", image("after", "passed.png")],
  ["追加された画像の、変更前", image("before", "added.png")],
  ["画像ではないファイル", image("after", "notes.txt")],
  ["存在しない画像", image("after", "missing.png")],
  ["画面のファイル以外", "/reg.json"],
  ["画面のフォルダの外", "/../secret.png"],
  ["画面のフォルダの外（エンコード）", "/%2e%2e%2fsecret.png"],
  ["JSON に .. で書かれた画像", image("after", "../../secret.png")],
  ["JSON に .. で書かれた画像（エンコードしない）", "/image/after/../../secret.png"],
  ["名前が似ている隣のフォルダ", image("after", "../after-old/secret.png")],
  ["フォルダの外を指すシンボリックリンク", image("after", "link.png")],
  ["フォルダの外を指すフォルダのシンボリックリンク", image("after", "linked-dir/secret.png")],
  ["正しくないエンコード", "/image/after/%E0%A4%A"],
])("%s は配信しない", async (_, path) => {
  expect(await get(path)).toEqual({ status: 404, type: "text/plain", body: "Not Found" });
});

test("JSON に絶対パスで書かれた画像は配信しない", async () => {
  expect((await get(image("after", join(root, "secret.png")))).status).toBe(404);
});

test("ほかのホスト名でのアクセスを拒否する", async () => {
  expect((await get("/report.json", { Host: "example.com" })).status).toBe(403);
});

test("画像のフォルダのパスは、画面に渡さない", async () => {
  const report = JSON.parse((await get("/report.json")).body);
  expect(Object.keys(report).sort()).toEqual(["added", "changed", "deleted", "passed", "passedCount"]);
});
