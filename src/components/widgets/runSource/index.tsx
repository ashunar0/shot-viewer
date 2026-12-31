import type { RunSource } from "../../../domains/report/rules";

export const shortCommit = ({ commit }: RunSource) => commit.slice(0, 7);

export const formatDate = ({ createdAt }: Pick<RunSource, "createdAt">) =>
  new Date(createdAt).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" });

/** どのリポジトリの、どのコミットの結果か */
export function RunSourceText({ run }: { run: RunSource }) {
  const { repository, branch, pullRequest } = run;
  return (
    <dl className="flex flex-wrap gap-x-6 text-fg-muted [&_dd]:text-fg [&_div]:flex [&_div]:gap-2">
      <div>
        <dt>リポジトリ</dt>
        <dd>{repository}</dd>
      </div>
      <div>
        <dt>ブランチ</dt>
        <dd>
          {branch}
          {pullRequest !== null && ` #${pullRequest}`}
        </dd>
      </div>
      <div>
        <dt>コミット</dt>
        <dd>{shortCommit(run)}</dd>
      </div>
      <div>
        <dt>日時</dt>
        <dd>{formatDate(run)}</dd>
      </div>
    </dl>
  );
}
