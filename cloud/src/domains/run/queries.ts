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
} from "drizzle-orm";
import type { Db } from "#/db/index";
import { runImagesTable, runsTable } from "#/db/schema";
import { retentionMs, type PreviousInput, type Side } from "./rules";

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

/** 同じ範囲で、最後に完了した実行 */
export const findLatestRun = (db: Db, repositoryId: string, scope: string) =>
  db
    .select()
    .from(runsTable)
    .where(
      and(
        eq(runsTable.repositoryId, repositoryId),
        eq(scopeOf, scope),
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

/** 保存期間が過ぎた実行の条件。main の最新は、次の比較元になるので含めない */
const isExpired = (db: Db, now: Date) => {
  const before = (ms: number) => new Date(now.getTime() - ms);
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
    and(isNull(runsTable.finishedAt), lt(runsTable.createdAt, before(retentionMs.unfinished))),
    and(eq(runsTable.isMain, false), lt(runsTable.createdAt, before(retentionMs.others))),
    and(
      eq(runsTable.isMain, true),
      lt(runsTable.createdAt, before(retentionMs.main)),
      hasNewerMain,
    ),
  );
};

const EXPIRED_LIMIT = 50;

/** 1 回に削除する実行の ID。残りは次の日に削除する */
export const expiredRunIds = (db: Db, now: Date) =>
  db
    .select({ id: runsTable.id })
    .from(runsTable)
    .where(isExpired(db, now))
    .orderBy(runsTable.createdAt, runsTable.id)
    .limit(EXPIRED_LIMIT);

/** いずれかの実行で使われている画像の条件 */
export const isUsedInRuns = (hash: AnyColumn) => sql`${hash} IN (
  SELECT ${runImagesTable.beforeHash} FROM ${runImagesTable} WHERE ${runImagesTable.beforeHash} IS NOT NULL
  UNION
  SELECT ${runImagesTable.afterHash} FROM ${runImagesTable} WHERE ${runImagesTable.afterHash} IS NOT NULL
)`;
