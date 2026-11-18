// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Jogar draws the drawings and the players' annotations inside the scene
// (ADR 0121 item 13, P1-3; Status 17, T10b and T10c: every viewer of the
// scene sees them), against the harness:
// - the game master's Jogar draws a rectangle and a text inside the scene
//   (a player's, the server's stamp on them) and his hidden drawing dimmed,
//   not one beside the scene, as one picture between the grid and the fog,
//   read-only: a drag over a drawing pans and changes nothing;
// - a table player's Jogar draws what her board holds — her annotation and
//   the card of a note she may read — under her fog, and never a hidden
//   drawing, a locked card (a note she may not read) or a hidden card;
// - on a phone (390 × 844) the drawings are drawn and a drag pans.
// With SHOTS=<dir> (chromium) it photographs each Jogar.

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
const shoot = async (page, info, name) => {
  if (OUT && info.project.name === "chromium") await page.screenshot({ path: `${OUT}/${name}.png` });
};

const base = (id, type, x, y, w, h, more = {}) => ({ id, type, x, y, width: w, height: h, angle: 0, strokeColor: "#c92a2a", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 4, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 7, version: 2, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...more });
const rect = (id, x, y, w, h, more = {}) => base(id, "rectangle", x, y, w, h, more);
const text = (id, x, y, words, more = {}) => base(id, "text", x, y, words.length * 15, 35, { text: words, originalText: words, fontSize: 28, fontFamily: 5, textAlign: "left", verticalAlign: "top", containerId: null, lineHeight: 1.25, autoResize: true, strokeWidth: 1, ...more });
const ANA = { customData: { verso: { by: "acc-ana" } } };
const SECRET = { strokeColor: "#5f3dc4", customData: { verso: { secret: true } } };

const stage = (page) => page.getByTestId("board-play-stage");
const drawings = (page) => page.getByTestId("board-play-drawings");
/** A point of the board, on the page, under Jogar's camera. */
const toStage = (page, x, y) =>
  stage(page).evaluate(
    (s, [x, y]) => {
      const r = s.getBoundingClientRect();
      const z = Number(s.dataset.zoom);
      const [sx, sy] = s.dataset.scroll.split(",").map(Number);
      return { x: r.left + (x + sx) * z, y: r.top + (y + sy) * z };
    },
    [x, y],
  );
/** The picture's box in the board's units (its corner and its size). */
const pictureBox = (page) =>
  drawings(page)
    .locator(".board-play-drawing")
    .evaluate((d) => {
      const svg = d.querySelector("svg");
      return { x: parseFloat(d.style.left), y: parseFloat(d.style.top), width: Number(svg.getAttribute("width")), height: Number(svg.getAttribute("height")) };
    });
/** The stage's layers, bottom to top, as indexes of the stage's children. */
const layers = (page) =>
  stage(page).evaluate((s) => {
    const kids = [...s.children];
    const at = (sel) => kids.findIndex((k) => k.matches(sel) || k.querySelector(sel) !== null);
    return { grid: at('[data-testid="board-play-grid"]'), drawings: at('[data-testid="board-play-drawings"]'), fog: at('[data-testid="board-play-fog"]'), notes: at('[data-testid="board-play-notes"]'), tokens: at('[data-testid="board-play-token"]') };
  });
const elementOf = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === i) ?? null, id);
async function openPlay(app, page) {
  await app.boardVerb("play", "board-scene-bar-play");
  await expect(page.getByTestId("board-play")).toBeVisible();
  const help = page.getByTestId("board-play-help");
  if (await help.count()) await help.getByRole("button").click();
}

/** The game master's board: the dungeon, a token, a player's rectangle and
 *  text inside the scene, his own hidden drawing in it, a rectangle beside
 *  it, and a quarter of the scene under his painted fog. */
