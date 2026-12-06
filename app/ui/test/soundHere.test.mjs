// Which window of this device sounds at a table (decided 2026-12-06): the
// one that joined first, until *Sound here* is pressed in another, which
// takes it over; when the window that sounds closes or leaves, the next one
// takes over by itself. `Election` (table/sound/here.ts) driven over a fake
// channel between windows, with the clock given.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: `export * from "./src/table/sound/here";`, resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/soundHere.test-bundle.mjs",
  logLevel: "error",
});
const { Election, BEAT_MS, GONE_MS } = await import("./.bundles/soundHere.test-bundle.mjs");

/** A BroadcastChannel between windows: a message reaches every other
 *  window, never its sender, after the sender's own work (as a channel's
 *  messages are tasks of their own). */
function channel() {
  const windows = new Map();
  const queue = [];
  const flush = () => {
    while (queue.length > 0) {
      const [from, m] = queue.shift();
      for (const [other, o] of windows) if (other !== from && !o.gone) o.e.receive(structuredClone(m), c.now);
    }
  };
  const c = {
    now: 0,
    open(id) {
      const w = { e: null, gone: false };
      w.e = new Election(id, c.now, (m) => queue.push([id, m]));
      windows.set(id, w);
      flush();
      return w.e;
    },
    /** A window closed without a word (a crash). */
    crash(id) {
      flush();
      windows.get(id).gone = true;
    },
    close(id) {
      windows.get(id).e.leave();
      windows.delete(id);
      flush();
    },
    later(ms) {
      flush();
      c.now += ms;
    },
    /** Every window's beat. */
    beat() {
      for (const [, w] of windows) if (!w.gone) w.e.tick(c.now);
      flush();
    },
    who() {
      flush();
      return [...windows].filter(([, w]) => !w.gone && w.e.sounds()).map(([id]) => id);
    },
  };
  return c;
}

describe("which window sounds", () => {
  test("a window alone at the table sounds at once", () => {
    const c = channel();
    const a = c.open("a");
    assert.equal(a.sounds(), true);
  });

  test("the window that joined first sounds; the later ones say another window sounds", () => {
    const c = channel();
    c.open("a");
    c.later(5000);
    const b = c.open("b");
    c.later(100);
    const d = c.open("d");
    c.later(100);
    assert.deepEqual(c.who(), ["a"]);
    assert.equal(b.sounds(), false);
    assert.equal(d.sounds(), false);
  });

  test("a window that joins stops sounding as soon as the others answer", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    const b = c.open("b");
    assert.equal(b.sounds(), false);
    assert.deepEqual(c.who(), ["a"]);
  });
});

describe("Sound here", () => {
  test("takes the sound over from the window that joined first", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    const b = c.open("b");
    c.later(1000);
    b.takeOver(c.now);
    assert.deepEqual(c.who(), ["b"]);
  });

  test("the last one pressed holds, whichever window pressed before", () => {
    const c = channel();
    const a = c.open("a");
    c.later(1000);
    const b = c.open("b");
    c.later(1000);
    b.takeOver(c.now);
    c.later(1000);
    a.takeOver(c.now);
    assert.deepEqual(c.who(), ["a"]);
  });

  test("a window that joins later is told whose Sound here holds", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    const b = c.open("b");
    c.later(1000);
    b.takeOver(c.now);
    c.later(1000);
    const d = c.open("d");
    c.later(100);
    assert.deepEqual(c.who(), ["b"]);
    assert.equal(d.sounds(), false);
  });
});

describe("the window that sounds goes", () => {
  test("closed or left: the next one, the earliest left, takes over at once", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    c.open("b");
    c.later(1000);
    c.open("d");
    c.later(1000);
    c.close("a");
    assert.deepEqual(c.who(), ["b"]);
    c.close("b");
    assert.deepEqual(c.who(), ["d"]);
  });

  test("the one that pressed Sound here leaves: the sound goes back to the earliest", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    c.open("b");
    c.later(1000);
    const d = c.open("d");
    c.later(1000);
    d.takeOver(c.now);
    c.close("d");
    assert.deepEqual(c.who(), ["a"]);
  });

  test("closed without a word (a crash): the next one takes over once it has been quiet long enough", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    c.open("b");
    c.later(1000);
    c.crash("a");
    // A hidden tab's timers may run once a minute: its beats that late keep it.
    for (let t = 0; t < GONE_MS - BEAT_MS; t += BEAT_MS) {
      c.later(BEAT_MS);
      c.beat();
    }
    assert.deepEqual(c.who(), [], "a is still thought to be there: nobody else starts");
    c.later(2 * BEAT_MS);
    c.beat();
    assert.deepEqual(c.who(), ["b"]);
  });

  test("a window hidden for minutes, beating once a minute, keeps the sound", () => {
    const c = channel();
    c.open("a");
    c.later(1000);
    c.open("b");
    for (let i = 0; i < 10; i++) {
      c.later(60_000);
      c.beat();
    }
    assert.deepEqual(c.who(), ["a"]);
  });
});

