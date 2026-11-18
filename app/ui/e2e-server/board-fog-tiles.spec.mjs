// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture under fog, as tiles (ADR 0121 item 9, step T11b), as the
// server's end-to-end test: a real `verso serve`, a game master and a
// player in their own browsers. The scene's map picture is red on its right
// half, which his fog covers. His window cuts the picture into tiles on his
// device and uploads them, by itself; her board draws the map from those
// tiles beneath her token, and no red pixel reaches her page — not in a
// tile, not as the picture's file. Her play view draws the fog and the same
// tiles.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, map: "mapa", grid: { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } },
    { id: "mapa", type: "file", file: "mapa.png", x: 0, y: 0, width: 600, height: 400 },
  ],
  edges: [],
  verso: {
    version: 1,
    drawing: [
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

/** The red and green pixels the page's fog tiles hold (opaque), read from
 *  each tile's image. */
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

test("a player is served a fogged map only as tiles, never a pixel under the fog", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `tiles-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Névoa ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Névoa ${tag}`, { timeout: 30_000 });
    // The picture: green on the left, the canary's red on the right.
    const png = await gm.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 400;
      const x = c.getContext("2d");
      x.fillStyle = "rgb(0,160,40)";
      x.fillRect(0, 0, 300, 400);
      x.fillStyle = "rgb(255,0,0)";
      x.fillRect(300, 0, 300, 400);
      return c.toDataURL("image/png").split(",")[1];
    });
    expect(await invoke(gm, "create_file", { path: "mapa.png", base64: png })).toBe("mapa.png");
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(BOARD).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
    // Q6b: the picture itself is "Does not see" for the table.
    await invoke(gm, "access_set", { paths: ["mapa.png"], change: { kind: "set", set: { whole: "none", rows: [] }, secret_name: null } });

    // His board cuts the picture and uploads its tiles by itself.
    await openBoard(gm, folder.id, "Cena");
    await expect.poll(async () => (await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" })).ready, { timeout: 60_000 }).toBe(true);

    // Her board: the map from its tiles, no red pixel; the picture's file refused.
    await openBoard(ana.page, folder.id, "Cena");
    await seeBoard(ana.page);
    await expect(ana.page.getByTestId("board-fog-map")).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await pixels(ana.page, "body")).green, { timeout: 30_000 }).toBeGreaterThan(10_000);
    expect((await pixels(ana.page, "body")).red).toBe(0);
    // The same file asked by its own address, as the window would: refused.
    const ok = await ana.page.evaluate(async (id) => (await fetch(`/f/${encodeURIComponent(id)}/mapa.png`)).status, folder.id);
    expect(ok).not.toBe(200);
    // And her play view: the fog drawn over the same tiles, still no red.
    await ana.page.getByTestId("board-scene-bar-play").click();
    await expect(ana.page.getByTestId("board-play")).toBeVisible();
    await expect(ana.page.locator('[data-testid="board-play"] [data-testid="board-fog-map"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await pixels(ana.page, '[data-testid="board-play"]')).green, { timeout: 30_000 }).toBeGreaterThan(1_000);
    expect((await pixels(ana.page, '[data-testid="board-play"]')).red).toBe(0);
    expect(await ana.page.getByTestId("board-play").innerHTML()).not.toContain("mapa.png");
    expect(await ana.page.content()).not.toContain("mapa.png");
  } finally {
    for (const c of opened) await c.close();
  }
});
