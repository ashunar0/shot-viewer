import { and, eq, inArray, isNull, sql, type SQLWrapper } from "drizzle-orm";
import type { Db } from "#/db/index";
import { runImagesTable, runsTable } from "#/db/schema";
import { afterOf, beforeOf, type RunImage } from "./rules";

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

export const finishRunRow = (db: Db, id: string, now: Date) =>
  db
    .update(runsTable)
    .set({ finishedAt: now })
    .where(and(eq(runsTable.id, id), isNull(runsTable.finishedAt)));

export const deleteRunImagesIn = (db: Db, runIds: SQLWrapper) =>
  db.delete(runImagesTable).where(inArray(runImagesTable.runId, runIds));

export const deleteRunsIn = (db: Db, runIds: SQLWrapper) =>
  db.delete(runsTable).where(inArray(runsTable.id, runIds)).returning({ id: runsTable.id });
