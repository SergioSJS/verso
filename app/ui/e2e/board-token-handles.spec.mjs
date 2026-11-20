// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The gate of 2026-11-19 (d), I-E: two tokens selected on the board, and
// Excalidraw drew its four square resize handles and its round rotate
// handle at the corners of the group's bounds. Tokens are not resized or
// rotated by hand: a selection of tokens alone shows only their square
// boxes. The PAINTED pixels of Excalidraw's selection layer (its
// interactive canvas) are counted round the selection's bounds; a token
// selected with a text card keeps Excalidraw's handles (the count's
// control).

import { test, expect } from "./fixtures.mjs";

const G = 64;
const GRID = { type: "square", size: G, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", shown: true, color: "auto", opacity: 0.5, width: 1 };
const NOTE = (n) => `# ${n}\n\n\`\`\`statblock\nlayout: cairn-monster\nname: ${n}\nhp: 21\nhp_current: 21\n\`\`\`\n`;
const tok = (id, n, cx, cy) => ({ id, type: "file", file: `${n}.md`, x: cx * G, y: cy * G, width: G, height: G, verso: { token: { size: 1, name: n } } });

/** Painted pixels of Excalidraw's selection layer in a band round the
 *  bounds of `ids` (board units), from 2 to 40 px outside them on the
 *  screen: where its handles stand. */
const handlesRound = (page, ids) =>
  page.evaluate((ids) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const els = a.getSceneElements().filter((e) => ids.includes(e.id));
    const z = s.zoom.value;
    const x0 = Math.min(...els.map((e) => e.x));
    const y0 = Math.min(...els.map((e) => e.y));
    const x1 = Math.max(...els.map((e) => e.x + e.width));
    const y1 = Math.max(...els.map((e) => e.y + e.height));
    const c = document.querySelector(".excalidraw canvas.interactive");
    const k = c.width / c.getBoundingClientRect().width;
    const g = c.getContext("2d", { willReadFrequently: true });
    const sx = (x) => (x + s.scrollX) * z * k;
    const sy = (y) => (y + s.scrollY) * z * k;
    const L = Math.max(0, Math.floor(sx(x0) - 40 * k));
    const T = Math.max(0, Math.floor(sy(y0) - 70 * k));
    const R = Math.min(c.width, Math.ceil(sx(x1) + 40 * k));
    const B = Math.min(c.height, Math.ceil(sy(y1) + 40 * k));
    const d = g.getImageData(L, T, R - L, B - T).data;
    let n = 0;
    for (let y = T; y < B; y++)
      for (let x = L; x < R; x++) {
        // Only outside the bounds by 2 px or more (a token's own box is ours).
        const inside = x > sx(x0) - 2 * k && x < sx(x1) + 2 * k && y > sy(y0) - 2 * k && y < sy(y1) + 2 * k;
        if (inside) continue;
        if (d[((y - T) * (R - L) + (x - L)) * 4 + 3] > 40) n++;
      }
    return n;
  }, ids);

test.beforeEach(async ({}, info) => {
  test.skip(!["chromium", "webkit"].includes(info.project.name), "a desktop's engines");
});

test("tokens alone selected: no resize or rotate handle drawn; a token with a card: Excalidraw's handles", async ({ app, page }) => {
  await app.open("");
  const card = { id: "nota", type: "text", text: "Uma nota", x: G * 6, y: G * 4, width: 200, height: 60 };
  const nodes = [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: G * 24, height: G * 18, verso: { scene: { version: 1, grid: GRID } } }, tok("bia", "Bia", 10, 8), tok("ana", "Ana", 12, 8), card];
  for (const n of ["Bia", "Ana"]) await app.writeOutside(`${n}.md`, NOTE(n));
  await app.writeOutside("Cripta.canvas", JSON.stringify({ nodes, edges: [] }, null, "\t"));
  await app.folderChanged(["Cripta.canvas", "Bia.md", "Ana.md"], true);
  await app.quickOpen("Cripta");
  await app.boardReady();
  await app.settledView();
  const select = (ids) =>
    page.evaluate(
      ([ids, G]) => {
        const a = window.__VERSO_TEST__.board;
        const s = a.getAppState();
        a.updateScene({ appState: { zoom: { value: 1 }, scrollX: s.width / 2 - G * 10, scrollY: s.height / 2 - G * 8, selectedElementIds: Object.fromEntries(ids.map((i) => [i, true])) } });
      },
      [ids, G],
    );
  for (const ids of [["bia"], ["bia", "ana"]]) {
    await select(ids);
    await page.waitForTimeout(500);
    expect.soft(await handlesRound(page, ids), `${ids.join(" + ")}: painted handles round the selection`).toBe(0);
  }
  await select(["bia", "nota"]);
  await page.waitForTimeout(500);
  expect(await handlesRound(page, ["bia", "nota"]), "a token and a card: Excalidraw's handles").toBeGreaterThan(20);
});
