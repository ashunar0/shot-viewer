# shot-viewer cloud

GitHub Actions で撮影した画像を前回と比べ、結果を URL で表示する Worker。自分の Cloudflare アカウントで動かす。設計は [docs/cloud-design.md](../docs/cloud-design.md) を参照。

- 画面は、Cloudflare Access でログインした人だけが開ける
- 送信は、設定で許可した GitHub のリポジトリの Actions だけができる
- 差分は、画面で承認または却下する。差分のある PR は、承認するまでコミットの状態を成功にしない（設定で変更できる）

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
pnpm cf auth login
pnpm cf r2 buckets create --name shot-viewer-images
pnpm cf d1 create --name shot-viewer
```

アカウントが複数ある場合は、環境変数 `CLOUDFLARE_ACCOUNT_ID` で指定する。

### 3. ダッシュボードでの操作（Access）

Zero Trust の **Access controls > Applications** で設定する。

1. **Self-hosted** のアプリケーションを追加し、ドメインに `vrt.example.com` を指定する。パスは空のままにする
2. ポリシーを追加し、画面を開ける人のメールアドレスを **Allow** にする
3. **Destinations > Public path overrides** に `/api/*` を追加し、Apply のあとに Save を押す。GitHub Actions からの送信は Access を通れないため、Worker が認証する
4. **Application Audience (AUD) Tag** と、チームのドメイン（`https://<チーム名>.cloudflareaccess.com`）を控える

### 4. 設定ファイル

`cloud/cloudflare.config.ts` を変更する。いずれも秘密の値ではないので、コミットしてよい。

| 項目         | 値                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------- |
| `domains`    | `["vrt.example.com"]`                                                                    |
| `DB` の `id` | `d1 create` で表示された ID。`cloud/package.json` の `db:migrate` の ID も変更する       |
| `env` の変数 | 「設定項目」を参照。`APP_URL`、`ACCESS_TEAM_DOMAIN`、`ACCESS_AUD`、`REPOSITORIES` が必須 |

リポジトリの ID は、`gh api repos/<owner>/<repo> --jq .id` で確認できる。

### 5. デプロイ

```sh
pnpm cf d1 migrations apply <D1 の ID>
pnpm run deploy
```

`cf d1 migrations apply` は、`--local` を付けないと本番の D1 に適用する。

次の 2 つを確認する。

- シークレットウィンドウで `https://vrt.example.com/` を開くと、Access のログイン画面が表示され、ログインすると「実行の一覧」が表示される
- `curl -i -X POST https://vrt.example.com/api/runs` が、ログイン画面へのリダイレクトではなく、401 を返す

## 設定項目

`cloud/cloudflare.config.ts` の `env` で、文字列は `bindings.text()`、`REPOSITORIES` は `bindings.json()` で設定する。変更したら、`pnpm run deploy` でデプロイする。起動時にすべての項目を確認し、誤りがあれば、項目と理由をエラーに表示して起動しない。`pnpm check` でも確認できる。

| 項目                     | 標準の値 | 内容                                                                                           |
| ------------------------ | -------- | ---------------------------------------------------------------------------------------------- |
| `APP_URL`                | 必須     | ブラウザで画面を開くときの URL。違う URL では、画面から承認できない                            |
| `ACCESS_TEAM_DOMAIN`     | 必須     | Access のチームのドメイン。`https://` から書く                                                 |
| `ACCESS_AUD`             | 必須     | Access のアプリケーションの AUD                                                                |
| `REPOSITORIES`           | 必須     | 送信を許可するリポジトリ。項目は次の表                                                         |
| `GITHUB_APP_CLIENT_ID`   | なし     | GitHub App の Client ID。省略すると、コミットの状態を付けない                                  |
| `GITHUB_APP_PRIVATE_KEY` | なし     | GitHub App の秘密鍵。`cloudflare.config.ts` には書かず、`cf workers secrets update` で登録する |

`REPOSITORIES` の項目。リポジトリごとに指定し、`id` 以外は省略できる。

| 項目                              | 標準の値        | 選べる値                              | 内容                                                       |
| --------------------------------- | --------------- | ------------------------------------- | ---------------------------------------------------------- |
| `id`                              | 必須            | 数字の文字列                          | リポジトリの ID                                            |
| `mainBranch`                      | `"main"`        | ブランチの名前                        | 比較元にするブランチ                                       |
| `statusName`                      | `"shot-viewer"` | 100 文字まで                          | コミットの状態の名前                                       |
| `statuses.pullRequest.unreviewed` | `"failure"`     | `"failure"`、`"pending"`、`"success"` | PR に未確認の差分があるときの状態                          |
| `statuses.pullRequest.rejected`   | `"failure"`     | 同上                                  | PR に未確認の差分がなく、却下した差分があるときの状態      |
| `statuses.main.unreviewed`        | `"success"`     | 同上                                  | main に未確認の差分があるときの状態                        |
| `statuses.main.rejected`          | `"success"`     | 同上                                  | main に未確認の差分がなく、却下した差分があるときの状態    |
| `inheritApprovals`                | `true`          | `true`、`false`                       | PR の承認を、その PR を取り込んだ main の実行に引き継ぐ    |
| `retentionDays.main`              | `90`            | 1〜3650                               | main の実行を保存する日数。最新の 1 件は、過ぎても残す     |
| `retentionDays.others`            | `30`            | 1〜3650                               | PR と、main 以外のブランチの実行を保存する日数             |
| `approvers`                       | 全員            | メールアドレスの配列                  | 承認できる人。省略すると、画面を開ける人は全員が承認できる |

例: 確認待ちを `pending` にし、承認できる人を限定する。

```ts
REPOSITORIES: bindings.json([
  {
    id: "123456789",
    statuses: { pullRequest: { unreviewed: "pending" } },
    approvers: ["a@example.com"],
  },
]),
```

- 差分がない場合と、すべて承認した場合の状態は、常に `success` になる
- CI から送られた値で、これらの方針は変えられない。PR でワークフローを書き換えても、成功にはできない
- `statuses` と `statusName` の変更は、次の実行か、画面での次の操作から反映する。過去の実行の状態は変えない
- `approvers` は、公開リポジトリではメールアドレスも公開される。公開したくない場合は、Access のポリシーで、画面を開ける人を限定する
- 比較の基準（しきい値）は、`shot-viewer ci` の `--matching-threshold` と `--threshold-pixel` で指定する

## GitHub App の設定

コミットの状態は、Worker が GitHub App として付ける。設定しなくても、撮影結果の表示と承認はできる。

1. GitHub の **Settings > Developer settings > GitHub Apps** で App を作成する
   - **Webhook** の Active を外す
   - **Repository permissions** は、Commit statuses を Read and write、Pull requests を Read-only にする。ほかは付けない
   - **Where can this GitHub App be installed?** は、Only on this account を選択する
2. App を、撮影するリポジトリだけにインストールする
3. **Private keys** で鍵を生成し、形式を変換して登録する。登録すると、すぐに Worker に反映される。登録したら、ダウンロードしたファイルを削除する

   ```sh
   openssl pkcs8 -topk8 -nocrypt -in <ダウンロードした鍵>.pem | pnpm cf workers secrets update GITHUB_APP_PRIVATE_KEY --worker shot-viewer --type secret_text
   ```

4. App の Client ID を `GITHUB_APP_CLIENT_ID` に指定し、デプロイする

### マージの制限

コミットの状態が `failure` でも、マージはできる。承認するまでマージできないようにする場合は、Worker ではなく GitHub で設定する。

リポジトリの **Settings > Rules > Rulesets** で main を対象にした ruleset を作成し、**Require status checks to pass** に `shot-viewer`（`statusName` を変更した場合は、その名前）を追加する。送信元には、作成した GitHub App を指定する。指定しないと、ワークフローから付けた同じ名前の状態でもマージできる。制限をやめる場合は、ruleset を無効にする。

main に直接 push している場合は、push も拒否されることがある。先に確認用のリポジトリで確認する。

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
```

最初の 1 回は比較元がないので、すべて「追加」として登録される。PR より先に、main で 1 回実行しておく。

`--server` には、ブラウザで開くときと同じ URL を指定する。違う URL では認証に失敗する。

## 古い結果の削除

毎日 3 時（日本時間）に、保存期間（`retentionDays`）が過ぎた実行と、その承認の記録、使われなくなった画像を削除する。main の最新の実行は残す。

## 手元での起動

リポジトリの直下で実行する。

```sh
pnpm install
pnpm build:cloud                 # 画面をビルドする
pnpm --dir cloud db:migrate      # 手元の D1 に表を作る
pnpm --dir cloud dev             # http://localhost:8787
```

別のターミナルで、比較結果を送る。`pnpm dev` で起動したサーバーは、ログインと送信の認証を省き、GitHub には何も送らない。

```sh
node cli.mjs upload path/to/reg.json --server http://localhost:8787
```

画面をビルドし直したら、ブラウザを再読み込みする。

R2 と D1 のデータは `cloud/.cloudflare/state/` に保存される。最初からやり直すときは、このフォルダを削除する。

## 開発

```sh
pnpm check         # 型、lint、書式、テスト
pnpm build         # デプロイせずに、画面と Worker をビルドする
pnpm db:generate   # src/db/schema.ts を変更したら実行する
```

`pnpm check` の前に、リポジトリの直下で `pnpm build:cloud` を実行しておく。
