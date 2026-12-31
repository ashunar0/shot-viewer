import { z } from "zod";
import { repositoriesSchema } from "#/domains/run/rules";

const settingsSchema = z.object({
  /** 画面を開くときの URL。画面からの操作の確認と、GitHub に表示するリンクに使う */
  APP_URL: z.url({
    protocol: /^https?$/,
    error: "https:// から始まる URL を指定してください（例: https://vrt.example.com）",
  }),
  REPOSITORIES: repositoriesSchema,
});

/** wrangler.jsonc の設定を確認する。誤りがあれば、すべての項目と理由を示して止める */
export const parseSettings = (env: unknown) => {
  const parsed = settingsSchema.safeParse(env, { error: describeIssue });
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      ({ path, message }) => `- ${z.core.toDotPath(path)}: ${message}`,
    );
    throw new Error(`Worker の設定に誤りがあります\n${lines.join("\n")}`);
  }
  return { appUrl: new URL(parsed.data.APP_URL).origin, repositories: parsed.data.REPOSITORIES };
};
export type Settings = ReturnType<typeof parseSettings>;

const typeNames: Record<string, string> = {
  string: "文字列",
  int: "整数",
  number: "数",
  boolean: "true または false",
  array: "配列",
  object: "オブジェクト",
};

const describeIssue: z.core.$ZodErrorMap = (issue) => {
  if (issue.code === "invalid_type") {
    const expected = typeNames[issue.expected] ?? issue.expected;
    return issue.input === undefined
      ? `${expected}を指定してください`
      : `${expected}で指定してください`;
  }
  if (issue.code === "invalid_value") {
    return `${issue.values.join("、")} のいずれかを指定してください（現在の値: ${JSON.stringify(issue.input)}）`;
  }
  if (issue.code === "unrecognized_keys") return `使用できない項目です: ${issue.keys.join("、")}`;
  if (issue.code === "too_small") return `${issue.minimum} 以上で指定してください`;
  if (issue.code === "too_big") return `${issue.maximum} 以下で指定してください`;
};
