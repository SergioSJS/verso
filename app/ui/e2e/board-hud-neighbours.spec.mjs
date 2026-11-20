// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (060-cripta-token-look.png): at 50 % the selected
// token's round buttons lay over the token beside it. The HUD keeps clear
// of the other tokens (panelPlace.ts): a column goes to the other side, the
// pill slides or goes below. With tokens on every side the buttons stay
// round it over a neighbour, never the strip at the foot (the maintainer's
// B3, 2026-11-19), and never over one another (the gate of 2026-11-19 (d),
// c-081-hud50-jogar.png: in Jogar the ⋯ lay over the eye and the note). On
// the board and in Jogar, at 50 % and at 100 %.

import { test, expect } from "./fixtures.mjs";

const G = 64;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = (n) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: 21\nhp_current: 21\n\`\`\`\n`;
const tok = (id, n, cx, cy) => ({ id, type: "file", file: `${n}.md`, x: cx * G, y: cy * G, width: G, height: G, verso: { token: { size: 1, name: n } } });

/** Whether any part of the HUD lies over another token (`sel` the
 *  token's selector, `{id}` its id). */
async function hidden(page, sel, ids) {
  return page.evaluate(
    ([sel, ids]) => {
      const parts = [...document.querySelectorAll(".board-token-hud .board-token-hud-btn, .board-token-hud [data-hud='pill']")]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0);
      const toks = ids.map((id) => document.querySelector(sel.replace("{id}", id))?.getBoundingClientRect()).filter(Boolean);
      const meets = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      const stacked = parts.filter((p, i) => parts.some((q, j) => j !== i && meets(p, q))).length;
      return { parts: parts.length, over: parts.filter((p) => toks.some((t) => meets(p, t))).length, stacked };
    },
    [sel, ids],
  );
}

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
});

for (const layout of ["beside", "around"]) {
  test(`the HUD never lies over a token ${layout} the selected one, on the board and in Jogar`, async ({ app, page }) => {
    await app.open("");
    const others = layout === "beside" ? [tok("ana", "Ana", 11, 8)] : [tok("ana", "Ana", 11, 8), tok("cia", "Cia", 9, 8), tok("dan", "Dan", 10, 7), tok("eva", "Eva", 10, 9)];
    const nodes = [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene: { version: 1, grid: GRID } } }, tok("bia", "Bia", 10, 8), ...others];
    const notes = ["Bia", ...others.map((o) => o.verso.token.name)];
    for (const n of notes) await app.writeOutside(`${n}.md`, NOTE(n));
    await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes, edges: [] }, null, "\t"));
    await app.folderChanged(["Cripta.canvas", ...notes.map((n) => `${n}.md`)], true);
    await app.quickOpen("Cripta");
    await app.boardReady();
    await app.settledView();
    const ids = others.map((o) => o.id);
    for (const z of [0.5, 1]) {
      await page.evaluate(
        ([z, x, y]) => {
          const a = window.__VERSO_TEST__.board;
          const s = a.getAppState();
          a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: { bia: true } } });
        },
        [z, G * 10.5, G * 8.5],
      );
      await expect(page.locator(".board-token-hud")).toHaveAttribute("data-mode", "ring");
      await page.waitForTimeout(500);
      const h = await hidden(page, '.board-card-slot[data-card="{id}"] [data-testid="board-token"]', ids);
      expect(h.parts, `board at ${z * 100} %: the HUD is drawn`).toBeGreaterThan(0);
      if (layout === "beside") expect(h.over, `board at ${z * 100} %: parts of the HUD over a neighbour`).toBe(0);
      expect(h.stacked, `board at ${z * 100} %: parts of the HUD over one another`).toBe(0);
    }
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
    await page.getByTestId("board-scene-bar-play").click();
    const bia = page.locator('[data-testid="board-play-token"][data-token="bia"]');
    await expect(bia).toBeVisible();
    await bia.focus();
    await expect(bia).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("board-play").locator(".board-token-hud")).toHaveAttribute("data-mode", "ring");
    const h = await hidden(page, '[data-testid="board-play-token"][data-token="{id}"]', ids);
    expect(h.parts, "Jogar: the HUD is drawn").toBeGreaterThan(0);
    if (layout === "beside") expect(h.over, "Jogar: parts of the HUD over a neighbour").toBe(0);
    expect(h.stacked, "Jogar: parts of the HUD over one another").toBe(0);
  });
}

