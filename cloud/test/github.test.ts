import { describe, expect, it } from "vitest";
import type { Review } from "../../src/domains/report/rules";
import { fakeGithub } from "./fakeGithub";
import {
  commitOf,
  hashOf,
  open,
  operate,
  ORIGIN,
  pullRequestClaims,
  pushClaims,
  repositoriesWith,
  send,
  uploadRun,
} from "./fixtures";

type Policy = Parameters<typeof repositoriesWith>[0];
const at = (hour: number) => new Date(Date.UTC(2027, 1, 1, hour));

const setup = (policy?: Policy) => {
  const github = fakeGithub();
  const repositories = repositoriesWith(policy);
  const makeDeps = () => ({ github: github.create(), repositories, appUrl: ORIGIN });
  const pr = (number: number, commit: string, hour = 0) => ({
    claims: pullRequestClaims(number),
    headCommit: commitOf(commit),
    now: at(hour),
    deps: makeDeps(),
  });
  const push = (commit: string, branch = "main") => ({
    claims: pushClaims(commitOf(commit), branch),
    deps: makeDeps(),
  });
  const decide = (id: string, names: string[], decision: string) =>
    operate("PUT", `/runs/${id}/decisions`, { names, decision }, { deps: makeDeps() });
  const states = () => github.statuses.map(({ state, description }) => `${state} ${description}`);
  return { github, pr, push, decide, states, makeDeps };
};
const reviewOf = async (id: string) =>
  (await (await open(`/runs/${id}/report.json`)).json<{ review: Review }>()).review;

describe("コミットの状態", () => {
  it("PR は、すべて承認するまで成功にしない。状態が変わったときだけ送る", async () => {
    const { github, pr, decide, states } = setup();
    github.heads.set(301, commitOf("1"));
    const id = await uploadRun({ "a.png": "a", "b.png": "b", "c.png": "c" }, pr(301, "1"));
    expect(github.statuses).toEqual([
      {
        commit: commitOf("1"),
        state: "failure",
        context: "shot-viewer",
        description: "3 枚に差分があります（未確認）",
        url: `${ORIGIN}/runs/${id}`,
      },
    ]);
    // トークンは、対象のリポジトリと、必要な権限だけに限定する
    expect(github.requests).toContain(
      'token {"repository_ids":[1001],"permissions":{"statuses":"write","pull_requests":"read"}}',
    );

    const count = github.requests.length;
    await decide(id, ["a.png"], "approved");
    expect(github.requests).toHaveLength(count);
    await decide(id, ["b.png"], "rejected");
    await decide(id, ["c.png"], "approved");
    await decide(id, ["b.png"], "approved");
    await decide(id, ["b.png"], "none");
    expect(states()).toEqual([
      "failure 3 枚に差分があります（未確認）",
      "failure 却下した差分があります",
      "success 3 枚の差分を承認済み",
      "failure 3 枚に差分があります（未確認）",
    ]);
  });

  it("差分がなければ成功にする", async () => {
    const { github, pr, states } = setup();
    github.heads.set(302, commitOf("1"));
    await uploadRun({}, pr(302, "1"));
    expect(states()).toEqual(["success 差分はありません"]);
  });

  it("main は、未確認でも成功にして、未確認と表示する", async () => {
    const { push, decide, states } = setup();
    const id = await uploadRun({ "a.png": "a" }, push("2"));
    await decide(id, ["a.png"], "rejected");
    await decide(id, ["a.png"], "approved");
    expect(states()).toEqual([
      "success 1 枚に差分があります（未確認）",
      "success 却下した差分があります",
      "success 1 枚の差分を承認済み",
    ]);
  });

  it("設定で、状態と名前を変更できる", async () => {
    const policy: Policy = {
      statusName: "VRT",
      statuses: {
        pullRequest: { unreviewed: "pending", rejected: "success" },
        main: { unreviewed: "failure", rejected: "pending" },
      },
    };
    const { github, pr, push, decide } = setup(policy);
    github.heads.set(303, commitOf("1"));
    const pullRequest = await uploadRun({ "a.png": "a" }, pr(303, "1"));
    await decide(pullRequest, ["a.png"], "rejected");
    const main = await uploadRun({ "a.png": "a" }, push("3"));
    await decide(main, ["a.png"], "rejected");
    await decide(main, ["a.png"], "approved");

    expect(github.statuses.map(({ state }) => state)).toEqual([
      "pending",
      "success",
      "failure",
      "pending",
      "success",
    ]);
    expect(new Set(github.statuses.map(({ context }) => context))).toEqual(new Set(["VRT"]));
  });

  it("一部だけを設定すると、残りは標準の値になる", async () => {
    const { github, pr, decide, states } = setup({
      statuses: { pullRequest: { unreviewed: "pending" } },
    });
    github.heads.set(304, commitOf("1"));
    await decide(await uploadRun({ "a.png": "a" }, pr(304, "1")), ["a.png"], "rejected");
    expect(states()).toEqual([
      "pending 1 枚に差分があります（未確認）",
      "failure 却下した差分があります",
    ]);
  });

  it("CI が送った方針の値は使わない", async () => {
    const { github, pr, states } = setup();
    github.heads.set(305, commitOf("1"));
    const sender = pr(305, "1");
    const images = [{ kind: "added", name: "a.png", after: await hashOf("a") }];
    await uploadRun({ "a.png": "a" }, setup().pr(399, "9"));
    const policy = {
      state: "success",
      statuses: { pullRequest: { unreviewed: "success" } },
      statusName: "other",
      isMain: true,
    };
    const input = { images, headCommit: commitOf("1"), ...policy };
    const { id } = await (await send("/api/runs", input, sender)).json<{ id: string }>();
    await send(`/api/runs/${id}/finish`, policy, sender);
    expect(states()).toEqual(["failure 1 枚に差分があります（未確認）"]);
    expect(github.statuses[0]?.context).toBe("shot-viewer");
  });

  it("PR の最後のコミットの実行だけを対象にする", async () => {
    const { github, pr, decide } = setup();
    // CI が、最後のコミットではない値を送った場合
    github.heads.set(306, commitOf("2"));
    const first = await uploadRun({ "a.png": "a" }, pr(306, "1", 1));
    expect(github.statuses).toEqual([]);
    expect((await reviewOf(first)).isGithubOutdated).toBe(false);

    const second = await uploadRun({ "a.png": "a" }, pr(306, "2", 2));
    // 古いコミットの再実行が、あとから完了した場合
    await uploadRun({ "a.png": "a" }, pr(306, "1", 3));
    // 古い実行の画面で承認しても、最後のコミットに付ける
    await decide(first, ["a.png"], "approved");
    expect(github.statuses.map(({ commit, state, url }) => ({ commit, state, url }))).toEqual(
      ["failure", "success"].map((state) => ({
        commit: commitOf("2"),
        state,
        url: `${ORIGIN}/runs/${second}`,
      })),
    );
  });

  it("main 以外への push では、状態を付けない", async () => {
    const { github, push } = setup();
    await uploadRun({ "a.png": "a" }, push("4", "feature"));
    expect(github.requests).toEqual([]);
  });

  it("送っている間に承認の状態が変わったら、送り直す", async () => {
    const { github, pr, decide, states } = setup();
    github.heads.set(307, commitOf("1"));
    const id = await uploadRun({ "a.png": "a" }, pr(307, "1"));
    // 承認を送っている間に、別の人が取り消す
    github.state.onStatus = () => decide(id, ["a.png"], "none");
    await decide(id, ["a.png"], "approved");
    expect(states().at(-1)).toBe("failure 1 枚に差分があります（未確認）");
    expect((await reviewOf(id)).isGithubOutdated).toBe(false);
  });
});

