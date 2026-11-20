// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table bar as icons (ADR 0121 item 13; the maintainer, 2026-11-18:
// "faz mais sentido serem apenas ícones com hover rápido mostrando o que
// é"; Régua and Paredes on at once stacked their panels; the wheel and the
// pinch did not zoom while a tool was on). One row in both modes, icons
// only, in the groups mode · tools · switches · session with a divider
// between; a tooltip after about 200 ms, at once for the keyboard; the
// switches say their state by aria-pressed and keep their names; the
// tools are one at a time and the ruler's bar is the other tools' one;
// with each tool on, the wheel, alone or with ⌘ or Ctrl, zooms the board
// about the pointer as it zooms Play (the real-server round of 2026-11-18),
// one notch at most a notch's step (with Ctrl it was 3.3×),
// and with none it is Excalidraw's own; on a phone the first icons and ⋯ (a
// sheet) with the rest, in the same order.

import { test, expect } from "./fixtures.mjs";
import { drawDungeon, WALLS } from "./board-vtt-dungeon.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = { nodes: [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS } } }, { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 1400, height: 980 }, { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } }], edges: [] };
const ORDER = ["mode", "tools", "toggles", "session"];

async function furnish(app) {
  await app.open("?vault=empty&table=owner");
  await app.writeOutside("Mundo/Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await drawDungeon(app.page, "Mundo/mapa.png");
  await app.writeOutside("Mundo/Cena.canvas", JSON.stringify(BOARD, null, "\t"));
  await app.folderChanged(["Mundo/Heroina.md", "Mundo/Cena.canvas", "Mundo/mapa.png"], true);
  await app.page.evaluate(() => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  });
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The bar's icons, in the page's order, with their groups. */
const icons = (bar) => bar.locator("button.tbar-btn").evaluateAll((bs) => bs.map((b) => ({ id: b.dataset.testid, group: b.dataset.group ?? "more", text: b.textContent.trim(), name: b.getAttribute("aria-label") })));
const grouped = (list) => list.filter((b) => b.group !== "more").every((b, i, all) => i === 0 || ORDER.indexOf(all[i - 1].group) <= ORDER.indexOf(b.group));

async function oneRow(bar) {
  const box = await bar.boundingBox();
  expect(box.height).toBeLessThanOrEqual(56);
  const tops = await bar.locator("button.tbar-btn").evaluateAll((bs) => [...new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top)))]);
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(4);
}

const view = (page) => page.evaluate(() => {
  const s = window.__VERSO_TEST__.board.getAppState();
  return { zoom: s.zoom.value, x: s.scrollX, y: s.scrollY };
});

