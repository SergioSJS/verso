// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport point whose far end's scene is paused (ADR 0121 Status 15,
// decided by the maintainer 2026-11-18), against the harness:
// - the game master's judged move in Tokens mode (Jogar's, before ADR 0124
//   R7) onto a SHOWN point does not teleport: the token stays, and he is
//   told "Torre está pausada pelo mestre."; onto a HIDDEN point the token
//   stands on the point, no word;
// - his free move (Mover livre; Preparar's nudge before R7) onto a point
//   sets the token down on it, never teleports (the gate of 2026-11-18);
// - a player's window told by the room "paused there: <scene>" names the
//   scene as her window names it.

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

const SYNCED = { key: "harness", on: true, server: "https://notas.casa", folder: "f1", folder_name: "Campanha", role: "editor", state: "synced", sending: 0, receiving: 0, deletions: null, conflicts: [], refused: [], cloud_only: [], log: [], last: "2026-10-11T12:00:00Z", message: null, problem: null, versions: null, revoked: null, cloud: null };
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const LINKED_CRIPTA = [{ id: "tp-aaaaaaaa", at: [245, 105], to: "tp-bbbbbbbb", shown: true }, { id: "tp-cccccccc", at: [455, 455], to: "tp-dddddddd" }];
const LINKED_TORRE = [{ id: "tp-bbbbbbbb", at: [245, 245], to: "tp-aaaaaaaa", shown: true }, { id: "tp-dddddddd", at: [105, 105] }];
const cripta = (teleports) => ({ id: "cripta", type: "group", label: "Cripta", x: 0, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports } } });
const torre = (teleports) => ({ id: "torre", type: "group", label: "Torre", x: 1000, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports } } });
const tok = (id, note, x, y) => ({ id, type: "file", file: `Mundo/${note}.md`, x, y, width: 70, height: 70, verso: { token: { size: 1, name: note } } });
const BOARD = "Mundo/Cena.canvas";

