// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Dynamic lighting (ADR 0121 item 11, step T13), as lesson 20's
// "Iluminação" teaches it, in a folder of this computer (solo play: the
// host's sight, `harness/solo.ts`, whose rule is discs: a token sees a disc,
// a dark scene only what a light's disc holds), on the board with the mode
// rail (ADR 0124's Iluminação mode):
//
// - the game master picks Iluminação: its sub-rail holds the scene's
//   darkness, Dia · Penumbra · Escuro, Dia pressed;
// - a click puts a light (a torch's radii in the grid's units) written in
//   `verso.scene.lights`, drawn as an amber disc with its radii; picked,
//   its bright and dim radii set in its balloon;
// - Escuro writes `verso.scene.light`; in fog mode the party's fog then
//   covers what its sight holds unlit and leaves the lit floor clear
//   (painted pixels), as a player would be shown it; daylight again shows
//   it all;
// - the token's dialog writes its light and darkvision.
//
// Desktop and 390 × 844, light and dark themes. What the server serves a
// player is its own canary: `crates/verso-server/src/tests_board_light.rs`.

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
const SCENE = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 800, height: 400, verso: { scene: { version: 1, grid: GRID, map: "mapa", vision: {} } } };
const MAP = { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 800, height: 400 };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEgAF/QualzQAAAABJRU5ErkJggg==";
const ANA = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 50, y: 50, width: 50, height: 50, verso: { token: { size: 1, name: "Ana", party: true } } };

async function openBoard(app, rail = true) {
  if (rail) await app.page.addInitScript(() => localStorage.setItem("verso.board.rail", "1"));
  await app.open("?vault=empty");
  await app.page.evaluate(([p, b]) => window.__harness.core.put(p, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), ["Mundo/mapa.png", PNG]);
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await app.writeOutside(PATH, layout({ nodes: [SCENE, MAP, ANA], edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", PATH, "Mundo/mapa.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
  await app.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.8 }, scrollX: 20, scrollY: 60 } }));
  // The host's sight: Ana's disc holds the whole left half of the scene.
  await app.page.evaluate(() => (window.__harness.solo.reach = 400));
}

const sceneNode = async (app) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === "cena");
const nodeOf = async (app, id) => JSON.parse(await app.file(PATH)).nodes.find((n) => n.id === id);

/** The scene layer's pixel at a board point: its alpha, and whether it is amber. */
const pixel = (page, bx, by) =>
  page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-grid"]');
    if (!c) return null;
    const dpr = c.width / c.getBoundingClientRect().width;
    const z = s.zoom.value;
    const d = c.getContext("2d").getImageData(Math.round((x + s.scrollX) * z * dpr), Math.round((y + s.scrollY) * z * dpr), 1, 1).data;
    return { a: d[3], amber: d[3] > 150 && d[0] > 170 && d[0] - d[2] > 90 };
  }, [bx, by]);

/** A switch of the board's bar, behind its ⋯ when the bar is short. */
async function press(page, id) {
  const b = page.getByTestId(id).first();
  if (await b.isVisible()) return b.click();
  await page.getByTestId("board-scene-bar-more").first().click();
  await page.getByTestId("board-scene-bar-more-menu").getByTestId(id).click();
}

/** A rail mode, behind the phone's ⋯ when it holds it. */
async function mode(page, id) {
  const b = page.getByTestId(`board-rail-${id}`);
  if ((await b.count()) === 0 || !(await b.isVisible())) await page.getByTestId("board-rail-more").click();
  await page.getByTestId(`board-rail-${id}`).click();
}

/** A click (a tap on a phone) at a board point. */
async function at(page, phone, bx, by) {
  const p = await page.evaluate(([x, y]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".board-canvas").getBoundingClientRect();
    return { x: r.left + (x + s.scrollX) * s.zoom.value, y: r.top + (y + s.scrollY) * s.zoom.value };
  }, [bx, by]);
  if (phone) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

