import { allowAnonymous, createHandler, err, NotFound } from "hono-kit";
import { z } from "zod";
import { findFinishedRun, listRunImages } from "#/domains/run/index";
import { reportSchema, toReport } from "#/domains/run/rules";

export const GET = createHandler(
  {
    auth: allowAnonymous,
    param: z.object({ id: z.string() }),
    response: { 200: reportSchema, 404: NotFound },
  },
  async (c, { param }) => {
    const { db } = c.var.deps;
    if (!(await findFinishedRun(db, param.id))) return err(NotFound.code);
    return toReport(await listRunImages(db, param.id));
  },
);
