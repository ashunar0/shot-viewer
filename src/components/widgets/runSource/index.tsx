import type { RunSource } from "../../../domains/report/rules";

export const shortCommit = ({ commit }: RunSource) => commit.slice(0, 7);

export const formatDate = ({ createdAt }: Pick<RunSource, "createdAt">) =>
  new Date(createdAt).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" });

/** どの実行の結果か。ブランチと PR の番号を見出しにする */
export function RunHeading({ run }: { run: RunSource }) {
  const { repository, branch, pullRequest } = run;
  return (
    <div className="min-w-0">
      <h1 className="text-2xl font-semibold wrap-anywhere">
        {branch}
        {pullRequest !== null && <span className="ml-2 font-normal text-fg-muted">#{pullRequest}</span>}
      </h1>
      <dl className="mt-1 flex flex-wrap gap-x-4 text-fg-muted [&_dt]:sr-only">
        <div>
          <dt>リポジトリ</dt>
          <dd>{repository}</dd>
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
    </div>
  );
}
