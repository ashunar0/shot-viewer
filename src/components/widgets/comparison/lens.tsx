import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { Side } from "./index";
import type { ComparisonData } from "./loadComparison";

const SIZE = 200;
const ZOOM = 3; // 元の画像の 1px を、何 px で表示するか

/** client は画面の中の位置、image は元の画像の中の位置 */
type Position = { clientX: number; clientY: number; imageX: number; imageY: number };

export function useLens(data: ComparisonData, isEnabled: boolean) {
  const [position, setPosition] = useState<Position>();
  const hide = () => setPosition(undefined);
  useEffect(() => {
    // カードの中のスクロールは window まで伝わらないので、capture で受け取る
    addEventListener("scroll", hide, { capture: true });
    return () => removeEventListener("scroll", hide, { capture: true });
  }, []);
  const onPointerMove = ({ clientX, clientY, currentTarget }: PointerEvent) => {
    const { left, top, width } = currentTarget.getBoundingClientRect();
    const scale = width / data.width;
    setPosition({ clientX, clientY, imageX: (clientX - left) / scale, imageY: (clientY - top) / scale });
  };
  return { position: isEnabled ? position : undefined, onPointerMove, hide };
}

type LensProps = { data: ComparisonData; side: Side; position?: Position };

/** マウスの周りを拡大して表示する、丸い拡大鏡 */
export function Lens({ data, side, position }: LensProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext("2d");
    const image = data[side];
    if (!context || !position || !image) return;
    const scale = ZOOM * devicePixelRatio;
    context.reset();
    context.scale(scale, scale);
    context.translate(SIZE / ZOOM / 2 - position.imageX, SIZE / ZOOM / 2 - position.imageY);
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0);
    context.globalAlpha = Number(getComputedStyle(context.canvas).getPropertyValue("--diff-opacity"));
    for (const tile of data.diff?.tiles ?? []) context.drawImage(tile.bitmap, 0, tile.top);
  }, [data, side, position]);
  if (!position) return null;
  return (
    <canvas
      ref={canvas}
      className="lens"
      aria-hidden="true"
      width={SIZE * devicePixelRatio}
      height={SIZE * devicePixelRatio}
      style={{ width: SIZE, height: SIZE, left: position.clientX - SIZE / 2, top: position.clientY - SIZE / 2 }}
    />
  );
}
