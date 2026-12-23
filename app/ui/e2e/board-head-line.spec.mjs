// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One header line (ADR 0124, the maintainer's request of 2026-11-20: "muito
// espaço, pouca utilidade na tela, quando redimensionar a tela"): off a
// phone, a board with a scene has one row above its canvas — the folder's
// path (it gives way first), the scene chip, the where line, the toggles,
// the session (Desfazer · Trazer todos aqui · Janela do jogador · ⋯), then
// Board | Texto and who is here. Short of room the icons go behind ⋯ in the
// same order; nothing is cut, covered or laid over another part, and the
// menus open over the board. A board with no scene keeps its row as before;
// on a phone the tab's row is hidden on a board and the bar stays docked
// above the canvas. Checked on the painted pixels (what lies under each
// part's middle) at 1440, 1180 and 900 px, a tablet, 390 × 844, light and
// dark, and in a split view.

import { test, expect } from "./fixtures.mjs";
import { boardOf, furnish, inside, overlap } from "./board-rail-kit.mjs";

const OUT = process.env.SHOTS;
const PHONE = (page) => page.viewportSize().width <= 760;

/** The visible parts of a header row holding the bar: each box, by name. */
async function parts(head) {
  return head.evaluate((h) => {
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const seen = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
    };
    const out = [];
    const crumbs = h.querySelector(":scope > .crumbs");
    // The path's first 2 rem lie under its fade, left of the row's padding
    // (panes.css): its box is counted from where it is read.
    if (crumbs && seen(crumbs)) {
      const b = box(crumbs);
      const fade = parseFloat(getComputedStyle(crumbs).paddingLeft) || 0;
      out.push({ name: "crumbs", ...b, x: b.x + fade, width: b.width - fade });
    }
    for (const b of h.querySelectorAll(".board-head-bar .tbar-btn")) if (seen(b)) out.push({ name: b.dataset.testid ?? "btn", ...box(b) });
    const where = h.querySelector(".board-play-where");
    if (where && seen(where)) out.push({ name: "where", ...box(where) });
    for (const b of h.querySelectorAll(":scope > .modes button")) if (seen(b)) out.push({ name: `face-${b.dataset.face}`, ...box(b) });
    for (const e of h.querySelectorAll(":scope > *:not(.crumbs):not(.modes):not(.board-head-bar)")) if (seen(e)) out.push({ name: e.className || e.tagName, ...box(e) });
    return { head: box(h), parts: out };
  });
}

/** Each button's middle on the painted page is the button itself. */
async function painted(page, locs) {
  for (const l of locs) {
    const ok = await l.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return at !== null && (at === b || b.contains(at));
    });
    expect(ok, `${await l.getAttribute("data-testid")} is painted on top`).toBe(true);
  }
}

/** The row at this size: one line, everything whole and apart, menus on top. */
async function checkRow(page, info, label) {
  const bar = page.getByTestId("board-scene-bar");
  await expect(bar).toBeVisible();
  const view = page.viewportSize();
  if (PHONE(page)) {
    // A phone: the tab's row is hidden on a board; the bar is docked above the canvas.
    await expect(page.locator(".leaf.board-face .leaf-head")).toBeHidden();
    await expect(page.locator(".board-root > [data-testid='board-scene-bar']")).toHaveCount(1);
    // One undo on the screen, the bar's; the top bar keeps its redo, the
    // only one a phone has (I2 of 2026-11-22).
    await expect(page.locator(".pane.focused .phone-undo")).toBeHidden();
    await expect(page.locator(".pane.focused .phone-redo")).toBeVisible();
  } else {
    const head = page.locator(".leaf-head", { has: bar });
    await expect(head).toHaveCount(1);
    const { head: hb, parts: ps } = await parts(head);
    // One line, compact: a finger's 44 px buttons and the padding at most;
    // a row sent below the window's top row (src/frame.ts, 2026-12-06)
    // counted from under it.
    const below = await head.evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth) || 0);
    expect(hb.height - below, "one row").toBeLessThan(62);
    expect(ps.length).toBeGreaterThan(5);
    for (const p of ps) {
      expect(inside(p, hb), `${p.name} inside the row`).toBe(true);
      expect(p.x + p.width, `${p.name} inside the window`).toBeLessThanOrEqual(view.width + 1);
      // All on the row's one line.
      expect(Math.abs(p.y + p.height / 2 - (hb.y + below + (hb.height - below) / 2)), `${p.name} on the row's line`).toBeLessThan(10);
    }
    for (const a of ps) for (const b of ps) if (a !== b && a.name !== "crumbs" && b.name !== "crumbs") expect(overlap(a, b), `${a.name} over ${b.name}`).toBe(false);
    // The path is never under the bar: it ends before the chip begins.
    const crumbs = ps.find((p) => p.name === "crumbs");
    const chip = ps.find((p) => p.name === "board-scene-bar-scene");
    expect(crumbs && chip && crumbs.x + crumbs.width <= chip.x + 1, "the path ends before the chip").toBe(true);
    // Board | Texto at the right of everything of the bar.
    const face = ps.find((p) => p.name === "face-board");
    for (const p of ps) if (p.name.startsWith("board-")) expect(p.x + p.width, `${p.name} before Board | Texto`).toBeLessThanOrEqual(face.x + 1);
    // The canvas starts under the row: no second row above it.
    const canvas = await page.locator(".pane.focused .board-canvas").boundingBox();
    expect(canvas.y).toBeGreaterThanOrEqual(hb.y + hb.height - 1);
    expect(canvas.y - (hb.y + hb.height)).toBeLessThan(4);
  }
  // Every icon of the bar is painted, nothing over it.
  await painted(page, await bar.locator(".tbar-btn").all());
  if (OUT && ["chromium", "webkit", "tablet-webkit", "phone-webkit"].includes(info.project.name)) await page.screenshot({ path: `${OUT}/head-${label}-${info.project.name}.png` });
  // The menus open whole, over the board, under nothing.
  const menus = [["board-scene-bar-scene", "board-scene-bar-scene-menu"]];
  if (await page.getByTestId("board-scene-bar-more").isVisible()) menus.push(["board-scene-bar-more", "board-scene-bar-more-menu"]);
  for (const [btn, menu] of menus) {
    await page.getByTestId(btn).click();
    const m = page.getByTestId(menu);
    await expect(m).toBeVisible();
    const items = await m.locator(".vtt-menu-item").all();
    expect(items.length).toBeGreaterThan(0);
    // Every row in the window at once at the sizes tested (a phone's sheet
    // takes the height it needs; with more scenes than fit it scrolls).
    for (const it of items) expect(inside(await it.boundingBox(), { x: 0, y: 0, width: view.width, height: view.height }), `${await it.textContent()} in the window`).toBe(true);
    await painted(page, items);
    if (OUT && info.project.name === "chromium") await page.screenshot({ path: `${OUT}/head-${label}-${btn.replace("board-scene-bar-", "")}-${info.project.name}.png` });
    await page.keyboard.press("Escape");
    await expect(m).toBeHidden();
  }
}

