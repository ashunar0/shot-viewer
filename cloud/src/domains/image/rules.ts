import type { Failure } from "hono-kit";
import { z } from "zod";

export const hashSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "SHA-256 を 16 進数の小文字で指定してください");

// SVG はスクリプトを含められるので、受け取らない
export const imageTypeSchema = z.enum([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/bmp",
  "image/webp",
]);
export type ImageType = z.infer<typeof imageTypeSchema>;

export const HashMismatch = {
  code: "IMAGE_HASH_MISMATCH",
  message: "画像の内容が、URL のハッシュと一致しません",
} as const satisfies Failure;

/** 保存してからこの時間が過ぎるまでは、使われていなくても削除しない */
export const UNUSED_IMAGE_MS = 24 * 60 * 60 * 1000;
