import { err, NotFound, ok } from "hono-kit";
import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import { finishRunRow } from "../mutations";
import { findRun, listRunImages } from "../queries";
import { ImagesMissing, type Source } from "../rules";

/** 画像がすべてそろっていれば、画面に表示できる状態にする */
export const finishRun = async (db: Db, source: Source, id: string, now: Date) => {
  const run = await findRun(db, id);
  if (run?.repositoryId !== source.repositoryId) return err(NotFound.code);
  const images = await listRunImages(db, id);
  const hashes = images
    .flatMap(({ beforeHash, afterHash }) => [beforeHash, afterHash])
    .filter((hash) => hash !== null);
  if ((await listMissingHashes(db, hashes)).length) return err(ImagesMissing.code);
  await finishRunRow(db, id, now);
  return ok(null);
};
