// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Jogar keeps the game master's notes and takes new tokens (ADR 0121 item
// 13, as requested by the maintainer 2026-11-18), against the harness:
// - his Jogar draws the board's note cards that lie in the scene or overlap
//   it (not one beside it), read-only, over the grid and under the tokens; a
//   hidden one dimmed and said; a drag over one pans and moves nothing; a
//   click, or Enter, opens the note beside and Jogar stays;
// - a table player's Jogar draws the cards her board holds (a note she may
//   read), and nothing of a hidden one is in its page;
// - the quick switcher (⌘P) works in Jogar and opens beside it;
// - a note dragged from the file tree onto Jogar is asked "Token ou
//   cartão?" and its token lands on the cell it fell on; ＋ Token puts a
//   picked note's token at the view's middle; ⌘Z in Jogar takes each back,
//   and so does the Mac's Edit › Undo (its menu item eats the key);
// - on a phone (390 × 844) the cards are drawn and ＋ Token is behind Mais.

import { test, expect } from "./fixtures.mjs";

/** The host's Edit menu (the Mac's menu bar), as the app's host emits it. */
const menuEdit = (page, command) => page.evaluate((c) => window.__harness.emit("menu-edit", [window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label ?? "main", c]), command);

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };

const board = (dir) => ({
  nodes: [
    SCENE,
    { id: "t1", type: "file", file: `${dir}Heroina.md`, x: 140, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    { id: "lore", type: "file", file: `${dir}Lore.md`, x: 420, y: 140, width: 250, height: 200 },
    { id: "edge", type: "file", file: `${dir}Borda.md`, x: 1300, y: 900, width: 250, height: 200 },
    { id: "zqsecret", type: "file", file: `${dir}Zqsegredo.md`, x: 420, y: 560, width: 250, height: 150, verso: { secret: true } },
    { id: "far", type: "file", file: `${dir}Longe.md`, x: 1700, y: 100, width: 250, height: 200 },
  ],
  edges: [],
});
const NOTES = {
  "Heroina.md": "---\ntipo: personagem\n---\n# Heroína\n",
  "Lore.md": "# Lore\n\nSaber antigo da cripta.\n",
  "Borda.md": "# Borda\n\nUma nota na beira da cena.\n",
  "Zqsegredo.md": "# Zqsegredo\n\nO tesouro está atrás do altar.\n",
  "Longe.md": "# Longe\n\nFora da cena.\n",
  "Ana.md": "---\ntipo: personagem\n---\n# Ana\n",
};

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

async function openBoard(app, dir = "") {
  for (const [name, text] of Object.entries(NOTES)) await app.writeOutside(`${dir}${name}`, text);
  await app.writeOutside(`${dir}Cena.canvas`, layout(board(dir)));
  await app.folderChanged([...Object.keys(NOTES).map((n) => `${dir}${n}`), `${dir}Cena.canvas`], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

async function openPlay(app, page) {
  await app.boardVerb("play", "board-scene-bar-play");
  await expect(page.getByTestId("board-play")).toBeVisible();
  // The first help line lies over the stage's top: put away.
  const help = page.getByTestId("board-play-help");
  if (await help.count()) await help.getByRole("button").click();
}

/** A point of the board, on the page, under Jogar's camera. */
const toStage = (page, x, y) =>
  page.getByTestId("board-play-stage").evaluate(
    (s, [x, y]) => {
      const r = s.getBoundingClientRect();
      const z = Number(s.dataset.zoom);
      const [sx, sy] = s.dataset.scroll.split(",").map(Number);
      return { x: r.left + (x + sx) * z, y: r.top + (y + sy) * z };
    },
    [x, y],
  );
/** The board's point at the middle of Jogar's stage. */
const stageMiddle = (page) =>
  page.getByTestId("board-play-stage").evaluate((s) => {
    const r = s.getBoundingClientRect();
    const z = Number(s.dataset.zoom);
    const [sx, sy] = s.dataset.scroll.split(",").map(Number);
    return { x: r.width / (2 * z) - sx, y: r.height / (2 * z) - sy };
  });
/** The board's live cards of a file (as the board holds them now). */
const cardsOf = (page, file) =>
  page.evaluate(
    (f) =>
      window.__VERSO_TEST__.board
        .getSceneElements()
        .filter((e) => e.customData?.canvas?.file === f)
        .map((e) => ({ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height, token: e.customData.canvas.verso?.token ?? null })),
    file,
  );
const note = (page, id) => page.locator(`[data-testid="board-play-note"][data-card="${id}"]`);
const besideHas = (page, text) => page.locator(".pane .leaf:not([hidden])", { hasText: text }).first();

test.describe("the game master's notes in Jogar", () => {
  test("drawn over the grid and under the tokens; a hidden one said; a drag pans; a click and Enter open beside and Jogar stays", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await openPlay(app, page);
    await expect(note(page, "lore")).toBeVisible();
    await expect(note(page, "lore")).toContainText("Saber antigo");
    await expect(note(page, "edge")).toHaveCount(1);
    await expect(note(page, "zqsecret")).toHaveClass(/is-hidden/);
    await expect(note(page, "zqsecret")).toContainText("escondido dos jogadores");
    await expect(note(page, "far")).toHaveCount(0);
    await expect(page.getByTestId("board-play-said")).toContainText("3 notas na cena");
    // The layers: the grid, then the notes, then the tokens.
    const order = await page.getByTestId("board-play-stage").evaluate((s) => {
      const kids = [...s.children];
      const at = (sel) => kids.findIndex((k) => k.matches(sel) || k.querySelector(sel) !== null);
      return { grid: at('[data-testid="board-play-grid"]'), notes: at('[data-testid="board-play-notes"]'), tokens: at('[data-testid="board-play-token"]') };
    });
    expect(order.grid).toBeLessThan(order.notes);
    expect(order.notes).toBeLessThan(order.tokens);
    // Not draggable: a drag over the card pans the map and moves nothing.
    const before = (await cardsOf(page, "Lore.md"))[0];
    const scroll = await page.getByTestId("board-play-stage").getAttribute("data-scroll");
    const b = await note(page, "lore").boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    expect(await page.getByTestId("board-play-stage").getAttribute("data-scroll")).not.toBe(scroll);
    expect((await cardsOf(page, "Lore.md"))[0]).toEqual(before);
    await expect(page.locator(".pane")).toHaveCount(1);
    // A click opens the note beside; Jogar stays.
    const c = await note(page, "lore").boundingBox();
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    await expect(besideHas(page, "Saber antigo")).toBeVisible();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.locator(".pane")).toHaveCount(2);
    // Enter on a card: its note, in the same pane beside (no third pane).
    await note(page, "edge").focus();
    await page.keyboard.press("Enter");
    await expect(besideHas(page, "Uma nota na beira")).toBeVisible();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.locator(".pane")).toHaveCount(2);
  });

  test("⌘P in Jogar opens the note beside, and Jogar stays", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await openPlay(app, page);
    await page.getByTestId("board-play-stage").focus();
    await app.quickOpen("Longe");
    await expect(besideHas(page, "Fora da cena")).toBeVisible();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await expect(page.locator(".pane")).toHaveCount(2);
  });

  test("a note dragged from the file tree onto Jogar: asked, its token on the cell it fell on, ⌘Z takes it back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await openPlay(app, page);
    const row = page.locator('#notes li[data-path="Ana.md"]');
    await row.scrollIntoViewIfNeeded();
    const from = await row.boundingBox();
    const to = await toStage(page, 245, 455);
    await page.mouse.move(from.x + 20, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    const ask = page.getByRole("dialog", { name: "Token ou cartão?" });
    await expect(ask).toBeVisible();
    await expect(page.getByTestId("board-drop-ask-token")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(ask).toBeHidden();
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(1);
    const [t] = await cardsOf(page, "Ana.md");
    expect(t.token).toEqual({ size: 1 });
    expect([t.x, t.y, t.width, t.height]).toEqual([210, 420, 70, 70]);
    await expect(page.locator(`[data-testid="board-play-token"][data-token="${t.id}"]`)).toBeVisible();
    await expect(page.getByTestId("board-play")).toBeVisible();
    // The keys are Jogar's again: one ⌘Z takes the drop back.
    await expect(page.getByTestId("board-play-stage")).toBeFocused();
    await app.key("Mod+z");
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(0);
    await expect(page.getByTestId("board-play")).toBeVisible();
  });

  test("＋ Token: a picked note's token at the view's middle, snapped; a second beside it; ⌘Z takes each back", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await openPlay(app, page);
    const add = page.getByTestId("board-play-add-token");
    await expect(add).toHaveAccessibleName("Adicionar token");
    // Last of the session's group, so the others keep their place.
    await expect(add).toHaveAttribute("data-group", "session");
    const mid = await stageMiddle(page);
    const pick = async () => {
      await add.click();
      const field = page.getByRole("combobox", { name: "Abrir…" });
      await expect(field).toBeFocused();
      await field.fill("Ana");
      await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Ana");
      await field.press("Enter");
    };
    await pick();
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(1);
    const [a] = await cardsOf(page, "Ana.md");
    expect(a.token).toEqual({ size: 1 });
    expect([a.x % 70, a.y % 70, a.width]).toEqual([0, 0, 70]);
    // On the middle's cell, or the nearest free one when a token stands there (Heroína, 140,140).
    expect(Math.max(Math.abs(a.x + 35 - mid.x), Math.abs(a.y + 35 - mid.y))).toBeLessThanOrEqual(105);
    expect([a.x, a.y]).not.toEqual([140, 140]);
    await expect(page.locator(`[data-testid="board-play-token"][data-token="${a.id}"]`)).toBeVisible();
    // A second one does not land on the first.
    await pick();
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(2);
    const second = (await cardsOf(page, "Ana.md")).find((x) => x.id !== a.id);
    expect([second.x, second.y]).not.toEqual([a.x, a.y]);
    expect([second.x, second.y]).not.toEqual([140, 140]);
    expect(Math.max(Math.abs(second.x + 35 - mid.x), Math.abs(second.y + 35 - mid.y))).toBeLessThanOrEqual(105);
    // Each is one step: ⌘Z twice, both gone; Jogar stays.
    await expect(page.getByTestId("board-play-stage")).toBeFocused();
    await app.key("Mod+z");
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).map((x) => x.id)).toEqual([a.id]);
    // The Mac's Edit › Undo, whose item eats ⌘Z before the page hears it
    // (the real-app round of 2026-11-19): the same step back.
    await menuEdit(page, "undo");
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(0);
    await menuEdit(page, "redo");
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).map((x) => x.id)).toEqual([a.id]);
    await expect(page.getByTestId("board-play")).toBeVisible();
  });
});

