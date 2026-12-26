// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The polish round of 2026-11-19, as lesson 20 teaches it: the maintainer
// looked for how to turn a dropped map into a scene in the right-click
// menu, then took "Usar como mapa" for it, and read its lock as "locked".
// One concept, the scene ("deveria ser uma solução só, VTTs fazem isso
// juntos"): a picture or a frame offers "Fazer uma cena", its name shown,
// in the corner, the right-click menu and a phone's selection bar; "Sem
// grade" keeps the scale; a note is pinned on a scene's map; a map an
// earlier version marked is turned into a scene by the user's act, one
// undo step. Hidden from the players is the eye struck through, as the
// token's. The corner's tools are icons alone with a quick tip (the triage
// of 2026-11-19: names beside them folded and unfolded at every frame); the
// way into a scene says its name in the right-click menu and on a phone.
//
// SHOTS=<dir> the corner is photographed.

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

const PICTURE = { id: "foto", type: "file", file: "Mapa.png", x: 0, y: 0, width: 800, height: 600 };
const OLD_MAP = { ...PICTURE, verso: { map: true, locked: true, groups: ["g"] } };
const PIN = { id: "taverna", type: "file", file: "Taverna.md", x: 300, y: 300, width: 32, height: 32, verso: { pin: true, groups: ["g"] } };
const UNDO = "ControlOrMeta+z";
/** The eye struck through: its slash. */
const SLASH = "M3 13 13 3";

const nodesOf = async (app) => JSON.parse(await app.file("Cena.canvas")).nodes;
const bySave = async (check) => expect.poll(check, { timeout: 8000 }).toBeTruthy();
/** The scene's item in whichever menu a right-click opened: Excalidraw's
 *  (a frame, a locked map) or the window's own picture menu (a picture
 *  card, main.ts), which asks the board first. */
const sceneItem = (page, text) => page.locator('[data-testid="board-menu-scene"], .menu:not([hidden]) [role="menuitem"]').filter({ hasText: text });
const frames = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.type === "frame" && !e.isDeleted).length);

async function openBoard(app, nodes, query = "") {
  await app.open(query);
  // A flat map of 800 × 600 pixels: one of its pixels is one unit of the card.
  await app.page.evaluate(async (p) => {
    const c = new OffscreenCanvas(800, 600);
    const g = c.getContext("2d");
    g.fillStyle = "rgb(200,190,170)";
    g.fillRect(0, 0, 800, 600);
    window.__harness.core.put(p, new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }, "Mapa.png");
  await app.writeOutside("Taverna.md", "# Taverna\n");
  await app.writeOutside("Cena.canvas", layout({ nodes, edges: [] }));
  await app.folderChanged(["Cena.canvas", "Mapa.png", "Taverna.md"], true);
  await expect(app.page.locator("#notes")).toContainText("Cena.canvas");
  await app.quickOpen("Cena");
  await app.boardReady();
}

async function shot(page, name) {
  if (!process.env.SHOTS) return;
  const box = await page.locator(".board-canvas").boundingBox();
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 260) } });
}

test("a picture offers one way into a scene, an icon with its quick tip; the separate map button is gone", async ({ app, page }) => {
  await openBoard(app, [PICTURE]);
  await app.select("foto");
  const make = page.getByTestId("board-tool-scene");
  await expect(make).toBeVisible();
  await expect(make).toHaveAccessibleName("Fazer uma cena");
  // In the corner, the icon alone; its name in the quick tip.
  await expect(make.locator(".board-tool-name")).toBeHidden();
  await make.hover();
  await expect(page.getByTestId("bar-tip")).toContainText("Fazer uma cena", { timeout: 2000 });
  await expect(page.getByTestId("board-tool-map")).toHaveCount(0);
  await shot(page, "scene-entry-corner");
  await make.click();
  // The grid aligner opens over the map, never a modal (2026-11-19).
  await expect(page.getByTestId("board-grid-strip")).toBeVisible();
  await expect(page.getByTestId("board-scene-dialog")).toHaveCount(0);
  await bySave(async () => (await nodesOf(app)).find((n) => n.type === "group")?.verso?.scene?.map === "foto");
});

