import { Badge, Card, Link, Table } from "@hisui-ui/react";
import type { RunSummary } from "../../../domains/report/rules";
import { ReviewBadge } from "../../widgets/review";
import { formatDate, shortCommit } from "../../widgets/runSource";

// 768px 未満では 7 列が収まらないので、日時と差分の 2 列にまとめる
const WIDE_ONLY = "max-md:hidden";
const NARROW_ONLY = "md:hidden";

/** 実行の一覧。新しい順 */
export function RunsScreen({ runs }: { runs: RunSummary[] }) {
  return (
    <main className="mx-auto max-w-350 px-8 pt-10 pb-20">
      <header className="border-b border-border pb-6">
        <h1 className="text-2xl font-semibold">実行の一覧</h1>
      </header>
      {runs.length ? (
        <Card.Root elevated className="mt-6">
          <Card.Body>
            <Table.Root>
              <Table.Header>
                <Table.Row>
                  <Table.Head>日時</Table.Head>
                  <Table.Head className={WIDE_ONLY}>リポジトリ</Table.Head>
                  <Table.Head className={WIDE_ONLY}>ブランチ</Table.Head>
                  <Table.Head className={WIDE_ONLY}>コミット</Table.Head>
                  <Table.Head>差分</Table.Head>
                  <Table.Head className={WIDE_ONLY}>確認</Table.Head>
                  <Table.Head className={WIDE_ONLY}>画像</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {runs.map((run) => (
                  <Table.Row key={run.id}>
                    <Table.Cell className="max-md:py-3">
                      <Link href={`/runs/${run.id}`} className="text-accent-fg max-md:whitespace-nowrap">{formatDate(run)}</Link>
                      <div className={`mt-1 wrap-anywhere ${NARROW_ONLY}`}>
                        <div className="flex gap-2">
                          <span className="line-clamp-2">{run.branch}</span>
                          {run.pullRequest !== null && <span className="shrink-0 text-fg-muted">#{run.pullRequest}</span>}
                        </div>
                        <div className="flex flex-wrap gap-x-2 text-fg-muted">
                          <span>{run.repository}</span>
                          <span>{shortCommit(run)}</span>
                        </div>
                      </div>
                    </Table.Cell>
                    <Table.Cell className={WIDE_ONLY}>{run.repository}</Table.Cell>
                    <Table.Cell className={WIDE_ONLY}>
                      {run.branch}
                      {run.pullRequest !== null && <span className="ml-2 text-fg-muted">#{run.pullRequest}</span>}
                    </Table.Cell>
                    <Table.Cell className={WIDE_ONLY}>{shortCommit(run)}</Table.Cell>
                    <Table.Cell>
                      {run.diffCount ? (
                        <Badge size="sm" emphasis="outline" tone="warning">
                          {run.diffCount} 枚
                        </Badge>
                      ) : (
                        <span className="text-fg-muted">なし</span>
                      )}
                      {run.review && (
                        <div className={`mt-1.5 ${NARROW_ONLY}`}>
                          <ReviewBadge state={run.review} />
                        </div>
                      )}
                    </Table.Cell>
                    <Table.Cell className={WIDE_ONLY}>{run.review && <ReviewBadge state={run.review} />}</Table.Cell>
                    <Table.Cell className={WIDE_ONLY}>{run.imageCount} 枚</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Card.Body>
        </Card.Root>
      ) : (
        <p className="py-7 text-center text-fg-muted">実行はありません。</p>
      )}
    </main>
  );
}
