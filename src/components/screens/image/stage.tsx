import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@hisui-ui/react";
import { useKeys } from "../../../lib/useKeys";
import type { View } from "../../../lib/useRoute";
import { Hint } from "../../shared/hint";
import { SwitchIcon } from "../../shared/icons";
import { Comparison, initialMode, scrollToFirstSpot, type DiffMode, type Side } from "../../widgets/comparison";
import { sizeOf, type ComparisonData } from "../../widgets/comparison/loadComparison";
import { DiffTools, toggleDiff } from "../../widgets/diffTools";

type StageProps = {
  data: ComparisonData;
  view: View;
  /** 次の画像を読み込んでいる */
  isStale: boolean;
  isDiffOn: boolean;
  onDiffChange: (isDiffOn: boolean) => void;
};

export function Stage({ data, view, isStale, isDiffOn, onDiffChange }: StageProps) {
  const [mode, setMode] = useState(() => initialMode(data, isDiffOn));
  const [side, setSide] = useState<Side>("after");
  const shownSide = view === "1up" ? side : "after";
  const labels = useRef<HTMLDivElement>(null);
  const comparison = useRef<HTMLDivElement>(null);

  const changeMode = (next: DiffMode) => {
    setMode(next);
    onDiffChange(next.diff);
  };
  const switchSide = () => setSide(side === "after" ? "before" : "after");
  useKeys({
    ...(view === "1up" && { 1: switchSide }),
    ...(data.diff && { 3: () => changeMode(toggleDiff(mode)) }),
  });

  useLayoutEffect(() => {
    if (!comparison.current || !labels.current) return;
    document.documentElement.scrollTop = 0;
    const { bottom } = labels.current.getBoundingClientRect();
    scrollToFirstSpot(comparison.current, document.documentElement, bottom, innerHeight);
  }, [data]);

  return (
    // すぐに読み込めたときは、薄くしない
    <div className={isStale ? "opacity-40 transition-opacity delay-150" : ""}>
      <div ref={labels} className="z-2 bg-surface xl:sticky xl:top-21.25">
        <div className="relative flex h-12 items-center border-b border-border">
          {view === "2up" ? (
            <>
              <Label side="before" data={data} className="w-1/2" />
              <Label side="after" data={data} />
            </>
          ) : (
            <Label side={shownSide} data={data} />
          )}
          {data.diff && (
            <div className="mr-6 ml-auto max-sm:mr-2 flex items-center gap-2">
              {view === "1up" && (
                <>
                  <Hint text="Before と After を切り替え" keyName="1">
                    <Button size="sm" emphasis="ghost" tone="accent" onClick={switchSide}>
                      <SwitchIcon />
                      Switch
                    </Button>
                  </Hint>
                  <div className="h-5 border-l border-border" />
                </>
              )}
              <DiffTools mode={mode} onChange={changeMode} diffKey="3" />
            </div>
          )}
        </div>
        {data.note && <p className="border-b border-border p-2.5 text-center text-fg-muted">{data.note}</p>}
      </div>
      <Comparison
        ref={comparison}
        data={data}
        mode={mode}
        view={view}
        side={shownSide}
        className="min-h-[calc(100dvh-(--spacing(33.25)))]"
        paneClassName="content-start p-6 max-sm:p-4"
      />
    </div>
  );
}

function Label({ side, data, className = "" }: { side: Side; data: ComparisonData; className?: string }) {
  return (
    <p className={`pl-6 whitespace-nowrap text-fg-muted max-sm:pl-4 ${className}`}>
      <b className="mr-1 text-fg">{side === "before" ? "Before" : "After"}</b> <span className="max-sm:hidden">{sizeOf(data[side])}</span>
    </p>
  );
}
