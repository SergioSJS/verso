// A player's token moves, the window's half (ADR 0121 item 5, step T10): one
// cell a key press on a square grid, the nearest neighbour on a hex grid
// (item 16's keys), a drop snapped as the board snaps a token, the room's
// refusal read as blocked or paused, and presses sent one at a time with a
// refusal dropping those still waiting. Also the words in both languages:
// a refusal never says where.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/tokenMove.ts", "src/board/moveStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenMove",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const m = await import("./.bundles/tokenMove/tokenMove.mjs");
const { moveStrings, refusedMoveLine, isRefusedMoveLine } = await import("./.bundles/tokenMove/moveStrings.mjs");

const grid = (type, size = 70) => ({ type, size, origin: [0, 0], unit: "ft", distance: 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 1, width: 1 });
const near = (a, b) => assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, `${a} vs ${b}`);

describe("a key press is one cell", () => {
  test("arrows and W A S D on a square grid, a cell of 70 with none", () => {
    const g = grid("square", 50);
    near(m.stepOf(g, "ArrowRight", false), [50, 0]);
    near(m.stepOf(g, "d", false), [50, 0]);
    near(m.stepOf(g, "W", false), [0, -50]);
    near(m.stepOf(g, "s", false), [0, 50]);
    near(m.stepOf(g, "ArrowLeft", true), [-50, 0]);
    near(m.stepOf(null, "a", false), [-70, 0]);
    // No slanted step on a square grid, and no other key.
    for (const k of ["q", "e", "z", "c", "x", "Enter", " "]) assert.equal(m.stepOf(g, k, false), null, k);
  });

  test("on a pointy hex grid, the nearest neighbour; Shift the other of two", () => {
    const g = grid("hex-pointy", 60);
    const h = (60 * Math.sqrt(3)) / 2;
    near(m.stepOf(g, "ArrowRight", false), [60, 0]);
    near(m.stepOf(g, "a", false), [-60, 0]);
    near(m.stepOf(g, "ArrowUp", false), [30, -h]);
    near(m.stepOf(g, "ArrowUp", true), [-30, -h]);
    near(m.stepOf(g, "s", false), [-30, h]);
    near(m.stepOf(g, "s", true), [30, h]);
    near(m.stepOf(g, "q", false), [-30, -h]);
    near(m.stepOf(g, "e", false), [30, -h]);
    near(m.stepOf(g, "z", false), [-30, h]);
    near(m.stepOf(g, "c", false), [30, h]);
  });

  test("on a flat hex grid, the six neighbours by the same rule", () => {
    const g = grid("hex-flat", 60);
    const h = (60 * Math.sqrt(3)) / 2;
    near(m.stepOf(g, "w", false), [0, -60]);
    near(m.stepOf(g, "ArrowDown", false), [0, 60]);
    near(m.stepOf(g, "d", false), [h, 30]);
    near(m.stepOf(g, "d", true), [h, -30]);
    near(m.stepOf(g, "a", false), [-h, -30]);
    near(m.stepOf(g, "a", true), [-h, 30]);
    near(m.stepOf(g, "e", false), [h, -30]);
    near(m.stepOf(g, "c", false), [h, 30]);
    // Every step is one cell: the distance between two centres.
    for (const k of ["w", "s", "a", "d", "q", "e", "z", "c"]) {
      const [x, y] = m.stepOf(g, k, false);
      assert.ok(Math.abs(Math.hypot(x, y) - 60) < 1e-9, k);
    }
  });
});

test("a drop snaps as the board snaps a token, and lands as let go with no snap", () => {
  const scene = { box: { x: 100, y: 100, width: 700, height: 700 }, grid: grid("square") };
  assert.deepEqual(m.dropAt({ x: 233, y: 410, width: 70, height: 70 }, scene), { x: 240, y: 380 });
  assert.deepEqual(m.dropAt({ x: 233.4, y: 410.6, width: 70, height: 70 }, { ...scene, grid: { ...grid("square"), snap: false } }), { x: 233, y: 411 });
  assert.deepEqual(m.dropAt({ x: 233.4, y: 410.6, width: 70, height: 70 }, null), { x: 233, y: 411 });
});

