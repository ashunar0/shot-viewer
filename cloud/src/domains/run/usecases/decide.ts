import { err, NotFound, ok } from "hono-kit";
import type { Db } from "#/db/index";
import { saveDecisions } from "../mutations";
import { countDiffImages, findFinishedRun } from "../queries";
import {
  canApprove,
  ImageNotFound,
  NotApprover,
  settingsOf,
  type DecisionInput,
  type Repository,
} from "../rules";

type Target = { runId: string; email: string; now: Date };

/** 画像の承認・却下・取り消し */
export const decide = async (
  db: Db,
  repositories: Repository[],
  { runId, email, now }: Target,
  input: DecisionInput,
) => {
  const run = await findFinishedRun(db, runId);
  if (!run) return err(NotFound.code);
  if (!canApprove(settingsOf(repositories, run.repositoryId), email)) return err(NotApprover.code);
  // 完了した実行の画像は変わらないので、確認してから保存してよい
  const names = [...new Set(input.names)];
  if ((await countDiffImages(db, runId, names)) !== names.length) return err(ImageNotFound.code);
  await saveDecisions(db, run, { names, decision: input.decision, by: email, now });
  return ok(run);
};