for (const scheme of ["light", "dark"]) {
  test(`@layout one header line, ${scheme}: the path, the bar, Board | Texto; nothing cut or over another; the menus on top`, async ({ app, page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await furnish(app, { board: boardOf({ two: true }), live: true });
    const desktop = ["chromium", "webkit"].includes(info.project.name);
    for (const width of desktop ? [1440, 1180, 900] : [null]) {
      if (width) await page.setViewportSize({ width, height: 900 });
      await expect.poll(async () => (await page.getByTestId("board-scene-bar").boundingBox())?.width ?? 0).toBeGreaterThan(0);
      await checkRow(page, info, `${scheme}-${width ?? "own"}`);
    }
    // Short of room the icons go behind ⋯ in their order (the decided order kept).
    if (desktop) {
      await page.setViewportSize({ width: 900, height: 900 });
      const shown = await page.getByTestId("board-scene-bar").locator(".board-play-acts .tbar-btn").evaluateAll((bs) => bs.map((b) => b.dataset.testid));
      const order = ["board-scene-bar-fog-mode", "board-scene-bar-walls", "board-scene-bar-pause", "board-play-undo", "board-scene-bar-bring", "board-scene-bar-window"];
      const kept = shown.filter((id) => order.includes(id));
      // Those kept, then those behind ⋯: together the decided order.
      let behind = [];
      if (await page.getByTestId("board-scene-bar-more").isVisible()) {
        await page.getByTestId("board-scene-bar-more").click();
        behind = await page.getByTestId("board-scene-bar-more-menu").locator(".vtt-menu-item").evaluateAll((xs) => xs.map((x) => x.dataset.testid));
        await page.keyboard.press("Escape");
      }
      const all = [...kept, ...behind.filter((id) => order.includes(id))];
      expect(all, "the icons kept, then those behind ⋯, in the decided order").toEqual(order.filter((id) => all.includes(id)));
      expect(kept.length, "some icons stay on the row").toBeGreaterThan(0);
    }
  });
}

test("@layout a split view: the board's row in its half, whole", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a split view needs a desktop's width");
  await page.setViewportSize({ width: 1440, height: 900 });
  await furnish(app, { board: boardOf({ two: true }), live: true });
  await app.command("Dividir à direita");
  await expect(page.locator(".pane")).toHaveCount(2);
  await app.quickOpen("Pista");
  // The board's pane again in front, at half the width.
  await page.locator(".pane", { has: page.getByTestId("board-scene-bar") }).locator(".board-canvas").click({ position: { x: 40, y: 200 } });
  const board = page.locator(".pane", { has: page.getByTestId("board-scene-bar") });
  expect((await board.boundingBox()).width).toBeLessThan(800);
  await checkRow(page, info, "split");
  // The other pane's row is its own: no bar in it.
  await expect(page.locator(".pane").filter({ hasNot: page.getByTestId("board-scene-bar") }).locator(".board-head-bar:visible")).toHaveCount(0);
});

