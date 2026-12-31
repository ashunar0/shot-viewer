# shot-viewer cloud

比較結果を受け取り、URL で表示する Worker。設計は [docs/cloud-design.md](../docs/cloud-design.md) を参照。

まだ試作で、画面のログインがない。デプロイせずに、手元で使う。

## 手元での起動

Node.js 22.19 以上が必要。リポジトリの直下で実行する。

```sh
pnpm install
pnpm build                                  # 画面をビルドする
cp cloud/.dev.vars.example cloud/.dev.vars  # UPLOAD_TOKEN に好きな値を書く
pnpm --dir cloud db:migrate                 # 手元の D1 に表を作る
pnpm --dir cloud dev                        # http://localhost:8787
```

別のターミナルで、比較結果を送る。

```sh
export SHOT_VIEWER_TOKEN=<UPLOAD_TOKEN と同じ値>
node cli.mjs upload path/to/reg.json --server http://localhost:8787
```

表示された URL を開くと、差分を確認できる。`http://localhost:8787/` には、実行の一覧が表示される。

R2 と D1 のデータは `cloud/.wrangler/` に保存される。最初からやり直すときは、このフォルダを削除する。

## 開発

```sh
pnpm check         # 型、lint、書式、テスト
pnpm build         # デプロイせずに、Worker をビルドする
pnpm db:generate   # src/db/schema.ts を変更したら実行する
```

`pnpm check` の前に、リポジトリの直下で `pnpm build` を実行しておく。