test("the bar is one row of icons in groups, in both modes; tooltips come fast; switches keep their names", async ({ app, page }) => {
  await furnish(app);
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar).toBeVisible();
  await oneRow(bar);
  const prep = await icons(bar);
  // Icons only, every one named.
  for (const b of prep) {
    expect(b.text).toBe("");
    expect(b.name).toBeTruthy();
  }
  expect(grouped(prep)).toBe(true);
  expect(prep.slice(0, 2).map((b) => b.id)).toEqual(["board-scene-bar-play", "board-scene-bar-prepare"]);
  for (const id of ["board-scene-bar-ruler", "board-scene-bar-walls-edit", "board-scene-bar-fog", "board-scene-bar-settings"]) expect(prep.find((b) => b.id === id)?.group).toBe("tools");
  expect(prep.find((b) => b.id === "board-scene-bar-walls")?.group).toBe("toggles");
  // The session: the player window here (Trazer todos needs a room, which this harness has not).
  expect(prep.find((b) => b.id === "board-scene-bar-window")?.group).toBe("session");
  // A divider between each group.
  await expect(bar.locator(".tbar-div")).not.toHaveCount(0);
  await expect(page.getByTestId("board-scene-bar-prepare")).toHaveAttribute("aria-pressed", "true");

  // The tooltip: not at once, there within a moment; its words are the name.
  const tip = page.getByTestId("bar-tip");
  const walls = page.getByTestId("board-scene-bar-walls-edit");
  const t0 = Date.now();
  await walls.hover();
  await expect(tip).toHaveCount(0);
  await expect(tip).toBeVisible({ timeout: 2000 });
  expect(Date.now() - t0).toBeLessThan(1500);
  await expect(tip).toContainText("Paredes");
  await expect(walls).toHaveAttribute("aria-describedby", /bar-tip/);
  await page.mouse.move(700, 700);
  await expect(tip).toHaveCount(0);
  // The keyboard's focus shows it at once.
  await page.getByTestId("board-scene-bar-prepare").focus();
  await page.keyboard.press("Tab");
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);

  // A switch: its state pressed, its name the same.
  const seen = page.getByTestId("board-scene-bar-walls");
  await expect(seen).toHaveAttribute("aria-pressed", "true");
  const name = await seen.getAttribute("aria-label");
  await seen.click();
  await expect(seen).toHaveAttribute("aria-pressed", "false");
  await expect(seen).toHaveAttribute("aria-label", name);
  await seen.click();
  await expect(seen).toHaveAttribute("aria-pressed", "true");

  // Play: the same row, the same groups, the mode the other way round.
  await page.getByTestId("board-scene-bar-play").click();
  await expect(page.getByTestId("board-play")).toBeVisible();
  const pbar = page.getByTestId("board-play-bar");
  await oneRow(pbar);
  const playing = await icons(pbar);
  expect(grouped(playing)).toBe(true);
  expect(playing.slice(0, 2).map((b) => b.id)).toEqual(["board-play-play", "board-play-prepare"]);
  await expect(page.getByTestId("board-play-play")).toHaveAttribute("aria-pressed", "true");
  // Play's first help lies under the bar: it yields while a tooltip is shown.
  const help = page.getByTestId("board-play-help");
  if (await help.count()) {
    await page.getByTestId("board-play-prepare").hover();
    await expect(tip).toBeVisible({ timeout: 2000 });
    await expect(help).toBeHidden();
    await page.mouse.move(700, 700);
    await expect(help).toBeVisible();
  }
  // The same groups in the same order, the same tools in the same place:
  // the bar does not move between modes (Play adds "Chamar todos").
  const runs = (l) => l.map((b) => b.group).filter((g, i, all) => i === 0 || all[i - 1] !== g);
  expect(runs(playing)).toEqual(runs(prep));
  const toolsOf = (l, pre) => l.filter((b) => b.group === "tools").map((b) => b.id.replace(pre, ""));
  expect(toolsOf(playing, "board-play-")).toEqual(["ruler", "walls-edit", "fog", "grid-settings"]);
  // Prepare adds Teleporte last (ADR 0121 item 21, T14: a tool of Prepare only), so the others keep their place.
  expect(toolsOf(prep, "board-scene-bar-")).toEqual(["ruler", "walls-edit", "fog", "settings", "teleports"]);
  const pause = page.getByTestId("board-play-pause");
  if (await pause.count()) {
    const pn = await pause.getAttribute("aria-label");
    await pause.click();
    await expect(pause).toHaveAttribute("aria-pressed", "true");
    await expect(pause).toHaveAttribute("aria-label", pn);
    await pause.click();
    await expect(pause).toHaveAttribute("aria-pressed", "false");
  }
  await page.getByTestId("board-play-prepare").click();
  await expect(page.getByTestId("board-play")).toHaveCount(0);
});

test("the tools are one at a time: Paredes closes Régua, Névoa closes Paredes; the ruler's bar is one line", async ({ app, page }) => {
  await furnish(app);
  const ruler = page.getByTestId("board-scene-bar-ruler");
  const walls = page.getByTestId("board-scene-bar-walls-edit");
  await ruler.click();
  await expect(page.getByTestId("board-ruler")).toBeVisible();
  await expect(ruler).toHaveAttribute("aria-pressed", "true");
  // The ruler's bar: the editors' own, its two buttons with icons.
  const rbar = page.getByTestId("board-ruler").locator(".board-edit-bar");
  await expect(rbar).toBeVisible();
  expect((await rbar.boundingBox()).height).toBeLessThanOrEqual(48);
  await expect(page.getByTestId("board-ruler-back").locator("svg")).toHaveCount(1);
  await walls.click();
  await expect(page.getByTestId("board-walls")).toBeVisible();
  await expect(page.getByTestId("board-ruler")).toHaveCount(0);
  await expect(ruler).toHaveAttribute("aria-pressed", "false");
  await expect(walls).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("board-scene-bar-fog").click();
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await expect(page.getByTestId("board-walls")).toHaveCount(0);
  // Only one tool's bar on the board.
  await expect(page.locator(".board-edit-bar")).toHaveCount(1);
});

