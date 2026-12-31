import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";
import { countReviews } from "#/domains/run/index";
import type { Review, RunSummary } from "../../src/domains/report/rules";
import {
  accessToken,
  commitOf,
  hashOf,
  open,
  operate,
  ORIGIN,
  pullRequestClaims,
  pushClaims,
  repositoriesWith,
  send,
  uploaderToken,
  uploadRun,
} from "./fixtures";

const at = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
const pr = (number: number, hour = 0) => ({ claims: pullRequestClaims(number), now: at(hour) });

const decide = (id: string, names: string[], decision: string, options = {}) =>
  operate("PUT", `/runs/${id}/decisions`, { names, decision }, options);
const reviewOf = async (id: string) =>
  (await (await open(`/runs/${id}/report.json`)).json<{ review: Review }>()).review;
/** 名前ごとの状態。未確認の画像は含まない */
const statesOf = async (id: string) =>
  Object.fromEntries((await reviewOf(id)).decisions.map((row) => [row.name, row.decision]));
const listStateOf = async (id: string) =>
  (await (await open("/runs.json")).json<RunSummary[]>()).find((run) => run.id === id)?.review;

describe("承認・却下・取り消し", () => {
  it("操作した画像だけを記録し、送った画像の状態を返す", async () => {
    const id = await uploadRun({ "a.png": "a", "b.png": "b", "c.png": "c" }, pr(201));
    expect(await listStateOf(id)).toBe("unreviewed");

    const res = await decide(id, ["a.png", "b.png"], "approved", { now: at(1) });

    expect(await res.json()).toEqual({
      decisions: ["a.png", "b.png"].map((name) => ({
        name,
        decision: "approved",
        by: "a@example.com",
        at: at(1).toISOString(),
        pullRequest: null,
      })),
      canApprove: true,
      newerRunId: null,
      isGithubOutdated: false,
    });
    expect(await listStateOf(id)).toBe("unreviewed");

    await decide(id, ["c.png"], "rejected");
    expect(await statesOf(id)).toEqual({
      "a.png": "approved",
      "b.png": "approved",
      "c.png": "rejected",
    });
    expect(await listStateOf(id)).toBe("rejected");

    await decide(id, ["c.png"], "approved");
    expect(await listStateOf(id)).toBe("approved");

    expect((await (await decide(id, ["a.png"], "none")).json<Review>()).decisions).toEqual([]);
    expect(await statesOf(id)).toEqual({ "b.png": "approved", "c.png": "approved" });
    expect(await listStateOf(id)).toBe("unreviewed");
  });

  it("すでに同じ状態なら、操作した人と日時を変えない", async () => {
    const id = await uploadRun({ "a.png": "a" }, pr(202));
    await decide(id, ["a.png"], "approved", { now: at(1) });
    await decide(id, ["a.png"], "approved", { now: at(2), email: "b@example.com" });
    expect((await reviewOf(id)).decisions[0]).toMatchObject({
      by: "a@example.com",
      at: at(1).toISOString(),
    });

    await decide(id, ["a.png"], "rejected", { now: at(3), email: "b@example.com" });
    expect((await reviewOf(id)).decisions[0]).toMatchObject({
      by: "b@example.com",
      at: at(3).toISOString(),
    });
  });

  it("差分のない画像、実行にない画像、完了していない実行は対象にしない", async () => {
    const id = await uploadRun({ "a.png": "a" }, pr(203));
    expect((await decide(id, ["a.png", "unknown.png"], "approved")).status).toBe(422);
    expect(await statesOf(id)).toEqual({});
    expect((await decide(id, [], "approved")).status).toBe(400);
    expect((await decide(id, ["a.png"], "accepted")).status).toBe(400);
    expect((await decide("unknown", ["a.png"], "approved")).status).toBe(404);

    const images = [{ kind: "passed", name: "p.png", after: await hashOf("a") }];
    const passed = await (await send("/api/runs", { images }, pr(203))).json<{ id: string }>();
    expect((await decide(passed.id, ["p.png"], "approved")).status).toBe(404);
    await send(`/api/runs/${passed.id}/finish`, {}, pr(203));
    expect((await decide(passed.id, ["p.png"], "approved")).status).toBe(422);
    expect(await listStateOf(passed.id)).toBeNull();
  });

  it("design-css と同じ 928 枚を、1 回で承認できる", async () => {
    const images = Object.fromEntries(
      Array.from({ length: 928 }, (_, index) => [
        `日本語の名前--hisui-light-${index}.png`,
        "同じ内容",
      ]),
    );
    const id = await uploadRun(images, pr(204));
    const res = await decide(id, Object.keys(images), "approved");
    expect((await res.json<Review>()).decisions).toHaveLength(928);
    expect(await listStateOf(id)).toBe("approved");
  });
});

