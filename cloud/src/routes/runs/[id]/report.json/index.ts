import { createHandler, err, NotFound, requireAuth } from "hono-kit";
import { z } from "zod";
import { findFinishedRun, findReview, listRunImages } from "#/domains/run/index";
import { reportSchema, toReport, toReview, toRunSource } from "#/domains/run/rules";

export const GET = createHandler(
  {
    auth: requireAuth,
    param: z.object({ id: z.string() }),
    response: { 200: reportSchema, 404: NotFound },
  },
  async (c, { param }) => {
    const { db, repositories } = c.var.deps;
    const run = await findFinishedRun(db, param.id);
    if (!run) return err(NotFound.code);
    const { email } = c.var.currentUser;
    return {
      ...toReport(await listRunImages(db, param.id)),
      run: toRunSource(run),
      review: toReview(await findReview(db, run), { repositories, run, email }),
    };
  },
);
