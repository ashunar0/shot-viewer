// 使い方: node server.mjs path/to/reg.json [ポート番号]
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, resolve } from "node:path";

const [jsonPath, port = "4400"] = process.argv.slice(2);
if (!jsonPath) {
  console.error("使い方: node server.mjs path/to/reg.json [ポート番号]");
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

// ビルドした画面のファイル
const DIST = join(import.meta.dirname, "dist");
const listPages = async () => (await readdir(DIST, { recursive: true }).catch(() => [])).filter((path) => extname(path));
if (!(await listPages()).includes("index.html")) {
  console.error("画面がビルドされていません。先に pnpm install && pnpm build を実行してください");
  process.exit(1);
}

// reg-cli を再実行したあと、ブラウザの再読み込みだけで新しい結果になるように、毎回読む
async function readReport() {
  const json = JSON.parse(await readFile(jsonPath, "utf8"));
  const base = dirname(resolve(jsonPath));
  return {
    changed: json.failedItems ?? [],
    added: json.newItems ?? [],
    deleted: json.deletedItems ?? [],
    passed: json.passedItems ?? [],
    dirs: { before: resolve(base, json.expectedDir), after: resolve(base, json.actualDir) },
  };
}

// 配信するのは、画面のファイルと、JSON に載っている画像だけ
async function findFile(pathname) {
  const page = pathname === "/" ? "index.html" : pathname.slice(1);
  // ビルドするとファイル名が変わるので、毎回読む
  if ((await listPages()).includes(page)) return join(DIST, page);

  const [, side, name] = pathname.match(/^\/image\/(before|after)\/(.+)$/) ?? [];
  if (!side) return;
  const { changed, added, deleted, dirs } = await readReport();
  const listed = side === "before" ? [...changed, ...deleted] : [...changed, ...added];
  const file = decodeURIComponent(name);
  if (listed.includes(file)) return join(dirs[side], file);
}

const server = createServer(async (req, res) => {
  const send = (status, type, body) =>
    res
      .writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" })
      .end(body);
  try {
    // ほかのサイトが、名前解決を書き換えて画像を読むのを防ぐ
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) {
      return send(403, "text/plain", "Forbidden");
    }
    const { pathname } = new URL(req.url, "http://127.0.0.1");
    if (pathname === "/report.json") {
      const { dirs, ...report } = await readReport();
      return send(200, "application/json", JSON.stringify({ ...report, passedCount: report.passed.length }));
    }
    const file = await findFile(pathname);
    if (!file) return send(404, "text/plain", "Not Found");
    send(200, TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", await readFile(file));
  } catch (error) {
    console.error(error.message);
    send(500, "text/plain", "Internal Server Error");
  }
});

server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `ポート ${port} は使用中です。別の番号を指定してください: node server.mjs ${jsonPath} ${Number(port) + 1}`
      : error.message,
  );
  process.exit(1);
});

await readReport().catch((error) => {
  console.error(`${jsonPath} を読み込めません: ${error.message}`);
  process.exit(1);
});
server.listen(Number(port), "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
