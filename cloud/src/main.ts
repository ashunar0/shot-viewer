import { env as workerEnv } from "cloudflare:workers";
import { createApp } from "hono-kit";
import { createWorker } from "hono-kit/worker";
import { accessKeysOf, githubKeys, makeSessionUser } from "./auth";
import { parseSettings } from "./config";
import { wireDb } from "./db/index";
import { makeGithub } from "./lib/github";
import { crons, registerRoutes } from "./routes.gen";

// 設定の誤りに、起動したときに気づけるようにする
const { appUrl, repositories, githubApp } = parseSettings(workerEnv);

// リクエストごとに作ると、公開鍵を毎回取得することになる
const accessKeys = accessKeysOf(workerEnv.ACCESS_TEAM_DOMAIN);

/** ハンドラーが c.var.deps で読むもの。テストでは一部を差し替える */
export const makeDeps = (env: Env) => ({
  db: wireDb(env.DB),
  images: env.IMAGES,
  assets: env.ASSETS,
  isLocal: IS_LOCAL,
  sessionUser: makeSessionUser({
    teamDomain: env.ACCESS_TEAM_DOMAIN,
    audience: env.ACCESS_AUD,
    keys: accessKeys,
    isLocal: IS_LOCAL,
  }),
  githubKeys,
  repositories,
  appUrl,
  // 手元では送信元の署名を確認しないので、GitHub には送らない
  github: IS_LOCAL || !githubApp ? undefined : makeGithub(githubApp),
});

export const buildApp = (deps = makeDeps, clock?: () => Date) => {
  const app = createApp({ makeDeps: deps, clock });
  registerRoutes(app);
  return app;
};

export default createWorker({ makeDeps, fetch: buildApp().fetch, crons });
