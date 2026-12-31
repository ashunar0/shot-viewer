import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { findFinishedRun } from "#/domains/run/index";

/** 比較の画面。npx shot-viewer と同じ、ビルド済みの画面を返す */
export const GET = createHandler(
  { auth: allowAnonymous, param: z.object({ id: z.string() }) },
  async (c, { param }) => {
    const { db, assets } = c.var.deps;
    if (!(await findFinishedRun(db, param.id))) return c.notFound();
    return assets.fetch(new URL("/index.html", c.req.url));
  },
);
