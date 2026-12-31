import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { findImageFile } from "#/domains/image/index";
import { findShownHash } from "#/domains/run/index";
import { sideSchema } from "#/domains/run/rules";

export const GET = createHandler(
  {
    auth: allowAnonymous,
    param: z.object({ id: z.string(), side: sideSchema, name: z.string() }),
  },
  async (c, { param }) => {
    const { db, images } = c.var.deps;
    const hash = await findShownHash(db, param.id, param.side, param.name);
    const file = hash && (await findImageFile(images, hash));
    if (!file) return c.notFound();
    return c.body(file.body, 200, {
      "Content-Type": file.httpMetadata?.contentType ?? "application/octet-stream",
      // 完了した実行の画像は変わらない。ログインした人のブラウザにだけ保存する
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
  },
);
