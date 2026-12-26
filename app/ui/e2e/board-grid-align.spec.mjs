// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid aligner and the map that moves with its scene (the maintainer's
// decisions of 2026-11-19, A1–A13, and "TEM QUE TER RESPONSIVIDADE"). The
// PAINTED pixels are read: with the strip open the map is at full opacity,
// never dimmed, and the two-tone aligning ink lies on the map's own lines
// once the guess is laid (the name says 70px, the picture's analysis finds
// the place); a nudge moves it and writes nothing; Esc leaves the file as
// it was; Pronto writes once and one ⌘Z takes it back. Then a map card
// resized by its handle: the grid's lines drawn after it still lie on the
// map's lines, the anchor follows (no "realinhar"), the card in the scene
// moves with it and the frame grows. And the strip on a phone is a bottom
// sheet of at most a third of the height that never covers the map's
// middle, with 44 px targets, in the same order as on a computer.
// Shots to e2e/results/grid-align when run in Docker.

import { existsSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures.mjs";

const OUT = existsSync("/out/e2e") ? "/out/e2e/grid-align" : null;
const FLOOR = [200, 190, 170];
const CELL = 70;
// The map's lines: 2 px wide, their middles at 13 + 70k across and 31 + 70k down.
const LX = 13;
const LY = 31;
const W = 1400;
const H = 1000;
const UNDO = process.platform === "darwin" ? "Meta+z" : "Control+z";

/** The board file as Obsidian lays it out (a file laid out otherwise asks,
 *  at the first write, to be written whole in Obsidian's layout). */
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

const MAP = { id: "mapa", type: "file", file: "Cripta 70px.png", x: 0, y: 0, width: W, height: H };
const NOTE = { id: "nota", type: "text", text: "Altar", x: 433, y: 381, width: 120, height: 60 };

async function openBoard(app, page, scene) {
  await app.open("");
  await page.evaluate(
    async ({ w, h, cell, floor }) => {
      const c = new OffscreenCanvas(w, h);
      const g = c.getContext("2d");
      g.fillStyle = `rgb(${floor.join(",")})`;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgb(40,40,40)";
      for (let x = 12; x < w; x += cell) g.fillRect(x, 0, 2, h);
      for (let y = 30; y < h; y += cell) g.fillRect(0, y, w, 2);
      window.__harness.core.put("Cripta 70px.png", new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
    },
    { w: W, h: H, cell: CELL, floor: FLOOR },
  );
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: W, height: H, verso: { scene } };
  await app.writeOutside("Masmorra.canvas", layout({ nodes: [group, MAP, NOTE], edges: [] }));
  await app.folderChanged(["Masmorra.canvas", "Cripta 70px.png"], true);
  await app.quickOpen("Masmorra");
  await app.boardReady();
}

const sceneNow = async (app) => JSON.parse(await app.file("Masmorra.canvas")).nodes.find((n) => n.id === "cena").verso.scene;
const nodeNow = async (app, id) => JSON.parse(await app.file("Masmorra.canvas")).nodes.find((n) => n.id === id);

/** The view put at `zoom` with the board point (x, y) at the view's middle. */
async function look(app, page, zoom, x, y) {
  await page.evaluate(([z, bx, by]) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / 2 / z - bx, scrollY: s.height / 2 / z - by } });
  }, [zoom, x, y]);
  await page.waitForTimeout(400);
}

/** The page's painted pixels at `points` (page coordinates), from one shot. */
async function pixels(page, points) {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const k = bmp.width / window.innerWidth;
      return points.map(([x, y]) => Array.from(g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data.slice(0, 3)));
    },
    { png, points },
  );
}

const white = (p) => p[0] > 215 && p[1] > 215 && p[2] > 215;
const red = (p) => p[0] > 190 && p[1] < 90 && p[2] < 90;
const near = (p, q, d) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < d;

/** Page points down a column of the map, inside one row of cells (between
 *  two horizontal lines), at board x `bx`, three columns of device pixels wide. */
