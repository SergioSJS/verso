// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The real-phone test of 2026-11-22, as the server's end-to-end test: a
// dark scene with vision and a wall, the player's token carrying a
// flickering torch, and the game master NOT on the board — no window of
// his drew the file into its room. A player who only sees the board opens
// it alone: she is served her torch's light around her token (her board
// was all black), a card in its reach, never the card in the dark. She
// moves her token a cell: the scene, the cards and her light stay (her
// board went all white, the scene gone, her token alone), and again after
// a reload. The game master opens the board after: his window holds the
// whole board with her token where she put it, and the file he writes
// keeps every node. The server's own: crates/verso-server/src/tests_board_alone.rs.

import { expect, test } from "@playwright/test";
import { ADMIN, account, api, invoke, keyOnToken, seeBoard, signedIn } from "./access-helpers.mjs";

test.use({ actionTimeout: 15_000 });

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, snap: true };
const BOARD = JSON.stringify({
  nodes: [
    {
      id: "cena", type: "group", label: "Catacumba", x: 0, y: 0, width: 700, height: 700,
      verso: { scene: { version: 1, grid: GRID, vision: {}, light: "dark",
        walls: { version: 1, segments: [{ id: "zqwall", line: [490, 0, 490, 700] }] } } },
    },
    { id: "perto", type: "text", text: "perto", x: 70, y: 70, width: 70, height: 70 },
    { id: "zqlonge", type: "text", text: "zqlonge", x: 560, y: 560, width: 70, height: 70 },
    { id: "t-ana", type: "file", file: "Ficha.md", x: 210, y: 210, width: 70, height: 70,
      verso: { token: { size: 1, name: "Heroína", light: { bright: 3, dim: 6, flicker: true } } } },
  ],
  edges: [],
});

/** How bright her light canvas is at a board point (0 to 255): the dark
 *  over her board, and the glow of her torch where she is served one. Not
 *  its alpha: the glow is laid with one of its own since the darkness is
 *  lifted by the veil's picture (2026-12-22). */
const lightAt = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const c = document.querySelector('[data-testid="board-scene-light"]');
    if (!c || c.width === 0) return 0;
    const dpr = c.width / c.getBoundingClientRect().width;
    const z = s.zoom.value;
    const [r, g, b] = c.getContext("2d").getImageData(Math.round((bx + s.scrollX) * z * dpr), Math.round((by + s.scrollY) * z * dpr), 1, 1).data;
    return (r + g + b) / 3;
  }, [x, y]);

const ids = (page) => page.evaluate(() => (window.__VERSO_TEST__?.board?.getSceneElements() ?? []).filter((e) => !e.isDeleted).map((e) => e.id));
const xOf = (page, id) => page.evaluate((i) => window.__VERSO_TEST__?.board?.getSceneElements().find((e) => e.id === i && !e.isDeleted)?.x, id);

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

/** What she must be shown: her lit card, the scene, her token, her light
 *  near it and the dark far from it. */
async function seesHerLight(page, at) {
  await expect.poll(() => ids(page), { timeout: 30_000 }).toEqual(expect.arrayContaining(["cena", "perto", "t-ana"]));
  expect(await ids(page)).not.toContain("zqlonge");
  await page.evaluate(() => window.__VERSO_TEST__.board.updateScene({ appState: { zoom: { value: 0.6 }, scrollX: 20, scrollY: 20 } }));
  await expect.poll(() => page.getByTestId("board-scene-light").getAttribute("data-lit"), { timeout: 15_000 }).toBe("1");
  // Her torch lifts the dark around her token; the far corner stays dark.
  await expect.poll(async () => (await lightAt(page, at + 35, 245)) - (await lightAt(page, 595, 595)), { timeout: 15_000 }).toBeGreaterThan(100);
}

