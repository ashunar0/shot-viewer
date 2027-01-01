import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { parseSettings } from "#/config";
import { settingsOf } from "#/domains/run/rules";

const APP_URL = "https://vrt.example.com";
const messageOf = (repositories: unknown, appUrl: unknown = APP_URL) => {
  try {
    parseSettings({ APP_URL: appUrl, REPOSITORIES: repositories });
  } catch (error) {
    return (error as Error).message;
  }
};

it("省略した項目は、標準の値になる", () => {
  const { repositories } = parseSettings({ APP_URL, REPOSITORIES: [{ id: "1" }] });

  expect(repositories).toEqual([
    {
      id: "1",
      mainBranch: "main",
      statusName: "shot-viewer",
      statuses: {
        pullRequest: { unreviewed: "failure", rejected: "failure" },
        main: { unreviewed: "success", rejected: "success" },
      },
      inheritApprovals: true,
      retentionDays: { main: 90, others: 30 },
    },
  ]);
  // 設定にないリポジトリも、同じ標準の値にする
  expect(settingsOf(repositories, "2")).toEqual({ ...repositories[0], id: "2" });
});

it("一部の項目だけを指定できる", () => {
  const { repositories } = parseSettings({
    APP_URL,
    REPOSITORIES: [{ id: "1", retentionDays: { main: 7 }, approvers: ["A@Example.com"] }],
  });
  expect(repositories[0]).toMatchObject({
    retentionDays: { main: 7, others: 30 },
    approvers: ["a@example.com"],
  });
});

it("cloudflare.config.ts の設定を読み込める", () => {
  expect(parseSettings(env).appUrl).toBe("https://vrt.ashunar0.dev");
});

it.each([
  [
    "項目名の誤り",
    [{ id: "1", mainBranhc: "main" }],
    "REPOSITORIES[0]: 使用できない項目です: mainBranhc",
  ],
  ["ID の型", [{ id: 1 }], "REPOSITORIES[0].id: 文字列で指定してください"],
  ["ID の形", [{ id: "owner/repo" }], "REPOSITORIES[0].id: リポジトリの ID を数字"],
  ["ID がない", [{}], "REPOSITORIES[0].id: 文字列を指定してください"],
  ["ID の重複", [{ id: "1" }, { id: "1" }], "REPOSITORIES[1].id: 同じ ID が重複しています: 1"],
  ["日数", [{ id: "1", retentionDays: { main: 0 } }], "REPOSITORIES[0].retentionDays.main: 1 以上"],
  [
    "日数の型",
    [{ id: "1", retentionDays: { main: "9" } }],
    "retentionDays.main: 数で指定してください",
  ],
  ["承認者が空", [{ id: "1", approvers: [] }], "REPOSITORIES[0].approvers: 1 人以上を指定"],
  ["承認者の形", [{ id: "1", approvers: ["asahi"] }], "approvers[0]: メールアドレスを指定"],
  [
    "状態",
    [{ id: "1", statuses: { pullRequest: { unreviewed: "neutral" } } }],
    'REPOSITORIES[0].statuses.pullRequest.unreviewed: success、failure、pending のいずれかを指定してください（現在の値: "neutral"）',
  ],
  ["状態の項目名", [{ id: "1", statuses: { pr: {} } }], "statuses: 使用できない項目です: pr"],
  [
    "引き継ぎ",
    [{ id: "1", inheritApprovals: "false" }],
    "REPOSITORIES[0].inheritApprovals: true または false で指定してください",
  ],
  ["配列ではない", "1", "REPOSITORIES: 配列で指定してください"],
])("%sが誤っていれば、項目と理由を示す", (_, repositories, expected) => {
  expect(messageOf(repositories)).toContain(expected);
});

it("誤りが複数あれば、すべて示す", () => {
  const message = messageOf([{ id: "1", approvers: [] }], "vrt.example.com");
  expect(message?.split("\n")).toHaveLength(3);
  expect(message).toContain("- APP_URL: https:// から始まる URL");
});

it("GitHub App は、Client ID と秘密鍵がそろったときだけ使う", () => {
  const appOf = (clientId?: string, privateKey?: string) =>
    parseSettings({
      APP_URL,
      REPOSITORIES: [],
      GITHUB_APP_CLIENT_ID: clientId,
      GITHUB_APP_PRIVATE_KEY: privateKey,
    }).githubApp;
  const key = "-----BEGIN PRIVATE KEY-----";
  expect(appOf()).toBeUndefined();
  expect(appOf("id")).toBeUndefined();
  expect(appOf("", key)).toBeUndefined();
  expect(appOf("id", key)).toEqual({ clientId: "id", privateKey: key });
  // GitHub からダウンロードしたままの形式。エラーに鍵の内容を含めない
  expect(() => appOf("id", "-----BEGIN RSA PRIVATE KEY-----\nsecret")).toThrow(
    /^(?=[^]*GITHUB_APP_PRIVATE_KEY: PKCS#8 形式)(?![^]*secret)/,
  );
});
