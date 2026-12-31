import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import { findLatestRun, listAfterHashes, listDecidedHashes } from "../queries";
import { toScope, type PreviousInput, type Source } from "../rules";

/**
 * 同じ範囲の以前の画像。CI は、撮影した画像と見た目が同じなら、この画像のハッシュを記録する。
 * 名前ごとに、優先するものから順に返す。承認または却下した画像を、前回の実行の画像より優先する。
 * 前回の画像も返すのは、次の実行が完了したあとで前回の実行を承認しても、承認を引き継げるようにするため
 */
export const findPreviousImages = async (db: Db, source: Source, { images }: PreviousInput) => {
  const scope = toScope(source);
  const run = await findLatestRun(db, source.repositoryId, scope);
  const found = [
    ...(await listDecidedHashes(db, source.repositoryId, scope, images)),
    ...(run ? await listAfterHashes(db, run.id, images) : []),
  ];
  // 削除された画像は、CI がダウンロードできない
  const missing = new Set(
    await listMissingHashes(
      db,
      found.map(({ hash }) => hash),
    ),
  );
  const unique = new Map(found.map((image) => [`${image.hash} ${image.name}`, image]));
  return [...unique.values()].filter(({ hash }) => !missing.has(hash));
};