test("with a table tool on, Excalidraw's selection tool no longer looks active: one tool looks on (the UX review's I9)", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "the desktop toolbar");
  await furnish(app);
  // How the selection tool's icon looks, against the rectangle's (never active here).
  const looks = () =>
    page.evaluate(() => {
      const of = (id) => {
        const icon = document.querySelector(`.board-canvas .excalidraw [data-testid="${id}"]`)?.closest(".ToolIcon")?.querySelector(".ToolIcon__icon");
        if (!icon) return null;
        const svg = icon.querySelector("svg");
        const a = getComputedStyle(icon);
        const b = svg ? getComputedStyle(svg) : null;
        return `${a.backgroundColor}|${b?.color}|${b?.fill}`;
      };
      return { sel: of("toolbar-selection"), rect: of("toolbar-rectangle") };
    });
  const before = await looks();
  expect(before.sel).not.toBeNull();
  expect(before.sel).not.toBe(before.rect);
  for (const tool of ["board-scene-bar-ruler", "board-scene-bar-walls-edit", "board-scene-bar-fog"]) {
    await page.getByTestId(tool).click();
    await expect(page.getByTestId(tool)).toHaveAttribute("aria-pressed", "true");
    const on = await looks();
    expect(on.sel, tool).toBe(on.rect);
  }
  // Closed: the selection tool looks active again.
  await page.getByTestId("board-scene-bar-fog").click();
  await expect(page.getByTestId("board-scene-bar-fog")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await looks()).sel).toBe(before.sel);
});

test("with each tool on, the wheel zooms the board about the pointer, alone or with Ctrl or ⌘, as Play does; with none too, on a board that holds a scene", async ({ app, page }) => {
  await furnish(app);
  // What the browser sent (decided 2026-11-18, "como Figma": a trackpad's
  // two fingers pan; boardNav.ts `fromTrackpad`: a notch is a multiple of
  // 120 in wheelDeltaY, 2026-11-19).
  await page.evaluate(() => window.addEventListener("wheel", (e) => (window.__lastWheel = { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, w: e.wheelDeltaY }), true));
  const fromPad = () =>
    page.evaluate(() => {
      const e = window.__lastWheel;
      if (!e || e.mode !== 0) return false;
      if (e.dx !== 0) return true;
      if (typeof e.w === "number" && e.w !== 0) return e.w % 120 !== 0;
      return !Number.isInteger(e.dy) || Math.abs(e.dy) < 4;
    });
  const at = await page.locator(".excalidraw").boundingBox();
  const mid = { x: at.x + at.width / 2, y: at.y + at.height / 2 + 40 };
  // The board's point under the pointer.
  const under = async () => {
    const v = await view(page);
    return { x: (mid.x - at.x) / v.zoom - v.x, y: (mid.y - at.y) / v.zoom - v.y };
  };
  // No tool on: on a board that holds a scene a mouse's notch zooms about
  // the pointer too (950e196f, the gate of 2026-11-19 (d) I-D: "a roda do
  // mouse deveria dar zoom"); a trackpad's two fingers pan. It panned here,
  // Excalidraw's own wheel, before.
  await page.mouse.move(mid.x, mid.y);
  let was = await view(page);
  {
    const before = await under();
    await page.mouse.wheel(0, 120);
    if (await fromPad()) {
      await expect.poll(async () => (await view(page)).y).toBeCloseTo(was.y - 120 / was.zoom, 1);
      expect((await view(page)).zoom).toBe(was.zoom);
    } else {
      await expect.poll(async () => Math.sign((await view(page)).zoom - was.zoom)).toBe(-1);
      const after = await under();
      expect(Math.abs(after.x - before.x)).toBeLessThan(1);
      expect(Math.abs(after.y - before.y)).toBeLessThan(1);
    }
  }
  // Each tool on (the real-server round of 2026-11-18: the wheel only panned there).
  for (const [tool, layer] of [["board-scene-bar-ruler", "board-ruler"], ["board-scene-bar-walls-edit", "board-walls"], ["board-scene-bar-fog", "board-fog"], ["board-scene-bar-teleports", "board-teleports"]]) {
    await page.getByTestId(tool).click();
    await expect(page.getByTestId(layer)).toBeVisible();
    await page.mouse.move(mid.x, mid.y);
    // A mouse's notch (120) with Ctrl or ⌘: one notch's step, never the 3.3× it was.
    for (const [key, dy] of [[null, -200], [null, 200], ["Control", -30], ["Meta", -30], ["Control", -120], ["Meta", 120]]) {
      // From a zoom of 1 each time, far from Excalidraw's bounds.
      await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 1 } } }));
      await expect.poll(async () => (await view(page)).zoom).toBe(1);
      was = await view(page);
      const before = await under();
      if (key) await page.keyboard.down(key);
      await page.mouse.wheel(0, dy);
      if (key) await page.keyboard.up(key);
      const message = `${tool} ${key ?? "wheel"} ${dy}`;
      if (!key && (await fromPad())) {
        // A trackpad's two fingers: the board pans by them, the zoom kept.
        await expect.poll(async () => (await view(page)).y, { message }).toBeCloseTo(was.y - dy / was.zoom, 1);
        expect((await view(page)).zoom, message).toBe(was.zoom);
        continue;
      }
      await expect.poll(async () => Math.sign((await view(page)).zoom - was.zoom), { message }).toBe(dy < 0 ? 1 : -1);
      if (key && Math.abs(dy) === 120) {
        const ratio = (await view(page)).zoom / was.zoom;
        expect(Math.max(ratio, 1 / ratio), message).toBeLessThan(1.25);
      }
      // About the pointer: the board's point under it stays.
      const after = await under();
      expect(Math.abs(after.x - before.x), message).toBeLessThan(1);
      expect(Math.abs(after.y - before.y), message).toBeLessThan(1);
    }
    // The tool stayed on through it all.
    await expect(page.getByTestId(layer)).toBeVisible();
    await page.getByTestId(tool).click();
    await expect(page.getByTestId(layer)).toHaveCount(0);
  }
  // Play: the wheel, Ctrl and ⌘ with it, zoom the stage; a trackpad's two
  // fingers move it.
  await page.getByTestId("board-scene-bar-play").click();
  const stage = page.getByTestId("board-play-stage");
  await expect(stage).toBeVisible();
  const sb = await stage.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  for (const key of [null, "Control", "Meta"]) {
    const was = await stage.getAttribute("data-zoom");
    const scroll = await stage.getAttribute("data-scroll");
    if (key) await page.keyboard.down(key);
    await page.mouse.wheel(0, -200);
    if (key) await page.keyboard.up(key);
    if (!key && (await fromPad())) {
      await expect.poll(() => stage.getAttribute("data-scroll"), { message: "Play: two fingers" }).not.toBe(scroll);
      expect(await stage.getAttribute("data-zoom")).toBe(was);
      continue;
    }
    await expect.poll(() => stage.getAttribute("data-zoom"), { message: `Play ${key}` }).not.toBe(was);
  }
});

