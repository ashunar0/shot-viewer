import { err, NotFound, ok } from "hono-kit";
import type { Db } from "#/db/index";
import { listMissingHashes } from "#/domains/image/index";
import type { Github } from "#/lib/github";
import { copyApprovals, finishRunRow } from "../mutations";
import { findFinishedRun, findRun, listRunImages } from "../queries";
import { ImagesMissing, NOT_SENT, settingsOf, type Repository, type Source } from "../rules";
import { findMergedPullRequest } from "./_mergedPullRequest";

type Context = { github: Github | undefined; repositories: Repository[]; now: Date };

/** 画像がすべてそろっていれば、画面に表示できる状態にする。何度実行しても、結果は同じになる */
export const finishRun = async (
  db: Db,
  { github, repositories, now }: Context,
  source: Source,
  id: string,
) => {
  const run = await findRun(db, id);
  if (run?.repositoryId !== source.repositoryId) return err(NotFound.code);
  const images = await listRunImages(db, id);
  const hashes = images
    .flatMap(({ beforeHash, afterHash }) => [beforeHash, afterHash])
    .filter((hash) => hash !== null);
  if ((await listMissingHashes(db, hashes)).length) return err(ImagesMissing.code);

  const settings = settingsOf(repositories, run.repositoryId);
  const pullRequest = run.diffCount ? await findMergedPullRequest(github, settings, run) : null;
  const isReported = github && (run.isMain || run.pullRequest !== null);
  const finish = finishRunRow(db, id, { now, githubStatus: isReported ? NOT_SENT : null });
  if (pullRequest === null) await finish;
  else await db.batch([finish, copyApprovals(db, run, pullRequest)]);
  const finished = await findFinishedRun(db, id);
  return finished ? ok(finished) : err(NotFound.code);
};
