import { useState } from "react";
import { Alert, Badge, Button, Link } from "@design-css/react";
import type { ReviewController } from "../../../domains/report/client/useReview";
import {
  isPartial,
  kindLabels,
  kinds,
  reviewSubject,
  type Decision,
  type ReportItem,
  type RunSource,
  type Subject,
  type SubjectReview,
  type Summary,
} from "../../../domains/report/rules";
import { RunSourceText } from "../../widgets/runSource";
import { SubjectName } from "../../widgets/subjectName";
import { ReviewBadge } from "../../widgets/review";
import { ImageCard } from "./imageCard";
import { ReviewBar } from "./reviewBar";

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
  onDecide: (subject: Subject, decision: Decision | "none") => void;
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
  onDecide,
  onApproveAll,
}: ImagesScreenProps) {
  const { subjects, subjectCount, itemCount, imageCount } = summary;
  const [isFiltered, setIsFiltered] = useState(false);
  const rows = subjects.map((subject) => ({
    subject,
    review: review && reviewSubject(subject, review.decisions),
  }));
  const unreviewed = rows.filter((row) => row.review?.state === "unreviewed");
  const shown = isFiltered ? unreviewed : rows;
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
      {review?.newerRunId && (
        <Alert tone="info" className="mt-6">
          新しい実行があります。
          <Link href={`/runs/${review.newerRunId}`} className="text-accent-fg">新しい実行を表示</Link>
        </Alert>
      )}
      {review?.isGithubOutdated && <GithubAlert onResend={review.resend} />}
      {review && subjects.length > 0 && (
        <ReviewBar
          unreviewedCount={unreviewed.length}
          imageCount={unreviewed.reduce((sum, row) => sum + (row.review?.unreviewed.length ?? 0), 0)}
          total={subjects.length}
          canApprove={review.canApprove}
          isFiltered={isFiltered}
          onFilter={setIsFiltered}
          onApproveAll={() => onApproveAll(unreviewed.map(({ subject }) => subject))}
        />
      )}
      {shown.length ? (
        <Overview rows={shown} />
      ) : (
        <p className="py-7 text-center text-fg-muted">
          {subjects.length ? "未確認の差分はありません。" : "差分はありません。"}
        </p>
      )}
      <div className="space-y-6">
        {shown.map(({ subject, review: subjectReview }) => (
          <ImageCard
            key={subject.id}
            subject={subject}
            item={itemOf(subject)}
            isVisible={isVisible}
            onSelect={(item) => onSelect(subject, item)}
            onOpen={onOpen}
            review={subjectReview}
            canApprove={!!review?.canApprove}
            onDecide={(decision) => onDecide(subject, decision)}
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

const Count = ({ label, value }: { label: string; value: number }) => (
  <div className="flex min-w-10 flex-col-reverse text-fg-muted">
    <dt>{label}</dt>
    <dd className="text-2xl">{value}</dd>
  </div>
);

/** スクロールしなくても、差分のあるコンポーネントがすべてわかるように、名前を並べる */
function Overview({ rows }: { rows: { subject: Subject; review?: SubjectReview }[] }) {
  return (
    <nav aria-labelledby="overview" className="py-6">
      <h2 id="overview" className="mb-2.5 font-semibold">
        差分のあるコンポーネント
      </h2>
      <ul className="flex flex-wrap gap-2">
        {rows.map(({ subject, review }) => (
          <li key={subject.id}>
            <Button asChild emphasis="outline" size="sm" className="font-normal">
              <a href={`#${encodeURIComponent(subject.id)}`}>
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
