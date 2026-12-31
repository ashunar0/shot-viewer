import { err, ok } from "hono-kit";
import type { Db } from "#/db/index";
import { insertImage, putImageFile } from "../mutations";
import { HashMismatch, type ImageType } from "../rules";

type Input = { hash: string; type: ImageType; body: ReadableStream; now: Date };

export const saveImage = async (db: Db, bucket: R2Bucket, { hash, type, body, now }: Input) => {
  try {
    await putImageFile(bucket, hash, type, body);
  } catch (error) {
    // R2 の BadDigest
    if (error instanceof Error && error.message.includes("(10037)")) return err(HashMismatch.code);
    throw error;
  }
  // 途中で失敗しても、ファイルのない記録が残らないように、R2 に保存したあとで記録する
  await insertImage(db, hash, now);
  return ok(null);
};
