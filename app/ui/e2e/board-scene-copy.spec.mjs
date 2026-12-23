// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene copied whole (ADR 0121, the copy and paste of a scene; the
// maintainer, 2026-11-19: two Watabou imports joined in one board). Two
// boards as Watabou's import made them before 2026-11-19 — the same ids in
// both (`wb-scene`, `wb-map`, the same teleport ids) —, each a scene with
// its map, walls, a pair of stairs inside it and painted fog:
//
// - the Cripta copied from Alfa (⌘C) and pasted into Beta (⌘V) is a scene
//   of its own there: it lands where the pointer is, beside Beta's Torre;
//   its grid names its own map card (no "align again"), never Beta's of
//   the same id; its walls and fog came with it (`of` the copy), Beta's
//   own fog untouched; its stairs have fresh ids and still lead to each
//   other, as Beta's do; the game master's move in Jogar lands on its pair
//   in the copy; and the Teleporte tool links Torre's stairs to the copy's;
// - the Cripta duplicated in Alfa (⌘D): beside the original, its own map,
//   its own fog, fresh stairs; both the original's and the copy's stairs
//   land; one ⌘Z takes the whole copy away, its fog included.
//
// The clipboard is the event's own (a DataTransfer), as the browser hands
// it to Excalidraw. What a player is served of a copy is the core's and the
// server's: canaries in `crates/verso-core/tests/board_scene_copy.rs` and
// `crates/verso-server/src/tests_board_fog.rs`.

import { test, expect } from "./fixtures.mjs";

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

const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const WALLS = { version: 1, segments: [{ id: "w1", line: [0, 600, 700, 600] }] };
// The stairs inside each dungeon, the same ids in both boards (one import).
const STAIRS = [
  { id: "tp-eeeeeeee", at: [175, 35], to: "tp-ffffffff", shown: true },
  { id: "tp-ffffffff", at: [455, 35], to: "tp-eeeeeeee", shown: true },
];

/** A board as Watabou's import made it: its scene `wb-scene`, its map
 *  `wb-map`, the stairs, painted fog; a token `t1` in it (Alfa only). */
function board(label, picture, fog, hero) {
  const scene = { version: 1, grid: GRID, map: "wb-map", anchor: { size: [700, 700], box: [0, 0, 700, 700] }, walls: WALLS, teleports: STAIRS, fogged: true };
  const nodes = [
    { id: "wb-scene", type: "group", label, x: 0, y: 0, width: 700, height: 700, verso: { scene } },
    { id: "wb-map", type: "file", file: picture, x: 0, y: 0, width: 700, height: 700, verso: { map: true, locked: true } },
  ];
  if (hero) nodes.push({ id: "t1", type: "file", file: "Heroina.md", x: 70, y: 0, width: 70, height: 70, verso: { token: { size: 1, name: "Heroina" } } });
  const drawing = fog.map(([id, n, op]) => ({ id, type: "rectangle", x: 0, y: 0, width: 700, height: 700, angle: 0, strokeColor: "transparent", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 0, groupIds: [], frameId: null, roundness: null, seed: 1, version: 2, versionNonce: n, isDeleted: false, boundElements: null, updated: 1, link: null, locked: true, customData: { verso: { fog: { of: "wb-scene", n, op } } } }));
  return { nodes, edges: [], verso: { version: 1, drawing } };
}
const ALFA_FOG = [["fa1", 1, ["all", "cover"]], ["fa2", 2, ["rect", "reveal", 0, 0, 350, 700]]];
const BETA_FOG = [["fb1", 1, ["all", "reveal"]]];

/** A picture of 700 × 700 put in the folder (a real PNG the window decodes). */
const putPng = (page, path, colour) =>
  page.evaluate(
    ([p, c]) => {
      const cv = document.createElement("canvas");
      cv.width = 700;
      cv.height = 700;
      const g = cv.getContext("2d");
      g.fillStyle = c;
      g.fillRect(0, 0, 700, 700);
      const b = atob(cv.toDataURL("image/png").split(",")[1]);
      window.__harness.core.put(p, Uint8Array.from(b, (ch) => ch.charCodeAt(0)));
    },
    [path, colour],
  );

