// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's fogged map as sharp as the game master's, on a Retina screen
// (the maintainer, 2026-11-24, a player's browser on a Mac: "the map in the
// player's client still has a sharpness and resolution problem" — blurred
// as a small picture stretched, and where it meets a wall a staircase of
// steps). Both at a device pixel ratio of 2, a cell about 60 CSS pixels
// (120 of the device's), the map a white picture ruled with black lines one
// pixel wide: how sharp each one's map canvas is, the mean step between
// neighbouring pixels, his drawn from the picture, hers from the tiles the
// server masks. Measured where the view was laid out (its last zoom) and
// after a pan alone, which never lays it out again: her tiles there were
// never asked, and the coarse level beneath (16 of the picture's pixels to
// one of its) was drawn stretched, its mask rounded toward covered a step
// out from the wall's squares. Read from the map canvases
// (`board-scene-map`), so the veil, the light and the tokens over it do not
// count.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, signedIn, seeBoard } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000, deviceScaleFactor: 2 });

// 2560 × 1920 pixels over 2560 × 1920 units, a cell of 64: zoom 0.94 puts
// a cell at 60 CSS pixels and a pixel of the picture at 1.88 of the device.
const GRID = { type: "square", size: 64, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
// A wall at x = 1804, off the fine squares' lines (every 8): the squares
// it touches (1800–1808) are covered to her, those west of 1800 she sees.
const WALL = 1804;
const BOARD = JSON.stringify({
  nodes: [
    { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 2560, height: 1920,
      verso: { scene: { version: 1, map: "mapa", grid: GRID, vision: {},
        walls: { version: 1, segments: [[32, 32, 2528, 32], [2528, 32, 2528, 1888], [2528, 1888, 32, 1888], [32, 1888, 32, 32], [WALL, 32, WALL, 1888]].map((line, i) => ({ id: `zqw${i}`, line })) } } } },
    { id: "mapa", type: "file", file: "mapa.png", x: 0, y: 0, width: 2560, height: 1920 },
    { id: "t-ana", type: "file", file: "Ana.md", x: 576, y: 448, width: 64, height: 64,
      verso: { token: { size: 1, name: "Ana", auras: [{ radius: 2, color: "#1971c2", seen: "all" }] } } },
  ],
  edges: [],
});
const ZOOM = 0.94;

async function openBoard(page, folder) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill("Cena");
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Cena");
  await box.press("Enter");
  await page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });
}

/** The view zoomed and centred on a board point. */
const look = (page, cx, cy) =>
  page.evaluate(([z, x, y]) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { zoom: { value: z }, scrollX: s.width / 2 / z - x, scrollY: s.height / 2 / z - y, selectedElementIds: {} } });
  }, [ZOOM, cx, cy]);

/** The view moved, its zoom kept (as a drag of the board or a wheel). */
const pan = (page, cx, cy) =>
  page.evaluate(([x, y]) => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    a.updateScene({ appState: { scrollX: s.width / 2 / s.zoom.value - x, scrollY: s.height / 2 / s.zoom.value - y } });
  }, [cx, cy]);

/** The map canvas over a box of the board: its mean step between pixels
 *  side by side (luminance, 0–255), its pixels not opaque, the
 *  canvas's own width against its width on the page, her map's level and
 *  the canvas's last drawing's time. */
const read = (page, box) =>
  page.evaluate(([x0b, y0b, x1b, y1b]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-map"]');
    const dpr = window.devicePixelRatio;
    const k = s.zoom.value * dpr;
    const x0 = Math.round((x0b + s.scrollX) * k);
    const y0 = Math.round((y0b + s.scrollY) * k);
    const w = Math.round((x1b + s.scrollX) * k) - x0;
    const h = Math.round((y1b + s.scrollY) * k) - y0;
    const d = c.getContext("2d").getImageData(x0, y0, w, h).data;
    const lum = (i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let step = 0;
    let n = 0;
    let clear = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] < 250) clear++;
        if (x + 1 < w) {
          step += Math.abs(lum(i) - lum(i + 4));
          n++;
        }
      }
    }
    const fm = document.querySelector('[data-testid="board-fog-map"]');
    return { step: step / Math.max(1, n), clear, dpr, canvas: c.width, page: c.getBoundingClientRect().width, level: fm ? Number(fm.dataset.level) : null, ms: Number(c.dataset.drawMs ?? NaN) };
  }, box);

/** Whether the board's layers are laid out for the view as it is: her
 *  map's slot placed from it. */
const laidHere = (page) =>
  page.evaluate(() => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const e = document.querySelector(".board-fog-map-slot");
    return !!e && Math.abs(parseFloat(e.style.left) - s.scrollX * s.zoom.value) < 1 && Math.abs(parseFloat(e.style.top) - s.scrollY * s.zoom.value) < 1;
  });

