import { allowAnonymous, createHandler, NotFound } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { finishRun } from "#/domains/run/index";
import { ImagesMissing } from "#/domains/run/rules";

/** 送信の完了。画面に表示できる状態にする */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    param: z.object({ id: z.string() }),
    response: { 200: z.object({ ok: z.literal(true) }), 404: NotFound, 409: ImagesMissing },
  },
  async (c, { param }) => {
    const result = await finishRun(c.var.deps.db, c.var.source, param.id, c.get("now"));
    if (!result.ok) return result;
    return { ok: true as const };
  },
);