test("the right-click menu offers Fazer uma cena first, on a picture and on a frame", async ({ app, page }) => {
  await openBoard(app, [PICTURE, { id: "quadro", type: "group", label: "Sala", x: 1000, y: 0, width: 400, height: 300 }]);
  // A picture card's right-click: Excalidraw's menu, or the window's own
  // picture menu once the card takes the pointer (where the maintainer
  // looked) — the board's item first in either.
  const at = await app.toPage(400, 300);
  await page.mouse.click(at.x, at.y);
  await page.mouse.click(at.x, at.y, { button: "right" });
  const item = sceneItem(page, "Fazer uma cena");
  await expect(item).toBeVisible();
  const first = page.locator(".board-canvas .context-menu > li, .menu:not([hidden]) [role=\"menuitem\"]").first();
  await expect(first).toHaveText(/Fazer uma cena/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/scene-entry-menu.png` });
  await item.click();
  await expect(page.locator(".board-canvas .context-menu, .menu:not([hidden])")).toHaveCount(0);
  await expect(page.getByTestId("board-grid-strip")).toBeVisible();
  await page.keyboard.press("Escape");
  await bySave(async () => (await nodesOf(app)).some((n) => n.type === "group" && n.id !== "quadro" && n.verso?.scene));
  // A frame: the same item, in Desenho (a scene made, the board has the
  // rail, ADR 0124; in Tokens the right button is the tokens').
  await app.railMode("draw");
  await app.select("quadro");
  const f = await app.toPage(1000, 0);
  await page.mouse.click(f.x + 2, f.y - 8, { button: "right" });
  await expect(page.getByTestId("board-menu-scene")).toHaveText("Fazer uma cena");
  await page.getByTestId("board-menu-scene").click();
  await bySave(async () => (await nodesOf(app)).find((n) => n.id === "quadro")?.verso?.scene);
});

test("Sem grade: nothing drawn, nothing snapped, the scale kept for the ruler; and back to a grid", async ({ app, page }) => {
  await openBoard(app, [PICTURE]);
  await app.select("foto");
  await page.getByTestId("board-tool-scene").click();
  await page.getByTestId("board-grid-type-none").click();
  await expect(page.getByTestId("board-grid-type-none")).toHaveAttribute("aria-checked", "true");
  // The scale: the cell's size stays to be set (its distance in the dialog).
  await page.getByTestId("board-grid-cell").fill("80");
  await page.getByTestId("board-grid-done").click();
  await bySave(async () => (await nodesOf(app)).find((n) => n.type === "group")?.verso?.scene?.grid?.size === 80);
  const grid = (await nodesOf(app)).find((n) => n.type === "group").verso.scene.grid;
  expect(grid).toMatchObject({ shown: false, snap: false, size: 80 });
  // The ruler measures on it (the rail's Medir is offered, not dimmed).
  await expect(page.getByTestId("board-rail-measure")).toBeVisible();
  await expect(page.getByTestId("board-rail-measure")).not.toHaveAttribute("aria-disabled", "true");
  // Opened again (the scene chip's Grade…), it says Sem grade; a grid chosen is drawn and snapped to again.
  await app.select();
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await expect(page.getByTestId("board-grid-type-none")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("board-grid-type-square").click();
  await page.getByTestId("board-grid-done").click();
  await bySave(async () => (await nodesOf(app)).find((n) => n.type === "group")?.verso?.scene?.grid?.shown === true);
  expect((await nodesOf(app)).find((n) => n.type === "group").verso.scene.grid).toMatchObject({ shown: true, snap: true, size: 80 });
});

test("a note is pinned on a scene's map: Fixar uma nota aqui is offered once the picture is a scene", async ({ app, page }) => {
  await openBoard(app, [PICTURE]);
  await expect(page.getByTestId("board-tool-pin")).toHaveCount(0);
  await app.select("foto");
  await page.getByTestId("board-tool-scene").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("board-tool-pin")).toBeVisible();
});

test("a map an earlier version marked opens as it was, and is turned into a scene by Transformar em cena, one undo step", async ({ app, page }) => {
  await openBoard(app, [OLD_MAP, PIN]);
  const before = await app.file("Cena.canvas");
  // Opening rewrites nothing (invariant 7).
  expect((await nodesOf(app)).find((n) => n.id === "foto").verso).toMatchObject({ map: true, locked: true });
  // Locked, it is never selected: a right-click on it offers the turn.
  const at = await app.toPage(600, 500);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(sceneItem(page, "Transformar em cena")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".board-canvas .context-menu, .menu:not([hidden])")).toHaveCount(0);
  expect(await app.file("Cena.canvas")).toBe(before);
  // The outline's maps panel offers it too, in place of "Deixar de usar como mapa".
  await page.getByTestId("board-tool-outline").click();
  const turn = page.getByTestId("board-maps-convert");
  await expect(turn).toHaveText("Transformar em cena");
  await turn.click();
  await expect(page.getByTestId("board-grid-strip")).toBeVisible();
  await expect(page.getByTestId("board-grid-type-none")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await bySave(async () => (await nodesOf(app)).find((n) => n.type === "group")?.verso?.scene?.map === "foto");
  const nodes = await nodesOf(app);
  const scene = nodes.find((n) => n.type === "group");
  expect(scene.verso.scene.grid).toMatchObject({ shown: false, snap: false });
  expect([scene.x, scene.y, scene.width, scene.height]).toEqual([0, 0, 800, 600]);
  // The map stays a map, locked; its pin where it was.
  expect(nodes.find((n) => n.id === "foto").verso).toMatchObject({ map: true, locked: true });
  expect(nodes.find((n) => n.id === "taverna")).toMatchObject({ x: 300, y: 300 });
  await expect(page.getByTestId("board-maps-convert")).toHaveCount(0);
  // One undo takes it all back.
  await page.locator(".board-canvas .excalidraw").focus();
  await page.keyboard.press(UNDO);
  await expect.poll(() => frames(page)).toBe(0);
  await bySave(async () => !(await nodesOf(app)).some((n) => n.type === "group"));
});

test("hidden from the players is the eye struck through, on the button, the mode and the mark", async ({ app, page }) => {
  // A table's board (the harness's server side): hiding is offered.
  await openBoard(app, [PICTURE], "?side=server");
  // A drawn rectangle, selected.
  const before = new Set((await app.scene()).map((e) => e.id));
  const box = await page.locator(".board-canvas").boundingBox();
  await page.mouse.click(box.x + 120, box.y + box.height / 2 + 100);
  await page.keyboard.press("r");
  const a = await app.toPage(100, 400);
  const b = await app.toPage(260, 490);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.press("Escape");
  const made = (await app.scene()).find((e) => e.type === "rectangle" && !before.has(e.id));
  expect(made).toBeTruthy();
  await app.select(made.id);
  const hide = page.getByTestId("board-tool-hide");
  await expect(hide).toBeVisible();
  expect(await hide.locator("path").getAttribute("d")).toContain(SLASH);
  expect(await page.getByTestId("board-tool-new-hidden").locator("path").getAttribute("d")).toContain(SLASH);
  await hide.click();
  const mark = page.locator(".board-hidden-mark").first();
  await expect(mark).toBeVisible();
  expect(await mark.locator("rect").count(), "no padlock").toBe(0);
  expect((await mark.locator("path").evaluateAll((ps) => ps.map((p) => p.getAttribute("d")))).join(" ")).toContain(SLASH);
  // A single card's own: the eye struck through too.
  await app.select("foto");
  const secret = page.getByTestId("board-tool-secret");
  if ((await secret.count()) > 0) expect(await secret.locator("path").getAttribute("d")).toContain(SLASH);
});

/** A scene whose map is the picture: selected, its corner island has the
 *  most tools a selection brings (the triage's seven). */
const SCENE_MAP = [
  { ...PICTURE, verso: { groups: ["g"] } },
  { id: "g", type: "group", label: "Torre", x: 0, y: 0, width: 800, height: 600, verso: { scene: { version: 1, map: "foto", grid: { type: "square", size: 50, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5" } } } },
];

/** The top row's room for the corner island, as useToolsBelow measures it. */
const roomOf = (page) =>
  page.evaluate(() => {
    const c = document.querySelector(".board-canvas");
    const w = (sel) => c.querySelector(sel)?.getBoundingClientRect().width ?? 0;
    return w(".App-menu_top") - w(".App-toolbar") - w(".App-menu_top__left") - 48;
  });

test.describe("the corner island", () => {
  test.use({ viewport: { width: 2400, height: 1000 } });
  test("every corner tool is its icon alone, with a quick tip", async ({ app, page }) => {
    await openBoard(app, [PICTURE]);
    await app.select("foto");
    await expect(page.getByTestId("board-tool-scene")).toBeVisible();
    const island = page.locator(".layer-ui__wrapper__top-right .board-ex-tools");
    const named = await island.locator(".board-tool-name").evaluateAll((ns) => ns.filter((n) => n.getBoundingClientRect().width > 0).map((n) => n.textContent));
    expect(named, "no name beside an icon").toEqual([]);
    await shot(page, "corner-icons");
    const tip = page.getByTestId("bar-tip");
    const tool = page.getByTestId("board-tool-outline");
    // No `title` on the button: the browser would show its own slow tip too.
    expect(await tool.getAttribute("title"), "no browser title on the tool").toBeNull();
    // How long the tip takes, measured in the page, from the pointer's move
    // onto the tool to the tip drawn (barTip.tsx: 200 ms): never the test's
    // own clock, which counts the polls and round trips of a busy machine
    // (1237 ms under the full battery, 2026-12-03). What is judged is how
    // much later than a timer of the same 200 ms, set at the same move, the
    // tip comes: on a machine that is late with everything, both are (1937 ms
    // in WebKit on a VM, 2026-12-23).
    await tool.evaluate((button) => {
      let due = null;
      window.__tipDelay = new Promise((resolve) => {
        let movedAt = null;
        button.addEventListener("pointermove", () => {
          if (movedAt !== null) return;
          movedAt = performance.now();
          due = new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now() - movedAt))), 200));
        }, { capture: true });
        const seen = new MutationObserver(() => {
          const shown = document.querySelector('[data-testid="bar-tip"]');
          if (movedAt === null || shown === null || shown.style.visibility !== "visible") return;
          seen.disconnect();
          const took = performance.now() - movedAt;
          void due.then((timer) => resolve(took - timer));
        });
        seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
      });
    });
    await tool.hover();
    await expect(tip).toBeVisible({ timeout: 2000 });
    await expect(tip).toHaveAttribute("data-for", "board-tool-outline");
    const later = await page.evaluate(() => window.__tipDelay);
    expect(later, "the quick tip, not the browser's slow title").toBeLessThan(700);
    await expect(tip).toContainText("Sumário");
  });

  test("at the maintainer's geometry (room 932 px, the island 395 px, names 530 px) a scene's map selected: the island never folds, slides or flickers", async ({ app, page }) => {
    await openBoard(app, SCENE_MAP);
    await app.select("foto");
    const island = page.locator(".layer-ui__wrapper__top-right .board-ex-tools");
    await expect(island).toBeVisible();
    // The triage's geometry, whatever the harness's fonts: the island 395 px
    // wide with its tools as icons, 941 px wherever a name beside an icon is
    // shown, and the names' own widths 530 px together (each its width and
    // the 2 px the old fold added); and the top row 932 px for it.
    const tools = await island.locator(".board-tool").count();
    const each = 530 / tools - 2;
    await page.addStyleTag({
      content: `
        .layer-ui__wrapper__top-right .board-ex-tools { width: 395px !important; min-width: 395px !important; max-width: 395px !important; flex: none !important; overflow: hidden; }
        .layer-ui__wrapper__top-right .board-ex-tools:not(.is-compact):has(.board-tool:not(.is-named) .board-tool-name) { width: 941px !important; min-width: 941px !important; max-width: 941px !important; }
        .board-ex-tools .board-tool:not(.is-named) .board-tool-name { font-size: 0 !important; padding: 0 0 0 ${each}px !important; box-sizing: content-box !important; }
      `,
    });
    const size = page.viewportSize();
    await page.setViewportSize({ width: Math.round(size.width + 932 - (await roomOf(page))), height: size.height });
    await expect.poll(() => roomOf(page)).toBeGreaterThan(930);
    expect(await roomOf(page)).toBeLessThan(934);
    // A second to settle, then watched for a second and a half, at every
    // frame and every 10 ms (a loop starves the frames): the island's class,
    // width and place, and the toolbar's place.
    await page.waitForTimeout(1000);
    const seen = await page.evaluate(
      () =>
        new Promise((done) => {
          const c = document.querySelector(".board-canvas");
          const look = () => {
            const tools = c.querySelector(".board-ex-tools");
            const top = !!c.querySelector(".layer-ui__wrapper__top-right .board-ex-tools");
            const r = tools?.getBoundingClientRect();
            const bar = c.querySelector(".App-toolbar")?.getBoundingClientRect();
            return `${top}|${tools?.className}|${Math.round(r?.width ?? 0)}|${Math.round(r?.left ?? 0)}|${Math.round(bar?.left ?? 0)}`;
          };
          const states = [look()];
          let mutations = 0;
          const mo = new MutationObserver((rs) => (mutations += rs.filter((r) => r.target instanceof Element && r.target.classList.contains("board-ex-tools")).length));
          mo.observe(c, { attributes: true, subtree: true, attributeFilter: ["class", "style"] });
          const t0 = performance.now();
          let running = true;
          const frame = () => {
            states.push(look());
            if (running) requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
          const every = setInterval(() => {
            states.push(look());
            if (performance.now() - t0 < 1500) return;
            running = false;
            clearInterval(every);
            mo.disconnect();
            done({ changes: states.filter((s, i) => i > 0 && s !== states[i - 1]).length, samples: states.length, mutations, first: states[0], width: c.querySelector(".board-ex-tools").getBoundingClientRect().width });
          }, 10);
        }),
    );
    expect(seen.samples, "samples taken").toBeGreaterThan(20);
    expect(seen.changes, `the island or the toolbar changed (${seen.first})`).toBe(0);
    expect(seen.mutations, "the island's class or style toggled").toBe(0);
    expect(seen.first.startsWith("true|"), "on the top row").toBe(true);
    expect(seen.width, "the island inside its room").toBeLessThanOrEqual(932);
    const named = await island.locator(".board-tool-name").evaluateAll((ns) => ns.filter((n) => n.getBoundingClientRect().width > 0).length);
    expect(named, "icons only").toBe(0);
    await shot(page, "corner-932");
  });
});

test("@layout on a phone the selection bar offers Fazer uma cena, its name shown", async ({ app, page, isMobile }) => {
  test.skip(!isMobile, "the phone's selection bar");
  await openBoard(app, [PICTURE]);
  // A tablet's board is wide since the file tree is a drawer up to 1100 px
  // (2026-11-20): Excalidraw's desktop form there, its tools icons only.
  test.skip((await page.locator(".excalidraw--mobile").count()) === 0, "Excalidraw's phone form");
  await app.select("foto");
  const make = page.getByTestId("board-tool-scene");
  await expect(make).toBeVisible();
  await expect(make.locator(".board-tool-name")).toBeVisible();
  const box = await make.boundingBox();
  const view = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  // Its whole name, not cut.
  expect(await make.locator(".board-tool-name").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await shot(page, `scene-entry-phone-${test.info().project.name}`);
});
