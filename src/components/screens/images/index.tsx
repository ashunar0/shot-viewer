import { useState } from "react";
import { flushSync } from "react-dom";
import { Alert, Badge, Button, Link } from "@hisui-ui/react";
import type { ReviewController } from "../../../domains/report/client/useReview";
import {
  countReviews,
  isPartial,
  kindLabels,
  kinds,
  type Kind,
  reviewSubject,
  type ReportItem,
  type RunSource,
  type Subject,
  type SubjectReview,
  type Summary,
} from "../../../domains/report/rules";
import { RunHeading } from "../../widgets/runSource";
import { SubjectName } from "../../widgets/subjectName";
import { ReviewBadge } from "../../widgets/review";
import { ImageCard } from "./imageCard";
import { ReviewBar } from "./reviewBar";
import { ReviewResult } from "./reviewResult";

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
  /** 承認の状態。npx shot-viewer では undefined */
  review?: ReviewController;
  /** 未確認のコンポーネントをすべて承認する */
  onApproveAll: (subjects: Subject[]) => void;
};

/** 差分のあるコンポーネントの一覧 */
export function ImagesScreen({
  summary,
  run,
  isVisible,
  itemOf,
  onSelect,
  onOpen,
  review,
  onApproveAll,
}: ImagesScreenProps) {
  const { subjects, subjectCount, itemCount, imageCount } = summary;
  const [isFiltered, setIsFiltered] = useState(false);
  const rows = subjects.map((subject) => ({
    subject,
    review: review && reviewSubject(subject, review.decisions),
  }));
  const unreviewed = rows.filter((row) => row.review?.state === "unreviewed");
  // すべて確認したら結果を表示し、画像は「画像を表示」を押すまで表示しない
  const isComplete = !!review && rows.length > 0 && !unreviewed.length;
  const [isExpanded, setIsExpanded] = useState(false);
  if (isExpanded && !isComplete) setIsExpanded(false);
  const hasCards = !isComplete || isExpanded;
  // 却下したコンポーネントを先に並べる
  const isRejected = (row: (typeof rows)[number]) => row.review?.state === "rejected";
  const completed = [...rows.filter(isRejected), ...rows.filter((row) => !isRejected(row))];
  const shown = isComplete ? completed : isFiltered ? unreviewed : rows;
  return (
    <main className="mx-auto max-w-350 px-8 pt-10 pb-20">
      {run && (
        <nav className="mb-4">
          <Link href="/" className="text-accent-fg">実行の一覧へ戻る</Link>
        </nav>
      )}
      <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b border-border pb-6">
        {run ? (
          <RunHeading run={run} />
        ) : (
          <div>
            <h1 className="text-2xl font-semibold">画像の比較</h1>
            <p className="text-fg-muted">
              画像 {imageCount} 枚のうち {itemCount} 枚に差分
            </p>
          </div>
        )}
        <dl className="flex gap-8">
          {kinds.map((kind) => (
            <Count
              key={kind}
              label={kindLabels[kind]}
              value={subjects.filter((subject) => subject.kind === kind).length}
              color={kindColors[kind]}
            />
          ))}
          {subjectCount !== undefined && (
            <div className="border-l border-border pl-6">
              <Count label="コンポーネント" value={subjectCount} />
            </div>
          )}
        </dl>
      </header>
      {review?.newerRunId && (
        <Alert tone="info" className="mt-6">
          新しい実行があります。
          <Link href={`/runs/${review.newerRunId}`} className="text-accent-fg">新しい実行を表示</Link>
        </Alert>
      )}
      {review?.isGithubOutdated && <GithubAlert onResend={review.resend} />}
      {isComplete && <ReviewResult counts={countReviews(rows.flatMap((row) => row.review ?? []))} run={run} />}
      {review && unreviewed.length > 0 && (
        <ReviewBar
          unreviewedCount={unreviewed.length}
          imageCount={unreviewed.reduce((sum, row) => sum + (row.review?.unreviewed.length ?? 0), 0)}
          total={subjects.length}
          canApprove={review.canApprove}
          isFiltered={isFiltered}
          onFilter={setIsFiltered}
          onStart={() => unreviewed[0] && onOpen(itemOf(unreviewed[0].subject))}
          onApproveAll={() => onApproveAll(unreviewed.map(({ subject }) => subject))}
        />
      )}
      {shown.length ? (
        // 移動先のカードを、ブラウザがリンク先に移動する前に表示する
        <Overview rows={shown} onSelect={() => flushSync(() => setIsExpanded(isComplete))} />
      ) : (
        <p className="py-7 text-center text-fg-muted">差分はありません。</p>
      )}
      {isComplete && (
        <Button
          size="sm"
          emphasis="outline"
          className="mb-6"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? "画像を非表示" : "画像を表示"}
        </Button>
      )}
      <div className="space-y-6">
        {hasCards && shown.map(({ subject, review: subjectReview }) => (
          <ImageCard
            key={subject.id}
            subject={subject}
            item={itemOf(subject)}
            isVisible={isVisible}
            onSelect={(item) => onSelect(subject, item)}
            onOpen={onOpen}
            review={subjectReview}
          />
        ))}
      </div>
    </main>
  );
}

/** 承認の状態と、GitHub のコミットの状態が違うときに表示する */
function GithubAlert({ onResend }: { onResend: () => Promise<void> }) {
  const [isSending, setIsSending] = useState(false);
  const resend = async () => {
    setIsSending(true);
    await onResend();
    setIsSending(false);
  };
  return (
    <Alert
      tone="danger"
      className="mt-6"
      title="GitHub に反映できませんでした"
      actions={
        <Button size="sm" emphasis="outline" loading={isSending} onClick={resend}>
          再送信
        </Button>
      }
    >
      承認の内容は保存済みです。GitHub のコミットの状態だけが、反映前のままになっています。
    </Alert>
  );
}

const kindColors: Record<Kind, string> = {
  changed: "text-warning-fg",
  added: "text-success-fg",
  deleted: "text-danger-fg",
};

type CountProps = { label: string; value: number; color?: string };

/** 0 件は、差分があるように見えないように色を付けない */
const Count = ({ label, value, color = "text-fg" }: CountProps) => (
  <div className="flex min-w-10 flex-col-reverse text-fg-muted">
    <dt>{label}</dt>
    <dd className={`text-2xl font-semibold ${value ? color : ""}`}>{value}</dd>
  </div>
);

type OverviewProps = { rows: { subject: Subject; review?: SubjectReview }[]; onSelect: () => void };

/** スクロールしなくても、差分のあるコンポーネントがすべてわかるように、名前を並べる */
function Overview({ rows, onSelect }: OverviewProps) {
  return (
    <nav aria-labelledby="overview" className="py-6">
      <h2 id="overview" className="mb-2.5 font-semibold">
        差分のあるコンポーネント
      </h2>
      <ul className="flex flex-wrap gap-2">
        {rows.map(({ subject, review }) => (
          <li key={subject.id}>
            <Button asChild emphasis="outline" size="sm" className="font-normal">
              <a href={`#${encodeURIComponent(subject.id)}`} onClick={onSelect}>
                <span>
                  <SubjectName subject={subject} />
                </span>
                {review && review.state !== "unreviewed" ? (
                  <ReviewBadge state={review.state} />
                ) : (
                  <OverviewCount subject={subject} />
                )}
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
