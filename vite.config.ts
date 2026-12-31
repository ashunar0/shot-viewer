import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// pnpm dev のときは、比較結果と画像を node cli.mjs（4400 番）から読む
const proxy = { target: "http://127.0.0.1:4400", changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 画面に組み込んだライブラリのライセンスを、dist/ に出力する
  build: { license: { fileName: "third-party-licenses.md" } },
  server: { host: "127.0.0.1", proxy: { "/report.json": proxy, "/image": proxy } },
});
