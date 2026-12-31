import { env } from "cloudflare:workers";
import { buildApp, makeDeps } from "#/main";

export const TOKEN = "test-token";

const app = buildApp((environment) => ({ ...makeDeps(environment), uploadToken: TOKEN }));

export const request = (path: string, init: RequestInit = {}) => app.request(path, init, env);

/** 認証の値を付けて、送信用の API を呼び出す */
export const send = (method: string, path: string, body?: unknown) =>
  request(path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });

export const hashOf = async (content: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const sendImage = async (content: string, hash?: string, type = "image/png") =>
  request(`/api/images/${hash ?? (await hashOf(content))}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": type },
    body: content,
  });
