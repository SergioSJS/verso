// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The wall and door editor (ADR 0121 item 7, step T8), as lesson 20's
// "Walls and doors" teaches it: the game master draws walls, places doors,
// picks and moves them, opens and shuts doors, by pointer, touch and
// keyboard, from a button on a desktop and from the ⋯ sheet on a phone
// (390 x 844). Outside a table everything is written to the board's file
// (`verso.scene.walls`); at a table of a server the walls still are, but a
// door's open and locked state is the server's — one small message per
// toggle (`window.__harness.doors.sent`), the file untouched — and a player
// is offered no editor at all. The server's rules and canaries are
// `crates/verso-server/src/tests_table_doors.rs` and `tests_board_scene_walls.rs`.

import { test, expect } from "./fixtures.mjs";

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

const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const WALLS = { version: 1, segments: [{ id: "p1", line: [0, 300, 200, 300] }, { id: "d1", line: [200, 300, 300, 300], door: {} }, { id: "d2", line: [300, 300, 400, 300], door: { locked: true } }] };
const group = (walls) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1000, height: 2000, verso: { scene: { version: 1, grid: GRID, ...(walls ? { walls } : {}) } } });

const nodeOf = async (app, path) => JSON.parse(await app.file(path)).nodes.find((n) => n.id === "cena");
const wallsOf = async (app, path) => (await nodeOf(app, path)).verso.scene.walls;
const bySave = (check) => expect.poll(check, { timeout: 8000 }).toBeTruthy();

/** A point of the board (scene units) on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

/** A board point (on the grid's lines) free of the editor's bar: under it on
 *  a desktop (the bar is docked under the board's toolbar), above it on a
 *  phone (it is a sheet at the foot). The scene is 1,000 x 2,000 so both are in it. */
const anchor = (phone) => ({ x: 200, y: phone ? 1300 : 400 });

/** A press at a board point: a tap on a phone, a click on a desktop. */
async function press(page, phone, x, y) {
  const p = await onPage(page, x, y);
  if (phone) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function openBoard(app, path, walls) {
  await app.writeOutside(path, layout({ nodes: [group(walls)], edges: [] }));
  await app.folderChanged([path], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The rail's Paredes (ADR 0124), its bottom bar on a phone. */
async function openEditor(page) {
  const rail = page.getByTestId("board-rail");
  await expect(rail).toBeVisible();
  const btn = rail.locator(':scope > [data-testid="board-rail-walls"]');
  if (await btn.isVisible()) await btn.click();
  else {
    await page.getByTestId("board-rail-more").click();
    await page.getByTestId("board-rail-menu").getByTestId("board-rail-walls").click();
  }
  await expect(page.getByTestId("board-walls")).toBeVisible();
}

/** A door's button pressed where it is drawn: in Tokens mode the layer over
 *  the board takes the press and opens the door under it (ADR 0124 item 6,
 *  `hitDoor`). */
async function clickDoor(page, id) {
  const b = await page.locator(`.board-door[data-door="${id}"]`).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

const mode = (page, m) => page.getByTestId(`board-walls-mode-${m}`).click();
const said = (page) => page.getByTestId("board-walls-said");
const count = (page) => page.getByTestId("board-walls-text");

async function furnishTable(app, query) {
  await app.open(query);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("outside a table: a wall drawn, a door placed, picked, moved and toggled — all written to the file", async ({ app, page }) => {
      await app.open("");
      await openBoard(app, "Cena.canvas", null);
      await openEditor(page);
      await expect(count(page)).toContainText("0 paredes, 0 portas");
      // Draw: two taps make a wall (snapped to the grid's half cells), Esc ends the line.
      const A = anchor(phone);
      const at = (dx, dy = 0) => [A.x + dx, A.y + dy];
      await press(page, phone, ...at(0));
      await expect(said(page)).toHaveText("Ponto 1 posto.");
      await press(page, phone, ...at(200));
      await expect(said(page)).toHaveText("Parede acrescentada.");
      await page.getByTestId("board-walls-finish").click();
      await bySave(async () => (await wallsOf(app, "Cena.canvas"))?.segments?.length === 1);
      const w = (await wallsOf(app, "Cena.canvas")).segments[0];
      expect(w.line).toEqual([A.x, A.y, A.x + 200, A.y]);
      expect(w.door).toBeUndefined();
      // A door: its two ends.
      await mode(page, "door");
      await press(page, phone, ...at(200));
      await press(page, phone, ...at(300));
      await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments.length === 2);
      const door = (await wallsOf(app, "Cena.canvas")).segments[1];
      expect(door.door).toEqual({});
      // Toggle it: outside a table the open state is the file's.
      await mode(page, "toggle");
      await press(page, phone, ...at(250));
      await expect(said(page)).toHaveText("Porta aberta.");
      await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments[1].door.open === true);
      // Pick the wall, move it by half a cell with Alt and an arrow; it stays on the lattice.
      await mode(page, "select");
      await press(page, phone, ...at(100));
      await expect(page.getByTestId("board-walls-picked")).toHaveAttribute("data-picked", w.id);
      await page.getByTestId("board-walls").focus();
      await page.keyboard.press("Alt+ArrowDown");
      await bySave(async () => JSON.stringify((await wallsOf(app, "Cena.canvas")).segments[0].line) === JSON.stringify([A.x, A.y + 25, A.x + 200, A.y + 25]));
      // Delete it.
      await page.getByTestId("board-walls-delete").click();
      await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments.length === 1);
      // Another mode leaves the editor (the rail has no Concluir).
      await page.getByTestId("board-rail-tokens").click();
      await expect(page.getByTestId("board-walls")).toHaveCount(0);
    });
  });
}

