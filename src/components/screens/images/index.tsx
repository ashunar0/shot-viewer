import { Badge, Button, Link } from "@design-css/react";
import {
  isPartial,
  kindLabels,
  kinds,
  type ReportItem,
  type RunSource,
  type Subject,
  type Summary,
} from "../../../domains/report/rules";
import { RunSourceText } from "../../widgets/runSource";
import { SubjectName } from "../../widgets/subjectName";
import { ImageCard } from "./imageCard";

type ImagesScreenProps = {
  summary: Summary;
  /** どの実行の結果か。npx shot-viewer では undefined */
  run?: RunSource;
  /** 1 件の画面を表示している間は false */
  isVisible: boolean;
  /** 選択中の条件の画像 */
  itemOf: (subject: Subject) => ReportItem;
  onSelect: (subject: Subject, item: ReportItem) => void;
  onOpen: (item: ReportItem) => void;
};

/** 差分のあるコンポーネントの一覧 */
export function ImagesScreen({ summary, run, isVisible, itemOf, onSelect, onOpen }: ImagesScreenProps) {
  const { subjects, subjectCount, itemCount, imageCount } = summary;
  return (
    <main className="mx-auto max-w-350 px-8 pt-10 pb-20">
      {run && (
        <nav className="mb-4">
          <Link href="/" className="text-accent-fg">実行の一覧へ戻る</Link>
        </nav>
      )}
      <header className="flex items-center justify-between gap-8 border-b border-border pb-6">
        <div>
          <h1 className="text-2xl font-semibold">画像の比較</h1>
          <p className="text-fg-muted">
            画像 {imageCount} 枚のうち {itemCount} 枚に差分
          </p>
          {run && (
            <div className="mt-3">
              <RunSourceText run={run} />
            </div>
          )}
        </div>
        <dl className="flex gap-8">
          {kinds.map((kind) => (
            <Count
              key={kind}
              label={kindLabels[kind]}
              value={subjects.filter((subject) => subject.kind === kind).length}
            />
          ))}
          {subjectCount !== undefined && (
            <div className="border-l border-border pl-6">
              <Count label="コンポーネント" value={subjectCount} />
            </div>
          )}
        </dl>
      </header>
      {subjects.length ? (
        <Overview subjects={subjects} />
      ) : (
        <p className="py-7 text-center text-fg-muted">差分はありません。</p>
      )}
      <div className="space-y-6">
        {subjects.map((subject) => (
          <ImageCard
            key={subject.id}
            subject={subject}
            item={itemOf(subject)}
            isVisible={isVisible}
            onSelect={(item) => onSelect(subject, item)}
            onOpen={onOpen}
          />
        ))}
      </div>
    </main>
  );
}

const Count = ({ label, value }: { label: string; value: number }) => (
  <div className="flex min-w-10 flex-col-reverse text-fg-muted">
    <dt>{label}</dt>
    <dd className="text-2xl">{value}</dd>
  </div>
);

/** スクロールしなくても、差分のあるコンポーネントがすべてわかるように、名前を並べる */
function Overview({ subjects }: { subjects: Subject[] }) {
  return (
    <nav aria-labelledby="overview" className="py-6">
      <h2 id="overview" className="mb-2.5 font-semibold">
        差分のあるコンポーネント
      </h2>
      <ul className="flex flex-wrap gap-2">
        {subjects.map((subject) => (
          <li key={subject.id}>
            <Button asChild emphasis="outline" size="sm" className="font-normal">
              <a href={`#${encodeURIComponent(subject.id)}`}>
                <span>
                  <SubjectName subject={subject} />
                </span>
                <OverviewCount subject={subject} />
              </a>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function OverviewCount({ subject }: { subject: Subject }) {
  const { kind, items, total } = subject;
  if (kind !== "changed") return <Badge size="sm">{kindLabels[kind]}</Badge>;
  if (total === 1) return null;
  if (!isPartial(subject)) return <Badge size="sm">{items.length} 条件</Badge>;
  return (
    <Badge size="sm" tone="warning">
      {items.length} / {total} 条件
    </Badge>
  );
}