async function openBoard(app, nodes, notes) {
  for (const n of notes) await app.writeOutside(n, "---\ntipo: personagem\n---\n# Herói\n");
  await app.writeOutside(BOARD, layout({ nodes, edges: [] }));
  await app.folderChanged([...notes, BOARD], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** The token `id` selected by a click, then `key` on the Tokens layer. */
async function keyOn(app, id, key) {
  const c = await app.centerOf(id);
  await app.page.mouse.click(c.x, c.y);
  await expect.poll(() => app.page.evaluate((i) => window.__VERSO_TEST__.board.getAppState().selectedElementIds[i] === true, id)).toBe(true);
  await app.page.getByTestId("board-tokens-mode").focus();
  await app.page.keyboard.press(key);
}

const at = (page, id) =>
  page.evaluate((i) => {
    const e = window.__VERSO_TEST__.board.getSceneElements().find((x) => x.id === i);
    return e ? [e.x, e.y] : null;
  }, id);

async function asMaster(app) {
  await app.open("?vault=empty&table=owner");
  await app.page.evaluate((b) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, BOARD);
}

test.describe("a teleport whose far end is paused", () => {
  test("the game master in Tokens mode: a shown point names the paused scene and the token stays; a hidden one lets it stand", async ({ app, page }) => {
    await asMaster(app);
    await openBoard(app, [cripta(LINKED_CRIPTA), torre(LINKED_TORRE), tok("t1", "Heroina", 140, 70), tok("t2", "Vilao", 350, 420)], ["Mundo/Heroina.md", "Mundo/Vilao.md"]);
    await page.evaluate(() => window.__harness.pauses.told("Mundo/Cena.canvas", ["torre"], "Mundo"));
    await page.evaluate(() => {
      const a = window.__VERSO_TEST__.board;
      const st = a.getAppState();
      const zoom = Math.min(st.width / 800, st.height / 800);
      a.updateScene({ appState: { zoom: { value: zoom }, scrollX: st.width / (2 * zoom) - 350, scrollY: st.height / (2 * zoom) - 350 } });
    });
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    const chip = page.getByTestId("board-scene-bar-scene");
    await expect(chip).toHaveAccessibleName("Cena: Cripta");
    // Onto the shown point: refused, the scene named, the token where it was.
    await keyOn(app, "t1", "ArrowRight");
    await expect(page.getByTestId("board-move-said")).toHaveText("Torre está pausada pelo mestre.");
    // Shown on the board, not only told a screen reader (the real table of 2026-11-19).
    await expect(page.getByTestId("board-move-said")).toHaveAttribute("data-shown", "1");
    expect(await at(page, "t1")).toEqual([140, 70]);
    await expect(chip).toHaveAccessibleName("Cena: Cripta");
    // Onto the hidden point: it stands on it, nothing said of a point or a pause.
    await keyOn(app, "t2", "ArrowRight");
    await expect.poll(() => at(page, "t2")).toEqual([420, 420]);
    await page.waitForTimeout(400);
    expect(await at(page, "t2")).toEqual([420, 420]);
    await expect(chip).toHaveAccessibleName("Cena: Cripta");
    // The notice of the refusal before goes with this step; nothing new is said.
    await expect(page.getByTestId("board-move-said")).toHaveAttribute("data-shown", "0");
  });

  test("the game master's free move (Mover livre) onto a point sets the token down on it, never a teleport", async ({ app, page }) => {
    await app.open("");
    await openBoard(app, [cripta(LINKED_CRIPTA), torre(LINKED_TORRE), tok("t1", "Heroina", 140, 70)], ["Mundo/Heroina.md"]);
    await page.getByTestId("board-rail-free").click();
    await expect(page.getByTestId("board-rail-free")).toHaveAttribute("aria-pressed", "true");
    await keyOn(app, "t1", "ArrowRight");
    await expect.poll(() => at(page, "t1")).toEqual([210, 70]);
    await page.waitForTimeout(400);
    expect(await at(page, "t1")).toEqual([210, 70]);
  });

  test("a player told by the room that the far end is paused: the scene by her window's name", async ({ app, page }) => {
    await app.open("?vault=empty&table=player");
    await page.evaluate(() => {
      const c = window.__harness.campaign;
      c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
      c.notes.set("Mundo/Cena.canvas", { path: "Mundo/Cena.canvas", released: true, secret_name: false, grant: { kind: "none" } });
      c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "group" } });
      window.__harness.emit("campaign-changed", { paths: [] });
      window.__harness.rooms.up = true;
      window.__harness.rooms.shadow = true;
    });
    await page.evaluate((st) => (window.__harness.core.handlers.folder_sync = () => st), SYNCED);
    await app.emit("sync-status", SYNCED);
    const served = (list) => list.filter((p) => p.shown).map(({ id, at, shown }) => ({ id, at, shown }));
    await openBoard(app, [cripta(served(LINKED_CRIPTA)), torre(served(LINKED_TORRE)), tok("t1", "Ana", 140, 70)], ["Mundo/Ana.md"]);
    await expect(page.getByTestId("board-rail")).toHaveAttribute("data-mode", "tokens");
    await expect(page.getByTestId("board-play")).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => { const r = window.__VERSO_TEST__.boardRoom; return { room: !!r, shadow: r?.shadow }; }))
      .toEqual({ room: true, shadow: true });
    await page.evaluate(() => (window.__harness.rooms.refuseNext = { message: "paused there: torre", id: "t1" }));
    await keyOn(app, "t1", "ArrowRight");
    await expect(page.getByTestId("board-move-said")).toHaveText("Torre está pausada pelo mestre.");
    await expect(page.getByTestId("board-move-said")).toHaveAttribute("data-shown", "1");
    // Her view stays on her scene (the room put nothing elsewhere).
    await expect(page.getByTestId("board-scene-bar-scene")).toHaveAccessibleName("Cena: Cripta");
    // The pause of a scene she is not in says nothing to her: the banner
    // named Torre while she moved freely in Cripta (2026-12-22).
    const note = page.getByTestId("board-pause-note");
    await page.evaluate((b) => window.__harness.pauses.told(b, ["cripta", "torre"], "Mundo"), BOARD);
    await expect(note).toHaveText("Cena pausada pelo mestre: Cripta");
    await page.evaluate((b) => window.__harness.pauses.told(b, ["torre"], "Mundo"), BOARD);
    await expect(note).toHaveCount(0);
  });
});
