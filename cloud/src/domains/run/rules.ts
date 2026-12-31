import type { Failure } from "hono-kit";
import { z } from "zod";
import type { Report } from "../../../../src/domains/report/rules";
import { hashSchema } from "#/domains/image/rules";

export const imageKinds = ["changed", "added", "deleted", "passed"] as const;

const name = z.string().min(1).max(500);

/** 差分のない画像も受け取る。どの実行の画像も、次の比較元に使えるようにするため */
const runImageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("changed"), name, before: hashSchema, after: hashSchema }),
  z.object({ kind: z.literal("added"), name, after: hashSchema }),
  z.object({ kind: z.literal("deleted"), name, before: hashSchema }),
  z.object({ kind: z.literal("passed"), name, after: hashSchema }),
]);
export type RunImage = z.infer<typeof runImageSchema>;

export const runInputSchema = z.object({
  repository: z.string().max(200).optional(),
  branch: z.string().max(300).optional(),
  commit: z.string().max(64).optional(),
  images: z
    .array(runImageSchema)
    .max(5000)
    .refine((images) => new Set(images.map((image) => image.name)).size === images.length, {
      error: "同じ名前の画像があります",
    }),
});
export type RunInput = z.infer<typeof runInputSchema>;

export const beforeOf = (image: RunImage) => ("before" in image ? image.before : null);
export const afterOf = (image: RunImage) => ("after" in image ? image.after : null);

export const sideSchema = z.enum(["before", "after"]);
export type Side = z.infer<typeof sideSchema>;

/** 画面が report.json で読む内容 */
export const reportSchema = z.object({
  changed: z.array(z.string()),
  added: z.array(z.string()),
  deleted: z.array(z.string()),
  passed: z.array(z.string()),
  passedCount: z.number(),
}) satisfies z.ZodType<Report>;

export const toReport = (images: { name: string; kind: RunImage["kind"] }[]) => {
  const namesOf = (kind: RunImage["kind"]) =>
    images.filter((image) => image.kind === kind).map((image) => image.name);
  const passed = namesOf("passed");
  return {
    changed: namesOf("changed"),
    added: namesOf("added"),
    deleted: namesOf("deleted"),
    passed,
    passedCount: passed.length,
  };
};

export const ImagesMissing = {
  code: "RUN_IMAGES_MISSING",
  message: "まだ受け取っていない画像があります",
} as const satisfies Failure;