async function column(app, bx, by0, by1, k = 1) {
  const pts = [];
  const a = await app.toPage(bx, by0);
  const b = await app.toPage(bx, by1);
  for (let y = a.y; y <= b.y; y += 1) for (const dx of [-1, 0, 1]) pts.push([Math.round(a.x) + dx, y]);
  return pts;
}

/** The map's line nearest the board point `x` (across) and the row of cells below the one nearest `y`. */
const lineNear = (x, cell = CELL, o = LX) => o + cell * Math.round((x - o) / cell);

/** Grade…: the scene chip's (ADR 0124 R3). */
async function grade(page) {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
}

/** Alinhar's tools, unfolded: a grid that already lies on its map opens
 *  them folded (2026-11-26); `folded` says which it expects first. */
async function unfold(page, folded) {
  const fold = page.getByTestId("board-grid-tools");
  await expect(fold).toHaveAttribute("aria-expanded", folded ? "false" : "true");
  if (folded) await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
}

const DEFAULT = { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };

// The real-app retest of 2026-11-22, N3: in the Mac app the whole mode rail
// was gone after the aligner closed (Pronto or Cancelar) until another tab
// was shown — WebKit did not draw again what `:has(> .board-grid-align)` had
// hidden once the aligner left. The board says it is aligning by its own
// class, put on and taken off with the aligner.
test("the mode rail is hidden while the aligner is open and back once it closes, by Cancelar and by Pronto", async ({ app, page }) => {
  await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
  const rail = page.getByTestId("board-rail");
  await expect(rail).toBeVisible();
  for (const close of ["board-grid-cancel", "board-grid-done"]) {
    await grade(page);
    await expect(page.getByTestId("board-grid-strip")).toBeVisible();
    await expect(page.locator(".excalidraw.is-aligning")).toHaveCount(1);
    await expect(rail).toBeHidden();
    await page.getByTestId(close).click();
    await expect(page.getByTestId("board-grid-strip")).toBeHidden();
    await expect(page.locator(".excalidraw.is-aligning")).toHaveCount(0);
    await expect(rail).toBeVisible();
  }
});

