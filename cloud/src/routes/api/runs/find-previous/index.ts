import { allowAnonymous, createHandler } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { findPreviousImages } from "#/domains/run/index";
import { previousInputSchema } from "#/domains/run/rules";

/** 差分のある画像の、以前の画像。画像の数が URL に収まらないので、POST で受け取る */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    json: previousInputSchema,
    response: {
      200: z.object({ images: z.array(z.object({ name: z.string(), hash: z.string() })) }),
    },
  },
  async (c, { json }) => ({
    images: await findPreviousImages(c.var.deps.db, c.var.deps, c.var.source, json),
  }),
);
