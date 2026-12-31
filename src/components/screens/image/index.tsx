import { useState } from "react";
import { Alert, IconButton, Progress, Tabs } from "@design-css/react";
import type { ReportItem } from "../../../domains/report/rules";
import { useKeys } from "../../../lib/useKeys";
import { routeHref, type View } from "../../../lib/useRoute";
import { Hint } from "../../shared/hint";
import { BackToListIcon, NextIcon, PreviousIcon } from "../../shared/icons";
import { useComparison } from "../../widgets/comparison/loadComparison";
import { ItemName, ItemWidth } from "../../widgets/itemName";
import { Stage } from "./stage";

type ImageScreenProps = {
  item: ReportItem;
  /** 何件目か。1 から数える */
  position: number;
  total: number;
  view: View;
  onViewChange: (view: View) => void;
  onMove: (step: number) => void;
  onBack: () => void;
};

/** 1 件の画像の、変更前と変更後の比較 */
export function ImageScreen({ item, position, total, view, onViewChange, onMove, onBack }: ImageScreenProps) {
  const loaded = useComparison(item);
  const [isDiffOn, setIsDiffOn] = useState(true); // 次の画像にも引き継ぐ
  const shownView = item.kind === "changed" ? view : "2up";
  useKeys({ ArrowLeft: () => onMove(-1), ArrowRight: () => onMove(1), Escape: onBack });

  return (
    <Tabs.Root
      value={shownView}
      onValueChange={({ value }) => onViewChange(value as View)}
      // マウスで切り替えたあとも、矢印キーで前後の画像に移動できるように、タブからフォーカスを外す
      onClick={(event) => event.detail > 0 && (document.activeElement as HTMLElement).blur()}
      className="min-h-dvh bg-surface-muted"
    >
      <header className="sticky top-0 z-3 bg-surface">
        <Progress aria-label="表示中の画像の位置" value={position} max={total} />
        <div className="grid min-h-20 grid-cols-[1fr_auto_1fr] items-center gap-6 py-3 pr-5 pl-2">
          <div className="flex items-center gap-3">
            <Hint text="一覧へ戻る" keyName="Esc">
              <IconButton label="一覧へ戻る" size="sm" asChild>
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
            <div>
              <h1 className="text-base">
                <ItemName item={item} />
              </h1>
              <ItemWidth item={item} imageWidth={loaded?.data?.width} />
            </div>
          </div>
          <Tabs.List aria-label="並べ方" className={item.kind === "changed" ? "" : "invisible"}>
            <Tabs.Indicator />
            <Tabs.Trigger value="1up">1 up</Tabs.Trigger>
            <Tabs.Trigger value="2up">2 up</Tabs.Trigger>
          </Tabs.List>
          <nav className="flex justify-end gap-1.5">
            <Hint text="前の画像" keyName="←">
              <IconButton label="前の画像" size="sm" emphasis="outline" round disabled={position === 1} onClick={() => onMove(-1)}>
                <PreviousIcon />
              </IconButton>
            </Hint>
            <Hint text="次の画像" keyName="→">
              <IconButton label="次の画像" size="sm" emphasis="outline" round disabled={position === total} onClick={() => onMove(1)}>
                <NextIcon />
              </IconButton>
            </Hint>
          </nav>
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
