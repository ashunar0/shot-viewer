import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { cron } from "#/crons/cleanUp";
import { repositoriesSchema } from "#/domains/run/rules";
import { makeDeps } from "#/main";
import {
  commitOf,
  hashOf,
  open,
  operate,
  OTHER_REPOSITORY_ID,
  pullRequestClaims,
  pushClaims,
  REPOSITORY_ID,
  repositoriesWith,
  send,
  sendImage,
  uploadRun,
} from "./fixtures";

const NOW = new Date("2027-06-01T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const cleanUp = (repositories = repositoriesWith()) =>
  cron.run({ deps: { ...makeDeps(env), repositories }, now: NOW });

const exists = async (id: string) => (await open(`/runs/${id}/report.json`)).status === 200;
const filesOf = async (content: string) =>
  (await env.IMAGES.list({ prefix: `images/${await hashOf(content)}/` })).objects.length;

it("期限が過ぎた実行と、使われなくなった画像だけを削除する", async () => {
  const main = (character: string, days: number, repositoryId?: string) => ({
    claims: pushClaims(commitOf(character), "main", repositoryId),
    now: daysAgo(days),
  });
  const pr = (days: number) => ({ claims: pullRequestClaims(1), now: daysAgo(days) });

  const oldMain = await uploadRun({ "a.png": "main だけ", "b.png": "共通" }, main("1", 100));
  const oldPr = await uploadRun({ "a.png": "PR だけ", "b.png": "共通" }, pr(31));
  const newPr = await uploadRun({ "a.png": "新しい PR" }, pr(29));
  const newMain = await uploadRun({ "a.png": "新しい main", "b.png": "共通" }, main("2", 89));
  // 最新なので、期限が過ぎていても残す
  const latest = await uploadRun({ "a.png": "最新" }, main("3", 200, OTHER_REPOSITORY_ID));

  await cleanUp();

  expect(await Promise.all([oldMain, oldPr].map(exists))).toEqual([false, false]);
  expect(await Promise.all([newPr, newMain, latest].map(exists))).toEqual([true, true, true]);
  expect(await Promise.all(["main だけ", "PR だけ"].map(filesOf))).toEqual([0, 0]);
  expect(await Promise.all(["共通", "新しい PR", "新しい main", "最新"].map(filesOf))).toEqual([
    1, 1, 1, 1,
  ]);
});

it("送信の途中で止まった実行は、1 日で削除する", async () => {
  const images = [{ kind: "added", name: "a.png", after: await hashOf("途中") }];
  const claims = pushClaims(commitOf("4"));
  // main の最新でも、完了していなければ比較元にならない
  const stopped = await (
    await send("/api/runs", { images }, { claims, now: daysAgo(2) })
  ).json<{ id: string }>();
  await sendImage("途中", { now: daysAgo(2) });
  const sending = await (
    await send("/api/runs", { images: [] }, { claims, now: NOW })
  ).json<{ id: string }>();

  await cleanUp();

  expect((await send(`/api/runs/${stopped.id}/finish`)).status).toBe(404);
  expect((await send(`/api/runs/${sending.id}/finish`)).status).toBe(200);
  expect(await filesOf("途中")).toBe(0);
});

it("送ったばかりの画像と、送信中の実行が使う画像は、削除しない", async () => {
  await sendImage("送ったばかり", { now: NOW });
  await sendImage("以前の画像", { now: daysAgo(50) });
  const images = [{ kind: "added", name: "a.png", after: await hashOf("以前の画像") }];
  const { id, missing } = await (
    await send("/api/runs", { images }, { now: NOW })
  ).json<{ id: string; missing: string[] }>();
  expect(missing).toEqual([]);

  await cleanUp();

  expect(await filesOf("送ったばかり")).toBe(1);
  expect((await send(`/api/runs/${id}/finish`)).status).toBe(200);
  expect(await (await open(`/runs/${id}/image/after/a.png`)).text()).toBe("以前の画像");
});

it("ファイルを消している間に同じ画像が送られても、新しいファイルは残る", async () => {
  await sendImage("重なり", { now: daysAgo(50) });
  const deps = makeDeps(env);
  let id = "";
  // 記録を消したあと、ファイルを消す直前に、同じ画像を使う実行が送られる
  const images = new Proxy(deps.images, {
    get(bucket, property) {
      if (property !== "delete") {
        const value: unknown = Reflect.get(bucket, property);
        return typeof value === "function" ? (value.bind(bucket) as unknown) : value;
      }
      return async (keys: string[]) => {
        if (!id) id = await uploadRun({ "a.png": "重なり" }, { now: NOW });
        await bucket.delete(keys);
      };
    },
  });

  await cron.run({ deps: { ...deps, images }, now: NOW });

  expect(id).not.toBe("");
  expect(await (await open(`/runs/${id}/image/after/a.png`)).text()).toBe("重なり");
  expect(await filesOf("重なり")).toBe(1);
});

it("保存期間を、リポジトリごとの設定で変更できる", async () => {
  const pr = (days: number, id?: string) => ({
    claims: { ...pullRequestClaims(2), repository_id: id ?? REPOSITORY_ID },
    now: daysAgo(days),
  });
  const [shortened, other] = [
    await uploadRun({}, pr(8)),
    await uploadRun({}, pr(8, OTHER_REPOSITORY_ID)),
  ];
  const extended = await uploadRun({}, pr(40, OTHER_REPOSITORY_ID));
  const main = await uploadRun({}, { claims: pushClaims(commitOf("9")), now: daysAgo(20) });
  await uploadRun({}, { claims: pushClaims(commitOf("a")), now: daysAgo(1) });

  await cleanUp(
    repositoriesSchema.parse([
      { id: REPOSITORY_ID, retentionDays: { main: 14, others: 7 } },
      { id: OTHER_REPOSITORY_ID, retentionDays: { others: 60 } },
    ]),
  );

  expect(await Promise.all([shortened, main].map(exists))).toEqual([false, false]);
  expect(await Promise.all([other, extended].map(exists))).toEqual([true, true]);
});

it("承認の記録は、同じ PR の実行がすべて削除されたときに削除する", async () => {
  const pr = (number: number, days: number) => ({
    claims: pullRequestClaims(number),
    now: daysAgo(days),
  });
  const approve = (id: string) =>
    operate("PUT", `/runs/${id}/decisions`, { names: ["a.png"], decision: "approved" });
  await approve(await uploadRun({ "a.png": "a" }, pr(31, 40)));
  await uploadRun({ "a.png": "a" }, pr(31, 5));
  await approve(await uploadRun({ "a.png": "a" }, pr(32, 40)));

  await cleanUp();

  const { results } = await env.DB.prepare(
    "SELECT scope FROM decisions WHERE scope IN ('pr/31', 'pr/32')",
  ).all();
  expect(results).toEqual([{ scope: "pr/31" }]);
});
