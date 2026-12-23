// Play's pointer (ADR 0121 P0-3) and the game master's tokens under his veil
// (P0-7), the parts with no DOM: a token is never smaller to the pointer than
// 28 px with a mouse and 44 px with a finger at any zoom, the nearest centre
// wins where padded tokens overlap, a press past them all is the map's; a
// point is under the painted fog when the last stroke holding it covers.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/playHit.ts", "src/board/fog.ts", "src/board/panelPlace.ts", "src/board/playCam.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/playHit",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const h = await import("./.bundles/playHit/playHit.mjs");
const fog = await import("./.bundles/playHit/fog.mjs");
const pp = await import("./.bundles/playHit/panelPlace.mjs");
const cam = await import("./.bundles/playHit/playCam.mjs");

const tok = (id, x, y, side = 50) => ({ id, x, y, width: side, height: side });

describe("A press in Play", () => {
  test("hits a token inside its circle at full size", () => {
    assert.equal(h.hitToken([tok("a", 0, 0)], 25, 25, 1, false), "a");
    assert.equal(h.hitToken([tok("a", 0, 0)], 49, 49, 1, false), null, "the box's corner is outside the circle");
  });
  test("keeps 28 px (mouse) and 44 px (touch) at a low zoom", () => {
    // 50 units at zoom 0.2 are 10 px on screen; 13 px from the centre.
    const x = 25 + 13 / 0.2;
    assert.equal(h.hitToken([tok("a", 0, 0)], x, 25, 0.2, false), "a", "mouse: 14 px of radius");
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 15 / 0.2, 25, 0.2, false), null);
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 21 / 0.2, 25, 0.2, true), "a", "touch: 22 px of radius");
    assert.equal(h.hitToken([tok("a", 0, 0)], 25 + 23 / 0.2, 25, 0.2, true), null);
  });
  test("gives an overlap to the nearest centre, and a tie to the one above", () => {
    const ts = [tok("a", 0, 0), tok("b", 40, 0)];
    assert.equal(h.hitToken(ts, 30, 25, 1, false), "a");
    assert.equal(h.hitToken(ts, 62, 25, 1, false), "b");
    assert.equal(h.hitToken([tok("a", 0, 0), tok("b", 0, 0)], 25, 25, 1, false), "b");
  });
  test("two in one cell: the one she moves first, then from the top down; a press again takes the next", () => {
    const ts = [tok("hers", 0, 0), tok("orc", 0, 0), tok("wolf", 0, 0)];
    assert.deepEqual(h.hitPile(ts, 25, 25, 1, false), ["wolf", "orc", "hers"]);
    const pile = h.hitPile(ts, 25, 25, 1, false, (id) => id === "hers");
    assert.deepEqual(pile, ["hers", "wolf", "orc"]);
    assert.equal(h.pileTakes(pile, [], false), "hers");
    assert.equal(h.pileTakes(pile, ["orc"], false), "orc", "the one selected is the one dragged");
    assert.equal(h.pileTakes(pile, ["hers"], true), "wolf", "Shift adds one not selected yet");
    // With Shift her own is let go of, rather than an orc's refused.
    const own = (id) => id === "hers";
    assert.equal(h.pileTakes(pile, ["hers", "far"], true, own), "hers");
    assert.equal(h.pileTakes(["wolf", "orc"], [], true, own), "wolf", "none of hers: the first, refused in words");
    assert.equal(h.pileTakes([], ["hers"], false), null);
    assert.equal(h.pileNext(pile, "hers"), "wolf");
    assert.equal(h.pileNext(pile, "orc"), null);
  });
  test("a figure in the middle cell of a large creature is reached, one at its side is not of the pile", () => {
    const ts = [tok("hers", 50, 50), tok("ogre", 0, 0, 150)];
    assert.deepEqual(h.hitPile(ts, 75, 75, 1, false, (id) => id === "hers"), ["hers", "ogre"]);
    // The creature's rim is the creature's, whoever's the figure is.
    assert.deepEqual(h.hitPile(ts, 10, 75, 1, false, (id) => id === "hers"), ["ogre"]);
    assert.deepEqual(h.hitPile(ts, 75, 52, 1, false, (id) => id === "hers"), ["hers", "ogre"], "the figure's own edge");
    // Two side by side far out: the padded circles overlap, the places do not.
    assert.deepEqual(h.hitPile([tok("a", 0, 0), tok("b", 50, 0)], 45, 25, 0.2, true), ["a"]);
  });
  test("is the map's past every token, and never with no zoom", () => {
    assert.equal(h.hitToken([tok("a", 0, 0)], 300, 300, 1, true), null);
    assert.equal(h.hitToken([tok("a", 0, 0)], 25, 25, 0, false), null);
  });
});

