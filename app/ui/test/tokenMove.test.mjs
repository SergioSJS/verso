// A player's token moves, the window's half (ADR 0121 item 5, step T10): one
// cell a key press on a square grid, the nearest neighbour on a hex grid
// (item 16's keys), a drop snapped as the board snaps a token, the room's
// refusal read as blocked or paused, and presses sent one at a time with a
// refusal dropping those still waiting. Also the words in both languages:
// a refusal never says where.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { readFileSync } from "node:fs";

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
    near(m.stepOf(g, "ArrowRight"), [50, 0]);
    near(m.stepOf(g, "d"), [50, 0]);
    near(m.stepOf(g, "W"), [0, -50]);
    near(m.stepOf(g, "s"), [0, 50]);
    near(m.stepOf(g, "ArrowLeft"), [-50, 0]);
    near(m.stepOf(null, "a"), [-70, 0]);
    // No slanted step on a square grid, and no other key; keys together
    // step by the last of them (no chord off a hex grid).
    for (const k of ["q", "e", "z", "c", "x", "Enter", " "]) assert.equal(m.stepOf(g, k), null, k);
    near(m.stepOf(g, ["w", "d"]), [50, 0]);
  });

  test("on a pointy hex grid, the nearest neighbour; two keys together the slanted one", () => {
    const g = grid("hex-pointy", 60);
    const h = (60 * Math.sqrt(3)) / 2;
    near(m.stepOf(g, "ArrowRight"), [60, 0]);
    near(m.stepOf(g, "a"), [-60, 0]);
    near(m.stepOf(g, "ArrowUp"), [30, -h]);
    near(m.stepOf(g, "s"), [-30, h]);
    // The chords (ADR 0124, DECIDED 2026-11-21): W+D the north-east, W+A
    // the north-west, S+D the south-east, S+A the south-west; the arrows
    // as their letters.
    near(m.stepOf(g, ["w", "d"]), [30, -h]);
    near(m.stepOf(g, ["w", "a"]), [-30, -h]);
    near(m.stepOf(g, ["s", "d"]), [30, h]);
    near(m.stepOf(g, ["s", "a"]), [-30, h]);
    near(m.stepOf(g, ["ArrowUp", "ArrowRight"]), [30, -h]);
    near(m.stepOf(g, ["ArrowDown", "ArrowLeft"]), [-30, h]);
    assert.equal(m.stepOf(g, ["w", "s"]), null);
    near(m.stepOf(g, "q"), [-30, -h]);
    near(m.stepOf(g, "e"), [30, -h]);
    near(m.stepOf(g, "z"), [-30, h]);
  });

  test("on a flat hex grid, the six neighbours by the same rule", () => {
    const g = grid("hex-flat", 60);
    const h = (60 * Math.sqrt(3)) / 2;
    near(m.stepOf(g, "w"), [0, -60]);
    near(m.stepOf(g, "ArrowDown"), [0, 60]);
    near(m.stepOf(g, "d"), [h, 30]);
    near(m.stepOf(g, "a"), [-h, -30]);
    near(m.stepOf(g, ["w", "d"]), [h, -30]);
    near(m.stepOf(g, ["s", "d"]), [h, 30]);
    near(m.stepOf(g, ["w", "a"]), [-h, -30]);
    near(m.stepOf(g, ["s", "a"]), [-h, 30]);
    near(m.stepOf(g, ["ArrowUp", "ArrowRight"]), [h, -30]);
    near(m.stepOf(g, "e"), [h, -30]);
    // Every step is one cell: the distance between two centres.
    for (const k of ["w", "s", "a", "d", "q", "e", "z", ["w", "d"], ["s", "a"]]) {
      const [x, y] = m.stepOf(g, k);
      assert.ok(Math.abs(Math.hypot(x, y) - 60) < 1e-9, String(k));
    }
  });
});