// As in Foundry, a press dragged from end to end is one wall or one door
// (2026-12-22: only two clicks were heard, and a drag put a lone point).
test("a wall and a door drawn by a drag, each one of its own; two clicks still go on from the last point", async ({ app, page }) => {
  await app.open("");
  await openBoard(app, "Cena.canvas", null);
  await openEditor(page);
  await expect(page.locator(".board-edit-hint-text")).toContainText("arraste de um canto a outro");
  const drag = async (from, to) => {
    const a = await onPage(page, ...from);
    const b = await onPage(page, ...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
    await page.mouse.move(b.x, b.y, { steps: 3 });
    await page.mouse.up();
  };
  const lines = async () => ((await wallsOf(app, "Cena.canvas"))?.segments ?? []).map((w) => [...w.line, w.door ? 1 : 0]);
  await drag([200, 400], [400, 400]);
  await drag([400, 400], [400, 600]);
  await expect.poll(lines, { timeout: 8000 }).toEqual([[200, 400, 400, 400, 0], [400, 400, 400, 600, 0]]);
  // A drag leaves no line running: the next click begins one, and the one after goes on from it.
  await press(page, false, 200, 700);
  await expect(said(page)).toHaveText("Ponto 1 posto.");
  await press(page, false, 300, 700);
  await press(page, false, 300, 800);
  await expect.poll(lines, { timeout: 8000 }).toHaveLength(4);
  await page.keyboard.press("Escape");
  await mode(page, "door");
  await expect(page.locator(".board-edit-hint-text")).toContainText("arraste de uma ponta à outra");
  await drag([250, 400], [300, 400]);
  await expect.poll(async () => (await lines()).filter((l) => l[4] === 1), { timeout: 8000 }).toEqual([[250, 400, 300, 400, 1]]);
});

test("on a phone, a finger's drag draws a wall and a pinch puts no point", async ({ app, page, browserName }) => {
  test.skip(browserName !== "chromium", "fingers sent over CDP");
  await page.setViewportSize({ width: 390, height: 844 });
  await app.open("");
  await openBoard(app, "Cena.canvas", null);
  await openEditor(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })) });
  const a = await onPage(page, 200, 1300);
  const b = await onPage(page, 400, 1300);
  await touch("touchStart", a);
  await touch("touchStart", a, b);
  for (let i = 1; i <= 4; i++) await touch("touchMove", { x: a.x - 4 * i, y: a.y }, { x: b.x + 4 * i, y: b.y });
  await touch("touchEnd");
  await expect(said(page)).not.toHaveText("Ponto 1 posto.");
  expect((await wallsOf(app, "Cena.canvas"))?.segments ?? []).toEqual([]);
  const from = await onPage(page, 200, 1300);
  const to = await onPage(page, 400, 1300);
  await touch("touchStart", from);
  for (let i = 1; i <= 6; i++) await touch("touchMove", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y });
  await touch("touchEnd");
  await expect.poll(async () => (await wallsOf(app, "Cena.canvas"))?.segments?.map((w) => w.line), { timeout: 8000 }).toEqual([[200, 1300, 400, 1300]]);
});

test("the keyboard alone draws, places a door and opens it", async ({ app, page }) => {
  await app.open("");
  await openBoard(app, "Cena.canvas", null);
  await openEditor(page);
  const layer = page.getByTestId("board-walls");
  await expect(layer).toBeFocused();
  // Draw: the crosshair walks with the arrows, Enter places a point, Esc ends.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(said(page)).toHaveText("Parede acrescentada.");
  await page.keyboard.press("Escape");
  await bySave(async () => (await wallsOf(app, "Cena.canvas"))?.segments?.length === 1);
  // Door: two Enters; toggle with the key O on the picked one.
  await mode(page, "door");
  await layer.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments.length === 2);
  await page.keyboard.press("o");
  await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments[1].door.open === true);
});

