# shot-viewer

[reg-cli](https://github.com/reg-viz/reg-cli) の比較結果をブラウザで表示するツール。2up・1up、差分の強調、点滅、拡大鏡に対応している。

```sh
node server.mjs path/to/reg.json        # http://127.0.0.1:4400/
node server.mjs path/to/reg.json 4401   # ポート番号を指定する場合
```

- Node.js 20.11 以上が必要。インストールやビルドは不要
- `reg.json` は、reg-cli の `-J` オプションで出力した JSON
- reg-cli を再実行したあとは、ブラウザを再読み込みすると新しい結果が表示される
- キーの割り当ては、画面の `?` で確認できる
- 差分の判定基準（色の差、同じ場所として数える距離）は、`public/diff-worker.js` の先頭の定数で変更できる