test.describe("the grid aligner over the map @layout", () => {
  // Seen in a slow Safari on 2026-12-25: the count of the map's lines came as
  // "Mais da cena…" was being pressed, pushed it down a line, and the press
  // fell beside it.
  test("the count of the map's lines comes without moving the buttons under it", async ({ app, page }) => {
    await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
    await page.evaluate(() => {
      const seen = (window.__foot = []);
      const look = () => {
        const more = document.querySelector('[data-testid="board-grid-more"]');
        const line = document.querySelector(".board-grid-hits");
        if (more) seen.push({ counted: !!line && !line.classList.contains("is-waiting"), top: more.getBoundingClientRect().top, held: !!line });
        requestAnimationFrame(look);
      };
      look();
    });
    await grade(page);
    await unfold(page, true);
    await expect(page.getByTestId("board-grid-hits")).toBeVisible({ timeout: 15000 });
    const foot = await page.evaluate(() => window.__foot);
    const at = foot.findIndex((f) => f.counted);
    expect(at).toBeGreaterThan(0);
    expect(foot[at - 1]).toEqual({ counted: false, held: true, top: foot[at].top });
  });

  test("the guess laid on the map's lines, the map never dimmed; a nudge writes nothing, Esc keeps the file, Pronto writes once and one ⌘Z takes it back", async ({ app, page }, info) => {
    // Every act of the panel in one go: over a minute in a Safari on a busy machine.
    test.slow();
    await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
    const before = await app.file("Masmorra.canvas");
    await grade(page);
    const strip = page.getByTestId("board-grid-strip");
    await expect(strip).toBeVisible();
    await expect(page.getByTestId("board-scene-dialog")).toHaveCount(0);
    // The grid lies on its map as it was aligned (its anchor): Alinhar folded.
    await unfold(page, true);
    // The picture's analysis, asked (a phone runs it only when asked).
    await page.getByTestId("board-grid-detect").click();
    await expect(page.getByTestId("board-grid-said")).toContainText(/imagem|picture/, { timeout: 15000 });
    const cell = page.getByTestId("board-grid-cell");
    await expect.poll(async () => Number(await cell.inputValue())).toBeCloseTo(70, 0);
    // The live count of the map's lines it lies on.
    await expect(page.getByTestId("board-grid-hits")).toBeVisible();
    // The map's middle at a zoom of 1; on a phone, above the sheet.
    const v0 = await app.view();
    const midY = (await app.isPhone()) ? (v0.height * 0.66) / 2 : v0.height / 2;
    await page.evaluate(([bx, by, my]) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - bx, scrollY: my - by } });
    }, [700, 500, midY]);
    await page.waitForTimeout(400);
    const x = lineNear(700);
    const y0 = LY + CELL * Math.round((500 - LY) / CELL) + 10;
    const y1 = y0 + CELL - 20;
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      const p = await app.toPage(x - 160, y0 - 110);
      await page.screenshot({ path: `${OUT}/${info.project.name}-aligning.png`, clip: { x: Math.max(0, p.x), y: Math.max(0, p.y), width: 320, height: 240 } });
      await page.screenshot({ path: `${OUT}/${info.project.name}-strip.png` });
    }
    const [onLine, offLine, floor] = await Promise.all([column(app, x, y0, y1), column(app, x + CELL / 2, y0, y1), app.toPage(x - CELL / 2, y0 + 20)]);
    const px = await pixels(page, [...onLine, ...offLine, [floor.x, floor.y]]);
    const a = px.slice(0, onLine.length);
    const b = px.slice(onLine.length, onLine.length + offLine.length);
    const f = px[px.length - 1];
    // The ink on the map's line: its white dashes there.
    expect(a.filter(white).length, `white dashes of the ink on the map's line at x=${x}`).toBeGreaterThan(5);
    // Half a cell off: no ink, the map's own floor.
    expect(b.filter(white).length, "no ink half a cell off the line").toBe(0);
    // The map at full opacity: the floor's own colour.
    expect(near(f, FLOOR, 8), `the floor ${f} not dimmed (${FLOOR})`).toBe(true);

    // A nudge of 10 px: the ink leaves the line, and lies 10 px to its
    // right; nothing written. Read once the nudge is painted: a single shot
    // right after the key could come before the frame that draws it (WebKit
    // under the full battery's load showed the ink still on the line).
    await page.getByTestId("board-grid-align").focus();
    const nudged = await column(app, x + 10, y0, y1);
    await page.keyboard.press("Shift+ArrowRight");
    await expect
      .poll(async () => {
        const px = await pixels(page, [...onLine, ...nudged]);
        return [px.slice(0, onLine.length).filter(white).length, px.slice(onLine.length).filter(white).length > 5];
      }, { message: "the ink moved off the line, onto the line 10 px right of it" })
      .toEqual([0, true]);
    await page.waitForTimeout(600);
    expect(await app.file("Masmorra.canvas")).toBe(before);
    // Esc: the grid as it was, the file untouched.
    await page.keyboard.press("Escape");
    await expect(strip).toBeHidden();
    await page.waitForTimeout(600);
    expect(await app.file("Masmorra.canvas")).toBe(before);

    // Again, and Pronto: one write.
    await grade(page);
    await unfold(page, true);
    await page.getByTestId("board-grid-detect").click();
    await expect.poll(async () => Number(await cell.inputValue()), { timeout: 15000 }).toBeCloseTo(70, 0);
    await page.getByTestId("board-grid-done").click();
    await expect(strip).toBeHidden();
    await expect.poll(async () => (await sceneNow(app)).grid.size, { timeout: 8000 }).toBeCloseTo(70, 1);
    const g = (await sceneNow(app)).grid;
    expect(((g.origin[0] % CELL) + CELL) % CELL).toBeCloseTo(LX, 0);
    expect(((g.origin[1] % CELL) + CELL) % CELL).toBeCloseTo(LY, 0);
    // One ⌘Z: the grid as it was before the aligner.
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(UNDO);
    await expect.poll(async () => (await sceneNow(app)).grid.size, { timeout: 8000 }).toBe(50);
  });

  test("the arrows on the focused Opacidade slider move the slider, never the grid (F5)", async ({ app, page }) => {
    await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
    // The grid as the aligner leaves it with no key pressed (its own guess, if any).
    const strip = page.getByTestId("board-grid-strip");
    await grade(page);
    await expect(strip).toBeVisible();
    await page.getByTestId("board-grid-opacity").focus();
    await page.keyboard.press("Enter");
    await expect(strip).toBeHidden();
    await page.waitForTimeout(600);
    const g0 = (await sceneNow(app)).grid;
    await grade(page);
    await expect(strip).toBeVisible();
    const slider = page.getByTestId("board-grid-opacity");
    await slider.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowDown");
    // Four steps of 0.05 down.
    await expect.poll(async () => Number(await slider.inputValue())).toBeCloseTo(g0.opacity - 0.2, 2);
    await expect(slider).toBeFocused();
    // Pronto: the grid where it was, the opacity the slider's.
    await page.getByTestId("board-grid-done").click();
    await expect(strip).toBeHidden();
    await expect.poll(async () => (await sceneNow(app)).grid.opacity, { timeout: 8000 }).toBeCloseTo(g0.opacity - 0.2, 2);
    const g = (await sceneNow(app)).grid;
    expect(g.origin).toEqual(g0.origin);
    expect(g.size).toBe(g0.size);
    expect(g.angle ?? 0).toBe(g0.angle ?? 0);
  });

  // A1 against Travar, settled on 2026-11-20 (ADR 0124 fork 1): the map
  // is resized once its scene's map is unlocked (mapLock.ts).
  test("the map card resized by its handle once unlocked: the grid follows on the map's lines, the anchor too, the scene's card moves, the frame grows", async ({ app, page }, info) => {
    const grid = { ...DEFAULT, size: CELL, origin: [LX, LY], color: "#ff0000", opacity: 1, width: 1 };
    await openBoard(app, page, { version: 1, grid, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] }, mapLock: "off" });
    const v = await app.view();
    // All of the map and room to grow it, in view.
    const z = Math.min(v.width / (W * 1.7), v.height / (H * 1.9));
    await look(app, page, z, W * 0.75, H * 0.75);
    // In Desenho (ADR 0124), selected by a click on the map (off the note),
    // its south-east handle dragged out by half its size.
    await app.railMode("draw");
    const inside = await app.toPage(120, 120);
    await page.mouse.click(inside.x, inside.y);
    await expect.poll(() => page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual(["mapa"]);
    const corner = await app.toPage(W, H);
    await page.mouse.move(corner.x + 6, corner.y + 6);
    await page.mouse.down();
    await page.mouse.move(corner.x + 6 + W * 0.5 * z, corner.y + 6 + H * 0.5 * z, { steps: 12 });
    await page.mouse.up();
    // The map at about 1.5 times; the grid scaled with it, the anchor its new box.
    await expect.poll(async () => (await nodeNow(app, "mapa"))?.width ?? 0, { timeout: 8000 }).toBeGreaterThan(W * 1.3);
    const map = await nodeNow(app, "mapa");
    const k = map.width / W;
    const ky = map.height / H;
    await expect.poll(async () => (await sceneNow(app)).anchor.box[2], { timeout: 8000 }).toBeCloseTo(map.width, 0);
    const sc = await sceneNow(app);
    expect(sc.grid.size).toBeCloseTo(CELL * k, 1);
    expect(sc.grid.sizeY ?? sc.grid.size).toBeCloseTo(CELL * ky, 1);
    // No "realinhar": the scene lies as aligned.
    await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
    // The frame grew to hold the map; the note card moved with it.
    const frame = await nodeNow(app, "cena");
    expect(frame.width).toBeGreaterThanOrEqual(map.width - 0.5);
    expect(frame.height).toBeGreaterThanOrEqual(map.height - 0.5);
    const note = await nodeNow(app, "nota");
    expect(note.x + note.width / 2).toBeCloseTo((NOTE.x + NOTE.width / 2) * k, -1);
    // The PAINTED grid after the resize lies on the map's lines.
    await look(app, page, 1, 700 * k, 500 * ky);
    const x = LX * k + CELL * k * Math.round((700 * k - LX * k) / (CELL * k));
    const row = LY * ky + CELL * ky * Math.round((500 * ky - LY * ky) / (CELL * ky));
    const y0 = row + 12;
    const y1 = row + CELL * ky - 12;
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      const p = await app.toPage(x - 160, y0 - 110);
      await page.screenshot({ path: `${OUT}/${info.project.name}-resized.png`, clip: { x: Math.max(0, p.x), y: Math.max(0, p.y), width: 320, height: 240 } });
    }
    const [on, off] = await Promise.all([column(app, x, y0, y1), column(app, x + (CELL * k) / 2, y0, y1)]);
    const px = await pixels(page, [...on, ...off]);
    expect(px.slice(0, on.length).filter(red).length, `the grid's red line on the map's line at x=${x.toFixed(1)}`).toBeGreaterThan(10);
    expect(px.slice(on.length).filter(red).length, "no grid half a cell off").toBe(0);
    // One ⌘Z: the map, its grid and the card back as they were.
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(UNDO);
    await expect.poll(async () => (await nodeNow(app, "mapa")).width, { timeout: 8000 }).toBe(W);
    expect((await sceneNow(app)).grid.size).toBe(CELL);
    expect((await nodeNow(app, "nota")).x).toBe(NOTE.x);
  });

  // The redesign of 2026-11-26 ("essa tela tá ruim demais"): a map whose
  // grid came with it (Watabou, Universal VTT: the grid and its anchor
  // written together) needs only its scale. Alinhar opens folded to one
  // line that says the grid; a drag on the map then moves the view, never
  // the grid; Escala writes what a cell is worth, the same value Mais da
  // cena… shows. On a phone the sheet never covers the map's middle, at 390
  // and at 320 wide, in light and in dark.
  test("a grid that came with its map opens on its scale: Alinhar folded, a drag moves the view not the grid, Escala writes the scene's distance and unit", async ({ app, page }, info) => {
    const grid = { ...DEFAULT, size: CELL, origin: [LX, LY] };
    await openBoard(app, page, { version: 1, grid, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
    await grade(page);
    const strip = page.getByTestId("board-grid-strip");
    await expect(strip).toBeVisible();
    const fold = page.getByTestId("board-grid-tools");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("board-grid-summary")).toContainText(/Quadrada, célula de 70 px, giro 0°|Square, cell of 70 px, turned 0°/);
    await expect(page.getByTestId("board-grid-detect")).toHaveCount(0);
    await expect(page.getByTestId("board-grid-handle-move")).toHaveCount(0);
    // No unexplained numbers: what the strip says is in words.
    await expect(strip).not.toContainText(/\d+\/\d+/);
    // A drag on the map (off the strip) moves the view; the grid stays.
    const v0 = await app.view();
    const sb = await strip.boundingBox();
    const from = (await app.isPhone()) ? { x: v0.left + v0.width / 2, y: sb.y - 80 } : { x: v0.left + v0.width / 4, y: sb.y + 120 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await app.view()).scrollX).not.toBe(v0.scrollX);
    // Escala: 3 m a cell, typed.
    const distance = page.getByTestId("board-grid-distance");
    await expect(distance).toHaveValue("1,5"); // as Portuguese writes it (2026-12-22)
    await distance.fill("3");
    await expect(page.getByTestId("board-grid-unit")).toHaveValue("m");
    await page.getByTestId("board-grid-diagonals").selectOption("euclid");
    const shots = async (tag) => {
      if (!OUT) return;
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/${info.project.name}-${tag}.png` });
    };
    await shots("folded-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await shots("folded-dark");
    await unfold(page, true);
    await shots("open-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await shots("open-light");
    if (await app.isPhone()) {
      // At 320 wide: nothing past the window's edge, the map's middle above the sheet.
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.waitForTimeout(400);
        const b = await strip.boundingBox();
        expect(b.x).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.width).toBeLessThanOrEqual(width + 0.5);
        expect(await strip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        const v = await app.view();
        expect(b.height).toBeLessThanOrEqual(v.height * 0.34 + 2);
        for (const id of ["board-grid-done", "board-grid-cancel", "board-grid-more", "board-grid-tools"]) {
          const t = await page.getByTestId(id).boundingBox();
          expect(t.x + t.width, `${id} inside ${width}`).toBeLessThanOrEqual(width + 0.5);
          expect(Math.min(t.width, t.height), `${id} a 44 px target at ${width}`).toBeGreaterThanOrEqual(43.5);
          // The foot stays in the sheet's view.
          expect(t.y + t.height).toBeLessThanOrEqual(b.y + b.height + 0.5);
        }
        await shots(`open-${width}`);
      }
    }
    // Pronto: one write with the scale; the grid where it was.
    await page.getByTestId("board-grid-done").click();
    await expect(strip).toBeHidden();
    await expect.poll(async () => (await sceneNow(app)).grid.distance, { timeout: 8000 }).toBe(3);
    const g = (await sceneNow(app)).grid;
    expect(g).toMatchObject({ unit: "m", diagonals: "euclid", size: CELL, origin: [LX, LY] });
    // The same value in Mais da cena…: one store.
    await grade(page);
    await page.getByTestId("board-grid-more").click();
    const dialog = page.getByTestId("board-scene-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel(/Cada célula vale|Each cell is/)).toHaveValue("3");
  });

  test("the panel on every size: a narrow column at the right, or a phone's sheet of at most a third that never covers the map's middle; 44 px targets; the same order", async ({ app, page }, info) => {
    await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
    await grade(page);
    const strip = page.getByTestId("board-grid-strip");
    await expect(strip).toBeVisible();
    await unfold(page, true);
    await page.waitForTimeout(500);
    const vp = page.viewportSize();
    const box = await strip.boundingBox();
    // Never wider than the window: no sideways scroll.
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
    const order = await strip.locator("[data-testid]").evaluateAll((els) => els.map((e) => e.dataset.testid).filter((t) => /^board-grid-(tools|type|cell$|smaller|bigger|linked|angle|left|right|detect|measure$|corners|distance|unit|diagonals|look$|width|color|opacity|more|cancel|done)/.test(t)));
    // Alinhar, Escala, Aparência; then the foot.
    expect(order).toEqual([
      "board-grid-tools", "board-grid-type-square", "board-grid-type-hex-pointy", "board-grid-type-hex-flat", "board-grid-type-none",
      "board-grid-smaller", "board-grid-cell", "board-grid-bigger", "board-grid-linked", "board-grid-angle", "board-grid-left", "board-grid-right",
      "board-grid-detect", "board-grid-measure", "board-grid-corners",
      "board-grid-distance", "board-grid-unit", "board-grid-diagonals",
      "board-grid-width-1", "board-grid-width-2", "board-grid-width-3", "board-grid-color", "board-grid-opacity", "board-grid-look",
      "board-grid-more", "board-grid-cancel", "board-grid-done",
    ]);
    // Each group has its title in view.
    for (const [sec, title] of [["align", /Alinhar|Align/], ["scale", /Escala|Scale/], ["look", /Aparência|Look/]]) await expect(page.getByTestId(`board-grid-sec-${sec}`).locator("h3")).toHaveText(title);
    const phone = await app.isPhone();
    if (phone) {
      // A bottom sheet of at most a third of the height.
      const v = await app.view();
      expect(box.y + box.height).toBeGreaterThan(v.top + v.height - 4);
      expect(box.height).toBeLessThanOrEqual(v.height * 0.34 + 2);
      // The map's middle above it.
      const mid = await app.toPage(W / 2, H / 2);
      expect(mid.y).toBeLessThan(box.y);
      // 44 px targets.
      for (const id of ["board-grid-done", "board-grid-detect", "board-grid-smaller", "board-grid-handle-move", "board-grid-tools", "board-grid-distance", "board-grid-unit", "board-grid-width-1", "board-grid-opacity"]) {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        const b = await page.getByTestId(id).boundingBox();
        expect(Math.min(b.width, b.height), `${id} a 44 px target`).toBeGreaterThanOrEqual(43.5);
      }
    } else {
      // Under the scene's bar (in the tab's header row since 2026-11-20), not over the map's middle.
      const bar = await page.getByTestId("board-scene-bar").boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
      // A narrow panel at the right (2026-12-22), whole in view, the map's middle and both handles clear of it.
      const v = await app.view();
      const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      expect(box.width).toBeLessThan((340 * rem) / 15);
      expect(box.x + box.width).toBeGreaterThan(v.left + v.width - 20);
      expect(box.y + box.height).toBeLessThanOrEqual(v.top + v.height);
      for (const at of [await app.toPage(W / 2, H / 2), await page.getByTestId("board-grid-handle-move").boundingBox(), await page.getByTestId("board-grid-handle-size").boundingBox()]) expect(at.x + (at.width ?? 0)).toBeLessThan(box.x);
      const done = await page.getByTestId("board-grid-done").boundingBox();
      expect(done.y + done.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
    }
    // Its fields are the app's own, not the drawing library's: one line round each, the same.
    const lines = await strip.locator("input:not([type=range]), select").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).borderTopColor))]);
    expect(lines).toHaveLength(1);
    // What does not serve has a line of its own; left, the value before is back.
    const cell = page.getByTestId("board-grid-cell");
    await cell.fill("0");
    await expect(cell).toHaveAttribute("aria-invalid", "true");
    expect(await cell.evaluate((e) => getComputedStyle(e).borderTopColor)).not.toBe(lines[0]);
    await cell.blur();
    await expect(cell).not.toHaveAttribute("aria-invalid", "true");
    // No button reaches past the panel's padding: a word is whole ("Esticar"), the cell one number or two.
    for (const pressed of ["false", "true"]) {
      const linked = page.getByTestId("board-grid-linked");
      if ((await linked.getAttribute("aria-pressed")) !== pressed) await linked.click();
      await expect(linked).toHaveAttribute("aria-pressed", pressed);
      const past = await strip.evaluate((el) => {
        const edge = el.getBoundingClientRect().left + el.clientLeft + el.clientWidth;
        return [...el.querySelectorAll("button, input, select")].filter((b) => b.getBoundingClientRect().right > edge - 4 || b.scrollWidth - b.clientWidth > 1).map((b) => b.dataset.testid ?? b.textContent);
      });
      expect(past).toEqual([]);
      if (process.env.SHOTS) await strip.screenshot({ path: `${process.env.SHOTS}/grid-strip-${info.project.name}-${pressed}.png` });
    }
    await page.getByTestId("board-grid-linked").click();
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/${info.project.name}-sizes.png` });
    }
    // Cantos: four corners shown when asked, none by default (A6).
    await expect(page.getByTestId("board-grid-corner-row")).toHaveCount(0);
    await page.getByTestId("board-grid-corners").click();
    await expect(page.getByTestId("board-grid-corner-row").locator("figure")).toHaveCount(4);
    if (OUT) await page.screenshot({ path: `${OUT}/${info.project.name}-corners.png` });
    await page.getByTestId("board-grid-cancel").click();
    await expect(strip).toBeHidden();
  });
});

