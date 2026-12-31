import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { open } from "./fixtures";

it("承認の前からあるデータは、移行したあとも表示でき、未確認になる", async () => {
  const { results: tables } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'",
  ).all<{ name: string }>();
  // 外部キーの参照元から削除する
  for (const name of ["run_images", ...tables.map((table) => table.name)]) {
    await env.DB.exec(`DROP TABLE IF EXISTS "${name}"`);
  }
  const [initial, ...later] = env.TEST_MIGRATIONS;
  await applyD1Migrations(env.DB, [initial!], "old_migrations");
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO runs VALUES ('old', '1001', 'owner/repo', 'main', 'c', NULL, 1, 2, 1, 1, 2)`,
    ),
    env.DB.prepare(
      `INSERT INTO run_images VALUES ('old', 'a.png', 'added', NULL, 'h', 0), ('old', 'p.png', 'passed', NULL, 'h', 1)`,
    ),
  ]);

  await applyD1Migrations(env.DB, [initial!, ...later], "old_migrations");

  const report = await open("/runs/old/report.json");
  expect(await report.json()).toMatchObject({
    added: ["a.png"],
    passedCount: 1,
    review: { decisions: [] },
  });
  expect(await (await open("/runs.json")).json()).toMatchObject([
    { id: "old", review: "unreviewed" },
  ]);
});