test("with a token selected before Paredes, the arrows walk the editor's crosshair and the token stays (Fable 2026-11-21 board-ui I1)", async ({ app, page }) => {
  await app.open("");
  const tok = { id: "t1", type: "file", file: "Heroina.md", x: 50, y: 50, width: 50, height: 50, verso: { token: { size: 1, name: "Heroína" } } };
  await app.writeOutside("Heroina.md", "# Heroína\n");
  await app.writeOutside("Cena.canvas", layout({ nodes: [group(null), tok], edges: [] }));
  await app.folderChanged(["Heroina.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  // Tokens mode: the token is picked, then the mode changes by the rail.
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { t1: true } } }));
  await openEditor(page);
  const layer = page.getByTestId("board-walls");
  await expect(layer).toBeFocused();
  const at = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1")).then((e) => [e.x, e.y]);
  const before = await at();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(said(page)).toHaveText("Parede acrescentada.");
  expect(await at()).toEqual(before);
});

test("a door's state is the server's at a table: one small message per toggle, the file untouched; other windows' changes shown; reset", async ({ app, page }) => {
  await furnishTable(app, "?vault=empty&table=owner");
  await openBoard(app, "Mundo/Cena.canvas", WALLS);
  const before = JSON.stringify(await wallsOf(app, "Mundo/Cena.canvas"));
  await openEditor(page);
  // The doors' keeping and their reset are rare: behind the bar's ⋯.
  await page.getByTestId("board-walls-more").click();
  await expect(page.getByTestId("board-walls-served")).toContainText("servidor da mesa");
  await expect(count(page)).toContainText("1 parede, 2 portas");
  // Toggle d1 (open) and the locked d2 (opened: unlocked too).
  await mode(page, "toggle");
  await press(page, false, 250, 300);
  await expect(said(page)).toHaveText("Porta aberta.");
  await press(page, false, 350, 300);
  await expect(said(page)).toHaveText("Porta aberta.");
  const sent = () => page.evaluate(() => window.__harness.doors.sent);
  await expect.poll(sent).toEqual([
    { board: "Mundo/Cena.canvas", change: { kind: "set", scene: "cena", wall: "d1", open: true, locked: false } },
    { board: "Mundo/Cena.canvas", change: { kind: "set", scene: "cena", wall: "d2", open: true, locked: false } },
  ]);
  // The message is tiny; the file's walls are exactly as they were (a wait for any save).
  expect(JSON.stringify(await sent()).length).toBeLessThan(600);
  await page.waitForTimeout(1500);
  expect(JSON.stringify(await wallsOf(app, "Mundo/Cena.canvas"))).toBe(before);
  // The editor draws the played state: pick d1, it says open.
  await mode(page, "select");
  await press(page, false, 250, 300);
  await expect(page.getByTestId("board-walls-picked")).toHaveAccessibleName(/porta, Aberta/);
  // The game master's other window shuts it: told as it comes.
  await page.evaluate(() => window.__harness.doors.told("Mundo/Cena.canvas", { kind: "set", scene: "cena", wall: "d1", open: false, locked: true }));
  await expect(page.getByTestId("board-walls-picked")).toHaveAccessibleName(/porta, Fechada, Trancada/);
  // A narrow menu (pickedMenu.tsx, 2026-12-22): Apagar its last line.
  {
    const card = await page.getByTestId("board-walls-picked").boundingBox();
    const del = await page.getByTestId("board-walls-delete").boundingBox();
    expect(card.y + card.height - (del.y + del.height), "Apagar the last line").toBeLessThan(12);
    if (process.env.SHOTS) await page.getByTestId("board-walls-picked").screenshot({ path: `${process.env.SHOTS}/door-card.png` });
  }
  // A wall drawn goes to the file, and sends nothing to the table.
  const n = (await sent()).length;
  await mode(page, "draw");
  await press(page, false, 100, 400);
  await press(page, false, 300, 400);
  await bySave(async () => (await wallsOf(app, "Mundo/Cena.canvas")).segments.length === 4);
  expect((await sent()).length).toBe(n);
  // The door's played state, kept: "start like this" writes it to the file; reset forgets the table's.
  await mode(page, "select");
  await press(page, false, 250, 300);
  await page.getByTestId("board-walls-start").click();
  await bySave(async () => {
    const d = (await wallsOf(app, "Mundo/Cena.canvas")).segments.find((s) => s.id === "d1").door;
    return d.locked === true && d.open === undefined;
  });
  await page.getByTestId("board-walls-more").click();
  await page.getByTestId("board-walls-reset").click();
  await expect.poll(async () => (await sent()).at(-1).change).toEqual({ kind: "reset" });
});