test("the room's refusal is read as blocked or paused, anything else as refused", () => {
  assert.equal(m.answerOf("blocked: the token cannot go there"), "blocked");
  assert.equal(m.answerOf("paused: the game master paused the scene"), "paused");
  assert.equal(m.answerOf("a token is the game master's"), "refused");
  assert.equal(m.answerOf(""), "refused");
});

test("presses go one at a time, and a refusal drops what still waits", async () => {
  const told = [];
  const q = new m.MoveQueue((a) => told.push(a));
  const sent = [];
  const answers = ["ok", "blocked", "ok", "ok"];
  let open;
  const gate = new Promise((r) => (open = r));
  for (let i = 0; i < 4; i++)
    q.push(() => {
      sent.push(i);
      const a = answers[i];
      return i === 0 ? gate.then(() => a) : Promise.resolve(a);
    });
  // The second waits for the first's answer.
  assert.deepEqual(sent, [0]);
  open();
  while (q.pending) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(sent, [0, 1]);
  assert.deepEqual(told, ["blocked"]);
  // A key held down queues a bounded number of moves.
  let n = 0;
  let release;
  const held = new Promise((r) => (release = r));
  const q2 = new m.MoveQueue(() => {});
  for (let i = 0; i < 50; i++)
    q2.push(() => {
      n++;
      return held.then(() => "ok");
    });
  release();
  while (q2.pending) await new Promise((r) => setTimeout(r, 1));
  assert.ok(n <= 9, `${n} moves sent`);
  // A move that has nothing to ask is passed over.
  const q3 = new m.MoveQueue(() => assert.fail("nothing refused"));
  q3.push(() => null);
  q3.push(() => Promise.resolve("ok"));
  while (q3.pending) await new Promise((r) => setTimeout(r, 1));
});

test("the words, in both languages, never say where", () => {
  const pt = moveStrings("pt-BR");
  const en = moveStrings("en");
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const s of [pt, en]) for (const k of ["blocked", "paused", "refused"]) assert.ok(!/\d/.test(s[k]), s[k]);
  assert.equal(refusedMoveLine("blocked: the token cannot go there", "pt-BR"), pt.blocked);
  assert.equal(refusedMoveLine("paused: the game master paused the scene", "en"), en.paused);
  assert.equal(refusedMoveLine("a token is the game master's", "en"), null);
});

test("a refusal in the status bar is known in either language, any other line is not (it is put away with the notice)", () => {
  for (const s of [moveStrings("pt-BR"), moveStrings("en")]) for (const k of ["blocked", "paused", "refused"]) assert.equal(isRefusedMoveLine(s[k]), true, s[k]);
  assert.equal(isRefusedMoveLine(""), false);
  assert.equal(isRefusedMoveLine("Porta aberta."), false);
});

describe("a shown point's far end paused (ADR 0121 Status 15, decided 2026-11-18)", () => {
  test("the room's words name the scene; an older plain pause stays plain", () => {
    assert.equal(m.answerOf("paused there: s-torre"), "there:s-torre");
    assert.equal(m.answerOf("paused: the game master paused the scene"), "paused");
    assert.equal(m.answerOf("paused there: "), "paused");
  });
  test("said with the scene's name in both languages, and put away as a refused move's line", () => {
    assert.equal(moveStrings("pt-BR").pausedThere("Torre"), "Torre está pausada pelo mestre.");
    assert.equal(moveStrings("en").pausedThere("Tower"), "Tower is paused by the game master.");
    assert.equal(isRefusedMoveLine("Torre está pausada pelo mestre."), true);
    assert.equal(isRefusedMoveLine(" está pausada pelo mestre."), false);
  });
  test("the window's word is the core's", async () => {
    const { readFileSync } = await import("node:fs");
    const rust = readFileSync(new URL("../../../crates/verso-core/src/board_move.rs", import.meta.url), "utf8");
    assert.match(rust, new RegExp(`pub const PAUSED_THERE: &str = "${m.PAUSED_THERE}";`));
  });
});
