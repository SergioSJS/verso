// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table bar as icons (ADR 0121 item 13; the maintainer, 2026-11-18:
// "faz mais sentido serem apenas ícones com hover rápido mostrando o que
// é"), on the mode rail (ADR 0124 R3, R7: its mode and tools groups left
// for the rail, which holds one mode at a time). One row, icons only, the
// scene chip then the groups switches · session with a divider between; a
// tooltip after about 200 ms, at once for the keyboard; the switches say
// their state by aria-pressed and keep their names; one mode's tools at a
// time; in a mode other than Desenho Excalidraw's own tools are away (one
// tool looks on); with each mode's tool on, the wheel, alone or with ⌘ or
// Ctrl, zooms the board about the pointer, one notch at most a notch's
// step (with Ctrl it was 3.3×); on a phone the first icons and ⋯ (a sheet)
// with the rest, in the same order.

import { test, expect } from "./fixtures.mjs";
import { drawDungeon, WALLS } from "./board-vtt-dungeon.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const BOARD = { nodes: [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, map: "mapa", grid: GRID, walls: WALLS } } }, { id: "mapa", type: "file", file: "Mundo/mapa.png", x: 0, y: 0, width: 1400, height: 980 }, { id: "t1", type: "file", file: "Mundo/Heroina.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } }], edges: [] };
const ORDER = ["toggles", "session"];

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

test("the bar is one row of icons in groups; tooltips come fast; switches keep their names", async ({ app, page }) => {
  await furnish(app);
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar).toBeVisible();
  await oneRow(bar);
  const prep = await icons(bar);
  // Icons only, every one named (the chip carries the scene's name).
  for (const b of prep) {
    if (b.id !== "board-scene-bar-scene") expect(b.text).toBe("");
    expect(b.name).toBeTruthy();
  }
  expect(grouped(prep)).toBe(true);
  expect(prep[0].id).toBe("board-scene-bar-scene");
  // No mode and no tools on the bar: the rail holds them (ADR 0124).
  for (const id of ["board-scene-bar-play", "board-scene-bar-prepare", "board-scene-bar-ruler", "board-scene-bar-walls-edit", "board-scene-bar-fog", "board-scene-bar-teleports", "board-scene-bar-lights"]) await expect(page.getByTestId(id)).toHaveCount(0);
  expect(prep.find((b) => b.id === "board-scene-bar-walls")?.group).toBe("toggles");
  // The session: the player window here (Trazer todos needs a room, which this harness has not).
  expect(prep.find((b) => b.id === "board-scene-bar-window")?.group).toBe("session");
  // A divider between each group.
  await expect(bar.locator(".tbar-div")).not.toHaveCount(0);

  // The tooltip: not at once, there within a moment; its words are the name.
  const tip = page.getByTestId("bar-tip");
  const seen = page.getByTestId("board-scene-bar-walls");
  const name = await seen.getAttribute("aria-label");
  const t0 = Date.now();
  await seen.hover();
  await expect(tip).toHaveCount(0);
  await expect(tip).toBeVisible({ timeout: 2000 });
  expect(Date.now() - t0).toBeLessThan(1500);
  await expect(tip).toContainText(name);
  await expect(seen).toHaveAttribute("aria-describedby", /bar-tip/);
  await page.mouse.move(700, 700);
  await expect(tip).toHaveCount(0);
  // The keyboard's focus shows it at once.
  await page.getByTestId("board-scene-bar-scene").focus();
  await page.keyboard.press("Tab");
  await expect(tip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);

  // A switch: its state pressed, its name the same.
  await expect(seen).toHaveAttribute("aria-pressed", "true");
  await seen.click();
  await expect(seen).toHaveAttribute("aria-pressed", "false");
  await expect(seen).toHaveAttribute("aria-label", name);
  await seen.click();
  await expect(seen).toHaveAttribute("aria-pressed", "true");
  // Jogar's own bar (its mode the other way round, Play's first help under
  // it) went with Jogar (ADR 0124 R7): this is the one bar.
  await expect(page.getByTestId("board-play-bar")).toHaveCount(0);
});

