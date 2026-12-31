import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createViewer } from "../server.mjs";

const cli = join(import.meta.dirname, "../cli.mjs");
let root;
const write = (name, body) => {
  writeFileSync(join(root, name), body);
  return join(root, name);
};
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 10_000, env: { ...process.env, GITHUB_ACTIONS: "" } });

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "shot-viewer-"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("--help で使い方を表示する", () => {
  const { status, stdout } = run("--help");
  expect(status).toBe(0);
  expect(stdout).toContain("--port");
});

test.each([
  ["パスがない", [], "reg.json のパスを指定してください"],
  ["パスが 2 つある", ["a.json", "b.json"], "1 つだけ"],
  ["ポートが数字ではない", ["a.json", "--port", "abc"], "1〜65535"],
  ["ポートが大きすぎる", ["a.json", "--port", "70000"], "1〜65535"],
  ["ポートの番号がない", ["a.json", "--port"], "--help"],
  ["知らないオプションがある", ["a.json", "--prot", "1"], "--help"],
  ["送信先がない", ["upload", "a.json"], "--server"],
  ["ci の送信先がない", ["ci", "shots"], "--server"],
  ["ci を手元で実行した", ["ci", "shots", "--server", "http://127.0.0.1:1"], "GitHub Actions で"],
  ["しきい値が数字ではない", ["ci", "shots", "--server", "http://127.0.0.1:1", "--threshold-pixel", "a"], "0 以上の数"],
])("%s場合は、1 行のエラーで終了する", (_, args, message) => {
  const { status, stderr } = run(...args);
  expect(status).toBe(1);
  expect(stderr).toContain(message);
  expect(stderr.trim().split("\n")).toHaveLength(1);
});

test("reg.json がない、または形が違う場合は、エラーにする", async () => {
  const dist = root;
  write("index.html", "");
  const open = (path) => createViewer(path, { dist });
  await expect(open(join(root, "none.json"))).rejects.toThrow("見つかりません");
  await expect(open(root)).rejects.toThrow("フォルダです");
  await expect(open(write("broken.json", "{"))).rejects.toThrow("比較結果ではありません");
  await expect(open(write("other.json", '{"name":"a"}'))).rejects.toThrow("比較結果ではありません");
  await expect(
    open(write("items.json", '{"expectedDir":"a","actualDir":"b","failedItems":[1]}')),
  ).rejects.toThrow("比較結果ではありません");
});
