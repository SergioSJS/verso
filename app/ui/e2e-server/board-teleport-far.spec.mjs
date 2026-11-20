// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's token teleported to ANOTHER BOARD at a real server's table
// (ADR 0121 item 21; the maintainer's "ambos!" of 2026-11-19): a game master
// and a player who sees the boards and edits her sheet, in their own
// browsers. Her step onto a point of the hall that leads to the Torre (a
// board of cells three times bigger): her window opens the Torre's board in
// Tokens mode (Jogar is gone, ADR 0124 R7), on her token as a call lands, at its
// size in the Torre's cells; the game master's hall no
// longer holds it; the Torre's file does. A shown point into a paused scene
// of the Torre refuses the step naming the scene; a hidden point to a board
// she is not served is a plain step onto its square, and nothing of that
// board reaches her window. The server's rules and canaries:
// crates/verso-server/src/board_far_tests.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, keyOnToken, seeBoard, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const grid = (size) => ({ type: "square", size, origin: [0, 0], unit: "m", distance: 1.5, snap: true });
const scene = (id, label, x, size, side, teleports) => ({ id, type: "group", label, x, y: 0, width: side, height: side, verso: { scene: { version: 1, grid: grid(size), teleports } } });

const hall = (at) =>
  JSON.stringify({
    nodes: [
      scene("cena", "Salão", 0, 70, 700, [
        { id: "tp-sobe", at: [245, 105], to: "tp-chega", board: "Torre.canvas", shown: true },
        { id: "tp-pausa", at: [245, 245], to: "tp-topo", board: "Torre.canvas", shown: true },
        { id: "tp-zqsegredo", at: [245, 385], to: "tp-zqcofre", board: "Zq Segredo.canvas" },
      ]),
      { id: "t-ana", type: "file", file: "Ficha.md", x: at[0], y: at[1], width: 70, height: 70, verso: { token: { size: 1, name: "Heroína" } } },
    ],
    edges: [],
  });
const torre = JSON.stringify({
  nodes: [scene("torre", "Torre", 0, 210, 1050, [{ id: "tp-chega", at: [315, 315] }]), scene("topo", "Topo", 2000, 70, 700, [{ id: "tp-topo", at: [105, 105] }])],
  edges: [],
});
const segredo = JSON.stringify({ nodes: [scene("zqcofre", "Zq Cofre", 0, 70, 700, [{ id: "tp-zqcofre", at: [105, 105] }])], edges: [] });

