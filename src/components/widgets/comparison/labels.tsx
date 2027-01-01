import type { ReactNode } from "react";
import type { View } from "../../../lib/useRoute";
import type { Side } from ".";
import { sizeOf, type ComparisonData } from "./loadComparison";

type ComparisonLabelsProps = {
  /** 読み込むまでは undefined */
  data?: ComparisonData;
  view?: View;
  /** 1 up のときに表示している画像 */
  side?: Side;
  /** 右端に置く操作 */
  children?: ReactNode;
};

/** Comparison の上に置く見出し。中央の線が画像の列の境界とそろうように、同じ幅の列に分ける */
export function ComparisonLabels({ data, view = "2up", side = "after", children }: ComparisonLabelsProps) {
  const sides: Side[] = view === "2up" ? ["before", "after"] : [side];
  return (
    <div className={`grid h-12 border-b border-border bg-surface ${view === "2up" ? "grid-cols-2" : ""}`}>
      {sides.map((each) => (
        <div
          key={each}
          className="flex min-w-0 items-center gap-2 border-border px-6 whitespace-nowrap not-first:border-l max-sm:px-3"
        >
          <b>{each === "before" ? "Before" : "After"}</b>
          {data && <span className="text-fg-muted max-sm:hidden">{sizeOf(data[each])}</span>}
          {each === sides.at(-1) && children && (
            <div className="-mr-3 ml-auto flex items-center gap-2">{children}</div>
          )}
        </div>
      ))}
    </div>
  );
}
