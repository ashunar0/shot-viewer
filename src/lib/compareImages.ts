export type Spot = { x: number; y: number; width: number; height: number };
export type Tile = { top: number; height: number; bitmap: ImageBitmap };
export type Diff = {
  /** 違う画素を塗った画像。縦に長い画像は、いくつかに分かれる */
  tiles: Tile[];
  /** 違う画素の数 */
  pixels: number;
  /** 違いのある場所。上から順に並ぶ */
  spots: Spot[];
};

type Reply = { id: string; result?: Diff; error?: string };

const worker = new Worker(new URL("./diffWorker.js", import.meta.url), { type: "module" });
const waiting = new Map<string, PromiseWithResolvers<Diff>>();

worker.onmessage = ({ data }: MessageEvent<Reply>) => {
  const reply = waiting.get(data.id);
  waiting.delete(data.id);
  if (data.result) reply?.resolve(data.result);
  else reply?.reject(new Error(data.error));
};

export function compareImages(beforeUrl: string, afterUrl: string) {
  const id = crypto.randomUUID();
  const reply = Promise.withResolvers<Diff>();
  waiting.set(id, reply);
  worker.postMessage({ id, urls: [beforeUrl, afterUrl] });
  return reply.promise;
}
