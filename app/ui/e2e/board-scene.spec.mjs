// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Scenes on the board (ADR 0121 step T1), as lesson 24's "Scenes and their
// grid" teaches them: a picture made a scene, its grid chosen hex in the
// scene's dialog, the grid drawn over the board (and measured on a big
// scene), a card let go inside the scene snapped to a cell's centre, and a
// scene whose map moved inside it saying it needs aligning again until
// "Follow the map". Also at a phone's size (390 × 844).

import { test, expect } from "./fixtures.mjs";

/** A canvas as Verso writes one (the harness's own layout), so a save
 *  writes it as it is. */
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

const MAP = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 800, height: 600 };
const CARD = { id: "nota", type: "text", text: "Goblin", x: 203, y: 147, width: 40, height: 40 };

const nodesOf = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes;
const nodeOf = async (app, id) => (await nodesOf(app)).find((n) => n.id === id);
const bySave = async (check) => expect.poll(check, { timeout: 8000 }).toBeTruthy();

async function openBoard(app, nodes) {
  await app.open("");
  // A flat map of 800 × 600 pixels: one of its pixels is one unit of the card.
  await app.page.evaluate(async (p) => {
    const c = new OffscreenCanvas(800, 600);
    const g = c.getContext("2d");
    g.fillStyle = "rgb(200,190,170)";
    g.fillRect(0, 0, 800, 600);
    window.__harness.core.put(p, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, "Mapa.png");
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged(["Cena.canvas", "Mapa.png"], true);
  await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function makeHexScene(app, page) {
  await app.select("foto");
  await page.getByTestId("board-tool-scene").click();
  // The grid aligner opens over the map (no modal): a flat picture has no
  // grid to find, so it opens on "Sem grade" and says so.
  const strip = page.getByTestId("board-grid-strip");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("board-scene-dialog")).toHaveCount(0);
  await expect(page.getByTestId("board-grid-said")).toContainText(/grade|grid/i);
  await page.getByTestId("board-grid-type-hex-pointy").click();
  await page.getByTestId("board-grid-cell").fill("50");
  await page.getByTestId("board-grid-done").click();
  await expect(strip).toBeHidden();
  await bySave(async () => (await nodesOf(app)).find((n) => n.type === "group")?.verso?.scene?.grid?.type === "hex-pointy");
  return (await nodesOf(app)).find((n) => n.type === "group");
}

/** Whether a point (relative to the scene) is a cell's centre of a pointy
 *  hex grid of cells `s` wide starting at `o`. */
function onHexCentre([x, y], s, [ox, oy]) {
  const h = (s * Math.sqrt(3)) / 2;
  const r = (y - oy) / h;
  const q = (x - ox) / s - r / 2;
  return Math.abs(r - Math.round(r)) < 0.01 && Math.abs(q - Math.round(q)) < 0.01;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a picture made a hex scene: its grid drawn, and a card let go in it snapped to a cell", async ({ app, page }) => {
      await openBoard(app, [MAP, CARD]);
      const group = await makeHexScene(app, page);
      // A scene made, the board has the rail (ADR 0124): a card is dragged in Desenho.
      await app.railMode("draw");
      expect(group.x).toBe(0);
      expect(group.width).toBe(800);
      const scene = group.verso.scene;
      expect(scene.grid.size).toBe(50);
      expect(scene.map).toBe("foto");
      expect(scene.anchor.size).toEqual([800, 600]);
      expect(scene.anchor.hash).toMatch(/^[0-9a-f]{64}$/);
      // Obsidian reads it as a group, the picture inside.
      expect((await nodeOf(app, "foto")).type).toBe("file");
      // The grid is drawn.
      const grid = page.getByTestId("board-scene-grid");
      await expect.poll(async () => Number(await grid.getAttribute("data-draw-ms"))).toBeGreaterThanOrEqual(0);
      // A drag of the card that ends inside the scene: snapped.
      await app.select("nota");
      const from = await app.centerOf("nota");
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 9, from.y + 6, { steps: 6 });
      await page.mouse.up();
      // On the board first (a cell's centre), then in the file.
      await expect
        .poll(async () => {
          const e = (await app.scene()).find((x) => x.id === "nota");
          return onHexCentre([e.x + e.width / 2 - group.x, e.y + e.height / 2 - group.y], 50, scene.grid.origin) ? "snapped" : `${e.x},${e.y}`;
        })
        .toBe("snapped");
      await bySave(async () => {
        const n = await nodeOf(app, "nota");
        return n.x !== CARD.x && onHexCentre([n.x + n.width / 2 - group.x, n.y + n.height / 2 - group.y], 50, scene.grid.origin);
      });
    });
  });
}

