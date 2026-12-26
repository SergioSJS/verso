// A scene's playlist goes on after the window that started it joins the
// same table again (a reconnect, a switch flipped): the window keeps the
// track it asked for, its scene and its loop across the rejoin; and a
// track past its end that no window moves on (its window closed) is
// stopped by a game master's window after a few seconds, once across all
// his windows (review 2026-12-06, fix-round finding 2). Drives run.ts with
// the host stubbed: each bundle is one window, a fake server between them.
import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const stubs = {
  "@tauri-apps/api/core": "export const convertFileSrc = (p) => p; export const invoke = async () => null;",
  "../../bindings": "export const commands = {};",
  "../../capabilities": "export const hasCapability = () => true;",
  "../../dice3d/audio": "export const audioContext = () => null; export const unlockAudio = () => null; export const whenContext = () => {};",
  "../../dom": "export const ui = { status: {} };",
  "../record": "export const tableOn = () => true;",
  "../../errors": "export const fail = (m) => globalThis.__said.push(m);",
  "./words": "export const soundError = (e) => String(e?.message ?? e);",
  "./player": "export class Player { constructor() { this.el = {}; } set() {} unlock() {} }",
  "../../strings": "export const LANG = 'en';",
  // Which window of the device sounds is soundHere.test.mjs's.
  "./here": "export const soundsHere = () => true; export const soundSeat = () => {}; export const installSoundHere = () => {}; export const onHere = () => () => {};",
};
const stub = {
  name: "stub",
  setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in stubs && a.kind !== "entry-point" ? { path: a.path, namespace: "stub" } : undefined));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], loader: "js" }));
  },
};
for (const w of ["a", "b"]) {
  await esbuild.build({
    stdin: { contents: `export * from "./src/table/sound/run";`, resolveDir: ".", loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "node",
    plugins: [stub],
    outfile: `test/.bundles/soundRejoin-${w}.test-bundle.mjs`,
    logLevel: "error",
  });
}

globalThis.__said = [];
const listeners = new EventTarget();
globalThis.addEventListener = listeners.addEventListener.bind(listeners);
globalThis.dispatchEvent = listeners.dispatchEvent.bind(listeners);
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.document = {
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ canPlayType: () => "probably" }),
};
mock.timers.enable({ apis: ["setInterval"] });
const A = await import("./.bundles/soundRejoin-a.test-bundle.mjs");
const B = await import("./.bundles/soundRejoin-b.test-bundle.mjs");
A.installTableSound();
B.installTableSound();

/** The server's table: one music channel, a control naming an older revision refused. */
function server() {
  const s = { m: null, now: 0, log: [], subs: new Set() };
  const tell = () => [...s.subs].forEach((f) => f());
  s.source = () => {
    let mine = null;
    return {
      shared: true,
      table: "T",
      controls: () => true,
      music: () => s.m,
      serverNow: () => s.now,
      play(path) {
        const revision = (s.m?.revision ?? 0) + 1;
        s.m = { revision, path, unseen: false, state: "playing", positionMs: 0, anchorMs: s.now, master: 100, looping: false, durationMs: 1000, by: "", byId: "", unheard: [], cannot: [] };
        s.log.push(["play", path]);
        tell();
        return Promise.resolve({});
      },
      change(wish) {
        const asked = s.m?.revision;
        return Promise.resolve().then(() => {
          if (!s.m || asked !== s.m.revision) {
            s.log.push(["refused", wish]);
            return "stale";
          }
          s.m = { ...s.m, revision: s.m.revision + 1, state: wish === "stop" ? "stopped" : s.m.state };
          s.log.push([wish]);
          tell();
          return null;
        });
      },
      cannotPlay() {},
      onChange(fn) {
        mine = fn;
        s.subs.add(fn);
        return () => s.subs.delete(fn);
      },
      close() {
        if (mine) s.subs.delete(mine);
      },
    };
  };
  return s;
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const ask = () => Promise.resolve("cancel");
const scene = { name: "Taverna", tracks: ["a.mp3", "b.mp3", "c.mp3"] };
/** One second of the table's clock, the windows' once-a-second watch with it. */
async function second(s) {
  s.now += 1000;
  mock.timers.tick(1000);
  await settle();
}

let s;
// Each test at a folder of its own: nothing kept from the one before.
let F = "";
let n = 0;
beforeEach(async () => {
  for (const w of [A, B]) w.setSoundSource(null, null);
  F = `F${++n}`;
  s = server();
  await settle();
});

describe("the window that started a scene's list joins the same table again", () => {
  test("its next track still plays when the one it asked for ends, once", async () => {
    A.setSoundSource(s.source(), F);
    await A.playTrack("a.mp3", scene, ask);
    await settle();
    // A reconnect: the join builds the table's source anew, for the same table.
    A.setSoundSource(s.source(), F);
    await settle();
    await second(s);
    for (let i = 0; i < 5; i++) await second(s);
    assert.deepEqual(
      s.log.filter(([k]) => k === "play"),
      [["play", "a.mp3"], ["play", "b.mp3"], ["play", "c.mp3"]],
      "b after a, c after b, each once: the scene and the track survived the rejoin",
    );
    assert.equal(s.m.state, "stopped", "the list ends when its last track does");
  });

  test("a reconnect that went through the window's own music first keeps it too", async () => {
    A.setSoundSource(s.source(), F);
    await A.playTrack("a.mp3", scene, ask);
    await settle();
    A.setSoundSource(null, F);
    A.setSoundSource(s.source(), F);
    await settle();
    await second(s);
    assert.deepEqual(s.log.filter(([k]) => k === "play").map(([, p]) => p), ["a.mp3", "b.mp3"]);
  });

  test("another table is not the same: what was asked there is not moved on here", async () => {
    A.setSoundSource(s.source(), F);
    await A.playTrack("a.mp3", scene, ask);
    await settle();
    const other = { ...s.source(), table: "U" };
    A.setSoundSource(other, F);
    await settle();
    await second(s);
    await second(s);
    assert.deepEqual(s.log.filter(([k]) => k === "play").map(([, p]) => p), ["a.mp3"], "no next track from another table's window");
  });
});

describe("a track past its end that nobody moves on", () => {
  test("is stopped by a game master's window after a few seconds, once across his windows", async () => {
    // The window that asked for it is gone; two other windows of his are at the table.
    A.setSoundSource(s.source(), F);
    B.setSoundSource(s.source(), F);
    await s.source().play("a.mp3");
    await settle();
    await second(s);
    await second(s);
    assert.equal(s.m.state, "playing", "not stopped at once: the window that runs the list may still move it on");
    for (let i = 0; i < 4; i++) await second(s);
    assert.equal(s.m.state, "stopped");
    assert.equal(s.log.filter(([k]) => k === "stop").length, 1, "stopped once");
    for (let i = 0; i < 3; i++) await second(s);
    assert.equal(s.log.filter(([k]) => k === "stop").length, 1, "and never again");
  });

  test("a window that runs the list moves it on before any other stops it", async () => {
    A.setSoundSource(s.source(), F);
    B.setSoundSource(s.source(), F);
    await A.playTrack("a.mp3", scene, ask);
    await settle();
    for (let i = 0; i < 6; i++) await second(s);
    assert.deepEqual(s.log.filter(([k]) => k === "play" || k === "stop").map((e) => e.join(" ")), ["play a.mp3", "play b.mp3", "play c.mp3", "stop"]);
  });
});
