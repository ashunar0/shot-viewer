import { createHandler, err, NotFound, requireAuth } from "hono-kit";
import { z } from "zod";
import { findFinishedRun, listRunImages } from "#/domains/run/index";
import { reportSchema, toReport, toRunSource } from "#/domains/run/rules";

export const GET = createHandler(
  {
    auth: requireAuth,
    param: z.object({ id: z.string() }),
    response: { 200: reportSchema, 404: NotFound },
  },
  async (c, { param }) => {
    const { db } = c.var.deps;
    const run = await findFinishedRun(db, param.id);
    if (!run) return err(NotFound.code);
    return { ...toReport(await listRunImages(db, param.id)), run: toRunSource(run) };
  },
);
