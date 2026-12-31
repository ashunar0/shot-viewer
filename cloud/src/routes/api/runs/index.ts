import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { startRun } from "#/domains/run/index";
import { runInputSchema } from "#/domains/run/rules";

/** 送信の開始。まだ保存していない画像のハッシュを返す */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    json: runInputSchema,
    response: { 200: z.object({ id: z.string(), missing: z.array(z.string()) }) },
  },
  (c, { json }) => startRun(c.var.deps.db, c.var.source, json, c.get("now")),
);
