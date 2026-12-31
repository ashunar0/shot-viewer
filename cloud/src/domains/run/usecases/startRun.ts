import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import { insertRun, insertRunImages } from "../mutations";
import { afterOf, beforeOf, type RunInput, type Source } from "../rules";

/** 実行を記録し、これから送信が必要な画像のハッシュを返す */
export const startRun = async (
  db: Db,
  source: Source,
  { images, headCommit }: RunInput,
  now: Date,
) => {
  const id = crypto.randomUUID();
  await db.batch([
    insertRun(db, {
      id,
      ...source,
      commit: (source.pullRequest !== null && headCommit) || source.commit,
      imageCount: images.length,
      diffCount: images.filter(({ kind }) => kind !== "passed").length,
      createdAt: now,
    }),
    insertRunImages(db, id, images),
  ]);
  const hashes = images
    .flatMap((image) => [beforeOf(image), afterOf(image)])
    .filter((hash) => hash !== null);
  return { id, missing: await listMissingHashes(db, hashes) };
};
