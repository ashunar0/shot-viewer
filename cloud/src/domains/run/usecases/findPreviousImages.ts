import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import type { Github } from "#/lib/github";
import { findLatestRun, listAfterHashes, listDecidedHashes } from "../queries";
import { settingsOf, toScope, type PreviousInput, type Repository, type Source } from "../rules";
import { findMergedPullRequest } from "./_mergedPullRequest";

type Context = { github: Github | undefined; repositories: Repository[] };

/**
 * 同じ範囲の以前の画像。CI は、撮影した画像と見た目が同じなら、この画像のハッシュを記録する。
 * 名前ごとに、優先するものから順に返す。承認または却下した画像を、前回の実行の画像より優先する。
 * 前回の画像も返すのは、次の実行が完了したあとで前回の実行を承認しても、承認を引き継げるようにするため。
 * main では、取り込んだ PR の画像も返す
 */
export const findPreviousImages = async (
  db: Db,
  { github, repositories }: Context,
  source: Source,
  { images }: PreviousInput,
) => {
  const { repositoryId } = source;
  const listIn = async (scope: string, decisions: ("approved" | "rejected")[]) => {
    const run = await findLatestRun(db, repositoryId, scope);
    return [
      ...(await listDecidedHashes(db, repositoryId, scope, images, decisions)),
      ...(run ? await listAfterHashes(db, run.id, images) : []),
    ];
  };
  const settings = settingsOf(repositories, repositoryId);
  const pullRequest = await findMergedPullRequest(github, settings, source);
  const found = [
    ...(await listIn(toScope(source), ["approved", "rejected"])),
    ...(pullRequest === null
      ? []
      : await listIn(toScope({ ...source, pullRequest }), ["approved"])),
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
