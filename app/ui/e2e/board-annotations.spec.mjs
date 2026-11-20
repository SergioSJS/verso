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

// "Cena e grade…": the board's tools on a desktop; on a phone, whose canvas
// has no such button (a verb of the ⋯ sheet), the scene's own bar.
const sceneButton = (page) => page.getByTestId("board-scene-bar-settings");

async function sceneDialog(app, page) {
  await app.select("cena");
  await sceneButton(page).click();
  await page.getByTestId("board-grid-more").click();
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
      await expect(box).toHaveAccessibleDescription(/Qualquer jogador muda ou apaga o que os jogadores puseram/);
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
  // The switch off (the game master's): her board is read-only again.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "cena" ? { ...e, customData: { ...e.customData, canvas: { ...e.customData.canvas, verso: { scene: { ...e.customData.canvas.verso.scene, annotate: "off" } } } } } : e)),
      captureUpdate: "NEVER",
    });
  });
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getAppState().viewModeEnabled)).toBe(true);
});
