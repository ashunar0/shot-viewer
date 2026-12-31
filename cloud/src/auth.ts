import { err, guard, Unauthorized } from "hono-kit";

const digest = (value: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));

/** 結果の送信元（CI）の認証。画面のログインとは別にする */
export const requireUploader = guard({ 401: Unauthorized }, async (c) => {
  const expected = c.var.deps.uploadToken;
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!expected || !token) return err(Unauthorized.code);
  // 比較にかかる時間から値を推測されないようにする
  const isValid = crypto.subtle.timingSafeEqual(await digest(token), await digest(expected));
  if (!isValid) return err(Unauthorized.code);
});
