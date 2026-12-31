import type { AnyColumn, SQL } from "drizzle-orm";
import type { Db } from "#/db/index";
import { deleteImageFiles, deleteUnusedImageRows } from "../mutations";
import { UNUSED_IMAGE_MS } from "../rules";

const R2_DELETE_LIMIT = 1000;

/**
 * どこからも使われていない画像を削除する。
 * 記録を先に消すので、このあとで同じ画像を使う実行には「ない」と答え、別のキーで保存し直してもらう
 */
export const deleteUnusedImages = async (
  db: Db,
  bucket: R2Bucket,
  isUsed: (hash: AnyColumn) => SQL,
  now: Date,
) => {
  const rows = await deleteUnusedImageRows(db, new Date(now.getTime() - UNUSED_IMAGE_MS), isUsed);
  const keys = rows.map(({ key }) => key);
  for (let start = 0; start < keys.length; start += R2_DELETE_LIMIT) {
    await deleteImageFiles(bucket, keys.slice(start, start + R2_DELETE_LIMIT));
  }
  return keys.length;
};
