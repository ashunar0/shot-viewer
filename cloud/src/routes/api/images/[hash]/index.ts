import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { findImageFile, saveImage } from "#/domains/image/index";
import { HashMismatch, hashSchema, imageTypeSchema } from "#/domains/image/rules";

/** 画像を 1 枚保存する。本文は画像のバイト列 */
export const PUT = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    param: z.object({ hash: hashSchema }),
    header: z.object({ "content-type": imageTypeSchema }),
    response: { 200: z.object({ ok: z.literal(true) }), 422: HashMismatch },
  },
  async (c, { param, header }) => {
    const { db, images } = c.var.deps;
    const body = c.req.raw.body ?? new Blob([]).stream();
    const result = await saveImage(db, images, {
      hash: param.hash,
      type: header["content-type"],
      body,
      now: c.get("now"),
    });
    if (!result.ok) return result;
    return { ok: true as const };
  },
);

/** 比較元の画像をダウンロードする */
export const GET = createHandler(
  { auth: [requireUploader, allowAnonymous], param: z.object({ hash: hashSchema }) },
  async (c, { param }) => {
    const file = await findImageFile(c.var.deps.db, c.var.deps.images, param.hash);
    if (!file) return c.notFound();
    return c.body(file.body, 200, { "Content-Type": "application/octet-stream" });
  },
);