test("when the Mac's system says who turned the wheel, a mouse's wheel zooms and a trackpad's fingers pan, whatever the event looks like", async ({ app, page }) => {
  // The Mac's web view gives a notch and a stroke the same fields; the app
  // asks the system (app/src-tauri/src/wheel.rs) once a gesture (the
  // maintainer, 2026-11-19: "a roda do mouse deveria dar zoom").
  await furnish(app);
  const at = await page.locator(".excalidraw").boundingBox();
  const mid = { x: at.x + at.width / 2, y: at.y + at.height / 2 + 40 };
  await page.getByTestId("board-scene-bar-ruler").click();
  await expect(page.getByTestId("board-ruler")).toBeVisible();
  await page.mouse.move(mid.x, mid.y);
  const say = (said) => page.evaluate((v) => window.__harness.wheelPrecise(v), said);
  const fresh = async () => {
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 1 } } }));
    await expect.poll(async () => (await view(page)).zoom).toBe(1);
    // A pause: the next wheel is a gesture of its own, asked again.
    await page.waitForTimeout(400);
    return view(page);
  };
  // A trackpad (or a Magic Mouse): a notch's fields, and the board pans.
  await say(true);
  let was = await fresh();
  await page.mouse.wheel(0, -120);
  await expect.poll(async () => (await view(page)).y, { message: "precise: pans" }).toBeCloseTo(was.y + 120 / was.zoom, 1);
  expect((await view(page)).zoom).toBe(was.zoom);
  // A mouse's wheel: fingers' fields (a sideways part), and the board zooms.
  await say(false);
  was = await fresh();
  await page.mouse.wheel(3, -40);
  await expect.poll(async () => (await view(page)).zoom, { message: "notched: zooms" }).toBeGreaterThan(was.zoom);
  // The system cannot tell (the pointer moved since): its last answer holds.
  await say(null);
  was = await fresh();
  await page.mouse.wheel(3, -40);
  await expect.poll(async () => (await view(page)).zoom, { message: "the last answer" }).toBeGreaterThan(was.zoom);
  await page.getByTestId("board-scene-bar-ruler").click();
  // Play's stage asks the same.
  await say(false);
  await page.getByTestId("board-scene-bar-play").click();
  const stage = page.getByTestId("board-play-stage");
  await expect(stage).toBeVisible();
  const sb = await stage.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.waitForTimeout(400);
  const zoom = await stage.getAttribute("data-zoom");
  await page.mouse.wheel(3, -40);
  await expect.poll(() => stage.getAttribute("data-zoom"), { message: "Play: notched zooms" }).not.toBe(zoom);
  await say(true);
  await page.waitForTimeout(400);
  const z2 = await stage.getAttribute("data-zoom");
  const scroll = await stage.getAttribute("data-scroll");
  await page.mouse.wheel(0, -120);
  await expect.poll(() => stage.getAttribute("data-scroll"), { message: "Play: precise pans" }).not.toBe(scroll);
  expect(await stage.getAttribute("data-zoom")).toBe(z2);
});