describe("a hex grid's chord: two keys pressed together", () => {
  // A clock of our own: the chord's wait runs when `tick` says.
  const clock = () => {
    let next = 1;
    const due = new Map();
    return {
      timers: { set: (f) => (due.set(next, f), next++), clear: (t) => due.delete(t) },
      tick: () => {
        for (const [t, f] of [...due]) {
          due.delete(t);
          f();
        }
      },
    };
  };

  test("a second key within the wait steps once by both; a lone key steps after the wait", () => {
    const c = clock();
    const ch = new m.HexChord(90, c.timers);
    const fired = [];
    const fire = (keys) => fired.push([...keys].sort().join("+"));
    ch.down("w", false, fire);
    assert.deepEqual(fired, []);
    ch.down("d", false, fire);
    assert.deepEqual(fired, ["d+w"]);
    c.tick();
    assert.deepEqual(fired, ["d+w"], "the first key never steps alone as well");
    ch.up("w");
    ch.up("d");
    ch.down("ArrowDown", false, fire);
    c.tick();
    assert.deepEqual(fired, ["d+w", "s"]);
    ch.up("ArrowDown");
  });

  test("a key pressed while another is held steps by both; a held key repeats with what is held", () => {
    const c = clock();
    const ch = new m.HexChord(90, c.timers);
    const fired = [];
    const fire = (keys) => fired.push([...keys].sort().join("+"));
    ch.down("s", false, fire);
    c.tick();
    ch.down("ArrowRight", false, fire);
    ch.down("ArrowRight", true, fire);
    assert.deepEqual(fired, ["s", "d+s", "d+s"]);
    ch.up("s");
    ch.down("d", true, fire);
    assert.deepEqual(fired.at(-1), "d");
  });

  test("a quick tap steps at once on its release; the focus gone forgets what was held", () => {
    const c = clock();
    const ch = new m.HexChord(90, c.timers);
    const fired = [];
    const fire = (keys) => fired.push(keys.join("+"));
    ch.down("a", false, fire);
    ch.up("a");
    assert.deepEqual(fired, ["a"]);
    c.tick();
    assert.deepEqual(fired, ["a"]);
    ch.down("w", false, fire);
    c.tick();
    ch.reset();
    ch.down("d", false, fire);
    c.tick();
    assert.deepEqual(fired, ["a", "w", "d"]);
  });

  test("a key whose key-up was missed is forgotten once it has neither repeated nor been pressed for a while (I4 of 2026-11-22)", () => {
    const c = clock();
    let t = 0;
    const ch = new m.HexChord(90, { ...c.timers, now: () => t });
    const fired = [];
    const fire = (keys) => fired.push([...keys].sort().join("+"));
    // D held, its key-up never heard (⌘ pressed while it was down, the
    // focus gone elsewhere before it was let go).
    ch.down("d", false, fire);
    c.tick();
    t = 100;
    // Held for real: it repeats, and a second key still makes the chord.
    ch.down("d", true, fire);
    t = 300;
    ch.down("w", false, fire);
    assert.deepEqual(fired, ["d", "d", "d+w"]);
    ch.up("w");
    // Long after D last went down or repeated: W steps alone, as W.
    t = 300 + m.HELD_STALE_MS + 1;
    ch.down("w", false, fire);
    c.tick();
    assert.deepEqual(fired.at(-1), "w");
    ch.up("w");
    // A lone A, with D stale, is not cancelled out by D.
    ch.down("a", false, fire);
    c.tick();
    assert.deepEqual(fired.at(-1), "a");
  });
});

test("a drop snaps as the board snaps a token, and lands as let go with no snap", () => {
  const scene = { box: { x: 100, y: 100, width: 700, height: 700 }, grid: grid("square") };
  assert.deepEqual(m.dropAt({ x: 233, y: 410, width: 70, height: 70 }, scene), { x: 240, y: 380 });
  assert.deepEqual(m.dropAt({ x: 233.4, y: 410.6, width: 70, height: 70 }, { ...scene, grid: { ...grid("square"), snap: false } }), { x: 233, y: 411 });
  assert.deepEqual(m.dropAt({ x: 233.4, y: 410.6, width: 70, height: 70 }, null), { x: 233, y: 411 });
});

