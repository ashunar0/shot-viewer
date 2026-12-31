#!/usr/bin/env node
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { dirname } from "node:path";
import { runCi } from "./ci.mjs";
import { createClient } from "./client.mjs";
import { createViewer } from "./server.mjs";
import { upload } from "./upload.mjs";

const HELP = `使い方: shot-viewer <reg.json のパス> [オプション]

reg-cli の比較結果を、ブラウザで表示します。

オプション:
  --port <番号>  ポート番号（標準は 4400）
  --open         起動したあとにブラウザで開く
  --help         この説明を表示する

Cloudflare で動かしているサーバー（cloud/）に送る場合:
  shot-viewer ci <画像のフォルダ> --server <URL>
    GitHub Actions で、前回の画像と比べて結果を送る。reg-cli が必要
    --matching-threshold <数>  reg-cli の matchingThreshold（標準は 0）
    --threshold-pixel <数>     reg-cli の thresholdPixel（標準は 0）
  shot-viewer upload <reg.json のパス> --server <URL>
    手元で起動したサーバーに、手元の比較結果を送る`;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const subcommand = { ci: sendFromCi, upload: sendReport }[process.argv[2]];
if (subcommand && process.argv.length > 3) {
  await subcommand().catch((error) => fail(error.message));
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

async function sendFromCi() {
  const number = { type: "string", default: "0" };
  const { path, values } = readSendArgs({ "matching-threshold": number, "threshold-pixel": number });
  const readNumber = (name) => {
    const value = Number(values[name]);
    if (!values[name].trim() || !(value >= 0)) fail(`--${name} には 0 以上の数を指定してください: ${values[name]}`);
    return value;
  };
  await runCi(path, {
    server: values.server,
    matchingThreshold: readNumber("matching-threshold"),
    thresholdPixel: readNumber("threshold-pixel"),
  });
}

async function sendReport() {
  const { path, values } = readSendArgs({});
  const client = createClient({ server: values.server, env: process.env, cwd: dirname(path) });
  const { url, sent, total } = await upload(path, client);
  console.log(`画像 ${total} 枚のうち、サーバーにない ${sent} 枚を送信しました`);
  console.log(url);
}

function readSendArgs(options) {
  const { values, positionals } = parse({ ...options, server: { type: "string" } }, process.argv.slice(3));
  if (values.help) {
    console.log(HELP);
    process.exit();
  }
  if (positionals.length !== 1) fail("送信するパスを 1 つ指定してください。shot-viewer --help で使い方を確認してください");
  if (!URL.canParse(values.server ?? "")) fail("--server に、送信先の URL を指定してください（例: --server https://example.com）");
  return { path: positionals[0], values };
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