// The review of 2026-12-22: with the Mesa open beside a split view the
// door's and the pause's icons lay over Board | Texto and "2/2"; on a
// tablet the path was cut at its left ("cumba").
test("@layout at every width of its pane nothing of the row is cut or over another; the path ends in …", async ({ app, page }, info) => {
  test.skip(!["chromium", "webkit", "tablet-webkit"].includes(info.project.name), "a phone hides the row");
  if (info.project.name !== "tablet-webkit") await page.setViewportSize({ width: 1440, height: 900 });
  await furnish(app, { board: boardOf({ two: true }), live: true });
  await page.evaluate(() => {
    const h = window.__harness;
    for (const who of ["Bia", "Caio", "Davi"]) h.rooms.present("Mundo/Cena.canvas", who);
    h.where.told(["Bia", "Caio", "Davi"].map((name) => ({ account: name.toLowerCase(), name, board: "Mundo/Cena.canvas", scene: "cena" })), "Mundo");
  });
  const pane = page.locator(".pane", { has: page.getByTestId("board-scene-bar") });
  const whole = Math.round((await pane.boundingBox()).width);
  const bar = page.getByTestId("board-scene-bar");
  const head = page.locator(".leaf-head", { has: bar });
  // Who is here is said once, in the tab's row: the drawing's own circles
  // over the map said it a second time (the review of 2026-12-22).
  const saidOnce = async (when) => {
    await expect(page.locator(".App-menu_top .UserList"), `${when}: no second row of circles`).toBeHidden();
  };
  await expect(head.locator(".live-who-chip")).toHaveCount(3);
  // Desenho has Excalidraw's own tools in that row as well.
  await page.getByTestId("board-rail").locator('[data-mode="draw"]').click();
  await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "draw");
  if (OUT) await page.screenshot({ path: `${OUT}/head-draw-${info.project.name}.png` });
  await saidOnce("Desenho");
  await page.getByTestId("board-rail").locator('[data-mode="tokens"]').click();
  for (const width of [whole, 1000, 900, 820, 760, 700, 640, 600, 520, 440, 384].filter((w) => w <= whole)) {
    await pane.evaluate((p, w) => ((p.style.flex = "none"), (p.style.width = `${w}px`)), width);
    const box = async () => (await parts(head)).parts.map((p) => `${p.name}:${Math.round(p.x)}`).join(" ");
    let was = "";
    await expect.poll(async () => { const now = await box(); const same = now === was; was = now; return same; }, { intervals: [120] }).toBe(true);
    const { head: hb, parts: ps } = await parts(head);
    for (const p of ps) expect(inside(p, hb), `${width}: ${p.name} inside the row`).toBe(true);
    for (const a of ps) for (const b of ps) if (a !== b) expect(overlap(a, b), `${width}: ${a.name} over ${b.name}`).toBe(false);
    await painted(page, await head.locator(".tbar-btn:visible, .modes button:visible, .crumbs .crumb:visible").all());
    const cut = await head.locator(".crumbs").evaluate((c) => ({ mask: getComputedStyle(c).maskImage, right: [...c.querySelectorAll(".crumb")].filter((e) => e.offsetWidth > 0).every((e) => e.getBoundingClientRect().left >= c.getBoundingClientRect().left - 0.5) }));
    expect(cut, `${width}: the path`).toEqual({ mask: "none", right: true });
    await saidOnce(`${width}`);
    if (OUT && [whole, 820, 600, 384].includes(width)) await page.screenshot({ path: `${OUT}/head-width-${width}-${info.project.name}.png`, clip: { ...(await pane.boundingBox()), height: 220 } });
  }
});

test("a board with no scene keeps its row: no bar in it", async ({ app, page }) => {
  await app.open("?vault=empty");
  await app.writeOutside("Solto.canvas", JSON.stringify({ nodes: [{ id: "n", type: "text", text: "x", x: 0, y: 0, width: 50, height: 50 }], edges: [] }));
  await app.folderChanged(["Solto.canvas"], true);
  await app.quickOpen("Solto");
  await app.boardReady();
  await expect(page.getByTestId("board-scene-bar")).toHaveCount(0);
  await expect(page.locator(".leaf.board-face .board-head-bar")).toBeHidden();
  await expect(page.locator('.leaf.board-face .leaf-head .modes button[data-face="board"]')).toBeVisible();
});

test("the text face has no bar in its row, and Board brings it back", async ({ app, page }) => {
  await furnish(app, { board: boardOf({ two: true }) });
  await page.locator('.leaf-head .modes button[data-face="source"]').click();
  await expect(page.getByTestId("board-scene-bar")).toBeHidden();
  await page.locator('.leaf-head .modes button[data-face="board"]').click();
  await expect(page.getByTestId("board-scene-bar")).toBeVisible();
});
