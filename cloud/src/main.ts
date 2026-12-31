import { createApp } from "hono-kit";
import { createWorker } from "hono-kit/worker";
import { wireDb } from "./db/index";
import { registerRoutes } from "./routes.gen";

/** ハンドラーが c.var.deps で読むもの。テストでは一部を差し替える */
export const makeDeps = (env: Env) => ({
  db: wireDb(env.DB),
  images: env.IMAGES,
  assets: env.ASSETS,
  uploadToken: env.UPLOAD_TOKEN,
});

export const buildApp = (deps = makeDeps, clock?: () => Date) => {
  const app = createApp({ makeDeps: deps, clock });
  registerRoutes(app);
  return app;
};

export default createWorker({ makeDeps, fetch: buildApp().fetch });
