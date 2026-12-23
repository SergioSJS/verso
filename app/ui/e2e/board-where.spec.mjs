// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where everyone is and the game master's call (ADR 0121 item 13; the
// maintainer, 2026-11-18: when the party splits, "tem que ser possível
// invocar o jogador pra ver o mapa certo"), the window's part: the game
// master's line in the top bar (of the scene looked at, on the one board
// since ADR 0124 R7) and the Table panel's "Onde estão", live from the
// server's event; a name takes him to that board and scene; "Chamar" sends
// the call; a token's "Chamar para cá" calls the players who edit its note;
// a player's window says where it plays and, called, is asked first (Não
// within 5 s keeps her), then shows the scene and says so, with "Voltar". The commands are
// played by the harness (`src/harness/tableWhere.ts`); the server's rules and
// canaries are `crates/verso-server/src/tests_table_where.rs`.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (id, label, x) => ({ id, type: "group", label, x, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } });
const token = (id, file, x) => ({ id, type: "file", file, x, y: 140, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } });
const CENA = { nodes: [scene("cripta", "Cripta", 0), scene("torre", "Torre", 2000), token("t1", "Mundo/Heroina.md", 2140)], edges: [] };
const OUTRO = { nodes: [scene("sala", "Salão", 0), token("t2", "Mundo/Heroina.md", 140)], edges: [] };
const NOTE = "---\ntipo: personagem\n---\n# Heroína\n";

/** A board in Obsidian's own layout. */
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

