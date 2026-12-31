import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import { findLatestRun, listAfterHashes } from "../queries";
import { toScope, type PreviousInput, type Source } from "../rules";

/**
 * 同じ範囲の以前の画像。CI は、撮影した画像と見た目が同じなら、この画像のハッシュを記録する。
 * 名前ごとに、優先するものから順に返す
 */
export const findPreviousImages = async (db: Db, source: Source, { images }: PreviousInput) => {
  const run = await findLatestRun(db, source.repositoryId, toScope(source));
  const found = run ? await listAfterHashes(db, run.id, images) : [];
  // 削除された画像は、CI がダウンロードできない
  const missing = new Set(
    await listMissingHashes(
      db,
      found.map(({ hash }) => hash),
    ),
  );
  return found.filter(({ hash }) => !missing.has(hash));
};
