import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { IMAGE_TYPES, readReport, resolveInside, typeOf } from "./server.mjs";

const CONCURRENCY = 8;

/** 比較結果と、サーバーにまだない画像を送る。結果を表示する URL と、送った画像の数を返す */
export async function upload(jsonPath, { server, token, env = process.env }) {
  const report = await readReport(jsonPath);
  const files = new Map(); // ハッシュごとに、画像のパスと種類
  const hashOf = async (side, name) => {
    const type = typeOf(IMAGE_TYPES, name);
    const path = type && (await resolveInside(report.dirs[side], name));
    if (!path) throw new Error(`${side === "before" ? "変更前" : "変更後"}の画像がありません: ${name}`);
    const hash = createHash("sha256").update(await readFile(path)).digest("hex");
    files.set(hash, { path, type });
    return hash;
  };
  const sides = { changed: ["before", "after"], added: ["after"], deleted: ["before"], passed: [] };
  const entries = Object.keys(sides).flatMap((kind) => report[kind].map((name) => ({ kind, name })));
  const images = await mapLimit(entries, async ({ kind, name }) => {
    const image = { kind, name };
    for (const side of sides[kind]) image[side] = await hashOf(side, name);
    // 差分がなくても、色がわずかに違うことがある。撮影のたびに画像が増えないように、変更前の画像をそのまま使う
    if (kind === "passed") image.after = await hashOf("before", name);
    return image;
  });

  const call = (method, path, type, body) => request(new URL(path, server), { method, token, type, body });
  const callJson = (path, body) => call("POST", path, "application/json", JSON.stringify(body));
  const { id, missing } = await callJson("/api/runs", { ...(await readSource(jsonPath, env)), images });
  await mapLimit(missing, async (hash) => {
    const { path, type } = files.get(hash);
    await call("PUT", `/api/images/${hash}`, type, await readFile(path));
  });
  const { url } = await callJson(`/api/runs/${id}/finish`, {});
  return { url, sent: missing.length, total: files.size };
}

async function request(url, { method, token, type, body }) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": type },
    body,
  }).catch((error) => {
    throw new Error(`${url.origin} に接続できません: ${error.cause?.message || error.cause?.code || error.message}`);
  });
  if (response.status === 401) throw new Error("認証できません。SHOT_VIEWER_TOKEN の値を確認してください");
  const json = await response.json().catch(() => undefined);
  if (!response.ok || !json) {
    throw new Error(`送信できません（${method} ${url.pathname}: ${response.status} ${json?.error?.message ?? ""}）`);
  }
  return json;
}

/** どのリポジトリの、どのコミットの結果か。GitHub Actions では環境変数、それ以外では git から読む */
async function readSource(jsonPath, env) {
  if (env.GITHUB_ACTIONS) {
    return {
      repository: env.GITHUB_REPOSITORY,
      branch: env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME,
      commit: env.GITHUB_SHA,
    };
  }
  const git = (...args) =>
    promisify(execFile)("git", args, { cwd: dirname(jsonPath) }).then(
      ({ stdout }) => stdout.trim() || undefined,
      () => undefined,
    );
  const [origin, branch, commit] = await Promise.all([
    git("remote", "get-url", "origin"),
    git("branch", "--show-current"),
    git("rev-parse", "HEAD"),
  ]);
  return { repository: origin?.match(/([^/:]+\/[^/]+?)(\.git)?$/)?.[1], branch, commit };
}

/** 同時に実行する数を抑えて、すべての要素を処理する */
async function mapLimit(items, run) {
  const results = [];
  const queue = items.entries();
  const work = async () => {
    for (const [index, item] of queue) results[index] = await run(item);
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  return results;
}
