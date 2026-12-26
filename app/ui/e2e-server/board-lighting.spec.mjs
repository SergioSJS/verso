// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Dynamic lighting at a real server's table (ADR 0121 item 11, step T13):
// a game master's dark scene with vision, a lamp of his near a card, another
// card in the dark; a player whose token sees the whole room. In her own
// browser she is shown the lit card and never the unlit one, and nothing of
// the lighting reaches her window — no light, its id, place, radius or
// colour, nor the scene's darkness — on any frame of its websocket. The
// server's rules and canaries: crates/verso-server/src/tests_board_light.rs.

import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
const boardOf = (extra = {}, color = "#a1b2c3") => JSON.stringify({
  nodes: [
    {
      id: "cena",
      type: "group",
      label: "Cripta",
      x: 0,
      y: 0,
      width: 700,
      height: 700,
      verso: { scene: { version: 1, grid: GRID, vision: {}, light: "dark", lights: [{ id: "zqlamp", x: 105, y: 525, bright: 1.5, dim: 3, color }], ...extra } },
    },
    { id: "aceso", type: "text", text: "aceso", x: 70, y: 490, width: 70, height: 70 },
    { id: "zqescuro", type: "text", text: "zqescuro", x: 490, y: 490, width: 70, height: 70 },
    { id: "t-ana", type: "file", file: "Ficha.md", x: 70, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
  ],
  edges: [],
});
const board = boardOf();
/** What never reaches her: the light and the scene's darkness, the unlit card. */
const NEVER = ["zqlamp", "a1b2c3", "zqescuro"];
/** And no key of the lighting on the wire (her page may say "light" of its theme). */
const KEYS = ['"lights"', '"light":"dark"', '"darkvision"', '"flicker"', '"bright"'];

/** How bright her light canvas is at a board point (0 to 255): the dark
 *  over her board, and the glow where she is served one. Not its alpha:
 *  the glow is laid with one of its own since the darkness is lifted by
 *  the veil's picture (2026-12-22). */
const lightAt = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-light"]');
    if (!c || c.width === 0) return 255;
    const dpr = c.width / c.getBoundingClientRect().width;
    const z = s.zoom.value;
    const [r, g, b] = c.getContext("2d").getImageData(Math.round((bx + s.scrollX) * z * dpr), Math.round((by + s.scrollY) * z * dpr), 1, 1).data;
    return (r + g + b) / 3;
  }, [x, y]);

async function openBoard(page, folder, least) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Cena");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await box.press("Enter");
  await page.waitForFunction((n) => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= n && window.__VERSO_TEST__.board.getAppState().width > 0, least, { timeout: 30_000 });
}

const ids = (page) => page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).filter((e) => !e.isDeleted).map((e) => e.id));

test.describe("a player in a dark scene", () => {
  test.setTimeout(180_000);
  let opened;
  test.beforeEach(() => {
    opened = [];
  });
  test.afterEach(async () => {
    for (const c of opened) await c.close().catch(() => {});
  });

  test("she is shown what her token sees lit, and nothing of the lights", async ({ browser, page: gm }, info) => {
    const tag = info.project.name;
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Luz ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Luz ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: board });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-luz-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    const heard = [];
    ana.page.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(String(f.payload))));
    await openBoard(gm, folder.id, 4);
    await openBoard(ana.page, folder.id, 2);
    // The lit card comes; the unlit one never does.
    await expect.poll(() => ids(ana.page), { timeout: 30_000 }).toContain("aceso");
    await ana.page.waitForTimeout(1000);
    expect(await ids(ana.page)).not.toContain("zqescuro");
    // Her map is drawn dark (Escuro: the level is no secret, only its
    // number reaches her), and the lamp's glow lifts it where she sees it
    // lit; the unlit corner stays dark. Drawn from her served squares only.
    await ana.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.6 }, scrollX: 20, scrollY: 20 } }));
    await expect.poll(() => ana.page.getByTestId("board-scene-light").getAttribute("data-lit"), { timeout: 15_000 }).toBe("1");
    await expect.poll(() => lightAt(ana.page, 525, 525), { timeout: 15_000 }).toBeLessThan(60);
    await expect.poll(async () => (await lightAt(ana.page, 105, 525)) - (await lightAt(ana.page, 525, 525)), { timeout: 15_000 }).toBeGreaterThan(60);
    // A picture of her window for the maintainer, when run by scripts/check-e2e.sh.
    if (fs.existsSync("/out/e2e-server")) {
      fs.mkdirSync("/out/e2e-server/lighting-visual-shots", { recursive: true });
      await ana.page.screenshot({ path: `/out/e2e-server/lighting-visual-shots/player-escuro-${tag}.png` });
      await gm.screenshot({ path: `/out/e2e-server/lighting-visual-shots/gm-escuro-${tag}.png` });
    }
    // The game master's own window holds them all.
    expect(await ids(gm)).toEqual(expect.arrayContaining(["aceso", "zqescuro", "cena"]));
    const page = await ana.page.content();
    const frames = heard.join("\n");
    for (const word of NEVER) {
      expect(page, word).not.toContain(word);
      expect(frames, word).not.toContain(word);
    }
    for (const key of KEYS) expect(frames, key).not.toContain(key);
  });

  // Each light in its own colour (ADR 0121 item 11, DECIDED 2026-11-21):
  // the scene's switch on, her glow is painted in the lamp's colour (a
  // blue lamp: blue, not the warm glow), served as her squares by colour;
  // never the lamp itself, its id, place or radius, nor the switch.
  test("with the scene's colours on, her glow is the lamp's colour and still nothing of the light", async ({ browser, page: gm }, info) => {
    const tag = info.project.name;
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Cor ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Cor ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: boardOf({ hues: true }, "#2050ff") });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-cor-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    const heard = [];
    ana.page.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(String(f.payload))));
    await openBoard(gm, folder.id, 4);
    await openBoard(ana.page, folder.id, 2);
    await expect.poll(() => ids(ana.page), { timeout: 30_000 }).toContain("aceso");
    await ana.page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.6 }, scrollX: 20, scrollY: 20 } }));
    await expect.poll(() => ana.page.getByTestId("board-scene-light").getAttribute("data-lit"), { timeout: 15_000 }).toBe("1");
    const rgbAt = (x, y) =>
      ana.page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const c = document.querySelector('[data-testid="board-scene-light"]');
        const dpr = c.width / c.getBoundingClientRect().width;
        const z = s.zoom.value;
        const d = c.getContext("2d").getImageData(Math.round((bx + s.scrollX) * z * dpr), Math.round((by + s.scrollY) * z * dpr), 1, 1).data;
        return { r: d[0], g: d[1], b: d[2], a: d[3] };
      }, [x, y]);
    await expect.poll(async () => { const p = await rgbAt(105, 525); return p.b - p.r; }, { timeout: 15_000 }).toBeGreaterThan(60);
    const frames = heard.join("\n");
    for (const word of ["zqlamp", "zqescuro", '"hues"']) expect(frames, word).not.toContain(word);
    for (const key of KEYS) expect(frames, key).not.toContain(key);
  });
});