test("with the right panel open, the board's search island in the footer is out of the map's way until ⌘F or Ctrl+F", async ({ app, page }, info) => {
  test.skip(info.project.name !== "chromium", "one desktop layout is enough");
  await furnish(app);
  await page.evaluate(() => document.body.classList.remove("no-right"));
  // A width where the board is narrow enough for Verso's tools to go to the footer, and not a phone's.
  const island = page.locator(".board-canvas .excalidraw .footer-center > .board-ex-tools");
  let found = false;
  for (const width of [1500, 1400, 1300, 1200, 1100, 1000]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForTimeout(400);
    if ((await page.locator(".excalidraw--mobile").count()) === 0 && (await island.count()) > 0) {
      found = true;
      break;
    }
  }
  expect(found, "the tools went to the footer at some desktop width").toBe(true);
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
  await page.evaluate(() => document.querySelector(".board-canvas .excalidraw")?.focus());
  const box = async () => island.boundingBox();
  await expect.poll(async () => (await box())?.width ?? 0).toBeLessThanOrEqual(1);
  // ⌘F or Ctrl+F: the caret in the field, the island back.
  await page.keyboard.press("ControlOrMeta+f");
  const field = island.locator(".board-ex-search input");
  await expect(field).toBeFocused();
  await expect.poll(async () => (await box())?.width ?? 0).toBeGreaterThan(40);
  await field.fill("Cripta");
  await page.evaluate(() => document.querySelector(".board-canvas .excalidraw")?.focus());
  // A word in it keeps it in sight; cleared and left (Esc), it goes again.
  await expect.poll(async () => (await box())?.width ?? 0).toBeGreaterThan(40);
  await field.focus();
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue("");
  await page.evaluate(() => document.querySelector(".board-canvas .excalidraw")?.focus());
  await expect.poll(async () => (await box())?.width ?? 0).toBeLessThanOrEqual(1);
  // The right panel closed: the island is in sight as before.
  await page.evaluate(() => document.body.classList.add("no-right"));
  const tools = page.locator(".board-canvas .excalidraw .board-ex-tools");
  await expect.poll(async () => (await tools.first().boundingBox())?.width ?? 0).toBeGreaterThan(40);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the first icons and ⋯ with the rest, in the same order, as a sheet", async ({ app, page }) => {
    await furnish(app);
    const bar = page.getByTestId("board-scene-bar");
    await expect(bar).toBeVisible();
    await oneRow(bar);
    const row = await icons(bar);
    expect(row.at(-1).id).toBe("board-scene-bar-more");
    expect(row.slice(0, 2).map((b) => b.id)).toEqual(["board-scene-bar-play", "board-scene-bar-prepare"]);
    const box = await bar.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.getByTestId("board-scene-bar-more").click();
    const sheet = page.getByTestId("board-scene-bar-more-menu");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveClass(/is-sheet/);
    const rest = await sheet.locator('[role="menuitem"]').evaluateAll((bs) => bs.map((b) => ({ id: b.dataset.testid, group: b.dataset.group ?? "more" })));
    // The row then the sheet: one order, mode · tools · switches · session.
    const all = [...row.filter((b) => b.group !== "more"), ...rest.filter((b) => b.group !== "more")];
    expect(all.length).toBeGreaterThan(row.length - 1);
    expect(grouped(all)).toBe(true);
    // The sheet lies at the window's foot.
    const sb = await sheet.boundingBox();
    expect(Math.round(sb.y + sb.height)).toBeGreaterThanOrEqual(844 - 2);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });
});
