#!/usr/bin/env node
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { createViewer } from "./server.mjs";
import { upload } from "./upload.mjs";

const HELP = `使い方: shot-viewer <reg.json のパス> [オプション]

reg-cli の比較結果を、ブラウザで表示します。

オプション:
  --port <番号>  ポート番号（標準は 4400）
  --open         起動したあとにブラウザで開く
  --help         この説明を表示する

比較結果を、Cloudflare で動かしているサーバーに送る場合:
  shot-viewer upload <reg.json のパス> --server <URL>
  環境変数 SHOT_VIEWER_TOKEN に、サーバーの UPLOAD_TOKEN と同じ値を設定してください`;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

if (process.argv[2] === "upload" && process.argv.length > 3) {
  await runUpload();
  process.exit();
}

const { jsonPath, port, open } = readArgs();
const server = await createViewer(jsonPath).catch((error) => fail(error.message));

server.on("error", (error) =>
  fail(
    error.code === "EADDRINUSE"
      ? `ポート ${port} は使用中です。--port で別の番号を指定してください（例: --port ${port === 65535 ? port - 1 : port + 1}）`
      : `ポート ${port} で起動できません: ${error.message}`,
  ),
);
server.listen(port, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${port}/`;
  console.log(url);
  if (open) openBrowser(url);
});

async function runUpload() {
  const { values, positionals } = parse({ server: { type: "string" } }, process.argv.slice(3));
  if (values.help) return console.log(HELP);
  if (positionals.length !== 1) fail("reg.json のパスを 1 つ指定してください（例: shot-viewer upload path/to/reg.json --server https://example.com）");
  if (!URL.canParse(values.server ?? "")) fail("--server に、送信先の URL を指定してください（例: --server https://example.com）");
  const token = process.env.SHOT_VIEWER_TOKEN;
  if (!token) fail("環境変数 SHOT_VIEWER_TOKEN に、送信先の認証に使う値を設定してください");
  const { url, sent, total } = await upload(positionals[0], { server: values.server, token }).catch((error) => fail(error.message));
  console.log(`画像 ${total} 枚のうち、サーバーにない ${sent} 枚を送信しました`);
  console.log(url);
}

function readArgs() {
  const { values, positionals } = parse({
    port: { type: "string", default: "4400" },
    open: { type: "boolean", default: false },
  });
  if (values.help) {
    console.log(HELP);
    process.exit();
  }
  if (positionals.length !== 1) {
    fail(
      positionals.length
        ? `指定できる reg.json は 1 つだけです: ${positionals.join(" ")}`
        : "reg.json のパスを指定してください（例: shot-viewer path/to/reg.json）",
    );
  }
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port < 1 || port > 65535) {
    fail(`--port には 1〜65535 の番号を指定してください: ${values.port}`);
  }
  return { jsonPath: positionals[0], port, open: values.open };
}

function parse(options, args) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: { ...options, help: { type: "boolean", short: "h" } },
    });
  } catch (error) {
    // 理由の文章は英語なので、最初の文だけを添える
    fail(`オプションの指定が正しくありません。shot-viewer --help で使い方を確認してください（${error.message.split(/\.\s|\n/)[0]}）`);
  }
}

function openBrowser(url) {
  const [command, ...args] =
    { darwin: ["open"], win32: ["cmd", "/c", "start", ""] }[process.platform] ?? ["xdg-open"];
  const onError = () => console.error("ブラウザを開けませんでした。表示された URL を開いてください");
  spawn(command, [...args, url], { stdio: "ignore" })
    .on("error", onError)
    .on("exit", (code) => code && onError());
}
