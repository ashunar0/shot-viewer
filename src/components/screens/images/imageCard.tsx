import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Alert, Badge, Card, Link } from "@hisui-ui/react";
import { kindLabels, type ReportItem, type Subject, type SubjectReview } from "../../../domains/report/rules";
import { routeHref } from "../../../lib/useRoute";
import { Comparison, initialMode, scrollToFirstSpot, type DiffMode } from "../../widgets/comparison";
import { ComparisonLabels } from "../../widgets/comparison/labels";
import { useComparison, type ComparisonData } from "../../widgets/comparison/loadComparison";
import { ConditionSelect } from "../../widgets/conditionSelect";
import { DiffTools } from "../../widgets/diffTools";
import { SubjectReviewBadge } from "../../widgets/review";
import { SubjectChanges, SubjectName } from "../../widgets/subjectName";

type ImageCardProps = {
  subject: Subject;
  /** 選択中の条件の画像 */
  item: ReportItem;
  isVisible: boolean;
  onSelect: (item: ReportItem) => void;
  onOpen: (item: ReportItem) => void;
  /** npx shot-viewer では undefined */
  review?: SubjectReview;
};

export function ImageCard({ subject, item, isVisible, onSelect, onOpen, review }: ImageCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const loaded = useComparison(item, useIsNearby(card));
  const data = loaded?.data;
  // 条件を切り替えると、フォーカスと点滅は元に戻し、Diff のオンとオフは引き継ぐ
  const [changed, setChanged] = useState<{ data: ComparisonData; mode: DiffMode }>();
  const mode = data && (changed?.data === data ? changed.mode : initialMode(data, changed?.mode.diff));

  useLayoutEffect(() => {
    // 表示していない間は位置を測れないので、表示したときにスクロールする
    if (!data || !scroller.current || !labels.current || !isVisible) return;
    const { bottom: top } = labels.current.getBoundingClientRect();
    const { bottom } = scroller.current.getBoundingClientRect();
    scrollToFirstSpot(scroller.current, scroller.current, top, bottom);
  }, [data, isVisible]);

  return (
    <Card.Root ref={card} id={subject.id} elevated className="scroll-m-4 target:animate-arrive">
      <Card.Header className="max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-2 max-sm:px-3 max-sm:py-2">
        <div className="flex items-center gap-3 max-sm:w-full">
          <Card.Title asChild>
            <h2>
              <Link
                href={routeHref({ image: item.name, view: "2up" })}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  onOpen(item);
                }}
              >
                <SubjectName subject={subject} />
              </Link>
            </h2>
          </Card.Title>
          {review && <SubjectReviewBadge subject={subject} review={review} />}
        </div>
        <ConditionSelect subject={subject} item={item} onChange={onSelect} />
        <SubjectChanges subject={subject} />
        <div className="ml-auto">
          {item.kind !== "changed" ? (
            <Badge size="sm">{kindLabels[item.kind]}</Badge>
          ) : (
            mode && <DiffTools mode={mode} onChange={(next) => setChanged({ data, mode: next })} />
          )}
        </div>
      </Card.Header>
      <Card.Body>
        {/* 見出しと画像を同じ枠に入れ、スクロールバーが幅を取っても中央の線をそろえる。
            拡大鏡は position: fixed なので、overflow ではなく clip-path で枠の中に収める */}
        <div ref={scroller} className="max-h-168 overflow-y-auto [clip-path:inset(0)]">
          <div ref={labels} className="sticky top-0 z-2">
            <ComparisonLabels data={data} />
          </div>
          <div className="grid min-h-70">
            {data && mode && (
              <Comparison data={data} mode={mode} paneClassName="place-items-center px-8 py-10" />
            )}
            {loaded && !data && (
              <Alert tone="danger" className="m-auto">
                画像を読み込めません
              </Alert>
            )}
          </div>
        </div>
      </Card.Body>
      {data?.note && <Card.Footer>{data.note}</Card.Footer>}
    </Card.Root>
  );
}

/** 画面の近くまでスクロールしたら true になり、そのまま変わらない */
function useIsNearby(ref: RefObject<Element | null>) {
  const [isNearby, setIsNearby] = useState(false);
  useEffect(() => {
    if (isNearby || !ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && setIsNearby(true),
      { rootMargin: "800px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, isNearby]);
  return isNearby;
}
