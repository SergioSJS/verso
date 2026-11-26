// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The walls editor's half wall and its picking of many (ADR 0121 item 7,
// ADR 0124 item 4; the maintainer's Dungeondraft map of 2026-11-26, 874
// segments, and his "meia parede": a wall that stops movement, not sight),
// as lesson 20 teaches them:
//
// - *Meia parede*, the sub-rail's second tool (key 2), draws as Desenhar
//   does, each segment born `blocks: "move"`; the tools' keys 1 to 5;
// - in Selecionar a box dragged from empty ground (a mouse, or one finger)
//   picks every segment it touches; Shift and a click adds or takes one,
//   Shift and Enter the one at the crosshair; Esc lets go. The balloon says
//   how many, sets Bloqueia for all their walls (mixed when they differ;
//   doors keep theirs) and deletes them all, each in one undo step;
// - on a phone the row of five tools fits whole at 320, 360 and 390 px.
//
// With SHOTS=<dir>, the four kinds over a light and a dark map, and the
// balloon of several, light and dark, desktop and phone.

import { test, expect } from "./fixtures.mjs";
import { layout } from "./board-rail-kit.mjs";

const OUT = process.env.SHOTS;
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const ROW = {
  version: 1,
  segments: [
    { id: "p1", line: [0, 300, 100, 300] },
    { id: "p2", line: [100, 300, 200, 300], blocks: "move" },
    { id: "p3", line: [200, 300, 300, 300] },
    { id: "d1", line: [300, 300, 400, 300], door: {} },
    { id: "p9", line: [500, 800, 700, 800] },
  ],
};
const group = (walls, map = null) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 2000, verso: { scene: { version: 1, ...(map ? { map } : {}), grid: GRID, ...(walls ? { walls } : {}) } } });
const PATH = "Cena.canvas";

const wallsOf = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "cena").verso.scene.walls;
const kinds = async (app) => Object.fromEntries((await wallsOf(app)).segments.map((s) => [s.id, s.door ? "door" : (s.blocks ?? "sight+light")]));
const bySave = (check) => expect.poll(check, { timeout: 8000 });

async function openBoard(app, nodes) {
  await app.open("?vault=empty");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged([PATH], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The view shows the board's box (x0, y0)–(x1, y1) whole (a phone's view starts elsewhere). */
const showBox = (page, x0, y0, x1, y1) =>
  page.evaluate(([x0, y0, x1, y1]) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const z = Math.min(s.width / (x1 - x0), (s.height * 0.6) / (y1 - y0), 1.5);
    a.updateScene({ appState: { zoom: { value: z }, scrollX: -x0 + (s.width / z - (x1 - x0)) / 2, scrollY: -y0 + (s.height / z - (y1 - y0)) / 2 - (s.height * 0.1) / z } });
  }, [x0, y0, x1, y1]);

const said = (page) => page.getByTestId("board-walls-said");
const many = (page) => page.getByTestId("board-walls-many");

async function drag(app, page, a, b) {
  const p = await app.toPage(...a);
  const q = await app.toPage(...b);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 4 });
  await page.mouse.move(q.x, q.y, { steps: 4 });
  await page.mouse.up();
}
async function click(app, page, x, y, shift = false) {
  const p = await app.toPage(x, y);
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up("Shift");
}

/** A map half light parchment, half dark stone, for the kinds' legibility. */
async function twoTone(page, path) {
  await page.evaluate(async (path) => {
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 800;
    const g = c.getContext("2d");
    g.fillStyle = "#efe6cf";
    g.fillRect(0, 0, 500, 800);
    g.fillStyle = "#1d1c24";
    g.fillRect(500, 0, 500, 800);
    const blob = await new Promise((done) => c.toBlob(done, "image/png"));
    window.__harness.core.put(path, new Uint8Array(await blob.arrayBuffer()));
  }, path);
}

const desktop = (info) => !info.project.name.startsWith("phone") && !info.project.name.startsWith("tablet");

