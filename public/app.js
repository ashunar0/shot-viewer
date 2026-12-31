const $ = (selector) => document.querySelector(selector);
const stage = $("#stage");
const canvas = $(".canvas");
const sheets = { before: $(".before .sheet"), after: $(".after .sheet") };

// ---- 表示方法。URL に残し、CSS は body の data 属性を見て切り替える ----

const defaults = { image: "", view: "2up", side: "after", highlight: "on", blink: "off", loupe: "on", zoom: "fit" };
const state = { ...defaults, ...Object.fromEntries(new URLSearchParams(location.search)) };

function update(patch) {
  // 点滅は 1up で行う。強調の緑が重なると変化が見えないので、同時には使わない
  if (patch.blink === "on") patch = { ...patch, view: "1up", highlight: "off" };
  else if (patch.view === "2up" || patch.highlight === "on" || patch.side) patch = { ...patch, blink: "off" };

  Object.assign(state, patch);
  const changed = Object.entries(state).filter(([key, value]) => value !== defaults[key]);
  history.replaceState(null, "", `?${new URLSearchParams(changed)}`);
  render();
}

function render() {
  const kind = current?.kind ?? "changed";
  const shown = { ...state, kind };
  if (kind !== "changed") Object.assign(shown, { view: "1up", side: kind === "added" ? "after" : "before" });
  Object.assign(document.body.dataset, shown);

  for (const button of document.querySelectorAll("[data-set]")) {
    const [key, value] = button.dataset.set.split("=");
    button.ariaPressed = shown[key] === value;
  }
  for (const button of document.querySelectorAll("[data-toggle]")) {
    button.ariaPressed = shown[button.dataset.toggle] === "on";
  }
  for (const element of document.querySelectorAll(".needs-pair")) {
    for (const button of element.matches("button") ? [element] : element.children) button.disabled = kind !== "changed";
  }
  for (const button of document.querySelectorAll(".labels button")) button.disabled = shown.view === "2up" || kind !== "changed";
  layout();
  hideLoupe();
}

const toggle = (key) => update({ [key]: state[key] === "on" ? "off" : "on" });

setInterval(() => {
  if (state.blink !== "on" || current?.kind !== "changed") return;
  state.side = state.side === "before" ? "after" : "before";
  document.body.dataset.side = state.side;
  for (const side of ["before", "after"]) $(`[data-set="side=${side}"]`).ariaPressed = state.side === side;
}, 600);

// ---- 一覧 ----

const KINDS = { changed: "変更", added: "追加", deleted: "削除" };
let items = [];

function renderList() {
  const query = $("#filter").value.trim().toLowerCase();
  const list = $("#list");
  list.replaceChildren();
  for (const [kind, label] of Object.entries(KINDS)) {
    const matched = items.filter((item) => item.kind === kind && item.name.toLowerCase().includes(query));
    if (!matched.length) continue;
    const heading = element("h2", { textContent: `${label} ${matched.length}` });
    const ul = element("ul");
    for (const { name } of matched) {
      const button = element("button", { textContent: name.replace(/\.\w+$/, ""), value: name, tabIndex: -1 });
      button.onclick = () => select(name);
      const li = element("li");
      li.append(button);
      ul.append(li);
    }
    list.append(heading, ul);
  }
  if (items.length && !list.children.length) {
    list.append(element("p", { textContent: "該当する画像がありません" }));
  }
  markSelected();
}

function markSelected() {
  for (const button of document.querySelectorAll("#list button")) {
    const selected = button.value === state.image;
    button.ariaCurrent = selected;
    button.tabIndex = selected ? 0 : -1;
    if (selected) button.scrollIntoView({ block: "nearest" });
  }
}

function moveImage(step) {
  const names = [...document.querySelectorAll("#list button")].map((button) => button.value);
  const index = names.indexOf(state.image);
  const next = index < 0 ? names[0] : names[index + step];
  if (next) select(next);
}

function select(name) {
  update({ image: name });
  markSelected();
  show(items.find((item) => item.name === name));
}

// ---- 画像の読み込み ----

let current; // 表示中の画像 { kind, width, height, spots, before, after }
let loading; // 読み込みを途中でやめるための AbortController
let spotIndex = 0;

