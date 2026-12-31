import { allowAnonymous, createHandler, NotFound } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { finishRun } from "#/domains/run/index";
import { ImagesMissing } from "#/domains/run/rules";

/** 送信の完了。結果を表示する URL を返す */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    param: z.object({ id: z.string() }),
    response: { 200: z.object({ url: z.string() }), 404: NotFound, 409: ImagesMissing },
  },
  async (c, { param }) => {
    const result = await finishRun(c.var.deps.db, param.id, c.get("now"));
    if (!result.ok) return result;
    return { url: new URL(`/runs/${param.id}`, c.req.url).href };
  },
);