test("Meia parede: the second tool (key 2) draws as Desenhar does, each segment movement only; the tools' keys 1 to 5", async ({ app, page }, info) => {
  test.skip(!desktop(info), "the desktop's");
  await openBoard(app, [group(null)]);
  await app.railMode("walls");
  const layer = page.getByTestId("board-walls");
  // Its place: between Desenhar and Porta, named, its tip saying what it blocks.
  const order = await page.getByTestId("board-rail-sub").locator("[data-sub-item]").evaluateAll((bs) => bs.map((b) => b.dataset.testid));
  expect(order.slice(0, 5)).toEqual(["board-walls-mode-draw", "board-walls-mode-half", "board-walls-mode-door", "board-walls-mode-select", "board-walls-mode-toggle"]);
  const half = page.getByTestId("board-walls-mode-half");
  await expect(half).toHaveAccessibleName("Meia parede");
  await half.hover();
  await expect(page.getByTestId("bar-tip")).toContainText("bloqueia o movimento, não a visão nem a luz");
  await half.click();
  await expect(half).toHaveAttribute("aria-pressed", "true");
  await expect(layer).toHaveAttribute("data-mode", "half");
  await expect(page.locator(".board-edit-foot")).toContainText("meia parede");
  // A line of three points: two segments, both movement only.
  await click(app, page, 100, 400);
  await click(app, page, 300, 400);
  await expect(said(page)).toHaveText("Meia parede acrescentada.");
  await click(app, page, 300, 600);
  await page.getByTestId("board-walls-finish").click();
  await bySave(async () => (await wallsOf(app))?.segments?.map((s) => s.blocks)).toEqual(["move", "move"]);
  // Desenhar's are full walls still; the keys choose the tools, said.
  await layer.focus();
  await page.keyboard.press("1");
  await expect(layer).toHaveAttribute("data-mode", "draw");
  await expect(page.getByTestId("board-walls-mode-draw")).toHaveAttribute("aria-pressed", "true");
  await expect(said(page)).toHaveText("Desenhar");
  await click(app, page, 500, 400);
  await click(app, page, 600, 400);
  await page.keyboard.press("Escape");
  await bySave(async () => (await wallsOf(app)).segments.map((s) => s.blocks ?? "sight+light")).toEqual(["move", "move", "sight+light"]);
  for (const [k, m] of [["3", "door"], ["4", "select"], ["5", "toggle"], ["2", "half"]]) {
    await page.keyboard.press(k);
    await expect(layer).toHaveAttribute("data-mode", m);
  }
  // Picked, a half wall says its kind.
  await page.keyboard.press("4");
  await click(app, page, 200, 400);
  await expect(page.getByTestId("board-walls-picked")).toHaveAccessibleName(/Só movimento \(meia parede\)/);
});