async function masterBoard(app) {
  await app.open("");
  await drawDungeon(app.page, "cripta.png");
  await app.writeOutside("Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
  const nodes = [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: W, height: H, verso: { scene: { version: 1, map: "m1", grid: GRID } } },
    { id: "m1", type: "file", file: "cripta.png", x: 0, y: 0, width: W, height: H },
    { id: "t-ana", type: "file", file: "Ana.md", x: 210, y: 210, width: 70, height: 70, verso: { token: { size: 1, name: "Ana" } } },
  ];
  const fog = base("fog1", "rectangle", W - 420, H - 350, 420, 350, { strokeColor: "transparent", opacity: 0, locked: true, customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", W - 420, H - 350, 420, 350] } } } });
  const drawing = [
    rect("anaRect", 420, 140, 280, 210, ANA),
    text("anaText", 430, 370, "Armadilha aqui", ANA),
    rect("seuSegredo", W - 350, H - 280, 210, 140, SECRET),
    rect("longe", W + 300, 200, 200, 150),
    text("longeTxt", W + 300, 400, "Zqfora da cena"),
    fog,
  ];
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [], verso: { version: 1, drawing } }));
  await app.folderChanged(["Ana.md", "Cena.canvas", "cripta.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

test.describe("the game master's Jogar", () => {
  test("draws the rectangle and the text inside the scene and his hidden drawing dimmed, not the one beside it; between the grid and the fog; a drag over it pans", async ({ app, page }, info) => {
    await masterBoard(app);
    await openPlay(app, page);
    await page.getByTestId("board-play-fit").click();
    await expect(drawings(page).locator("svg")).toBeVisible();
    await expect(drawings(page)).toHaveAttribute("data-count", "3");
    const svg = drawings(page).locator("svg");
    await expect(svg).toContainText("Armadilha aqui");
    await expect(svg).not.toContainText("Zqfora");
    // The picture's box is the drawings' inside the scene: nothing from beside it widens it.
    const box = await pictureBox(page);
    expect(box.x).toBeGreaterThanOrEqual(410);
    expect(box.y).toBeGreaterThanOrEqual(130);
    expect(box.x + box.width).toBeLessThanOrEqual(W);
    expect(box.y + box.height).toBeLessThanOrEqual(H);
    // His hidden one is drawn dimmed (Excalidraw's opacity in the picture).
    await expect(svg.locator('[stroke-opacity="0.35"]')).toHaveCount(1);
    await expect(page.getByTestId("board-play-said")).toContainText("3 desenhos na cena");
    // The layers: the grid, the drawings, the fog, then the tokens.
    const at = await layers(page);
    expect(at.grid).toBeLessThan(at.drawings);
    expect(at.drawings).toBeLessThan(at.fog);
    expect(at.fog).toBeLessThan(at.tokens);
    await shoot(page, info, "gm-desktop");
    // Read-only: a drag that starts on the rectangle's edge pans the map; the rectangle stays.
    const before = await elementOf(page, "anaRect");
    const scroll = await stage(page).getAttribute("data-scroll");
    const p = await toStage(page, 420, 245);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 120, p.y + 60, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => stage(page).getAttribute("data-scroll")).not.toBe(scroll);
    const after = await elementOf(page, "anaRect");
    expect([after.x, after.y, after.width, after.height, after.version]).toEqual([before.x, before.y, before.width, before.height, before.version]);
    await expect(page.getByTestId("board-play")).toBeVisible();
    // A pan does not make the picture again: the same element, moved by the camera.
    const same = await drawings(page).locator(".board-play-drawing").evaluate((d) => (d.dataset.seen = "1"));
    expect(same).toBe("1");
    await page.getByTestId("board-play-in").click();
    await expect(drawings(page).locator(".board-play-drawing")).toHaveAttribute("data-seen", "1");
  });
});

/** A player's squares of the scene: its right half covered (50 units each). */
const halfCovered = (page) =>
  page.evaluate(async () => {
    const [cols, rows] = [20, 20];
    const packed = new Uint8Array(Math.ceil((cols * rows) / 8));
    for (let r = 0; r < rows; r++) for (let c = cols / 2; c < cols; c++) packed[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
    const z = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    let bin = "";
    for (const b of z) bin += String.fromCharCode(b);
    return { v: 1, step: 50, cols, rows, bits: btoa(bin) };
  });

test.describe("a table player's Jogar", () => {
  test("draws her board's annotation and a note card she may read, under her fog; never a hidden drawing, a locked card or a hidden card", async ({ app, page }, info) => {
    await app.open("?vault=empty&table=player");
    await page.evaluate(() => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      c.notes.set("Mundo/Pista.md", { path: "Mundo/Pista.md", released: true, secret_name: false, grant: { kind: "group" } });
      window.__harness.emit("campaign-changed", { paths: [] });
      // The server holds the map's tiles: every tile asked is a stone grey.
      const tile = document.createElement("canvas");
      tile.width = tile.height = 256;
      const g = tile.getContext("2d");
      g.fillStyle = "#8a8172";
      g.fillRect(0, 0, 256, 256);
      const data = tile.toDataURL("image/png").split(",")[1];
      const h = window.__harness.core.handlers;
      h.table_fog_map = () => ({ state: "ready", width: 1000, height: 1000, levels: 3, tile: 256, x: 0, y: 0, w: 1000, h: 1000, picture: "zqmapa" });
      h.table_fog_tiles_get = (a) => a.tiles.map((t) => ({ level: t.level, x: t.x, y: t.y, data, later: false }));
    });
    await app.writeOutside("Mundo/Pista.md", "# Pista\n\nAs runas apontam para o norte.\n");
    const fog = await halfCovered(page);
    // As the server serves her the board: the map node withheld, the fog as
    // squares, a note she may not read as the locked card, a hidden card cut.
    const nodes = [
      { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 1000, verso: { scene: { version: 1, grid: { ...GRID, size: 50 }, fog } } },
      { id: "pista", type: "file", file: "Mundo/Pista.md", x: 60, y: 600, width: 260, height: 160 },
      { id: "trancada", type: "text", text: "🔒 (ainda não revelado)", x: 60, y: 800, width: 260, height: 120 },
      { id: "zqcard", type: "file", file: "Mundo/Zqsegredo.md", x: 60, y: 60, width: 200, height: 100, verso: { secret: true } },
    ];
    const drawing = [
      rect("dela", 100, 150, 260, 180, { ...ANA, strokeColor: "#1971c2" }),
      text("delaTxt", 110, 360, "Zqvi um brilho", { ...ANA, strokeColor: "#1971c2" }),
      // Defence in depth: a hidden drawing her board should never hold is not drawn.
      rect("zqsegredoDele", 150, 450, 120, 80, SECRET),
      text("zqsegredoTxt", 150, 540, "Zqtesouro", SECRET),
    ];
    await app.writeOutside("Mundo/Cena.canvas", layout({ nodes, edges: [], verso: { version: 1, drawing } }));
    await app.folderChanged(["Mundo/Pista.md", "Mundo/Cena.canvas"], true);
    await app.quickOpen("Cena");
    await app.boardReady();
    // A table player lands in Jogar (decided 2026-11-17).
    const play = page.getByTestId("board-play");
    await expect(play).toBeVisible({ timeout: 10_000 });
    const help = page.getByTestId("board-play-help");
    if (await help.count()) await help.getByRole("button").click();
    await expect(drawings(page)).toHaveAttribute("data-count", "2");
    await expect(drawings(page).locator("svg")).toContainText("Zqvi um brilho");
    // The card of the note she reads, read-only; the locked one is not a note's card.
    await expect(page.getByTestId("board-play-note")).toHaveCount(1);
    await expect(page.locator('[data-testid="board-play-note"][data-card="pista"]')).toContainText("As runas");
    // Under her fog: the fog's canvas over the drawings, opaque on the covered half.
    const at = await layers(page);
    expect(at.grid).toBeLessThan(at.drawings);
    expect(at.drawings).toBeLessThan(at.fog);
    const covered = await toStage(page, 800, 300);
    const alpha = await page.getByTestId("board-play-fog").evaluate((c, [x, y]) => {
      const r = c.getBoundingClientRect();
      const k = c.width / r.width;
      return c.getContext("2d").getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data[3];
    }, [covered.x, covered.y]);
    expect(alpha).toBeGreaterThan(200);
    const html = await play.evaluate((e) => e.outerHTML);
    for (const w of ["Zqtesouro", "zqsegredo", "zqcard", "Zqsegredo", "ainda não revelado"]) expect(html).not.toContain(w);
    await shoot(page, info, "player-desktop");
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the game master's drawings are drawn, and a drag over one pans", async ({ app, page }, info) => {
    await masterBoard(app);
    await openPlay(app, page);
    await expect(drawings(page)).toHaveAttribute("data-count", "3");
    await expect(drawings(page).locator("svg")).toContainText("Armadilha aqui");
    const bar = await page.getByTestId("board-play-bar").boundingBox();
    expect(bar.x + bar.width).toBeLessThanOrEqual(390 + 0.5);
    await shoot(page, info, "gm-phone");
    const scroll = await stage(page).getAttribute("data-scroll");
    const p = await toStage(page, 420, 245);
    const s = await stage(page).boundingBox();
    const from = { x: Math.min(Math.max(p.x, s.x + 20), s.x + s.width - 140), y: Math.min(Math.max(p.y, s.y + 20), s.y + s.height - 80) };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 100, from.y + 50, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => stage(page).getAttribute("data-scroll")).not.toBe(scroll);
    const r = await elementOf(page, "anaRect");
    expect([r.x, r.y]).toEqual([420, 140]);
  });
});
