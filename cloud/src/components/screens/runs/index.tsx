import type { Run } from "#/domains/run/index";

const STYLE = `
  body { margin: 0 auto; max-width: 70rem; padding: 2.5rem 2rem; font: 14px/1.6 system-ui, sans-serif; color: #1f2328; }
  h1 { margin: 0 0 1.5rem; font-size: 1.5rem; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: .625rem .75rem; border-bottom: 1px solid #d9dde2; text-align: left; }
  th { color: #59636e; font-weight: 500; }
  .number { text-align: right; }
  a { color: #0b62d6; }
`;

const formatDate = (date: Date) =>
  date.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

/** 実行の一覧 */
export function Runs({ runs }: { runs: Run[] }) {
  return (
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width" />
        <title>実行の一覧</title>
        <link rel="icon" href="data:," />
        <style>{STYLE}</style>
      </head>
      <body>
        <h1>実行の一覧</h1>
        {runs.length === 0 ? (
          <p>実行はありません。</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>日時</th>
                <th>リポジトリ</th>
                <th>ブランチ</th>
                <th>コミット</th>
                <th class="number">差分 / 画像</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>
                    <a href={`/runs/${run.id}`}>{formatDate(run.createdAt)}</a>
                  </td>
                  <td>{run.repository ?? "-"}</td>
                  <td>{run.branch ?? "-"}</td>
                  <td>{run.commit?.slice(0, 7) ?? "-"}</td>
                  <td class="number">
                    {run.diffCount} / {run.imageCount} 枚
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </body>
    </html>
  );
}
