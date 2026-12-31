# shot-viewer cloud

GitHub Actions で撮影した画像を前回と比べ、結果を URL で表示する Worker。自分の Cloudflare アカウントで動かす。設計は [docs/cloud-design.md](../docs/cloud-design.md) を参照。

- 画面は、Cloudflare Access でログインした人だけが開ける
- 送信は、設定で許可した GitHub のリポジトリの Actions だけができる
- 差分の承認は未対応。差分があっても、コミットの状態は成功になる

## デプロイ

Node.js 22.19 以上と、Cloudflare に登録済みのドメインが必要。ドメインの例は `vrt.example.com` とする。

設定が終わるまでは、デプロイしても画面の表示と送信をすべて拒否する。

### 1. ダッシュボードでの操作（R2）

[Cloudflare のダッシュボード](https://dash.cloudflare.com/) で R2 を開き、利用を開始する。支払い方法の登録が必要になる。

### 2. R2 と D1 の作成

このリポジトリをフォークし、直下で実行する。

```sh
pnpm install
cd cloud
pnpm wrangler login
pnpm wrangler r2 bucket create shot-viewer-images
pnpm wrangler d1 create shot-viewer
```

アカウントが複数ある場合は、環境変数 `CLOUDFLARE_ACCOUNT_ID` で指定する。

### 3. ダッシュボードでの操作（Access）

Zero Trust の **Access controls > Applications** で設定する。

1. **Self-hosted** のアプリケーションを追加し、ドメインに `vrt.example.com` を指定する。パスは空のままにする
2. ポリシーを追加し、画面を開ける人のメールアドレスを **Allow** にする
3. **Destinations > Public path overrides** に `/api/*` を追加し、Apply のあとに Save を押す。GitHub Actions からの送信は Access を通れないため、Worker が認証する
4. **Application Audience (AUD) Tag** と、チームのドメイン（`https://<チーム名>.cloudflareaccess.com`）を控える

### 4. 設定ファイル

`cloud/wrangler.jsonc` を変更する。いずれも秘密の値ではないので、コミットしてよい。

| 項目                            | 値                                                                 |
| ------------------------------- | ------------------------------------------------------------------ |
| `routes`                        | `[{ "pattern": "vrt.example.com", "custom_domain": true }]` を追加 |
| `d1_databases` の `database_id` | `d1 create` で表示された ID                                        |
| `vars.ACCESS_TEAM_DOMAIN`       | チームのドメイン。`https://` から書く                              |
| `vars.ACCESS_AUD`               | AUD                                                                |
| `vars.REPOSITORIES`             | `[{ "id": "<リポジトリの ID>", "mainBranch": "main" }]`            |

リポジトリの ID は、`gh api repos/<owner>/<repo> --jq .id` で確認できる。

### 5. デプロイ

```sh
pnpm wrangler d1 migrations apply DB --remote
pnpm run deploy
```

次の 2 つを確認する。

- シークレットウィンドウで `https://vrt.example.com/` を開くと、Access のログイン画面が表示され、ログインすると「実行の一覧」が表示される
- `curl -i -X POST https://vrt.example.com/api/runs` が、ログイン画面へのリダイレクトではなく、401 を返す

## GitHub Actions の設定

撮影するリポジトリに `shot-viewer` と `reg-cli` を追加し、ワークフローを作成する。

```yaml
name: VRT
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read
  id-token: write # 送信の認証
  statuses: write # コミットの状態の表示

jobs:
  vrt:
    # フォークからの PR には、認証に使うトークンが渡されない
    if: github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0 # 比較元のコミットを探すために、すべての履歴を取得する
      - uses: pnpm/action-setup@v6 # package.json に packageManager がなければ、version を指定する
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm shoot # 画像を shots/ に保存するコマンド
      - run: pnpm exec shot-viewer ci shots --server https://vrt.example.com --matching-threshold 0.05 --threshold-pixel 10
        env:
          GITHUB_TOKEN: ${{ github.token }}
```

最初の 1 回は比較元がないので、すべて「追加」として登録される。PR より先に、main で 1 回実行しておく。

`--server` には、ブラウザで開くときと同じ URL を指定する。違う URL では認証に失敗する。

## 古い結果の削除

毎日 3 時（日本時間）に、次の実行と、使われなくなった画像を削除する。

- PR と、main 以外のブランチの実行: 30 日
- main の実行: 90 日。最新の 1 件は残す

期間は `src/domains/run/rules.ts` の `retentionMs` で変更できる。

## 手元での起動

リポジトリの直下で実行する。

```sh
pnpm install
pnpm build:cloud                 # 画面をビルドする
pnpm --dir cloud db:migrate      # 手元の D1 に表を作る
pnpm --dir cloud dev             # http://localhost:8787
```

別のターミナルで、比較結果を送る。`pnpm dev` で起動したサーバーは、ログインと送信の認証を省く。

```sh
node cli.mjs upload path/to/reg.json --server http://localhost:8787
```

R2 と D1 のデータは `cloud/.wrangler/` に保存される。最初からやり直すときは、このフォルダを削除する。

## 開発

```sh
pnpm check         # 型、lint、書式、テスト
pnpm build         # デプロイせずに、画面と Worker をビルドする
pnpm db:generate   # src/db/schema.ts を変更したら実行する
```

`pnpm check` の前に、リポジトリの直下で `pnpm build:cloud` を実行しておく。
