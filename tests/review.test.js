import { expect, test } from "vitest";
import { countReviews, nextUnreviewed, pullRequestUrl, reviewSubject, summarize } from "../src/domains/report/rules.ts";

const { subjects } = summarize({
  changed: ["A--light.png", "A--dark.png", "B--light.png", "C--light.png"],
  added: [], deleted: [], passed: [], passedCount: 0,
});
const [a, b, c] = subjects;
const decisionsOf = (states) =>
  new Map(Object.entries(states).map(([name, decision], index) => [name, { name, decision, by: `${index}`, at: `${index}` }]));

test.each([
  ["記録がない", {}, "unreviewed", 2],
  ["一部だけ承認", { "A--light.png": "approved" }, "unreviewed", 1],
  ["一部を却下し、残りが未確認", { "A--light.png": "rejected" }, "unreviewed", 1],
  ["承認と却下", { "A--light.png": "approved", "A--dark.png": "rejected" }, "rejected", 0],
  ["すべて承認", { "A--light.png": "approved", "A--dark.png": "approved" }, "approved", 0],
])("%sなら、%o を %s にする", (_, states, state, count) => {
  const review = reviewSubject(a, decisionsOf(states));
  expect(review).toMatchObject({ state });
  expect(review.unreviewed).toHaveLength(count);
});

test("次の未確認は、うしろから先頭に戻って探し、表示中のものは含めない", () => {
  expect(nextUnreviewed(subjects, a, decisionsOf({ "B--light.png": "rejected" }))).toBe(c);
  expect(nextUnreviewed(subjects, c, decisionsOf({}))).toBe(a);
  expect(nextUnreviewed(subjects, b, decisionsOf({ "A--light.png": "approved", "A--dark.png": "approved", "C--light.png": "approved" }))).toBeUndefined();
});

test("状態ごとに、コンポーネントの数を数える", () => {
  const decisions = decisionsOf({ "A--light.png": "approved", "A--dark.png": "rejected", "B--light.png": "approved" });
  expect(countReviews(subjects.map((subject) => reviewSubject(subject, decisions)))).toEqual({ unreviewed: 1, rejected: 1, approved: 1 });
});

test("GitHub の PR の URL は、PR の実行だけにある", () => {
  const run = { repository: "owner/repo", branch: "feature", commit: "0", createdAt: "" };
  expect(pullRequestUrl({ ...run, pullRequest: 12 })).toBe("https://github.com/owner/repo/pull/12");
  expect(pullRequestUrl({ ...run, pullRequest: null })).toBeUndefined();
});
