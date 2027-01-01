# shot-viewer

[reg-cli](https://github.com/reg-viz/reg-cli) で比較したスクリーンショットを、ブラウザで確認するツール。変更前と変更後を横に並べ、変わった部分だけを明るく表示する。

![変更前と変更後の画像を並べた画面。変更後の画像では、変わった部分だけが明るく表示されている](docs/screenshot.png)

## 使い方

変更前の画像を `before/`、変更後の画像を `after/` に、同じファイル名で保存しておく。

```sh
npx reg-cli after before diff -J reg.json -I
npx shot-viewer reg.json --open
```

1 行目で画像を比較し、結果を `reg.json` に出力する。`-I` を付けると、差分があっても reg-cli がエラーで終了しない。2 行目で結果をブラウザに表示する。終了するときは `Ctrl + C` を押す。

画像を撮り直して reg-cli を再実行したときは、ブラウザを再読み込みすると新しい結果が表示される。

| オプション | 内容 |
|---|---|
| `--port <番号>` | ポート番号。標準は 4400 |
| `--open` | 起動したあとにブラウザで開く |
| `--help` | 使い方を表示する |

- Node.js 20.19.6 以上が必要
- 画面は `127.0.0.1` だけで公開され、ほかの PC からは見られない。配信する画像は、`reg.json` に載っているものだけ

## 画像のファイル名

`--` のあとに条件（テーマや画面の幅など）を書くと、条件だけが違う画像が 1 枚のカードにまとまり、カードの中で条件を切り替えられる。

| ファイル名 | コンポーネント | 状態 | 条件 |
|---|---|---|---|
| `Avatar--hisui-light-1280.png` | Avatar | | hisui light 1280px |
| `Dialog.削除の確認--dark-390.png` | Dialog | 削除の確認 | dark 390px |
| `login.png` | login | | |

`--` がない画像も表示できる。その場合は、画像ごとに 1 枚のカードになる。

## 画面の操作

一覧で名前を選択すると、1 件ずつ比較する画面が開く。

| キー | 操作 |
|---|---|
| `←` `→` | 前後のコンポーネントに移動 |
| `Shift + ↑` `Shift + ↓` | 条件を切り替え |
| `1` | Before と After を切り替え（1 up のとき） |
| `3` | 差分の色の表示・非表示を切り替え |
| `Esc` | 一覧に戻る |

画像の右上のボタンでは、次の表示を切り替えられる。

- **フォーカス**: 変わった部分だけを明るくする。画像にカーソルを合わせると拡大される
- **点滅**: Before と After を交互に表示する
- **Diff**: 変わった部分を緑で塗る

## 開発

```sh
pnpm install
pnpm build
node cli.mjs path/to/reg.json   # 比較結果と画像を配信する
pnpm dev                        # 別のターミナルで実行する。画面のコードの変更がすぐに反映される
pnpm test
```

GitHub Actions で撮影した画像を前回と比べ、結果を URL で共有する仕組み（Cloudflare Workers）も用意している。設定の手順は [cloud/README.md](cloud/README.md)、設計は [docs/cloud-design.md](docs/cloud-design.md) を参照。

| 変更する内容 | ファイル |
|---|---|
| 色、文字、角丸 | 標準は hisui（`@hisui-ui/react`）の値。このアプリだけの値は `src/design/design.css`、コンポーネントの配置は `src/design/components.css` |
| 差分の判定基準 | `src/lib/diffWorker.js` の先頭の定数 |
| フォーカスを自動でオンにする基準 | `src/components/widgets/comparison/loadComparison.tsx` の `FEW_PIXELS` |

## ライセンス

MIT。画面に組み込んだライブラリのライセンスは、[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) とパッケージの `dist/third-party-licenses.md` に記載している。
