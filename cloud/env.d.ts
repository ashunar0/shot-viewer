/** cloudflare.config.ts の env の値。追加したら、ここにも書く */
declare global {
  // cloudflare:workers の env の型を、このアプリの Env にする
  namespace Cloudflare {
    interface Env extends globalThis.Env {}
  }

  interface Env {
    DB: D1Database;
    IMAGES: R2Bucket;
    ASSETS: Fetcher;
    ACCESS_TEAM_DOMAIN: string;
    ACCESS_AUD: string;
    APP_URL: string;
    /** 形は src/domains/run/rules.ts の repositoriesSchema で確認する */
    REPOSITORIES: unknown;
    GITHUB_APP_CLIENT_ID: string;
    /** cf workers secrets update で登録する。未登録なら undefined */
    GITHUB_APP_PRIVATE_KEY?: string;
  }

  /** 手元の開発（pnpm dev）なら true。vite.config.ts の define で決まる */
  const IS_LOCAL: boolean;
}

export {};