test("the modes are one at a time: Paredes closes Medir, Névoa closes Paredes; one mode's tools beside the rail", async ({ app, page }) => {
  await furnish(app);
  await app.railMode("measure");
  await expect(page.getByTestId("board-ruler")).toBeVisible();
  await expect(page.getByTestId("board-rail-measure")).toHaveAttribute("aria-pressed", "true");
  // The ruler's tools: icons in the sub-rail.
  await expect(page.getByTestId("board-ruler-back").locator("svg")).toHaveCount(1);
  await app.railMode("walls");
  await expect(page.getByTestId("board-walls")).toBeVisible();
  await expect(page.getByTestId("board-ruler")).toHaveCount(0);
  await expect(page.getByTestId("board-rail-measure")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("board-rail-walls")).toHaveAttribute("aria-pressed", "true");
  await app.railMode("fog");
  await expect(page.getByTestId("board-fog")).toBeVisible();
  await expect(page.getByTestId("board-walls")).toHaveCount(0);
  // Only one mode's tools on the board.
  await expect(page.getByTestId("board-rail-sub")).toHaveCount(1);
});

test("in a mode other than Desenho, Excalidraw's own tools are away: one tool looks on (the UX review's I9)", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "the desktop toolbar");
  await furnish(app);
  const shapes = page.locator(".board-canvas .excalidraw .App-menu_top .shapes-section");
  for (const mode of ["tokens", "measure", "walls", "fog"]) {
    await app.railMode(mode);
    await expect(shapes, mode).toHaveCSS("visibility", "hidden");
  }
  // Desenho: Excalidraw's tools are back, its selection tool the one on.
  await app.railMode("draw");
  await expect(shapes).toHaveCSS("visibility", "visible");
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
  const on = await looks();
  expect(on.sel).not.toBeNull();
  expect(on.sel).not.toBe(on.rect);
});

test("with each mode's tool on, the wheel zooms the board about the pointer, alone or with Ctrl or ⌘; in Tokens too, on a board that holds a scene", async ({ app, page }) => {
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
  for (const [tool, layer] of [["measure", "board-ruler"], ["walls", "board-walls"], ["fog", "board-fog"], ["teleport", "board-teleports"]]) {
    await app.railMode(tool);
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
    await app.railMode("tokens");
    await expect(page.getByTestId(layer)).toHaveCount(0);
  }
  // Jogar's stage, which zoomed by the same wheel, went with Jogar (ADR
  // 0124 R7): Tokens mode is the board above.
});