async function stage(app, page) {
  await app.open("");
  await putPng(page, "Mapas/a.png", "#3a6");
  await putPng(page, "Mapas/b.png", "#a63");
  await app.writeOutside("Heroina.md", "---\ntipo: personagem\n---\n# Heroína\n");
  await app.writeOutside("Alfa.canvas", layout(board("Cripta", "Mapas/a.png", ALFA_FOG, true)));
  await app.writeOutside("Beta.canvas", layout(board("Torre", "Mapas/b.png", BETA_FOG, false)));
  await app.folderChanged(["Heroina.md", "Alfa.canvas", "Beta.canvas", "Mapas/a.png", "Mapas/b.png"], true);
}

async function open(app, page, name, label) {
  await app.quickOpen(name);
  // The board's own opening done, its view fitted ("fit", openTimes.ts):
  // it fits the view a frame after Excalidraw is up, and on a busy machine
  // that frame came after the view below was set and put it back — the
  // paste's point then lay outside the window and nothing was pasted
  // (WebKit under load).
  await page.waitForFunction(
    (l) =>
      window.__VERSO_TEST__?.board?.getSceneElements().some((e) => e.type === "frame" && e.name === l) &&
      window.__VERSO_TEST__.board.getAppState().width > 0 &&
      window.__VERSO_TEST__.boardOpen?.fit !== undefined,
    label,
  );
  // Two scenes' width in view, the left one at the left.
  await page.evaluate(() => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 2400, st.height / 1100);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 1150, scrollY: st.height / (2 * zoom) - 350 } });
  });
  // Copy, paste and ⌘D are Desenho's (ADR 0124: the board has the rail).
  await railMode(page, "draw");
}

/** A rail's mode (the fixture's `app.railMode`, here from the page). */
async function railMode(page, mode) {
  const rail = page.getByTestId("board-rail");
  await expect(rail).toBeVisible();
  if ((await rail.getAttribute("data-mode")) !== mode) await rail.getByTestId(`board-rail-${mode}`).click();
  await expect(rail).toHaveAttribute("data-mode", mode);
}

/** A point of the board (board units) on the page. */
const onPage = (page, x, y) =>
  page.evaluate(([bx, by]) => {
    const s = window.__VERSO_TEST__.board.getAppState();
    const r = document.querySelector(".excalidraw").getBoundingClientRect();
    return { x: r.left + (bx + s.scrollX) * s.zoom.value, y: r.top + (by + s.scrollY) * s.zoom.value };
  }, [x, y]);

const focusBoard = (page) => page.locator(".board-canvas .excalidraw").focus();

/** ⌘C on the selection: the clipboard event the browser sends, and what
 *  the board wrote in it. */
async function copy(app, page, id) {
  await app.select(id);
  await focusBoard(page);
  return page.evaluate(async () => {
    const dt = new DataTransfer();
    document.activeElement.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: dt }));
    await new Promise((r) => setTimeout(r, 20));
    return dt.getData("excalidraw/clipboard") || dt.getData("text/plain");
  });
}

/** ⌘V of `clip` with the pointer at the board's (x, y). */
async function paste(page, clip, x, y) {
  const p = await onPage(page, x, y);
  // A paste lands at the pointer (F7): moved there in steps, so that the
  // board hears it whatever the mouse did before.
  await page.mouse.move(p.x - 8, p.y - 8);
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll(".excalidraw").length))
    .toBeGreaterThan(0);
  await focusBoard(page);
  await page.evaluate((c) => {
    const dt = new DataTransfer();
    dt.setData("excalidraw/clipboard", c);
    dt.setData("text/plain", c);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
  }, clip);
}

const fileOf = async (app, path) => JSON.parse(await app.file(path));
const scenesOf = (doc) => doc.nodes.filter((n) => n.verso?.scene);
const fogOf = (doc, of) => (doc.verso?.drawing ?? []).filter((d) => d.customData?.verso?.fog?.of === of && !d.isDeleted).map((d) => d.customData.verso.fog);
const bySave = (check) => expect.poll(check, { timeout: 10000 });

/** In Tokens mode (ADR 0124; Jogar is gone), the token `id` of the scene
 *  `sceneId` selected and one cell right by the keys. */
