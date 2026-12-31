import { expect, it } from "vitest";
import { commitOf, hashOf, pullRequestClaims, pushClaims, send, uploadRun } from "./fixtures";

const find = async (claims: Parameters<typeof uploadRun>[1], images: unknown[]) => {
  const res = await send("/api/runs/find-previous", { images }, claims);
  expect(res.status).toBe(200);
  return (await res.json<{ images: { name: string; hash: string }[] }>()).images;
};
const added = (name: string) => ({ name, before: null });

it("同じ PR の、最後に完了した実行の画像を返す", async () => {
  const pr = { claims: pullRequestClaims(101) };
  await uploadRun({ "a.png": "古い" }, { ...pr, now: new Date("2027-01-01T00:00:00Z") });
  await uploadRun(
    { "a.png": "新しい", "b.png": "b" },
    { ...pr, now: new Date("2027-01-02T00:00:00Z") },
  );
  // 完了していない実行
  await send(
    "/api/runs",
    { images: [{ kind: "added", name: "a.png", after: await hashOf("途中") }] },
    pr,
  );

  expect(await find(pr, [added("a.png"), added("unknown.png")])).toEqual([
    { name: "a.png", hash: await hashOf("新しい") },
  ]);
  // 変更前の画像が違えば、別の差分として扱う
  expect(await find(pr, [{ name: "a.png", before: await hashOf("変更前") }])).toEqual([]);
});

it("別の PR と、別のコミットの画像は返さない", async () => {
  await uploadRun({ "a.png": "PR 102" }, { claims: pullRequestClaims(102) });
  await uploadRun({ "a.png": "main" }, { claims: pushClaims(commitOf("7")) });

  expect(await find({ claims: pullRequestClaims(103) }, [added("a.png")])).toEqual([]);
  expect(await find({ claims: pushClaims(commitOf("8")) }, [added("a.png")])).toEqual([]);
  expect(await find({ claims: pushClaims(commitOf("7")) }, [added("a.png")])).toHaveLength(1);
});