test("the room's refusal is read as blocked or paused, anything else as refused", () => {
  assert.equal(m.answerOf("blocked there: no room for the token"), "full");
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

test("every move the queue drops is told so: by a refusal before it, or with the queue full", async () => {
  // An undo's replay waits behind a key step a wall refuses: it settles,
  // else ⌘Z stays busy for the board's life (review of 2026-12-06).
  const dropped = [];
  const q = new m.MoveQueue(() => {});
  q.push(() => Promise.resolve("blocked"));
  q.push(() => Promise.resolve("ok"), { dropped: (why) => dropped.push(["second", why]) });
  q.push(() => Promise.resolve("ok"), { dropped: (why) => dropped.push(["third", why]) });
  while (q.pending) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(dropped, [
    ["second", "refused"],
    ["third", "refused"],
  ]);
  // A queue already full drops the new ask at once, and says so.
  let open;
  const gate = new Promise((r) => (open = r));
  const q2 = new m.MoveQueue(() => {});
  for (let i = 0; i < 9; i++) q2.push(() => gate.then(() => "ok"));
  const full = [];
  q2.push(() => Promise.resolve("ok"), { dropped: (why) => full.push(why) });
  assert.deepEqual(full, ["full"]);
  open();
  while (q2.pending) await new Promise((r) => setTimeout(r, 1));
  assert.deepEqual(full, ["full"]);
});

test("a key held at a remote table stops where it is let go; a local one moves on every repeat", async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // The OS repeats the key every 5 ms for 120 ms, the room answers in 40:
  // at most one repeat waits behind the step on its way, and the key let
  // go drops it; the step already sent finishes (review of 2026-12-06).
  const q = new m.MoveQueue(() => {});
  let sent = 0;
  let after = 0;
  let up = false;
  const ask = () => {
    sent++;
    if (up) after++;
    return wait(40).then(() => "ok");
  };
  q.push(ask);
  for (let t = 0; t < 120; t += 5) {
    await wait(5);
    q.push(ask, { held: ["d"] });
  }
  up = true;
  q.letGo("d");
  while (q.pending) await wait(2);
  assert.equal(after, 0, `${after} moves after the key was let go`);
  assert.ok(sent >= 2, `${sent} moves while held`);
  // Taps are not repeats: each counts, even let go before its turn.
  const q2 = new m.MoveQueue(() => {});
  let taps = 0;
  for (let i = 0; i < 3; i++) {
    q2.push(() => (taps++, wait(20).then(() => "ok")));
    q2.letGo("d");
  }
  while (q2.pending) await wait(2);
  assert.equal(taps, 3);
  // The focus gone: every held step that waits is dropped.
  const q3 = new m.MoveQueue(() => {});
  let n3 = 0;
  const ask3 = () => (n3++, wait(20).then(() => "ok"));
  q3.push(ask3, { held: ["w"] });
  q3.push(ask3, { held: ["w"] });
  q3.letGo();
  while (q3.pending) await wait(2);
  assert.equal(n3, 1);
  // No room (the answer at once): every repeat moves, as smooth as before.
  const local = new m.MoveQueue(() => {});
  let moved = 0;
  for (let i = 0; i < 20; i++) {
    await wait(2);
    local.push(() => (moved++, Promise.resolve("ok")), { held: ["d"] });
  }
  local.letGo("d");
  while (local.pending) await wait(1);
  assert.equal(moved, 20);
});

test("a step refused is the last its key asks until it is let go", async () => {
  // 2026-12-22, live on a phone: an arrow held against a wall asked the
  // same refused move ten times a second, and each refusal had the window
  // join its room anew.
  const settle = async (q) => {
    while (q.pending) await new Promise((r) => setTimeout(r, 1));
  };
  const told = [];
  const q = new m.MoveQueue((a) => told.push(a));
  let sent = 0;
  const wall = () => (sent++, Promise.resolve("blocked"));
  for (let i = 0; i < 20; i++) {
    q.push(wall, { held: ["pad-e"] });
    await settle(q);
  }
  assert.equal(sent, 1);
  assert.deepEqual(told, ["blocked"]);
  // Another way, and a press of its own, are asked.
  let ok = 0;
  q.push(() => (ok++, Promise.resolve("ok")), { held: ["pad-n"] });
  q.push(() => (ok++, Promise.resolve("ok")));
  await settle(q);
  assert.equal(ok, 2);
  // Let go and held again: asked once more; so with the focus gone.
  q.letGo("pad-e");
  q.push(wall, { held: ["pad-e"] });
  await settle(q);
  assert.equal(sent, 2);
  q.letGo();
  q.push(wall, { held: ["pad-e"] });
  await settle(q);
  assert.equal(sent, 3);
});

test("the words, in both languages, never say where", () => {
  const pt = moveStrings("pt-BR");
  const en = moveStrings("en");
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const s of [pt, en]) for (const k of ["blocked", "paused", "refused"]) assert.ok(!/\d/.test(s[k]), s[k]);
  assert.equal(refusedMoveLine("blocked: the token cannot go there", "pt-BR"), pt.blocked);
  assert.equal(refusedMoveLine("blocked there: no room for the token", "pt-BR"), pt.full);
  assert.equal(refusedMoveLine("paused: the game master paused the scene", "en"), en.paused);
  assert.equal(refusedMoveLine("a token is the game master's", "en"), null);
});