test("a player alone on a dark board sees her torch, moves, and the game master later gets the whole board", async ({ browser, page: gm }, info) => {
  test.setTimeout(240_000);
  const tag = `escuro-${info.project.name}${info.repeatEachIndex ? `-${info.repeatEachIndex}` : ""}`;
  const opened = [];
  try {
    await gm.context().addInitScript(() => {
      window.__VERSO_TEST__ = {};
    });
    await signedIn(gm, ADMIN.email, ADMIN.password);
    const folder = await api(gm, "POST", "/api/folders", { name: `Catacumba ${tag}` });
    await gm.goto(`/?folder=${folder.id}`);
    await expect(gm.locator("#folder")).toHaveText(`Catacumba ${tag}`, { timeout: 30_000 });
    await invoke(gm, "create_note", { name: "Ficha", text: "# Ficha\n\na heroína\n" });
    const laid = await invoke(gm, "board_text", { json: BOARD });
    expect(await invoke(gm, "create_file", { path: "Cena.canvas", base64: Buffer.from(laid).toString("base64") })).toBe("Cena.canvas");
    await invoke(gm, "campaign_make", { root: "" });
    const ana = await account(browser, gm, { email: `ana-${tag}@verso.test`, name: "Ana", password: "a senha da ana", folder: folder.id, role: "reader" });
    opened.push(ana.context);
    const set = (whole) => ({ kind: "set", set: { whole, rows: [] }, secret_name: null });
    await invoke(gm, "access_set", { paths: ["Cena.canvas"], change: set("see") });
    await invoke(gm, "access_set", { paths: ["Ficha.md"], change: set("edit") });
    // The game master leaves the board closed: only she opens it.
    await gm.goto("about:blank");
    await openBoard(ana.page, folder.id);
    await seeBoard(ana.page);
    // 1. Not all black: her torch's light around her token.
    await seesHerLight(ana.page, 210);
    // 2. One cell left: taken, and the board stays whole and lit.
    await keyOnToken(ana.page, "t-ana", "ArrowLeft");
    await expect.poll(() => xOf(ana.page, "t-ana"), { timeout: 30_000 }).toBe(140);
    await ana.page.waitForTimeout(2000);
    const said = ana.page.getByTestId("board-move-said");
    expect((await said.count()) > 0 ? await said.textContent() : "").toBe("");
    expect(await ana.page.locator("#status").textContent()).not.toContain("fora de uma cena");
    await seesHerLight(ana.page, 140);
    // Another look: the same.
    await ana.page.reload();
    await ana.page.waitForFunction(() => (window.__VERSO_TEST__?.board?.getSceneElements().length ?? 0) >= 2, null, { timeout: 30_000 });
    await expect.poll(() => xOf(ana.page, "t-ana"), { timeout: 30_000 }).toBe(140);
    await seesHerLight(ana.page, 140);
    // 3. The game master opens the board after her: the whole board, her
    // token where she put it.
    await openBoard(gm, folder.id);
    await expect.poll(() => ids(gm), { timeout: 30_000 }).toEqual(expect.arrayContaining(["cena", "perto", "zqlonge", "t-ana"]));
    await expect.poll(() => xOf(gm, "t-ana"), { timeout: 30_000 }).toBe(140);
    // He moves the far card: the file he writes keeps every node, and her move.
    await gm.evaluate(() => {
      const b = window.__VERSO_TEST__.board;
      b.updateScene({ elements: b.getSceneElementsIncludingDeleted().map((e) => (e.id === "zqlonge" ? { ...e, x: e.x - 70, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
    });
    const disk = async () => JSON.parse((await invoke(gm, "read_text", { path: "Cena.canvas" })).text);
    await expect.poll(async () => (await disk()).nodes.find((n) => n.id === "zqlonge")?.x, { timeout: 30_000 }).toBe(490);
    const file = await disk();
    expect(file.nodes.map((n) => n.id).sort()).toEqual(["cena", "perto", "t-ana", "zqlonge"]);
    expect(file.nodes.find((n) => n.id === "t-ana").x).toBe(140);
    expect(JSON.stringify(file.nodes.find((n) => n.id === "cena").verso.scene.walls)).toContain("zqwall");
    // Her board follows his move.
    await expect.poll(() => xOf(ana.page, "t-ana"), { timeout: 30_000 }).toBe(140);
    await seesHerLight(ana.page, 140);
  } finally {
    for (const c of opened) await c.close().catch(() => {});
  }
});
