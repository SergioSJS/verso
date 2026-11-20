// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drawn frame made a scene, with fog (the maintainer's decision of
// 2026-11-19), as the server's end-to-end leak test: a real `verso serve`,
// a game master and a player in their own browsers. The scene names no map
// picture: its map is the drawing in its frame — a green room in the lit
// left half, a red one in the right half his fog covers. His window renders
// the drawing and cuts it into tiles on his device, by itself; her board and
// her Jogar draw the map from those tiles, and neither the drawing's
// strokes (not even the lit room's) nor a red pixel reaches her page.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const el = (id, x, colour) => ({ id, type: "rectangle", x, y: 60, width: 200, height: 250, angle: 0, strokeColor: colour, backgroundColor: colour, fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, groupIds: [], frameId: "cena", roundness: null, seed: 3, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false });

const BOARD = JSON.stringify({
  nodes: [{ id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, drawn: true, grid: { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } }],
  edges: [],
  verso: {
    version: 1,
    drawing: [
      el("zqlit", 50, "#2f9e44"),
      el("zqdark", 350, "#e03131"),
      { id: "nevoa1", type: "rectangle", x: 300, y: 0, width: 300, height: 400, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: true, customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", 300, 0, 300, 400] } } } },
    ],
  },
});

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 1 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The red and green pixels the page's fog tiles hold (opaque). */
const pixels = (page, root) =>
  page.evaluate(async (sel) => {
    let red = 0;
    let green = 0;
    const imgs = [...document.querySelectorAll(`${sel} .board-fog-map img`)];
    for (const img of imgs) {
      await img.decode().catch(() => undefined);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      if (!ctx || c.width === 0) continue;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 0 && d[i] > 200 && d[i + 1] < 60) red++;
        if (d[i + 3] > 0 && d[i + 1] > 120 && d[i] < 60) green++;
      }
    }
    return { red, green, tiles: imgs.length };
  }, root);

test("a player is served a fogged drawn scene only as tiles of its drawing: no stroke, no pixel under the fog", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `drawn-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Desenho ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Desenho ${tag}`, { timeout: 30_000 });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(BOARD).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
    const before = await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" });
    expect([before.picture, before.needed, before.ready]).toEqual(["", true, false]);

    // His board renders the drawing and uploads its tiles by itself.
    await openBoard(gm, folder.id, "Cena");
    await expect.poll(async () => (await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" })).ready, { timeout: 60_000 }).toBe(true);
    const cuts = await gm.evaluate(() => window.__VERSO_TEST__.fogCuts ?? []);
    expect(cuts.length).toBeGreaterThan(0);

    // Her board: the drawing from its tiles, no red pixel; no stroke of it.
    await openBoard(ana.page, folder.id, "Cena");
    await seeBoard(ana.page);
    await expect(ana.page.getByTestId("board-fog-map")).toHaveAttribute("data-drawn", "1", { timeout: 30_000 });
    await expect.poll(async () => (await pixels(ana.page, "body")).green, { timeout: 30_000 }).toBeGreaterThan(10_000);
    expect((await pixels(ana.page, "body")).red).toBe(0);
    const held = await ana.page.evaluate(() => window.__VERSO_TEST__.board.getSceneElementsIncludingDeleted().map((e) => e.id));
    expect(held).not.toContain("zqlit");
    expect(held).not.toContain("zqdark");
    expect(await ana.page.content()).not.toMatch(/zqlit|zqdark/);
    // The file as she reads it: neither room, nor the mark.
    const read = await invoke(ana.page, "read_text", { path: "Cena.canvas" });
    expect(JSON.stringify(read)).not.toMatch(/zqlit|zqdark|"drawn"/);
    // Her Jogar: the same tiles, still no red.
    await ana.page.getByTestId("board-scene-bar-play").click();
    await expect(ana.page.locator('[data-testid="board-play"] [data-testid="board-fog-map"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await pixels(ana.page, '[data-testid="board-play"]')).green, { timeout: 30_000 }).toBeGreaterThan(1_000);
    expect((await pixels(ana.page, '[data-testid="board-play"]')).red).toBe(0);
  } finally {
    for (const c of opened) await c.close();
  }
});
