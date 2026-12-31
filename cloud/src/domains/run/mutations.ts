import { and, eq, inArray, isNull, sql, type SQLWrapper } from "drizzle-orm";
import type { Db } from "#/db/index";
import { decisionsTable, runImagesTable, runsTable } from "#/db/schema";
import { isIn, isOrphanedDecision } from "./queries";
import { afterOf, beforeOf, toScope, type DecisionInput, type RunImage } from "./rules";

export const insertRun = (db: Db, run: typeof runsTable.$inferInsert) =>
  db.insert(runsTable).values(run);

// D1 の 1 回のクエリに渡せる値は 100 個までなので、JSON にまとめて渡す。列の順番は、表の定義と同じ
export const insertRunImages = (db: Db, runId: string, images: RunImage[]) => {
  const rows = images.map((image) => [image.name, image.kind, beforeOf(image), afterOf(image)]);
  return db.insert(runImagesTable).select(sql`
    SELECT ${runId}, value ->> 0, value ->> 1, value ->> 2, value ->> 3, key
    FROM json_each(${JSON.stringify(rows)})
  `);
};

type Finished = { now: Date; githubStatus: string | null };

export const finishRunRow = (db: Db, id: string, { now, githubStatus }: Finished) =>
  db
    .update(runsTable)
    .set({ finishedAt: now, githubStatus })
    .where(and(eq(runsTable.id, id), isNull(runsTable.finishedAt)));

export const deleteRunImagesIn = (db: Db, runIds: SQLWrapper) =>
  db.delete(runImagesTable).where(inArray(runImagesTable.runId, runIds));

export const deleteRunsIn = (db: Db, runIds: SQLWrapper) =>
  db.delete(runsTable).where(inArray(runsTable.id, runIds)).returning({ id: runsTable.id });

type DecisionValues = DecisionInput & { by: string; now: Date };

/** 差分のある画像に、承認・却下・取り消しを記録する。すでに同じ状態なら、操作した人と日時を変えない */
export const saveDecisions = (
  db: Db,
  run: typeof runsTable.$inferSelect,
  { names, decision, by, now }: DecisionValues,
) =>
  db
    .insert(decisionsTable)
    .select(
      sql`
        SELECT ${run.repositoryId}, ${toScope(run)}, ${runImagesTable.name},
          coalesce(${runImagesTable.beforeHash}, ''), coalesce(${runImagesTable.afterHash}, ''),
          ${decision}, ${by}, ${now.getTime()}, NULL
        FROM ${runImagesTable}
        WHERE ${runImagesTable.runId} = ${run.id} AND ${runImagesTable.kind} <> 'passed'
          AND ${isIn(runImagesTable.name, names)}
      `,
    )
    .onConflictDoUpdate({
      target: [
        decisionsTable.repositoryId,
        decisionsTable.scope,
        decisionsTable.name,
        decisionsTable.beforeHash,
        decisionsTable.afterHash,
      ],
      set: {
        decision: sql`excluded.decision`,
        decidedBy: sql`excluded.decided_by`,
        decidedAt: sql`excluded.decided_at`,
        fromPullRequest: sql`excluded.from_pull_request`,
      },
      setWhere: sql`${decisionsTable.decision} <> excluded.decision`,
    });

export const deleteOrphanedDecisions = (db: Db) =>
  db.delete(decisionsTable).where(isOrphanedDecision(db));

export const setGithubStatus = (db: Db, id: string, githubStatus: string | null) =>
  db.update(runsTable).set({ githubStatus }).where(eq(runsTable.id, id));

/** PR の承認のうち、実行の差分と一致するものを、実行の範囲にコピーする。すでに操作した画像は変えない */
export const copyApprovals = (db: Db, run: typeof runsTable.$inferSelect, pullRequest: number) =>
  db
    .insert(decisionsTable)
    .select(
      sql`
        SELECT ${run.repositoryId}, ${toScope(run)}, ${decisionsTable.name},
          ${decisionsTable.beforeHash}, ${decisionsTable.afterHash}, ${decisionsTable.decision},
          ${decisionsTable.decidedBy}, ${decisionsTable.decidedAt}, ${pullRequest}
        FROM ${runImagesTable}
        JOIN ${decisionsTable} ON ${decisionsTable.repositoryId} = ${run.repositoryId}
          AND ${decisionsTable.scope} = ${toScope({ ...run, pullRequest })}
          AND ${decisionsTable.name} = ${runImagesTable.name}
          AND ${decisionsTable.beforeHash} = coalesce(${runImagesTable.beforeHash}, '')
          AND ${decisionsTable.afterHash} = coalesce(${runImagesTable.afterHash}, '')
        WHERE ${runImagesTable.runId} = ${run.id} AND ${runImagesTable.kind} <> 'passed'
          AND ${decisionsTable.decision} = 'approved'
      `,
    )
    .onConflictDoNothing();
