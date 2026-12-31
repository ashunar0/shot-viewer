export type Kind = "changed" | "added" | "deleted";

export const kindLabels: Record<Kind, string> = { changed: "変更", added: "追加", deleted: "削除" };
export const kinds = Object.keys(kindLabels) as Kind[];

/** server.mjs と cloud/ が report.json で返す内容。画像のファイル名を、種類ごとに分けている */
export type Report = Record<Kind, string[]> & {
  /** 差分のない画像。以前の server.mjs を起動したままの場合は、件数だけが届く */
  passed?: string[];
  passedCount: number;
  /** どの実行の結果か。cloud/ だけが返す */
  run?: RunSource;
  /** 承認の状態。cloud/ だけが返す */
  review?: Review;
};

export type Decision = "approved" | "rejected";

/** 画像 1 枚の承認または却下 */
export type DecisionRecord = {
  /** 画像のファイル名 */
  name: string;
  decision: Decision;
  /** 操作した人のメールアドレス */
  by: string;
  /** ISO 8601 */
  at: string;
  /** 承認を引き継いだ PR の番号。この実行の画面で操作した場合は null */
  pullRequest: number | null;
};

export type Review = {
  /** 含まれていない画像は未確認 */
  decisions: DecisionRecord[];
  /** ログインしている人が承認できるか */
  canApprove: boolean;
  /** 同じ PR の、より新しい実行 */
  newerRunId: string | null;
  /** 承認の状態を、GitHub に反映できていない */
  isGithubOutdated: boolean;
};

export type ReviewState = "unreviewed" | Decision;

/** 未確認が 1 件でもあれば未確認、なければ、却下が 1 件でもあれば却下。差分がなければ undefined */
export function reviewStateOf({ unreviewed, rejected, approved }: Record<ReviewState, number>): ReviewState | undefined {
  if (unreviewed) return "unreviewed";
  if (rejected) return "rejected";
  return approved ? "approved" : undefined;
}

/** 比較したリポジトリとコミット */
export type RunSource = {
  repository: string;
  branch: string;
  commit: string;
  pullRequest: number | null;
  /** ISO 8601 */
  createdAt: string;
};

/** GitHub の PR。PR の実行でなければ undefined */
export const pullRequestUrl = ({ repository, pullRequest }: RunSource) =>
  pullRequest === null ? undefined : `https://github.com/${repository}/pull/${pullRequest}`;

/** 実行の一覧の 1 行 */
export type RunSummary = RunSource & {
  id: string;
  diffCount: number;
  imageCount: number;
  /** 差分がなければ null */
  review: ReviewState | null;
};

/** 差分のある 1 枚の画像 */
export type ReportItem = {
  /** 画像のファイル名 */
  name: string;
  kind: Kind;
  /** デザイン・テーマ・画面の幅。"hisui-light-1280" など。ファイル名に書かれていなければ空 */
  condition: string;
};

/** 差分のあるコンポーネント。状態が違うものは分ける。条件だけが違う画像をまとめる */
export type Subject = {
  id: string;
  component: string;
  state: string;
  kind: Kind;
  items: ReportItem[];
  /** 差分のない条件も含めた、条件の数 */
  total?: number;
};

export type Summary = { subjects: Subject[]; subjectCount?: number; itemCount: number; imageCount: number };

/** "Dialog.請求書を削除--kohaku-dark-390.png" を、コンポーネント・状態・条件に分ける */
export function parseName(name: string) {
  const base = name.replace(/\.\w+$/, "");
  const [, id = base, condition = ""] = base.match(/^(.+?)--(.+)$/) ?? [];
  if (!condition) return { id, component: id, state: "", condition };
  const [component = id, ...state] = id.split(".");
  return { id, component, state: state.join("."), condition };
}

