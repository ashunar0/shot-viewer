import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { findBaseline, listRunImages } from "#/domains/run/index";
import { baselineInputSchema } from "#/domains/run/rules";

const baselineSchema = z.object({
  commit: z.string(),
  images: z.array(z.object({ name: z.string(), hash: z.string() })),
});

/** 比較元の画像の一覧。コミットの数が URL に収まらないので、POST で受け取る */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    json: baselineInputSchema,
    response: { 200: z.object({ baseline: baselineSchema.nullable() }) },
  },
  async (c, { json }) => {
    const { db } = c.var.deps;
    const run = await findBaseline(db, c.var.source.repositoryId, json.commits);
    if (!run) return { baseline: null };
    const images = await listRunImages(db, run.id);
    return {
      baseline: {
        commit: run.commit,
        images: images.flatMap(({ name, afterHash }) =>
          afterHash ? [{ name, hash: afterHash }] : [],
        ),
      },
    };
  },
);
