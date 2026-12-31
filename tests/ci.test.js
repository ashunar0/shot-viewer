import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listBaselineCommits } from "../ci.mjs";

let root;
let cwd;
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const commits = {};
const commit = (name) => {
  git("commit", "--allow-empty", "-m", name);
  commits[name] = git("rev-parse", "HEAD");
};

// main: m1 - m2 - m3 - m4。feature は m2 から分岐し、f1 - f2
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "shot-viewer-"));
  cwd = root;
  git("init", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "test");
  commit("m1");
  commit("m2");
  git("checkout", "-b", "feature");
  commit("f1");
  commit("f2");
  git("checkout", "main");
  commit("m3");
  git("update-ref", "refs/remotes/origin/main", "main");
  commit("m4");
});

afterAll(() => rm(root, { recursive: true, force: true }));

const list = async (env, event = {}) => {
  const names = Object.fromEntries(Object.entries(commits).map(([name, hash]) => [hash, name]));
  return (await listBaselineCommits({ env, event, cwd })).map((hash) => names[hash]);
};
const push = { GITHUB_EVENT_NAME: "push" };
const pullRequest = { GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" };

test("push では、push の前のコミットからさかのぼる", async () => {
  git("checkout", "main");
  expect(await list(push, { before: commits.m2 })).toEqual(["m2", "m1"]);
});

test("push の前のコミットが履歴になければ、1 つ前のコミットからさかのぼる", async () => {
  git("checkout", "main");
  for (const before of ["0".repeat(40), commits.f2]) {
    expect(await list(push, { before })).toEqual(["m3", "m2", "m1"]);
  }
  git("checkout", "--detach", commits.m1);
  expect(await list(push, { before: "0".repeat(40) })).toEqual([]);
});

test("PR では、分岐元からさかのぼる", async () => {
  git("checkout", "feature");
  expect(await list(pullRequest)).toEqual(["m2", "m1"]);
  // GitHub が作るマージコミットをチェックアウトしている場合は、マージした main のコミットから
  git("checkout", "--detach", "origin/main");
  git("merge", "--no-ff", "-m", "merge", "feature");
  expect(await list(pullRequest)).toEqual(["m3", "m2", "m1"]);
});

test("履歴がない場合と、対応していないイベントは、エラーにする", async () => {
  await expect(list({ GITHUB_EVENT_NAME: "schedule" })).rejects.toThrow("push と pull_request だけ");
  const shallow = join(root, "shallow");
  git("clone", "--depth=1", `file://${root}`, shallow);
  await expect(listBaselineCommits({ env: push, event: {}, cwd: shallow })).rejects.toThrow("fetch-depth: 0");
});
