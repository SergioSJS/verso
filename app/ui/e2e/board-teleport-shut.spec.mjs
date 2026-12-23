// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the game master's window says of a player's token on a teleport (the
// play test of 2026-12-22), against the harness; her moves come as the room
// sends them:
// - onto stairs to a scene he hides, or to a board she does not see: the
//   token stands on an ordinary cell, and a line says where it leads and why;
// - onto stairs to a scene they see, or an ordinary cell: nothing;
// - taken by stairs to another board: "Ana foi para Catacumba", with no
//   Desfazer (it made a second Ana); a token deleted keeps its line and its
//   Desfazer.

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

const SHOTS = process.env["SHOTS"] ?? "e2e/results";
const BOARD = "Mundo/Cena.canvas";
const FAR = "Mundo/Catacumba.canvas";
const GRID = { type: "square", size: 70, origin: [0, 0], unit: "m", distance: 1.5, diagonals: "5-10-5", snap: true, shown: true, color: "auto", opacity: 0.5, width: 1 };
const scene = (id, label, x, teleports, more = {}) => ({ id, type: "group", label, x, y: 0, width: 700, height: 700, verso: { scene: { version: 1, grid: GRID, teleports }, ...more } });
const HERE = [
  scene("cripta", "Cripta", 0, [
    { id: "tp-torre", at: [245, 105], to: "tp-t", shown: true },
    { id: "tp-poco", at: [245, 245], to: "tp-p", shown: true },
    { id: "tp-far", at: [245, 385], to: "tp-c", board: FAR, shown: true },
  ]),
  scene("torre", "Torre", 1000, [{ id: "tp-t", at: [245, 245] }], { secret: true }),
  scene("poco", "Poço", 2000, [{ id: "tp-p", at: [245, 245] }]),
  { id: "t1", type: "file", file: "Mundo/Ana.md", x: 70, y: 70, width: 70, height: 70, verso: { token: { size: 1, name: "Ana" } } },
];

async function asMaster(app, page, farSeen) {
  await app.open("?vault=empty&table=owner");
  await page.evaluate(([b, far, seen]) => {
    const c = window.__harness.campaign;
    c.tables = [{ root: "Mundo", open: true, log_max: 20000, image_max: 10 * 1024 * 1024 }];
    c.notes.set(b, { path: b, released: true, secret_name: false, grant: { kind: "none" } });
    if (seen) c.notes.set(far, { path: far, released: true, secret_name: false, grant: { kind: "none" } });
    c.notes.set("Mundo/Ana.md", { path: "Mundo/Ana.md", released: true, secret_name: false, grant: { kind: "player", account: "acc-bia" } });
    window.__harness.emit("campaign-changed", { paths: [] });
  }, [BOARD, FAR, farSeen]);
  await app.writeOutside("Mundo/Ana.md", "---\ntipo: personagem\n---\n# Ana\n");
  await app.writeOutside(BOARD, layout({ nodes: HERE, edges: [] }));
  await app.writeOutside(FAR, layout({ nodes: [scene("sala", "Sala", 0, [{ id: "tp-c", at: [105, 105] }])], edges: [] }));
  await app.folderChanged(["Mundo/Ana.md", BOARD, FAR], true);
  await app.quickOpen("Cena");
  await app.boardReady();
  await app.settledView();
}

/** Her token (Bia plays Ana) as the room leaves it, in his window. */
const room = (page, to) =>
  page.evaluate((to) => {
    const a = window.__VERSO_TEST__.board;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === "t1" ? { ...e, ...to, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e)), captureUpdate: "NEVER" });
  }, to);

test("her token on stairs to a scene he hides: he is told where it leads, and of no other cell", async ({ app, page }) => {
  await asMaster(app, page, true);
  const line = page.getByTestId("board-teleport-shut");
  await expect(line).toHaveAttribute("data-n", "0");
  await room(page, { x: 140, y: 70 });
  await room(page, { x: 140, y: 210 });
  await room(page, { x: 210, y: 210 });
  await page.waitForTimeout(300);
  await expect(line).toHaveAttribute("data-n", "0");
  await room(page, { x: 140, y: 70 });
  await room(page, { x: 210, y: 70 });
  await expect(line).toHaveText("Ana parou no teleporte para a cena Torre, que está escondida: para os jogadores é uma casa comum.");
  await expect(line).toHaveClass(/is-shown/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/teleport-shut.png` });
});

test("on stairs to a board she does not see: said by her name", async ({ app, page }) => {
  await asMaster(app, page, false);
  await room(page, { x: 210, y: 350 });
  await expect(page.getByTestId("board-teleport-shut")).toHaveText("Ana parou no teleporte para Catacumba, que Bia não vê: ali é uma casa comum.");
});

test("taken to another board: where it went, with no Desfazer; deleted, the line it had", async ({ app, page }) => {
  await asMaster(app, page, true);
  await room(page, { x: 210, y: 350, isDeleted: true });
  const line = page.getByTestId("board-token-gone");
  await expect(line).toHaveText("Ana foi para Catacumba");
  await expect(page.getByTestId("board-token-gone-undo")).toHaveCount(0);
  await expect(page.getByTestId("board-teleport-shut")).toHaveAttribute("data-n", "0");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/teleport-went.png` });
  // Back by the game master's hand, then taken off the board: as before.
  await room(page, { x: 70, y: 70, isDeleted: false });
  await expect(line).toHaveCount(0);
  await room(page, { isDeleted: true });
  await expect(line).toContainText("Ana saiu do board");
  await page.getByTestId("board-token-gone-undo").click();
  await expect.poll(() => page.evaluate(() => window.__VERSO_TEST__.board.getSceneElements().some((e) => e.id === "t1"))).toBe(true);
});