describe("A round target's reach (the polish round of 2026-11-19)", () => {
  test("a teleport point answers a finger 44 px across at any zoom, a mouse as before (17 px)", () => {
    assert.equal(h.hitReach(1, false, 17), 17);
    assert.equal(h.hitReach(1, true, 17), 22);
    assert.equal(h.hitReach(0.2, true, 17), 110, "22 px at 20 %");
    assert.equal(h.hitReach(0.2, false, 11), 70, "a door's 14 px with a mouse");
  });
});

describe("A door in Play (the gate's D1)", () => {
  const door = (wall, x, y) => ({ scene: "s", wall, x, y });
  test("a token beats a door at the same place", () => {
    const got = h.hitPlay([tok("a", 0, 0)], [door("d", 25, 25)], 25, 25, 1, true);
    assert.deepEqual(got, { token: "a" });
  });
  test("a token beats a door at equal distance", () => {
    // The press halfway between the token's centre and the door's.
    const got = h.hitPlay([tok("a", 0, 0)], [door("d", 45, 25)], 35, 25, 1, false);
    assert.deepEqual(got, { token: "a" });
  });
  test("a door is hit within 14 px (mouse) or 22 px (touch), never under 11, nearest wins", () => {
    assert.equal(h.hitDoor([door("d", 100, 100)], 113, 100, 1, false)?.wall, "d");
    assert.equal(h.hitDoor([door("d", 100, 100)], 115, 100, 1, false), null);
    assert.equal(h.hitDoor([door("d", 100, 100)], 121, 100, 1, true)?.wall, "d");
    assert.equal(h.hitDoor([door("d", 100, 100)], 123, 100, 1, true), null);
    assert.equal(h.hitDoor([door("a", 100, 100), door("b", 110, 100)], 106, 100, 1, false)?.wall, "b");
    assert.equal(h.hitPlay([], [door("d", 100, 100)], 300, 300, 1, true), null, "the map");
  });
  test("a door's button keeps its size relative to the map: 0.4 of a cell, no upper bound, floor 12 px (mouse) or 20 px (touch)", () => {
    assert.equal(h.doorSide(64, 1), 26);
    assert.equal(h.doorSide(64, 2), 51);
    assert.equal(h.doorSide(64, 0.5), 13);
    assert.equal(h.doorSide(64, 0.17), 12);
  });
  test("a round editor icon keeps its size relative to the map, never under 7 px", () => {
    assert.equal(h.iconPx(10, 1), 10);
    assert.equal(h.iconPx(10, 2), 20);
    assert.equal(h.iconPx(10, 0.25), 7);
  });
});

describe("A token's HUD round it (the gate's D3; its card replaced, 2026-11-18)", () => {
  const S = { btn: 32, left: 2, right: 1, pill: { width: 110, height: 32 } };
  test("its columns right beside the token, the pill above it and above the column of two (2026-11-18: it lay over Esconder)", () => {
    const at = pp.placeHud({ left: 100, top: 200, width: 32, height: 32 }, 1500, 1000, S);
    assert.equal(at.mode, "ring");
    assert.equal(at.left.x, 100 - 6 - 32);
    assert.equal(at.right.x, 100 + 32 + 6);
    // The column of two (70 px) centred on a token of 32 rises 19 px over it.
    assert.equal(at.left.y, 216 - 35);
    assert.equal(at.pill.y, 216 - 35 - 6 - 32);
  });
  test("near the pane's corner it goes to the other side, and stays 8 px inside", () => {
    const at = pp.placeHud({ left: 1440, top: 950, width: 32, height: 32 }, 1500, 1000, S);
    assert.equal(at.mode, "ring");
    assert.ok(at.right.x + 32 <= 1440 && at.left.x + 32 <= 1440, "left of the token");
    assert.ok(at.left.y >= 8 && at.left.y + 70 <= 1000 - 8);
    const tight = pp.placeHud({ left: 100, top: 10, width: 32, height: 32 }, 300, 500, S);
    assert.equal(tight.mode, "ring");
    assert.ok(tight.pill.y >= 10 + 32, "the pill below, with no room above");
    assert.ok(tight.pill.x >= 8 && tight.pill.x + 110 <= 300 - 8);
  });
});

