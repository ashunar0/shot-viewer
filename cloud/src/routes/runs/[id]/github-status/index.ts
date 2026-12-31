import { createHandler, err, NotFound, requireAuth, requireSameOrigin } from "hono-kit";
import { z } from "zod";
import { findFinishedRun, syncGithubStatus } from "#/domains/run/index";
import { GithubUnavailable } from "#/lib/github";

/** GitHub への反映をやり直す */
export const POST = createHandler(
  {
    auth: [requireSameOrigin((env) => env.APP_URL), requireAuth],
    param: z.object({ id: z.string() }),
    response: { 200: z.object({ ok: z.literal(true) }), 404: NotFound, 502: GithubUnavailable },
  },
  async (c, { param }) => {
    const { db } = c.var.deps;
    const run = await findFinishedRun(db, param.id);
    if (!run) return err(NotFound.code);
    const synced = await syncGithubStatus(db, c.var.deps, run);
    if (!synced.ok) return synced;
    return { ok: true as const };
  },
);