test("a scene whose map moved inside it says so, and follows the map when asked", async ({ app, page }) => {
  const scene = { version: 1, grid: { type: "square", size: 50, origin: [0, 0] }, map: "foto", anchor: { size: [800, 600], box: [0, 0, 800, 600] } };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 600, verso: { scene } };
  await openBoard(app, [group, { ...MAP, x: 40, y: 20 }]);
  const needs = page.getByTestId("board-scene-needs");
  await expect(needs).toBeVisible();
  await needs.click();
  // The aligner opens with the drift's two ways beside its tools.
  await expect(page.getByTestId("board-grid-strip")).toContainText("O mapa mudou");
  await page.getByTestId("board-grid-follow").click();
  // The frame goes with its map (2026-12-22; it stayed behind and grew): both
  // at (40, 20), the map and the grid in their places inside it.
  await bySave(async () => {
    const n = await nodeOf(app, "cena");
    return JSON.stringify([n.x, n.y, n.width, n.height, n.verso.scene.anchor.box]) === JSON.stringify([40, 20, 800, 600, [0, 0, 800, 600]]);
  });
  expect((await nodeOf(app, "cena")).verso.scene.grid.origin).toEqual([0, 0]);
  await expect(needs).toHaveCount(0);
});

// Its words stayed at the scene's corner: with the corner out of the view a
// player read "…da de novo por", on top of the board's menu button (the live
// round of 2026-12-23).
test("@layout a scene's words are whole in the view wherever its corner is, and never on the menu button", async ({ app, page }) => {
  const scene = { version: 1, grid: { type: "square", size: 50, origin: [0, 0] }, map: "foto", anchor: { size: [800, 600], box: [0, 0, 800, 600] } };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 600, verso: { scene } };
  await openBoard(app, [group, { ...MAP, x: 40, y: 20 }]);
  const needs = page.getByTestId("board-scene-needs");
  await expect(needs).toBeVisible();
  const menu = page.locator(".excalidraw .main-menu-trigger");
  // The corner in the view, left of it, above it, both, and at its right edge.
  for (const [left, top] of [[120, 90], [-400, 90], [120, -300], [-400, -300], [-1, -1], ["right", 90]]) {
    await page.evaluate(([left, top]) => {
      const a = window.__VERSO_TEST__.board;
      const x = left === "right" ? a.getAppState().width - 60 : left;
      a.updateScene({ appState: { zoom: { value: 1 }, scrollX: x, scrollY: top } });
    }, [left, top]);
    const where = `${left}, ${top}`;
    await expect
      .poll(async () => {
        const c = await page.locator(".board-canvas").boundingBox();
        const b = await needs.boundingBox();
        return b.x >= c.x && b.y >= c.y && b.x + b.width <= c.x + c.width && b.y + b.height <= c.y + c.height;
      }, { message: `whole in the view with the corner at ${where}` })
      .toBe(true);
    if (await menu.isVisible()) {
      const m = await menu.boundingBox();
      const b = await needs.boundingBox();
      expect(b.x < m.x + m.width && m.x < b.x + b.width && b.y < m.y + m.height && m.y < b.y + b.height, `on the menu button with the corner at ${where}`).toBe(false);
    }
  }
});

// Grade… is the scene chip's since ADR 0124 R3.
const grade = async (page) => {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
};

