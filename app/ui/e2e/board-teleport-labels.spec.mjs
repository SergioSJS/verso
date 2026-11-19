// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's teleport labels never cover each other (ADR 0121 item
// 21; the polish round of 2026-11-19, two near stairs in the Cripta drew
// "↔ Torre" and "→ Torre" over each other): two points of Cripta a cell
// apart, each leading to Torre, and their two ends in Torre a cell apart,
// the board zoomed out until a cell is 14 px — the four names laid out
// apart (teleportLabels.ts), on a desktop and on a phone (390 × 844). With
// SHOTS=<dir> the view is photographed.

import { test, expect } from "./fixtures.mjs";

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const CRIPTA = [
  { id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true },
  { id: "tp-ffffffff", at: [315, 175], to: "tp-gggggggg" },
];
const TORRE = [
  { id: "tp-bbbbbbbb", at: [245, 245], to: "tp-aaaaaaaa", shown: true },
  { id: "tp-gggggggg", at: [315, 315] },
];
const scene = (id, label, x, teleports) => ({ id, type: "group", label, x, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports } } });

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

const boxes = (page) =>
  page.evaluate(() => {
    const raw = document.querySelector("[data-tp-labels]")?.getAttribute("data-tp-labels") ?? "";
    return raw === "" ? [] : raw.split(" ").map((b) => b.split(",").map(Number));
  });
const over = ([ax, ay, aw, ah], [bx, by, bw, bh]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("two near points' scene names are laid out apart", async ({ app, page }, info) => {
      test.skip(info.project.name !== "chromium", "drawn once, in chromium");
      await app.open("?vault=empty");
      await app.writeOutside("Cena.canvas", layout({ nodes: [scene("cripta", "Cripta", 0, CRIPTA), scene("torre", "Torre", 1000, TORRE)], edges: [] }));
      await app.folderChanged(["Cena.canvas"], true);
      await app.quickOpen("Cena");
      await app.boardReady();
      await app.settledView();
      // A cell of 14 px, Cripta's two points in the middle of the pane.
      await page.evaluate(() => {
        const a = window.__VERSO_TEST__.board;
        const st = a.getAppState();
        const zoom = 0.2;
        a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 640, scrollY: st.height / (2 * zoom) - 210 } });
      });
      await expect.poll(() => page.getByTestId("board-scene-grid").getAttribute("data-teleports")).toBe("4");
      await page.waitForTimeout(300);
      if (process.env.SHOTS) {
        const r = await page.locator(".board-canvas").boundingBox();
        const w = Math.min(r.width, 420);
        await page.screenshot({ path: `${process.env.SHOTS}/tp-labels-${size ? "phone" : "desktop"}.png`, clip: { x: r.x + r.width / 2 - w / 2, y: r.y + r.height / 2 - 120, width: w, height: 240 } });
      }
      const list = await boxes(page);
      expect(list).toHaveLength(4);
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(over(list[i], list[j]), `labels ${i} and ${j}: ${JSON.stringify([list[i], list[j]])}`).toBe(false);
    });
  });
}