describe("GitHub の失敗", () => {
  const resend = (id: string, deps: object) =>
    operate("POST", `/runs/${id}/github-status`, {}, { deps });

  it.each(["/installation", "/access_tokens", "/pulls/", "/statuses/"])(
    "%s が失敗しても、承認は保存し、あとから送り直せる",
    async (path) => {
      const { github, pr, decide, states, makeDeps } = setup();
      github.heads.set(311, commitOf("1"));
      const id = await uploadRun({ "a.png": path }, pr(311, "1"));

      github.state.failing = path;
      const res = await decide(id, ["a.png"], "approved");
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        decisions: [{ decision: "approved" }],
        isGithubOutdated: true,
      });
      // 画面を開き直しても表示する
      expect((await reviewOf(id)).isGithubOutdated).toBe(true);
      expect((await resend(id, makeDeps())).status).toBe(502);

      github.state.failing = undefined;
      expect((await resend(id, makeDeps())).status).toBe(200);
      expect(states().at(-1)).toBe("success 1 枚の差分を承認済み");
      expect((await reviewOf(id)).isGithubOutdated).toBe(false);
    },
  );

  it("CI からの送信では 502 を返し、もう一度呼び出すと、反映だけをやり直す", async () => {
    const { github, pr, states } = setup();
    github.heads.set(312, commitOf("1"));
    github.state.failing = "/statuses/";
    const sender = pr(312, "1");
    const input = { images: [], headCommit: commitOf("1") };
    const { id } = await (await send("/api/runs", input, sender)).json<{ id: string }>();
    const finish = () => send(`/api/runs/${id}/finish`, {}, sender);

    const failed = await finish();
    expect(failed.status).toBe(502);
    expect(await failed.json()).toMatchObject({ error: { code: "GITHUB_UNAVAILABLE" } });
    // 結果は表示できる
    expect((await open(`/runs/${id}/report.json`)).status).toBe(200);

    github.state.failing = undefined;
    expect(await (await finish()).json()).toEqual({ ok: true, githubStatus: "synced" });
    expect(await (await finish()).json()).toEqual({ ok: true, githubStatus: "synced" });
    expect(states()).toEqual(["success 差分はありません"]);
  });

  it("GitHub App が未設定なら送らず、画面にも表示しない", async () => {
    const id = await uploadRun({ "a.png": "a" }, { claims: pullRequestClaims(313) });
    const finished = await send(`/api/runs/${id}/finish`, {}, { claims: pullRequestClaims(313) });
    expect(await finished.json()).toEqual({ ok: true, githubStatus: "off" });
    expect((await reviewOf(id)).isGithubOutdated).toBe(false);
    // 設定したあとに操作すると、送る。失敗したら画面に表示する
    const { github, decide, states } = setup();
    github.state.failing = "/statuses/";
    github.heads.set(313, commitOf("e"));
    expect((await (await decide(id, ["a.png"], "approved")).json<Review>()).isGithubOutdated).toBe(
      true,
    );
    expect(states()).toEqual([]);
  });

  it("送り直しの API も、別のサイトからの送信を拒否する", async () => {
    const res = await operate(
      "POST",
      "/runs/1/github-status",
      {},
      {
        headers: { Origin: "https://evil.example.com", "Content-Type": "application/json" },
      },
    );
    expect(res.status).toBe(403);
  });
});

