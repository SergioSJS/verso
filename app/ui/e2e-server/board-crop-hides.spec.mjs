// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A map card's crop hides (the maintainer's decision of 2026-12-06), as the
// server's end-to-end test: a real `verso serve`, a game master and a
// player in their own browsers. The map picture is green and blue on its
// left half and the canary's red on its right half; the scene's map card is
// cropped to the left half. His window cuts the crop's part alone into
// tiles and uploads them, by itself; her board draws the map from those
// tiles, and no red pixel reaches her page — not in a tile, not as the
// picture's file, which the board no longer releases to her. With fog over
// the blue quarter, no blue pixel either: the fog's squares land on the
// crop's pixels as he sees them.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

/** The board: the scene, its map card showing the picture's left half
 *  (300 × 400 of 600 × 400); `cover`, a fog rectangle over the board's
 *  x 150 to 300 (the crop's blue quarter). */
const board = (cover) =>
  JSON.stringify({
    nodes: [
      { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 600, height: 400, verso: { scene: { version: 1, map: "mapa", grid: { type: "square", size: 50, origin: [0, 0], unit: "m", distance: 1.5, snap: true } } } },
      { id: "mapa", type: "file", file: "mapa.png", x: 0, y: 0, width: 300, height: 400, verso: { crop: { x: 0, y: 0, w: 0.5, h: 1 } } },
    ],
    edges: [],
    verso: {
      version: 1,
      drawing: cover
        ? [
            { id: "nevoa1", type: "rectangle", x: 150, y: 0, width: 150, height: 400, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: true, customData: { verso: { fog: { of: "cena", n: 1, op: ["rect", "cover", 150, 0, 150, 400] } } } },
          ]
        : [],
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

/** The red, green and blue pixels the page's fog tiles hold (opaque),
 *  read from the tiles' canvas, or each tile's image. */
const pixels = (page) =>
  page.evaluate(async () => {
    const n = { red: 0, green: 0, blue: 0 };
    const count = (d) => {
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) n.red++;
        if (d[i + 1] > 120 && d[i] < 60 && d[i + 2] < 90) n.green++;
        if (d[i + 2] > 200 && d[i] < 60 && d[i + 1] < 60) n.blue++;
      }
    };
    const tiled = document.querySelector(`.board-fog-map[data-canvas="1"]`);
    const ground = tiled ? document.querySelector(`[data-testid="board-scene-map"]`) : null;
    if (ground instanceof HTMLCanvasElement && ground.width > 0) {
      count(ground.getContext("2d").getImageData(0, 0, ground.width, ground.height).data);
      return n;
    }
    for (const img of document.querySelectorAll(".board-fog-map img")) {
      await img.decode().catch(() => undefined);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      if (!ctx || c.width === 0) continue;
      ctx.drawImage(img, 0, 0);
      count(ctx.getImageData(0, 0, c.width, c.height).data);
    }
    return n;
  });

/** The tiles she is served, decoded on her page: what reached her device,
 *  whatever her window draws. */
const served = (page) =>
  page.evaluate(async () => {
    const n = { red: 0, green: 0, blue: 0, tiles: 0 };
    const ask = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
    const map = await ask("table_fog_map", { table: "", board: "Cena.canvas", scene: "cena" });
    if (map.state !== "ready") return { ...n, state: map.state };
    const asked = [];
    for (let level = 0; level < map.levels; level++) {
      const w = Math.ceil(map.width / 2 ** level / map.tile);
      const h = Math.ceil(map.height / 2 ** level / map.tile);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) asked.push({ level, x, y });
    }
    const got = await ask("table_fog_tiles_get", { table: "", board: "Cena.canvas", scene: "cena", tiles: asked.slice(0, 32) });
    for (const t of got) {
      if (!t.data) continue;
      n.tiles++;
      const img = new Image();
      img.src = `data:image/webp;base64,${t.data}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60) n.red++;
        if (d[i + 1] > 120 && d[i] < 60 && d[i + 2] < 90) n.green++;
        if (d[i + 2] > 200 && d[i] < 60 && d[i + 1] < 60) n.blue++;
      }
    }
    return { ...n, state: map.state, width: map.width, height: map.height };
  });

for (const cover of [false, true]) {
  test(`a cropped map card ${cover ? "under fog" : "with no fog"}: the player is served only the crop's part`, async ({ browser, page: gm }, info) => {
    test.skip(info.project.name !== "chromium", "a room follows a window in front");
    test.setTimeout(240_000);
    const tag = `crop-${cover ? "fog" : "open"}-${info.project.name}`;
    const opened = [];
    try {
      await gm.context().addInitScript(() => {
        window.__VERSO_TEST__ = {};
      });
      await signedIn(gm, ADMIN.email, ADMIN.password);
      const folder = await api(gm, "POST", "/api/folders", { name: `Recorte ${tag}` });
      await gm.goto(`/?folder=${folder.id}`);
      await expect(gm.locator("#folder")).toHaveText(`Recorte ${tag}`, { timeout: 30_000 });
      // The picture: green and blue on the left (the crop), red on the right.
      const png = await gm.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 600;
        c.height = 400;
        const x = c.getContext("2d");
        x.fillStyle = "rgb(0,160,40)";
        x.fillRect(0, 0, 150, 400);
        x.fillStyle = "rgb(0,0,255)";
        x.fillRect(150, 0, 150, 400);
        x.fillStyle = "rgb(255,0,0)";
        x.fillRect(300, 0, 300, 400);
        return c.toDataURL("image/png").split(",")[1];
      });
      expect(await invoke(gm, "create_file", { path: "mapa.png", base64: png })).toBe("mapa.png");
      expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(board(cover)).toString("base64") })).toBe("Cena.canvas");
      await invoke(gm, "campaign_make", { root: "" });
      const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
      opened.push(ana.context);
      // The board is the table's; the picture has no access of its own (no
      // "Does not see"): only the crop decides what reaches her.
      await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: { kind: "set", set: { whole: "see", rows: [] }, secret_name: null } });
      const before = await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" });
      expect([before.needed, before.ready, before.crop]).toEqual([true, false, { x: 0, y: 0, w: 0.5, h: 1 }]);

      // His board cuts the crop's part and uploads its tiles by itself.
      await openBoard(gm, folder.id, "Cena");
      await expect.poll(async () => (await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" })).ready, { timeout: 60_000 }).toBe(true);
      const cut = await gm.evaluate(() => window.__VERSO_TEST__.fogCuts?.at(-1));
      expect(cut?.tiles).toBeGreaterThan(0);

      // Her board: the crop's part from its tiles, no red pixel (outside
      // the crop); under fog no blue either (the covered quarter).
      await openBoard(ana.page, folder.id, "Cena");
      await seeBoard(ana.page);
      await expect(ana.page.getByTestId("board-fog-map")).toBeVisible({ timeout: 30_000 });
      await expect.poll(async () => (await pixels(ana.page)).green, { timeout: 30_000 }).toBeGreaterThan(5_000);
      const drawn = await pixels(ana.page);
      expect(drawn.red).toBe(0);
      if (cover) expect(drawn.blue).toBe(0);
      else expect(drawn.blue).toBeGreaterThan(5_000);
      // What reached her device, every level's tiles decoded: the same.
      const got = await served(ana.page);
      expect([got.state, got.width, got.height]).toEqual(["ready", 300, 400]);
      expect(got.tiles).toBeGreaterThan(0);
      expect(got.red).toBe(0);
      if (cover) expect(got.blue).toBe(0);
      // The picture's file by its own address, as the window would: refused.
      const status = await ana.page.evaluate(async (id) => (await fetch(`/f/${encodeURIComponent(id)}/mapa.png`)).status, folder.id);
      expect(status).not.toBe(200);
      expect(await ana.page.content()).not.toContain("mapa.png");
    } finally {
      for (const c of opened) await c.close();
    }
  });
}
