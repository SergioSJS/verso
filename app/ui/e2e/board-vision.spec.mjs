// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision (ADR 0121 item 10, step T12), as lesson 20's "Token vision"
// teaches it, against the harness (the server's answers, with its rules):
// a player's board draws only what she was served — covered squares solid,
// explored ones one plain tint (no hatch), in sight clear, a ghost faded with its
// "last seen" mark — and says it in words; the game master's scene settings
// write `verso.scene.vision` (a change of who shares sight asked first,
// saying who gains what), the token's dialog writes `verso.token.vision`,
// the ⋯ of Névoa's sub-rail has "Reset fog" and "Forget explored" (each
// asked first), and a token clicked in Tokens mode shows only that token's
// sight with its ghosts until Esc or a click on the ground; fog mode is the
// top bar's switch (one board for everyone, ADR 0124). Sight itself is the
// server's: canaries in `crates/verso-server/src/tests_board_vision.rs`.
// Desktop and 390 × 844.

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

const PATH = "Mundo/Cena.canvas";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.7, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 400, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", ...extra } } });
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 400, height: 400 };
/** A picture of one pixel: the map's (the scene's anchor reads its hash). */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const HERO = { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 110, y: 110, width: 50, height: 50, verso: { token: { size: 1, name: "Heroína" } } };

async function furnish(app, who) {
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
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mundo/mapa.png", PNG]);
  await app.writeOutside("Mundo/Heroina.md", "# Heroína\n");
  await app.writeOutside(PATH, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Heroina.md", PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** 20 × 20 squares of 20 units packed as the core packs them. */
const pack = (page, on) =>
  page.evaluate(async (src) => {
    const f = new Function("c", "r", `return (${src})(c, r)`);
    const [cols, rows] = [20, 20];
    const p = new Uint8Array(Math.ceil((cols * rows) / 8));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (f(c, r)) p[(r * cols + c) >> 3] |= 1 << ((r * cols + c) & 7);
    const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    let bin = "";
    for (const b of z) bin += String.fromCharCode(b);
    return btoa(bin);
  }, on.toString());

/** The fog canvas's alpha round a board point (8 × 8 pixels). */
const alphaAt = (page, bx, by) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    const z = s.zoom.value * (window.devicePixelRatio || 1);
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z) - 4, Math.round((y + s.scrollY) * z) - 4, 8, 8).data;
    const a = [];
    for (let i = 3; i < d.length; i += 4) a.push(d[i]);
    return { min: Math.min(...a), max: Math.max(...a), mean: a.reduce((p, q) => p + q, 0) / a.length };
  }, [bx, by]);

const calls = (page, cmd) => page.evaluate((c) => window.__harness.sight.calls.filter(([k]) => k === c).map(([, a]) => a), cmd);
const nodeOf = async (app, id) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === id);

// "Grade…": an act of the top bar's scene chip (ADR 0124 item 10), on a
// phone too (its menu a sheet).
const sceneButton = async (page) => {
  await page.getByTestId("board-scene-bar-scene").click();
  return page.getByTestId("board-scene-bar-settings");
};

/** A mode of the rail chosen (on a phone's bottom bar, behind its ⋯ when
 *  it is there). */
