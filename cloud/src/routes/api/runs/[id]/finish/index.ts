import { allowAnonymous, createHandler, NotFound } from "hono-kit";
import { z } from "zod";
import { requireUploader } from "#/auth";
import { finishRun, syncGithubStatus } from "#/domains/run/index";
import { ImagesMissing } from "#/domains/run/rules";
import { GithubUnavailable } from "#/lib/github";

/**
 * 送信の完了。画面に表示できる状態にして、GitHub に反映する。
 * 反映だけが失敗した場合は 502 を返す。CI がもう一度呼び出すと、反映だけをやり直す
 */
export const POST = createHandler(
  {
    auth: [requireUploader, allowAnonymous],
    param: z.object({ id: z.string() }),
    response: {
      200: z.object({ ok: z.literal(true), githubStatus: z.enum(["off", "synced"]) }),
      404: NotFound,
      409: ImagesMissing,
      502: GithubUnavailable,
    },
  },
  async (c, { param }) => {
    const { db } = c.var.deps;
    const context = { ...c.var.deps, now: c.get("now") };
    const result = await finishRun(db, context, c.var.source, param.id);
    if (!result.ok) return result;
    const synced = await syncGithubStatus(db, context, result.value);
    if (!synced.ok) return synced;
    return { ok: true as const, githubStatus: synced.value };
  },
);
