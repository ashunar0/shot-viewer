// 2 枚の画像を比べて、違う画素を緑で塗った画像と、違いのある場所の一覧を返す

const TOLERANCE = 8; // 色の差（0〜255）がこの値以下の画素は、違いとして扱わない
const STRIP = 512; // 縦に長い画像でもメモリを使いすぎないように、この高さずつ比べる
const CELL = 8; // 場所をまとめるときの、マス目の大きさ（px）
const GAP = 4; // 間が GAP マス以内の違いは、同じ場所として数える
const GREEN = 0xff14ff39; // #39ff14（ABGR の順）

onmessage = async ({ data: blobs }) => {
  try {
    const [before, after] = await Promise.all(blobs.map((blob) => createImageBitmap(blob)));
    const result = compare(before, after);
    postMessage({ ...result, before, after }, [before, after, ...result.tiles.map((tile) => tile.bitmap)]);
  } catch (error) {
    postMessage({ error: error.message });
  }
};

function compare(before, after) {
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const cells = new Uint8Array(columns * rows);
  const readBefore = stripReader(before, width);
  const readAfter = stripReader(after, width);
  const tiles = [];

  for (let top = 0; top < height; top += STRIP) {
    const h = Math.min(STRIP, height - top);
    const a = readBefore(top, h);
    const b = readAfter(top, h);
    let mask;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i] || !isDifferent(a[i], b[i])) continue;
      mask ??= new Uint32Array(width * h);
      const x = i % width;
      const y = top + (i - x) / width;
      paint(mask, i, x, width);
      cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] = 1;
    }
    if (mask) tiles.push({ top, height: h, bitmap: toBitmap(mask, width, h) });
  }
  return { width, height, tiles, spots: findSpots(cells, columns, rows) };
}

function stripReader(bitmap, width) {
  const context = new OffscreenCanvas(width, STRIP).getContext("2d", { willReadFrequently: true });
  return (top, height) => {
    context.clearRect(0, 0, width, STRIP);
    context.drawImage(bitmap, 0, -top);
    return new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
  };
}

function isDifferent(a, b) {
  for (let shift = 0; shift < 32; shift += 8) {
    if (Math.abs(((a >>> shift) & 255) - ((b >>> shift) & 255)) > TOLERANCE) return true;
  }
  return false;
}

// 1px だけの違いも縮小表示で見えるように、周りの 1px も塗る
function paint(mask, i, x, width) {
  const from = x > 0 ? i - 1 : i;
  const to = x < width - 1 ? i + 1 : i;
  // 範囲外の行への書き込みは無視される
  for (let row = -width; row <= width; row += width) {
    for (let j = from; j <= to; j++) mask[j + row] = GREEN;
  }
}

function toBitmap(mask, width, height) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(mask.buffer), width, height), 0, 0);
  return canvas.transferToImageBitmap();
}

// 違いのあるマスのうち、近いものどうしをつないで 1 つの場所にする。上から順に返す
function findSpots(cells, columns, rows) {
  const spots = [];
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start]) continue;
    cells[start] = 0;
    const queue = [start];
    let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
    while (queue.length) {
      const cell = queue.pop();
      const x = cell % columns;
      const y = (cell - x) / columns;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
      for (let ny = Math.max(0, y - GAP - 1); ny <= Math.min(rows - 1, y + GAP + 1); ny++) {
        for (let nx = Math.max(0, x - GAP - 1); nx <= Math.min(columns - 1, x + GAP + 1); nx++) {
          const next = ny * columns + nx;
          if (!cells[next]) continue;
          cells[next] = 0;
          queue.push(next);
        }
      }
    }
    spots.push({ x: left * CELL, y: top * CELL, width: (right - left) * CELL, height: (bottom - top) * CELL });
  }
  return spots.sort((a, b) => a.y - b.y || a.x - b.x);
}
