// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (060-cripta-token-look.png): at 50 % the selected
// token's round buttons lay over the token beside it. The HUD keeps clear
// of the other tokens (panelPlace.ts): a column goes to the other side, the
// pill slides or goes below. With tokens on every side the buttons stay
// round it over a neighbour, never the strip at the foot (the maintainer's
// B3, 2026-11-19), and never over one another (the gate of 2026-11-19 (d),
// c-081-hud50-jogar.png: in Jogar the ⋯ lay over the eye and the note).
// Jogar went (ADR 0124 R7): its case is the board's Tokens mode, where a
// right click opens the HUD; and Desenho, where a selection shows it as the
// board always did. In both, at 50 % and at 100 %.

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

/** Bia's HUD in `mode`: Desenho shows it for the selection, Tokens mode
 *  for a right click's (Shift+F10); then the view at `z` round her. */
async function hudAt(app, page, mode, z) {
  await app.railMode(mode);
  if (mode === "tokens") await app.hud("bia");
  await page.evaluate(
    ([z, x, y]) => {
      const a = window.__VERSO_TEST__.board;
      const s = a.getAppState();
      a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / (2 * z) - x, scrollY: s.height / (2 * z) - y, selectedElementIds: { bia: true } } });
    },
    [z, G * 10.5, G * 8.5],
  );
  await expect(page.locator(".board-token-hud")).toHaveAttribute("data-mode", "ring");
}

const MODES = { draw: "Desenho", tokens: "Tokens" };

for (const layout of ["beside", "around"]) {
  test(`the HUD never lies over a token ${layout} the selected one, in Desenho and in Tokens mode`, async ({ app, page }) => {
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
    for (const mode of ["draw", "tokens"]) {
      for (const z of [0.5, 1]) {
        await hudAt(app, page, mode, z);
        await page.waitForTimeout(500);
        const h = await hidden(page, '.board-card-slot[data-card="{id}"] [data-testid="board-token"]', ids);
        const at = `${MODES[mode]} at ${z * 100} %`;
        expect(h.parts, `${at}: the HUD is drawn`).toBeGreaterThan(0);
        if (layout === "beside") expect(h.over, `${at}: parts of the HUD over a neighbour`).toBe(0);
        expect(h.stacked, `${at}: parts of the HUD over one another`).toBe(0);
        await page.screenshot({ path: test.info().outputPath(`hud-${layout}-${mode}-${z * 100}.png`) });
      }
    }
  });
}

// The gate of 2026-11-19 (d), c-081-hud50-jogar.png: the Cripta at 50 %,
// Bia selected, Ana 2 two cells to her right. In Jogar her ⋯, over Ana 2,
// went to the left at the first place of her eye and note, over them.
// Jogar's case is Tokens mode's now (ADR 0124 R7). A token is pure at rest
// since 2026-11-24 (no plate under it): her HUD carries her name, and no
// part of it lies over her.
test("Bia at 50 % with Ana 2 two cells right: no button over another, in Desenho and in Tokens mode; none over her, her name in the pill", async ({ app, page }) => {
  await app.open("");
  const nodes = [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene: { version: 1, grid: GRID } } }, tok("bia", "Bia", 10, 8), tok("ana", "Ana 2", 12, 8)];
  for (const n of ["Bia", "Ana 2"]) await app.writeOutside(`${n}.md`, NOTE(n));
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes, edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Bia.md", "Ana 2.md"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
  /** The HUD's buttons apart, and none over the selected token's square. */
  const apart = (tokSel) =>
    page.evaluate((tokSel) => {
      const parts = [...document.querySelectorAll(".board-token-hud .board-token-hud-btn, .board-token-hud [data-hud='pill']")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const meets = (a, b, m = 0) => a.left < b.right + m - 0.5 && a.right + m > b.left + 0.5 && a.top < b.bottom + m - 0.5 && a.bottom + m > b.top + 0.5;
      const own = document.querySelector(tokSel)?.getBoundingClientRect() ?? null;
      return {
        parts: parts.length,
        stacked: parts.filter((p, i) => parts.some((q, j) => j !== i && meets(p, q))).length,
        over: own ? parts.filter((p) => meets(p, own)).length : -1,
      };
    }, tokSel);
  for (const mode of ["draw", "tokens"]) {
    for (const z of [0.5, 1]) {
      await hudAt(app, page, mode, z);
      await page.waitForTimeout(600);
      const h = await apart('.board-cards-plane > .board-card-slot[data-card="bia"]');
      const at = `${MODES[mode]} at ${z * 100} %`;
      expect(h.parts, at).toBeGreaterThan(0);
      expect(h.stacked, `${at}: buttons over one another`).toBe(0);
      expect(h.over, `${at}: a part of the HUD over her`).toBe(0);
      await expect(page.getByTestId("board-token-panel-name"), at).toHaveText("Bia");
    }
  }
});