async function openBoard(page, folder, name, least) {
  await page.goto(`/?folder=${folder}`);
  await expect(page.locator("#notes li").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("ControlOrMeta+p");
  const box = page.getByRole("combobox", { name: "Abrir…" });
  await expect(box).toBeFocused();
  await box.fill(name);
  await expect(page.locator(".quick:not([hidden]) .quick-list li").first()).toContainText(name);
  await box.press("Enter");
  await page.waitForFunction((n) => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= n && window.__VERSO_TEST__.board.getAppState().width > 0, least, { timeout: 30_000 });
}

const token = (page) =>
  page.evaluate(() => {
    const e = window.__VERSO_TEST__?.board?.getSceneElements().find((x) => x.id === "t-ana");
    return e ? [e.x, e.y, e.width, e.height] : null;
  });

async function stage(browser, gm, info, name, start, opened) {
  const tag = `${name}-${info.project.name}`;
  await gm.context().addInitScript(() => {
    window.__VERSO_TEST__ = {};
  });
  await signedIn(gm, ADMIN.email, ADMIN.password);
  const folder = await api(gm, "POST", "/api/folders", { name: `Longe ${tag}` });
  await gm.goto(`/?folder=${folder.id}`);
  await expect(gm.locator("#folder")).toHaveText(`Longe ${tag}`, { timeout: 30_000 });
  await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
  for (const [path, json] of [
    ["Cena.canvas", hall(start)],
    ["Torre.canvas", torre],
    ["Zq Segredo.canvas", segredo],
  ]) {
    const laid = await invoke(gm, "board_text", { json });
    expect(await invoke(gm, "create_file", { path, base64: Buffer.from(laid).toString("base64") })).toBe(path);
  }
  await invoke(gm, "campaign_make", { root: "" });
  const ana = await account(browser, gm, { email: `ana-far-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
  opened.push(ana.context);
  const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
  await invoke(gm, "access_set", { paths: ["Cena.canvas", "Torre.canvas"], change: set("see") });
  await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
  await openBoard(gm, folder.id, "Cena", 2);
  await openBoard(ana.page, folder.id, "Cena", 2);
  await seeBoard(ana.page);
  await expect.poll(() => token(ana.page), { timeout: 30_000 }).not.toBeNull();
  return { ana: ana.page };
}

/** The scene `id` is on the board her window shows. */
const showing = (page, id) => page.evaluate((i) => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === i), id);

/** Her token well inside the board's view (40 px from each edge), and
 *  never fitted to the screen. */
const wellInside = (page) =>
  page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const s = a.getAppState();
    const e = a.getSceneElements().find((x) => x.id === "t-ana");
    if (!e) return false;
    const z = s.zoom.value;
    const [x, y, w, h] = [(e.x + s.scrollX) * z, (e.y + s.scrollY) * z, e.width * z, e.height * z];
    return x >= 40 && y >= 40 && x + w <= s.width - 40 && y + h <= s.height - 40 && w <= Math.min(s.width, s.height) * 0.8;
  });

test.describe("a player's teleport to another board", () => {
  test.setTimeout(240_000);
  let opened;
  test.beforeEach(({}, info) => {
    opened = [];
    test.skip(info.project.name === "phone", "the keys of a large screen (the phone's landing: e2e/board-teleport-far.spec.mjs)");
  });
  test.afterEach(async () => {
    for (const c of opened) await c.close().catch(() => {});
  });

  test("she lands on the Torre centred on her token, at its cells there, and the hall lets it go", async ({ browser, page: gm }, info) => {
    const { ana } = await stage(browser, gm, info, "sobe", [140, 70], opened);
    await keyOnToken(ana, "t-ana", "ArrowRight");
    // Her window opens the Torre's board on its scene, her token there at a
    // cell of 210, in Tokens mode, the view centred on it. (The hall's tab
    // stays open behind it, as after a call.)
    await expect.poll(() => showing(ana, "torre"), { timeout: 30_000 }).toBe(true);
    await expect.poll(() => token(ana), { timeout: 30_000 }).toEqual([210, 210, 210, 210]);
    // The hall's tab stays open behind it, its rail hidden: the shown one.
    await expect(ana.locator('[data-testid="board-rail"]:visible')).toHaveAttribute("data-mode", "tokens");
    // A call's landing (playCam.ts landCam): centred on her token unless
    // the scene's edge holds the view; her token well inside it.
    await expect.poll(() => wellInside(ana), { timeout: 10_000 }).toBe(true);
    // The game master's hall no longer holds it; the Torre's file does.
    await expect.poll(() => token(gm), { timeout: 30_000 }).toBeNull();
    const text = (await invoke(gm, "read_text", { path: "Torre.canvas" })).text;
    const card = JSON.parse(text).nodes.find((n) => n.id === "t-ana");
    expect([card.x, card.y, card.width, card.height, card.file]).toEqual([210, 210, 210, 210, "Ficha.md"]);
  });

  test("a shown point into a paused scene of the Torre names it, and her token stays", async ({ browser, page: gm }, info) => {
    const { ana } = await stage(browser, gm, info, "pausa", [140, 210], opened);
    await invoke(gm, "table_pause_set", { board: "Torre.canvas", scene: "topo", paused: true });
    await keyOnToken(ana, "t-ana", "ArrowRight");
    await expect(ana.getByTestId("board-move-said")).toHaveText("Topo está pausada pelo mestre.", { timeout: 30_000 });
    expect(await showing(ana, "cena")).toBe(true);
    await expect.poll(() => token(gm), { timeout: 30_000 }).toEqual([140, 210, 70, 70]);
  });

  test("a hidden point to a board she is not served is a plain step, and nothing of it reaches her", async ({ browser, page: gm }, info) => {
    const { ana } = await stage(browser, gm, info, "segredo", [140, 350], opened);
    const heard = [];
    ana.on("websocket", (ws) => ws.on("framereceived", (f) => heard.push(String(f.payload))));
    await keyOnToken(ana, "t-ana", "ArrowRight");
    await expect.poll(() => token(gm), { timeout: 30_000 }).toEqual([210, 350, 70, 70]);
    await ana.waitForTimeout(1000);
    expect(await showing(ana, "cena")).toBe(true);
    for (const word of ["Segredo", "zqcofre", "Cofre", "tp-zq"]) {
      expect(await ana.content()).not.toContain(word);
      expect(heard.join("\n")).not.toContain(word);
    }
  });
});
