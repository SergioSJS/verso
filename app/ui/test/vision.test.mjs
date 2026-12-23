// Token vision (ADR 0121 item 10, step T12), the window's pure parts: a
// scene's vision settings and a token's vision read as the core reads them
// and written with every default left out, the ghosts and the squares in
// sight read from a served fog, the squares a viewer is shown (covered,
// explored, in sight) and the players' sight's edge, the drag's pace (5 a
// second, the end told once), the bits packed as the core packs them, and
// the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/vision.ts", "src/board/visionStrings.ts", "src/board/fog.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/vision",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const v = await import("./.bundles/vision/vision.mjs");
const words = await import("./.bundles/vision/visionStrings.mjs");
const fog = await import("./.bundles/vision/fog.mjs");

const scene = (rest) => ({ grid: null, map: null, anchor: null, rest });
const token = (rest) => ({ size: 1, rest });

describe("a scene's vision", () => {
  test("is the key's presence; each value read, failing closed as the core", () => {
    assert.equal(v.visionOf({}), null);
    assert.deepEqual(v.visionOf({ vision: {} }), { scope: "player", live: false, ghosts: true });
    assert.deepEqual(v.visionOf({ vision: { scope: "party", live: true, ghosts: "off" } }), { scope: "party", live: true, ghosts: false });
    // A word it does not know: per player; a vision that is no object: the defaults.
    assert.deepEqual(v.visionOf({ vision: { scope: "zq", live: "yes" } }), { scope: "player", live: false, ghosts: true });
    assert.deepEqual(v.visionOf({ vision: true }), { scope: "player", live: false, ghosts: true });
    // Any ghosts key turns them off (the core reads its presence).
    assert.equal(v.visionOf({ vision: { ghosts: false } }).ghosts, false);
  });

  test("is written with every default left out, and taken away whole", () => {
    assert.deepEqual(v.visionData({ scope: "player", live: false, ghosts: true }), {});
    assert.deepEqual(v.visionData({ scope: "token", live: true, ghosts: false }), { scope: "token", live: true, ghosts: "off" });
    const on = v.withVision(scene({ annotate: "off" }), { scope: "party", live: false, ghosts: true });
    assert.deepEqual(on.rest, { annotate: "off", vision: { scope: "party" } });
    assert.deepEqual(v.withVision(on, null).rest, { annotate: "off" });
  });
});

describe("a token's vision", () => {
  test("none sees all around without limit; values read and bounded", () => {
    assert.deepEqual(v.tokenVisionOf(token({})), { range: null, angle: 360, facing: 0 });
    assert.deepEqual(v.tokenVisionOf(token({ vision: { range: 30, angle: 90, facing: 270 } })), { range: 30, angle: 90, facing: 270 });
    assert.deepEqual(v.tokenVisionOf(token({ vision: { range: -1, angle: 900 } })), { range: null, angle: 360, facing: 0 });
    assert.equal(v.tokenVisionOf(token({ vision: { range: 0 } })).range, 0, "a range of 0 sees nothing, kept");
  });

  test("is left out when every value is its default; other keys kept", () => {
    assert.equal(v.tokenVisionData({ range: null, angle: 360, facing: 0 }), null);
    assert.equal(v.tokenVisionData({ range: null, angle: 360, facing: 45 }), null, "a facing means nothing all around");
    assert.deepEqual(v.tokenVisionData({ range: 0, angle: 360, facing: 0 }), { range: 0 });
    assert.deepEqual(v.tokenVisionData({ range: 60, angle: 120, facing: 90 }), { range: 60, angle: 120, facing: 90 });
    const t = v.withTokenVision(token({ darkvision: 60, vision: { range: 5 } }), { range: null, angle: 360, facing: 0 });
    assert.deepEqual(t.rest, { darkvision: 60 });
    assert.deepEqual(v.withTokenVision(t, { range: 30, angle: 360, facing: 0 }).rest, { darkvision: 60, vision: { range: 30 } });
  });

  // The dialog no longer offers the range (2026-11-21): it writes the cone
  // only, and an old range the file holds is kept as it is, never dropped.
  test("the cone written keeps an old range, the darkvision and who as the file holds them", () => {
    const t = v.withTokenCone(token({ vision: { range: 30, darkvision: 12, who: "players" } }), 120, 90);
    assert.deepEqual(t.rest.vision, { range: 30, darkvision: 12, who: "players", angle: 120, facing: 90 });
    assert.deepEqual(v.withTokenCone(t, 360, 90).rest.vision, { range: 30, darkvision: 12, who: "players" });
    assert.deepEqual(v.withTokenCone(token({ vision: { range: "far" } }), 360, 0).rest.vision, { range: "far" }, "even one it cannot read");
    assert.equal("vision" in v.withTokenCone(token({ vision: { angle: 90 } }), 360, 0).rest, false);
  });

  test("a field's text: empty is unlimited, a comma a decimal point", () => {
    assert.equal(v.fieldNumber(""), null);
    assert.equal(v.fieldNumber(" 7,5 "), 7.5);
    assert.equal(v.fieldNumber("x"), "bad");
    assert.equal(v.heavy(1000, null), true);
    assert.equal(v.heavy(1000, 30), true, "by day a range bounds nothing (2026-11-21)");
    assert.equal(v.heavy(1000, 0), false, "a range of 0 sees nothing");
    assert.equal(v.heavy(10, null), false);
  });
});

