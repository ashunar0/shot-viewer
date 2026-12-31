import { dataUrl } from "../../../lib/useRoute";
import type { Decision, Report, Review } from "../rules";

/** none は取り消し */
export type Change = { names: string[]; decision: Decision | "none" };

export class RequestError extends Error {
  readonly status: number;
  constructor(path: string, status: number) {
    super(`${path}: ${status}`);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(dataUrl(path), {
    ...init,
    // ログインの期限が切れたときに、Access がログイン画面への移動ではなく 401 を返すようにする
    headers: { "X-Requested-With": "XMLHttpRequest", ...init.headers },
  });
  if (!response.ok) throw new RequestError(path, response.status);
  return response.json();
}

export const fetchReport = () => request<Report>("report.json");

export const putDecisions = (change: Change) =>
  request<Review>("decisions", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });

/** GitHub への反映をやり直す */
export const resendGithubStatus = () => request<{ ok: true }>("github-status", { method: "POST" });
