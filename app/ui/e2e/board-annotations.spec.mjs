// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players' annotations inside a scene (ADR 0121 step T10b), as lesson 26's
// "Notes on the map" teaches them, against the harness: the game master's
// scene dialog has the switch "Players may annotate here" (on by default,
// written "off" in the scene's record) and "Clear the players' annotations",
// which counts what the server stamped with a player's account in the scene,
// asks first, and deletes only that — the game master's own drawing stays.
// In a player's room a refused change inside a scene is said politely,
// never whose the thing is. A player who only sees the board draws inside
// a scene whose switch is on (T10c): her strokes there go to the room, one
// outside is taken back and said. Also at a phone's size (390 × 844).

import { test, expect } from "./fixtures.mjs";

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const GROUP = { id: "cena", type: "group", label: "Cripta", x: 0, y: 0, width: 1400, height: 1000, verso: { scene: { version: 1, grid: GRID } } };
const drawn = (id, x, by) => ({ id, type: "freedraw", x, y: 200, width: 60, height: 40, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 2, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, points: [[0, 0], [30, 20], [60, 40]], pressures: [], simulatePressure: true, lastCommittedPoint: null, ...(by ? { customData: { verso: { by } } } : {}) });
const BOARD = {
  nodes: [GROUP, { id: "lembrete", type: "text", text: "porta trancada", x: 600, y: 600, width: 200, height: 80, verso: { by: "acc-ana" } }],
  edges: [],
  verso: { version: 1, drawing: [drawn("mestre", 100), drawn("ana", 300, "acc-ana"), drawn("longe", 2000, "acc-ana")] },
};

/** A board in Obsidian's own layout (a board in another is kept out of its room until saved). */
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

async function openBoard(app) {
  await app.writeOutside("Cena.canvas", layout(BOARD));
  await app.folderChanged(["Cena.canvas"], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

const fileOf = async (app) => JSON.parse(await app.file("Cena.canvas"));
const bySave = async (check) => expect.poll(check, { timeout: 8000 }).toBeTruthy();

// The scene's dialog: "Ajustes da cena…" in the scene chip's menu (ADR
// 0124 item 10), on every size.
async function sceneDialog(app, page) {
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-settings").click();
  const dialog = page.getByTestId("board-scene-dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "on a phone" : "on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });

    test("the game master clears the players' annotations of a scene, asked first, and keeps his own", async ({ app, page }) => {
      await app.open("");
      await openBoard(app);
      let dialog = await sceneDialog(app, page);
      const clear = page.getByTestId("board-scene-clear");
      // The stroke and the card a player put in the scene; not the one outside it, not his.
      await expect(clear).toHaveText("Limpar 2 anotações dos jogadores");
      await clear.click();
      await expect(dialog.getByRole("group", { name: "Apagar 2 anotações dos jogadores desta cena?" })).toBeVisible();
      await page.getByTestId("board-scene-clear-no").click();
      await expect(clear).toBeVisible();
      await clear.click();
      await page.getByTestId("board-scene-clear-yes").click();
      await expect(dialog).toBeHidden();
      await bySave(async () => {
        const f = await fileOf(app);
        const ids = (f.verso.drawing ?? []).map((d) => d.id).sort().join(",");
        return ids === "longe,mestre" && !f.nodes.some((n) => n.id === "lembrete");
      });
      // Nothing of the players' left in it: the button says so and is off.
      dialog = await sceneDialog(app, page);
      await expect(page.getByTestId("board-scene-clear")).toBeDisabled();
      await expect(page.getByTestId("board-scene-clear")).toHaveText("Os jogadores não anotaram nada nesta cena");
    });

    test("the switch Players may annotate here, on by default, written off and on again", async ({ app, page }) => {
      await app.open("");
      await openBoard(app);
      await sceneDialog(app, page);
      const box = page.getByTestId("board-scene-annotate");
      await expect(box).toBeChecked();
      await expect(box).toHaveAccessibleName("Jogadores podem anotar aqui");
      await expect(box).toHaveAccessibleDescription(/Um jogador que edita o quadro muda ou apaga o que os jogadores puseram; quem só vê, só o que pôs/);
      await box.uncheck();
      await page.getByTestId("board-scene-apply").click();
      await bySave(async () => (await fileOf(app)).nodes.find((n) => n.id === "cena").verso.scene.annotate === "off");
      // The grid is kept as it was.
      expect((await fileOf(app)).nodes.find((n) => n.id === "cena").verso.scene.grid.size).toBe(70);
      await sceneDialog(app, page);
      await expect(box).not.toBeChecked();
      await box.check();
      await page.getByTestId("board-scene-apply").click();
      await bySave(async () => !("annotate" in (await fileOf(app)).nodes.find((n) => n.id === "cena").verso.scene));
    });
  });
}