test("the scene chip's Grade… opens the grid aligner; its look is set there, and the scene's dialog is its 'Mais da cena…' (2026-11-19)", async ({ app, page }) => {
  const scene = { version: 1, grid: { type: "square", size: 50, origin: [0, 0], color: "auto", opacity: 0.35, width: 1 }, map: "foto" };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 600, verso: { scene } };
  await openBoard(app, [group, MAP]);
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAccessibleName("Cena: Cripta");
  await grade(page);
  const strip = page.getByTestId("board-grid-strip");
  await expect(strip).toBeVisible();
  // The grid as it is: the bar never lays a guess over a grid already set.
  await expect(page.getByTestId("board-grid-cell")).toHaveValue("50");
  await expect(page.getByTestId("board-grid-width-1")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("board-grid-width-3").click();
  await page.getByTestId("board-grid-done").click();
  await bySave(async () => (await nodeOf(app, "cena")).verso.scene.grid.width === 3);
  // Nothing selected: the bar's Grade opens the scene; Mais da cena… its dialog.
  await app.select();
  await grade(page);
  await expect(page.getByTestId("board-grid-width-3")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("board-grid-more").click();
  await expect(page.getByTestId("board-scene-dialog")).toBeVisible();
  await expect(strip).toBeHidden();
});

for (const size of [null, { width: 390, height: 844 }])
test(`a big scene is drawn in bounded time (measured${size ? ", phone size" : ""})`, async ({ app, page }) => {
  if (size) await page.setViewportSize(size);
  const big = { id: "cena", type: "group", label: "Grande", x: 0, y: 0, width: 8000, height: 8000, verso: { scene: { version: 1, grid: { type: "hex-flat", size: 40, origin: [20, 20], numbers: true } } } };
  await openBoard(app, [big]);
  const times = [];
  for (const z of [0.2, 0.5, 1, 2]) {
    await page.evaluate((zoom) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: zoom }, scrollX: s.width / (2 * zoom) - 4000, scrollY: s.height / (2 * zoom) - 4000 } });
    }, z);
    await app.settledView();
    times.push(Number(await page.getByTestId("board-scene-grid").getAttribute("data-draw-ms")));
  }
  const said = `grid draw ms at zoom 0.2, 0.5, 1, 2 (${test.info().project.name}, ${page.viewportSize().width}px): ${times.map((t) => t.toFixed(1)).join(", ")}`;
  test.info().annotations.push({ type: "measured", description: said });
  process.stdout.write(`${said}\n`);
  for (const t of times) expect(t).toBeLessThan(250);
});

// A scene's map stays where its grid and walls were drawn on it (the
// maintainer's test of 2026-11-18: dragged 160 px in Preparar). A first
// press on it selects it and never drags it; an arrow key does not nudge
// it; a drag of a selection holding it carries the rest and leaves the map.
// Who runs the scene moves it on purpose (A1, 2026-11-19): a press on the
// map already selected drags it, and the scene follows it (no realigning).
test("the grid leaves out a token's disc, not the lines of the cell it stands in; a card, whole", async ({ app, page }) => {
  const grid = { type: "square", size: 100, origin: [0, 0], unit: "m", distance: 1.5, shown: true, snap: true, color: "#ff0000", opacity: 1, width: 2 };
  await openBoard(app, [
    { id: "cena", type: "group", label: "Cena", x: 0, y: 0, width: 800, height: 600, verso: { scene: { version: 1, grid } } },
    { id: "orc", type: "file", file: "Orc.md", x: 200, y: 200, width: 200, height: 200, verso: { token: { size: 2 } } },
    { id: "nota", type: "text", text: "Placa", x: 510, y: 210, width: 180, height: 180 },
  ]);
  await app.writeOutside("Orc.md", "# Orc\n");
  await app.folderChanged(["Orc.md"], true);
  const canvas = page.getByTestId("board-scene-grid");
  await expect(canvas).toBeVisible();
  // The most ink within 3 px of a point of the board.
  const ink = (x, y) =>
    canvas.evaluate((c, [x, y]) => {
      const a = window.__VERSO_TEST__.board.getAppState();
      const k = c.width / a.width;
      const at = (v, scroll) => Math.round((v + scroll) * a.zoom.value * k) - 3;
      const d = c.getContext("2d").getImageData(at(x, a.scrollX), at(y, a.scrollY), 7, 7).data;
      return Math.max(...d.filter((_, i) => i % 4 === 3));
    }, [x, y]);
  await expect.poll(() => ink(100, 150)).toBeGreaterThan(200);
  // Round the token its cell's four lines are whole; none crosses its face.
  for (const [x, y] of [[230, 200], [370, 200], [200, 230], [400, 370], [260, 400]]) expect(await ink(x, y), `the cell's line at ${x},${y}`).toBeGreaterThan(200);
  for (const [x, y] of [[300, 300], [300, 240], [350, 300]]) expect(await ink(x, y), `no line over the token at ${x},${y}`).toBe(0);
  // A card hides the lines under all of it.
  expect(await ink(600, 220)).toBe(0);
});

