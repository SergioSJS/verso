// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Fog mode, the game master's one switch (decided by the maintainer
// 2026-11-19: "eu como mestre vejo tudo… não deveria ter botão de
// Explorar, nem névoa cobrindo tudo, nem linhas diagonais"), against the
// harness:
//
//   |              | no token                   | a token picked              |
//   |--------------|----------------------------|-----------------------------|
//   | fog mode off | the whole map, no fog      | a translucent shade outside |
//   |              |                            | what it sees                |
//   | fog mode on  | the players' fog,          | solid, as its player sees   |
//   |              | translucent                | it                          |
//
// No diagonal hatch anywhere (each sample is even); his painted strokes
// drawn only while he paints them, or in fog mode; any table tool opened
// puts the token view away, and Esc then closes the tool; in a scene with
// vision the bar's ⋯ offers "Reset exploration" (asked first) where
// cover-all would do nothing; a player's own view unchanged, covered solid.
// SHOTS=<dir> keeps a picture of each view, in chromium and webkit.

import { test, expect } from "./fixtures.mjs";

const SHOTS = process.env.SHOTS;

function layout(value, depth = 0) {
  const scalar = (v) => v === null || typeof v !== "object";
  const tab = (n) => "\t".repeat(n);
  if (Array.isArray(value)) {
    if (value.every(scalar)) return `[${value.map((v) => layout(v, depth + 1)).join(",")}]`;
    return `[\n${value.map((v) => tab(depth + 1) + layout(v, depth + 1)).join(",\n")}\n${tab(depth)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.every(([, v]) => scalar(v))) return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",")}}`;
    return `{\n${entries.map(([k, v]) => `${tab(depth + 1)}${JSON.stringify(k)}:${layout(v, depth + 1)}`).join(",\n")}\n${tab(depth)}}`;
  }
  return JSON.stringify(value);
}

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Pântano", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 600, height: 400 };
// The harness's sight: a disc of 120 units round the token's centre (125,
// 175), explored to 240, covered past it.
const HERO = { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 100, y: 150, width: 50, height: 50, verso: { token: { size: 1, name: "Heroína" } } };
const NEAR = [160, 175];
const RING = [305, 175];
const FAR = [540, 340];

/** A map with detail to read under the fog (a swamp's greens and browns,
 *  stones, a path and words), drawn in the page: no picture in the
 *  repository. */
async function putMap(page) {
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 800;
    const g = c.getContext("2d");
    let s = 7;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    g.fillStyle = "#4f6b2e";
    g.fillRect(0, 0, 1200, 800);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = ["#3d5a24", "#6b7d34", "#8a7a45", "#2f4a1e", "#9a8b55"][i % 5];
      g.beginPath();
      g.arc(rnd() * 1200, rnd() * 800, 6 + rnd() * 26, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = "#c9b27a";
    g.lineWidth = 34;
    g.beginPath();
    g.moveTo(0, 520);
    g.bezierCurveTo(300, 380, 700, 700, 1200, 300);
    g.stroke();
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "#8d8d86";
      g.strokeStyle = "#2b2b28";
      g.lineWidth = 3;
      const [x, y] = [rnd() * 1200, rnd() * 800];
      g.beginPath();
      g.ellipse(x, y, 14 + rnd() * 18, 10 + rnd() * 12, rnd() * 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    g.fillStyle = "#f4ead0";
    g.font = "bold 34px serif";
    for (const [t, x, y] of [["Ponte velha", 80, 120], ["Lodo", 560, 200], ["Toca do sapo", 760, 620], ["Ruínas", 300, 700]]) g.fillText(t, x, y);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    window.__harness.core.put("Mundo/mapa.png", new Uint8Array(await blob.arrayBuffer()));
  });
}

async function atTable(app, who) {
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

async function openBoard(app, nodes) {
  await putMap(app.page);
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Heroina.md", PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The board's scene canvas round a board point (6 × 6 pixels): alpha's
 *  least, most and mean. Even (most − least small): no hatch. */
const boardAlpha = (page, [bx, by]) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    const z = s.zoom.value * (window.devicePixelRatio || 1);
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z) - 3, Math.round((y + s.scrollY) * z) - 3, 6, 6).data;
    const a = [];
    for (let i = 3; i < d.length; i += 4) a.push(d[i]);
    return { min: Math.min(...a), max: Math.max(...a), mean: a.reduce((p, q) => p + q, 0) / a.length };
  }, [bx, by]);

/** Jogar's fog canvas, the same. */
const playAlpha = (page, [bx, by]) =>
  page.evaluate(([x, y]) => {
    const st = document.querySelector('[data-testid="board-play-stage"]');
    const c = document.querySelector('canvas[data-testid="board-play-fog"]') ?? document.querySelector('[data-testid="board-play-grid"]');
    const z = Number(st.dataset.zoom);
    const [sx, sy] = st.dataset.scroll.split(",").map(Number);
    const k = c.width / c.getBoundingClientRect().width;
    const d = c.getContext("2d").getImageData(Math.round((x + sx) * z * k) - 3, Math.round((y + sy) * z * k) - 3, 6, 6).data;
    const a = [];
    for (let i = 3; i < d.length; i += 4) a.push(d[i]);
    return { min: Math.min(...a), max: Math.max(...a), mean: a.reduce((p, q) => p + q, 0) / a.length };
  }, [bx, by]);

