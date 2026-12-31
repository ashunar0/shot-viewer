import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import {
  commitOf,
  hashOf,
  open,
  OTHER_REPOSITORY_ID,
  pullRequestClaims,
  pushClaims,
  send,
  sendImage,
  uploadRun,
} from "./fixtures";

const inputOf = async (prefix: string) => ({
  images: [
    {
      kind: "changed",
      name: "sub/日本語 100% #1.png",
      before: await hashOf(`${prefix}1`),
      after: await hashOf(`${prefix}2`),
    },
    { kind: "added", name: "added.png", after: await hashOf(`${prefix}3`) },
    { kind: "deleted", name: "deleted.png", before: await hashOf(`${prefix}4`) },
    // 変更前の画像と同じ内容
    { kind: "passed", name: "passed.png", after: await hashOf(`${prefix}1`) },
  ],
});

const start = async (input: unknown) => {
  const res = await send("/api/runs", input);
  expect(res.status).toBe(200);
  return res.json<{ id: string; missing: string[] }>();
};

/** 画像の送信まで済ませて、実行の ID を返す */
const upload = async (prefix: string) => {
  const { id } = await start(await inputOf(prefix));
  for (const number of [1, 2, 3, 4])
    expect((await sendImage(`${prefix}${number}`)).status).toBe(200);
  expect((await send(`/api/runs/${id}/finish`)).status).toBe(200);
  return id;
};

const image = (id: string, side: string, name: string) =>
  open(`/runs/${id}/image/${side}/${encodeURIComponent(name)}`);

it("送信した結果を、画面が読む形で返す", async () => {
  const id = await upload("a");

  const report = await open(`/runs/${id}/report.json`);
  expect(await report.json()).toEqual({
    changed: ["sub/日本語 100% #1.png"],
    added: ["added.png"],
    deleted: ["deleted.png"],
    passed: ["passed.png"],
    passedCount: 1,
    run: {
      repository: "owner/repo-1001",
      branch: "main",
      commit: commitOf("a"),
      pullRequest: null,
      createdAt: expect.any(String) as string,
    },
    review: { decisions: [], canApprove: true, newerRunId: null, isGithubOutdated: false },
  });
  const before = await image(id, "before", "sub/日本語 100% #1.png");
  expect(before.headers.get("Content-Type")).toBe("image/png");
  expect(await before.text()).toBe("a1");
  expect(await (await image(id, "after", "sub/日本語 100% #1.png")).text()).toBe("a2");
  expect(await (await image(id, "after", "added.png")).text()).toBe("a3");
  expect(await (await image(id, "before", "deleted.png")).text()).toBe("a4");
  const runs = await (await open("/runs.json")).json<{ id: string; diffCount: number }[]>();
  expect(runs.find((run) => run.id === id)).toMatchObject({ diffCount: 3, imageCount: 4 });
});

it("手元の shot-viewer が配信しない画像は、配信しない", async () => {
  const id = await upload("b");

  for (const [side, name] of [
    ["after", "passed.png"],
    ["before", "added.png"],
    ["after", "deleted.png"],
    ["after", "unlisted.png"],
  ] as const) {
    expect((await image(id, side, name)).status).toBe(404);
  }
});

it("同じ結果をもう一度送っても、画像は増えない", async () => {
  const first = await start(await inputOf("c"));
  expect(first.missing.toSorted()).toEqual(
    (await Promise.all(["c1", "c2", "c3", "c4"].map(hashOf))).toSorted(),
  );
  await upload("c");
  const count = async () => (await env.IMAGES.list()).objects.length;
  const before = await count();

  const second = await start(await inputOf("c"));

  expect(second.missing).toEqual([]);
  expect((await send(`/api/runs/${second.id}/finish`)).status).toBe(200);
  expect(await count()).toBe(before);
});

it("画像がそろうまでは、完了にも表示もできない", async () => {
  const { id } = await start(await inputOf("d"));

  expect((await send(`/api/runs/${id}/finish`)).status).toBe(409);
  expect((await open(`/runs/${id}`)).status).toBe(404);
  expect((await open(`/runs/${id}/report.json`)).status).toBe(404);
  expect((await send("/api/runs/unknown/finish")).status).toBe(404);
});

