import { createHandler, requireAuth } from "hono-kit";
import { servePage } from "#/lib/page";

/** 実行の一覧の画面 */
export const GET = createHandler({ auth: requireAuth }, (c) =>
  servePage(c.var.deps.assets, "/runs.html", c.req.url),
);
