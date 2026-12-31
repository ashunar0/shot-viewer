import type { Db } from "#/db/index";
import { deleteOrphanedDecisions, deleteRunImagesIn, deleteRunsIn } from "../mutations";
import { expiredRunIds } from "../queries";
import { expiryOf, type Repository } from "../rules";

/** 保存期間が過ぎた実行と、その承認の記録を削除し、実行の件数を返す。画像は deleteImages で削除する */
export const deleteExpiredRuns = async (db: Db, repositories: Repository[], now: Date) => {
  const expiry = expiryOf(repositories, now);
  // 実行を先に消すと、2 つ目の文で対象を選べなくなる
  const [, runs] = await db.batch([
    deleteRunImagesIn(db, expiredRunIds(db, expiry)),
    deleteRunsIn(db, expiredRunIds(db, expiry)),
    deleteOrphanedDecisions(db),
  ]);
  return runs.length;
};