async function stepRight(page, sceneId, id) {
  await railMode(page, "tokens");
  await expect(page.locator(`[data-testid="board-token"][data-token="${id}"]`)).toBeVisible();
  await page.evaluate((i) => window.__VERSO_TEST__.board.updateScene({ appState: { selectedElementIds: { [i]: true } } }), id);
  await page.locator(".board-tokens-mode").focus();
  await page.keyboard.press("ArrowRight");
}
/** Back to Desenho. */
async function leavePlay(page) {
  await railMode(page, "draw");
}
const at = (page, id) => page.evaluate((i) => {
  const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
  return e ? [e.x, e.y] : null;
}, id);
/** The view on the scene at board x `left`. */
const viewOn = (page, left) =>
  page.evaluate((x) => {
    const a = window.__VERSO_TEST__.board;
    const st = a.getAppState();
    const zoom = Math.min(st.width / 800, st.height / 800);
    a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - (x + 350), scrollY: st.height / (2 * zoom) - 350 } });
  }, left);

test("the maintainer's case: a whole scene copied from one Watabou board into another plays, aligns, keeps its fog and walls, and links its stairs", { tag: "@alone" }, async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  const clip = await copy(app, page, "wb-scene");
  // The clipboard carries the scene's fog: locked items, not the frame's children.
  const carried = JSON.parse(clip).elements;
  expect(carried.filter((e) => e.customData?.verso?.fog).map((e) => e.id).sort()).toEqual(["fa1", "fa2"]);

  await open(app, page, "Beta", "Torre");
  await paste(page, clip, 1350, 350);
  await expect(page.getByTestId("board-scene-copied")).toContainText("Cena colada: “Cripta”, com névoa, paredes e teleportes.");
  await bySave(async () => scenesOf(await fileOf(app, "Beta.canvas")).length).toBe(2);
  const beta = await fileOf(app, "Beta.canvas");
  const torre = beta.nodes.find((n) => n.id === "wb-scene");
  const copied = scenesOf(beta).find((n) => n.id !== "wb-scene");
  expect(copied.label).toBe("Cripta");
  // Where the pointer was (beside the Torre).
  expect(copied.x).toBeGreaterThanOrEqual(700);
  expect(Math.abs(copied.x + 350 - 1350)).toBeLessThan(350);
  // Its grid names its own map card (the copy of Alfa's), never Beta's wb-map.
  const s = copied.verso.scene;
  const map = beta.nodes.find((n) => n.id === s.map);
  expect(map.file).toBe("Mapas/a.png");
  expect(s.map).not.toBe("wb-map");
  expect(torre.verso.scene.map).toBe("wb-map");
  expect(beta.nodes.find((n) => n.id === "wb-map").file).toBe("Mapas/b.png");
  expect(s.anchor).toEqual({ size: [700, 700], box: [0, 0, 700, 700] });
  await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
  // Its walls; its fog, pointed at it; Beta's own fog as it was.
  expect(s.walls).toEqual(WALLS);
  expect(s.fogged).toBe(true);
  expect(fogOf(beta, copied.id)).toEqual(ALFA_FOG.map(([, n, op]) => ({ of: copied.id, n, op })));
  expect(fogOf(beta, "wb-scene")).toEqual([{ of: "wb-scene", n: 1, op: ["all", "reveal"] }]);
  // Its stairs: fresh ids, still each other's; Beta's own unchanged.
  const [e, f] = s.teleports;
  expect([e.id, f.id]).not.toContain("tp-eeeeeeee");
  expect([e.id, f.id]).not.toContain("tp-ffffffff");
  expect([e.to, f.to]).toEqual([f.id, e.id]);
  expect(torre.verso.scene.teleports).toEqual(STAIRS);
  // The token came with it, of the same note.
  const hero = beta.nodes.find((n) => n.verso?.token && n.file === "Heroina.md");
  expect(hero.x - copied.x).toBe(70);

  // It plays: the game master's step onto its stairs lands on their pair, in the copy.
  await viewOn(page, copied.x);
  await stepRight(page, copied.id, hero.id);
  await expect.poll(() => at(page, hero.id)).toEqual([copied.x + 420, 0]);
  await leavePlay(page);

  // The Torre's stairs linked to the copy's by the Teleporte tool.
  await open(app, page, "Beta", "Torre");
  await railMode(page, "teleport");
  await expect(page.getByTestId("board-teleports")).toBeVisible();
  const p1 = await onPage(page, 245, 455);
  await page.mouse.click(p1.x, p1.y);
  const p2 = await onPage(page, copied.x + 245, 455);
  await page.mouse.click(p2.x, p2.y);
  await expect(page.getByTestId("board-tp-said")).toHaveText("Pontos ligados: Torre e Cripta.");
  await bySave(async () => (scenesOf(await fileOf(app, "Beta.canvas")).find((n) => n.id === copied.id).verso.scene.teleports ?? []).length).toBe(3);
  const after = await fileOf(app, "Beta.canvas");
  const down = after.nodes.find((n) => n.id === "wb-scene").verso.scene.teleports.find((p) => !STAIRS.some((q) => q.id === p.id));
  const up = after.nodes.find((n) => n.id === copied.id).verso.scene.teleports.find((p) => p.id === down.to);
  expect(up.to).toBe(down.id);
  // Every point of the board one of its own: no link is ambiguous.
  const ids = scenesOf(after).flatMap((n) => n.verso.scene.teleports.map((p) => p.id));
  expect(new Set(ids).size).toBe(ids.length);
  await railMode(page, "draw");
});