for (const size of [null, { width: 390, height: 844 }])
  for (const theme of ["light", "dark"])
    test.describe(`${size ? "on a phone" : "on a desktop"}, ${theme}`, () => {
      if (size) test.use({ viewport: size, hasTouch: true });
      const phone = size !== null;

      test("Iluminação: a light put and sized, the scene made dark, the party's fog covers what is unlit", async ({ app, page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await openBoard(app);
        await expect(page.getByTestId("board-rail")).toBeVisible();
        // Fog mode: the party's fog as a player would be shown it.
        await press(page, "board-scene-bar-fog-mode");
        const ghosts = page.locator(".board-vision-ghosts");
        await expect.poll(async () => Number((await ghosts.getAttribute("data-players-fog")) ?? 0), { timeout: 8000 }).toBeGreaterThan(0);
        // In daylight Ana sees the floor south of her, far from any light.
        await expect.poll(async () => (await pixel(page, 115, 285))?.a ?? 255, { timeout: 8000 }).toBeLessThan(40);
        const clear = (await pixel(page, 115, 285)).a;

        await mode(page, "light");
        await expect(page.getByTestId("board-lights")).toBeVisible();
        await expect(page.getByTestId("board-rail-sub")).toBeVisible();
        await expect(page.getByTestId("board-light-level-daylight")).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("board-light-count")).toHaveText(/Nenhuma luz|No light/);
        // A light put east of her, on its cell's centre: a torch to start.
        await at(page, phone, 310, 110);
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.lights?.length ?? 0).toBe(1);
        const put = (await sceneNode(app)).verso.scene.lights[0];
        expect(put).toMatchObject({ x: 325, y: 125, bright: 20, dim: 40 });
        expect(put.id).toMatch(/^lt-[0-9a-f]{8}$/);
        await expect(page.getByTestId("board-light-picked")).toBeVisible();
        // A small card, nothing alone on a wrapped line (the real-Mac
        // review of 2026-11-23): Remover on its top row, beside the name.
        {
          const card = await page.getByTestId("board-light-picked").boundingBox();
          const rm = await page.getByTestId("board-light-remove").boundingBox();
          expect(rm.y - card.y, "Remover on the card's top row").toBeLessThan(16);
          if (process.env.SHOTS) await page.getByTestId("board-light-picked").screenshot({ path: `${process.env.SHOTS}/light-card-${test.info().project.name}-${phone ? "phone" : "desk"}.png` });
        }
        // Its radii set: bright 5 ft, dim 10 ft (100 board units).
        // A field writes when the edit is done (Enter or leaving it; Fable
        // 2026-11-21 board-ui I4), never per keystroke.
        await page.getByTestId("board-light-bright").fill("5");
        await page.waitForTimeout(150);
        expect((await sceneNode(app))?.verso?.scene?.lights?.[0]?.bright, "nothing written while typed").toBe(20);
        await page.getByTestId("board-light-bright").press("Enter");
        // Written before the next field: the balloon is drawn again from the
        // light changed, and a fill into the field it replaced was lost.
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.lights?.[0]?.bright).toBe(5);
        await page.getByTestId("board-light-dim").fill("10");
        await page.getByTestId("board-light-dim").press("Enter");
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.lights?.[0]?.dim).toBe(10);
        // What is said follows the radii set (the real-app retest of
        // 2026-11-22: it kept the old ones until the next act).
        await expect(page.getByTestId("board-light-said")).toHaveText(/(luz forte até|bright light to) 5 ft, (penumbra até|dim to) 10 ft/);
        // Drawn for him: the amber disc where it stands.
        await expect.poll(async () => (await pixel(page, 325, 125))?.amber ?? false).toBe(true);
        expect(await page.locator('[data-testid="board-scene-grid"]').getAttribute("data-lights")).toBe("1");

        // Escuro: the floor south of her is unlit — out of her sight now,
        // only explored (she saw it by day): tinted; the lit floor clear.
        await page.getByTestId("board-light-level-dark").click();
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBe("dark");
        await expect(page.getByTestId("board-light-level-dark")).toHaveAttribute("aria-pressed", "true");
        await expect.poll(async () => (await pixel(page, 115, 285))?.a ?? 0, { timeout: 8000 }).toBeGreaterThan(clear + 25);
        // Leaving the mode: the light's disc goes, what it lights stays clear.
        await mode(page, "tokens");
        await expect(page.getByTestId("board-lights")).toHaveCount(0);
        await expect.poll(async () => (await pixel(page, 305, 140))?.a ?? 255, { timeout: 8000 }).toBeLessThan(40);
        // Daylight again: all she sees is clear.
        await mode(page, "light");
        await page.getByTestId("board-light-level-daylight").click();
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.light).toBeUndefined();
        await expect.poll(async () => (await pixel(page, 115, 285))?.a ?? 255, { timeout: 8000 }).toBeLessThan(40);
        // The light removed: the key goes with the last.
        await at(page, phone, 325, 125);
        await page.getByTestId("board-light-remove").click();
        await expect.poll(async () => (await sceneNode(app))?.verso?.scene?.lights).toBeUndefined();
      });

      if (!phone && theme === "light")
        test("the token's dialog writes the light it carries and its darkvision", async ({ app, page }) => {
          await openBoard(app, false);
          // Its HUD as Tokens mode opens it (a left click only selects, R7).
          await app.hud("t-ana");
          await page.getByTestId("board-token-panel-menu").click();
          await page.getByTestId("board-token-panel-settings").click();
          const dialog = page.getByTestId("board-token-dialog");
          await expect(dialog).toBeVisible();
          await expect(dialog.getByTestId("board-token-light")).toContainText("Luz que carrega");
          await dialog.getByTestId("board-token-light-bright").fill("20");
          await dialog.getByTestId("board-token-light-dim").fill("40");
          await dialog.getByTestId("board-token-darkvision").fill("60");
          await dialog.getByTestId("board-token-apply").click();
          await expect.poll(async () => (await nodeOf(app, "t-ana"))?.verso?.token?.light).toEqual({ flicker: true, bright: 20, dim: 40 });
          expect((await nodeOf(app, "t-ana")).verso.token.vision).toEqual({ darkvision: 60 });
        });
    });
