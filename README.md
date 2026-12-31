# shot-viewer

[reg-cli](https://github.com/reg-viz/reg-cli) の比較結果をブラウザで表示するツール。差分のあるコンポーネントの一覧と、1 件ずつ比較する画面（2 up・1 up）がある。画面は [design-css](https://www.npmjs.com/package/@design-css/react) のコンポーネントで作っている。

```sh
pnpm install && pnpm build              # 初回と、画面のコードを変更したとき
node server.mjs path/to/reg.json        # http://127.0.0.1:4400/
node server.mjs path/to/reg.json 4401   # ポート番号を指定する場合
```

- `reg.json` は、reg-cli の `-J` オプションで出力した JSON
- reg-cli を再実行したあとは、ブラウザを再読み込みすると新しい結果が表示される
- ファイル名を `Dialog.請求書を削除--kohaku-dark-390.png`（`コンポーネント.状態--条件-画面の幅`）の形にすると、条件だけが違う画像が 1 枚のカードにまとまる。`--` がない画像は、1 枚ずつカードになる

## 開発

4400 番で `server.mjs` を起動したまま `pnpm dev` を実行すると、比較結果と画像を `server.mjs` から読み込む。

| 変更する内容 | ファイル |
|---|---|
| 色、文字、角丸 | `src/design/design.css`。変数で表せない見た目は `src/design/components.css` |
| 差分の判定基準 | `src/lib/diffWorker.js` の先頭の定数 |
| フォーカスを自動でオンにする基準 | `src/components/widgets/comparison/loadComparison.tsx` の `FEW_PIXELS` |
