import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Alert, Badge, Card, Link } from "@design-css/react";
import { kindLabels, type ReportItem } from "../../../domains/report/rules";
import { routeHref } from "../../../lib/useRoute";
import { Comparison, initialMode, scrollToFirstSpot, type DiffMode } from "../../widgets/comparison";
import { useComparison } from "../../widgets/comparison/loadComparison";
import { DiffTools } from "../../widgets/diffTools";
import { ItemName, ItemWidth } from "../../widgets/itemName";

type ImageCardProps = { item: ReportItem; onOpen: (name: string) => void };

export function ImageCard({ item, onOpen }: ImageCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const panes = useRef<HTMLDivElement>(null);
  const loaded = useComparison(item, useIsNearby(card));
  const data = loaded?.data;
  const [changedMode, setMode] = useState<DiffMode>();
  const mode = changedMode ?? (data && initialMode(data));

  useLayoutEffect(() => {
    if (!data || !panes.current) return;
    const { top, bottom } = panes.current.getBoundingClientRect();
    scrollToFirstSpot(panes.current, panes.current, top, bottom);
  }, [data]);

  return (
    <Card.Root ref={card} id={item.name} elevated className="scroll-m-4">
      <Card.Header>
        <Card.Title>
          <Link
            href={routeHref({ image: item.name, view: "2up" })}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onOpen(item.name);
            }}
          >
            <ItemName item={item} />
          </Link>
        </Card.Title>
        <ItemWidth item={item} imageWidth={data?.width} />
        <div className="ml-auto">
          {item.kind !== "changed" ? (
            <Badge size="sm">{kindLabels[item.kind]}</Badge>
          ) : (
            mode && <DiffTools mode={mode} onChange={setMode} />
          )}
        </div>
      </Card.Header>
      <Card.Body className="grid min-h-70">
        {data && mode && (
          <Comparison
            ref={panes}
            data={data}
            mode={mode}
            className="max-h-160 overflow-y-auto"
            paneClassName="place-items-center px-8 py-10"
          />
        )}
        {loaded && !data && (
          <Alert tone="danger" className="m-auto">
            画像を読み込めません
          </Alert>
        )}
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