async function furnish(app, query) {
  await app.open(query);
  const files = { "Mundo/Heroina.md": NOTE, "Mundo/Cena.canvas": layout(CENA), "Mundo/Outro.canvas": layout(OUTRO) };
  for (const [p, text] of Object.entries(files)) await app.writeOutside(p, text);
  await app.folderChanged(Object.keys(files), true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    for (const p of ["Mundo/Cena.canvas", "Mundo/Outro.canvas"]) c.notes.set(p, { path: p, released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Heroina.md", { path: "Mundo/Heroina.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-bia" } });
    // Edited by the player whose window it is (Ana, in a player's window) and by Bia (the game master's window lists Bia alone).
    c.sets.set("Mundo/Heroina.md", { whole: "see", rows: new Map([["acc-ana", "edit"], ["acc-bia", "edit"]]) });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
}

/** The scene's chip in the bar (`testId`) on `id`: a press opens its menu,
 *  a press on the scene chooses it (a bare select before 2026-11-19).
 *  Nothing when it is already on it. */
async function pickScene(page, id, testId = "board-scene-bar-scene") {
  const pick = page.locator(`[data-testid='${testId}']:visible`);
  if ((await pick.getAttribute("data-value")) === id) return;
  await pick.click();
  await page.getByTestId(`${testId}-${id}`).click();
  await expect(pick).toHaveAttribute("data-value", id);
}

async function openBoard(app, name) {
  await app.quickOpen(name);
  await app.boardReady();
  await app.settledView();
}

async function openTable(app) {
  const page = app.page;
  if (page.viewportSize()?.width < 700) {
    if (!(await page.locator("body.right-open").count())) await page.locator(".bar-right").click();
  } else await page.evaluate(() => document.body.classList.remove("no-right"));
  await page.locator("#right-tabs").getByRole("tab", { name: /^Mesa/ }).click();
  return page.locator(".table-where");
}

const PEOPLE = [
  { by_id: "acc-bia", name: "Bia", board: "Mundo/Cena.canvas", scene: "cripta" },
  { by_id: "acc-bruno", name: "Bruno", board: "Mundo/Outro.canvas", scene: "sala" },
  { by_id: "acc-caio", name: "Caio", board: null, scene: null },
];
/** A call heard: asked first (ADR 0124, Juntar); with no Não in 5 s she goes. */
async function heardCall(page) {
  await expect(page.getByTestId("table-call-ask")).toBeVisible();
  await expect(page.getByTestId("table-call-ask")).toHaveCount(0, { timeout: 9000 });
}

const calls = (page) => page.evaluate(() => window.__harness.where.calls.map((c) => ({ board: c.board, scene: c.scene, who: c.who, rect: c.rect !== null })));

// "Jogar's chip: another scene is shown whole, whatever the board's view
// under Jogar" (the Mac review of 2026-11-20, M3) went with Jogar: there is
// no view under another. The chip's Ir glides the board to the scene
// chosen, fitted: e2e/board-rail-top.spec.mjs.

// The Windows round of 2026-11-19: the scene's menu in Jogar's bar was the
// system's bare select ("Torre"), unlike every other control of the bar. It
// is the bar's own chip and menu, as ⋯ is, first in the bar on every size,
// and works by keyboard as the select did (the top bar's since ADR 0124 R7).
test("the scene's menu in the bar is the bar's own chip, by pointer and by keyboard", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=owner");
  await openBoard(app, "Cena");
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar).toBeVisible();
  await expect(bar.locator("select")).toHaveCount(0);
  const pick = page.getByTestId("board-scene-bar-scene");
  // The bar's own look: the chip of the where line, and first in the bar.
  await expect(pick).toHaveClass(/\btbar-btn\b.*\bis-chip\b/);
  expect(await bar.evaluate((b) => b.firstElementChild?.contains(b.querySelector("[data-testid='board-scene-bar-scene']")))).toBe(true);
  await pickScene(page, "cripta");
  await expect(pick).toHaveAccessibleName("Cena: Cripta");
  await expect(pick).toHaveAttribute("aria-haspopup", "menu");
  await expect(pick).toHaveAttribute("aria-expanded", "false");
  // By keyboard: Enter opens on the scene shown, the arrows walk, Enter chooses.
  await pick.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByTestId("board-scene-bar-scene-menu");
  await expect(menu).toHaveAttribute("role", "menu");
  await expect(menu).toHaveAccessibleName("Cena");
  const cripta = menu.getByRole("menuitemradio", { name: "Cripta" });
  await expect(cripta).toBeFocused();
  await expect(cripta).toHaveAttribute("aria-checked", "true");
  await expect(menu.getByRole("menuitemradio", { name: "Torre" })).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitemradio", { name: "Torre" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(pick).toHaveAttribute("data-value", "torre");
  await expect(pick).toHaveAccessibleName("Cena: Torre");
  // A scene picked, the board takes the keys (ADR 0124, UX 10 and M2 of the
  // real-app test of 2026-11-21).
  await expect(page.getByTestId("board-tokens-mode")).toBeFocused();
  // Esc closes it with nothing chosen, the focus back on the chip.
  await pick.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(pick).toBeFocused();
  await expect(pick).toHaveAttribute("data-value", "torre");
});

test("the game master sees where everyone is, live, goes there, and calls", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=owner");
  await openBoard(app, "Cena");
  await pickScene(page, "cripta");
  // Nobody listed yet: the line says so.
  await expect(page.getByTestId("board-play-where-here")).toHaveText("Nesta cena: ninguém");
  await page.evaluate((p) => window.__harness.where.told(p, "Mundo"), PEOPLE);
  await expect(page.getByTestId("board-play-where-here")).toHaveText("Nesta cena: Bia");
  // Another board's scene read from its file; one out of any scene.
  await expect(page.getByTestId("board-play-where-else")).toHaveText("· Em outra: Bruno (Salão · Outro), Caio (fora de cena)");
  // Cut by a narrow row, the whole line is still its tooltip and its name.
  await expect(page.getByTestId("board-play-where")).toHaveAttribute("title", "Nesta cena: Bia · Em outra: Bruno (Salão · Outro), Caio (fora de cena)");
  // The game master's window says where the table plays: the server lists it to
  // no one, and a player who comes with no tab lands there (2026-12-22).
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual({ table: "Mundo", board: "Mundo/Cena.canvas", scene: "cripta" });

  // The Table panel's list, the same people.
  const list = await openTable(app);
  await expect(list).toBeVisible();
  await expect(list.locator(".table-where-row")).toHaveCount(3);
  await expect(list.locator('.table-where-row[data-who="acc-bia"] .table-where-place')).toHaveText("Cripta");
  await expect(list.locator('.table-where-row[data-who="acc-caio"] .table-where-place')).toHaveText("fora de cena");
  await expect(list.locator('.table-where-row[data-who="acc-caio"] .table-where-go')).toBeDisabled();
  // Live: Bia moves to the tower.
  await page.evaluate((p) => window.__harness.where.told([{ ...p[0], scene: "torre" }, p[1], p[2]], "Mundo"), PEOPLE);
  await expect(list.locator('.table-where-row[data-who="acc-bia"] .table-where-place')).toHaveText("Torre");
  // With the panel open the line may have become its chip (short of room): either says it.
  await expect(page.locator('[data-testid="board-play-where-here"], [data-testid="board-play-where-chip"]').first()).toHaveText(/^(Nesta cena: ninguém|0 aqui · 3 fora)$/);
  // Calling Bia from the panel: to the scene he looks at. (Chamar todos is
  // not on the rail's bar: Trazer todos aqui is the one call, and it calls
  // those elsewhere too — against a server, e2e-server/board-rail.spec.mjs.)
  await list.getByRole("button", { name: "Chamar Bia para a cena que você está jogando" }).click();
  await expect.poll(() => calls(page)).toEqual([{ board: "Mundo/Cena.canvas", scene: "cripta", who: "acc-bia", rect: false }]);
  await expect(page.getByTestId("board-play-call-all")).toHaveCount(0);
  // A name takes him there: the other board, on its scene. The Table panel
  // put away first, so the line has room for Bruno's name.
  await page.evaluate(() => document.body.classList.add("no-right"));
  await page.getByTestId("board-play-where-else").getByRole("button", { name: "Bruno (Salão · Outro)" }).click();
  await expect(page.getByRole("toolbar", { name: "Cena: Salão" })).toBeVisible();
});

