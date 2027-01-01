import { readdir, readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

const PAGE_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
};
export const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".webp": "image/webp",
};
export const typeOf = (types, path) => types[extname(path).toLowerCase()];

/** reg.json の内容を表示するサーバーを作る。表示できない JSON なら、理由を message に入れたエラーになる */
export async function createViewer(jsonPath, { dist = join(import.meta.dirname, "dist") } = {}) {
  if (!(await listPages(dist)).includes("index.html")) {
    throw new Error("画面のファイルがありません。リポジトリから起動する場合は、先に pnpm install && pnpm build を実行してください");
  }
  await readReport(jsonPath);

  return createServer(async (req, res) => {
    const send = (status, type, body) =>
      res
        .writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" })
        .end(body);
    try {
      // ほかのサイトが、名前解決を書き換えて画像を読むのを防ぐ
      const { localPort } = req.socket;
      if (![`127.0.0.1:${localPort}`, `localhost:${localPort}`].includes(req.headers.host)) {
        return send(403, "text/plain", "Forbidden");
      }
      const path = decodePath(req.url);
      if (path === "/report.json") {
        const { dirs, ...report } = await readReport(jsonPath);
        return send(200, "application/json", JSON.stringify({ ...report, passedCount: report.passed.length }));
      }
      const file = path && ((await findPage(dist, path)) ?? (await findImage(jsonPath, path)));
      if (!file) return send(404, "text/plain", "Not Found");
      send(200, file.type, await readFile(file.path));
    } catch (error) {
      console.error(error.message);
      send(500, "text/plain", "Internal Server Error");
    }
  });
}

// reg-cli を再実行したあと、ブラウザの再読み込みだけで新しい結果になるように、毎回読む
export async function readReport(jsonPath) {
  const text = await readFile(jsonPath, "utf8").catch((error) => {
    throw new Error(
      error.code === "ENOENT"
        ? `${jsonPath} が見つかりません。reg-cli の -J オプションで出力した JSON のパスを指定してください`
        : error.code === "EISDIR"
          ? `${jsonPath} はフォルダです。reg-cli の -J オプションで出力した JSON のパスを指定してください`
          : `${jsonPath} を読み込めません: ${error.message}`,
    );
  });
  const json = parseJson(text);
  const lists = ["failedItems", "newItems", "deletedItems", "passedItems"].map((key) => json?.[key] ?? []);
  const isReport =
    typeof json?.expectedDir === "string" &&
    typeof json.actualDir === "string" &&
    lists.every((list) => Array.isArray(list) && list.every((name) => typeof name === "string"));
  if (!isReport) {
    throw new Error(`${jsonPath} は reg-cli の比較結果ではありません。reg-cli の -J オプションで出力した JSON を指定してください`);
  }
  const [changed, added, deleted, passed] = lists;
  const base = dirname(resolve(jsonPath));
  const dirs = { before: resolve(base, json.expectedDir), after: resolve(base, json.actualDir) };
  return { changed, added, deleted, passed, dirs };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function decodePath(url) {
  try {
    return decodeURIComponent(url.split("?")[0]);
  } catch {
    return undefined;
  }
}

const listPages = (dist) => readdir(dist, { recursive: true }).catch(() => []);

async function findPage(dist, path) {
  const name = path === "/" ? "index.html" : path.slice(1);
  const type = typeOf(PAGE_TYPES, name);
  // ビルドするとファイル名が変わるので、毎回読む
  if (type && (await listPages(dist)).includes(name)) return { path: join(dist, name), type };
}

// JSON に載っている画像だけを返す
async function findImage(jsonPath, path) {
  const [, side, name] = path.match(/^\/image\/(before|after)\/(.+)$/s) ?? [];
  const type = name && typeOf(IMAGE_TYPES, name);
  if (!type) return;
  const { changed, added, deleted, dirs } = await readReport(jsonPath);
  const listed = side === "before" ? [...changed, ...deleted] : [...changed, ...added];
  if (!listed.includes(name)) return;
  const file = await resolveInside(dirs[side], name);
  return file && { path: file, type };
}

/** フォルダの中のファイルの、実際のパス。".." やシンボリックリンクでフォルダの外を指していれば undefined */
export async function resolveInside(dir, name) {
  try {
    const [root, file] = await Promise.all([realpath(dir), realpath(join(dir, name))]);
    const path = relative(root, file);
    return path.split(sep)[0] !== ".." && !isAbsolute(path) ? file : undefined;
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}