/** Squares packed as the core packs them: eight a byte, the first the lowest bit, deflated, base64. */
const packed = (bits) => {
  const p = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => {
    if (b) p[i >> 3] |= 1 << (i & 7);
  });
  return deflateSync(p).toString("base64");
};

describe("what a served fog carries", () => {
  test("its ghosts, with their frozen face; malformed ones left out", () => {
    const served = {
      v: 1,
      step: 8,
      cols: 2,
      rows: 1,
      bits: "",
      ghosts: [
        { id: "orc", x: 10, y: 20, w: 50, h: 50, face: { name: "Orc", image: "Anexos/orc.webp", size: 1 } },
        { id: "nameless", x: 0, y: 0, w: 50, h: 50, face: {} },
        { id: "bad", x: "1", y: 0, w: 50, h: 50 },
        { id: "flat", x: 0, y: 0, w: 0, h: 50 },
        "zq",
      ],
    };
    assert.deepEqual(v.ghostsOf(served), [
      { id: "orc", x: 10, y: 20, w: 50, h: 50, name: "Orc", image: "Anexos/orc.webp" },
      { id: "nameless", x: 0, y: 0, w: 50, h: 50, name: "", image: "" },
    ]);
    assert.deepEqual(v.ghostsOf({ v: 1 }), []);
    assert.deepEqual(v.viewGhosts([{ id: "a", x: 1, y: 2, w: 3, h: 4, name: "A", image: "" }, { id: "b", x: null, y: 2, w: 3, h: 4, name: "", image: "" }]), [{ id: "a", x: 1, y: 2, w: 3, h: 4, name: "A", image: "" }]);
    assert.equal(v.sightBitsOf({ sight: "abc" }), "abc");
    assert.equal(v.sightBitsOf({ sight: "" }), null);
    assert.equal(v.sightBitsOf({}), null);
  });

  test("the squares in sight decode as the covered ones do", async () => {
    const sight = [1, 1, 0, 0, 1, 0, 0, 0, 0, 1];
    assert.deepEqual([...(await fog.bitsOf(packed(sight), 10))], sight);
    assert.equal(await fog.bitsOf("not base64!", 4), null);
  });

  test("the key a decoded picture is kept by changes with the sight and the switch", () => {
    const s = { kind: "served", step: 8, cols: 1, rows: 1, bits: "B" };
    const a = v.servedKey(s, { fog: { sight: "S" }, vision: {} });
    assert.notEqual(a, v.servedKey(s, { fog: { sight: "T" }, vision: {} }));
    assert.notEqual(a, v.servedKey(s, { fog: { sight: "S" } }));
  });
});

