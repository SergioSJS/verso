// A note dropped on a scene (ADR 0121 P1-6), the parts with no DOM: which
// scene holds the drop point (none outside every scene frame), the token's
// box made there as "Tornar token" makes it — one cell of the scene's
// grid, centred on the point and snapped to the cells — and the question's
// words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/tokenPlace.ts", "src/board/dropAskStrings.ts", "src/board/token.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/dropScene",
  outExtension: { ".js": ".mjs" },
  external: ["yaml", "@tauri-apps/*"],
  logLevel: "error",
});
const tp = await import("./.bundles/dropScene/tokenPlace.mjs");
const { dropAskStrings } = await import("./.bundles/dropScene/dropAskStrings.mjs");
const tk = await import("./.bundles/dropScene/token.mjs");

const scene = (id, x, y, w, h, grid) => ({ id, type: "frame", x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, type: "group", x, y, width: w, height: h, verso: { scene: grid ? { grid } : {} } } } });
const plainFrame = (id, x, y, w, h) => ({ id, type: "frame", x, y, width: w, height: h, isDeleted: false, customData: { canvas: { id, type: "group", x, y, width: w, height: h } } });
const note = (x, y) => ({ id: "n", type: "file", file: "Criaturas/Goblin.md", x: x - 200, y: y - 200, width: 400, height: 400 });

describe("Where a dropped note falls", () => {
  test("inside a scene's frame: that scene, with its grid", () => {
    const els = [scene("s", 0, 0, 500, 500, { type: "square", size: 50 })];
    const at = tp.sceneAtPoint(els, { x: 120, y: 80 }, "en");
    assert.equal(at?.id, "s");
    assert.equal(at?.grid?.size, 50);
  });
  test("a scene with no grid is still a scene", () => {
    assert.equal(tp.sceneAtPoint([scene("s", 0, 0, 500, 500, null)], { x: 10, y: 10 }, "en")?.grid, null);
  });
  test("outside every scene, a plain frame or a deleted scene: none (a card or a pin, as before)", () => {
    const els = [scene("s", 0, 0, 500, 500, { type: "square", size: 50 }), plainFrame("f", 1000, 0, 300, 300), { ...scene("d", 2000, 0, 300, 300, null), isDeleted: true }];
    assert.equal(tp.sceneAtPoint(els, { x: 700, y: 10 }, "en"), null);
    assert.equal(tp.sceneAtPoint(els, { x: 1100, y: 10 }, "en"), null);
    assert.equal(tp.sceneAtPoint(els, { x: 2100, y: 10 }, "en"), null);
  });
});

describe("Scenes that overlap: the smallest holding the point, as the judge and the snaps read it", () => {
  // A building (cell 100) inside a town (cell 50) that comes first in the
  // board's order (review of 2026-12-06).
  const els = [scene("town", 0, 0, 2000, 2000, { type: "square", size: 50 }), scene("house", 400, 400, 600, 600, { type: "square", size: 100 })];
  test("the scene at a point inside both is the small one", () => {
    assert.equal(tp.sceneAtPoint(els, { x: 650, y: 650 }, "en")?.id, "house");
    assert.equal(tp.sceneAtPoint(els, { x: 100, y: 100 }, "en")?.id, "town");
  });
  test("a token's box there is in the small scene's cells, on its grid (the HUD's size, Tornar token)", () => {
    assert.deepEqual(tp.tokenBox(els, { x: 650, y: 650 }, 1, "en"), { x: 600, y: 600, width: 100, height: 100 });
  });
  test("the small scene with no grid: no grid there, whatever the town's", () => {
    const loose = [els[0], scene("house", 400, 400, 600, 600, null)];
    assert.deepEqual(tp.tokenBox(loose, { x: 650, y: 650 }, 1, "en"), { x: 615, y: 615, width: 70, height: 70 });
  });
});

describe("A note made a token where it was dropped", () => {
  test("one cell of the scene's grid, snapped to its cells, marked a token of size 1", () => {
    const els = [scene("s", 0, 0, 500, 500, { type: "square", size: 50 })];
    const made = tp.asNewToken(note(130, 80), els, "en");
    assert.deepEqual(tk.tokenOf(made), { size: 1, rest: {} });
    assert.equal(made.width, 50);
    assert.equal(made.height, 50);
    // The centre (130, 80) snaps the box's corner to (100, 50).
    assert.equal(made.x, 100);
    assert.equal(made.y, 50);
    assert.equal(made.file, "Criaturas/Goblin.md");
  });
  test("the same box as Tornar token's (tokenBox) for a card centred on the point", () => {
    const els = [scene("s", 10, 10, 500, 500, { type: "square", size: 64 })];
    const made = tp.asNewToken(note(200, 200), els, "en");
    const box = tp.tokenBox(els, { x: 200, y: 200 }, 1, "en");
    assert.deepEqual({ x: made.x, y: made.y, width: made.width, height: made.height }, box);
  });
  test("a grid that does not snap: centred on the point; no grid: 70 a cell", () => {
    const loose = tp.asNewToken(note(130, 80), [scene("s", 0, 0, 500, 500, { type: "square", size: 50, snap: false })], "en");
    assert.deepEqual([loose.x, loose.y, loose.width], [105, 55, 50]);
    const none = tp.asNewToken(note(130, 80), [scene("s", 0, 0, 500, 500, null)], "en");
    assert.deepEqual([none.x, none.y, none.width], [95, 45, 70]);
  });
  test("verso's other keys kept", () => {
    const made = tp.asNewToken({ ...note(130, 80), verso: { secret: true } }, [scene("s", 0, 0, 500, 500, null)], "en");
    assert.equal(made.verso.secret, true);
    assert.equal(made.verso.token.size, 1);
  });
});

describe("The question's words", () => {
  test("both languages, the same keys, one note by its name and several by their count", () => {
    const pt = dropAskStrings("pt-BR");
    const en = dropAskStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.equal(pt.title, "Token ou cartão?");
    assert.equal(en.title, "Token or card?");
    // On a map a pin is offered too: the title names the three (the gate of 2026-11-18).
    assert.equal(pt.titlePin, "Token, cartão ou alfinete?");
    assert.equal(en.titlePin, "Token, card or pin?");
    assert.deepEqual([pt.token, pt.card, pt.pin, pt.cancel], ["Token", "Cartão", "Alfinete", "Cancelar"]);
    assert.deepEqual([en.token, en.card, en.pin, en.cancel], ["Token", "Card", "Pin", "Cancel"]);
    assert.equal(pt.lead(["Ana"]), "Colocar «Ana» nesta cena como:");
    assert.equal(en.lead(["Ana", "Bo", "Cy"]), "Put 3 notes on this scene as:");
  });
});
