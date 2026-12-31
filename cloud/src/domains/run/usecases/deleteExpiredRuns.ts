import type { Db } from "#/db/index";
import { deleteRunImagesIn, deleteRunsIn } from "../mutations";
import { expiredRunIds } from "../queries";

/** 保存期間が過ぎた実行を削除し、件数を返す。画像は deleteImages で削除する */
export const deleteExpiredRuns = async (db: Db, now: Date) => {
  // 実行を先に消すと、2 つ目の文で対象を選べなくなる
  const [, runs] = await db.batch([
    deleteRunImagesIn(db, expiredRunIds(db, now)),
    deleteRunsIn(db, expiredRunIds(db, now)),
  ]);
  return runs.length;
};