test("a scene duplicated in its board (⌘D): beside the original, its own map, fog and stairs; both play; one ⌘Z takes it away", async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  await app.select("wb-scene");
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+d");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).length).toBe(2);
  await expect(page.getByTestId("board-scene-copied")).toContainText("Cena duplicada: “Cripta 2”");
  const alfa = await fileOf(app, "Alfa.canvas");
  const copied = scenesOf(alfa).find((n) => n.id !== "wb-scene");
  // Beside the original, on its row, never over it (Excalidraw puts a duplicate 10 units off).
  expect(copied.x).toBeGreaterThanOrEqual(700);
  expect(copied.y).toBe(0);
  const s = copied.verso.scene;
  expect(s.map).not.toBe("wb-map");
  expect(alfa.nodes.find((n) => n.id === s.map).file).toBe("Mapas/a.png");
  await expect(page.getByTestId("board-scene-needs")).toHaveCount(0);
  expect(s.walls).toEqual(WALLS);
  expect(fogOf(alfa, copied.id)).toEqual(ALFA_FOG.map(([, n, op]) => ({ of: copied.id, n, op })));
  expect(fogOf(alfa, "wb-scene")).toEqual(ALFA_FOG.map(([, n, op]) => ({ of: "wb-scene", n, op })));
  const [e, f] = s.teleports;
  expect([e.to, f.to]).toEqual([f.id, e.id]);
  expect(alfa.nodes.find((n) => n.id === "wb-scene").verso.scene.teleports).toEqual(STAIRS);
  const hero2 = alfa.nodes.find((n) => n.verso?.token && n.id !== "t1");

  // Both play: the original's stairs land in the original, the copy's in the copy.
  await viewOn(page, 0);
  await stepRight(page, "wb-scene", "t1");
  await expect.poll(() => at(page, "t1")).toEqual([420, 0]);
  await leavePlay(page);
  await viewOn(page, copied.x);
  await stepRight(page, copied.id, hero2.id);
  await expect.poll(() => at(page, hero2.id)).toEqual([copied.x + 420, 0]);
  await leavePlay(page);
});

test("one ⌘Z takes a duplicated scene away whole, its fog with it", async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  await app.select("wb-scene");
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+d");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).length).toBe(2);
  await bySave(async () => (await fileOf(app, "Alfa.canvas")).verso.drawing.filter((d) => d.customData?.verso?.fog).length).toBe(4);
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).length).toBe(1);
  const alfa = await fileOf(app, "Alfa.canvas");
  expect(alfa.verso.drawing.filter((d) => d.customData?.verso?.fog).map((d) => d.id).sort()).toEqual(["fa1", "fa2"]);
});

// Only a key duplicated a scene, in Desenho, on the frame's own border (the
// play test of 2026-12-22): the scene's menu has it, and goes there.
test("a scene duplicated from its menu, in Tokens mode: named apart, the board gone to it, one ⌘Z takes it away by name", async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  await leavePlay(page);
  await railMode(page, "tokens");
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-copy").click();
  await expect(page.getByTestId("board-scene-copied")).toContainText("Cena duplicada: “Cripta 2”, com névoa, paredes e teleportes.");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).map((n) => n.label).sort()).toEqual(["Cripta", "Cripta 2"]);
  await expect(page.getByTestId("board-scene-bar-scene")).toContainText("Cripta 2");
  expect(await page.evaluate(() => Object.keys(window.__VERSO_TEST__.board.getAppState().selectedElementIds))).toEqual([]);
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).map((n) => n.label)).toEqual(["Cripta"]);
  await expect(page.getByTestId("board-token-gone")).toContainText("Desfeito: a cena “Cripta 2”");
});