test("Selecionar picks many: a box, Shift and a click, Shift and Enter; Bloqueia for all in one undo step; Apagar all; Esc lets go", async ({ app, page }, info) => {
  test.skip(!desktop(info), "the desktop's");
  await openBoard(app, [group(ROW)]);
  await app.railMode("walls");
  const layer = page.getByTestId("board-walls");
  await page.getByTestId("board-walls-mode-select").click();
  await expect(page.locator(".board-edit-foot")).toContainText("arraste no vazio para escolher várias");
  // A box from empty ground over the row: the three walls and the door.
  await drag(app, page, [20, 240], [420, 330]);
  await expect(many(page)).toHaveAttribute("data-count", "4");
  await expect(page.getByTestId("board-walls-many-count")).toHaveText("4 escolhidas");
  await expect(many(page)).toHaveAccessibleName("4 escolhidas: 3 paredes, 1 porta");
  await expect(said(page)).toHaveText("4 escolhidas: 3 paredes, 1 porta.");
  await expect(many(page)).toContainText("A porta não muda");
  const kind = page.getByTestId("board-walls-many-kind");
  await expect(kind).toHaveAttribute("data-mixed", "");
  await expect(kind).toHaveValue("");
  await expect(kind.locator("option:checked")).toHaveText("Misto");
  // Single-segment options only for one.
  await expect(page.getByTestId("board-walls-isdoor")).toHaveCount(0);
  await expect(page.getByTestId("board-walls-picked")).toHaveCount(0);
  if (OUT) await page.screenshot({ path: `${OUT}/walls-many-desktop-light.png` });
  // Shift and a click: the far wall (clear of the balloon) added, the door taken out.
  await click(app, page, 600, 800, true);
  await expect(many(page)).toHaveAttribute("data-count", "5");
  await click(app, page, 350, 300, true);
  await expect(many(page)).toHaveAttribute("data-count", "4");
  await expect(many(page)).not.toContainText("porta não muda");
  // Bloqueia for all: one write, the door (out of the set) untouched.
  const before = await kinds(app);
  expect(before).toEqual({ p1: "sight+light", p2: "move", p3: "sight+light", d1: "door", p9: "sight+light" });
  await kind.selectOption("move");
  await bySave(() => kinds(app)).toEqual({ p1: "move", p2: "move", p3: "move", d1: "door", p9: "move" });
  await expect(said(page)).toHaveText("4 paredes alteradas.");
  await expect(kind).toHaveValue("move");
  await expect(kind).not.toHaveAttribute("data-mixed", "");
  // One ⌘Z takes the whole change back.
  await layer.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(() => kinds(app)).toEqual(before);
  await expect(kind).toHaveAttribute("data-mixed", "");
  // Esc lets go.
  await layer.focus();
  await page.keyboard.press("Escape");
  await expect(many(page)).toHaveCount(0);
  await expect(said(page)).toHaveText("Escolha solta.");
  // The keyboard: the crosshair on p2 (Desenhar's hover leaves it there), p1 picked, Shift and Enter adds p2.
  await page.keyboard.press("1");
  const c = await app.toPage(150, 300);
  await page.mouse.move(c.x, c.y);
  await page.keyboard.press("4");
  await click(app, page, 50, 300);
  await expect(page.getByTestId("board-walls-picked")).toHaveAttribute("data-picked", "p1");
  await layer.focus();
  await page.keyboard.press("Shift+Enter");
  await expect(many(page)).toHaveAttribute("data-count", "2");
  await page.keyboard.press("Shift+Enter");
  await expect(many(page)).toHaveCount(0);
  await expect(page.getByTestId("board-walls-picked")).toHaveAttribute("data-picked", "p1");
  // A box with Shift adds to what is picked; Apagar deletes them all, one undo step back.
  await page.keyboard.down("Shift");
  await drag(app, page, [120, 240], [420, 330]);
  await page.keyboard.up("Shift");
  await expect(many(page)).toHaveAttribute("data-count", "4");
  await expect(page.getByTestId("board-walls-many-delete")).toHaveAccessibleName("Apagar as 4 escolhidas");
  await page.getByTestId("board-walls-many-delete").click();
  await bySave(async () => (await wallsOf(app)).segments.map((s) => s.id)).toEqual(["p9"]);
  await expect(said(page)).toHaveText("4 apagadas.");
  await expect(many(page)).toHaveCount(0);
  await layer.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(async () => (await wallsOf(app)).segments.map((s) => s.id)).toEqual(["p1", "p2", "p3", "d1", "p9"]);
  // Delete by key: a box again, then Delete.
  await drag(app, page, [20, 240], [180, 330]);
  await expect(many(page)).toHaveAttribute("data-count", "2");
  await layer.focus();
  await page.keyboard.press("Delete");
  await bySave(async () => (await wallsOf(app)).segments.map((s) => s.id)).toEqual(["p3", "d1", "p9"]);
});

test("a box of doors only offers no Bloqueia, and a press on empty ground lets go", async ({ app, page }, info) => {
  test.skip(!desktop(info), "the desktop's");
  const doors = { version: 1, segments: [{ id: "d1", line: [0, 300, 100, 300], door: {} }, { id: "d2", line: [100, 300, 200, 300], door: { locked: true } }] };
  await openBoard(app, [group(doors)]);
  await app.railMode("walls");
  await page.getByTestId("board-walls-mode-select").click();
  await drag(app, page, [-30, 240], [220, 330]);
  await expect(many(page)).toHaveAttribute("data-count", "2");
  await expect(page.getByTestId("board-walls-many-kind")).toHaveCount(0);
  await expect(many(page)).toContainText("Só portas");
  await click(app, page, 400, 600);
  await expect(many(page)).toHaveCount(0);
});

