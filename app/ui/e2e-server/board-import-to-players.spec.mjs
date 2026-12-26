// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The most basic path of the virtual tabletop, on a real `verso serve` (the
// play test of 2026-12-22): the game master imports a Universal VTT map
// with its picture kept from the players, as the import leaves it, shows
// the board to the table, puts a token in and turns token vision on. The
// players' window stays open all the while. She had a blank sheet, then
// "O mapa desta cena não chegou para você", for good: his window asked
// whether the players needed the map before its change was in the room, and
// never again. Now both sides are told while the hidden map is shown to
// nobody, and with the vision on it reaches her with nothing more done by
// him; the picture's file and its name never do.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, entries, invoke, seeBoard, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

/** A Universal VTT file of 10 × 8 squares of 60 px, its picture all green. */
async function dungeon(page) {
  const image = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 480;
    const x = c.getContext("2d");
    x.fillStyle = "rgb(0,160,40)";
    x.fillRect(0, 0, 600, 480);
    return c.toDataURL("image/png").split(",")[1];
  });
  const pt = (x, y) => ({ x, y });
  const map = { format: 0.3, resolution: { map_origin: pt(0, 0), map_size: pt(10, 8), pixels_per_grid: 60 }, line_of_sight: [[pt(1, 1), pt(2, 1)]], objects_line_of_sight: [], portals: [], lights: [], image };
  return { name: "zqgruta.dd2vtt", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(map)) };
}

async function openBoard(page, folder, name) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await drawn(page);
}

const drawn = (page) => page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 1 && window.__VERSO_TEST__.board.getAppState().width > 0, null, { timeout: 30_000 });

/** The green pixels of the map on her table's canvas. */
const green = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid="board-scene-map"]');
    if (!(c instanceof HTMLCanvasElement) || c.width === 0) return 0;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i + 1] > 120 && d[i] < 60) n++;
    return n;
  });

test("a map imported, the board shown, vision turned on: she sees the map with nothing more done, and never its file", async ({ browser, page: gm }, info) => {
  test.skip(info.project.name !== "chromium", "a room follows a window in front");
  test.setTimeout(240_000);
  const tag = `import-${info.project.name}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Importa ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Importa ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n" });
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    // Everything her window is told, by the socket: searched for the picture's name.
    const heard = [];
    ana.page.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(String(f.payload))));
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });

    // The import, by the palette; the picture's box is left as it comes.
    await gm.reload();
    await expect(gm.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
    await gm.keyboard.press("ControlOrMeta+Shift+p");
    await gm.keyboard.type("Importar mapa Universal VTT");
    await gm.keyboard.press("Enter");
    const dialog = gm.getByRole("dialog", { name: "Importar mapa Universal VTT" });
    await expect(dialog).toBeVisible();
    await dialog.locator('input[type="file"]').setInputFiles(await dungeon(gm));
    await expect(dialog.getByLabel("Os jogadores ainda não veem esta imagem")).toBeChecked();
    await dialog.getByRole("button", { name: "Importar", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await drawn(gm);
    const board = (await entries(gm)).find((p) => p.endsWith("zqgruta.canvas"));
    const picture = board.replace(/canvas$/, "png");

    // The board shown to the table; no fog and no vision say what of the
    // hidden map she may see: none of it, and both sides are told.
    await invoke(gm, "access_set", { paths: [board], change: set("see") });
    await openBoard(ana.page, folder.id, "zqgruta");
    await seeBoard(ana.page);
    await expect(gm.getByTestId("board-map-unshown-chip")).toContainText("Os jogadores não veem o mapa de zqgruta", { timeout: 30_000 });
    await expect(ana.page.getByTestId("board-fog-wait")).toContainText("o mestre ainda não o mostrou", { timeout: 30_000 });
    expect(await green(ana.page)).toBe(0);

    // A token of hers put in, then vision: he does nothing else.
    await gm.getByTestId("board-rail-tokens").click();
    await gm.getByTestId("board-rail-add-token").click();
    const field = gm.getByRole("combobox", { name: "Token de qual nota?" });
    await field.fill("Ficha");
    await expect(gm.locator(".quick:not([hidden]) .quick-list li").first()).toContainText("Ficha");
    await field.press("Enter");
    const tokens = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().filter((e) => e.customData?.canvas?.verso?.token).length);
    await expect.poll(() => tokens(ana.page), { timeout: 30_000 }).toBe(1);
    await gm.getByTestId("board-scene-bar-more").click();
    await gm.getByTestId("board-scene-bar-vision-on").click();
    await expect.poll(async () => (await invoke(gm, "table_fog_tiles", { table: "", board, scene: await sceneOf(gm) })).ready, { timeout: 60_000 }).toBe(true);
    await expect(gm.getByTestId("board-map-unshown-chip")).toHaveCount(0);
    await expect(ana.page.getByTestId("board-fog-map")).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => green(ana.page), { timeout: 30_000 }).toBeGreaterThan(1_000);

    // The picture is his alone still: refused, and named nowhere.
    const status = await ana.page.evaluate(async ([id, p]) => (await fetch(`/f/${encodeURIComponent(id)}/${p}`)).status, [folder.id, picture]);
    expect(status).not.toBe(200);
    expect(await entries(ana.page)).not.toContain(picture);
    expect(await ana.page.content()).not.toContain("zqgruta.png");
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.filter((f) => f.includes("zqgruta.png"))).toEqual([]);
  } finally {
    for (const c of opened) await c.close();
  }
});

/** The board's one scene, by id. */
const sceneOf = (page) => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.customData?.canvas?.verso?.scene).id);
