import { createHandler, requireAuth } from "hono-kit";
import { z } from "zod";
import { findFinishedRun } from "#/domains/run/index";
import { servePage } from "#/lib/page";

/** 比較の画面。npx shot-viewer と同じ、ビルド済みの画面を返す */
export const GET = createHandler(
  { auth: requireAuth, param: z.object({ id: z.string() }) },
  async (c, { param }) => {
    const { db, assets } = c.var.deps;
    if (!(await findFinishedRun(db, param.id))) return c.notFound();
    return servePage(assets, "/index.html", c.req.url);
  },
);