describe("Play's camera (the gate's D2, D10)", () => {
  const scene = { x: 0, y: 0, width: 2048, height: 2048 };
  test("never opens with a cell under 32 px, then centres on the players' tokens, held on the scene", () => {
    const fitted = { zoom: 0.17, scrollX: 0, scrollY: 0 };
    const c = cam.openCam(fitted, scene, 64, [{ x: 640, y: 640, width: 64, height: 64 }], [], 390, 780);
    assert.equal(c.zoom, 0.5);
    const mid = { x: 390 / (2 * c.zoom) - c.scrollX, y: 780 / (2 * c.zoom) - c.scrollY };
    assert.ok(Math.abs(mid.x - 672) < 1, "centred on her token across");
    assert.ok(-c.scrollY >= 0 && Math.abs(mid.y - 780) < 1, "held on the scene down (its top edge)");
    const kept = { zoom: 0.8, scrollX: 3, scrollY: 4 };
    assert.deepEqual(cam.openCam(kept, scene, 64, [], [], 390, 780), kept, "a board's camera large enough is kept");
  });
  test("a player lands with her token between 36 and 96 px", () => {
    const c = cam.landCam({ x: 640, y: 640, width: 64, height: 64 }, 64, 64, scene, 390, 780);
    assert.ok(c.zoom * 64 >= 36 && c.zoom * 64 <= 96);
  });
  test("a token dropped near the edge brings the camera, 96 px inside", () => {
    const c0 = { zoom: 1, scrollX: 0, scrollY: 0 };
    const next = cam.keepIn(c0, { x: 10, y: 300, width: 40, height: 40 }, 390, 780);
    assert.ok(next);
    assert.equal((10 + next.scrollX) * next.zoom, 96);
    assert.equal(cam.keepIn(c0, { x: 200, y: 300, width: 40, height: 40 }, 390, 780), null, "well inside: left alone");
  });
  test("Meu token centres her token at 44 px at least", () => {
    const c = cam.mineCam({ zoom: 0.2, scrollX: 0, scrollY: 0 }, { x: 600, y: 600, width: 64, height: 64 }, 390, 780);
    assert.ok(c.zoom * 64 >= 44 - 1e-9);
    assert.ok(Math.abs((632 + c.scrollX) * c.zoom - 195) < 1e-6);
  });
  test("a view resized after a landing keeps the same place in its middle", () => {
    const c = cam.centred(500, 300, 2, 400, 765);
    const next = cam.resizedCam(c, { w: 400, h: 765 }, { w: 380, h: 791 });
    assert.equal(next.zoom, 2);
    assert.ok(Math.abs(380 / (2 * next.zoom) - next.scrollX - 500) < 1e-9, "same middle across");
    assert.ok(Math.abs(791 / (2 * next.zoom) - next.scrollY - 300) < 1e-9, "same middle down");
    assert.deepEqual(cam.resizedCam(c, { w: 400, h: 765 }, { w: 400, h: 765 }), c, "no change, no move");
    assert.ok(cam.sameCam(c, { ...c, scrollX: c.scrollX + 0.4 }), "within half a unit: still");
    assert.ok(!cam.sameCam(c, { ...c, scrollY: c.scrollY + 1 }), "panned");
    assert.ok(!cam.sameCam(c, { ...c, zoom: 2.01 }), "zoomed");
  });
});

describe("Under the game master's painted fog", () => {
  const painted = (base, ops) => ({ kind: "painted", base, ops });
  test("a clear scene with a covering rectangle", () => {
    const p = painted("clear", [["rect", "cover", 0, 0, 100, 100]]);
    assert.equal(fog.coveredAt(p, 50, 50), true);
    assert.equal(fog.coveredAt(p, 150, 50), false);
  });
  test("a covered scene with a revealed room, the last stroke deciding", () => {
    const p = painted("covered", [["rect", "reveal", 0, 0, 100, 100], ["brush", "cover", 10, [50, 50, 60, 50]]]);
    assert.equal(fog.coveredAt(p, 20, 20), false, "revealed");
    assert.equal(fog.coveredAt(p, 55, 55), true, "brushed again");
    assert.equal(fog.coveredAt(p, 300, 300), true, "the base");
  });
  test("a polygon, even-odd, and a negative rectangle", () => {
    const p = painted("clear", [["poly", "cover", [0, 0, 100, 0, 100, 100, 0, 100]], ["rect", "reveal", 80, 80, -20, -20]]);
    assert.equal(fog.coveredAt(p, 10, 10), true);
    assert.equal(fog.coveredAt(p, 70, 70), false);
    assert.equal(fog.coveredAt(p, 110, 10), false);
  });
});
