import { err, ok } from "hono-kit";
import type { Db } from "#/db/index";
import { deleteImageFiles, insertImage, putImageFile } from "../mutations";
import { HashMismatch, type ImageType } from "../rules";

type Input = { hash: string; type: ImageType; body: ReadableStream; now: Date };

export const saveImage = async (db: Db, bucket: R2Bucket, { hash, type, body, now }: Input) => {
  const key = `images/${hash}/${crypto.randomUUID()}`;
  try {
    await putImageFile(bucket, { key, hash, type, body });
  } catch (error) {
    // R2 の BadDigest
    if (error instanceof Error && error.message.includes("(10037)")) return err(HashMismatch.code);
    throw error;
  }
  // 途中で失敗しても、ファイルのない記録が残らないように、R2 に保存したあとで記録する
  const inserted = await insertImage(db, { hash, key, now });
  // 同じ画像を同時に受け取ったときは、先に記録したほうだけを残す
  if (!inserted.length) await deleteImageFiles(bucket, [key]);
  return ok(null);
};