/** Polled until the sample's mean lies between `lo` and `hi`. */
const settles = (fn, lo, hi) =>
  expect
    .poll(
      async () => {
        const m = (await fn()).mean;
        return m > lo && m < hi ? "in" : m;
      },
      { timeout: 8000 },
    )
    .toBe("in");
const within = (a, lo, hi) => {
  expect(a.mean).toBeGreaterThan(lo);
  expect(a.mean).toBeLessThan(hi);
};

async function shot(page, info, name) {
  if (!SHOTS || !["chromium", "webkit"].includes(info.project.name)) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/${name}-${info.project.name}.png` });
}

const fit = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 680, st.height / 480);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 300, scrollY: st.height / (2 * zoom) - 200 } });
  });

const calls = (page, cmd) => page.evaluate((c) => window.__harness.sight.calls.filter(([k]) => k === c).map(([, a]) => a), cmd);

test.describe("fog mode at a table (the game master's)", () => {
  test("the four views of the table: off and on, with no token and a token picked; never a hatch", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a desktop's");
    await atTable(app, "owner");
    await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
    await fit(page);
    const fogMode = page.getByTestId("board-scene-bar-fog-mode");
    // Explorar and the players' sight switch are gone; fog mode is off.
    await expect(fogMode).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("board-scene-bar-sight")).toHaveCount(0);
    await expect(page.getByTestId("board-scene-bar-explore")).toHaveCount(0);

    // Off, no token: the whole map, no fog.
    await page.waitForTimeout(600);
    for (const p of [NEAR, RING, FAR]) expect((await boardAlpha(page, p)).max).toBe(0);
    await shot(page, info, "1-board-off");

    // On, no token: the players' fog, translucent, three states told apart.
    await fogMode.click();
    await expect(fogMode).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await calls(page, "table_sight_view")).some((a) => a.token === "t1"), { timeout: 8000 }).toBe(true);
    await settles(() => boardAlpha(page, FAR), 130, 175);
    within(await boardAlpha(page, RING), 55, 100);
    expect((await boardAlpha(page, NEAR)).max).toBeLessThan(20);
    for (const p of [RING, FAR]) {
      const a = await boardAlpha(page, p);
      expect(a.max - a.min, "even, no hatch").toBeLessThan(10);
    }
    await shot(page, info, "2-board-on");

    // On, a token picked: solid, as its player sees it.
    await app.select("t1");
    const layer = page.locator(".board-vision-ghosts");
    await expect(layer).toHaveAttribute("data-viewing", "t1");
    // No chip, no tip (2026-11-19): a screen reader is told, nothing drawn.
    await expect(page.getByTestId("board-vision-told")).toHaveText(/Visão de Heroin|Heroin\S*'s view/);
    await expect(page.locator(".board-vision-view")).toHaveCount(0);
    await settles(() => boardAlpha(page, FAR), 250, 256);
    within(await boardAlpha(page, RING), 110, 150);
    expect((await boardAlpha(page, NEAR)).max).toBeLessThan(20);
    await shot(page, info, "3-board-on-token");

    // Off, the token still picked: a translucent shade outside its sight.
    await fogMode.click();
    await expect(fogMode).toHaveAttribute("aria-pressed", "false");
    await settles(() => boardAlpha(page, FAR), 80, 125);
    const ring = await boardAlpha(page, RING);
    within(ring, 80, 125);
    expect(ring.max - ring.min, "even, no hatch").toBeLessThan(10);
    expect((await boardAlpha(page, NEAR)).max).toBeLessThan(20);
    await shot(page, info, "4-board-off-token");

    // Jogar: the same switch, the same views.
    await app.select();
    await expect(layer).toHaveAttribute("data-viewing", "");
    await page.getByTestId("board-scene-bar-play").click();
    const play = page.getByTestId("board-play");
    await expect(play).toBeVisible();
    await expect(page.getByTestId("board-play-fog-mode")).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(600);
    expect((await playAlpha(page, FAR)).max).toBe(0);
    await shot(page, info, "5-jogar-off");
    await page.getByTestId("board-play-fog-mode").click();
    await settles(() => playAlpha(page, FAR), 130, 175);
    await shot(page, info, "6-jogar-on");
    const tok = play.locator('[data-testid="board-play-token"][data-token="t1"]');
    const b = await tok.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(play.getByTestId("board-play-vision-said")).toHaveAttribute("data-viewing", "t1");
    await expect(play.locator(".board-vision-view")).toHaveCount(0);
    await settles(() => playAlpha(page, FAR), 250, 256);
    await shot(page, info, "7-jogar-on-token");
  });

  test("a table tool opened puts the token view away; Esc closes the tool first", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a desktop's");
    await atTable(app, "owner");
    await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
    await app.select("t1");
    const layer = page.locator(".board-vision-ghosts");
    await expect(layer).toHaveAttribute("data-viewing", "t1");
    await page.getByTestId("board-scene-bar-ruler").click();
    await expect(layer).toHaveAttribute("data-viewing", "");
    // The tool's hint bar is not covered by the view's tip: there is none.
    await expect(page.locator(".board-vision-view")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("board-scene-bar-ruler")).toHaveAttribute("aria-pressed", "false");
    await expect(layer).toHaveAttribute("data-viewing", "");
    // Picked again: its view again.
    await app.select();
    await page.waitForTimeout(100);
    await app.select("t1");
    await expect(layer).toHaveAttribute("data-viewing", "t1");
  });

  test("in a scene with vision the bar's ⋯ offers Reset exploration, asked first, in place of Cover all", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a desktop's");
    await atTable(app, "owner");
    await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
    await page.getByTestId("board-scene-bar-more").click();
    await expect(page.getByTestId("board-scene-bar-fog-cover-all")).toHaveCount(0);
    const restart = page.getByTestId("board-scene-bar-fog-restart");
    await expect(restart).toHaveText(/Recomeçar a exploração|Reset exploration/);
    await restart.click();
    await expect(page.locator(".confirm-box")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    expect(await calls(page, "table_fog_reset")).toEqual([]);
    await page.getByTestId("board-scene-bar-more").click();
    await page.getByTestId("board-scene-bar-fog-restart").click();
    await page.locator(".confirm-box button.save").click();
    await expect.poll(() => calls(page, "table_fog_reset")).toEqual([{ table: "Mundo", board: PATH, scene: "cena" }]);
    await expect(page.getByTestId("board-vision-told")).toHaveText(/A exploração de Pântano recomeçou|The exploration of Pântano was reset/);
  });

  test("a player's own view is unchanged: no fog mode, covered solid", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a desktop's");
    await atTable(app, "player");
    const bits = await page.evaluate(async () => {
      const [cols, rows] = [75, 50];
      const p = new Uint8Array(Math.ceil((cols * rows) / 8));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (c >= 40) p[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
      const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
      let bin = "";
      for (const b of z) bin += String.fromCharCode(b);
      return btoa(bin);
    });
    const s = scene({ fog: { v: 1, step: 8, cols: 75, rows: 50, bits } });
    delete s.verso.scene.map;
    await openBoard(app, [s, HERO]);
    // A table player lands in Play; no fog mode there nor on her board.
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.getByTestId("board-play-fog-mode")).toHaveCount(0);
    await page.getByTestId("board-play-prepare").click();
    await expect(page.getByTestId("board-scene-bar-fog-mode")).toHaveCount(0);
    await fit(page);
    await expect.poll(async () => (await boardAlpha(page, FAR)).min, { timeout: 8000 }).toBeGreaterThan(250);
    await shot(page, info, "8-player");
  });
});

test.describe("fog mode in a folder of this computer", () => {
  test("painted fog with no vision: nothing by default, a light tint while painting, translucent in fog mode; Cover all kept", async ({ app, page }, info) => {
    test.skip(/phone|tablet/.test(info.project.name), "a desktop's");
    await app.open("?vault=empty");
    await openBoard(app, [scene(), MAP, HERO]);
    await fit(page);
    // A cover painted over the right half.
    await page.getByTestId("board-scene-bar-fog").click();
    await page.getByTestId("board-fog-cover").click();
    await page.getByTestId("board-fog-shape-rect").click();
    const at = (x, y) =>
      page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const r = document.querySelector(".excalidraw").getBoundingClientRect();
        return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
      }, [x, y]);
    const a = await at(320, 20);
    const b = await at(590, 390);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    // While painting: a light tint, even.
    await settles(() => boardAlpha(page, FAR), 70, 110);
    expect((await boardAlpha(page, FAR)).max - (await boardAlpha(page, FAR)).min).toBeLessThan(10);
    await shot(page, info, "9-painting");
    await page.getByTestId("board-fog-done").click();
    // Done: he sees everything.
    await expect.poll(async () => (await boardAlpha(page, FAR)).max, { timeout: 8000 }).toBe(0);
    // Fog mode: the cover as the players have it, translucent.
    await page.getByTestId("board-scene-bar-fog-mode").click();
    await settles(() => boardAlpha(page, FAR), 130, 175);
    expect((await boardAlpha(page, NEAR)).max).toBe(0);
    await shot(page, info, "10-painted-fog-mode");
    // No vision: cover-all does what it says, and no reset is offered.
    await page.getByTestId("board-scene-bar-more").click();
    await expect(page.getByTestId("board-scene-bar-fog-cover-all")).toBeVisible();
    await expect(page.getByTestId("board-scene-bar-fog-restart")).toHaveCount(0);
  });
});
