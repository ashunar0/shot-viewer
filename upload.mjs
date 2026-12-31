import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { mapLimit } from "./client.mjs";
import { IMAGE_TYPES, readReport, resolveInside, typeOf } from "./server.mjs";

export const hashOf = (content) => createHash("sha256").update(content).digest("hex");

/**
 * 比較結果と、サーバーにまだない画像を送る。headCommit は、PR の最後のコミット。
 * replacements は、変更後の画像の代わりに送る画像のパス（名前ごと）
 */
export async function upload(jsonPath, client, { headCommit, replacements = new Map() } = {}) {
  const report = await readReport(jsonPath);
  const files = new Map(); // ハッシュごとに、画像のパスと種類
  const addFile = async (side, name) => {
    const type = typeOf(IMAGE_TYPES, name);
    const replacement = side === "after" && replacements.get(name);
    const path = type && (replacement || (await resolveInside(report.dirs[side], name)));
    if (!path) throw new Error(`${side === "before" ? "変更前" : "変更後"}の画像がありません: ${name}`);
    const hash = hashOf(await readFile(path));
    files.set(hash, { path, type });
    return hash;
  };
  const sides = { changed: ["before", "after"], added: ["after"], deleted: ["before"], passed: [] };
  const entries = Object.keys(sides).flatMap((kind) => report[kind].map((name) => ({ kind, name })));
  const images = await mapLimit(entries, async ({ kind, name }) => {
    const image = { kind, name };
    for (const side of sides[kind]) image[side] = await addFile(side, name);
    // 差分がなくても、色がわずかに違うことがある。撮影のたびに画像が増えないように、変更前の画像をそのまま使う
    if (kind === "passed") image.after = await addFile("before", name);
    return image;
  });

  const { id, missing } = await client.postJson("/api/runs", { headCommit, images });
  await mapLimit(missing, async (hash) => {
    const { path, type } = files.get(hash);
    await client.putImage(hash, type, await readFile(path));
  });
  const url = client.urlOf(`/runs/${id}`);
  const { githubStatus } = await client.postJson(`/api/runs/${id}/finish`, {}).catch((error) => {
    if (error.code !== "GITHUB_UNAVAILABLE") throw error;
    throw new Error(`結果は送信しましたが、GitHub にコミットの状態を付けられませんでした。画面から再送信できます: ${url}`);
  });
  return {
    url,
    /** GitHub App が未設定なら "off" */
    githubStatus,
    sent: missing.length,
    total: files.size,
    diffCount: images.length - report.passed.length,
  };
}
