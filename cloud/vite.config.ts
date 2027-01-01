import { cloudflare } from "@cloudflare/vite-plugin";
import { honoKit } from "hono-kit/vite";
import { defineConfig } from "vite";

export default defineConfig(({ command, isPreview }) => ({
  plugins: [honoKit(), cloudflare()],
  // 画面は、リポジトリの直下の src/ から pnpm build:cloud で作る
  publicDir: "dist",
  // Worker の出力先は cf が決める（.cloudflare/output/）。標準の dist のままだと、Vite が dist の変更を監視せず、
  // 画面をビルドし直しても pnpm dev に反映されない
  build: { outDir: ".cloudflare/vite" },
  // 手元の開発で、ログインと署名の確認を省くための定数。開発サーバーだけが true になる。
  // mode や環境変数ではなくコマンドで決まるので、ビルドしたものは必ず false になる
  define: { IS_LOCAL: JSON.stringify(command === "serve" && !isPreview) },
  server: { port: 8787, strictPort: true },
}));
