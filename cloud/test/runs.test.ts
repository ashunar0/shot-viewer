import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { buildApp, makeDeps } from "#/main";
import { hashOf, request, send, sendImage } from "./fixtures";

const inputOf = async (prefix: string) => ({
  branch: `${prefix} の変更`,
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
  const res = await send("POST", "/api/runs", input);
  expect(res.status).toBe(200);
  return res.json<{ id: string; missing: string[] }>();
};

/** 画像の送信まで済ませて、実行の ID を返す */
const upload = async (prefix: string) => {
  const { id } = await start(await inputOf(prefix));
  for (const number of [1, 2, 3, 4])
    expect((await sendImage(`${prefix}${number}`)).status).toBe(200);
  expect((await send("POST", `/api/runs/${id}/finish`)).status).toBe(200);
  return id;
};

const image = (id: string, side: string, name: string) =>
  request(`/runs/${id}/image/${side}/${encodeURIComponent(name)}`);

it("送信した結果を、画面が読む形で返す", async () => {
  const id = await upload("a");

  const report = await request(`/runs/${id}/report.json`);
  expect(await report.json()).toEqual({
    changed: ["sub/日本語 100% #1.png"],
    added: ["added.png"],
    deleted: ["deleted.png"],
    passed: ["passed.png"],
    passedCount: 1,
  });
  const before = await image(id, "before", "sub/日本語 100% #1.png");
  expect(before.headers.get("Content-Type")).toBe("image/png");
  expect(await before.text()).toBe("a1");
  expect(await (await image(id, "after", "sub/日本語 100% #1.png")).text()).toBe("a2");
  expect(await (await image(id, "after", "added.png")).text()).toBe("a3");
  expect(await (await image(id, "before", "deleted.png")).text()).toBe("a4");
  expect(await (await request("/")).text()).toContain("a の変更");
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
  expect((await send("POST", `/api/runs/${second.id}/finish`)).status).toBe(200);
  expect(await count()).toBe(before);
});

it("画像がそろうまでは、完了にも表示もできない", async () => {
  const { id } = await start(await inputOf("d"));

  expect((await send("POST", `/api/runs/${id}/finish`)).status).toBe(409);
  expect((await request(`/runs/${id}`)).status).toBe(404);
  expect((await request(`/runs/${id}/report.json`)).status).toBe(404);
  expect((await send("POST", "/api/runs/unknown/finish")).status).toBe(404);
});

it("内容がハッシュと一致しない画像は、保存しない", async () => {
  const hash = await hashOf("e1");

  expect((await sendImage("別の内容", hash)).status).toBe(422);
  expect(await env.IMAGES.head(`images/${hash}`)).toBeNull();
});

it("画像以外の種類と、同じ名前の画像を拒否する", async () => {
  expect((await sendImage("<svg/>", undefined, "image/svg+xml")).status).toBe(400);
  const added = { kind: "added", name: "same.png", after: await hashOf("f1") };
  expect((await send("POST", "/api/runs", { images: [added, added] })).status).toBe(400);
});

it("認証の値がない送信と、間違っている送信を拒否する", async () => {
  const hash = await hashOf("g1");
  const init = (method: string, token?: string) => ({
    method,
    headers: { "Content-Type": "image/png", ...(token && { Authorization: `Bearer ${token}` }) },
    body: "g1",
  });
  for (const [method, path] of [
    ["POST", "/api/runs"],
    ["PUT", `/api/images/${hash}`],
    ["POST", "/api/runs/unknown/finish"],
  ] as const) {
    expect((await request(path, init(method))).status).toBe(401);
    expect((await request(path, init(method, "wrong"))).status).toBe(401);
  }
  expect(await env.IMAGES.head(`images/${hash}`)).toBeNull();
});

it("サーバーに認証の値を設定していなければ、すべての送信を拒否する", async () => {
  for (const uploadToken of [undefined, ""]) {
    const app = buildApp((environment) => ({ ...makeDeps(environment), uploadToken }));
    const res = await app.request(
      "/api/runs",
      { method: "POST", headers: { Authorization: "Bearer undefined" } },
      env,
    );
    expect(res.status).toBe(401);
  }
});