test("a token's ⋯ calls the players who edit its note to its scene", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=owner");
  await openBoard(app, "Cena");
  await pickScene(page, "torre");
  await app.settledView();
  const tok = page.locator('[data-testid="board-token"][data-token="t1"]');
  await expect(tok).toBeVisible();
  // Tokens mode: the right button opens its round buttons (ADR 0124 R2).
  const b = await app.centerOf("t1");
  await page.mouse.click(b.x, b.y, { button: "right" });
  await page.getByTestId("board-token-panel-menu").click();
  await page.getByTestId("board-token-panel-call").click();
  await expect.poll(() => calls(page)).toEqual([{ board: "Mundo/Cena.canvas", scene: "torre", who: "acc-bia", rect: true }]);
});

test("a player's window says where it plays, and the call opens the scene with a way back", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=player");
  await openBoard(app, "Cena");
  // A table player lands on the board, in Tokens mode; her window says which scene.
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  await expect(page.getByTestId("board-play")).toHaveCount(0);
  const scene = await page.getByTestId("board-scene-bar-scene").getAttribute("data-value");
  const start = { table: "Mundo", board: "Mundo/Cena.canvas", scene };
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual(start);
  // No list, no calls for her.
  await expect(page.getByTestId("board-play-where")).toHaveCount(0);
  await expect(page.getByTestId("board-play-call-all")).toHaveCount(0);
  // The game master calls her to another board's scene: asked first.
  await page.evaluate(() => window.__harness.where.summoned("Mundo/Outro.canvas", "sala", [0, 0, 300, 300], "Mundo"));
  await heardCall(page);
  await expect(page.getByTestId("board-called-said")).toHaveText("O mestre te chamou para Salão.");
  await expect(page.getByRole("toolbar", { name: "Cena: Salão" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual({ table: "Mundo", board: "Mundo/Outro.canvas", scene: "sala" });
  // Voltar and the close with the app's icons (the gate of 2026-11-18), never a bare ×.
  await expect(page.getByTestId("board-called-back").locator("svg.vtt-ico")).toHaveCount(1);
  await expect(page.getByTestId("board-called-dismiss").locator("svg.vtt-ico")).toHaveCount(1);
  await expect(page.getByTestId("board-called-dismiss")).not.toHaveText("×");
  // Back: the board and scene she was in.
  await page.getByTestId("board-called-back").click();
  await expect(page.locator("[data-testid='board-scene-bar-scene']:visible")).toHaveAttribute("data-value", scene);
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual(start);
});

// The play test of 2026-12-23: twenty minutes after a call and a bring their
// notes still lay over the players' map; nobody at a table closes them.
test("a call's note goes by itself once there was time to read it, and not while the pointer is in it", async ({ app, page }) => {
  await page.clock.install();
  await furnish(app, "?vault=empty&table=player");
  await openBoard(app, "Cena");
  await page.evaluate(() => window.__harness.where.summoned("Mundo/Outro.canvas", "sala", null, "Mundo"));
  await heardCall(page);
  const note = page.getByTestId("board-called-note");
  await expect(note).toBeVisible();
  await page.getByTestId("board-called-said").hover();
  await page.clock.runFor(30_000);
  await expect(note).toBeVisible();
  await page.mouse.move(5, 5);
  await page.clock.runFor(10_000);
  await expect(note).toBeVisible();
  await page.clock.runFor(12_000);
  await expect(note).toHaveCount(0);
});

// The maintainer's test of 2026-11-18: Ana in "Ver o board" on the scene he
// played was listed "Em outra: Ana (Cripta dos Sussurros)". On the one board
// (ADR 0124 R7) her window says the scene its bar names; his line puts her
// in this scene.
test("a player's window says the scene its bar names: the game master's line has her in this scene", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=player");
  await openBoard(app, "Cena");
  await expect(page.getByTestId("board-play")).toHaveCount(0);
  const bar = page.getByTestId("board-scene-bar-scene");
  await expect(bar).toBeVisible();
  const named = await bar.getAttribute("data-value");
  expect(named).not.toBe("");
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual({ table: "Mundo", board: "Mundo/Cena.canvas", scene: named });
  // The bar on another scene: the window says so.
  const other = named === "cripta" ? "torre" : "cripta";
  await pickScene(page, other);
  await expect.poll(() => page.evaluate(() => window.__harness.where.said.at(-1))).toEqual({ table: "Mundo", board: "Mundo/Cena.canvas", scene: other });
});

test("the game master's line: a player on his board and scene is in this scene, wherever her window looks from", async ({ app, page }) => {
  await furnish(app, "?vault=empty&table=owner");
  await openBoard(app, "Cena");
  await pickScene(page, "cripta");
  await page.evaluate(() => window.__harness.where.told([{ by_id: "acc-ana", name: "Ana", board: "Mundo/Cena.canvas", scene: "cripta" }], "Mundo"));
  await expect(page.getByTestId("board-play-where-here")).toHaveText("Nesta cena: Ana");
  await expect(page.getByTestId("board-play-where-else")).toHaveCount(0);
});

// The maintainer's test of 2026-11-18: Bruno, called to Torre while his
// token stood in Cripta, saw a black screen and no word of why.
test("a called player whose token is in another scene is told so", async ({ app, page }, info) => {
  await furnish(app, "?vault=empty&table=player");
  await openBoard(app, "Cena");
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
  // Her token stands in Torre; she is called to Cripta (asked first).
  await page.evaluate(() => window.__harness.where.summoned("Mundo/Cena.canvas", "cripta", null, "Mundo"));
  await heardCall(page);
  await expect(page.getByTestId("board-called-said")).toContainText("O mestre te chamou para Cripta.");
  await expect(page.getByTestId("board-called-mine")).toHaveText("Seu token está em Torre: aqui você só vê o que o mestre mostrar.");
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/summon-token-elsewhere-desktop.png` });
  // Called to the scene her token is in: no such line.
  await page.getByTestId("board-called-dismiss").click();
  await page.evaluate(() => window.__harness.where.summoned("Mundo/Cena.canvas", "torre", null, "Mundo"));
  await heardCall(page);
  await expect(page.getByTestId("board-called-said")).toHaveText("O mestre te chamou para Torre.");
  await expect(page.getByTestId("board-called-mine")).toHaveCount(0);
});

/** Every name of the line seen whole, or the line a chip (the real round of
 *  2026-11-18: "Nesta cena: …" and every name gone). */
async function noNameCut(page) {
  const chip = page.getByTestId("board-play-where-chip");
  if (await chip.count()) return "chip";
  const line = page.getByTestId("board-play-where");
  const cut = await line.evaluate((e) => {
    const box = e.getBoundingClientRect();
    const names = [...e.querySelectorAll(".board-play-where-name")].map((n) => n.getBoundingClientRect());
    return { over: e.scrollWidth > e.clientWidth + 1, out: names.filter((r) => r.right > box.right + 0.5 || r.width < 1).length };
  });
  expect(cut, "a name cut off the line").toEqual({ over: false, out: 0 });
  return await line.getAttribute("data-form");
}

test("at 1500 px with the Table panel open the line keeps every name: icons for its words, then a chip that lists them", async ({ app, page }, info) => {
  await furnish(app, "?vault=empty&table=owner");
  await openBoard(app, "Cena");
  await pickScene(page, "cripta");
  await page.evaluate((p) => window.__harness.where.told(p, "Mundo"), PEOPLE);
  // The panel put away: every word fits.
  await page.evaluate(() => document.body.classList.add("no-right"));
  await expect(page.getByTestId("board-play-where")).toHaveAttribute("data-form", "full");
  expect(await noNameCut(page)).toBe("full");
  // The panel open (the shot of the real round): no name is cut.
  await openTable(app);
  await expect.poll(() => noNameCut(page)).not.toBe("full");
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/where-1500-panel.png` });
  // Narrower still (a sheet beside the board): the chip, its count, its list.
  await page.setViewportSize({ width: 1100, height: 1000 });
  const chip = page.getByTestId("board-play-where-chip");
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText("1 aqui · 2 fora");
  await expect(chip).toHaveAttribute("aria-label", /^Onde estão os jogadores: 1 nesta cena, 2 em outra/);
  await chip.click();
  const menu = page.getByTestId("board-play-where-chip-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Nesta cena");
  await expect(menu.getByTestId("board-play-where-item-acc-bia")).toHaveText("Bia");
  await expect(menu.getByTestId("board-play-where-item-acc-caio")).toHaveText("Caio (fora de cena)");
  if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/where-chip-open.png` });
  // A name takes him there.
  await menu.getByTestId("board-play-where-item-acc-bruno").click();
  await expect(page.getByRole("toolbar", { name: "Cena: Salão" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the game master's line is a chip on the bar: who is here and away at a glance, the names one tap away", async ({ app, page }, info) => {
    await furnish(app, "?vault=empty&table=owner");
    await openBoard(app, "Cena");
    await pickScene(page, "cripta");
    await page.evaluate((p) => window.__harness.where.told(p, "Mundo"), PEOPLE);
    await expect(page.getByTestId("board-play-where")).toHaveCount(0);
    const chip = page.getByTestId("board-play-where-chip");
    await expect(chip).toBeInViewport({ ratio: 1 });
    await expect(chip).toHaveText("1 aqui · 2 fora");
    // The scene's name whole beside it: a phone had room for "Ca…" alone.
    const name = page.locator(".board-play-scene-name");
    await expect(name).toHaveText("Cripta");
    expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/E-scene-chip.png` });
    // Not behind More any more.
    await page.getByTestId("board-scene-bar-more").click();
    await expect(page.getByTestId("board-scene-bar-more-menu")).not.toContainText("Bruno");
    await page.keyboard.press("Escape");
    await chip.click();
    const menu = page.getByTestId("board-play-where-chip-menu");
    await expect(menu).toBeInViewport();
    await expect(menu).toContainText("Nesta cena");
    await expect(menu.getByTestId("board-play-where-item-acc-bia")).toHaveText("Bia");
    await expect(menu.getByTestId("board-play-where-item-acc-bruno")).toHaveText("Bruno (Salão · Outro)");
    await expect(menu.getByTestId("board-play-where-item-acc-caio")).toHaveText("Caio (fora de cena)");
    if (process.env.SHOTS && info.project.name === "chromium") await page.screenshot({ path: `${process.env.SHOTS}/where-chip-phone.png` });
    await menu.getByTestId("board-play-where-item-acc-bruno").click();
    await expect(page.getByRole("toolbar", { name: "Cena: Salão" })).toBeVisible();
  });

  test("a called player whose token is in another scene is told so, on a phone too", async ({ app, page }) => {
    await furnish(app, "?vault=empty&table=player");
    await openBoard(app, "Cena");
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await page.evaluate(() => window.__harness.where.summoned("Mundo/Cena.canvas", "cripta", null, "Mundo"));
    await heardCall(page);
    await expect(page.getByTestId("board-called-mine")).toHaveText("Seu token está em Torre: aqui você só vê o que o mestre mostrar.");
    await expect(page.getByTestId("board-called-note")).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/summon-token-elsewhere-phone.png` });
  });
});
