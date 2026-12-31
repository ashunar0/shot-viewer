import {
  aliasedTable,
  and,
  desc,
  eq,
  exists,
  gt,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import type { Db } from "#/db/index";
import { decisionsTable, runImagesTable, runsTable } from "#/db/schema";
import { reviewStateOf } from "../../../../src/domains/report/rules";
import {
  isGithubOutdated,
  toScope,
  type DecisionInput,
  type Expiry,
  type PreviousInput,
  type ReviewCounts,
  type Side,
} from "./rules";

// D1 の 1 回のクエリに渡せる値は 100 個までなので、JSON にまとめて渡す
export const isIn = (column: AnyColumn, values: string[]) =>
  sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;

const LIST_LIMIT = 50;

/** 画像をすべて受け取った実行。新しい順 */
export const listRuns = (db: Db) =>
  db
    .select()
    .from(runsTable)
    .where(isNotNull(runsTable.finishedAt))
    .orderBy(desc(runsTable.createdAt))
    .limit(LIST_LIMIT);

export const findRun = (db: Db, id: string) =>
  db.select().from(runsTable).where(eq(runsTable.id, id)).get();

export const findFinishedRun = (db: Db, id: string) =>
  db
    .select()
    .from(runsTable)
    .where(and(eq(runsTable.id, id), isNotNull(runsTable.finishedAt)))
    .get();

/** reg-cli の結果と同じ順（受け取った順）に並べる */
export const listRunImages = (db: Db, runId: string) =>
  db
    .select()
    .from(runImagesTable)
    .where(eq(runImagesTable.runId, runId))
    .orderBy(runImagesTable.position);

/** 差分のある画像のハッシュ。差分のない画像は、手元の shot-viewer と同じく表示しない */
export const findShownHash = async (db: Db, runId: string, side: Side, name: string) => {
  const image = await db
    .select()
    .from(runImagesTable)
    .innerJoin(runsTable, eq(runsTable.id, runImagesTable.runId))
    .where(
      and(
        eq(runImagesTable.runId, runId),
        eq(runImagesTable.name, name),
        ne(runImagesTable.kind, "passed"),
        isNotNull(runsTable.finishedAt),
      ),
    )
    .get();
  return (
    (side === "before" ? image?.run_images.beforeHash : image?.run_images.afterHash) ?? undefined
  );
};

/** main の実行のうち、commits の先頭に近いコミットのもの。同じコミットなら新しいもの */
export const findBaseline = async (db: Db, repositoryId: string, commits: string[]) => {
  const commit = sql`json_each(${JSON.stringify(commits)})`;
  return db
    .select({ id: runsTable.id, commit: runsTable.commit })
    .from(runsTable)
    .innerJoin(commit, sql`json_each.value = ${runsTable.commit}`)
    .where(
      and(
        eq(runsTable.repositoryId, repositoryId),
        eq(runsTable.isMain, true),
        isNotNull(runsTable.finishedAt),
      ),
    )
    .orderBy(sql`json_each.key`, desc(runsTable.createdAt))
    .limit(1)
    .get();
};

/** rules.ts の toScope と同じ値 */
const scopeOf = sql<string>`CASE WHEN ${runsTable.pullRequest} IS NULL
  THEN 'commit/' || ${runsTable.commit} ELSE 'pr/' || ${runsTable.pullRequest} END`;

/** 同じ範囲で、最後に完了した実行。commit を渡すと、そのコミットの実行だけから探す */
export const findLatestRun = (db: Db, repositoryId: string, scope: string, commit?: string) =>
  db
    .select()
    .from(runsTable)
    .where(
      and(
        eq(runsTable.repositoryId, repositoryId),
        eq(scopeOf, scope),
        commit ? eq(runsTable.commit, commit) : undefined,
        isNotNull(runsTable.finishedAt),
      ),
    )
    .orderBy(desc(runsTable.createdAt))
    .limit(1)
    .get();

/** 実行の中の、名前と変更前が同じ画像の、変更後のハッシュ */
export const listAfterHashes = (db: Db, runId: string, images: PreviousInput["images"]) =>
  db.all<{ name: string; hash: string }>(sql`
    SELECT ${runImagesTable.name} AS name, ${runImagesTable.afterHash} AS hash
    FROM json_each(${JSON.stringify(images)}) AS input
    JOIN ${runImagesTable} ON ${runImagesTable.runId} = ${runId}
      AND ${runImagesTable.name} = input.value ->> 'name'
      AND ${runImagesTable.beforeHash} IS input.value ->> 'before'
    WHERE ${runImagesTable.kind} <> 'passed' AND ${runImagesTable.afterHash} IS NOT NULL
  `);

// 部分索引を使うには、値を引数で渡さず、索引の定義と同じ式を書く
const isDiff = sql`${runImagesTable.kind} <> 'passed'`;

/** 実行の画像と、その承認の記録を対応させる条件 */
const matchesDecision = and(
  eq(decisionsTable.repositoryId, runsTable.repositoryId),
  eq(decisionsTable.scope, scopeOf),
  eq(decisionsTable.name, runImagesTable.name),
  eq(decisionsTable.beforeHash, sql`coalesce(${runImagesTable.beforeHash}, '')`),
  eq(decisionsTable.afterHash, sql`coalesce(${runImagesTable.afterHash}, '')`),
  ne(decisionsTable.decision, "none"),
);

/** 実行の画像のうち、承認または却下されたもの。names を渡すと、その画像だけ */
const listDecisions = (db: Db, runId: string, names?: string[]) =>
  db
    .select({
      name: decisionsTable.name,
      decision: decisionsTable.decision,
      by: decisionsTable.decidedBy,
      at: decisionsTable.decidedAt,
      pullRequest: decisionsTable.fromPullRequest,
    })
    .from(runImagesTable)
    .innerJoin(runsTable, eq(runsTable.id, runImagesTable.runId))
    .innerJoin(decisionsTable, matchesDecision)
    .where(and(eq(runImagesTable.runId, runId), isDiff, names && isIn(runImagesTable.name, names)))
    .orderBy(runImagesTable.position);

/** 承認の状態と、同じ範囲のより新しい実行。names を渡すと、その画像の状態だけを返す */
export const findReview = async (db: Db, run: typeof runsTable.$inferSelect, names?: string[]) => {
  const [decisions, latest] = await Promise.all([
    listDecisions(db, run.id, names),
    findLatestRun(db, run.repositoryId, toScope(run)),
  ]);
  const newer = latest && latest.createdAt > run.createdAt ? latest : undefined;
  // GitHub の状態は PR の最後のコミットに付くので、古い実行の画面でも、新しい実行の状態を調べる
  const target = newer ?? (await findRun(db, run.id));
  const counts = target && (await countReviews(db, [target.id])).get(target.id);
  return {
    decisions,
    newerRunId: newer?.id ?? null,
    isGithubOutdated:
      !!target &&
      isGithubOutdated(target.githubStatus, { kind: (counts && reviewStateOf(counts)) ?? "none" }),
  };
};

/** 実行ごとの、未確認・却下・承認済みの画像の数。差分のない実行は含まない */
export const countReviews = async (db: Db, runIds: string[]) => {
  const count = (condition: SQL) => sql<number>`count(*) FILTER (WHERE ${condition})`;
  const rows = await db
    .select({
      runId: runImagesTable.runId,
      unreviewed: count(isNull(decisionsTable.decision)),
      rejected: count(eq(decisionsTable.decision, "rejected")),
      approved: count(eq(decisionsTable.decision, "approved")),
    })
    .from(runImagesTable)
    .innerJoin(runsTable, eq(runsTable.id, runImagesTable.runId))
    .leftJoin(decisionsTable, matchesDecision)
    .where(and(isIn(runImagesTable.runId, runIds), isDiff))
    .groupBy(runImagesTable.runId);
  return new Map<string, ReviewCounts>(rows.map(({ runId, ...counts }) => [runId, counts]));
};

/** 名前のうち、実行の差分のある画像に含まれる数 */
export const countDiffImages = async (db: Db, runId: string, names: DecisionInput["names"]) => {
  const row = await db
    .select({ count: sql<number>`count(*)` })
    .from(runImagesTable)
    .where(and(eq(runImagesTable.runId, runId), isDiff, isIn(runImagesTable.name, names)))
    .get();
  return row?.count ?? 0;
};

/** 同じ範囲で最後に承認または却下した、名前と変更前が同じ画像の、変更後のハッシュ */
export const listDecidedHashes = (
  db: Db,
  repositoryId: string,
  scope: string,
  images: PreviousInput["images"],
  decisions: ("approved" | "rejected")[],
) =>
  db.all<{ name: string; hash: string }>(sql`
    SELECT name, hash FROM (
      SELECT ${decisionsTable.name} AS name, ${decisionsTable.afterHash} AS hash,
        row_number() OVER (
          PARTITION BY ${decisionsTable.name} ORDER BY ${decisionsTable.decidedAt} DESC
        ) AS rank
      FROM json_each(${JSON.stringify(images)}) AS input
      JOIN ${decisionsTable} ON ${decisionsTable.repositoryId} = ${repositoryId}
        AND ${decisionsTable.scope} = ${scope}
        AND ${decisionsTable.name} = input.value ->> 'name'
        AND ${decisionsTable.beforeHash} = coalesce(input.value ->> 'before', '')
      WHERE ${isIn(decisionsTable.decision, decisions)} AND ${decisionsTable.afterHash} <> ''
    ) WHERE rank = 1
  `);

/** 実行がすべて削除された範囲の、承認の記録の条件 */
export const isOrphanedDecision = (db: Db) =>
  sql`(${decisionsTable.repositoryId}, ${decisionsTable.scope}) NOT IN ${db
    .select({ repositoryId: runsTable.repositoryId, scope: scopeOf })
    .from(runsTable)}`;

/** 保存期間が過ぎた実行の条件。main の最新は、次の比較元になるので含めない */
const isExpired = (db: Db, { unfinished, byRepository, fallback }: Expiry) => {
  /** 列のリポジトリの、削除する日時 */
  const expiresBefore = (kind: "main" | "others") => sql`coalesce(
    ${JSON.stringify(byRepository)} ->> ('$."' || ${runsTable.repositoryId} || ${`".${kind}`}),
    ${fallback[kind]}
  )`;
  const newer = aliasedTable(runsTable, "newer");
  const hasNewerMain = exists(
    db
      .select({ id: newer.id })
      .from(newer)
      .where(
        and(
          eq(newer.repositoryId, runsTable.repositoryId),
          eq(newer.isMain, true),
          isNotNull(newer.finishedAt),
          gt(newer.createdAt, runsTable.createdAt),
        ),
      ),
  );
  return or(
    and(isNull(runsTable.finishedAt), lt(runsTable.createdAt, unfinished)),
    and(eq(runsTable.isMain, false), sql`${runsTable.createdAt} < ${expiresBefore("others")}`),
    and(
      eq(runsTable.isMain, true),
      sql`${runsTable.createdAt} < ${expiresBefore("main")}`,
      hasNewerMain,
    ),
  );
};

const EXPIRED_LIMIT = 50;

/** 1 回に削除する実行の ID。残りは次の日に削除する */
export const expiredRunIds = (db: Db, expiry: Expiry) =>
  db
    .select({ id: runsTable.id })
    .from(runsTable)
    .where(isExpired(db, expiry))
    .orderBy(runsTable.createdAt, runsTable.id)
    .limit(EXPIRED_LIMIT);

/** いずれかの実行で使われている画像の条件 */
export const isUsedInRuns = (hash: AnyColumn) => sql`${hash} IN (
  SELECT ${runImagesTable.beforeHash} FROM ${runImagesTable} WHERE ${runImagesTable.beforeHash} IS NOT NULL
  UNION
  SELECT ${runImagesTable.afterHash} FROM ${runImagesTable} WHERE ${runImagesTable.afterHash} IS NOT NULL
)`;
