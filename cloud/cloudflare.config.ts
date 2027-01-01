import { bindings, defineConfig, triggers } from "cf/config";

// フォークして使うときは、name、domains、DB と IMAGES の name と id を変更する
export default defineConfig(({ mode }) => ({
  worker: {
    name: "shot-viewer",
    entrypoint: "./src/main.ts",
    compatibilityDate: "2026-12-31",
    // 画面のログイン（Cloudflare Access）を設定するまで、デプロイしても公開されないようにする
    workersDev: false,
    previewUrls: false,
    domains: ["vrt.ashunar0.dev"],
    observability: { enabled: true, traces: { enabled: true } },
    // 画面のファイルの場所は、vite.config.ts の publicDir で指定する
    assets: { htmlHandling: "none", runWorkerFirst: ["/*", "!/assets/*"] },
    // 古い実行と画像の削除。日本時間の 3 時
    triggers: [triggers.scheduled({ schedule: "0 18 * * *" })],
    env: {
      // ブラウザで画面を開くときの URL。pnpm dev のときだけ、手元の URL にする
      APP_URL: bindings.text(
        mode === "development" ? "http://localhost:8787" : "https://vrt.ashunar0.dev",
      ),
      // Cloudflare Access のチームのドメイン（例: https://example.cloudflareaccess.com）と、アプリケーションの AUD。
      // どちらかが空なら、画面を表示しない
      ACCESS_TEAM_DOMAIN: bindings.text("https://hidden-field-644c.cloudflareaccess.com"),
      ACCESS_AUD: bindings.text("608b27d3b234aebdb95d86d7a3f9e6063544c4c13e6badacf4bebf5e8c198d40"),
      // 結果の送信を許可する GitHub のリポジトリ（例: { id: "123456789", mainBranch: "main" }）
      // ashunar0/design-css
      // id 以外は省略できる。運用の方針（GitHub に付ける状態、保存期間など）は README.md の「設定項目」を参照
      REPOSITORIES: bindings.json([{ id: "1518185881", mainBranch: "main" }]),
      // コミットの状態を付ける GitHub App の Client ID。秘密鍵は cf workers secrets update で登録する。
      // GITHUB_APP_PRIVATE_KEY を bindings.secret() で宣言すると、登録するまでデプロイできなくなるので、ここには書かない
      GITHUB_APP_CLIENT_ID: bindings.text("Iv23li4uCf5bYv4zZoWr"),
      ASSETS: bindings.assets(),
      IMAGES: bindings.r2({ name: "shot-viewer-images" }),
      DB: bindings.d1({ name: "shot-viewer", id: "72668de7-aedd-41d9-97bb-912025842038" }),
    },
  },
}));