// The gate of 2026-11-19 (d), c-081-hud50-jogar.png: the Cripta at 50 %,
// Bia selected, Ana 2 two cells to her right. In Jogar Bia's plate, wider
// than her, pushed her eye and note out past it, and her ⋯, over Ana 2,
// went to the left at their first place, over them. And at about 100 %
// (c-12x-missized-board.png) a small token's note button touched its name
// plate on the board: a few pixels between them.
test("Bia at 50 % with Ana 2 two cells right: no button over another, on the board and in Jogar; none touching her plate", async ({ app, page }) => {
  await app.open("");
  const nodes = [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene: { version: 1, grid: GRID } } }, tok("bia", "Bia", 10, 8), tok("ana", "Ana 2", 12, 8)];
  for (const n of ["Bia", "Ana 2"]) await app.writeOutside(`${n}.md`, NOTE(n));
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes, edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Bia.md", "Ana 2.md"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
  /** The HUD's buttons apart, and a few px from the selected token's plate. */
  const apart = (plateSel) =>
    page.evaluate((plateSel) => {
      const parts = [...document.querySelectorAll(".board-token-hud .board-token-hud-btn, .board-token-hud [data-hud='pill']")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const meets = (a, b, m = 0) => a.left < b.right + m - 0.5 && a.right + m > b.left + 0.5 && a.top < b.bottom + m - 0.5 && a.bottom + m > b.top + 0.5;
      const plate = document.querySelector(plateSel)?.getBoundingClientRect() ?? null;
      return {
        parts: parts.length,
        stacked: parts.filter((p, i) => parts.some((q, j) => j !== i && meets(p, q))).length,
        touching: plate ? parts.filter((p) => meets(p, plate, 3)).length : -1,
      };
    }, plateSel);
  for (const z of [0.5, 1]) {
    await page.evaluate(
      ([z, x, y]) => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: { bia: true } } });
      },
      [z, G * 10.5, G * 8.5],
    );
    await page.waitForTimeout(600);
    const h = await apart('.board-cards-plane > .board-token-plate[data-token-plate="bia"]');
    expect(h.parts, `board at ${z * 100} %`).toBeGreaterThan(0);
    expect(h.stacked, `board at ${z * 100} %: buttons over one another`).toBe(0);
    expect(h.touching, `board at ${z * 100} %: buttons within 3 px of her plate`).toBe(0);
  }
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
  await page.getByTestId("board-scene-bar-play").click();
  const stage = page.getByTestId("board-play-stage");
  const bia = page.locator('[data-testid="board-play-token"][data-token="bia"]');
  await expect(bia).toBeVisible();
  // Jogar at about 50 %.
  for (let i = 0; i < 60; i++) {
    const z = Number(await stage.getAttribute("data-zoom"));
    if (Math.abs(Math.log(z / 0.5)) < 0.06) break;
    const b = await bia.boundingBox();
    await page.evaluate(
      ([x, y, dy]) => document.querySelector('[data-testid="board-play-stage"]').dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: dy, deltaMode: 0, ctrlKey: true, bubbles: true, cancelable: true })),
      [b.x + b.width / 2, b.y + b.height / 2, Math.max(-10, Math.min(10, -Math.log(0.5 / z) * 100))],
    );
    await page.waitForTimeout(30);
  }
  await bia.focus();
  await expect(bia).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(500);
  const h = await apart('[data-testid="board-play-plate"][data-token-plate="bia"]');
  expect(h.parts, "Jogar at 50 %").toBeGreaterThan(0);
  expect(h.stacked, "Jogar at 50 %: buttons over one another").toBe(0);
  expect(h.touching, "Jogar at 50 %: buttons within 3 px of her plate").toBe(0);
});
