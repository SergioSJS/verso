// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture of a scene with vision or fog, kept from the players
// (ADR 0121 item 9, Q6b; the gate of 2026-11-18, B1). With vision alone
// covering a scene nobody paints fog, so the fog tool's question never
// came: the game master is asked when he turns vision on and when he opens
// Jogar on such a scene whose picture the table can still open, and a chip
// stays in Preparar while it can. Hiding sets the picture "Does not see"
// for the table, the one access model's usual way.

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

const BOARD = "Mundo/Cena.canvas";
const PIC = "Mundo/Mapas/Cripta.png";
const GRID = { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (extra = {}) => ({ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 600, verso: { scene: { version: 1, grid: GRID, map: "mapa", ...extra } } });
const MAP = { id: "mapa", type: "file", file: PIC, x: 0, y: 0, width: 600, height: 600 };
const ANA = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 100, y: 100, width: 50, height: 50, verso: { token: { size: 1 } } };

/** The game master of a table at Mundo, the map's picture seen by the table. */
async function openBoard(app, nodes) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate((b) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, BOARD);
  await app.page.evaluate((p) => {
    const c = document.createElement("canvas");
    c.width = 60;
    c.height = 60;
    c.getContext("2d").fillRect(0, 0, 30, 30);
    const b = atob(c.toDataURL("image/png").split(",")[1]);
    window.__harness.core.put(p, Uint8Array.from(b, (ch) => ch.charCodeAt(0)));
    window.__harness.core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
  }, PIC);
  await app.writeOutside("Mundo/Ana.md", "# Ana\n");
  await app.writeOutside(BOARD, layout({ nodes, edges: [] }));
  await app.folderChanged([BOARD, PIC, "Mundo/Ana.md"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The picture's access for the whole table. */
const whole = (page) => page.evaluate((p) => window.__harness.core.handlers.access_get({ paths: [p] })[0].set.whole, PIC);

test.describe("the map picture of a scene with vision", () => {
  test("turning vision on asks to hide the picture, and Hide makes it \"Does not see\"", async ({ app, page }) => {
    await openBoard(app, [scene(), MAP, ANA]);
    // No vision, no fog: nothing to keep from them yet.
    await expect(page.getByTestId("board-map-guard-chip")).toHaveCount(0);
    await page.getByTestId("board-scene-bar-more").click();
    await page.getByTestId("board-scene-bar-vision-on").click();
    const ask = page.getByTestId("board-map-guard-ask");
    await expect(ask).toBeVisible();
    await expect(ask).toContainText("Em Cripta");
    // Its buttons carry the app's icons.
    await expect(ask.getByTestId("board-map-guard-hide").locator("svg")).toHaveCount(1);
    await expect(ask.getByTestId("board-map-guard-keep").locator("svg")).toHaveCount(1);
    await ask.getByTestId("board-map-guard-hide").click();
    await expect.poll(() => whole(page)).toBe("none");
    await expect(ask).toHaveCount(0);
    await expect(page.getByTestId("board-map-guard-chip")).toHaveCount(0);
  });

  test("Jogar on a vision scene whose picture the table opens asks; Preparar keeps a chip until it is hidden", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA]);
    const chip = page.getByTestId("board-map-guard-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Cripta");
    await expect(chip).toHaveAttribute("data-scenes", "cena");
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    const ask = page.getByTestId("board-map-guard-ask");
    await expect(ask).toBeVisible();
    await expect(chip).toHaveCount(0);
    await ask.getByTestId("board-map-guard-keep").click();
    await expect(ask).toHaveCount(0);
    expect(await whole(page)).toBe("see");
    // Back in Preparar the warning stays, persistent.
    await page.getByTestId("board-play-prepare").click();
    await expect(chip).toBeVisible();
    // Kept: Jogar opened again asks no more.
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(ask).toHaveCount(0);
    await page.getByTestId("board-play-prepare").click();
    await chip.getByTestId("board-map-guard-chip-hide").click();
    await expect.poll(() => whole(page)).toBe("none");
    await expect(chip).toHaveCount(0);
  });

  test("a picture hidden already: nothing asked, no chip", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA]);
    await page.evaluate((p) => window.__harness.core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: "none", rows: [] }, secret_name: null } }), PIC);
    await page.getByTestId("board-scene-bar-play").click();
    await expect(page.getByTestId("board-play")).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("board-map-guard-ask")).toHaveCount(0);
  });
});