for (const scheme of ["light", "dark"]) {
  test(`the four kinds told apart over a light and a dark map, in the editor and outside it (${scheme})`, async ({ app, page }, info) => {
    test.skip(!desktop(info), "the desktop's");
    await page.emulateMedia({ colorScheme: scheme });
    await app.open("?vault=empty");
    await twoTone(page, "mapa.png");
    const segs = ["sight+light", "move", "sight", "light"].flatMap((b, i) => [
      { id: `a${i}`, line: [100, 150 + i * 100, 450, 150 + i * 100], ...(b === "sight+light" ? {} : { blocks: b }) },
      { id: `b${i}`, line: [550, 150 + i * 100, 900, 150 + i * 100], ...(b === "sight+light" ? {} : { blocks: b }) },
    ]);
    const nodes = [group({ version: 1, segments: segs }, "mapa"), { id: "mapa", type: "file", file: "mapa.png", x: 0, y: 0, width: 1000, height: 800 }];
    await app.writeOutside(PATH, layout({ nodes, edges: [] }));
    await app.folderChanged([PATH, "mapa.png"], true);
    await app.quickOpen("Cena");
    await app.boardReady();
    await app.settledView();
    await showBox(page, 0, 0, 1000, 800);
    await app.railMode("walls");
    await page.getByTestId("board-walls-mode-select").click();
    // Drawn by the editor (the patterns themselves: test/walls.test.mjs).
    await expect(page.locator("canvas[data-walls-ms]")).toHaveCount(1);
    if (OUT) await page.screenshot({ path: `${OUT}/walls-kinds-editor-${scheme}.png` });
    await drag(app, page, [80, 120], [470, 270]);
    await expect(many(page)).toHaveAttribute("data-count", "2");
    if (OUT) await page.screenshot({ path: `${OUT}/walls-many-${scheme}.png` });
    // Outside the editor (Tokens), the game master's thin lines in the same patterns.
    await app.railMode("tokens");
    if (OUT) await page.screenshot({ path: `${OUT}/walls-kinds-seen-${scheme}.png` });
  });
}

for (const w of [320, 360, 390]) {
  test.describe(`a phone ${w} px wide`, () => {
    test.use({ viewport: { width: w, height: 844 }, hasTouch: true });
    test(`the walls' five tools in one row at ${w} px, whole; one finger drags a box that picks @layout`, async ({ app, page }, info) => {
      await openBoard(app, [group(ROW)]);
      await app.railMode("walls");
      const sub = page.getByTestId("board-rail-sub");
      await expect(sub).toBeVisible();
      const s = await sub.boundingBox();
      const vw = page.viewportSize().width;
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + s.width).toBeLessThanOrEqual(vw);
      expect(await sub.locator(".board-sub-col").evaluate((c) => c.scrollWidth <= c.clientWidth + 1 && c.scrollHeight <= c.clientHeight + 1), "nothing cut").toBe(true);
      const ids = ["draw", "half", "door", "select", "toggle"];
      const boxes = [];
      for (const id of ids) boxes.push(await page.getByTestId(`board-walls-mode-${id}`).boundingBox());
      for (const [i, t] of boxes.entries()) {
        expect(t.x, `${ids[i]} inside the row`).toBeGreaterThanOrEqual(s.x - 0.5);
        expect(t.x + t.width, `${ids[i]} inside the row`).toBeLessThanOrEqual(s.x + s.width + 0.5);
        expect(Math.round(t.height)).toBeGreaterThanOrEqual(44);
        expect(Math.round(t.width)).toBeGreaterThanOrEqual(vw >= 390 ? 44 : 32);
        if (i) expect(t.x, `${ids[i]} over the one before`).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 0.5);
      }
      const rail = await page.getByTestId("board-rail").boundingBox();
      expect(s.y + s.height, "the row above the bar of modes").toBeLessThanOrEqual(rail.y + 1);
      await page.getByTestId("board-walls-mode-half").tap();
      await expect(page.getByTestId("board-walls")).toHaveAttribute("data-mode", "half");
      await expect(page.locator(".board-edit-foot")).toContainText("Toque para pôr o primeiro ponto da meia parede");
      if (OUT) await page.screenshot({ path: `${OUT}/walls-phone-${w}-${info.project.name}.png` });
      // One finger drags a box (Playwright moves a finger only in Chromium).
      if (!info.project.name.includes("chromium")) return;
      await page.getByTestId("board-walls-mode-select").tap();
      await showBox(page, -20, 200, 440, 360);
      const a = await app.toPage(-10, 230);
      const b = await app.toPage(430, 340);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x, y: a.y }] });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(many(page)).toHaveAttribute("data-count", "4");
      const m = await many(page).boundingBox();
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x + m.width).toBeLessThanOrEqual(vw);
      const del = await page.getByTestId("board-walls-many-delete").boundingBox();
      expect(Math.min(del.width, del.height)).toBeGreaterThanOrEqual(44);
      if (OUT) await page.screenshot({ path: `${OUT}/walls-phone-many-${w}-${info.project.name}.png` });
    });
  });
}