test("in a player's room a refused change inside a scene is said, never whose it is", async ({ app, page }) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
  });
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await openBoard(app);
  await expect
    .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow, held: r ? r.resolved().has("mestre") : null }; }))
    .toEqual({ room: true, shadow: true, held: true });
  for (const [message, said] of [
    ["not the players': inside a scene players change only what players added", "Dentro da cena os jogadores mudam só o que os jogadores puseram."],
    ["inside a scene only the game master changes anything", "Dentro desta cena só o mestre muda algo agora."],
    // Into the fog or out of her sight (2026-11-18): why, never where.
    ["outside your sight: drawn where you do not see", "Você só pode desenhar onde enxerga: o que saía da sua visão foi descartado."],
  ]) {
    await page.evaluate((m) => (window.__harness.rooms.refuseNext = { message: m, id: "mestre" }), message);
    // The game master's stroke moved, in one change.
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "mestre" ? { ...e, x: e.x + 30, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)), captureUpdate: "IMMEDIATELY" });
    });
    await expect(page.locator("#status")).toHaveText(said);
    // Taken back in place.
    await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "mestre")?.x)).toBe(100);
  }
});

// The real-app retest of 2026-11-22: a player's eraser over the game
// master's stroke read the room's generic refusal ("A mesa recusou uma
// alteração do quadro…"), not that the stroke is not hers.
test("in a player's room her eraser over a stroke not hers is refused as that stroke is not hers", async ({ app, page }) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
  });
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await openBoard(app);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.boardRoom?.resolved().has("mestre") ?? false)).toBe(true);
  await page.evaluate((m) => (window.__harness.rooms.refuseNext = { message: m, id: "mestre" }), "not the players': inside a scene players change only what players added");
  // The game master's stroke erased, in one change.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "mestre" ? { ...e, isDeleted: true, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)), captureUpdate: "IMMEDIATELY" });
  });
  await expect(page.locator("#status")).toHaveText("Esse traço não é seu.");
  // The room never took it.
  expect(await page.evaluate(() => window.__VERSO_TEST__.boardRoom.resolved().get("mestre")?.isDeleted ?? false)).toBe(false);
});

test("one who only sees the board draws inside a scene players may annotate, and nothing outside it", async ({ app, page }) => {
  await app.open("");
  await page.evaluate(() => {
    window.__harness.rooms.up = true;
    window.__harness.rooms.shadow = true;
    window.__harness.rooms.reader = true;
  });
  await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
  await app.emit("sync-status", SYNCED);
  await openBoard(app);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.boardRoom?.reader === true)).toBe(true);
  // Her board draws (the switch is on): not Excalidraw's view mode.
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled)).toBe(false);
  const add = (id, x) =>
    page.evaluate(
      ({ id, x }) => {
        const a = window.__VERSO_TEST__.board;
        const was = a.getSceneElementsIncludingDeleted();
        const one = { ...was.find((e) => e.id === "mestre"), id, x, y: 500, version: 1, versionNonce: 7, seed: 7, customData: undefined, index: null };
        a.updateScene({ elements: [...was, one], captureUpdate: "IMMEDIATELY" });
      },
      { id, x },
    );
  // A stroke inside the scene: in the room.
  await add("dela", 400);
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.boardRoom.resolved().has("dela"))).toBe(true);
  // One outside it: never sent, taken back, said.
  await add("fora", 3000);
  await expect(page.locator("#status")).toHaveText("Você só vê este quadro: fora de uma cena onde os jogadores podem anotar, você não muda nada.");
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "fora"))).toBe(false);
  expect(await page.evaluate(() => window.__VERSO_TEST__.boardRoom.resolved().has("fora"))).toBe(false);
  // The switch off (the game master's, served by the room at a version of
  // its own, as his window sends it): her board is read-only again.
  await page.evaluate(() => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === "cena");
    const canvas = { ...e.customData.canvas, verso: { scene: { ...e.customData.canvas.verso.scene, annotate: "off" } } };
    window.__harness.rooms.serve("Cena.canvas", { ...e, customData: { ...e.customData, canvas }, version: e.version + 1, versionNonce: e.versionNonce + 1 });
  });
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled)).toBe(true);
});

