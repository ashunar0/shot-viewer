import { createHandler, requireAuth } from "hono-kit";

/** 実行の一覧の画面 */
export const GET = createHandler({ auth: requireAuth }, (c) =>
  c.var.deps.assets.fetch(new URL("/runs.html", c.req.url)),
);