test("a refusal in the status bar is known in either language, any other line is not (it is put away with the notice)", () => {
  for (const s of [moveStrings("pt-BR"), moveStrings("en")]) for (const k of ["blocked", "full", "paused", "refused", "undoBlocked", "undoRefused", "undoNone", "redoNone", "undoMoved", "redoMoved"]) assert.equal(isRefusedMoveLine(s[k]), true, s[k]);
  // "Esse token não é seu." too: it stayed in the status bar after her own
  // move went through (the scenario test of 2026-11-22).
  for (const s of [moveStrings("pt-BR"), moveStrings("en")]) assert.equal(isRefusedMoveLine(s.notYours), true, s.notYours);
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

// A quick flick on a busy board (Atlas bug hunt 2026-12-03): React draws a
// pointer move's update in a later task, so the release came before it and
// the drop read the drag of the render before (none: the drop was lost; an
// older one: a cell short). The drop is read from the release itself.
describe("a drag let go before its last move was drawn", () => {
  const src = readFileSync(new URL("../src/board/tokensMode.tsx", import.meta.url), "utf8");
  test("the drop is where the button is let go, never the last render's", () => {
    const up = src.slice(src.indexOf("const up = (e: ReactPointer<HTMLDivElement>)"), src.indexOf("const lost = "));
    assert.match(up, /const d = g\.mode === "drag" \? \(dragAt\(g, e\) \?\? dragNow\.current\) : null;/);
    assert.doesNotMatch(src, /dragRef/, "no drag read from the last render");
  });
  test("the move keeps the drag in a ref as it sets it", () => {
    const put = src.slice(src.indexOf("const putDrag = "), src.indexOf("  };", src.indexOf("const putDrag = ")));
    assert.match(put, /dragNow\.current = d;/);
    assert.ok(put.indexOf("dragNow.current = d;") < put.indexOf("setDrag(d);"), "the ref first");
    assert.doesNotMatch(src.replace(/const putDrag[\s\S]*?\n  \};/, ""), /\bsetDrag\(/, "every change goes through putDrag");
  });
});

describe("Ctrl+click on a Mac is the right click (Atlas bug hunt 2026-12-03)", () => {
  const press = (button, ctrlKey, pointerType = "mouse") => ({ button, ctrlKey, pointerType });
  test("the right button anywhere; Ctrl with the left only on a Mac, only a mouse or trackpad", () => {
    assert.equal(m.contextClick(press(2, false), false), true);
    assert.equal(m.contextClick(press(0, true), true), true);
    assert.equal(m.contextClick(press(0, true), false), false, "Ctrl+click elsewhere is a click");
    assert.equal(m.contextClick(press(0, false), true), false);
    assert.equal(m.contextClick(press(0, true, "touch"), true), false);
  });
  test("Jogar's press asks it", () => {
    const src = readFileSync(new URL("../src/board/tokensMode.tsx", import.meta.url), "utf8");
    assert.match(src, /if \(contextClick\(e, MAC\)\) \{/);
  });
});
