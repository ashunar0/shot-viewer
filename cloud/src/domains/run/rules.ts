import type { Failure } from "hono-kit";
import { z } from "zod";
import type {
  DecisionRecord,
  Report,
  Review,
  RunSource,
  RunSummary,
  ReviewState,
} from "../../../../src/domains/report/rules";
import { hashSchema } from "#/domains/image/rules";
import type { CommitState } from "#/lib/github";
import { reviewStateOf } from "../../../../src/domains/report/rules";

const commitStateSchema = z.enum([
  "success",
  "failure",
  "pending",
]) satisfies z.ZodType<CommitState>;
/** 差分があるときに、GitHub に付ける状態。差分がないときと、すべて承認したときは、常に success */
const statesSchema = (standard: CommitState) =>
  z
    .strictObject({
      unreviewed: commitStateSchema.default(standard),
      rejected: commitStateSchema.default(standard),
    })
    .prefault({});

const retentionDaysSchema = z.int().min(1).max(3650);

/** 送信を許可するリポジトリと、その運用の方針。id 以外は省略できる */
export const repositorySchema = z.strictObject({
  /** GitHub のリポジトリの ID。名前は、削除されたあとに他人が取得できるので使わない */
  id: z.string().regex(/^\d+$/, "リポジトリの ID を数字の文字列で指定してください"),
  mainBranch: z.string().min(1).default("main"),
  /** GitHub に付ける状態（commit status）の名前。ruleset で必須にするときも、この名前を指定する */
  statusName: z.string().min(1).max(100).default("shot-viewer"),
  /** 差分があるときの状態。PR と main で分ける */
  statuses: z
    .strictObject({ pullRequest: statesSchema("failure"), main: statesSchema("success") })
    .prefault({}),
  /** PR の承認を、その PR を取り込んだ main の実行に引き継ぐ */
  inheritApprovals: z.boolean().default(true),
  /** 実行を保存する日数。main の最新の実行は、期間が過ぎても残す */
  retentionDays: z
    .strictObject({
      main: retentionDaysSchema.default(90),
      others: retentionDaysSchema.default(30),
    })
    .prefault({}),
  /** 承認できる人のメールアドレス。省略すると、画面を開ける人は全員が承認できる */
  approvers: z
    .array(z.email("メールアドレスを指定してください").toLowerCase())
    .min(1, "1 人以上を指定するか、項目を削除してください（削除すると、全員が承認できます）")
    .optional(),
});
export type Repository = z.infer<typeof repositorySchema>;

export const repositoriesSchema = z.array(repositorySchema).check((context) => {
  const ids = context.value.map(({ id }) => id);
  ids.forEach((id, index) => {
    if (ids.indexOf(id) === index) return;
    context.issues.push({
      code: "custom",
      input: id,
      path: [index, "id"],
      message: `同じ ID が重複しています: ${id}`,
    });
  });
});

/** 設定から削除したリポジトリと、手元の開発では、標準の方針を使う */
export const settingsOf = (repositories: Repository[], id: string) =>
  repositories.find((repository) => repository.id === id) ?? repositorySchema.parse({ id });

export const canApprove = ({ approvers }: Pick<Repository, "approvers">, email: string) =>
  !approvers || approvers.includes(email.toLowerCase());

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
  repositories: Pick<Repository, "id" | "mainBranch">[] | "any",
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

/** 画像 1 枚の承認または却下 */
const decisionRecordSchema = z.object({
  name: z.string(),
  decision: z.enum(["approved", "rejected"]),
  by: z.string(),
  at: z.string(),
  pullRequest: z.number().nullable(),
}) satisfies z.ZodType<DecisionRecord>;

export const reviewSchema = z.object({
  decisions: z.array(decisionRecordSchema),
  canApprove: z.boolean(),
  newerRunId: z.string().nullable(),
  isGithubOutdated: z.boolean(),
}) satisfies z.ZodType<Review>;

