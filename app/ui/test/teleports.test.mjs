// Teleport points and the move's judge in the window (ADR 0121 items 5 and
// 21, step T14; the maintainer's report of 2026-11-18): teleports.ts and
// moveJudge.ts mirror the core (`board_teleport`, `board_move::judge_move`)
// on the very vectors the Rust tests read, and the scene's allowlist never
// serves a point's `to` (canvas_scene.rs).

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleports.ts", "src/board/moveJudge.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleports",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const tp = await import("./.bundles/teleports/teleports.mjs");
const mj = await import("./.bundles/teleports/moveJudge.mjs");

const core = (name) => JSON.parse(readFileSync(new URL(`../../../crates/verso-core/src/${name}`, import.meta.url), "utf8"));
const scenesOf = (nodes) =>
  nodes
    .filter((n) => n.verso?.scene)
    .map((n) => ({ ...mj.judgeScene(n.id, n.x, n.y, n.width ?? 0, n.height ?? 0, n.verso.scene), points: tp.pointsOf(n.verso.scene, n.x, n.y), cell: tp.cellOf(n.verso.scene, n.x, n.y) }));

describe("teleports (the core's vectors)", () => {
  const v = core("board_teleport_vectors.json");
  const scenes = scenesOf(v.nodes);

  test("the points read with their scene, as the core reads them", () => {
    for (const s of scenes) assert.equal(s.points.length, v.points[s.id], s.id);
    const b = scenes.find((s) => s.id === "s-b");
    assert.deepEqual(b.points[0], { id: "tp-b1", at: [1595, 595], to: "tp-a1", shown: false });
    assert.equal(scenes.find((s) => s.id === "s-a").points[0].shown, true);
  });

  for (const c of v.cases) {
    test(c.name, () => assert.deepEqual(tp.landing(scenes, c.to, c.cells ?? 1), c.landing));
  }

  test("no move lands nowhere; a scene reads at most POINTS_MOST", () => {
    const at = [1560, 560, 1630, 630];
    assert.equal(tp.landingAfter(scenes, at, at), null);
    assert.notEqual(tp.landingAfter(scenes, [0, 0, 70, 70], [70, 70, 140, 140]), null);
    const many = Array.from({ length: tp.POINTS_MOST + 5 }, (_, i) => ({ id: `p${i}`, at: [i, 0] }));
    assert.equal(tp.pointsOf({ teleports: many }, 0, 0).length, tp.POINTS_MOST);
  });
});

describe("the move's judge (the core's vectors)", () => {
  const v = core("board_move_vectors.json");
  const scenes = scenesOf(v.nodes);

  test("the walls read as the core reads them", () => {
    for (const s of scenes) assert.equal(s.walls.length, v.walls[s.id], s.id);
  });

  for (const c of v.cases) {
    test(c.name, () => {
      const [w, h] = c.size ?? [70, 70];
      const from = [c.from[0], c.from[1], c.from[0] + 70, c.from[1] + 70];
      const to = [c.to[0], c.to[1], c.to[0] + w, c.to[1] + h];
      const doors = c.doors ?? [];
      const play = {
        door: (s, wall) => doors.find((d) => d[0] === s && d[1] === wall)?.[2],
        paused: (s) => (c.paused ?? []).includes(s),
      };
      assert.equal(mj.judgeMove(scenes, from, to, play, c.resize === true), c.answer);
    });
  }

  test("measured at the bound: 4,000 walls and 200 points", () => {
    const segs = Array.from({ length: 4000 }, (_, i) => {
      const cx = (i % 63) * 110 + 5;
      const cy = Math.floor(i / 63) * 110 + 5;
      return { id: `w${i}`, line: [cx, cy, cx + 60, cy + 30], ...(i % 10 === 0 ? { door: {} } : {}) };
    });
    const pts = Array.from({ length: 200 }, (_, i) => ({ id: `tp-${i}`, at: [(i % 20) * 350 + 35, Math.floor(i / 20) * 700 + 35], to: `tp-${(i + 1) % 200}` }));
    const scene = { version: 1, walls: { version: 1, segments: segs }, teleports: pts };
    let t = performance.now();
    let s;
    for (let i = 0; i < 50; i++) s = [{ ...mj.judgeScene("s", 0, 0, 7000, 7000, scene), points: tp.pointsOf(scene, 0, 0) }];
    const read = (performance.now() - t) / 50;
    const reps = 20000;
    t = performance.now();
    let taken = 0;
    for (let i = 0; i < reps; i++) {
      const x = (i % 50) * 110 + 70;
      const to = [x + 70, 3000, x + 140, 3070];
      if (mj.judgeMove(s, [x, 3000, x + 70, 3070], to) === "ok") {
        taken++;
        tp.landingAfter(s, [x, 3000, x + 70, 3070], to);
      }
    }
    const each = ((performance.now() - t) / reps) * 1000;
    console.log(`MEASURE the window's judge at 4,000 walls + 200 points: read ${read.toFixed(2)} ms; a one-cell move judged and its landing asked ${each.toFixed(1)} µs (${taken} of ${reps} taken)`);
    assert.ok(each < 1000, `${each} µs a move`);
  });
});

