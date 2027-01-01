import { Badge, Card, Link, Table } from "@hisui-ui/react";
import type { RunSummary } from "../../../domains/report/rules";
import { ReviewBadge } from "../../widgets/review";
import { formatDate, shortCommit } from "../../widgets/runSource";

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
                  <Table.Head>リポジトリ</Table.Head>
                  <Table.Head>ブランチ</Table.Head>
                  <Table.Head>コミット</Table.Head>
                  <Table.Head>差分</Table.Head>
                  <Table.Head>確認</Table.Head>
                  <Table.Head>画像</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {runs.map((run) => (
                  <Table.Row key={run.id}>
                    <Table.Cell>
                      <Link href={`/runs/${run.id}`} className="text-accent-fg">{formatDate(run)}</Link>
                    </Table.Cell>
                    <Table.Cell>{run.repository}</Table.Cell>
                    <Table.Cell>
                      {run.branch}
                      {run.pullRequest !== null && <span className="ml-2 text-fg-muted">#{run.pullRequest}</span>}
                    </Table.Cell>
                    <Table.Cell>{shortCommit(run)}</Table.Cell>
                    <Table.Cell>
                      {run.diffCount ? (
                        <Badge size="sm" emphasis="outline" tone="warning">
                          {run.diffCount} 枚
                        </Badge>
                      ) : (
                        <span className="text-fg-muted">なし</span>
                      )}
                    </Table.Cell>
                    <Table.Cell>{run.review && <ReviewBadge state={run.review} />}</Table.Cell>
                    <Table.Cell>{run.imageCount} 枚</Table.Cell>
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