export function summarize(report: Report): Summary {
  const all = [
    ...kinds.flatMap((kind) => report[kind].map((name) => ({ name, kind }))),
    ...(report.passed ?? []).map((name) => ({ name, kind: undefined })),
  ].map((image) => ({ ...image, ...parseName(image.name) }));

  const groups = Map.groupBy(all, ({ id }) => id);
  const subjects = [...groups].flatMap(([id, images]): Subject[] => {
    const items = images.flatMap(({ name, kind, condition }) => (kind ? [{ name, kind, condition }] : []));
    const [first] = images;
    if (!first || !items.length) return [];
    const { component, state } = first;
    // 一部の条件だけが追加・削除された場合は、コンポーネントの変更として扱う
    const kind = first.kind && images.every((image) => image.kind === first.kind) ? first.kind : "changed";
    return [{ id, component, state, kind, items, total: report.passed && images.length }];
  });
  const itemCount = subjects.reduce((sum, { items }) => sum + items.length, 0);
  return {
    subjects,
    subjectCount: report.passed && groups.size,
    itemCount,
    imageCount: itemCount + report.passedCount,
  };
}

const widthOf = ({ condition }: ReportItem) => Number(condition.match(/\d+$/)?.[0] ?? 0);

/** 最初に表示する画像。画面の幅が一番広く、ダークモードでないもの */
export function defaultItem({ items }: Subject) {
  const widest = Math.max(...items.map(widthOf));
  const isDark = (item: ReportItem) => item.condition.split("-").includes("dark");
  return items.find((item) => widthOf(item) === widest && !isDark(item)) ?? items[0]!;
}

/** "hisui-light-1280" を "hisui light 1280px" にする */
export const conditionLabel = ({ condition }: ReportItem) =>
  condition.replace(/(^|-)(\d+)$/, "$1$2px").replaceAll("-", " ");

/** 差分のない条件がある */
export const isPartial = ({ items, total }: Subject) => total !== undefined && items.length < total;

/** "16 条件のうち 4 条件で変更" など。条件が 1 つしかなければ空 */
export function describeChanges(subject: Subject) {
  const { items, total } = subject;
  if (total === 1) return "";
  const counts = kinds
    .map((kind) => ({ kind, count: items.filter((item) => item.kind === kind).length }))
    .filter(({ count }) => count > 0);
  if (counts.length === 1 && total === items.length) return `${total} 条件すべてで${kindLabels[counts[0]!.kind]}`;
  const changes = counts.map(({ kind, count }) => `${count} 条件で${kindLabels[kind]}`).join("、");
  return total ? `${total} 条件のうち ${changes}` : changes;
}

export type Decisions = ReadonlyMap<string, DecisionRecord>;

export const reviewStateLabels: Record<ReviewState, string> = {
  unreviewed: "未確認",
  rejected: "却下",
  approved: "承認済み",
};

export type SubjectReview = {
  state: ReviewState;
  /** 未確認の画像 */
  unreviewed: ReportItem[];
  /** 最後の承認または却下。未確認なら undefined */
  last?: DecisionRecord;
};

/** コンポーネントの状態。画像の状態から決める */
export function reviewSubject({ items }: Subject, decisions: Decisions): SubjectReview {
  const unreviewed = items.filter(({ name }) => !decisions.has(name));
  const records = items.flatMap(({ name }) => decisions.get(name) ?? []);
  const countOf = (decision: Decision) => records.filter((record) => record.decision === decision).length;
  const state = reviewStateOf({
    unreviewed: unreviewed.length,
    rejected: countOf("rejected"),
    approved: countOf("approved"),
  })!;
  if (state === "unreviewed") return { state, unreviewed };
  const last = records.filter(({ decision }) => decision === state).toSorted((a, b) => b.at.localeCompare(a.at))[0];
  return { state, unreviewed, last };
}

/** 状態ごとの、コンポーネントの数 */
export function countReviews(reviews: SubjectReview[]): Record<ReviewState, number> {
  const counts = { unreviewed: 0, rejected: 0, approved: 0 };
  for (const { state } of reviews) counts[state]++;
  return counts;
}

/** 次の未確認のコンポーネント。最後まで進んだら、先頭に戻って探す */
export function nextUnreviewed(subjects: Subject[], current: Subject, decisions: Decisions) {
  const index = subjects.indexOf(current);
  return [...subjects.slice(index + 1), ...subjects.slice(0, index)].find(
    (subject) => reviewSubject(subject, decisions).state === "unreviewed",
  );
}