/** 一覧の 1 行 */
export const runSummarySchema = runSourceSchema.extend({
  id: z.string(),
  diffCount: z.number(),
  imageCount: z.number(),
  review: z.enum(["unreviewed", "rejected", "approved"]).nullable(),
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
  review: reviewSchema,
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
/** 送信の途中で止まった実行を残す期間 */
const UNFINISHED_MS = DAY_MS;

/** この日時より前に作られた実行を削除する。リポジトリごとの日時と、設定にないリポジトリの日時 */
export const expiryOf = (repositories: Repository[], now: Date) => {
  const before = ({ retentionDays: { main, others } }: Repository) => ({
    main: now.getTime() - main * DAY_MS,
    others: now.getTime() - others * DAY_MS,
  });
  return {
    unfinished: new Date(now.getTime() - UNFINISHED_MS),
    byRepository: Object.fromEntries(
      repositories.map((repository) => [repository.id, before(repository)]),
    ),
    fallback: before(repositorySchema.parse({ id: "0" })),
  };
};
export type Expiry = ReturnType<typeof expiryOf>;

export const ImagesMissing = {
  code: "RUN_IMAGES_MISSING",
  message: "まだ受け取っていない画像があります",
} as const satisfies Failure;

// 承認

export const decisions = ["approved", "rejected", "none"] as const;

/** none は取り消し。対象は名前で受け取り、ハッシュは実行の記録から取得する */
export const decisionInputSchema = z.object({
  names: z.array(name).min(1).max(5000),
  decision: z.enum(decisions),
});
export type DecisionInput = z.infer<typeof decisionInputSchema>;

export const NotApprover = {
  code: "RUN_NOT_APPROVER",
  message: "承認する権限がありません",
} as const satisfies Failure;

export const ImageNotFound = {
  code: "RUN_IMAGE_NOT_FOUND",
  message: "差分のない画像、またはこの実行にない画像が含まれています",
} as const satisfies Failure;

// GitHub への反映

export type ReviewCounts = Record<ReviewState, number>;
type ReviewedRun = { isMain: boolean; diffCount: number };

/** GitHub に付ける状態。説明は公開されるので、承認した人の名前やメールアドレスは含めない */
export const toCommitStatus = (
  run: ReviewedRun,
  counts: ReviewCounts | undefined,
  { statuses }: Pick<Repository, "statuses">,
) => {
  const states = run.isMain ? statuses.main : statuses.pullRequest;
  const review = counts && reviewStateOf(counts);
  const images = `${run.diffCount} 枚`;
  const status = {
    none: { state: "success", description: "差分はありません" },
    approved: { state: "success", description: `${images}の差分を承認済み` },
    unreviewed: { state: states.unreviewed, description: `${images}に差分があります（未確認）` },
    rejected: { state: states.rejected, description: "却下した差分があります" },
  } as const;
  const kind = review ?? "none";
  return { kind, ...status[kind] };
};
type Status = ReturnType<typeof toCommitStatus>;

/** runs.github_status の値。同じ状態を何度も送らないように、送った内容を記録する */
export const statusKeyOf = ({ kind, state }: Status, statusName: string) =>
  `${kind}/${state}/${statusName}`;
/** 反映が必要だが、まだ一度も送っていない */
export const NOT_SENT = "not-sent";

/**
 * 画面に「反映できませんでした」と表示するか。承認の状態だけを比べる。
 * 設定の変更は、過去の実行には反映しないので、失敗とは扱わない
 */
export const isGithubOutdated = (githubStatus: string | null, { kind }: Pick<Status, "kind">) =>
  githubStatus !== null && githubStatus.split("/")[0] !== kind;

type DecisionRow = Omit<DecisionRecord, "decision" | "at"> & {
  decision: (typeof decisions)[number];
  at: Date;
};
type Viewer = { repositories: Repository[]; run: { repositoryId: string }; email: string };

/** 画面が読む、承認の状態 */
export const toReview = (
  {
    decisions: rows,
    ...rest
  }: Omit<Review, "decisions" | "canApprove"> & { decisions: DecisionRow[] },
  { repositories, run, email }: Viewer,
): Review => ({
  decisions: rows.flatMap(({ decision, at, ...row }) =>
    decision === "none" ? [] : [{ ...row, decision, at: at.toISOString() }],
  ),
  canApprove: canApprove(settingsOf(repositories, run.repositoryId), email),
  ...rest,
});