describe("the squares a viewer is shown", () => {
  test("covered as served; uncovered in sight clear, the rest explored", () => {
    const covered = Uint8Array.from([1, 0, 0, 0]);
    const sight = Uint8Array.from([1, 1, 0, 0]);
    assert.deepEqual([...v.layerOf(covered, sight)], [v.COVERED, v.CLEAR, v.EXPLORED, v.EXPLORED]);
    // Nothing in sight: every uncovered square only remembered.
    assert.deepEqual([...v.layerOf(covered, null)], [v.COVERED, v.EXPLORED, v.EXPLORED, v.EXPLORED]);
  });

  test("the players' sight's edge: a side out of sight, or the border", () => {
    // 4 × 3, sight a 3 × 3 block at the left.
    const s = Uint8Array.from([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0]);
    assert.deepEqual([...v.edgesOf(s, 4, 3)], [2, 2, 2, 0, 2, 1, 2, 0, 2, 2, 2, 0]);
  });
});

describe("a live drag's pace", () => {
  test("at most once every 200 ms, the last place of a burst sent, the end told once", async () => {
    let now = 0;
    const sent = [];
    const p = new v.Pace((x, y, end) => sent.push([x, y, end]), 200, () => now);
    p.feed(1, 1);
    now = 50;
    p.feed(2, 2);
    now = 120;
    p.feed(3, 3);
    assert.deepEqual(sent, [[1, 1, false]], "the first at once, the burst waits");
    now = 200;
    await new Promise((r) => setTimeout(r, 220));
    assert.deepEqual(sent, [[1, 1, false], [3, 3, false]], "the last of the burst when its time came");
    assert.equal(p.dragging, true);
    p.end();
    assert.deepEqual(sent.at(-1), [3, 3, true]);
    p.end();
    assert.equal(sent.length, 3, "an end with no drag tells nothing");
    assert.equal(p.dragging, false);
  });

  test("a token held still is told again before its place lapses at the server, and never after its end", async () => {
    const sent = [];
    const p = new v.Pace((x, y, end) => sent.push([x, y, end]), 10, () => Date.now(), 40);
    p.feed(1, 1);
    await new Promise((r) => setTimeout(r, 110));
    assert.ok(sent.length >= 2, "told again");
    assert.ok(sent.every(([x, y, end]) => x === 1 && y === 1 && !end));
    p.end();
    const n = sent.length;
    await new Promise((r) => setTimeout(r, 90));
    assert.equal(sent.length, n, "nothing after the end");
    assert.equal(sent.at(-1)[2], true);
  });

  test("an end drops what waits", async () => {
    let now = 0;
    const sent = [];
    const p = new v.Pace((x, y, end) => sent.push([x, y, end]), 200, () => now);
    p.feed(1, 1);
    now = 10;
    p.feed(2, 2);
    p.end();
    await new Promise((r) => setTimeout(r, 250));
    assert.deepEqual(sent, [[1, 1, false], [2, 2, true]]);
  });
});

test("the words, in both languages, the same keys", () => {
  const keys = (o) => Object.keys(o).sort();
  const pt = words.visionStrings("pt-BR");
  const en = words.visionStrings("en");
  assert.deepEqual(keys(pt), keys(en));
  for (const k of ["scopes", "scopeHints", "scopeGains"]) assert.deepEqual(keys(pt[k]), keys(en[k]), k);
  assert.deepEqual(keys(pt.scopes), [...v.SCOPES].sort());
  assert.equal(en.inSight("Crypt", ["Ana", "Bo", "Cy"], ["Orc"]), "Crypt: in sight Ana, Bo and Cy. Last seen: Orc.");
  assert.equal(en.inSight("Crypt", [en.noName, "Ana", en.noName, en.noName], [en.noName]), "Crypt: in sight Ana and 3 tokens with no name. Last seen: a token with no name.");
  assert.equal(pt.inSight("Cripta", [pt.noName, pt.noName, "Bia"], []), "Cripta: à vista Bia e 2 tokens sem nome.");
  assert.equal(pt.inSight("Cripta", [], []), "Cripta: nada à vista.");
  assert.match(en.resetAsk("Crypt"), /Devices keep what they already received/);
  assert.match(pt.forgetAsk("Cripta"), /Os aparelhos ficam com o que já receberam/);
});

test("the keys the window writes are the core's (verso.scene.vision, verso.token.vision)", async () => {
  const { readFileSync } = await import("node:fs");
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  assert.match(rust, /PUBLIC_VISION_KEYS: \[&str; 3\] = \["scope", "live", "ghosts"\]/);
  const core = readFileSync(new URL("../../../crates/verso-core/src/board_vision.rs", import.meta.url), "utf8");
  for (const k of ['"range"', '"angle"', '"facing"']) assert.ok(core.includes(k), `the core reads a token's ${k}`);
  assert.equal(v.VISION, "vision");
});