// A token standing in the scene but in no frame of it — put there live by
// "＋ Adicionar token", or moved in by a teleport — goes with the scene
// copied whole (the real-Mac review of 2026-11-20, M2: ⌘C/⌘V and ⌘D left
// such tokens behind).
const loosen = (page, id) =>
  page.evaluate((tid) => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === tid ? { ...e, frameId: null, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)) });
  }, id);

test("a token put in a scene live goes with the scene duplicated (⌘D) and copied (⌘C)", async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  await loosen(page, "t1");
  expect(await page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().find((e) => e.id === "t1").frameId)).toBeNull();
  // ⌘C: the clipboard holds the token.
  const clip = JSON.parse(await copy(app, page, "wb-scene"));
  expect(clip.elements.some((e) => e.customData?.canvas?.verso?.token)).toBe(true);
  // ⌘D: the copy has a token of its own, in its box.
  await app.select("wb-scene");
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+d");
  await bySave(async () => scenesOf(await fileOf(app, "Alfa.canvas")).length).toBe(2);
  const alfa = await fileOf(app, "Alfa.canvas");
  const copied = scenesOf(alfa).find((n) => n.id !== "wb-scene");
  const tokens = alfa.nodes.filter((n) => n.verso?.token);
  expect(tokens.length).toBe(2);
  expect(tokens.some((t) => t.x >= copied.x && t.x < copied.x + copied.width)).toBe(true);
  expect(alfa.nodes.find((n) => n.id === "t1").x).toBe(70);
});

test("a scene cut (⌘X) goes whole, its map, token and fog with it; one ⌘Z brings it back, and a paste puts it once", async ({ app, page }) => {
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  await loosen(page, "t1");
  await app.select("wb-scene");
  await focusBoard(page);
  const clip = await page.evaluate(async () => {
    const dt = new DataTransfer();
    document.activeElement.dispatchEvent(new ClipboardEvent("cut", { bubbles: true, cancelable: true, clipboardData: dt }));
    await new Promise((r) => setTimeout(r, 20));
    return dt.getData("excalidraw/clipboard") || dt.getData("text/plain");
  });
  expect(JSON.parse(clip).elements.some((e) => e.customData?.canvas?.verso?.token)).toBe(true);
  // It has fog: asked, as any way to delete it is (2026-12-23).
  const yes = page.getByRole("alertdialog").getByRole("button", { name: "Apagar a cena" });
  await yes.click();
  const left = async () => {
    const d = await fileOf(app, "Alfa.canvas");
    return [d.nodes.length, fogOf(d, "wb-scene").length];
  };
  await bySave(left).toEqual([0, 0]);
  // The line names the scene, and its Desfazer puts back all of it: it said
  // the tokens alone, and put them back with no map (2026-12-22).
  const line = page.getByTestId("board-token-gone");
  await expect(line).toContainText("A cena “Cripta” saiu do board");
  await page.getByTestId("board-token-gone-undo").click();
  await bySave(left).toEqual([3, 2]);
  await focusBoard(page);
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(left).toEqual([0, 0]);
  await page.keyboard.press("ControlOrMeta+z");
  await bySave(left).toEqual([3, 2]);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await yes.click();
  await bySave(left).toEqual([0, 0]);
  await paste(page, clip, 350, 350);
  await bySave(async () => {
    const d = await fileOf(app, "Alfa.canvas");
    return [scenesOf(d).length, d.nodes.filter((n) => n.file?.endsWith(".png")).length, d.nodes.filter((n) => n.verso?.token).length];
  }).toEqual([1, 1, 1]);
});

