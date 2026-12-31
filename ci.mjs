import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { createClient, fetchWithRetry, git, mapLimit } from "./client.mjs";
import { IMAGE_TYPES, typeOf } from "./server.mjs";
import { hashOf, upload } from "./upload.mjs";

const HISTORY_LIMIT = 1000;

/** 比較元の画像を取得し、撮影した画像と比べて、結果を送る。GitHub Actions で実行する */
export async function runCi(shotsDir, { server, matchingThreshold, thresholdPixel, env = process.env, cwd = process.cwd(), log = console.log }) {
  if (!env.GITHUB_ACTIONS) throw new Error("shot-viewer ci は、GitHub Actions で実行してください");
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, "utf8"));
  const after = resolve(cwd, shotsDir);
  const shots = await readShots(after);
  if (!shots.size) throw new Error(`${shotsDir} に画像がありません`);

  const client = createClient({ server, env, cwd });
  const commits = await listBaselineCommits({ env, event, cwd });
  const { baseline } = await client.postJson("/api/runs/find-baseline", { commits });
  const work = await mkdtemp(join(tmpdir(), "shot-viewer-"));
  try {
    const before = join(work, "before");
    await mkdir(before);
    if (baseline) {
      const downloaded = await prepareBaseline(baseline.images, { client, before, after, shots });
      log(`${baseline.commit.slice(0, 7)} の画像 ${baseline.images.length} 枚と比較します（ダウンロードしたのは ${downloaded} 枚）`);
    } else {
      log("比較元の画像がないため、すべて「追加」として送信します");
    }
    const json = join(work, "reg.json");
    await compareImages({ after, before, diff: join(work, "diff"), json, matchingThreshold, thresholdPixel });
    const result = await upload(json, client, { headCommit: event.pull_request?.head.sha });
    log(`画像 ${result.total} 枚のうち、サーバーにない ${result.sent} 枚を送信しました`);
    log(result.url);
    await setCommitStatus({ env, event, log, url: result.url, description: describe(result.diffCount, baseline) });
    return result;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** 撮影した画像の、名前ごとのハッシュ */
async function readShots(dir) {
  const names = await readdir(dir, { recursive: true }).catch(() => []);
  const images = names.filter((name) => typeOf(IMAGE_TYPES, name));
  return new Map(
    await mapLimit(images, async (name) => [name.replaceAll(sep, "/"), hashOf(await readFile(join(dir, name)))]),
  );
}

/** 比較元を探すコミット。PR は main との分岐元、push は push の前のコミットから、履歴をさかのぼる */
export async function listBaselineCommits({ env, event, cwd }) {
  if ((await git(cwd, "rev-parse", "--is-shallow-repository")) === "true") {
    throw new Error("git の履歴がありません。actions/checkout に fetch-depth: 0 を指定してください");
  }
  const start = await findStart({ env, event, cwd });
  if (!start) return [];
  const commits = await git(cwd, "rev-list", "--first-parent", `--max-count=${HISTORY_LIMIT}`, start);
  return commits.split("\n");
}

async function findStart({ env, event, cwd }) {
  if (env.GITHUB_EVENT_NAME === "pull_request") return git(cwd, "merge-base", "HEAD", `origin/${env.GITHUB_BASE_REF}`);
  if (env.GITHUB_EVENT_NAME !== "push") throw new Error("shot-viewer ci は、push と pull_request だけに対応しています");
  const succeeds = (...args) => git(cwd, ...args).then(() => true, () => false);
  // force push と、新しく作ったブランチでは、push の前のコミットが履歴にない
  if (await succeeds("merge-base", "--is-ancestor", event.before, "HEAD")) return event.before;
  return (await succeeds("rev-parse", "--verify", "HEAD^")) ? "HEAD^" : undefined;
}

/** 比較元の画像を before に置く。撮影した画像と同じものはコピーし、違うものだけをダウンロードする */
async function prepareBaseline(images, { client, before, after, shots }) {
  const downloads = await mapLimit(images, async ({ name, hash }) => {
    const path = resolve(before, name);
    if (!path.startsWith(before + sep)) throw new Error(`画像の名前が正しくありません: ${name}`);
    await mkdir(dirname(path), { recursive: true });
    const isSame = shots.get(name) === hash;
    if (isSame) await copyFile(join(after, name), path);
    else await writeFile(path, await client.getImage(hash));
    return isSame ? 0 : 1;
  });
  return downloads.reduce((sum, count) => sum + count, 0);
}

async function compareImages({ after, before, diff, json, matchingThreshold, thresholdPixel }) {
  const { compare } = await import("reg-cli").catch((error) => {
    if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
    throw new Error("reg-cli がインストールされていません。reg-cli を devDependencies に追加してください");
  });
  await new Promise((resolve, reject) => {
    compare({ actualDir: after, expectedDir: before, diffDir: diff, json, matchingThreshold, thresholdPixel })
      .on("complete", resolve)
      .on("error", reject);
  });
}

const describe = (diffCount, baseline) => {
  if (!baseline) return `比較元がないため、${diffCount} 枚を登録しました`;
  return diffCount ? `${diffCount} 枚に差分があります（未確認）` : "差分はありません";
};

async function setCommitStatus({ env, event, log, url, description }) {
  if (!env.GITHUB_TOKEN) return log("GITHUB_TOKEN がないため、コミットの状態は付けません");
  // PR では、GitHub が作るマージコミットではなく、PR の最後のコミットに付ける
  const commit = event.pull_request?.head.sha ?? env.GITHUB_SHA;
  const response = await fetchWithRetry(
    new URL(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/statuses/${commit}`),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
      // 承認の画面ができるまでは、差分があっても成功にする。失敗にすると、PR を成功に変える方法がない
      body: JSON.stringify({ state: "success", context: "shot-viewer", target_url: url, description }),
    },
  );
  if (!response.ok) {
    throw new Error(`コミットの状態を付けられません（${response.status}）。ワークフローの permissions に statuses: write を追加してください`);
  }
}