describe("two windows of this device over a real BroadcastChannel", () => {
  test("the first sounds, Sound here moves it, leaving hands it back", async () => {
    for (const w of ["a", "b"]) {
      await esbuild.build({
        stdin: { contents: `export * from "./src/table/sound/here";`, resolveDir: ".", loader: "ts" },
        bundle: true,
        format: "esm",
        platform: "node",
        outfile: `test/.bundles/soundHere-${w}.test-bundle.mjs`,
        logLevel: "error",
      });
    }
    const A = await import("./.bundles/soundHere-a.test-bundle.mjs");
    const B = await import("./.bundles/soundHere-b.test-bundle.mjs");
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /** Waits for the windows' words to arrive (a channel's messages are tasks), at most two seconds. */
    const until = async (ok) => {
      for (let i = 0; i < 200 && !ok(); i++) await wait(10);
    };
    const told = { a: 0, b: 0 };
    A.onHere(() => told.a++);
    B.onHere(() => told.b++);
    const key = "Campanha\u0000mesa";
    try {
      A.soundSeat(key);
      await until(() => A.soundsHere());
      B.soundSeat(key);
      await until(() => B.soundElsewhere());
      assert.equal(A.soundsHere(), true);
      assert.equal(B.soundsHere(), false);
      assert.equal(B.soundElsewhere(), true, "the second window says another sounds");
      assert.ok(told.b > 0, "and was told so");
      B.soundHereNow();
      await until(() => A.soundElsewhere());
      assert.equal(B.soundsHere(), true);
      assert.equal(A.soundsHere(), false);
      assert.equal(A.soundElsewhere(), true);
      B.soundSeat(null);
      await until(() => A.soundsHere());
      assert.equal(A.soundsHere(), true, "the window that took it left: the other sounds again");
      assert.equal(B.soundsHere(), true, "at no table, a window sounds");
      // Another table is another election: both sound.
      B.soundSeat("Campanha\u0000outra");
      await wait(100);
      await until(() => B.soundsHere());
      assert.equal(A.soundsHere(), true);
      assert.equal(B.soundsHere(), true);
    } finally {
      A.soundSeat(null);
      B.soundSeat(null);
    }
  });
});

describe("the dice of a window that does not sound (decided 2026-12-06)", () => {
  test("its own roll sounds in it; another person's sounds only in the window that sounds", async () => {
    for (const w of ["c", "d"]) {
      await esbuild.build({
        stdin: { contents: `export * from "./src/table/sound/here";`, resolveDir: ".", loader: "ts" },
        bundle: true,
        format: "esm",
        platform: "node",
        outfile: `test/.bundles/soundHere-${w}.test-bundle.mjs`,
        logLevel: "error",
      });
    }
    const A = await import("./.bundles/soundHere-c.test-bundle.mjs");
    const B = await import("./.bundles/soundHere-d.test-bundle.mjs");
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (ok) => {
      for (let i = 0; i < 200 && !ok(); i++) await wait(10);
    };
    const key = "Campanha\u0000dados";
    try {
      A.soundSeat(key);
      await until(() => A.soundsHere());
      B.soundSeat(key);
      await until(() => B.soundElsewhere());
      assert.equal(B.diceSoundHere(true), true, "the roll it made itself is its own action's feedback");
      assert.equal(B.diceSoundHere(false), false, "another person's roll: the window that sounds plays it");
      assert.equal(A.diceSoundHere(false), true);
      assert.equal(A.diceSoundHere(true), true);
    } finally {
      A.soundSeat(null);
      B.soundSeat(null);
    }
  });
});

describe("a roll made in a window that does not sound is not heard twice (decided 2026-12-06)", () => {
  test("the window that sounds skips the dice sound of that one roll, and only that", async () => {
    for (const w of ["e", "f"]) {
      await esbuild.build({
        stdin: { contents: `export * from "./src/table/sound/here";`, resolveDir: ".", loader: "ts" },
        bundle: true,
        format: "esm",
        platform: "node",
        outfile: `test/.bundles/soundHere-${w}.test-bundle.mjs`,
        logLevel: "error",
      });
    }
    const A = await import("./.bundles/soundHere-e.test-bundle.mjs");
    const B = await import("./.bundles/soundHere-f.test-bundle.mjs");
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (ok) => {
      for (let i = 0; i < 200 && !ok(); i++) await wait(10);
    };
    const key = "Campanha\u0000doisdados";
    try {
      A.soundSeat(key);
      await until(() => A.soundsHere());
      B.soundSeat(key);
      await until(() => B.soundElsewhere());
      // B, which does not sound, rolls: it sounds its own dice and tells A.
      B.announceOwnRoll("roll-2");
      await wait(100);
      assert.equal(A.diceSoundHere(false, "roll-2"), false, "the roll B made already sounded in B: A skips it when its entry arrives");
      assert.equal(A.diceSoundHere(false, "roll-2"), true, "told once: forgotten after use");
      assert.equal(A.diceSoundHere(false, "roll-3"), true, "another roll (another person's, or another device's) still sounds");
      assert.equal(A.diceSoundHere(false), true, "a roll with no identity sounds");
      assert.equal(B.diceSoundHere(true, "roll-4"), true, "B's own roll sounds in B");
    } finally {
      A.soundSeat(null);
      B.soundSeat(null);
    }
  });
});
