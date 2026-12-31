import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { mapLimit } from "./client.mjs";
import { compareImages } from "./compare.mjs";
import { readReport } from "./server.mjs";
import { hashOf } from "./upload.mjs";

/**
 * 差分のある画像のうち、同じ PR の以前の画像と見た目が同じものを探し、以前の画像のパスを名前ごとに返す。
 * 見た目が同じでも、撮影のたびにハッシュが変わることがある。以前の画像を使うと、ハッシュで承認を引き継げる
 */
export async function usePreviousImages(json, { client, before, after, shots, work, ...thresholds }) {
  const { changed, added } = await readReport(json);
  const images = [
    ...(await mapLimit(changed, async (name) => ({ name, before: hashOf(await readFile(join(before, name))) }))),
    ...added.map((name) => ({ name, before: null })),
  ];
  const replacements = new Map();
  if (!images.length) return replacements;

  const previous = await client.postJson("/api/runs/find-previous", { images });
  // 名前ごとに、優先するものから順に並んでいる。1 番目で差分があった画像だけを、2 番目と比べる
  const names = new Set(images.map(({ name }) => name));
  let rest = new Map();
  for (const image of previous.images) {
    if (names.has(image.name)) rest.set(image.name, [...(rest.get(image.name) ?? []), image]);
  }
  for (let round = 0; rest.size; round++) {
    const dir = (name) => join(work, `previous-${round}`, name);
    const candidates = [...rest.values()].map(([candidate]) => candidate);
    await mapLimit(candidates, async ({ name, hash }) => {
      const isSame = shots.get(name) === hash;
      for (const side of ["before", "after"]) await mkdir(dirname(join(dir(side), name)), { recursive: true });
      await copyFile(join(after, name), join(dir("after"), name));
      if (isSame) await copyFile(join(after, name), join(dir("before"), name));
      else await writeFile(join(dir("before"), name), await client.getImage(hash));
    });
    const result = dir("reg.json");
    await compareImages({ after: dir("after"), before: dir("before"), diff: dir("diff"), json: result, ...thresholds });
    const { passed } = await readReport(result);
    for (const name of passed) {
      replacements.set(name, join(dir("before"), name));
      rest.delete(name);
    }
    rest = new Map([...rest].flatMap(([name, [, ...others]]) => (others.length ? [[name, others]] : [])));
  }
  // 撮影した画像と同じ内容なら、置き換えなくてよい
  for (const [name, path] of replacements) {
    if (hashOf(await readFile(path)) === shots.get(name)) replacements.delete(name);
  }
  return replacements;
}
