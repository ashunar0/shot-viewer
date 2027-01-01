import { useEffect, useRef, useState } from "react";
import { Alert, IconButton, Progress, Tabs } from "@hisui-ui/react";
import type { ReviewController } from "../../../domains/report/client/useReview";
import { reviewSubject, type Decision, type ReportItem, type Subject } from "../../../domains/report/rules";
import { useKeys } from "../../../lib/useKeys";
import { routeHref, type View } from "../../../lib/useRoute";
import { Hint } from "../../shared/hint";
import { BackToListIcon, NextIcon, PreviousIcon } from "../../shared/icons";
import { preloadComparison, useComparison } from "../../widgets/comparison/loadComparison";
import { ConditionSelect } from "../../widgets/conditionSelect";
import { SubjectReviewBadge } from "../../widgets/review";
import { SubjectBadge, SubjectName } from "../../widgets/subjectName";
import { ReviewActions } from "./reviewActions";
import { Stage } from "./stage";

/** 画像を表示してから、承認と却下を受け付けるまでの時間（ミリ秒）。ダブルクリックで、次の画像まで承認するのを防ぐ */
const GUARD_MS = 300;

type ImageScreenProps = {
  subject: Subject;
  item: ReportItem;
  /** 何番目のコンポーネントか。1 から数える */
  position: number;
  total: number;
  view: View;
  onViewChange: (view: View) => void;
  /** 同じコンポーネントの、別の条件の画像を表示する */
  onSelect: (item: ReportItem) => void;
  /** 前後のコンポーネントに移動する */
  onMove: (step: number) => void;
  onBack: () => void;
  /** 承認の状態。npx shot-viewer では undefined */
  review?: ReviewController;
  /** 未確認のコンポーネントの数 */
  unreviewedCount?: number;
  /** 承認または却下したあとに表示する画像。先に読み込んでおく */
  nextItem?: ReportItem;
  onDecide: (decision: Decision | "none") => void;
};

/** 1 つのコンポーネントの、変更前と変更後の比較 */
export function ImageScreen({
  subject,
  item,
  position,
  total,
  view,
  onViewChange,
  onSelect,
  onMove,
  onBack,
  review,
  unreviewedCount,
  nextItem,
  onDecide,
}: ImageScreenProps) {
  const loaded = useComparison(item);
  const [isDiffOn, setIsDiffOn] = useState(true); // 次の画像にも引き継ぐ
  const shownView = item.kind === "changed" ? view : "2up";
  const moveCondition = (step: number) => {
    const next = subject.items[subject.items.indexOf(item) + step];
    if (next) onSelect(next);
  };
  const subjectReview = review && reviewSubject(subject, review.decisions);
  const isReady = loaded?.item === item && !!loaded.data;
  const shownAt = useRef(0);
  useEffect(() => {
    if (!isReady) return;
    shownAt.current = performance.now();
    if (nextItem) preloadComparison(nextItem);
  }, [isReady, item, nextItem]);
  const decide = (decision: Decision | "none") => {
    if (performance.now() - shownAt.current >= GUARD_MS) onDecide(decision);
  };
  // 押し続けたときに、見ていない画像まで承認しないようにする
  const decideByKey = (decision: Decision) => (isRepeat: boolean) => {
    if (!isRepeat && isReady && review?.canApprove && subjectReview?.state === "unreviewed") decide(decision);
  };
  useKeys({
    ...(review && { a: decideByKey("approved"), d: decideByKey("rejected") }),
    ArrowLeft: () => onMove(-1),
    ArrowRight: () => onMove(1),
    // ↑ ↓ だけでは、縦に長い画像のスクロールと重なる
    "Shift+ArrowUp": () => moveCondition(-1),
    "Shift+ArrowDown": () => moveCondition(1),
    Escape: onBack,
  });

  return (
    <Tabs.Root
      value={shownView}
      onValueChange={({ value }) => onViewChange(value as View)}
      // マウスで切り替えたあとも、矢印キーで前後のコンポーネントに移動できるように、タブからフォーカスを外す
      onClick={(event) => event.detail > 0 && (document.activeElement as HTMLElement).blur()}
      className="min-h-dvh"
      data-keep-gutter={!!review || undefined}
    >
      <header className="sticky top-0 z-3 bg-surface">
        <Progress aria-label="表示中のコンポーネントの位置" value={position} max={total} />
        {/* 1 行に収まらない幅では折り返す。1 行のときの高さは、stage.tsx の固定する位置に使う */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-3 xl:grid xl:min-h-20 xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] xl:py-0">
          <div className="-ml-2 flex w-full min-w-0 flex-wrap items-center gap-x-4 gap-y-2 xl:w-auto xl:flex-nowrap">
            <Hint text="一覧へ戻る" keyName="Esc">
              <IconButton label="一覧へ戻る" size="lg" asChild>
                <a
                  href={routeHref({ view: "2up" })}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    onBack();
                  }}
                >
                  <BackToListIcon />
                </a>
              </IconButton>
            </Hint>
            <h1 className="truncate text-base" title={subject.id}>
              <SubjectName subject={subject} />
            </h1>
            {subjectReview && (
              <div className="-ml-1 shrink-0">
                <SubjectReviewBadge subject={subject} review={subjectReview} />
              </div>
            )}
            <Hint text="条件を切り替え" keyName="Shift + ↑ ↓">
              <div className="shrink-0">
                <ConditionSelect size="md" subject={subject} item={item} onChange={onSelect} />
              </div>
            </Hint>
            <div className="shrink-0">
              <SubjectBadge subject={subject} />
            </div>
          </div>
          <Tabs.List aria-label="並べ方" className={item.kind === "changed" ? "" : "invisible"}>
            <Tabs.Indicator />
            <Tabs.Trigger value="1up">1 up</Tabs.Trigger>
            <Tabs.Trigger value="2up">2 up</Tabs.Trigger>
          </Tabs.List>
          <div className="ml-auto flex items-center justify-end gap-4 xl:gap-6">
            {review && subjectReview && (
              <>
                <p className="shrink-0">
                  未確認 <b>{unreviewedCount}</b> 件
                </p>
                <ReviewActions
                  review={subjectReview}
                  canApprove={review.canApprove}
                  isReady={isReady}
                  onDecide={decide}
                />
              </>
            )}
            <nav className="flex gap-2">
              <Hint text="前のコンポーネント" keyName="←">
                <IconButton label="前のコンポーネント" size="lg" emphasis="outline" round disabled={position === 1} onClick={() => onMove(-1)}>
                  <PreviousIcon />
                </IconButton>
              </Hint>
              <Hint text="次のコンポーネント" keyName="→">
                <IconButton label="次のコンポーネント" size="lg" emphasis="outline" round disabled={position === total} onClick={() => onMove(1)}>
                  <NextIcon />
                </IconButton>
              </Hint>
            </nav>
          </div>
        </div>
      </header>
      <Tabs.Content value={shownView} aria-busy={loaded?.item !== item}>
        {loaded?.data && (
          <Stage
            key={loaded.item.name}
            data={loaded.data}
            view={loaded.item.kind === "changed" ? view : "2up"}
            isStale={loaded.item !== item}
            isDiffOn={isDiffOn}
            onDiffChange={setIsDiffOn}
          />
        )}
        {loaded && !loaded.data && (
          <Alert tone="danger" className="mx-auto mt-20 w-fit">
            画像を読み込めません
          </Alert>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}