it("内容がハッシュと一致しない画像は、保存しない", async () => {
  const hash = await hashOf("e1");

  expect((await sendImage("別の内容", { hash })).status).toBe(422);
  expect((await env.IMAGES.list({ prefix: `images/${hash}` })).objects).toEqual([]);
});

it("画像以外の種類と、同じ名前の画像を拒否する", async () => {
  expect((await sendImage("<svg/>", { type: "image/svg+xml" })).status).toBe(400);
  const added = { kind: "added", name: "same.png", after: await hashOf("f1") };
  expect((await send("/api/runs", { images: [added, added] })).status).toBe(400);
});

it("同じ画像を同時に送っても、1 つだけ残る", async () => {
  const results = await Promise.all([sendImage("h1"), sendImage("h1"), sendImage("h1")]);

  expect(results.map(({ status }) => status)).toEqual([200, 200, 200]);
  const { objects } = await env.IMAGES.list({ prefix: `images/${await hashOf("h1")}` });
  expect(objects).toHaveLength(1);
});

it("PR では、番号とブランチをトークンから、最後のコミットを送られた値から記録する", async () => {
  const claims = pullRequestClaims(12);
  const input = { headCommit: commitOf("b"), images: [] };
  const { id } = await (await send("/api/runs", input, { claims })).json<{ id: string }>();
  await send(`/api/runs/${id}/finish`, {}, { claims });

  expect(await (await open(`/runs/${id}/report.json`)).json()).toMatchObject({
    run: { branch: "feature", commit: commitOf("b"), pullRequest: 12 },
  });
});

it("push では、送られたコミットを使わない", async () => {
  const input = { headCommit: commitOf("b"), images: [] };
  const { id } = await (await send("/api/runs", input)).json<{ id: string }>();
  await send(`/api/runs/${id}/finish`);

  expect(await (await open(`/runs/${id}/report.json`)).json()).toMatchObject({
    run: { commit: commitOf("a") },
  });
});

it("ほかのリポジトリの実行は、完了にできない", async () => {
  const { id } = await start({ images: [] });
  const claims = pushClaims(commitOf("a"), "main", OTHER_REPOSITORY_ID);
  expect((await send(`/api/runs/${id}/finish`, {}, { claims })).status).toBe(404);
});

const findBaseline = async (commits: string[], repositoryId?: string) => {
  const claims = pushClaims(commitOf("f"), "main", repositoryId);
  const res = await send("/api/runs/find-baseline", { commits }, { claims });
  return (await res.json<{ baseline: { commit: string; images: { name: string }[] } | null }>())
    .baseline;
};

it("比較元は、main の完了した実行のうち、先に指定したコミットのもの", async () => {
  await uploadRun({ "old.png": "old" }, { claims: pushClaims(commitOf("1")) });
  await uploadRun({ "new.png": "new" }, { claims: pushClaims(commitOf("2")) });
  await uploadRun({ "branch.png": "branch" }, { claims: pushClaims(commitOf("3"), "feature") });
  await uploadRun({ "pr.png": "pr" }, { claims: { ...pullRequestClaims(1), sha: commitOf("4") } });
  await send("/api/runs", { images: [] }, { claims: pushClaims(commitOf("5")) }); // 送信の途中

  const commits = ["5", "4", "3", "2", "1"].map(commitOf);
  expect(await findBaseline(commits)).toEqual({
    commit: commitOf("2"),
    images: [{ name: "new.png", hash: await hashOf("new") }],
  });
  expect((await findBaseline([commitOf("1"), commitOf("2")]))?.commit).toBe(commitOf("1"));
  expect(await findBaseline([commitOf("3"), commitOf("9")])).toBeNull();
  expect(await findBaseline([])).toBeNull();
  expect(await findBaseline(commits, OTHER_REPOSITORY_ID)).toBeNull();
});
