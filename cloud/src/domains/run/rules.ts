import type { Failure } from "hono-kit";
import { z } from "zod";
import type { Report, RunSource, RunSummary } from "../../../../src/domains/report/rules";
import { hashSchema } from "#/domains/image/rules";

/** 送信を許可するリポジトリ */
export const repositoriesSchema = z.array(
  z.object({
    /** GitHub のリポジトリの ID。名前は、削除されたあとに他人が取得できるので使わない */
    id: z.string().regex(/^\d+$/),
    mainBranch: z.string().min(1).default("main"),
  }),
);
type Repositories = z.infer<typeof repositoriesSchema>;

const claimsBase = { repository: z.string(), repository_id: z.string(), sha: z.string() };
/**
 * GitHub Actions の OIDC トークンの中身。
 * ほかのイベント（pull_request_target、workflow_run など）は、PR のコードを撮影していても main の実行として
 * 届くので、受け付けない
 */
const claimsSchema = z.discriminatedUnion("event_name", [
  z.object({
    ...claimsBase,
    event_name: z.literal("push"),
    ref: z.string().regex(/^refs\/heads\/./),
  }),
  z.object({
    ...claimsBase,
    event_name: z.literal("pull_request"),
    ref: z.string().regex(/^refs\/pull\/\d+\/merge$/),
    head_ref: z.string().min(1),
  }),
]);

/** どのリポジトリの、どのコミットの結果か */
export type Source = {
  repositoryId: string;
  repository: string;
  branch: string;
  commit: string;
  pullRequest: number | null;
  isMain: boolean;
};

/** 許可していないリポジトリやイベントなら undefined。手元の開発では、すべてのリポジトリを許可する */
export const toSource = (
  claims: unknown,
  repositories: Repositories | "any",
): Source | undefined => {
  const parsed = claimsSchema.safeParse(claims);
  if (!parsed.success) return;
  const { repository, repository_id: repositoryId, sha: commit, ...event } = parsed.data;
  const allowed =
    repositories === "any"
      ? { mainBranch: "main" }
      : repositories.find(({ id }) => id === repositoryId);
  if (!allowed) return;
  if (event.event_name === "pull_request") {
    const pullRequest = Number(event.ref.split("/")[2]);
    return { repositoryId, repository, branch: event.head_ref, commit, pullRequest, isMain: false };
  }
  const branch = event.ref.replace("refs/heads/", "");
  return {
    repositoryId,
    repository,
    branch,
    commit,
    pullRequest: null,
    isMain: branch === allowed.mainBranch,
  };
};

/**
 * 承認や以前の画像を引き継ぐ範囲。PR は同じ PR の中、push は同じコミットの再実行の中だけ。
 * queries.ts の scopeOf も、同じ形にする
 */
export const toScope = ({ pullRequest, commit }: Pick<Source, "pullRequest" | "commit">) =>
  pullRequest === null ? `commit/${commit}` : `pr/${pullRequest}`;

export const SourceNotAllowed = {
  code: "SOURCE_NOT_ALLOWED",
  message: "このリポジトリまたはイベントからは送信できません",
} as const satisfies Failure;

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

const commitSchema = z.string().regex(/^[0-9a-f]{40}$/);

/** 比較元を探すコミット。先にあるものを優先する */
export const baselineInputSchema = z.object({ commits: z.array(commitSchema).max(1000) });

/** 以前の画像を探す、差分のある画像。before は比較元のハッシュで、追加された画像なら null */
export const previousInputSchema = z.object({
  images: z.array(z.object({ name, before: hashSchema.nullable() })).max(5000),
});
export type PreviousInput = z.infer<typeof previousInputSchema>;

export const runInputSchema = z.object({
  /**
   * PR の最後のコミット。トークンには、GitHub が作るマージコミットしか入っていない。
   * 送信元が自由に書ける値なので、表示だけに使う
   */
  headCommit: commitSchema.optional(),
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

export const runSourceSchema = z.object({
  repository: z.string(),
  branch: z.string(),
  commit: z.string(),
  pullRequest: z.number().nullable(),
  createdAt: z.string(),
}) satisfies z.ZodType<RunSource>;

/** 一覧の 1 行 */
export const runSummarySchema = runSourceSchema.extend({
  id: z.string(),
  diffCount: z.number(),
  imageCount: z.number(),
}) satisfies z.ZodType<RunSummary>;

export const toRunSource = (
  run: Omit<RunSource, "createdAt"> & { createdAt: Date },
): RunSource => ({
  repository: run.repository,
  branch: run.branch,
  commit: run.commit,
  pullRequest: run.pullRequest,
  createdAt: run.createdAt.toISOString(),
});

/** 画面が report.json で読む内容 */
export const reportSchema = z.object({
  changed: z.array(z.string()),
  added: z.array(z.string()),
  deleted: z.array(z.string()),
  passed: z.array(z.string()),
  passedCount: z.number(),
  run: runSourceSchema,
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

const DAY_MS = 24 * 60 * 60 * 1000;
/** 実行を保存する期間 */
export const retentionMs = { main: 90 * DAY_MS, others: 30 * DAY_MS, unfinished: DAY_MS };

export const ImagesMissing = {
  code: "RUN_IMAGES_MISSING",
  message: "まだ受け取っていない画像があります",
} as const satisfies Failure;