describe("引き継ぎ", () => {
  it("同じ PR の次の実行に、内容が同じ画像の承認と却下を引き継ぐ", async () => {
    const first = await uploadRun({ "a.png": "a", "b.png": "b", "c.png": "c" }, pr(211, 1));
    await decide(first, ["a.png", "c.png"], "approved");
    await decide(first, ["b.png"], "rejected");

    const second = await uploadRun(
      { "a.png": "a", "b.png": "b", "c.png": "変更した c" },
      pr(211, 2),
    );

    expect(await statesOf(second)).toEqual({ "a.png": "approved", "b.png": "rejected" });
    expect((await reviewOf(first)).newerRunId).toBe(second);
    expect((await reviewOf(second)).newerRunId).toBeNull();

    // 前の実行の画面で操作しても、内容が同じなら新しい実行に反映する
    await decide(first, ["a.png"], "none");
    expect(await statesOf(second)).toEqual({ "b.png": "rejected" });
  });

  it("変更前の画像が変わったら、確認し直す", async () => {
    const run = async (before: string, hour: number) => {
      const images = [
        {
          kind: "changed",
          name: "a.png",
          before: await hashOf(before),
          after: await hashOf("after"),
        },
      ];
      await uploadRun({ "x.png": before, "y.png": "after" }, pr(299));
      const { id } = await (
        await send("/api/runs", { images }, pr(212, hour))
      ).json<{ id: string }>();
      await send(`/api/runs/${id}/finish`, {}, pr(212, hour));
      return id;
    };
    await decide(await run("before 1", 1), ["a.png"], "approved");
    expect(await statesOf(await run("before 1", 2))).toEqual({ "a.png": "approved" });
    expect(await statesOf(await run("before 2", 3))).toEqual({});
  });

  it("別の PR と、別のコミットには引き継がない", async () => {
    await decide(await uploadRun({ "a.png": "a" }, pr(213)), ["a.png"], "approved");
    expect(await statesOf(await uploadRun({ "a.png": "a" }, pr(214)))).toEqual({});

    const push = (character: string) => ({ claims: pushClaims(commitOf(character)) });
    await decide(await uploadRun({ "a.png": "a" }, push("5")), ["a.png"], "approved");
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("6")))).toEqual({});
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("5")))).toEqual({
      "a.png": "approved",
    });
  });

  it("CI には、最後に承認または却下した画像を、前回の画像より先に返す", async () => {
    await decide(await uploadRun({ "a.png": "承認済み" }, pr(215, 1)), ["a.png"], "approved", {
      now: at(1),
    });
    const second = await uploadRun({ "a.png": "前回" }, pr(215, 2));
    const find = async () => {
      const images = [{ name: "a.png", before: null }];
      const res = await send("/api/runs/find-previous", { images }, pr(215));
      return (await res.json<{ images: { hash: string }[] }>()).images.map(({ hash }) => hash);
    };
    const [approved, previous] = [await hashOf("承認済み"), await hashOf("前回")];
    expect(await find()).toEqual([approved, previous]);

    await decide(second, ["a.png"], "rejected", { now: at(2) });
    expect(await find()).toEqual([previous]);
    await decide(second, ["a.png"], "none", { now: at(3) });
    expect(await find()).toEqual([approved, previous]);
  });
});

describe("保護", () => {
  it.each([
    ["証明がない", async () => ({ Origin: ORIGIN }), 401],
    [
      "CI のトークン",
      async () => ({ Origin: ORIGIN, Authorization: `Bearer ${await uploaderToken()}` }),
      401,
    ],
    [
      "別のサイトからの送信",
      async () => ({ Origin: "https://evil.example.com", ...(await login()) }),
      403,
    ],
    [
      "同じドメインの別のサブドメイン",
      async () => ({ Origin: "https://a.vrt.example.com", ...(await login()) }),
      403,
    ],
    ["Origin がない", login, 403],
  ])("%s場合は拒否する", async (_, headersOf, status) => {
    const id = await uploadRun({ "a.png": "a" }, pr(221));
    const headers = { "Content-Type": "application/json", ...(await headersOf()) } as HeadersInit;
    expect((await decide(id, ["a.png"], "approved", { headers })).status).toBe(status);
    expect(await statesOf(id)).toEqual({});
  });

  it("フォームで送れる形式は拒否する", async () => {
    const id = await uploadRun({ "a.png": "a" }, pr(222));
    const headers = {
      Origin: ORIGIN,
      "Content-Type": "text/plain",
      ...(await login()),
    } as HeadersInit;
    expect((await decide(id, ["a.png"], "approved", { headers })).status).toBe(400);
  });

  it("承認できる人を限定できる。省略すると、画面を開ける全員になる", async () => {
    const id = await uploadRun({ "a.png": "a" }, pr(223));
    const deps = { repositories: repositoriesWith({ approvers: ["b@example.com"] }) };

    const refused = await decide(id, ["a.png"], "approved", { deps });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: "RUN_NOT_APPROVER" } });
    const report = await open(`/runs/${id}/report.json`, deps);
    expect((await report.json<{ review: Review }>()).review.canApprove).toBe(false);

    expect((await decide(id, ["a.png"], "approved", { deps, email: "B@example.com" })).status).toBe(
      200,
    );
  });

  it("画面を、別のサイトに埋め込めないようにする", async () => {
    const id = await uploadRun({ "a.png": "a" }, pr(224));
    for (const path of ["/", `/runs/${id}`]) {
      const res = await open(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    }
  });
});

it("一覧の集計では、差分のない画像を読まない", async () => {
  const queries: { sql: string; params: unknown[] }[] = [];
  const logger = {
    logQuery: (sql: string, params: unknown[]) => void queries.push({ sql, params }),
  };
  await countReviews(drizzle(env.DB, { logger }), ["1"]);
  const [query] = queries;
  const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${query!.sql}`)
    .bind(...query!.params)
    .all<{ detail: string }>();
  const plan = results.map(({ detail }) => detail).join("\n");
  expect(plan).toMatch(/SEARCH run_images USING INDEX run_images_diffs/);
  expect(plan).toMatch(/SEARCH decisions USING INDEX/);
  expect(plan).not.toMatch(/SCAN (run_images|decisions|runs)/);
});

async function login() {
  return { "Cf-Access-Jwt-Assertion": await accessToken() };
}