test("a player is offered no wall editor", async ({ app, page }) => {
  await furnishTable(app, "?vault=empty&table=player");
  await openBoard(app, "Mundo/Cena.canvas", WALLS);
  // She lands on the board in Tokens (ADR 0124): Medir on her rail, no Paredes.
  await expect(page.getByTestId("board-rail")).toBeVisible();
  await expect(page.getByTestId("board-rail-tokens")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("board-rail-measure")).toBeVisible();
  await expect(page.getByTestId("board-rail-walls")).toHaveCount(0);
  await expect(page.getByTestId("board-walls")).toHaveCount(0);
  // Nor the walls drawn outside the editor, nor a door to click, nor the game master's bar.
  await expect(page.locator(".board-door")).toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar")).toHaveCount(0);
});

test("outside the editor the game master sees the doors, clicks one open, and hides the walls from the scene's bar (2026-11-17)", async ({ app, page }) => {
  await app.open("?vault=empty");
  await openBoard(app, "Cena.canvas", WALLS);
  const doors = page.locator(".board-door");
  await expect(doors).toHaveCount(2);
  await expect(page.locator('.board-door[data-door="d1"]')).toHaveAttribute("data-state", "shut");
  await expect(page.locator('.board-door[data-door="d2"]')).toHaveAttribute("data-state", "locked");
  await expect(page.locator('.board-door[data-door="d1"]')).toHaveAccessibleName(/Porta 1, fechada: abrir/);
  await clickDoor(page, "d1");
  await bySave(async () => (await wallsOf(app, "Cena.canvas")).segments.find((w) => w.id === "d1").door?.open === true);
  await expect(page.locator('.board-door[data-door="d1"]')).toHaveAttribute("data-state", "open");
  // A locked door: the first click unlocks it (still shut), the second opens it (the gate's D17).
  await expect(page.locator('.board-door[data-door="d2"]')).toHaveAccessibleName(/Porta 2, trancada: destrancar/);
  await clickDoor(page, "d2");
  await bySave(async () => {
    const d = (await wallsOf(app, "Cena.canvas")).segments.find((w) => w.id === "d2").door;
    return d !== undefined && d.open !== true && !d.locked;
  });
  await expect(page.locator('.board-door[data-door="d2"]')).toHaveAttribute("data-state", "shut");
  await clickDoor(page, "d2");
  await bySave(async () => {
    const d = (await wallsOf(app, "Cena.canvas")).segments.find((w) => w.id === "d2").door;
    return d?.open === true && !d.locked;
  });
  // The scene's bar: "Paredes" hides them in this window, and shows them again.
  const toggle = page.getByTestId("board-scene-bar-walls");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(doors).toHaveCount(0);
  await toggle.click();
  await expect(doors).toHaveCount(2);
});

// The maintainer's session of 2026-11-22: "deixei aberta e o token não
// passa". The game master opened a door at a table from its button: the
// table kept it open, but his own window's move judge was never told (the
// server tells his other windows only) and refused his token through it.
test("at a table, a door the game master opens lets his token through at once", async ({ app, page }) => {
  await furnishTable(app, "?vault=empty&table=owner");
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  const token = { id: "t1", type: "file", file: "Mundo/Ana.md", x: 250, y: 250, width: 50, height: 50, verso: { token: { size: 1, name: "Ana" } } };
  await app.writeOutside("Mundo/Cena.canvas", layout({ nodes: [group(WALLS), token], edges: [] }));
  await app.folderChanged(["Mundo/Cena.canvas", "Mundo/Ana.md"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  const y = () => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1").y);
  const step = async () => {
    const p = await onPage(page, 275, (await y()) + 25);
    await page.mouse.click(p.x, p.y);
    await page.keyboard.press("ArrowDown");
  };
  // Shut: the door stops it.
  await step();
  await page.waitForTimeout(400);
  expect(await y()).toBe(250);
  // Opened from its button: kept by the table, and his token goes through.
  // (Pressed clear of the token, which stands against it: its middle is on
  // the token's very corner, and half a pixel decided whose the press was.)
  const door = await page.locator('.board-door[data-door="d1"]').boundingBox();
  await page.mouse.click(door.x + door.width / 2 - 5, door.y + door.height / 2 + 4);
  await expect(page.locator('.board-door[data-door="d1"]')).toHaveAttribute("data-state", "open");
  await expect.poll(() => page.evaluate(() => window.__harness.doors.kept("Mundo/Cena.canvas", "cena", "d1")?.open)).toBe(true);
  await step();
  await expect.poll(y).toBe(300);
});
