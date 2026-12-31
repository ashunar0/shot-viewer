import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import { insertRun, insertRunImages } from "../mutations";
import { afterOf, beforeOf, type RunInput } from "../rules";

/** 実行を記録し、これから送信が必要な画像のハッシュを返す */
export const startRun = async (db: Db, { images, ...source }: RunInput, now: Date) => {
  const id = crypto.randomUUID();
  await db.batch([
    insertRun(db, {
      id,
      ...source,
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