async function show(item) {
  loading?.abort();
  const { signal } = (loading = new AbortController());
  $("#name").textContent = item.name;
  $("#name").title = item.name;
  stage.classList.add("loading");
  const slow = setTimeout(() => setMessage("読み込み中…"), 400);
  signal.addEventListener("abort", () => clearTimeout(slow));

  try {
    const sides = { changed: ["before", "after"], added: ["after"], deleted: ["before"] }[item.kind];
    const blobs = await Promise.all(sides.map((side) => fetchImage(side, item.name, signal)));
    const [result, ...images] = await Promise.all([
      item.kind === "changed" ? compare(blobs, signal) : single(sides[0], blobs[0]),
      ...blobs.map(decode),
    ]);
    if (signal.aborted) return release(result);

    release(current);
    current = { ...result, kind: item.kind };
    for (const side of ["before", "after"]) {
      const image = images[sides.indexOf(side)];
      fillSheet(side, image);
      $(`#size-${side}`).textContent = image ? `${image.naturalWidth} × ${image.naturalHeight}` : "";
    }
    renderRuler();
    clearTimeout(slow);
    setMessage(item.kind === "changed" && !current.spots.length ? "色の差がごく小さいため、強調する差分はありません" : "");
    render();
    stage.scrollTo(0, 0);
    goToSpot(0);
  } catch (error) {
    if (signal.aborted) return;
    clearTimeout(slow);
    console.error(error);
    release(current);
    current = undefined;
    for (const side of ["before", "after"]) {
      sheets[side].replaceChildren();
      $(`#size-${side}`).textContent = "";
    }
    $("#ruler").replaceChildren();
    goToSpot(0);
    setMessage("画像を読み込めません");
  }
  stage.classList.remove("loading");
}

async function fetchImage(side, name, signal) {
  const response = await fetch(`/image/${side}/${encodeURIComponent(name)}`, { signal });
  if (!response.ok) throw new Error(`${side}/${name}: ${response.status}`);
  return response.blob();
}

async function decode(blob) {
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  await image.decode();
  return image;
}

function compare(blobs, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("/diff-worker.js");
    const finish = (settle, value) => (worker.terminate(), settle(value));
    worker.onmessage = ({ data }) => (data.error ? finish(reject, new Error(data.error)) : finish(resolve, data));
    worker.onerror = (event) => finish(reject, new Error(event.message));
    signal.addEventListener("abort", () => finish(reject, signal.reason));
    worker.postMessage(blobs);
  });
}

async function single(side, blob) {
  const bitmap = await createImageBitmap(blob);
  return { width: bitmap.width, height: bitmap.height, spots: [], tiles: [], [side]: bitmap };
}

// 縦に長い画像は 1 枚で 100MB を超えるので、使い終わったらすぐ解放する
function release(target) {
  target?.before?.close();
  target?.after?.close();
}

function fillSheet(side, image) {
  const sheet = sheets[side];
  const old = sheet.querySelector("img");
  if (old) URL.revokeObjectURL(old.src);
  sheet.replaceChildren();
  if (!image) return;
  const { width, height, tiles } = current;
  image.alt = side === "before" ? "変更前" : "変更後";
  image.style.width = `${(image.naturalWidth / width) * 100}%`;
  image.style.height = `${(image.naturalHeight / height) * 100}%`;
  image.draggable = false;
  sheet.append(image);

  if (side === "after" && current.kind === "changed") {
    const highlight = element("div", { className: "highlight" });
    for (const tile of tiles) {
      const picture = element("canvas", { width, height: tile.height });
      picture.style.top = `${(tile.top / height) * 100}%`;
      picture.style.height = `${(tile.height / height) * 100}%`;
      picture.getContext("bitmaprenderer").transferFromImageBitmap(tile.bitmap);
      highlight.append(picture);
    }
    sheet.append(highlight);
  }
  sheet.append(element("div", { className: "probe" }));
}

const setMessage = (text) => ($("#message").textContent = text);

// ---- 拡大率 ----

const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4];
const PANE_GAP = 12; // style.css の .panes の gap と同じ値
let scale = 1;
let paneWidth = 1;
let margin = 0; // 画像が表示域より狭いときの、左の余白

// anchor は、拡大しても動かさない位置（表示域の左上からの px）
// 指定がなければ、選択中の差分が見えているときはその位置、それ以外は中央
function layout(anchor = spotOnScreen() ?? { x: paneWidth / 2, y: stage.clientHeight / 2 }) {
  if (!current) return;
  const x = (stage.scrollLeft + anchor.x - margin) / scale;
  const y = (stage.scrollTop + anchor.y) / scale;
  const anchorRatio = anchor.x / paneWidth;

  const isPair = document.body.dataset.view === "2up";
  paneWidth = isPair ? (stage.clientWidth - PANE_GAP) / 2 : stage.clientWidth;
  scale = Number(state.zoom) || Math.min(1, paneWidth / current.width);
  const width = current.width * scale;
  margin = Math.max(0, (paneWidth - width) / 2);

  const { style } = canvas;
  style.setProperty("--stage-width", `${stage.clientWidth}px`);
  style.setProperty("--w", `${width}px`);
  style.setProperty("--h", `${current.height * scale}px`);
  style.setProperty("--overflow-x", `${Math.max(0, width - paneWidth)}px`);
  canvas.classList.toggle("pixelated", scale > 1);
  $("#zoom").textContent = `${Math.round(scale * 100)}%`;
  stage.scrollTo(x * scale + margin - anchorRatio * paneWidth, y * scale - anchor.y);
}