// A reader's strokes (the maintainer, 2026-11-20, ADR 0124 fork 3): one who
// only sees the board has Desenho in the player's place, reduced to a pen,
// a marker and the eraser of her own strokes; Excalidraw's toolbar hidden;
// dimmed in its place where no scene lets the players annotate. On the
// painted page at a desktop's size and 390 × 844.
for (const size of [null, { width: 390, height: 844 }]) {
  test.describe(size ? "a reader's Desenho on a phone" : "a reader's Desenho on a desktop", () => {
    if (size) test.use({ viewport: size, hasTouch: true });
    test("her rail holds Desenho in a player's place; its tools are hers alone, shown whole; her pen's stroke goes to the room", async ({ app, page }, info) => {
      await app.open("");
      await page.evaluate(() => {
        window.__harness.rooms.up = true;
        window.__harness.rooms.shadow = true;
        window.__harness.rooms.reader = true;
      });
      await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
      await app.emit("sync-status", SYNCED);
      await openBoard(app);
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled)).toBe(false);
      const rail = page.getByTestId("board-rail");
      const order = await rail.locator(".board-rail-btn[data-mode]").evaluateAll((bs) => bs.map((b) => b.dataset.mode));
      expect(order).toEqual(["tokens", "draw", "measure", "notes"]);
      await page.getByTestId("board-rail-draw").click();
      await expect(rail).toHaveAttribute("data-mode", "draw");
      const vp = page.viewportSize();
      const railBox = await rail.boundingBox();
      for (const t of ["pen", "marker", "eraser"]) {
        const b = page.getByTestId(`board-rail-reader-${t}`);
        await expect(b).toBeVisible();
        const r = await b.boundingBox();
        // Whole inside the window, never over the rail.
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(vp.width);
        expect(r.y + r.height).toBeLessThanOrEqual(vp.height);
        const overRail = r.x < railBox.x + railBox.width && r.x + r.width > railBox.x && r.y < railBox.y + railBox.height && r.y + r.height > railBox.y;
        expect(overRail, `${t} over the rail`).toBe(false);
        // Painted on top: the button is what its middle shows.
        const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("[data-testid]")?.dataset.testid ?? null, [r.x + r.width / 2, r.y + r.height / 2]);
        expect(top, `${t} painted`).toBe(`board-rail-reader-${t}`);
      }
      // Excalidraw's own toolbar is not painted: nothing of it at its middle.
      const shapes = page.locator(".App-menu_top .shapes-section, .App-toolbar").first();
      if ((await shapes.count()) > 0) {
        const s = await shapes.boundingBox();
        if (s && s.width > 0) {
          const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".shapes-section, .App-toolbar"), [s.x + s.width / 2, s.y + s.height / 2]);
          expect(hit, "Excalidraw's toolbar painted").toBe(false);
        }
      }
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/reader-draw-${info.project.name}${size ? "-phone" : ""}.png` });
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");
      // Nor any button of its shape panel (a pen's "Pressure" stood alone at the left, 2026-12-22).
      const stray = await page.evaluate(() => [...document.querySelectorAll(".excalidraw :is(.App-menu__left, .selected-shape-actions, .selected-shape-actions-container, .compact-shape-actions) button")].filter((b) => getComputedStyle(b).visibility === "visible" && b.getClientRects().length > 0).map((b) => b.getAttribute("aria-label") ?? b.className));
      expect(stray, "Excalidraw's own buttons").toEqual([]);
      // Any other of Excalidraw's tools is taken back to hers; the eraser is chosen from her column.
      await page.evaluate(() => window.__VERSO_TEST__.board.setActiveTool({ type: "rectangle" }));
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");
      await page.getByTestId("board-rail-reader-eraser").click();
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("eraser");
      await expect(page.getByTestId("board-rail-reader-eraser")).toHaveAttribute("aria-pressed", "true");
      await page.getByTestId("board-rail-reader-pen").click();
      await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().activeTool.type)).toBe("freedraw");
      // Her pen's stroke inside the scene goes to the room. (Her eraser —
      // another's stroke kept, hers taken — and her Desenho dimmed with the
      // switch off are tested against a real server,
      // e2e-server/board-annotations.spec.mjs: the harness's room is not the
      // server's for one who only sees the board.)
      const z = (await app.view()).zoom;
      const from = await app.toPage(500, 300);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 80 * z, from.y + 40 * z, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => page.evaluate(() => [...window.__VERSO_TEST__.boardRoom.resolved().values()].some((e) => e.type === "freedraw" && !e.isDeleted && !["mestre", "ana", "longe"].includes(e.id)))).toBe(true);
    });
  });
}
