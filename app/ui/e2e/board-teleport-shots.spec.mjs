// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The teleport points photographed (ADR 0121 item 21, step T14): runs only
// with SHOTS=<dir>, in chromium, and asserts nothing about looks. Two
// scenes of one board, Cripta and Torre, with a two-way link shown to the
// players, a hidden one-way link across them and a hidden one inside
// Cripta: the game master's board, his editor (the rail's Teleporte mode)
// with a point picked, his token stepped onto a point in Tokens mode; a
// player's board before and after her token arrives in Torre; and the same
// on a phone (390 × 844). (Jogar's shots went with Jogar, ADR 0124 R7.)

import { test, expect } from "./fixtures.mjs";
import { layout, drawDungeon, WALLS, GRID, W, H } from "./board-vtt-dungeon.mjs";

const OUT = process.env.SHOTS;
test.skip(!OUT, "SHOTS not set");
test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "chromium", "photographed once, in chromium");
});

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const BOARD = "Mundo/Cena.canvas";
const TABLE = { root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 };
const GAP = 300;
const TX = W + GAP;
const c = (cx, cy) => [cx * 70 + 35, cy * 70 + 35];
const CRIPTA = [
  { id: "tp-aaaaaaaa", at: c(5, 4), to: "tp-bbbbbbbb", shown: true },
  { id: "tp-ffffffff", at: c(2, 2), to: "tp-dddddddd" },
  { id: "tp-cccccccc", at: c(3, 10), to: "tp-eeeeeeee" },
  { id: "tp-eeeeeeee", at: c(13, 11) },
];
const TORRE = [
  { id: "tp-bbbbbbbb", at: c(14, 3), to: "tp-aaaaaaaa", shown: true },
  { id: "tp-dddddddd", at: c(3, 10) },
];
const scene = (id, label, x, map, teleports, walls = true) => ({ id, type: "group", label, x, y: 0, width: W, height: H, verso: { scene: { version: 1, map, grid: GRID, ...(walls ? { walls: WALLS } : {}), teleports } } });
const pic = (id, file, x) => ({ id, type: "file", file, x, y: 0, width: W, height: H });
const ana = { id: "t-ana", type: "file", file: "Mundo/Ana.md", x: 280, y: 280, width: 70, height: 70, verso: { token: { size: 1, name: "Ana" } } };
const served = (list) => list.filter((p) => p.shown).map(({ id, at, shown }) => ({ id, at, shown }));

async function table(app, who) {
  await app.open(`?vault=empty&table=${who}`);
  await app.page.evaluate(([t]) => {
    const h = window.__harness.campaign;
    h.tables = [t];
    h.players = [{ id: "acc-ana", name: "Ana" }];
    h.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
    h.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, [TABLE]);
  await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
}

async function put(app, player) {
  await drawDungeon(app.page, "Mundo/cripta.png");
  await drawDungeon(app.page, "Mundo/torre.png");
  const nodes = [
    scene("cripta", "Cripta", 0, "m1", player ? served(CRIPTA) : CRIPTA, !player),
    scene("torre", "Torre", TX, "m2", player ? served(TORRE) : TORRE, !player),
    pic("m1", "Mundo/cripta.png", 0),
    pic("m2", "Mundo/torre.png", TX),
    ana,
  ];
  await app.writeOutside(BOARD, layout({ nodes, edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", BOARD, "Mundo/cripta.png", "Mundo/torre.png"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const frame = (page, x0, x1) =>
  page.evaluate(([x0, x1, h]) => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / (x1 - x0 + 120), st.height / (h + 200));
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - (x0 + x1) / 2, scrollY: st.height / (2 * zoom) - h / 2 } });
  }, [x0, x1, H]);

/** A key on the token `id`: selected by a click in Tokens mode, then the key. */
async function keyOn(app, phone, id, key) {
  const c = await app.centerOf(id);
  if (phone) await app.page.touchscreen.tap(c.x, c.y);
  else await app.page.mouse.click(c.x, c.y);
  await expect.poll(() => app.page.evaluate((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true, id)).toBe(true);
  await app.page.getByTestId("board-tokens-mode").focus();
  await app.page.keyboard.press(key);
}

const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "phone" : "desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    const tag = size ? "phone" : "desktop";

    test("the game master's points: the board, the editor, a token stepped onto one", async ({ app, page }) => {
      await table(app, "owner");
      await put(app, false);
      await frame(page, 0, TX + W);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/tp-${tag}-1-gm-board.png` });
      await app.railMode("teleport");
      await expect(page.getByTestId("board-teleports")).toBeVisible();
      const p = await onPage(page, ...CRIPTA[0].at);
      if (size) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
      await expect(page.getByTestId("board-tp-picked")).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/tp-${tag}-2-gm-editor-picked.png` });
      await app.railMode("tokens");
      await frame(page, 0, W);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/tp-${tag}-3-gm-tokens-cripta.png` });
      await keyOn(app, size !== null, "t-ana", "ArrowRight");
      await expect(page.getByTestId("board-teleport-said")).toHaveText("Ana chegou à cena Torre");
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/tp-${tag}-4-gm-arrived.png` });
    });

    test("a player's board before and after her token arrives in Torre", async ({ app, page }) => {
      await table(app, "player");
      await page.evaluate(([cr, to, tx]) => {
        const abs = (list, x) => list.map((p) => ({ id: p.id, at: [p.at[0] + x, p.at[1]], to: p.to ?? null, shown: p.shown === true }));
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
        window.__harness.rooms.teleports = [
          { id: "cripta", rect: [0, 0, 1400, 980], points: abs(cr, 0) },
          { id: "torre", rect: [tx, 0, tx + 1400, 980], points: abs(to, tx) },
        ];
      }, [CRIPTA, TORRE, TX]);
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      await put(app, true);
      await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Cripta");
      if (await page.getByTestId("board-rail-help-ok").isVisible()) await page.getByTestId("board-rail-help-ok").click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/tp-${tag}-5-player-before.png` });
      await keyOn(app, size !== null, "t-ana", "ArrowRight");
      await expect(page.getByTestId("board-teleport-said")).toHaveText("Ana chegou à cena Torre", { timeout: 8000 });
      await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Torre");
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${OUT}/tp-${tag}-6-player-arrived.png` });
    });
  });
}