async function mode(page, id) {
  const b = page.getByTestId("board-rail").getByTestId(`board-rail-${id}`);
  if ((await b.count()) > 0 && (await b.isVisible())) await b.click();
  else {
    await page.getByTestId("board-rail-more").click();
    await page.getByTestId("board-rail-menu").getByTestId(`board-rail-${id}`).click();
  }
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", id);
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const phone = size !== null;

    test("a player's board draws covered, explored one plain tint with no hatch, in sight clear, and a ghost last seen", async ({ app, page }) => {
      await furnish(app, "player");
      // As the server serves her the scene: the right half covered, the top
      // left quarter in sight, the bottom left explored; an orc last seen there.
      const bits = await pack(page, (c) => c >= 10);
      const sight = await pack(page, (c, r) => c < 10 && r < 10);
      const fog = { v: 1, step: 20, cols: 20, rows: 20, bits, sight, ghosts: [{ id: "orc", x: 40, y: 260, w: 50, h: 50, face: { name: "Orc" } }] };
      const s = scene({ vision: {}, fog });
      delete s.verso.scene.map;
      await openBoard(app, [s, HERO]);
      // A table player lands on the board, in Tokens mode (ADR 0124 item 6).
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.9 }, scrollX: 10, scrollY: 10 } }));
      const ghost = page.getByTestId("board-ghost");
      await expect(ghost).toHaveCount(1);
      await expect(ghost).toHaveAccessibleName(/Visto por último: Orc|Last seen: Orc/);
      await expect(ghost).toHaveAttribute("title", /Visto por último: Orc|Last seen: Orc/);
      // Nothing written under it (a token is pure, 2026-11-24): its words are
      // its name and tip; its clock lies inside its square.
      await expect(ghost).not.toContainText(/Visto por último|Last seen/);
      const [gb, cb] = [await ghost.boundingBox(), await ghost.locator(".board-ghost-mark").boundingBox()];
      expect(cb.x >= gb.x - 0.5 && cb.y >= gb.y - 0.5 && cb.x + cb.width <= gb.x + gb.width + 0.5 && cb.y + cb.height <= gb.y + gb.height + 0.5, `the clock ${JSON.stringify(cb)} inside the ghost ${JSON.stringify(gb)}`).toBe(true);
      // Not picked nor moved: the pointer passes through it.
      expect(await ghost.evaluate((e) => getComputedStyle(e).pointerEvents)).toBe("none");
      // Covered solid, in sight clear, explored one plain half tint: no
      // diagonal hatch (2026-11-19), told by how dark it is.
      await expect.poll(async () => (await alphaAt(page, 325, 75)).mean, { timeout: 8000 }).toBeGreaterThan(250);
      expect((await alphaAt(page, 75, 75)).max).toBeLessThan(60);
      const explored = await alphaAt(page, 75, 325);
      expect(explored.mean).toBeGreaterThan(90);
      expect(explored.mean).toBeLessThan(245);
      expect(explored.max - explored.min).toBeLessThan(12);
      // Her words, made only of what was served.
      await expect(page.getByTestId("board-fog-status")).toContainText(/Visto por último: Orc|Last seen: Orc/);
      await expect(page.getByTestId("board-fog-status")).toContainText(/à vista Heroin|in sight Heroin/);
      // Nothing of the game master's: no Névoa, no fog mode, no token view.
      await expect(page.getByTestId("board-rail-fog")).toHaveCount(0);
      await expect(page.getByTestId("board-scene-bar-fog-mode")).toHaveCount(0);
    });

    test("the game master's scene settings write the vision; a new scope is asked and told to the table first", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene(), MAP, HERO]);
      await app.select("cena");
      await (await sceneButton(page)).click();
      await page.getByTestId("board-grid-more").click();
      await expect(page.getByTestId("board-scene-dialog")).toBeVisible();
      await page.getByTestId("board-scene-vision-on").check();
      await page.getByTestId("board-scene-vision-scope").selectOption("party");
      await page.getByTestId("board-scene-apply").click();
      await expect(page.locator("#status")).toContainText(/no escuro, .* enxerga 60 ft|in the dark, .* sees 60 ft/);
      await expect.poll(async () => (await nodeOf(app, "cena")).verso.scene.vision, { timeout: 8000 }).toEqual({ scope: "party" });
      expect(await calls(page, "table_sight_scope")).toEqual([]);
      // On, the players' tokens are given sight as the quick switch gives it:
      // the heroine's (a group edits her sheet), 12 cells of 5 ft.
      expect((await nodeOf(app, "t1")).verso.token.vision).toEqual({ darkvision: 60 });
      // Per token, live, no ghosts: who gains what is said before anything changes.
      await app.select("cena");
      await (await sceneButton(page)).click();
      await page.getByTestId("board-grid-more").click();
      await page.getByTestId("board-scene-vision-scope").selectOption("token");
      await page.getByTestId("board-scene-vision-live").check();
      await page.getByTestId("board-scene-vision-ghosts").uncheck();
      await page.getByTestId("board-scene-apply").click();
      const ask = page.getByTestId("board-scene-scope-ask");
      await expect(ask).toContainText(/cada token recebe a memória dos jogadores que o movem|each token gets the memory of the players who move it/);
      await expect(ask).toContainText(/não pode ser tomado de volta|cannot be taken back/);
      await page.getByTestId("board-scene-scope-yes").click();
      await expect.poll(async () => (await nodeOf(app, "cena")).verso.scene.vision, { timeout: 8000 }).toEqual({ scope: "token", live: true, ghosts: "off" });
      expect((await calls(page, "table_sight_scope")).map((a) => a.to)).toEqual(["token"]);
      // Off: the key goes.
      await app.select("cena");
      await (await sceneButton(page)).click();
      await page.getByTestId("board-grid-more").click();
      await page.getByTestId("board-scene-vision-on").uncheck();
      await page.getByTestId("board-scene-apply").click();
      // Asked first at a table: the players would see all of it (2026-12-22).
      await page.getByTestId("board-scene-vision-off-anyway").click();
      await expect.poll(async () => (await nodeOf(app, "cena")).verso.scene.vision, { timeout: 8000 }).toBeUndefined();
    });

    test("the token's dialog writes its vision, and leaves it out at the defaults", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene(), MAP, HERO]);
      // In Tokens mode the token's buttons open on the right button, or
      // Shift+F10 with it selected (ADR 0124 item 2): the fixture's, which
      // waits for the selection to be drawn before the key (a key sent
      // before React drew a selection made from outside any event opened
      // nothing, WebKit under load, 2026-11-24).
      const hud = () => app.hud("t1");
      await hud();
      await page.getByTestId("board-token-panel-menu").click();
      await page.getByTestId("board-token-panel-settings").click();
      const dialog = page.getByTestId("board-token-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("board-token-vision")).toContainText(/Visão no escuro \(ft\)|Darkvision \(ft\)/);
      await page.getByTestId("board-token-darkvision").fill("30");
      await page.getByTestId("board-token-vision-angle").fill("90");
      await page.getByTestId("board-token-vision-facing").fill("180");
      await page.getByTestId("board-token-apply").click();
      await expect.poll(async () => (await nodeOf(app, "t1")).verso.token.vision, { timeout: 8000 }).toEqual({ darkvision: 30, angle: 90, facing: 180 });
      await hud();
      await page.getByTestId("board-token-panel-menu").click();
      await page.getByTestId("board-token-panel-settings").click();
      await page.getByTestId("board-token-darkvision").fill("");
      await page.getByTestId("board-token-vision-angle").fill("360");
      await page.getByTestId("board-token-apply").click();
      await expect.poll(async () => (await nodeOf(app, "t1")).verso.token.vision, { timeout: 8000 }).toBeUndefined();
      expect((await nodeOf(app, "t1")).verso.token.name).toBe("Heroína");
    });

    test("the fog bar's ⋯ resets the fog and forgets the explored, each asked first", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      // Névoa, the rail's mode: its sub-rail's ⋯ (a phone's bottom bar too).
      await mode(page, "fog");
      await expect(page.getByTestId("board-fog")).toBeVisible();
      await page.getByTestId("board-fog-more").click();
      await page.getByTestId("board-fog-reset").click();
      await expect(page.getByTestId("board-fog-clear-ask")).toContainText(/Os aparelhos ficam com o que já receberam|Devices keep what they already received/);
      await page.getByTestId("board-fog-clear-yes").click();
      await expect.poll(() => calls(page, "table_fog_reset")).toEqual([{ table: "Mundo", board: PATH, scene: "cena" }]);
      await expect(page.getByTestId("board-vision-told")).toHaveText(/A exploração de Cripta recomeçou|The exploration of Cripta was reset/);
      await page.getByTestId("board-fog-more").click();
      await page.getByTestId("board-fog-forget").click();
      await page.getByTestId("board-fog-clear-no").click();
      expect(await calls(page, "table_fog_forget")).toEqual([]);
      // The question takes the keyboard, on No: Esc is No, and the mode stays.
      await page.getByTestId("board-fog-more").click();
      await page.getByTestId("board-fog-forget").click();
      await expect(page.getByTestId("board-fog-clear-no")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-fog-clear-ask")).toHaveCount(0);
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "fog");
      expect(await calls(page, "table_fog_forget")).toEqual([]);
      await page.getByTestId("board-fog-more").click();
      await page.getByTestId("board-fog-forget").click();
      await page.getByTestId("board-fog-clear-yes").click();
      await expect.poll(async () => (await calls(page, "table_fog_forget")).length).toBe(1);
      await expect(page.getByTestId("board-vision-told")).toHaveText(/O explorado de Cripta foi esquecido|What was explored in Cripta was forgotten/);
      // No "players' sight" item any more: fog mode, on the bar, is it (2026-11-19).
      await page.getByTestId("board-fog-more").click();
      await expect(page.getByTestId("board-fog-players-sight")).toHaveCount(0);
      // In a scene with vision cover-all is not offered: reset exploration is.
      await expect(page.getByTestId("board-fog-cover-all")).toHaveCount(0);
      await expect(page.getByTestId("board-fog-reset")).toHaveText(/Recomeçar a exploração|Reset exploration/);
    });

    test("a token clicked shows only its sight and its ghosts, with no chip; a screen reader is told; Esc goes back (2026-11-19)", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      await page.evaluate(() => window.__harness.sight.ghosts.set("Mundo/Cena.canvas\ncena", [{ id: "orc", x: 300, y: 300, w: 50, h: 50, name: "Orc", image: "" }]));
      // Tokens mode: a click on the token selects it.
      const at = await app.centerOf("t1");
      await page.mouse.click(at.x, at.y);
      const layer = page.locator(".board-vision-ghosts");
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await expect(page.getByTestId("board-vision-told")).toHaveText(/Visão de Heroin|Heroin\S*'s view/);
      // No chip, no ghost count, no tip ("por que tem tudo isso escrito?").
      await expect(page.locator(".board-vision-view")).toHaveCount(0);
      await expect(page.getByTestId("board-vision-see-all")).toHaveCount(0);
      await expect.poll(async () => (await calls(page, "table_sight_view")).some((a) => a.token === "t1")).toBe(true);
      await expect(page.locator('[data-testid="board-ghost"][data-ghost="orc"]')).toHaveCount(1);
      await page.getByTestId("board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await expect(layer).toHaveAttribute("data-viewing", "");
      await expect(page.locator('[data-testid="board-ghost"][data-ghost="orc"]')).toHaveCount(0);
      // Picked again: its view again.
      await app.select();
      await page.waitForTimeout(100);
      await app.select("t1");
      await expect(layer).toHaveAttribute("data-viewing", "t1");
    });

    // The play test on an iPad (2026-12-23): the game master looked through
    // Ana's token in the dark and gave her a torch. His window asked her
    // sight before the change had left for the room, was answered "nothing",
    // and never asked again: "Ana sees nothing" stayed, the others drawn as
    // last seen, until he picked her anew.
    test("a torch given to the token he looks through lights his view of it, and the words that it saw nothing go", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {}, light: "dark" }), MAP, HERO]);
      await page.evaluate(() => void (window.__harness.sight.reach = 0));
      const at = await app.centerOf("t1");
      await page.mouse.click(at.x, at.y);
      const status = page.locator("#status");
      const told = page.getByTestId("board-vision-told");
      await expect(status).toHaveText(/não vê nada|sees nothing/);
      await page.waitForTimeout(1200);
      const asked = (await calls(page, "table_sight_view")).length;
      // The room has the torch a moment after the window does.
      await app.hud("t1");
      await page.getByTestId("board-token-panel-menu").click();
      await page.getByTestId("board-token-panel-menu-list").getByRole("menuitem", { name: /^(Luz|Light)/ }).click();
      await page.evaluate(() => {
        const list = document.querySelector('[data-testid="board-token-panel-menu-list"]');
        [...list.querySelectorAll('[role^="menuitem"]')].find((e) => /^(Tocha|Torch)/.test(e.textContent)).click();
        setTimeout(() => (window.__harness.sight.reach = 120), 450);
      });
      await expect(told).toHaveText(/Visão de Heroin|Heroin\S*'s view/);
      await expect(status).not.toHaveText(/não vê nada|sees nothing/);
      // Asked at once and once more when the board is still: not a stream.
      await page.waitForTimeout(1200);
      expect((await calls(page, "table_sight_view")).length - asked).toBeLessThanOrEqual(6);
    });

    // A phone's Back is an Escape too (screen/back.ts): on a real phone
    // (2026-12-23) going back from the token's menu took its view with it,
    // and no tap on the token brought it back.
    test("an Escape that closes the token's menu, or its buttons, leaves its view; the one that lets it go ends it", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      const layer = page.locator(".board-vision-ghosts");
      const at = await app.centerOf("t1");
      await page.mouse.click(at.x, at.y);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await page.mouse.click(at.x, at.y, { button: "right" });
      await page.getByTestId("board-token-panel-menu").click();
      await expect(page.getByTestId("board-token-panel-menu")).toHaveAttribute("aria-expanded", "true");
      // One thing at a press, wherever the focus is (a finger leaves it on
      // the map): the menu, the buttons, the token.
      await page.getByTestId("board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-token-panel-menu")).toHaveAttribute("aria-expanded", "false");
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await page.getByTestId("board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("board-token-panel")).toHaveCount(0);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await page.keyboard.press("Escape");
      await expect(layer).toHaveAttribute("data-viewing", "");
    });

    test("a finger on the token picked brings its view back after a tool", async ({ app, page, browserName }) => {
      test.skip(browserName !== "chromium", "the finger is chromium's own touch");
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      const layer = page.locator(".board-vision-ghosts");
      const at = await app.centerOf("t1");
      const cdp = await page.context().newCDPSession(page);
      const tap = async () => {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x, y: at.y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(500);
      };
      await tap();
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await mode(page, "fog");
      await expect(layer).toHaveAttribute("data-viewing", "");
      await mode(page, "tokens");
      await tap();
      await expect(layer).toHaveAttribute("data-viewing", "t1");
    });

    test("a token's view put away comes back with a click on the same token: after a tool, and after an Esc typed off the map (2026-12-22)", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      const layer = page.locator(".board-vision-ghosts");
      const at = await app.centerOf("t1");
      await page.mouse.click(at.x, at.y);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await mode(page, "fog");
      await expect(layer).toHaveAttribute("data-viewing", "");
      await mode(page, "tokens");
      await page.mouse.click(at.x, at.y);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      // The keyboard on a button of the top line: Esc puts the view away,
      // the token stays selected.
      await page.getByTestId("board-scene-bar-scene").focus();
      await page.keyboard.press("Escape");
      await expect(layer).toHaveAttribute("data-viewing", "");
      await page.waitForTimeout(500);
      await page.mouse.click(at.x, at.y);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
    });

    test("in a live scene the server is told of a player's drag on the way, and of its end (2026-12-22)", async ({ app, page }) => {
      await furnish(app, "player");
      const bits = await pack(page, () => false);
      const sight = await pack(page, () => true);
      const s = scene({ vision: { live: true }, fog: { v: 1, step: 20, cols: 20, rows: 20, bits, sight, ghosts: [] } });
      delete s.verso.scene.map;
      await openBoard(app, [s, HERO]);
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.9 }, scrollX: 10, scrollY: 200 } }));
      // Below the first-time tip, which lies over the top of the map.
      const at = await app.centerOf("t1");
      const cell = 50 * 0.9;
      const told = async () => (await calls(page, "table_sight_drag")).map((c) => [c.token, c.x, c.y, c.end]);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + cell, at.y, { steps: 4 });
      // Mid-drag, nothing dropped: her place one cell on, and it is no end.
      await expect.poll(async () => (await told()).some(([t, x, , end]) => t === "t1" && x >= 140 && !end), { timeout: 4000 }).toBe(true);
      expect((await told()).some(([, , , end]) => end)).toBe(false);
      await page.mouse.up();
      await expect.poll(async () => (await told()).filter(([, , , end]) => end).length, { timeout: 4000 }).toBe(1);
      // Dropped, and the token clicked at once: the end is told all the
      // same. The click put it off for good, and her sight stood there.
      const now = await app.centerOf("t1");
      await page.mouse.move(now.x, now.y);
      await page.mouse.down();
      await page.mouse.move(now.x + cell, now.y, { steps: 4 });
      await page.mouse.up();
      await page.mouse.down();
      await page.mouse.up();
      await expect.poll(async () => (await told()).filter(([, , , end]) => end).length, { timeout: 4000 }).toBe(2);
      const all = (await told()).length;
      await page.waitForTimeout(2500);
      expect((await told()).length, "nothing said after the end").toBe(all);
    });

    test("a player's token that sees nothing in a dark scene says why, once, and a lit place does not (2026-12-22)", async ({ app, page }) => {
      await furnish(app, "player");
      const bits = await pack(page, () => true);
      // In sight: the squares under her token alone (110..160 of 20 units).
      const sight = await pack(page, (c, r) => c >= 5 && c <= 7 && r >= 5 && r <= 7);
      const dark = scene({ vision: {}, light: "dark", fog: { v: 1, step: 20, cols: 20, rows: 20, bits, sight, ghosts: [] } });
      delete dark.verso.scene.map;
      await openBoard(app, [dark, HERO]);
      const said = page.getByTestId("board-dark-said");
      await expect(said).toHaveAttribute("data-shown", "1");
      await expect(said).toContainText(/Hero[ií]na não enxerga nada em volta|Hero[ií]na sees nothing around/);
      await expect(said).toBeVisible();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dark-${phone ? "phone" : "desktop"}.png` });
      // It goes by itself, and the board drawn again does not say it again.
      await expect(said).toHaveAttribute("data-shown", "0", { timeout: 9000 });
      await expect(said).toHaveAttribute("data-n", "1");
    });

    // Was "in Jogar a click on a token shows its sight with no chip, fog mode
    // is a switch on the bar, a click on the ground and Esc go back": Jogar
    // is gone (ADR 0124 R7); the same on the board, in Tokens mode.
    test("in Tokens mode a click on a token shows its sight with no chip, fog mode is a switch on the top bar, a click on the ground and Esc go back (2026-11-19)", async ({ app, page }) => {
      await furnish(app, "owner");
      await openBoard(app, [scene({ vision: {} }), MAP, HERO]);
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      const layer = page.locator(".board-vision-ghosts");
      const at = await app.centerOf("t1");
      await page.mouse.click(at.x, at.y);
      // No chip: the board's live region tells a screen reader.
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      await expect(page.getByTestId("board-vision-told")).toHaveText(/Visão de Heroin|Heroin\S*'s view/);
      await expect(page.locator(".board-vision-view")).toHaveCount(0);
      await expect.poll(async () => (await calls(page, "table_sight_view")).some((a) => a.token === "t1")).toBe(true);
      // Fog mode: a switch on the top bar (on a phone, behind its ⋯), off by
      // default; no Explorar and no players' sight switch (2026-11-19).
      if (!phone) {
        const fogMode = page.getByTestId("board-scene-bar-fog-mode");
        await expect(fogMode).toHaveAttribute("aria-pressed", "false");
        await fogMode.click();
        await expect(fogMode).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("board-scene-bar-sight")).toHaveCount(0);
        await expect(page.getByTestId("board-scene-bar-explore")).toHaveCount(0);
        await expect(layer).toHaveAttribute("data-viewing", "t1");
      }
      await page.getByTestId("board-tokens-mode").focus();
      await page.keyboard.press("Escape");
      await expect(layer).toHaveAttribute("data-viewing", "");
      // Not a double click (that opens the sheet beside the board).
      await page.waitForTimeout(500);
      await page.mouse.click(at.x, at.y);
      await expect(layer).toHaveAttribute("data-viewing", "t1");
      // A click on the ground (inside the scene, off the token) goes back.
      const ground = await app.toPage(330, 330);
      await page.mouse.click(ground.x, ground.y);
      await expect(layer).toHaveAttribute("data-viewing", "");
    });
  });
}
