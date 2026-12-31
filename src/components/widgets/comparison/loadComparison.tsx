import { useEffect, useState } from "react";
import type { ReportItem } from "../../../domains/report/rules";
import { compareImages, type Diff } from "../../../lib/compareImages";
import { dataUrl } from "../../../lib/useRoute";

// 違う画素の割合がこの値以下なら、開いたときに自動でフォーカスする
const FEW_PIXELS = 0.002;

export type ComparisonData = {
  before?: HTMLImageElement;
  after?: HTMLImageElement;
  diff?: Diff;
  /** 変更前と変更後の、大きいほうの幅と高さ */
  width: number;
  height: number;
  hasFewPixels: boolean;
  note?: string;
};

/** 読み込んだ画像。data がなければ、読み込みに失敗している */
export type Loaded = { item: ReportItem; data?: ComparisonData };

/** 先に読み込んだ、次に表示する画像 */
let preloaded: { item: ReportItem; data: Promise<ComparisonData> } | undefined;

export function preloadComparison(item: ReportItem) {
  if (preloaded?.item === item) return;
  const next = { item, data: loadComparison(item) };
  preloaded = next;
  // 失敗したら、表示するときに読み込み直す
  next.data.catch(() => {
    if (preloaded === next) preloaded = undefined;
  });
}

/** 次の画像を読み込んでいる間は、前の画像を返す */
export function useComparison(item: ReportItem, isEnabled = true) {
  const [loaded, setLoaded] = useState<Loaded>();
  useEffect(() => {
    if (!isEnabled) return;
    let isCurrent = true;
    const data = preloaded?.item === item ? preloaded.data : loadComparison(item);
    data.then(
      (data) => isCurrent && setLoaded({ item, data }),
      (error) => {
        console.error(error);
        if (isCurrent) setLoaded({ item });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [item, isEnabled]);
  return loaded;
}

async function loadComparison({ name, kind }: ReportItem): Promise<ComparisonData> {
  const url = (side: "before" | "after") => dataUrl(`image/${side}/${encodeURIComponent(name)}`);
  const [before, after, diff] = await Promise.all([
    kind === "added" ? undefined : loadImage(url("before")),
    kind === "deleted" ? undefined : loadImage(url("after")),
    kind === "changed" ? compareImages(url("before"), url("after")) : undefined,
  ]);
  const width = Math.max(before?.naturalWidth ?? 0, after?.naturalWidth ?? 0);
  const height = Math.max(before?.naturalHeight ?? 0, after?.naturalHeight ?? 0);
  const pixels = diff?.pixels ?? 0;
  return {
    before,
    after,
    diff,
    width,
    height,
    hasFewPixels: pixels > 0 && pixels <= width * height * FEW_PIXELS,
    note: diff && noteOf(sizeOf(before), sizeOf(after), pixels),
  };
}

async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export const sizeOf = (image?: HTMLImageElement) =>
  image ? `${image.naturalWidth} × ${image.naturalHeight}` : "";

function noteOf(before: string, after: string, pixels: number) {
  if (before !== after) return `画像のサイズが変わりました（${before} → ${after}）`;
  if (!pixels) return "色の差がごく小さいため、差分は表示されません";
}
