export type Kind = "changed" | "added" | "deleted";

export const kindLabels: Record<Kind, string> = { changed: "変更", added: "追加", deleted: "削除" };
export const kinds = Object.keys(kindLabels) as Kind[];

/** server.mjs が /report.json で返す内容 */
export type Report = Record<Kind, string[]> & { passedCount: number };

export type ReportItem = {
  /** 画像のファイル名 */
  name: string;
  kind: Kind;
  component: string;
  /** 状態と条件。ファイル名に書かれていなければ空 */
  story: string;
  screenWidth?: string;
};

/** "Dialog.請求書を削除--kohaku-dark-390.png" を、コンポーネント・条件・画面の幅に分ける */
export function parseName(name: string): Pick<ReportItem, "component" | "story" | "screenWidth"> {
  const base = name.replace(/\.\w+$/, "");
  const match = base.match(/^([^.]+?)(?:\.(.+?))?--(.+?)(?:-(\d+))?$/);
  if (!match) return { component: base, story: "" };
  const [, component = base, state = "", conditions = "", screenWidth] = match;
  return { component, story: `${state} ${conditions.replaceAll("-", " ")}`.trim(), screenWidth };
}

/** 変更・追加・削除のあった画像を、コンポーネントごとに並べる */
export function listItems(report: Report): ReportItem[] {
  const items = kinds.flatMap((kind) =>
    report[kind].map((name) => ({ name, kind, ...parseName(name) })),
  );
  return [...groupByComponent(items).values()].flat();
}

export const groupByComponent = (items: ReportItem[]) =>
  Map.groupBy(items, (item) => item.component);
