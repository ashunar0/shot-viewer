import { createHandler, requireAuth } from "hono-kit";
import { z } from "zod";
import { countReviews, listRuns } from "#/domains/run/index";
import { runSummarySchema, toRunSource } from "#/domains/run/rules";
import { reviewStateOf } from "../../../../src/domains/report/rules";

/** 実行の一覧。/api/ の下は Access の対象外なので、画面で使うものは置かない */
export const GET = createHandler(
  { auth: requireAuth, response: { 200: z.array(runSummarySchema) } },
  async (c) => {
    const { db } = c.var.deps;
    const runs = await listRuns(db);
    const reviews = await countReviews(
      db,
      runs.map(({ id }) => id),
    );
    return runs.map((run) => {
      const counts = reviews.get(run.id);
      return {
        ...toRunSource(run),
        id: run.id,
        diffCount: run.diffCount,
        imageCount: run.imageCount,
        review: (counts && reviewStateOf(counts)) ?? null,
      };
    });
  },
);
