import { sql } from "drizzle-orm";
import type { Db } from "#/db/index";
import { imagesTable } from "#/db/schema";
import { keyOf } from "./rules";

/** 保存していない画像のハッシュ。重複は除く */
export const listMissingHashes = async (db: Db, hashes: string[]) => {
  // D1 の 1 回のクエリに渡せる値は 100 個までなので、JSON にまとめて渡す
  const rows = await db.all<{ hash: string }>(sql`
    SELECT DISTINCT value AS hash FROM json_each(${JSON.stringify(hashes)})
    WHERE value NOT IN (SELECT ${imagesTable.hash} FROM ${imagesTable})
  `);
  return rows.map(({ hash }) => hash);
};

export const findImageFile = (bucket: R2Bucket, hash: string) => bucket.get(keyOf(hash));