function spotOnScreen() {
  const spot = current?.spots[spotIndex];
  if (!spot) return;
  const x = (spot.x + spot.width / 2) * scale + margin - stage.scrollLeft;
  const y = (spot.y + spot.height / 2) * scale - stage.scrollTop;
  if (x > 0 && x < paneWidth && y > 0 && y < stage.clientHeight) return { x, y };
}

function zoomTo(value, anchor) {
  const zoom = Math.min(ZOOMS.at(-1), Math.max(ZOOMS[0], value));
  if (anchor) {
    state.zoom = String(zoom);
    layout(anchor);
  }
  update({ zoom: String(zoom) });
}

new ResizeObserver(() => layout()).observe(stage);

// ---- 差分の場所 ----

function goToSpot(index) {
  const count = current?.spots.length ?? 0;
  const spot = current?.spots[index];
  $("#spot-count").textContent = count ? `差分 ${index + 1} / ${count}` : "";
  $('[data-action="previousSpot"]').disabled = index <= 0;
  $('[data-action="nextSpot"]').disabled = index >= count - 1;
  if (!spot) return;
  spotIndex = index;

  // 表示域より大きい差分は、先頭から見られる位置に合わせる
  const place = (start, size, view) => (size * scale < view ? (start + size / 2) * scale - view / 2 : start * scale - 40);
  stage.scrollTo(place(spot.x, spot.width, paneWidth), place(spot.y, spot.height, stage.clientHeight));

  document.querySelectorAll(".spot").forEach((box) => box.remove());
  for (const sheet of Object.values(sheets)) {
    const box = element("div", { className: "spot" });
    placeBox(box, spot);
    sheet.append(box);
  }
  [...$("#ruler").children].forEach((mark, i) => mark.classList.toggle("current", i === index));
}

function placeBox(box, { x, y, width, height }) {
  box.style.left = `${(x / current.width) * 100}%`;
  box.style.top = `${(y / current.height) * 100}%`;
  box.style.width = `${(width / current.width) * 100}%`;
  box.style.height = `${(height / current.height) * 100}%`;
}

function moveSpot(step) {
  if (current?.spots[spotIndex + step]) goToSpot(spotIndex + step);
}

function renderRuler() {
  spotIndex = 0;
  const marks = current.spots.map((spot) => {
    const mark = element("i");
    mark.style.top = `${(spot.y / current.height) * 100}%`;
    mark.style.height = `${(spot.height / current.height) * 100}%`;
    return mark;
  });
  $("#ruler").replaceChildren(...marks);
}

// 押した位置にいちばん近い差分へ移動する
$("#ruler").addEventListener("click", ({ clientY }) => {
  const distances = [...$("#ruler").children].map((mark) => {
    const { top, height } = mark.getBoundingClientRect();
    return Math.abs(top + height / 2 - clientY);
  });
  if (distances.length) goToSpot(distances.indexOf(Math.min(...distances)));
});

// ---- 拡大鏡 ----

const LOUPE_ZOOM = 4;
const loupe = $("#loupe");

function hideLoupe() {
  loupe.classList.remove("visible");
  document.querySelectorAll(".probe").forEach((probe) => probe.classList.remove("visible"));
}

function moveLoupe({ clientX, clientY, target }) {
  const sheet = target.closest?.(".sheet");
  if (state.loupe !== "on" || !current || !sheet) return hideLoupe();
  const rect = sheet.getBoundingClientRect();
  const x = (clientX - rect.left) / scale;
  const y = (clientY - rect.top) / scale;

  loupe.classList.add("visible");
  for (const side of ["before", "after"]) {
    const figure = loupe.querySelector(`.${side}`);
    figure.classList.toggle("shown", Boolean(current[side]));
    if (!current[side]) continue;
    const lens = figure.querySelector("canvas");
    const area = { width: lens.clientWidth / LOUPE_ZOOM, height: lens.clientHeight / LOUPE_ZOOM };
    area.x = x - area.width / 2;
    area.y = y - area.height / 2;

    lens.width = lens.clientWidth * devicePixelRatio;
    lens.height = lens.clientHeight * devicePixelRatio;
    const context = lens.getContext("2d", { willReadFrequently: true });
    context.imageSmoothingEnabled = false;
    context.drawImage(current[side], area.x, area.y, area.width, area.height, 0, 0, lens.width, lens.height);

    const probe = sheets[side].querySelector(".probe");
    placeBox(probe, area);
    probe.classList.add("visible");
  }

  // 画面の端では、マウスの反対側に表示する
  const { offsetWidth: w, offsetHeight: h } = loupe;
  const gap = 28;
  const left = clientX + gap + w > innerWidth ? clientX - gap - w : clientX + gap;
  const top = clientY + gap + h > innerHeight ? clientY - gap - h : clientY + gap;
  loupe.style.transform = `translate(${Math.max(4, left)}px, ${Math.max(4, top)}px)`;
}