describe("main への引き継ぎ", () => {
  /** PR で a を承認、b を却下し、c は未確認のまま取り込む */
  const merge = async (number: number, commit: string, policy?: Policy) => {
    const context = setup(policy);
    context.github.merged.set(commitOf(commit), [{ number }]);
    const id = await uploadRun(
      { "a.png": "a", "b.png": "b", "c.png": "c" },
      context.pr(number, "1"),
    );
    await context.decide(id, ["a.png"], "approved");
    await context.decide(id, ["b.png"], "rejected");
    return context;
  };
  const statesOf = async (id: string) =>
    (await reviewOf(id)).decisions.map(({ name, decision, by, pullRequest }) => [
      name,
      decision,
      by,
      pullRequest,
    ]);

  it("取り込んだ PR の承認だけを、一致する画像に引き継ぐ", async () => {
    const { push } = await merge(321, "b");
    const id = await uploadRun(
      { "a.png": "a", "b.png": "b", "c.png": "c", "d.png": "a" },
      push("b"),
    );
    expect(await statesOf(id)).toEqual([["a.png", "approved", "a@example.com", 321]]);
    expect(await statesOf(await uploadRun({ "a.png": "別の変更" }, push("b")))).toEqual([]);
  });

  it("すべて承認した PR なら、main も承認済みになる", async () => {
    const { github, pr, push, decide, states } = setup();
    github.heads.set(322, commitOf("1"));
    github.merged.set(commitOf("c"), [{ number: 322 }]);
    await decide(await uploadRun({ "a.png": "a" }, pr(322, "1")), ["a.png"], "approved");
    await uploadRun({ "a.png": "a" }, push("c"));
    expect(states().at(-1)).toBe("success 1 枚の差分を承認済み");
  });

  it("main で取り消した画像を、再実行で承認済みに戻さない", async () => {
    const { push, decide } = await merge(323, "d");
    const id = await uploadRun({ "a.png": "a" }, push("d"));
    await decide(id, ["a.png"], "none");
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("d")))).toEqual([]);
  });

  it("設定で、引き継がないようにできる", async () => {
    const { github, push } = await merge(324, "1", { inheritApprovals: false });
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("1")))).toEqual([]);
    expect(github.requests.filter((path) => path.includes("/commits/"))).toEqual([]);
  });

  it.each([
    ["まだ取り込んでいない PR", { isOpen: true }],
    ["別のブランチに取り込んだ PR", { branch: "develop" }],
    ["別のリポジトリの PR", { repositoryId: 9 }],
  ])("%sの承認は引き継がない", async (_, pull) => {
    const { github, push } = await merge(325, "0");
    github.merged.set(commitOf("0"), [{ number: 325, ...pull }]);
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("0")))).toEqual([]);
  });

  it("PR を取得できなければ、エラーにせず未確認のままにする", async () => {
    const { github, push } = await merge(326, "9");
    github.state.failing = "/commits/";
    expect(await statesOf(await uploadRun({ "a.png": "a" }, push("9")))).toEqual([]);
  });

  it("CI には、取り込んだ PR の承認済みの画像と、前回の画像を返す", async () => {
    const { github, pr, push, decide } = setup();
    github.merged.set(commitOf("8"), [{ number: 327 }]);
    const first = await uploadRun({ "a.png": "承認", "b.png": "却下" }, pr(327, "1", 1));
    await decide(first, ["a.png"], "approved");
    await decide(first, ["b.png"], "rejected");
    await uploadRun({ "a.png": "前回" }, pr(327, "2", 2));
    const find = async (sender: ReturnType<typeof push>) => {
      const images = ["a.png", "b.png"].map((name) => ({ name, before: null }));
      const res = await send("/api/runs/find-previous", { images }, sender);
      return (await res.json<{ images: unknown[] }>()).images;
    };
    expect(await find(push("8"))).toEqual([
      { name: "a.png", hash: await hashOf("承認") },
      { name: "a.png", hash: await hashOf("前回") },
    ]);
    expect(await find(push("7"))).toEqual([]);
  });
});
