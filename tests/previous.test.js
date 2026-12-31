import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, expect, test } from "vitest";
import { compareImages } from "../compare.mjs";
import { usePreviousImages } from "../previous.mjs";
import { hashOf } from "../upload.mjs";

const SIZE = 40;
const thresholds = { matchingThreshold: 0.05, thresholdPixel: 10 };

/** 灰色の画像。先頭の count 画素だけ、色を変える */
function png(gray, count = 0, changed = gray) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc((SIZE + 1) * SIZE, gray);
  for (let y = 0; y < SIZE; y++) rows[y * (SIZE + 1)] = 0;
  for (let index = 0; index < count; index++) {
    rows[Math.floor(index / SIZE) * (SIZE + 1) + 1 + (index % SIZE)] = changed;
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
function crc32(data) {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

let work;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "shot-viewer-"));
});
afterEach(() => rm(work, { recursive: true, force: true }));

/** 変更前と撮影した画像を比べたあと、以前の画像（優先する順）と比べる */
async function run({ before, after, previous }) {
  const dirs = { before: join(work, "before"), after: join(work, "after") };
  const write = async (dir, images) => {
    await mkdir(join(dir, "sub"), { recursive: true });
    for (const [name, content] of Object.entries(images)) await writeFile(join(dir, name), content);
  };
  await write(dirs.before, before);
  await write(dirs.after, after);
  const json = join(work, "reg.json");
  await compareImages({ ...dirs, diff: join(work, "diff"), json, ...thresholds });

  const saved = new Map(previous.map(({ content }) => [hashOf(content), content]));
  const downloads = [];
  let asked;
  const client = {
    postJson: async (path, body) => {
      expect(path).toBe("/api/runs/find-previous");
      asked = body.images;
      return { images: previous.map(({ name, content }) => ({ name, hash: hashOf(content) })) };
    },
    getImage: async (hash) => {
      downloads.push(hash);
      return saved.get(hash);
    },
  };
  const shots = new Map(Object.entries(after).map(([name, content]) => [name, hashOf(content)]));
  const replacements = await usePreviousImages(json, { client, ...dirs, shots, work, ...thresholds });
  const hashes = {};
  for (const [name, path] of replacements) hashes[name] = hashOf(await readFile(path));
  return { hashes, asked, downloads };
}

test("わずかに色が違う画像は以前の画像に置き換え、基準を超えた画像は置き換えない", async () => {
  const before = png(200);
  const approved = png(128);
  const { hashes, asked } = await run({
    before: { "slight.png": before, "changed.png": before, "sub/日本語 1.png": before, "passed.png": before },
    after: {
      "slight.png": png(128, 91, 139), // 色の差 11/255、91 画素
      "changed.png": png(128, 91, 0),
      "sub/日本語 1.png": png(128, 10, 0),
      "added.png": png(128, 91, 117),
      "passed.png": before,
    },
    previous: ["slight.png", "changed.png", "sub/日本語 1.png", "added.png"].map((name) => ({ name, content: approved })),
  });

  const hash = hashOf(approved);
  expect(hashes).toEqual({ "slight.png": hash, "sub/日本語 1.png": hash, "added.png": hash });
  expect(asked).toHaveLength(4);
  expect(asked).toContainEqual({ name: "slight.png", before: hashOf(before) });
  expect(asked).toContainEqual({ name: "added.png", before: null });
});

test("1 番目の画像と違えば、2 番目の画像と比べる。両方と同じなら 1 番目を使う", async () => {
  const [first, second] = [png(128), png(128, 5, 0)];
  const { hashes } = await run({
    before: {},
    after: { "both.png": png(128, 91, 130), "second.png": png(60, 91, 62), "none.png": png(10) },
    previous: [
      { name: "both.png", content: first },
      { name: "both.png", content: second },
      { name: "second.png", content: first },
      { name: "second.png", content: png(60) },
      { name: "none.png", content: first },
      { name: "none.png", content: second },
    ],
  });
  expect(hashes).toEqual({ "both.png": hashOf(first), "second.png": hashOf(png(60)) });
});

test("撮影した画像と同じ内容なら、ダウンロードも置き換えもしない", async () => {
  const shot = png(128);
  const { hashes, downloads } = await run({
    before: {},
    after: { "a.png": shot },
    previous: [
      { name: "a.png", content: shot },
      { name: "../outside.png", content: shot },
    ],
  });
  expect(hashes).toEqual({});
  expect(downloads).toEqual([]);
});
