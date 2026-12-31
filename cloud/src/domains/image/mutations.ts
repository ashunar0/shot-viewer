import { and, lt, not, type AnyColumn, type SQL } from "drizzle-orm";
import type { Db } from "#/db/index";
import { imagesTable } from "#/db/schema";
import type { ImageType } from "./rules";

type ImageFile = { key: string; hash: string; type: ImageType; body: ReadableStream };

/** 内容がハッシュと一致しなければ、R2 が保存せずにエラーを返す */
export const putImageFile = (bucket: R2Bucket, { key, hash, type, body }: ImageFile) =>
  bucket.put(key, body, { sha256: hash, httpMetadata: { contentType: type } });

export const deleteImageFiles = (bucket: R2Bucket, keys: string[]) => bucket.delete(keys);

/** 同じ画像がすでにあれば、何も返さない */
export const insertImage = (db: Db, image: { hash: string; key: string; now: Date }) =>
  db
    .insert(imagesTable)
    .values({ hash: image.hash, key: image.key, createdAt: image.now })
    .onConflictDoNothing()
    .returning();

export const deleteUnusedImageRows = (
  db: Db,
  createdBefore: Date,
  isUsed: (hash: AnyColumn) => SQL,
) =>
  db
    .delete(imagesTable)
    .where(and(lt(imagesTable.createdAt, createdBefore), not(isUsed(imagesTable.hash))))
    .returning({ key: imagesTable.key });
