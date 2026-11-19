// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (060-cripta-token-look.png): at 50 % the selected
// token's round buttons lay over the token beside it. The HUD keeps clear
// of the other tokens (panelPlace.ts): a column goes to the other side, the
// pill slides or goes below, and with tokens on every side it is the slim
// strip at the foot. On the board and in Jogar, at 50 % and at 100 %.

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
      return { parts: parts.length, over: parts.filter((p) => toks.some((t) => meets(p, t))).length };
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
      await expect(page.locator(".board-token-hud")).toHaveAttribute("data-mode", /ring|strip/);
      await page.waitForTimeout(500);
      const h = await hidden(page, '.board-card-slot[data-card="{id}"] [data-testid="board-token"]', ids);
      expect(h.parts, `board at ${z * 100} %: the HUD is drawn`).toBeGreaterThan(0);
      expect(h.over, `board at ${z * 100} %: parts of the HUD over a neighbour`).toBe(0);
    }
    await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: {} } }));
    await page.getByTestId("board-scene-bar-play").click();
    const bia = page.locator('[data-testid="board-play-token"][data-token="bia"]');
    await expect(bia).toBeVisible();
    await bia.focus();
    await expect(bia).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    const h = await hidden(page, '[data-testid="board-play-token"][data-token="{id}"]', ids);
    expect(h.parts, "Jogar: the HUD is drawn").toBeGreaterThan(0);
    expect(h.over, "Jogar: parts of the HUD over a neighbour").toBe(0);
  });
}
