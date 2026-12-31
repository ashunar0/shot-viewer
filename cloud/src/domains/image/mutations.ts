import type { Db } from "#/db/index";
import { imagesTable } from "#/db/schema";
import { keyOf, type ImageType } from "./rules";

/** 内容がハッシュと一致しなければ、R2 が保存せずにエラーを返す */
export const putImageFile = (
  bucket: R2Bucket,
  hash: string,
  type: ImageType,
  body: ReadableStream,
) => bucket.put(keyOf(hash), body, { sha256: hash, httpMetadata: { contentType: type } });

export const insertImage = (db: Db, hash: string, now: Date) =>
  db.insert(imagesTable).values({ hash, createdAt: now }).onConflictDoNothing();