// ---- 操作 ----

const actions = {
  previousSpot: () => moveSpot(-1),
  nextSpot: () => moveSpot(1),
  zoomIn: () => zoomTo(ZOOMS.find((zoom) => zoom > scale + 0.01) ?? scale),
  zoomOut: () => zoomTo(ZOOMS.findLast((zoom) => zoom < scale - 0.01) ?? scale),
  showKeys: () => $("#keys").showModal(),
};

const keys = {
  ArrowUp: () => moveImage(-1),
  ArrowDown: () => moveImage(1),
  ArrowLeft: actions.previousSpot,
  ArrowRight: actions.nextSpot,
  1: () => update({ view: "1up" }),
  2: () => update({ view: "2up" }),
  " ": () => update({ view: "1up", side: state.view === "1up" && state.side === "after" ? "before" : "after" }),
  d: () => toggle("highlight"),
  b: () => toggle("blink"),
  m: () => toggle("loupe"),
  "+": actions.zoomIn,
  ";": actions.zoomIn, // JIS 配列で Shift を押さない「+」
  "=": actions.zoomIn, // US 配列で Shift を押さない「+」
  "-": actions.zoomOut,
  0: () => update({ zoom: "fit" }),
  "/": () => $("#filter").focus(),
  "?": actions.showKeys,
};

addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || $("#keys").open) return;
  if (event.target === $("#filter")) {
    if (event.key === "Escape" || event.key === "Enter") event.target.blur();
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  }
  if (event.key === " " && event.target.matches("button")) return;
  const action = keys[event.key.toLowerCase()] ?? keys[event.key];
  if (!action) return;
  event.preventDefault();
  if (current?.kind !== "changed" && ["1", "2", " ", "d", "b"].includes(event.key.toLowerCase())) return;
  action();
});

document.addEventListener("click", ({ target }) => {
  const button = target.closest("button");
  if (!button) return;
  const { set, toggle: key, action } = button.dataset;
  if (set) update(Object.fromEntries([set.split("=")]));
  if (key) toggle(key);
  if (action) actions[action]();
});

// マウスで押したボタンにフォーカスを残すと、Space がそのボタンに使われてしまう
document.addEventListener("mousedown", (event) => {
  if (!event.target.closest("button")) return;
  event.preventDefault();
  document.activeElement.blur();
});

stage.addEventListener("scroll", () => {
  canvas.style.setProperty("--scroll-x", `${stage.scrollLeft}px`);
  hideLoupe();
});
stage.addEventListener("pointermove", moveLoupe);
stage.addEventListener("pointerleave", hideLoupe);

// トラックパッドのピンチは、ctrl を押したホイールとして届く
stage.addEventListener(
  "wheel",
  (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    zoomTo(scale * Math.exp(-event.deltaY / 100), {
      x: (event.clientX - rect.left) % (paneWidth + PANE_GAP),
      y: event.clientY - rect.top,
    });
  },
  { passive: false },
);

$("#filter").addEventListener("input", renderList);

function element(tag, properties) {
  return Object.assign(document.createElement(tag), properties);
}

// ---- 開始 ----

function showNothing(message) {
  document.body.classList.add("nothing");
  setMessage(message);
}

try {
  const response = await fetch("/report.json");
  if (!response.ok) throw new Error(response.status);
  const report = await response.json();
  items = Object.keys(KINDS).flatMap((kind) => report[kind].map((name) => ({ kind, name })));
  $("#total").textContent = `${items.length + report.passedCount} 枚中 ${items.length} 枚に差分`;
  renderList();
  if (items.length) select((items.find((item) => item.name === state.image) ?? items[0]).name);
  else showNothing("差分はありません");
} catch (error) {
  console.error(error);
  showNothing("比較結果を読み込めません");
}
