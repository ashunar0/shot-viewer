import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import type { Db } from "#/db/index";
import { runImagesTable, runsTable } from "#/db/schema";
import type { Side } from "./rules";

const LIST_LIMIT = 50;

/** 画像をすべて受け取った実行。新しい順 */
export const listRuns = (db: Db) =>
  db
    .select()
    .from(runsTable)
    .where(isNotNull(runsTable.finishedAt))
    .orderBy(desc(runsTable.createdAt))
    .limit(LIST_LIMIT);
export type Run = Awaited<ReturnType<typeof listRuns>>[number];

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
