// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens on the board (ADR 0121 step T4), as lesson 20's "Tokens" teaches
// them: a note's card made a token from the selection's tools, sized to one
// cell of the scene and held to its cells, drawn round with the note's
// initials and its bar (the note's first tracker, its value as text); its
// public face and the players' bar set in its dialog; two tokens of one
// note numbered, with what the players would read beside; made a card
// again. Also at a phone's size (390 × 844).

import { test, expect } from "./fixtures.mjs";
import { hudRound } from "./hud.mjs";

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID } } };
const ONE = { id: "g1", type: "file", file: "Goblin.md", x: 100, y: 100, width: 250, height: 60 };
const TWO = { id: "g2", type: "file", file: "Goblin.md", x: 100, y: 400, width: 250, height: 60 };
const NOTE = "---\ntipo: criatura\n---\n# Goblin\n\n```statblock\nlayout: cairn-monster\nname: Goblin\nhp: 12\nhp_current: 7\n```\n";

const nodesOf = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes;
const nodeOf = async (app, id) => (await nodesOf(app)).find((n) => n.id === id);

async function openBoard(app) {
  await app.open("");
  await app.writeOutside("Goblin.md", NOTE);
  await app.writeOutside("Cena.canvas", layout({ nodes: [SCENE, ONE, TWO], edges: [] }));
  await app.folderChanged(["Goblin.md", "Cena.canvas"], true);
  await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function makeToken(app, page, id) {
  await app.select(id);
  const tool = page.getByTestId("board-tool-token");
  await expect(tool).toHaveAccessibleName("Tornar token");
  await tool.click();
  const dialog = page.getByTestId("board-token-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a note's card made a token: one cell, held to the cells, round, with its bar and its face", async ({ app, page }) => {
      await openBoard(app);
      const dialog = await makeToken(app, page, "g1");
      await page.getByTestId("board-token-name").fill("Vulto");
      await page.getByTestId("board-token-bar").check();
      await page.getByTestId("board-token-apply").click();
      await expect(dialog).toBeHidden();
      // Written: one cell, its corner on a cell's, the face and the bar's state.
      await expect
        .poll(async () => (await nodeOf(app, "g1"))?.verso?.token ?? null, { timeout: 8000 })
        .toEqual({ size: 1, name: "Vulto", bar: true, state: "hurt", number: 1 });
      const n = await nodeOf(app, "g1");
      expect([n.width, n.height]).toEqual([70, 70]);
      expect([n.x % 70, n.y % 70]).toEqual([0, 0]);
      expect(n.color).toBeUndefined();
      // Drawn round, the note's initials, its bar's value as text.
      const token = page.locator('[data-testid="board-token"][data-token="g1"]');
      await expect(token).toBeVisible();
      await expect(token).toHaveAttribute("aria-label", /Goblin/);
      await expect(token).toHaveAttribute("aria-label", /7 de 12/);
      await expect(token.locator(".board-token-initials")).toHaveText("G");
      expect(await token.evaluate((el) => getComputedStyle(el).borderRadius)).toBe("50%");

      // A second token of the same note: both numbered, the players' name beside.
      const second = await makeToken(app, page, "g2");
      await page.getByTestId("board-token-apply").click();
      await expect(second).toBeHidden();
      // The outline lists them, each named as this viewer reads it.
      await app.boardVerb("outline", "board-tool-outline");
      const panel = page.getByTestId("board-tokens-panel");
      await expect(panel.locator('[data-token-row="g1"]')).toContainText("Goblin 1");
      await expect(panel.locator('[data-token-row="g1"]')).toContainText("jogadores: Vulto");
      await expect(panel.locator('[data-token-row="g2"]')).toContainText("Goblin 2");
      await expect(panel.locator('[data-token-row="g2"]')).toContainText("sem rosto");

      // From its row in the list, made a card again: no token key left.
      await panel.locator("li").filter({ has: page.locator('[data-token-row="g2"]') }).getByRole("button", { name: "Token", exact: true }).click();
      await page.getByTestId("board-token-unmake").click();
      await expect.poll(async () => (await nodeOf(app, "g2"))?.verso?.token ?? null, { timeout: 8000 }).toBeNull();
      await expect(page.locator('[data-token="g2"]')).toHaveCount(0);
    });

    test("a selected token shows its own panel, not Excalidraw's stroke and fill (2026-11-17)", async ({ app, page }) => {
      await openBoard(app);
      const dialog = await makeToken(app, page, "g1");
      await page.getByTestId("board-token-apply").click();
      await expect(dialog).toBeHidden();
      // In Tokens mode (the rail's, ADR 0124) the HUD is a right click's.
      await app.hud("g1");
      const panel = page.getByTestId("board-token-panel");
      await expect(panel).toBeVisible();
      await expect(panel).toContainText("Goblin");
      await expect(page.getByTestId("board-token-panel-value")).toHaveText("7 / 12");
      await expect(page.getByTestId("board-token-panel-open")).toBeVisible();
      await expect(page.locator(".excalidraw .selected-shape-actions-container .selected-shape-actions")).toBeHidden();
      // The size, one step up from the ⋯ menu: two cells on a side, held to the grid.
      await page.getByTestId("board-token-panel-menu").click();
      await panel.getByRole("menuitem", { name: "Aumentar: a próxima maior (até 8 células)" }).click();
      await expect.poll(async () => (await nodeOf(app, "g1"))?.verso?.token?.size ?? null, { timeout: 8000 }).toBe(2);
      expect((await nodeOf(app, "g1")).width).toBe(140);
      await expect(page.getByTestId("board-token-panel-size")).toHaveText(/2/);
      await page.getByTestId("board-token-panel-menu").click();
      await expect(page.getByTestId("board-token-panel-menu-list")).toHaveCount(0);
      // The bar: one less, written to the note's one value.
      await page.getByTestId("board-token-panel-less").click();
      await expect.poll(async () => (await app.file("Goblin.md")).includes("hp_current: 6"), { timeout: 8000 }).toBe(true);
      // A card that is not a token keeps no token panel.
      await app.select("g2");
      await expect(panel).toHaveCount(0);
    });
  });
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "the HUD on a phone" : "the HUD on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("a right click (a finger's second tap) on a token: round buttons beside it, its hit points above, following the view; a strip when it cannot fit", async ({ app, page }) => {
      await app.open("");
      await openBoard(app);
      const dialog = await makeToken(app, page, "g1");
      await page.getByTestId("board-token-apply").click();
      await expect(dialog).toBeHidden();
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
      // The token in the middle of the pane at 100 %.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const e = a.getSceneElements().find((x) => x.id === "g1");
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - (e.x + e.width / 2), scrollY: s.height / 2 - (e.y + e.height / 2) } });
      });
      await page.waitForTimeout(150);
      const c = await app.centerOf("g1");
      // Tokens mode (ADR 0124): a right click opens the buttons; a finger,
      // having none, taps the token selected a second time (not soon
      // enough to be a double tap, which opens its note).
      if (size) {
        await page.touchscreen.tap(c.x, c.y);
        await page.waitForTimeout(700);
        await page.touchscreen.tap(c.x, c.y);
      } else await page.mouse.click(c.x, c.y, { button: "right" });
      const token = page.locator('[data-testid="board-token"][data-token="g1"]');
      const hud = page.getByTestId("board-token-panel");
      await expect(hud).toBeVisible();
      await expect(page.getByTestId("board-token-panel-value")).toHaveText("7 / 12");
      const before = await hudRound(page, token, ".board-canvas");
      // The game master's: Esconder / Ficha on the left, ⋯ and Marcar como
      // alvo after it on the right (ADR 0124, "As built: Targets").
      expect(before.filter((q) => q.side === "left").length).toBeGreaterThanOrEqual(1);
      expect(before.filter((q) => q.side === "right").map((q) => q.label)).toEqual(["Mais ações do token", "Marcar como alvo"]);
      await expect(page.getByTestId("board-token-panel-menu")).toHaveAttribute("aria-label", "Mais ações do token");
      await expect(page.getByTestId("board-token-panel-open")).toHaveAttribute("aria-label", "Ficha");
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hud-board-${size ? "phone" : "desktop"}.png` });
      // The view moves: the HUD with it, round the token still.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { scrollX: s.scrollX - 40, scrollY: s.scrollY + 30 } });
      });
      await expect.poll(async () => Math.round((await page.getByTestId("board-token-panel-open").boundingBox()).x - before.find((q) => q.label === "Ficha").x)).toBe(-40);
      await hudRound(page, token, ".board-canvas");
      // The ⋯ menu, in its order, Tirar do board last; a click leaves the board the keys.
      await page.getByTestId("board-token-panel-menu").click();
      const menu = page.getByTestId("board-token-panel-menu-list");
      await expect(menu).toBeVisible();
      const ids = await menu.evaluate((m) => [...m.querySelectorAll("[data-testid]")].map((e) => e.dataset.testid));
      expect(ids.filter((i) => ["board-token-panel-settings", "board-token-panel-size-less", "board-token-panel-size-more", "board-token-panel-remove"].includes(i))).toEqual(["board-token-panel-settings", "board-token-panel-size-less", "board-token-panel-size-more", "board-token-panel-remove"]);
      expect(ids[ids.length - 1]).toBe("board-token-panel-remove");
      // The size row's ＋ stays inside the menu (it stuck out on the Mac, the real-app round of 2026-11-19).
      const [mb, plus] = [await menu.boundingBox(), await page.getByTestId("board-token-panel-size-more").boundingBox()];
      expect(plus.x + plus.width).toBeLessThanOrEqual(mb.x + mb.width);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hud-board-menu-${size ? "phone" : "desktop"}.png` });
      await page.getByTestId("board-token-panel-menu").click();
      await expect(menu).toHaveCount(0);
      // Zoomed in until the token is wider than the pane: one strip at the foot, one row.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        const e = a.getSceneElements().find((x) => x.id === "g1");
        const z = (s.width * 1.2) / e.width;
        a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / 2 / z - (e.x + e.width / 2), scrollY: s.height / 2 / z - (e.y + e.height / 2) } });
      });
      await expect(hud).toHaveAttribute("data-mode", "strip");
      const strip = await hud.boundingBox();
      const pane = await page.locator(".board-canvas").boundingBox();
      // At the foot (on a phone's board, over Excalidraw's own toolbar there).
      expect(strip.y + strip.height).toBeGreaterThan(pane.y + pane.height - (size ? 90 : 40));
      expect(strip.height).toBeLessThan(70);
      await expect(page.getByTestId("board-token-panel-close")).toBeVisible();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hud-board-strip-${size ? "phone" : "desktop"}.png` });
      await page.getByTestId("board-token-panel-close").click();
      await expect(hud).toHaveCount(0);
    });
  });
}

// A note dropped on a scene (ADR 0121 P1-6, the maintainer's test of
// 2026-11-18: a note dropped on the scene's map became a pin). Asked "Token
// ou cartão?": a token at once, held to the cells, one step of ⌘Z; Esc puts
// nothing; outside every scene a card, unasked; on a scene's map the pin
// is a choice.
test.describe("a note dropped on a scene", () => {
  const ANA = "# Ana\n";
  const FAR = { id: "longe", type: "text", text: "Longe", x: 1100, y: 300, width: 200, height: 60 };
  const MAP = { id: "mapa", type: "file", file: "Mapa.png", x: 0, y: 0, width: 700, height: 700, verso: { map: true } };
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
  async function openWith(app, nodes) {
    await app.open("");
    await app.page.evaluate((b) => window.__harness.core.put("Mapa.png", Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), PNG);
    await app.writeOutside("Ana.md", ANA);
    await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
    await app.folderChanged(["Ana.md", "Cena.canvas"], true);
    await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
    await app.quickOpen("Cena");
    await app.boardReady();
  }
  async function dropAna(app, page, x, y) {
    const row = page.locator('#notes li[data-path="Ana.md"]');
    await row.scrollIntoViewIfNeeded();
    const from = await row.boundingBox();
    const to = await app.toPage(x, y);
    await page.mouse.move(from.x + 20, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  }
  const anaNodes = async (app) => (await nodesOf(app)).filter((n) => n.file === "Ana.md");

  test("asked Token ou cartão?, Token focused: a token of one cell held to the cells, undone in one step", async ({ app, page }) => {
    await openWith(app, [SCENE, FAR]);
    await dropAna(app, page, 245, 245);
    const ask = page.getByRole("dialog", { name: "Token ou cartão?" });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText("Colocar «Ana» nesta cena como:");
    await expect(page.getByTestId("board-drop-ask-token")).toBeFocused();
    // No map under the drop: no pin offered.
    await expect(page.getByTestId("board-drop-ask-pin")).toHaveCount(0);
    // Every button with the app's icon (the gate of 2026-11-18).
    for (const id of ["token", "card", "cancel"]) await expect(page.getByTestId(`board-drop-ask-${id}`).locator("svg.vtt-ico")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(ask).toBeHidden();
    await expect.poll(async () => (await anaNodes(app)).length, { timeout: 8000 }).toBe(1);
    const [n] = await anaNodes(app);
    expect(n.verso.token).toEqual({ size: 1, number: 1 });
    expect([n.width, n.height]).toEqual([70, 70]);
    expect([n.x % 70, n.y % 70]).toEqual([0, 0]);
    await expect(page.locator('[data-testid="board-token"]')).toHaveCount(1);
    // What the status bar says from here on (a save's "Salvo." comes and goes).
    await page.evaluate(() => {
      const bar = document.getElementById("status");
      window.__said = [bar.textContent];
      new MutationObserver(() => window.__said.push(bar.textContent)).observe(bar, { childList: true, characterData: true, subtree: true });
    });
    const said = () => page.evaluate(() => window.__said);
    // One step of the history: ⌘Z takes the whole drop back.
    await page.locator(".board-canvas .excalidraw").focus();
    await app.key("Mod+z");
    await expect.poll(async () => (await anaNodes(app)).length, { timeout: 8000 }).toBe(0);
    // An undo of the drop is not a token "taken off the board" with a
    // Desfazer (the maintainer's test of 2026-11-18): said as undone.
    const line = page.getByTestId("board-token-gone");
    await expect(line).toHaveText("Desfeito: Ana");
    await expect(line.getByRole("button")).toHaveCount(0);
    // The status bar says it too, in place of "Ana virou um token." (it
    // stayed there after the undo, the maintainer's test of 2026-11-18).
    await expect.poll(said).toContain("Desfeito: Ana");
    await expect(page.locator("#status")).not.toHaveText(/virou um token/);
    // ⇧⌘Z: the token back, and the status bar says the redo.
    await app.key("Mod+Shift+z");
    await expect.poll(async () => (await anaNodes(app)).length, { timeout: 8000 }).toBe(1);
    await expect.poll(said).toContain("Refeito.");
    await expect(page.locator("#status")).not.toHaveText("Desfeito: Ana");
    // The next key puts the finished line away.
    await page.evaluate(() => (document.getElementById("status").textContent = "Refeito."));
    await page.keyboard.press("Escape");
    await expect(page.locator("#status")).toHaveText("");
  });

  test("Cartão puts a plain card; Esc puts nothing", async ({ app, page }) => {
    await openWith(app, [SCENE, FAR]);
    await dropAna(app, page, 245, 245);
    await expect(page.getByTestId("board-drop-ask")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("board-drop-ask")).toBeHidden();
    await page.waitForTimeout(400);
    expect(await anaNodes(app)).toHaveLength(0);
    await dropAna(app, page, 245, 245);
    await page.getByTestId("board-drop-ask-card").click();
    await expect.poll(async () => (await anaNodes(app)).length, { timeout: 8000 }).toBe(1);
    expect((await anaNodes(app))[0].verso?.token).toBeUndefined();
    expect((await anaNodes(app))[0].verso?.pin).toBeUndefined();
  });

  test("outside every scene a card, unasked", async ({ app, page }) => {
    await openWith(app, [SCENE, FAR]);
    await dropAna(app, page, 1200, 450);
    await expect.poll(async () => (await anaNodes(app)).length, { timeout: 8000 }).toBe(1);
    await expect(page.getByTestId("board-drop-ask")).toHaveCount(0);
    expect((await anaNodes(app))[0].verso?.token).toBeUndefined();
  });

  test("on the scene's map Alfinete is offered and pins the note, as before", async ({ app, page }) => {
    await openWith(app, [SCENE, MAP, FAR]);
    await dropAna(app, page, 245, 245);
    await expect(page.getByTestId("board-drop-ask-pin")).toBeVisible();
    // Three choices: the title names the three, each with its icon.
    await expect(page.getByRole("dialog", { name: "Token, cartão ou alfinete?" })).toBeVisible();
    await expect(page.getByTestId("board-drop-ask-pin").locator("svg.vtt-ico")).toHaveCount(1);
    // Tab stays in the box: from Cancelar it comes back to Token.
    await page.getByTestId("board-drop-ask-cancel").focus();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("board-drop-ask-token")).toBeFocused();
    await page.getByTestId("board-drop-ask-pin").click();
    await expect.poll(async () => (await anaNodes(app))[0]?.verso?.pin ?? null, { timeout: 8000 }).toBe(true);
  });
});

// Two tokens of one note (the maintainer's test of 2026-11-18: −2 on one
// Goblin showed on both). The first in the board's order reads the note's
// tracker; the second keeps its own hit points on itself, from the
// tracker's maximum, and says so.
test("two tokens of one note: the first the sheet's hit points, the second its own", async ({ app, page }) => {
  await app.open("");
  await app.writeOutside("Goblin.md", NOTE);
  const g1 = { ...ONE, width: 70, height: 70, verso: { token: { size: 1 } } };
  const g2 = { ...TWO, width: 70, height: 70, verso: { token: { size: 1, bar: true } } };
  await app.writeOutside("Cena.canvas", layout({ nodes: [SCENE, g1, g2], edges: [] }));
  await app.folderChanged(["Goblin.md", "Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.hud("g2");
  const panel = page.getByTestId("board-token-panel");
  const pill = panel.locator('[data-hud="pill"]');
  await expect(pill).toHaveAttribute("title", "PV deste token");
  await expect(pill).toHaveAttribute("aria-label", /^PV deste token: 12 \/ 12$/);
  await expect(page.getByTestId("board-token-panel-value")).toHaveText("12 / 12");
  await page.getByTestId("board-token-panel-less").click();
  await page.getByTestId("board-token-panel-less").click();
  await expect(page.getByTestId("board-token-panel-value")).toHaveText("10 / 12");
  // Written on the token, one board edit each; the note untouched.
  await expect.poll(async () => (await nodeOf(app, "g2"))?.verso?.token?.hp ?? null, { timeout: 8000 }).toEqual({ current: 10 });
  expect(await app.file("Goblin.md")).toContain("hp_current: 7");
  await expect(page.locator('[data-testid="board-token"][data-token="g2"]')).toHaveAttribute("aria-label", /10 de 12/);
  // The players' coarse state follows this token's own value.
  await expect.poll(async () => (await nodeOf(app, "g2"))?.verso?.token?.state ?? null, { timeout: 8000 }).toBe("hurt");
  // The first token: the sheet's.
  await app.hud("g1");
  await expect(pill).toHaveAttribute("title", "PV da ficha");
  await expect(page.getByTestId("board-token-panel-value")).toHaveText("7 / 12");
  await expect(page.locator('[data-testid="board-token"][data-token="g1"]')).toHaveAttribute("aria-label", /7 de 12/);
});
