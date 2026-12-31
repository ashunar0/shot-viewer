// 変更前と変更後の画像を比べて、違う画素を塗った画像と、違いのある場所の一覧を返す

const TOLERANCE = 8; // 色の差（0〜255）がこの値以下の画素は、違いとして扱わない
const STRIP = 4096; // 縦に長い画像でもメモリを使いすぎないように、この高さずつ比べる
const CELL = 8; // 場所をまとめるときの、マス目の大きさ（px）。隣り合うマスの違いは、同じ場所として数える
const GREEN = 0xff33ff4f; // #4fff33（ABGR の順）。透け具合は design.css の --diff-opacity で決める

onmessage = async ({ data: { id, urls } }) => {
  try {
    const [before, after] = await Promise.all(urls.map(loadBitmap));
    const result = compare(before, after);
    postMessage({ id, result }, result.tiles.map((tile) => tile.bitmap));
  } catch (error) {
    postMessage({ id, error: error.message });
  }
};

async function loadBitmap(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return createImageBitmap(await response.blob());
}

function compare(before, after) {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const grid = cellGrid(width, height);
  const readBefore = stripReader(before, width, height);
  const readAfter = stripReader(after, width, height);
  const tiles = [];
  let pixels = 0;

  for (let top = 0; top < height; top += STRIP) {
    const h = Math.min(STRIP, height - top);
    const a = readBefore(top, h);
    const b = readAfter(top, h);
    let mask;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i] || !isDifferent(a[i], b[i])) continue;
      mask ??= new Uint32Array(width * h);
      mask[i] = GREEN;
      pixels++;
      const x = i % width;
      grid.add(x, top + (i - x) / width);
    }
    if (mask) tiles.push({ top, height: h, bitmap: toBitmap(mask, width, h) });
  }
  return { tiles, pixels, spots: findSpots(grid) };
}

function stripReader(bitmap, width, height) {
  const canvas = new OffscreenCanvas(width, Math.min(STRIP, height));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return (top, h) => {
    context.clearRect(0, 0, width, h);
    context.drawImage(bitmap, 0, -top);
    return new Uint32Array(context.getImageData(0, 0, width, h).data.buffer);
  };
}

function isDifferent(a, b) {
  for (let shift = 0; shift < 32; shift += 8) {
    if (Math.abs(((a >>> shift) & 255) - ((b >>> shift) & 255)) > TOLERANCE) return true;
  }
  return false;
}

function toBitmap(mask, width, height) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(mask.buffer), width, height), 0, 0);
  return canvas.transferToImageBitmap();
}

/** マス目ごとに、違う画素のある範囲を記録する */
function cellGrid(width, height) {
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const left = new Int32Array(columns * rows);
  const top = new Int32Array(columns * rows);
  const right = new Int32Array(columns * rows); // 0 のマスには違いがない
  const bottom = new Int32Array(columns * rows);
  const add = (x, y) => {
    const cell = Math.floor(y / CELL) * columns + Math.floor(x / CELL);
    const isEmpty = !right[cell];
    if (isEmpty || x < left[cell]) left[cell] = x;
    if (isEmpty) top[cell] = y; // 画素は上の行から順に届く
    if (x >= right[cell]) right[cell] = x + 1;
    bottom[cell] = y + 1;
  };
  return { columns, rows, left, top, right, bottom, add };
}

// 違いのあるマスのうち、隣り合うものをつないで 1 つの場所にする。上から順に返す
function findSpots({ columns, rows, left, top, right, bottom }) {
  const spots = [];
  const isDone = new Uint8Array(right.length);
  for (let start = 0; start < right.length; start++) {
    if (!right[start] || isDone[start]) continue;
    isDone[start] = 1;
    const queue = [start];
    let [x1, y1, x2, y2] = [Infinity, Infinity, 0, 0];
    while (queue.length) {
      const cell = queue.pop();
      const column = cell % columns;
      const row = (cell - column) / columns;
      x1 = Math.min(x1, left[cell]);
      y1 = Math.min(y1, top[cell]);
      x2 = Math.max(x2, right[cell]);
      y2 = Math.max(y2, bottom[cell]);
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
        for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) {
          const next = r * columns + c;
          if (!right[next] || isDone[next]) continue;
          isDone[next] = 1;
          queue.push(next);
        }
      }
    }
    spots.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
  }
  return spots.sort((a, b) => a.y - b.y || a.x - b.x);
}