test.describe("a scene's map is never dragged by accident", () => {
  const scene = { version: 1, grid: { type: "square", size: 50, origin: [0, 0] }, map: "foto", anchor: { size: [800, 600], box: [0, 0, 800, 600] } };
  const group = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 600, verso: { scene } };
  const at = async (app, id) => {
    const e = (await app.scene()).find((x) => x.id === id);
    return [e.x, e.y];
  };
  const selected = (app) => app.page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds));

  test("a drag on the map selects it and leaves it in place", async ({ app, page }) => {
    await openBoard(app, [group, MAP, CARD]);
    // In Desenho, where the board's elements are pressed (ADR 0124: in
    // Tokens a drag on the map pans it).
    await app.railMode("draw");
    const from = await app.toPage(500, 400);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 160, from.y + 40, { steps: 10 });
    await page.mouse.up();
    expect(await selected(app)).toEqual(["foto"]);
    expect(await at(app, "foto")).toEqual([0, 0]);
  });

  // A1 (2026-11-19) against Travar, settled by the maintainer on
  // 2026-11-20 (ADR 0124 fork 1): the map lock is the scene's own switch,
  // locked by default; unlocked, who runs the scene drags it in Desenho and
  // everything of the scene follows.
  test("who runs the scene drags its map on purpose once unlocked and selected; its grid and anchor follow", async ({ app, page }) => {
    await openBoard(app, [{ ...group, verso: { scene: { ...group.verso.scene, mapLock: "off" } } }, MAP, CARD]);
    await app.railMode("draw");
    const from = await app.toPage(500, 400);
    await page.mouse.click(from.x, from.y);
    expect(await selected(app)).toEqual(["foto"]);
    const v = await app.view();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 100 * v.zoom, from.y + 50 * v.zoom, { steps: 10 });
    await page.mouse.up();
    await bySave(async () => (await nodeOf(app, "foto")).x !== 0);
    const m = await nodeOf(app, "foto");
    await bySave(async () => (await nodeOf(app, "cena")).verso.scene.anchor.box[0] === m.x - (await nodeOf(app, "cena")).x);
    const sc = (await nodeOf(app, "cena")).verso.scene;
    expect(sc.grid.origin[0] - sc.anchor.box[0]).toBeCloseTo(0, 1);
    await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
  });

  test("locked (the default) the map selected and dragged stays where it was, its handles never shown", async ({ app, page }) => {
    await openBoard(app, [group, MAP, CARD]);
    await app.railMode("draw");
    const from = await app.toPage(500, 400);
    await page.mouse.click(from.x, from.y);
    expect(await selected(app)).toEqual(["foto"]);
    const v = await app.view();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 100 * v.zoom, from.y + 50 * v.zoom, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(await at(app, "foto")).toEqual([0, 0]);
    // No handles: the guard's crop names the map (tokenGuard.ts).
    expect(await page.evaluate(() => window.__VERSO_TEST__.board.getAppState().croppingElementId)).toBe("foto");
  });

  // A card over the map dragged after it: fails in Docker on the commit
  // that built the guard as on this one (the card does not move); whether
  // the harness's text card or the guard is the cause is not known yet.
  test.fixme("a card over the map is still dragged after the map was pressed", async ({ app, page }) => {
    await openBoard(app, [group, MAP, CARD]);
    await app.railMode("draw");
    const from = await app.toPage(500, 400);
    await page.mouse.click(from.x, from.y);
    await page.keyboard.press("Escape");
    const card = await app.centerOf("nota");
    await page.mouse.move(card.x, card.y);
    await page.mouse.down();
    await page.mouse.move(card.x + 100, card.y, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => (await at(app, "nota"))[0]).not.toBe(CARD.x);
    expect(await at(app, "foto")).toEqual([0, 0]);
  });

  test("an arrow key does not nudge the map; a selection holding it is dragged without it", async ({ app, page }) => {
    await openBoard(app, [group, MAP, CARD]);
    await app.railMode("draw");
    await app.select("foto");
    await page.locator(".board-canvas .excalidraw").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");
    expect(await at(app, "foto")).toEqual([0, 0]);
    await app.select("foto", "nota");
    const card = await app.centerOf("nota");
    await page.mouse.move(card.x, card.y);
    await page.mouse.down();
    await page.mouse.move(card.x + 100, card.y + 50, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => (await at(app, "nota"))[0]).not.toBe(CARD.x);
    expect(await at(app, "foto")).toEqual([0, 0]);
    // Saved so: the map's node where it was.
    await bySave(async () => (await nodeOf(app, "nota")).x !== CARD.x);
    expect([(await nodeOf(app, "foto")).x, (await nodeOf(app, "foto")).y]).toEqual([0, 0]);
  });
});