// The VTT review of 2026-12-22, the small ones of the aligner: what it says
// and offers is what there is to do now, and a number that does not serve is
// said, never put right in silence.
test("the aligner offers what there is: no grid to drag under Sem grade, no picture to read in a scene drawn with none, and the next step after each click of a measure", async ({ app, page }) => {
  await openBoard(app, page, { version: 1, grid: DEFAULT, map: "mapa", anchor: { size: [W, H], box: [0, 0, W, H] } });
  await grade(page);
  await unfold(page, true);
  const said = page.getByTestId("board-grid-said");
  await page.getByTestId("board-grid-type-none").click();
  await expect(said).toContainText("Sem grade: nada é desenhado nem prende");
  await expect(page.getByTestId("board-grid-detect")).toBeVisible();
  await page.getByTestId("board-grid-type-square").click();
  await expect(said).toContainText("Arraste a grade");
  // Measured: the first click, the second, and then what is between them.
  await page.getByTestId("board-grid-measure").click();
  await expect(said).toContainText("Clique num cruzamento");
  const strip = await page.getByTestId("board-grid-strip").boundingBox();
  const v = await app.view();
  const y = (await app.isPhone()) ? strip.y - 60 : strip.y + strip.height + 60;
  await page.mouse.click(v.left + v.width * 0.35, y);
  await expect(said).toContainText("bem longe do primeiro");
  await page.mouse.click(v.left + v.width * 0.65, y);
  await expect(said).toContainText("Confira as casas entre os dois pontos e aplique");
  await page.getByTestId("board-grid-measure").click();
  // The cell typed: the "1" of "150" is not a cell yet, and what is too large
  // is said and not taken.
  const cell = page.getByTestId("board-grid-cell");
  const was = await cell.inputValue();
  await cell.fill("");
  await cell.pressSequentially("150");
  await expect(cell).toHaveValue("150");
  await cell.fill("999999");
  await expect(cell).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByTestId("board-grid-cell-bad")).toContainText("Escreva um número de");
  await cell.blur();
  await expect(cell).toHaveValue("150");
  await expect(page.getByTestId("board-grid-cell-bad")).toContainText("“999999” não serve: ficou 150");
  await cell.fill(was);
  await expect(page.getByTestId("board-grid-cell-bad")).toHaveCount(0);
  // The distance of a cell, the same in both of its places.
  const distance = page.getByTestId("board-grid-distance");
  await distance.fill("abc");
  await distance.blur();
  await expect(page.getByTestId("board-grid-distance-bad")).toContainText("“abc” não serve: ficou 1,5. Escreva um número acima de zero.");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-bad-number-${test.info().project.name}.png` });
  await page.getByTestId("board-grid-more").click();
  const inDialog = page.getByTestId("board-scene-distance");
  await inDialog.fill("");
  await inDialog.blur();
  await expect(page.getByTestId("board-scene-distance-bad")).toContainText("Vazio não serve: ficou 1,5");
});

test("a scene drawn with no picture has nothing to detect, measure or see the corners of", async ({ app, page }) => {
  await app.open("");
  const group = { id: "cena", type: "group", label: "Praça", x: 0, y: 0, width: 700, height: 500, verso: { scene: { version: 1, grid: DEFAULT } } };
  await app.writeOutside("Praca.canvas", layout({ nodes: [group, NOTE], edges: [] }));
  await app.folderChanged(["Praca.canvas"], true);
  await app.quickOpen("Praca");
  await app.boardReady();
  await grade(page);
  await expect(page.getByTestId("board-grid-strip")).toBeVisible();
  if ((await page.getByTestId("board-grid-tools").getAttribute("aria-expanded")) === "false") await page.getByTestId("board-grid-tools").click();
  await expect(page.getByTestId("board-grid-cell")).toBeVisible();
  for (const id of ["board-grid-detect", "board-grid-measure", "board-grid-corners"]) await expect(page.getByTestId(id)).toHaveCount(0);
});
