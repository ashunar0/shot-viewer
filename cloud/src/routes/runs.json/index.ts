import { createHandler, requireAuth } from "hono-kit";
import { z } from "zod";
import { listRuns } from "#/domains/run/index";
import { runSummarySchema, toRunSource } from "#/domains/run/rules";

/** 実行の一覧。/api/ の下は Access の対象外なので、画面で使うものは置かない */
export const GET = createHandler(
  { auth: requireAuth, response: { 200: z.array(runSummarySchema) } },
  async (c) => {
    const runs = await listRuns(c.var.deps.db);
    return runs.map((run) => ({
      ...toRunSource(run),
      id: run.id,
      diffCount: run.diffCount,
      imageCount: run.imageCount,
    }));
  },
);
