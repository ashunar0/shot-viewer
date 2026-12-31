import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// pnpm dev のときは、比較結果と画像を node server.mjs（4400 番）から読む
const proxy = { target: "http://127.0.0.1:4400", changeOrigin: true };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: "127.0.0.1", proxy: { "/report.json": proxy, "/image": proxy } },
});