test("a player's fogged map is as sharp as the game master's at a pixel ratio of 2, after a pan too", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name === "phone", "the desktop browsers of a Retina Mac");
  test.setTimeout(240_000);
  const tag = `sharp-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Nitida ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Nitida ${tag}`, { timeout: 30_000 });
    // White, ruled both ways with black lines one pixel wide every six.
    const png = await gm.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 2560;
      c.height = 1920;
      const x = c.getContext("2d");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = "#000";
      for (let i = 0; i < c.width; i += 6) x.fillRect(i, 0, 1, c.height);
      for (let i = 0; i < c.height; i += 6) x.fillRect(0, i, c.width, 1);
      return c.toDataURL("image/png").split(",")[1];
    });
    expect(await invoke(gm, "create_file", { path: "mapa.png", base64: png })).toBe("mapa.png");
    await invoke(gm, "create_note", { name: "Ana", text: "# Ana\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" }, { deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ana.md"], change: set("edit") });
    await invoke(gm, "access_set", { paths: ["mapa.png"], change: set("none") });
    await openBoard(gm, folder.id);
    await expect.poll(async () => (await invoke(gm, "table_fog_tiles", { table: "", board: "Cena.canvas", scene: "cena" })).ready, { timeout: 60_000 }).toBe(true);
    await openBoard(ana.page, folder.id);
    await seeBoard(ana.page);
    await expect(ana.page.getByTestId("board-fog-map")).toBeVisible({ timeout: 30_000 });

    // Where the view is laid out: beside her token.
    const NEAR = [700, 560, 820, 640];
    for (const p of [gm, ana.page]) await look(p, 640, 560);
    let his = null;
    await expect.poll(async () => {
      his = await read(gm, NEAR);
      return [his.canvas === his.page * 2, his.step > 10];
    }, { timeout: 30_000, message: "his map drawn from the picture at the screen's pixels" }).toEqual([true, true]);
    // The canvases hold the screen's own pixels, and her level is the one
    // whose pixel is about one of the device's (the picture's own, level 0,
    // at 1.88 device pixels a pixel).
    let her = null;
    await expect.poll(async () => {
      her = await read(ana.page, NEAR);
      return [her.canvas === her.page * 2, her.level, her.clear, her.step >= his.step * 0.97];
    }, { timeout: 30_000, message: `her map beside her token as sharp as his (${his.step.toFixed(1)})` }).toEqual([true, 0, 0, true]);
    // Her view laid out at this zoom (the board settles a zoom after a
    // moment; a pan before then would be laid out with it).
    await expect.poll(() => laidHere(ana.page), { timeout: 10_000, message: "her view laid out where it is" }).toBe(true);

    // A pan alone, far from where the view was laid out: the view's tiles
    // asked again there, her map as sharp as his again, and it meets the
    // wall where the squares she sees end (west of 1800), not a coarse
    // pixel further out.
    const FAR = [1560, 1440, 1680, 1520];
    const BESIDE = [WALL - 11, 1440, WALL - 6, 1520];
    for (const p of [gm, ana.page]) await pan(p, 1700, 1400);
    let hisFar = null;
    await expect.poll(async () => {
      hisFar = await read(gm, FAR);
      return hisFar.step > 10;
    }, { timeout: 30_000, message: "his map after the pan" }).toBe(true);
    let herFar = null;
    let beside = null;
    const said = () => `sharpness (mean step): near his ${his.step.toFixed(2)} hers ${her.step.toFixed(2)}; after the pan his ${hisFar.step.toFixed(2)} hers ${herFar?.step.toFixed(2)}, ${herFar?.clear} pixels not opaque; beside the wall ${beside?.clear} of its pixels not opaque`;
    await expect
      .poll(async () => {
        herFar = await read(ana.page, FAR);
        beside = await read(ana.page, BESIDE);
        return [herFar.clear, herFar.step >= hisFar.step * 0.97, beside.clear];
      }, { timeout: 30_000, message: `her map after a pan as sharp as his (${hisFar.step.toFixed(1)}), up to the wall's squares` })
      .toEqual([0, true, 0])
      .catch((e) => {
        console.log(said());
        throw e;
      });
    console.log(`sharpness (mean step): near his ${his.step.toFixed(2)} hers ${her.step.toFixed(2)}; after the pan his ${hisFar.step.toFixed(2)} hers ${herFar.step.toFixed(2)}; her map canvas drawn in ${herFar.ms} ms, his in ${hisFar.ms} ms`);
  } finally {
    for (const c of opened) await c.close();
  }
});
