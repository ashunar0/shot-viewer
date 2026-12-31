import { createHandler, NotFound, requireAuth, requireSameOrigin } from "hono-kit";
import { z } from "zod";
import { decide, findReview, syncGithubStatus } from "#/domains/run/index";
import {
  decisionInputSchema,
  ImageNotFound,
  NotApprover,
  reviewSchema,
  toReview,
} from "#/domains/run/rules";

/** 画像の承認・却下・取り消し。送られた画像の、保存したあとの状態を返す */
export const PUT = createHandler(
  {
    // Access の Cookie は別のサイトからの送信にも付くので、画面と同じ URL からの送信だけを受け付ける
    auth: [requireSameOrigin((env) => env.APP_URL), requireAuth],
    param: z.object({ id: z.string() }),
    json: decisionInputSchema,
    response: { 200: reviewSchema, 403: NotApprover, 404: NotFound, 422: ImageNotFound },
  },
  async (c, { param, json }) => {
    const { db, repositories } = c.var.deps;
    const { email } = c.var.currentUser;
    const target = { runId: param.id, email, now: c.get("now") };
    const result = await decide(db, repositories, target, json);
    if (!result.ok) return result;
    // 失敗しても、承認は保存できている。画面には isGithubOutdated で知らせる
    const synced = await syncGithubStatus(db, c.var.deps, result.value);
    if (!synced.ok) console.warn(JSON.stringify({ kind: "status-not-synced", run: param.id }));
    const review = await findReview(db, result.value, json.names);
    return toReview(review, { repositories, run: result.value, email });
  },
);
