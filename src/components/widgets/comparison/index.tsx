import { useId, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import type { Spot, Tile } from "../../../lib/compareImages";
import type { View } from "../../../lib/useRoute";
import "./comparison.css";
import { Lens, useLens } from "./lens";
import type { ComparisonData } from "./loadComparison";

export type DiffMode = { diff: boolean; focus: boolean; strobe: boolean };
export type Side = "before" | "after";

export const initialMode = (data: ComparisonData, diff = true): DiffMode => ({
  diff: diff && !!data.diff,
  focus: diff && data.hasFewPixels,
  strobe: false,
});

type ComparisonProps = {
  data: ComparisonData;
  mode: DiffMode;
  view?: View;
  /** 1 up のときに表示する画像 */
  side?: Side;
  className?: string;
  paneClassName?: string;
  ref?: RefObject<HTMLDivElement | null>;
};

/** 変更前の列と変更後の列。変更後の列には、切り替えと点滅のために変更前の画像も重ねる */
export function Comparison({
  data,
  mode,
  view = "2up",
  side = "after",
  className = "",
  paneClassName = "",
  ref,
}: ComparisonProps) {
  const { before, after, diff, width, height } = data;
  const { position, onPointerMove, hide } = useLens(data, mode.focus);
  const pane = `pane ${paneClassName}`;
  return (
    <div
      ref={ref}
      className={`comparison ${className}`}
      data-view={view}
      data-strobe={mode.strobe || undefined}
      style={{ "--w": width, "--h": height } as CSSProperties}
      onScroll={hide}
    >
      {view === "2up" && (
        <div className={pane}>
          {before ? (
            <div className="shot">
              <Shot image={before} data={data} alt="変更前" />
            </div>
          ) : (
            <Missing>変更前の画像はありません</Missing>
          )}
        </div>
      )}
      <div className={pane}>
        {after ? (
          <div
            className="shot"
            data-magnify={mode.focus || undefined}
            onPointerMove={onPointerMove}
            onPointerLeave={hide}
          >
            {diff && before && (
              <Shot image={before} data={data} alt="変更前" layer="old" isHidden={side === "after"} />
            )}
            <Shot image={after} data={data} alt="変更後" layer="new" isHidden={side === "before"} />
            {diff && mode.diff && (
              <div className="diff">
                {diff.tiles.map((tile) => (
                  <DiffTile key={tile.top} tile={tile} data={data} />
                ))}
              </div>
            )}
            {diff && mode.focus && <Spotlight spots={diff.spots} data={data} />}
            {diff?.spots[0] && <FirstSpot spot={diff.spots[0]} height={height} />}
          </div>
        ) : (
          <Missing>変更後の画像はありません</Missing>
        )}
      </div>
      <Lens data={data} side={side} position={position} />
    </div>
  );
}

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

type ShotProps = {
  image: HTMLImageElement;
  data: ComparisonData;
  alt: string;
  layer?: "old" | "new";
  isHidden?: boolean;
};

function Shot({ image, data, alt, layer, isHidden }: ShotProps) {
  return (
    <img
      src={image.src}
      alt={alt}
      draggable={false}
      data-layer={layer}
      data-hidden={isHidden || undefined}
      style={{ width: percent(image.naturalWidth, data.width), height: percent(image.naturalHeight, data.height) }}
    />
  );
}

const Missing = ({ children }: { children: string }) => (
  <p className="m-auto p-10 text-fg-muted">{children}</p>
);

function DiffTile({ tile, data }: { tile: Tile; data: ComparisonData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    canvas.current?.getContext("2d")?.drawImage(tile.bitmap, 0, 0);
  }, [tile]);
  return (
    <canvas
      ref={canvas}
      width={data.width}
      height={tile.height}
      style={{ top: percent(tile.top, data.height), height: percent(tile.height, data.height) }}
    />
  );
}

/** 列の全体を暗くして、違いのある場所だけを、少し広げた角丸の形に抜く */
function Spotlight({ spots, data: { width, height } }: { spots: Spot[]; data: ComparisonData }) {
  const id = useId();
  return (
    <svg className="spotlight" aria-hidden="true">
      <mask id={`${id}-mask`}>
        <rect className="shade" fill="#fff" />
        {/* svg で囲み、光を画像の範囲に収める */}
        <svg>
          {spots.map((spot) => (
            <rect
              key={`${spot.x},${spot.y}`}
              className="light"
              style={
                {
                  "--x": percent(spot.x + spot.width / 2, width),
                  "--y": percent(spot.y + spot.height / 2, height),
                  "--width": percent(spot.width, width),
                  "--height": percent(spot.height, height),
                } as CSSProperties
              }
            />
          ))}
        </svg>
      </mask>
      <rect className="shade" mask={`url(#${id}-mask)`} />
    </svg>
  );
}

const FirstSpot = ({ spot, height }: { spot: Spot; height: number }) => (
  <div data-first-spot style={{ top: percent(spot.y, height), height: percent(spot.height, height) }} />
);

/** 縦に長い画像では、最初の違いが見える位置までスクロールする。top と bottom は、画像が見える範囲 */
export function scrollToFirstSpot(root: Element, scroller: Element, top: number, bottom: number) {
  scroller.scrollTop = 0;
  const spot = root.querySelector("[data-first-spot]")?.getBoundingClientRect();
  if (!spot || spot.bottom <= bottom) return;
  const margin = 40;
  scroller.scrollTop = Math.min(spot.top - top - margin, (spot.top + spot.bottom - top - bottom) / 2);
}
