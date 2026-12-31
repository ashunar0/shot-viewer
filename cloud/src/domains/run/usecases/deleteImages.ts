import type { Db } from "#/db/index";
import { deleteUnusedImages } from "#/domains/image/index";
import { isUsedInRuns } from "../queries";

/** どの実行でも使われていない画像を削除し、削除した枚数を返す */
export const deleteImages = (db: Db, bucket: R2Bucket, now: Date) =>
  deleteUnusedImages(db, bucket, isUsedInRuns, now);