test("when the Mac's system says who turned the wheel, a mouse's wheel zooms and a trackpad's fingers pan, whatever the event looks like", async ({ app, page }) => {
  // The Mac's web view gives a notch and a stroke the same fields; the app
  // asks the system (app/src-tauri/src/wheel.rs) once a gesture (the
  // maintainer, 2026-11-19: "a roda do mouse deveria dar zoom").
  await furnish(app);
  const at = await page.locator(".excalidraw").boundingBox();
  const mid = { x: at.x + at.width / 2, y: at.y + at.height / 2 + 40 };
  await app.railMode("measure");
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
  // Tokens mode asks the same (it was Jogar's stage before ADR 0124 R7).
  await app.railMode("tokens");
  await expect(page.getByTestId("board-ruler")).toHaveCount(0);
  await page.mouse.move(mid.x, mid.y);
  await say(false);
  was = await fresh();
  await page.mouse.wheel(3, -40);
  await expect.poll(async () => (await view(page)).zoom, { message: "Tokens: notched zooms" }).toBeGreaterThan(was.zoom);
  await say(true);
  was = await fresh();
  await page.mouse.wheel(0, -120);
  await expect.poll(async () => (await view(page)).y, { message: "Tokens: precise pans" }).toBeCloseTo(was.y + 120 / was.zoom, 1);
  expect((await view(page)).zoom).toBe(was.zoom);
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
    expect(row[0].id).toBe("board-scene-bar-scene");
    const box = await bar.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.getByTestId("board-scene-bar-more").click();
    const sheet = page.getByTestId("board-scene-bar-more-menu");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveClass(/is-sheet/);
    const rest = await sheet.locator('[role="menuitem"]').evaluateAll((bs) => bs.map((b) => ({ id: b.dataset.testid, group: b.dataset.group ?? "more" })));
    // The row then the sheet: one order, switches · session.
    const all = [...row.filter((b) => b.group !== "more"), ...rest.filter((b) => b.group !== "more")];
    // Every switch and act of the bar, once: those of the row (the chip and
    // ⋯ aside) and those behind ⋯ (with the rail's fewer icons all may fit).
    expect(all.length).toBe(row.length - 2 + rest.filter((b) => b.group !== "more").length);
    expect(all.length).toBeGreaterThan(0);
    expect(await sheet.locator('[role="menuitem"]').count()).toBeGreaterThan(0);
    expect(grouped(all)).toBe(true);
    // The sheet lies at the window's foot.
    const sb = await sheet.boundingBox();
    expect(Math.round(sb.y + sb.height)).toBeGreaterThanOrEqual(844 - 2);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });

  test("the edge tabs go under an open sheet: not drawn over its veil, no touch caught; back when it closes", async ({ app, page }, info) => {
    await furnish(app);
    const left = page.locator(".edge-left");
    const right = page.locator(".edge-right");
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    const lb = await left.boundingBox();
    const rb = await right.boundingBox();
    await page.getByTestId("board-scene-bar-more").click();
    const sheet = page.getByTestId("board-scene-bar-more-menu");
    await expect(sheet).toHaveClass(/is-sheet/);
    await expect(page.locator(".tbar-sheet-veil")).toBeVisible();
    await expect(left).toBeHidden();
    await expect(right).toBeHidden();
    // What a finger meets where the tabs were: the veil, never a tab.
    const at = (x, y) => page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.className ?? "", [x, y]);
    expect(await at(lb.x + lb.width / 2, lb.y + lb.height / 2)).toContain("tbar-sheet-veil");
    expect(await at(rb.x + rb.width / 2, rb.y + rb.height / 2)).toContain("tbar-sheet-veil");
    // The veil is the page's, not the pane's: over the top bar and its bell too.
    expect(await page.locator(".tbar-sheet-veil").evaluate((e) => e.parentElement === document.body)).toBe(true);
    const bell = page.locator(".notify-bell-phone");
    if (await bell.isVisible()) {
      const bb = await bell.boundingBox();
      const met = await page.evaluate(([x, y]) => document.elementsFromPoint(x, y).map((e) => String(e.className?.baseVal ?? e.className)), [bb.x + bb.width / 2, bb.y + bb.height / 2]);
      expect(met[0]).toContain("tbar-sheet-veil");
      // Dimmed under it, not gone behind the bar.
      const of = (re) => met.findIndex((c) => re.test(c));
      expect(of(/notify-bell-phone/), met.join(" | ")).toBeGreaterThan(0);
      expect(of(/notify-bell-phone/), met.join(" | ")).toBeLessThan(of(/(^| )tabs( |$)/));
    }
    await page.screenshot({ path: info.outputPath("edge-tabs-sheet-open.png") });
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    await page.screenshot({ path: info.outputPath("edge-tabs-sheet-closed.png") });
    // Every icon of the scene's sheet is drawn inside its 16-unit box (Clima's
    // was a 24-unit drawing, its right and foot cut, 2026-11-25).
    await page.locator(".tbar-btn.is-chip").first().click();
    await expect(page.locator(".tbar-menu.is-sheet")).toBeVisible();
    const out = await page.locator(".tbar-menu.is-sheet svg.vtt-ico").evaluateAll((es) => es.map((e) => [e.closest("button")?.textContent, e.getBBox()]).filter(([, b]) => b.x < 0 || b.y < 0 || b.x + b.width > 16 || b.y + b.height > 16).map(([n]) => n));
    expect(out).toEqual([]);
    await page.screenshot({ path: info.outputPath("scene-sheet.png") });
  });
});