describe("a judged move onto a point (Status 15 and the gate of 2026-11-18)", () => {
  const v = core("board_teleport_vectors.json");
  const scenes = scenesOf(v.nodes);
  const shown = v.cases.find((c) => c.landing?.shown === true);
  const hidden = v.cases.find((c) => c.landing && c.landing.shown === false);
  const from = (to) => [to[0] - 70, to[1], to[2] - 70, to[3]];
  const none = () => false;
  test("only a judged move teleports: Preparar, Alt-drag and Mover livre set the token down on the point", () => {
    assert.ok(shown && hidden);
    assert.equal(tp.moveFar(false, scenes, from(shown.to), shown.to, none), null);
    assert.deepEqual(tp.moveFar(true, scenes, from(shown.to), shown.to, none), { kind: "lands", rect: shown.landing.rect });
  });
  test("its far end paused: a shown point names the scene; a hidden one answers as an ordinary square", () => {
    const paused = (s) => s === shown.landing.scene || s === hidden.landing.scene;
    assert.deepEqual(tp.moveFar(true, scenes, from(shown.to), shown.to, paused), { kind: "paused", scene: shown.landing.scene });
    // A hidden point whose teleport cannot happen: byte for byte a plain move's answer.
    const stands = tp.moveFar(true, scenes, from(hidden.to), hidden.to, paused);
    const plain = tp.moveFar(true, scenes, [0, 630, 70, 700], [70, 630, 140, 700], paused);
    assert.equal(tp.landing(scenes, [70, 630, 140, 700]), null, "an ordinary square");
    assert.equal(JSON.stringify(stands), JSON.stringify(plain));
  });
});

test("a player is never served a point's `to` (the scene's allowlist, canvas_scene.rs)", () => {
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  const scene = /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] =\s*\[([^\]]*)\]/.exec(rust);
  assert.ok(scene && /TELEPORTS/.test(scene[1]));
  assert.match(rust, /pub const TELEPORTS: &str = "teleports";/);
  const point = /pub const PUBLIC_POINT_KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
  assert.ok(point);
  assert.deepEqual([...point[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), ["at", "id", "shown"]);
});

// After a teleport (2026-11-18, the maintainer's real-server test): the move
// a window asked is let go once the room put the token anywhere else, though
// a player's shadow brings the landing at her move's very version; and the
// game master's token view draws only the tokens the token sees.
await esbuild.build({
  entryPoints: ["src/board/moveAsked.ts", "src/board/seeingAs.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportView",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const asked = await import("./.bundles/teleportView/moveAsked.mjs");
const seeing = await import("./.bundles/teleportView/seeingAs.mjs");

describe("the view after a teleport", () => {
  const step = { x: 576, y: 384, version: 7, before: [[576, 320]] };
  test("a landing from the room wins over the step asked, at the same version", () => {
    assert.equal(asked.releases(step, { x: 3456, y: 512, version: 7 }), true);
    assert.equal(asked.releases(step, { x: 3456, y: 512, version: 3 }), true);
  });
  test("the step asked is held while the token is drawn where it stood, and let go once it is there", () => {
    assert.equal(asked.releases(step, { x: 576, y: 320, version: 6 }), false);
    assert.equal(asked.releases(step, { x: 576, y: 384, version: 7 }), true);
    assert.equal(asked.releases(step, { x: 576, y: 320, version: 8 }), true);
  });
  test("seeing as a token: only a token whose centre's square is in its sight, never a hidden one, the token itself always", () => {
    // A scene at (100, 100), squares of 10: the token's sight is the square (2, 1) alone.
    const bits = new Uint8Array(5 * 4);
    bits[1 * 5 + 2] = 1;
    const s = { token: "bia", scene: "s", box: { x: 100, y: 100, width: 50, height: 40 }, cols: 5, rows: 4, step: 10, bits };
    const at = (left, top) => ({ left, top, width: 10, height: 10 });
    assert.equal(seeing.seenBy(s, { id: "gob", hidden: false, at: at(120, 110) }), true);
    assert.equal(seeing.seenBy(s, { id: "gob", hidden: false, at: at(130, 110) }), false);
    assert.equal(seeing.seenBy(s, { id: "gob", hidden: true, at: at(120, 110) }), false);
    assert.equal(seeing.seenBy(s, { id: "gob", hidden: false, at: at(500, 500) }), false);
    assert.equal(seeing.seenBy(s, { id: "bia", hidden: false, at: at(500, 500) }), true);
    assert.equal(seeing.seenBy({ ...s, bits: null }, { id: "gob", hidden: false, at: at(120, 110) }), false);
  });
});

// The line said when a token arrives in another scene (the real-app round of
// 2026-11-19: "Ana chegou a Torre" wants a crase the scene's name cannot
// choose; "à cena" is right for any name).
await esbuild.build({
  entryPoints: ["src/board/teleportStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleports",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const tsMod = await import("./.bundles/teleports/teleportStrings.mjs");
describe("the arrival line", () => {
  test("pt-BR says \"chegou à cena\", whatever the scene's name", () => {
    const ts = tsMod.teleportStrings("pt-BR");
    assert.equal(ts.arrived("Ana", "Torre"), "Ana chegou à cena Torre");
    assert.equal(ts.arrived("", "Salão"), "O token chegou à cena Salão");
  });
  test("English names the scene too", () => {
    assert.equal(tsMod.teleportStrings("en").arrived("Ana", "Tower"), "Ana arrived in the scene Tower");
  });
});
