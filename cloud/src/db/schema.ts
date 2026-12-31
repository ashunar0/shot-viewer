import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { decisions, imageKinds } from "#/domains/run/rules";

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
    /** 最後に GitHub に反映した状態。値の意味は rules.ts の statusKeyOf を参照 */
    githubStatus: text("github_status"),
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
  (table) => [
    primaryKey({ columns: [table.runId, table.name] }),
    // 一覧で実行ごとの承認の状態を調べるときに、差分のない画像まで読まない
    index("run_images_diffs")
      .on(table.runId)
      .where(sql`${table.kind} <> 'passed'`),
  ],
);

/** 画像ごとの、最後の承認・却下・取り消し */
export const decisionsTable = sqliteTable(
  "decisions",
  {
    repositoryId: text("repository_id").notNull(),
    /** 引き継ぐ範囲。rules.ts の toScope の値 */
    scope: text("scope").notNull(),
    name: text("name").notNull(),
    // 画像がなければ空の文字列。NULL は、主キーで同じ値とみなされない
    beforeHash: text("before_hash").notNull(),
    afterHash: text("after_hash").notNull(),
    decision: text("decision", { enum: decisions }).notNull(),
    /** 操作した人のメールアドレス */
    decidedBy: text("decided_by").notNull(),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }).notNull(),
    /** 承認を引き継いだ PR の番号 */
    fromPullRequest: integer("from_pull_request"),
  },
  (table) => [
    primaryKey({
      columns: [table.repositoryId, table.scope, table.name, table.beforeHash, table.afterHash],
    }),
  ],
);