test("Seguir o mapa in the scene's settings takes the walls, the stairs and the token with the grid too", async ({ app, page }) => {
  await stage(app, page);
  const b = board("Cripta", "Mapas/a.png", ALFA_FOG, true);
  b.nodes[1].x = 140;
  b.nodes[1].y = 70;
  await app.writeOutside("Alfa.canvas", layout(b));
  await app.folderChanged(["Alfa.canvas"]);
  await open(app, page, "Alfa", "Cripta");
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await page.getByTestId("board-grid-more").click();
  await page.getByTestId("board-scene-follow").click();
  await bySave(async () => {
    const d = await fileOf(app, "Alfa.canvas");
    const s = d.nodes.find((n) => n.id === "wb-scene");
    const t = d.nodes.find((n) => n.id === "t1");
    const at = (p) => [s.x + p[0], s.y + p[1]];
    return { wall: at(s.verso.scene.walls.segments[0].line), stair: at(s.verso.scene.teleports[0].at), token: [t.x, t.y] };
  }).toEqual({ wall: [140, 670], stair: [315, 105], token: [210, 70] });
});

test("a map moved outside Verso: Seguir o mapa takes the walls, the stairs and the token with the grid; the scene renamed from its menu", async ({ app, page }) => {
  await stage(app, page);
  const b = board("Cripta", "Mapas/a.png", ALFA_FOG, true);
  b.nodes[1].x = 140;
  b.nodes[1].y = 70;
  await app.writeOutside("Alfa.canvas", layout(b));
  await app.folderChanged(["Alfa.canvas"]);
  await open(app, page, "Alfa", "Cripta");
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-settings").click();
  await page.getByTestId("board-grid-follow").click();
  const read = async () => {
    const d = await fileOf(app, "Alfa.canvas");
    const s = d.nodes.find((n) => n.id === "wb-scene");
    const t = d.nodes.find((n) => n.id === "t1");
    const at = (p) => [s.x + p[0], s.y + p[1]];
    return { wall: at(s.verso.scene.walls.segments[0].line), stair: at(s.verso.scene.teleports[0].at), token: [t.x, t.y] };
  };
  await bySave(read).toEqual({ wall: [140, 670], stair: [315, 105], token: [210, 70] });
  // The strip closed with the act: no word of an alignment given up.
  await expect(page.locator("#status")).not.toContainText(/cancelado|cancelled/i);
  await page.getByTestId("board-scene-bar-scene").click();
  await page.getByTestId("board-scene-bar-scene-rename").click();
  await page.locator(".prompt-field").fill("Cripta de baixo");
  await page.keyboard.press("Enter");
  await bySave(async () => (await fileOf(app, "Alfa.canvas")).nodes.find((n) => n.id === "wb-scene").label).toBe("Cripta de baixo");
  await expect(page.getByTestId("board-scene-bar")).toContainText("Cripta de baixo");
});

// The play test of 2026-12-22: ⌘V of a scene in Tokens mode did nothing and
// said nothing — the mode's layer lies over the canvas, and Excalidraw takes
// a paste only with its canvas under the pointer. The same with the pointer
// on the rail, in any mode.
test("a scene pastes in Tokens mode and in Névoa, and with the pointer on the rail", async ({ app, page }, info) => {
  test.skip(/phone/.test(info.project.name), "a keyboard's");
  await stage(app, page);
  await open(app, page, "Alfa", "Cripta");
  const clip = await copy(app, page, "wb-scene");
  await open(app, page, "Beta", "Torre");
  const count = async () => scenesOf(await fileOf(app, "Beta.canvas")).length;
  /** ⌘V as the browser sends it, the focus left where the mode has it. */
  const keyPaste = () =>
    page.evaluate((c) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", c);
      const root = document.querySelector(".board-canvas .excalidraw");
      const at = root.contains(document.activeElement) ? document.activeElement : document.body;
      at.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
    }, clip);
  let n = 1;
  for (const mode of ["tokens", "fog"]) {
    await railMode(page, mode);
    const p = await onPage(page, 1350 + 800 * (n - 1), 350);
    await page.mouse.move(p.x - 8, p.y - 8);
    await page.mouse.move(p.x, p.y, { steps: 3 });
    await keyPaste();
    await bySave(count).toBe(++n);
    // What lies over the canvas takes the pointer again.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".board-canvas .excalidraw *")].filter((e) => e.style?.pointerEvents === "none" && /board-(tokens-mode|fog)/.test(String(e.className))).length)).toBe(0);
  }
  await railMode(page, "draw");
  const rail = await page.getByTestId("board-rail").boundingBox();
  await page.mouse.move(rail.x + rail.width / 2, rail.y + 10, { steps: 3 });
  await keyPaste();
  await bySave(count).toBe(++n);
});
