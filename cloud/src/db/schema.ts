import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { imageKinds } from "#/domains/run/rules";

// image

/** R2 に保存した画像 */
export const imagesTable = sqliteTable("images", {
  /** 画像の内容の SHA-256 */
  hash: text("hash").primaryKey(),
  /** R2 のキー。保存するたびに変わるので、削除と保存が重なっても、新しいファイルは消えない */
  key: text("key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

// run

/** 撮影と比較の 1 回の実行 */
export const runsTable = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    /** GitHub のリポジトリの ID。名前を変更しても変わらない */
    repositoryId: text("repository_id").notNull(),
    repository: text("repository").notNull(),
    branch: text("branch").notNull(),
    commit: text("commit").notNull(),
    /** PR の番号。push なら null */
    pullRequest: integer("pull_request"),
    /** main への push。比較元に使うのは、この実行だけ */
    isMain: integer("is_main", { mode: "boolean" }).notNull(),
    imageCount: integer("image_count").notNull(),
    /** 変更・追加・削除された画像の数 */
    diffCount: integer("diff_count").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** 画像をすべて受け取った日時。null の間は、画面に表示しない */
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("runs_created_at").on(table.createdAt)],
);

export const runImagesTable = sqliteTable(
  "run_images",
  {
    runId: text("run_id")
      .notNull()
      .references(() => runsTable.id),
    /** 画像のファイル名 */
    name: text("name").notNull(),
    kind: text("kind", { enum: imageKinds }).notNull(),
    beforeHash: text("before_hash"),
    afterHash: text("after_hash"),
    /** reg-cli の結果での順番 */
    position: integer("position").notNull(),
  },
  (table) => [primaryKey({ columns: [table.runId, table.name] })],
);
