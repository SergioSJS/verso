// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture of a scene with vision or fog, kept from the players
// (ADR 0121 item 9, Q6b; the gate of 2026-11-18, B1). With vision alone
// covering a scene nobody paints fog, so the fog tool's question never
// came: the game master is asked when he turns vision on, and a chip stays
// on the board while the table can still open such a scene's picture (the
// ask on opening Jogar went with Jogar, ADR 0124 R7). Hiding sets the picture "Does not see"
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

  test("a vision scene whose picture the table opens: the board keeps a chip until it is hidden", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA]);
    const chip = page.getByTestId("board-map-guard-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Cripta");
    await expect(chip).toHaveAttribute("data-scenes", "cena");
    // In every mode of the rail (Jogar's own question went with Jogar).
    await app.railMode("draw");
    await expect(chip).toBeVisible();
    await app.railMode("tokens");
    await expect(chip).toBeVisible();
    await chip.getByTestId("board-map-guard-chip-hide").click();
    await expect.poll(() => whole(page)).toBe("none");
    await expect(chip).toHaveCount(0);
  });

  // The review of 2026-12-22: the fog's question lost its words after 6 s,
  // leaving two buttons, and stood under the chip that says the same.
  test("the fog's first stroke asks once: its words stay, the chip steps back, and comes again when the answer is not now", async ({ app, page }, info) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA]);
    const chip = page.getByTestId("board-map-guard-chip");
    await expect(chip).toBeVisible();
    await app.railMode("fog");
    await page.getByTestId("board-fog-cover").click();
    await page.getByTestId("board-fog-shape-rect").click();
    const at = (x, y) =>
      page.evaluate(([bx, by]) => {
        const s = window.__VERSO_TEST__.board.getAppState();
        const r = document.querySelector(".excalidraw").getBoundingClientRect();
        return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
      }, [x, y]);
    const a = await at(300, 200);
    const b = await at(400, 300);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    const ask = page.getByTestId("board-fog-ask");
    await expect(ask).toBeVisible();
    await expect(chip).toBeHidden();
    // Past the 6 s after which a mode's line leaves.
    await page.evaluate(() => document.getAnimations().forEach((x) => {
      try {
        x.finish();
      } catch {
        /* an endless one */
      }
    }));
    const words = ask.locator(".board-edit-hint-text");
    await expect(words).toBeVisible();
    expect((await words.boundingBox()).width).toBeGreaterThan(120);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fog-ask-once-${info.project.name}.png` });
    await ask.getByRole("button").nth(1).click();
    await expect(ask).toHaveCount(0);
    await expect(chip).toBeVisible();
  });

  // The review of 2026-12-22: an imported map's picture is hidden from the
  // players; shown the board, with neither vision nor fog, they had an
  // empty white scene and nobody was told.
  test("a hidden map with neither vision nor fog, on a board they see: a chip says they do not see it, and shows it @layout", async ({ app, page }, info) => {
    const access = (path, whole) => page.evaluate(([p, w]) => window.__harness.core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: w, rows: [] }, secret_name: null } }), [path, whole]);
    await openBoard(app, [scene(), MAP, ANA]);
    const chip = page.getByTestId("board-map-unshown-chip");
    await expect(chip).toHaveCount(0);
    await access(PIC, "none");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Os jogadores não veem o mapa de Cripta");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/map-unshown-${info.project.name}.png` });
    const show = chip.getByTestId("board-map-unshown-show");
    const box = await show.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
    if (info.project.use.hasTouch) expect(box.height).toBeGreaterThanOrEqual(44);
    // The board itself hidden: he is preparing it, nothing to say.
    await access(BOARD, "none");
    await expect(chip).toHaveCount(0);
    await access(BOARD, "see");
    await expect(chip).toBeVisible();
    await show.click();
    await expect.poll(() => whole(page)).toBe("see");
    await expect(chip).toHaveCount(0);
    await expect(page.locator("#status")).toContainText("Os jogadores agora veem o mapa de Cripta.");
  });

  test("a scene kept from the players is not named: showing its map would hand it over", async ({ app, page }) => {
    const hidden = scene();
    hidden.verso.secret = true;
    const open = { ...scene({ map: "mapa2" }), id: "vila", label: "Vila", x: 800 };
    const map2 = { ...MAP, id: "mapa2", x: 800, file: "Mundo/Mapas/Vila.png" };
    await openBoard(app, [hidden, MAP, open, map2]);
    await page.evaluate(([a, b]) => {
      const { core } = window.__harness;
      core.put(b, core.files?.get?.(a)?.bytes ?? new Uint8Array([1]));
      for (const p of [a, b]) core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: "none", rows: [] }, secret_name: null } });
    }, [PIC, map2.file]);
    await app.folderChanged([map2.file], true);
    const chip = page.getByTestId("board-map-unshown-chip");
    await expect(chip).toContainText("Os jogadores não veem o mapa de Vila:");
    await chip.getByTestId("board-map-unshown-show").click();
    await expect(chip).toHaveCount(0);
    expect(await whole(page)).toBe("none");
  });

  test("the hidden map's chip goes when vision is turned on: they see it part by part", async ({ app, page }) => {
    await openBoard(app, [scene(), MAP, ANA]);
    await page.evaluate((p) => window.__harness.core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: "none", rows: [] }, secret_name: null } }), PIC);
    await expect(page.getByTestId("board-map-unshown-chip")).toBeVisible();
    await page.getByTestId("board-scene-bar-more").click();
    await page.getByTestId("board-scene-bar-vision-on").click();
    await expect(page.getByTestId("board-map-unshown-chip")).toHaveCount(0);
    await expect(page.getByTestId("board-map-guard-ask")).toHaveCount(0);
    expect(await whole(page)).toBe("none");
  });

  test("a picture hidden already: nothing asked, no chip", async ({ app, page }) => {
    await openBoard(app, [scene({ vision: {} }), MAP, ANA]);
    await page.evaluate((p) => window.__harness.core.handlers.access_set({ paths: [p], change: { kind: "set", set: { whole: "none", rows: [] }, secret_name: null } }), PIC);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("board-map-guard-ask")).toHaveCount(0);
    await expect(page.getByTestId("board-map-guard-chip")).toHaveCount(0);
  });
});