describe("why a token view shows nothing (2026-11-18)", () => {
  const u8 = (a) => Uint8Array.from(a);
  test("no square in sight is blind; else nothing to say, painted or not (decided 2026-11-18)", () => {
    assert.equal(v.viewWhy(null), "blind");
    assert.equal(v.viewWhy(u8([0, 0, 0])), "blind");
    assert.equal(v.viewWhy(u8([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])), null);
    assert.equal(v.viewWhy(u8([0, 0, 1])), null);
  });
  test("both languages name the token and the way out", () => {
    for (const lang of ["pt", "en"]) {
      const s = words.visionStrings(lang);
      assert.match(s.blind("Bia"), /Bia/);
      assert.equal("underPaint" in s, false, "painted fog no longer wins over sight");
      // Fog mode replaces Explorar and the players' sight switch (2026-11-19).
      assert.ok(s.fogMode && s.fogModeTitle);
      for (const gone of ["sightToggle", "sightToggleTitle", "explore", "exploreTitle", "hideSight", "showSight"]) assert.equal(gone in s, false, gone);
    }
  });
});

// The players' sight drawn smooth for the game master (decided 2026-11-18):
// the core's sweep ported (`sightShape.ts`), the tokens chosen by the
// served squares, and its cost at 4,000 walls measured.
await esbuild.build({
  entryPoints: ["src/board/sightShape.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/vision",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sh = await import("./.bundles/vision/sightShape.mjs");

/** The core's raster of a box (`board_fog::Raster::of`). */
const rasterOf = ([x0, y0, x1, y1]) => {
  const step = Math.max(8, Math.ceil(Math.max(x1 - x0, y1 - y0) / 1024));
  const side = (l) => Math.min(Math.max(Math.ceil(l / step), 1), 1024);
  return { x: x0, y: y0, step, cols: side(x1 - x0), rows: side(y1 - y0) };
};
/** Point in polygon (even-odd), flat x, y pairs. */
const inPoly = (poly, x, y) => {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i], poly[i + 1], poly[j], poly[j + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** The served squares of some tokens, as the core makes them: each one's
 *  squares wholly in sight put together. */
const served = (walls, ra, list, open = () => false) => {
  const all = new Uint8Array(ra.cols * ra.rows);
  for (const t of list) {
    const poly = sh.sweep(walls, t.ox, t.oy, [walls.rect[0] - 1, walls.rect[1] - 1, walls.rect[2] + 1, walls.rect[3] + 1].map((v, i) => (t.range === null ? v : i < 2 ? Math.max(v, (i ? t.oy : t.ox) - t.range - 2) : Math.min(v, (i === 3 ? t.oy : t.ox) + t.range + 2))), open);
    const p = sh.squaresIn(poly, ra, { ox: t.ox, oy: t.oy, range: t.range, angle: t.angle ?? 360, facing: t.facing ?? 0 });
    if (p) for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) if (p.whole[r * p.cols + c]) all[(r + p.r0) * ra.cols + c + p.c0] = 1;
  }
  return all;
};
const tok = (id, ox, oy, vision) => ({ id, rect: [ox - 25, oy - 25, ox + 25, oy + 25], has: vision !== undefined, vision });

describe("the players' sight drawn smooth (2026-11-18)", () => {
  const rect = [0, 0, 400, 200];
  // A wall down the middle with a door in it, closed.
  const scene = { walls: { segments: [
    { id: "a", line: [200, 0, 200, 80] },
    { id: "d", line: [200, 80, 200, 120], door: {} },
    { id: "b", line: [200, 120, 200, 200] },
    { id: "glass", line: [100, 0, 100, 60], blocks: "light" },
  ] } };

  test("a wall stops the sweep, a door shut too, open not; a wall of light does not", () => {
    const w = sh.wallsFrom(rect, [0, 0], scene);
    assert.equal(w.doors.length, 1);
    const box = [-1, -1, 401, 201];
    const shut = sh.sweep(w, 50, 100, box, () => false);
    assert.ok(inPoly(shut, 150, 100) && inPoly(shut, 100, 20), "this side seen, past the glass too");
    assert.ok(!inPoly(shut, 300, 100), "past the shut door not seen");
    const open = sh.sweep(w, 50, 100, box, () => true);
    assert.ok(inPoly(open, 300, 100), "through the open door");
    assert.ok(!inPoly(open, 300, 10), "but not round the wall");
    // Outside the box, nothing (fails closed).
    assert.equal(sh.sweep(w, 500, 100, box, () => false).length, 0);
  });

  test("the squares wholly in sight stop short of the wall; the range and the cone cut them", () => {
    const w = sh.wallsFrom(rect, [0, 0], scene);
    const ra = rasterOf(rect);
    const poly = sh.sweep(w, 50, 100, [-1, -1, 401, 201], () => false);
    const p = sh.squaresIn(poly, ra, { ox: 50, oy: 100, range: null, angle: 360, facing: 0 });
    const at = (x, y) => p.whole[(Math.floor(y / 8) - p.r0) * p.cols + Math.floor(x / 8) - p.c0] ?? 0;
    assert.equal(at(190, 100), 1);
    assert.equal(at(201, 100), 0, "the square the wall runs along is not whole");
    assert.equal(p.c0 + p.cols - 1, 25, "nothing past the wall");
    const r = sh.squaresIn(poly, ra, { ox: 50, oy: 100, range: 40, angle: 360, facing: 0 });
    const ar = (x, y) => r.whole[(Math.floor(y / 8) - r.r0) * r.cols + Math.floor(x / 8) - r.c0] ?? 0;
    assert.equal(ar(60, 100), 1);
    assert.equal(ar(120, 100), 0, "past the range");
    const c = sh.squaresIn(poly, ra, { ox: 50, oy: 100, range: null, angle: 90, facing: 0 });
    const ac = (x, y) => c.whole[(Math.floor(y / 8) - c.r0) * c.cols + Math.floor(x / 8) - c.c0] ?? 0;
    assert.equal(ac(150, 100), 1, "ahead, east");
    assert.equal(ac(20, 100), 0, "behind");
  });

  test("a token's vision and the grid's scale read as the core reads them", () => {
    assert.deepEqual(sh.reachOf(false, undefined, 14), { range: null, angle: 360, facing: 0 });
    assert.equal(sh.reachOf(true, null, 14), null, "a vision that is no object sees nothing");
    assert.equal(sh.reachOf(true, { range: "x" }, 14), null);
    assert.equal(sh.reachOf(true, { range: 0 }, 14), null, "off is a range of 0");
    assert.equal(sh.reachOf(true, { angle: 0 }, 14), null);
    assert.deepEqual(sh.reachOf(true, { range: 18, angle: 400, facing: 90, who: "players" }, 70 / 1.5), { range: 18 * (70 / 1.5), angle: 360, facing: 90 });
    assert.equal(sh.scaleOf({ grid: { size: 70, distance: 1.5 } }), 70 / 1.5);
    assert.equal(sh.scaleOf({ grid: { size: 70 } }), 1, "no distance: one unit a unit, as the core");
    assert.equal(sh.scaleOf({}), 1);
  });

  test("the served squares choose whose shapes are drawn; what no shape holds is left as squares", () => {
    const w = sh.wallsFrom(rect, [0, 0], scene);
    const ra = rasterOf(rect);
    const tokens = [tok("bia", 50, 100, { range: 140 }), tok("orc", 300, 100, { range: 140 })];
    // By day her range bounds nothing (the maintainer, 2026-11-21: only a
    // wall hides), as the core serves it: the shape has no range either.
    const bia = served(w, ra, [{ ox: 50, oy: 100, range: null }]);
    const base = { rect, origin: [0, 0], scene, open: new Map(), tokens, raster: ra };
    const one = sh.outlineOf({ ...base, sight: bia });
    assert.deepEqual(one.tokens, ["bia"], "the orc's sight is no player's");
    assert.equal(one.residual, null);
    assert.equal(one.regions[0].range, null, "by day: no range");
    assert.ok(inPoly(one.regions[0].poly, 190, 190), "her side, past her range");
    assert.equal(sh.outlineOf({ ...base, scene: { ...scene, light: "dim" }, sight: bia }).regions[0].range, null, "dim shows what daylight shows");
    // In the dark her range is kept.
    const dark = served(w, ra, [{ ox: 50, oy: 100, range: 140 }]);
    assert.equal(sh.outlineOf({ ...base, scene: { ...scene, light: "dark" }, sight: dark }).regions[0].range, 140);
    // Both sides served (the orc a player's too): both shapes.
    const both = served(w, ra, [{ ox: 50, oy: 100, range: null }, { ox: 300, oy: 100, range: null }]);
    assert.deepEqual(sh.outlineOf({ ...base, sight: both }).tokens, ["bia", "orc"]);
    // A served square no token here explains (a token the window does not
    // hold yet): kept as a square.
    const odd = bia.slice();
    odd[ra.cols * 2 + 45] = 1;
    const r = sh.outlineOf({ ...base, sight: odd });
    assert.deepEqual(r.tokens, ["bia"]);
    assert.deepEqual([...r.residual.keys()].filter((k) => r.residual[k]), [ra.cols * 2 + 45]);
    // The door opened at the table: the window sweeps with it open.
    const opened = served(w, ra, [{ ox: 50, oy: 100, range: null }], () => true);
    const o = sh.outlineOf({ ...base, tokens: [tok("bia", 50, 100, { range: 300 })], open: new Map([["d", true]]), sight: opened });
    assert.deepEqual(o.tokens, ["bia"]);
    assert.equal(o.residual, null);
    assert.ok(inPoly(o.regions[0].poly, 300, 100));
  });

  test("measured: 4,000 walls and five tokens, each redraw's sweep and choice (the core's T12 dungeon)", () => {
    const CELL = 70;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const segs = [];
    const push = (line, door) => segs.push(door ? { id: `w${segs.length}`, line, door: {} } : { id: `w${segs.length}`, line });
    for (let k = 0; k <= 10; k++) {
      const at = k * 10 * CELL;
      for (let c = 0; c < 100; c++) {
        const door = k > 0 && k < 10 && c % 10 === 5;
        push([c * CELL, at, (c + 1) * CELL, at], door);
        push([at, c * CELL, at, (c + 1) * CELL], door);
      }
    }
    for (let rx = 0; rx < 10; rx++)
      for (let ry = 0; ry < 10; ry++) {
        const [cx, cy] = [(rx * 10 + 5) * CELL, (ry * 10 + 3) * CELL];
        const pts = Array.from({ length: 16 }, (_, i) => {
          const t = (i / 16) * 2 * Math.PI;
          const r = CELL * (0.6 + 0.5 * rnd());
          return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
        });
        for (let i = 0; i < 16; i++) push([...pts[i], ...pts[(i + 1) % 16]], false);
      }
    while (segs.length < 4000) {
      const [x, y] = [rnd() * 7000, rnd() * 7000];
      push([x, y, x + 20, y + 10], false);
    }
    assert.equal(segs.length, 4000);
    const big = [0, 0, 7000, 7000];
    const ra = rasterOf(big);
    const sceneOf = () => ({ grid: { size: CELL, distance: 1.5 }, walls: { segments: segs } });
    // Four players' tokens at 12 cells (18 m), one unlimited, and a monster;
    // by day the range bounds nothing (2026-11-21): each served unlimited.
    const at = [[2.5, 6.5], [13.5, 6.5], [25.5, 26.5], [55.5, 45.5], [74.5, 77.5]];
    const tokens = at.map(([c, r], i) => tok(`p${i}`, c * CELL, r * CELL, i === 4 ? {} : { range: 18 }));
    tokens.push(tok("orc", 33.5 * CELL, 63.5 * CELL, { range: 18 }));
    const w0 = sh.wallsFrom(big, [0, 0], sceneOf());
    const sight = served(w0, ra, at.map(([c, r]) => ({ ox: c * CELL, oy: r * CELL, range: null })));
    const times = [];
    let scene = sceneOf();
    let out = null;
    const cold = performance.now();
    out = sh.outlineOf({ rect: big, origin: [0, 0], scene, open: new Map(), tokens, sight, raster: ra });
    const first = performance.now() - cold;
    for (let k = 0; k < 20; k++) {
      const t0 = performance.now();
      out = sh.outlineOf({ rect: big, origin: [0, 0], scene, open: new Map(), tokens, sight, raster: ra });
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    // One token moved a cell: only its sight swept again.
    const moved = [];
    for (let k = 0; k < 20; k++) {
      const ts = tokens.map((t, i) => (i === 0 ? tok("p0", (2.5 + (k % 2)) * CELL, 6.5 * CELL, { range: 18 }) : t));
      const sightNow = served(w0, ra, at.map(([c, r], i) => ({ ox: (i === 0 ? c + (k % 2) : c) * CELL, oy: r * CELL, range: null })));
      const t0 = performance.now();
      const o = sh.outlineOf({ rect: big, origin: [0, 0], scene, open: new Map(), tokens: ts, sight: sightNow, raster: ra });
      moved.push(performance.now() - t0);
      assert.equal(o.tokens.length, 5);
    }
    moved.sort((a, b) => a - b);
    // A new scene object each time (nothing kept): every sight swept.
    const fresh = [];
    for (let k = 0; k < 10; k++) {
      const t0 = performance.now();
      sh.outlineOf({ rect: big, origin: [0, 0], scene: sceneOf(), open: new Map(), tokens, sight, raster: ra });
      fresh.push(performance.now() - t0);
    }
    fresh.sort((a, b) => a - b);
    // The walls read again (a scene edited: a new object).
    const r0 = performance.now();
    sh.wallsFrom(big, [0, 0], sceneOf());
    const read = performance.now() - r0;
    assert.deepEqual(out.tokens, ["p0", "p1", "p2", "p3", "p4"], "the monster is not the players'");
    assert.equal(out.residual, null, "every served square is in a shape");
    const vertices = out.regions.reduce((n, r) => n + r.poly.length / 2, 0);
    console.log(`# smooth outline, 4,000 walls, 6 tokens (5 the players', unlimited by day): first ${first.toFixed(2)} ms; nothing kept ${fresh[5].toFixed(2)} ms (walls read ${read.toFixed(2)} ms of it); one token moved ${moved[10].toFixed(2)} ms (worst ${moved[19].toFixed(2)}); nothing moved ${times[10].toFixed(2)} ms; ${vertices} vertices drawn`);
    // Generous bound against a slow machine; the figures are logged above.
    assert.ok(fresh[5] < 250, `median ${fresh[5]} ms`);
  });

  // By day (2026-11-21) every token sees unlimited: the three swept so, the
  // worst case; their ranges are kept for the dark.
  test("measured: 4,000 short walls outdoors, three tokens, all unlimited by day (the worst case)", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const segs = Array.from({ length: 4000 }, (_, i) => {
      const [x, y, t, l] = [rnd() * 7000, rnd() * 7000, rnd() * 2 * Math.PI, 20 + rnd() * 60];
      return { id: `o${i}`, line: [x, y, x + l * Math.cos(t), y + l * Math.sin(t)] };
    });
    const big = [0, 0, 7000, 7000];
    const ra = rasterOf(big);
    const sceneOf = () => ({ grid: { size: 70, distance: 1.5 }, walls: { segments: segs } });
    const at = [[3500, 3500, null], [1200, 5000, 840], [5600, 1300, 840]];
    const tokens = at.map(([x, y, r], i) => tok(`p${i}`, x, y, r === null ? {} : { range: 18 }));
    const sight = served(sh.wallsFrom(big, [0, 0], sceneOf()), ra, at.map(([ox, oy]) => ({ ox, oy, range: null })));
    const fresh = [];
    let out = null;
    for (let k = 0; k < 10; k++) {
      const t0 = performance.now();
      out = sh.outlineOf({ rect: big, origin: [0, 0], scene: sceneOf(), open: new Map(), tokens, sight, raster: ra });
      fresh.push(performance.now() - t0);
    }
    fresh.sort((a, b) => a - b);
    assert.deepEqual(out.tokens, ["p0", "p1", "p2"]);
    assert.equal(out.residual, null);
    const vertices = out.regions.reduce((n, r) => n + r.poly.length / 2, 0);
    console.log(`# smooth outline outdoors, 4,000 short walls, 3 tokens (all unlimited by day): nothing kept median ${fresh[5].toFixed(2)} ms, worst ${fresh[9].toFixed(2)} ms; ${vertices} vertices drawn`);
    assert.ok(fresh[5] < 500, `median ${fresh[5]} ms`);
  });
});