test.describe("a table player's Jogar", () => {
  test("draws the cards of notes she may read, and nothing of a hidden one is in its page; no ＋ Token", async ({ app, page }) => {
    await app.open("?vault=empty&table=player");
    await page.evaluate(() => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "group" } });
      c.notes.set("Mundo/Lore.md", { path: "Mundo/Lore.md", released: true, secret_name: false, grant: { kind: "group" } });
      c.notes.set("Mundo/Borda.md", { path: "Mundo/Borda.md", released: true, secret_name: false, grant: { kind: "group" } });
      window.__harness.emit("campaign-changed", { paths: [] });
    });
    await openBoard(app, "Mundo/");
    const play = page.getByTestId("board-play");
    await expect(play).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="board-play-token"][data-token="t1"]')).toBeVisible();
    // Her board's cards in the scene (a note she may not read reaches her as
    // a locked card, board-play-drawings.spec.mjs), never the hidden one.
    await expect(note(page, "lore")).toContainText("Saber antigo");
    await expect(note(page, "edge")).toHaveCount(1);
    await expect(note(page, "far")).toHaveCount(0);
    await expect(page.getByTestId("board-play-note")).toHaveCount(2);
    await expect(page.getByTestId("board-play-add-token")).toHaveCount(0);
    const html = await play.evaluate((e) => e.outerHTML);
    for (const w of ["zqsecret", "Zqsegredo", "tesouro"]) expect(html).not.toContain(w);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the cards are drawn, and ＋ Token is behind Mais in the bar's order", async ({ app, page }) => {
    await app.open("");
    await openBoard(app);
    await openPlay(app, page);
    await expect(page.getByTestId("board-play-note").first()).toBeAttached();
    await expect(note(page, "lore")).toHaveCount(1);
    const bar = await page.getByTestId("board-play-bar").boundingBox();
    expect(bar.x + bar.width).toBeLessThanOrEqual(390 + 0.5);
    const direct = page.getByTestId("board-play-bar").getByTestId("board-play-add-token");
    if ((await direct.count()) === 0 || !(await direct.isVisible())) await page.getByTestId("board-play-more").click();
    const add = page.getByTestId("board-play-add-token");
    await expect(add).toBeVisible();
    const box = await add.boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(32);
    await add.click();
    const field = page.getByRole("combobox", { name: "Abrir…" });
    await field.click();
    await field.fill("Ana");
    await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Ana");
    await field.press("Enter");
    await expect.poll(async () => (await cardsOf(page, "Ana.md")).length).toBe(1);
    await expect(page.getByTestId("board-play")).toBeVisible();
  });
});
