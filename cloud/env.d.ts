/** wrangler.jsonc と .dev.vars の値。追加したら、ここにも書く */
declare global {
  // cloudflare:workers の env の型を、このアプリの Env にする
  namespace Cloudflare {
    interface Env extends globalThis.Env {}
  }

  interface Env {
    DB: D1Database;
    IMAGES: R2Bucket;
    ASSETS: Fetcher;
    /** 結果を送信するときの認証に使う値。未設定なら、送信をすべて拒否する */
    UPLOAD_TOKEN?: string;
  }
}

export {};
