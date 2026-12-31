import { err, ok, type Result } from "hono-kit";
import type { Db } from "#/db/index";
import { GithubUnavailable, type Github } from "#/lib/github";
import { setGithubStatus } from "../mutations";
import { countReviews, findLatestRun, findRun } from "../queries";
import {
  NOT_SENT,
  settingsOf,
  statusKeyOf,
  toCommitStatus,
  toScope,
  type Repository,
} from "../rules";

type Context = { github: Github | undefined; repositories: Repository[]; appUrl: string };
type Run = NonNullable<Awaited<ReturnType<typeof findRun>>>;
type Synced = Result<"off" | "synced", typeof GithubUnavailable.code>;

// 同時に承認されて送り直す回数の上限。操作が続いても、最後の操作のリクエストが送る
const ATTEMPTS = 3;

/**
 * 承認の状態を GitHub に反映する。run と同じ PR（push なら同じコミット）の、最後の実行の状態を付ける。
 * GitHub App が未設定の場合と、main 以外への push は対象外（off）。
 * main 以外への push を対象にすると、PR の最後のコミットに付けた状態を、push の実行の状態で上書きする
 */
export const syncGithubStatus = async (
  db: Db,
  { github, repositories, appUrl }: Context,
  run: Run,
): Promise<Synced> => {
  if (!github || (run.pullRequest === null && !run.isMain)) return ok("off");
  const settings = settingsOf(repositories, run.repositoryId);
  const readStatus = async (id: string) => {
    const [target, counts] = await Promise.all([findRun(db, id), countReviews(db, [id])]);
    if (!target) return;
    const status = toCommitStatus(target, counts.get(id), settings);
    const key = statusKeyOf(status, settings.statusName);
    return { target, status, key, isSent: target.githubStatus === key };
  };

  const scope = toScope(run);
  const latest = await findLatestRun(db, run.repositoryId, scope);
  if (!latest) return ok("synced");
  let current = await readStatus(latest.id);
  if (!current || current.isSent) return ok("synced");
  // 送信に失敗したときに、画面に表示できるようにする
  if (current.target.githubStatus === null) await setGithubStatus(db, latest.id, NOT_SENT);

  const repository = { id: run.repositoryId, name: latest.repository };
  if (run.pullRequest !== null) {
    // CI から送られたコミットは書き換えられるので、GitHub に確認したコミットの実行だけに付ける
    const head = await github.findPullRequestHead(repository, run.pullRequest);
    if (!head.ok) return head;
    if (head.value !== latest.commit) {
      // 古いコミットの再実行など。反映の対象にしない
      await setGithubStatus(db, latest.id, null);
      const target = await findLatestRun(db, run.repositoryId, scope, head.value);
      // 最後のコミットの実行がまだ完了していない。完了したときに反映する
      if (!target) return ok("synced");
      current = await readStatus(target.id);
    }
  }
  for (let attempt = 0; current && !current.isSent && attempt < ATTEMPTS; attempt++) {
    const { target, status, key } = current;
    const sent = await github.createCommitStatus(repository, target.commit, {
      state: status.state,
      description: status.description,
      context: settings.statusName,
      target_url: `${appUrl}/runs/${target.id}`,
    });
    if (!sent.ok) return err(GithubUnavailable.code);
    await setGithubStatus(db, target.id, key);
    // 送っている間に承認の状態が変わっていれば、送り直す
    current = await readStatus(target.id);
  }
  return ok("synced");
};
