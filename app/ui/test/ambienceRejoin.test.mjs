// A scene's ambience playlist goes on after the window that started it
// joins the same table again (a reconnect, a switch flipped), and a scene's
// track past its end that no window moves on is stopped by a game master's
// window after a few seconds, once across his windows (review 2026-12-06,
// fix-round finding 2). Drives ambience.ts with the host stubbed: each
// bundle is one window, a fake server between them.
import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const stubs = {
  "@tauri-apps/api/core": "export const convertFileSrc = (p) => p;",
  "@tauri-apps/api/event": "export const listen = async () => () => {};",
  "../../bindings": "export const commands = new Proxy({}, { get: (_, k) => (...a) => globalThis.__server.command(k, a) });",
  "../../dice3d/audio": "export const audioContext = () => null; export const unlockAudio = () => null; export const whenContext = () => {};",
  "../../dice3d/ownOutput": "export const retryPlain = () => false; export const routeMedia = () => null; export const unrouteMedia = () => {};",
  "../../audio/source": "export const clearSource = () => {}; export const setSource = async () => {};",
  "../../play/where": "export const onPlace = () => () => {}; export const placeNow = () => null;",
  "../../resolve": "export const resolveFileByName = (t) => t;",
  "./player": "export class Player { constructor() { this.el = { classList: { add() {} }, dataset: {} }; } set() {} unlock() {} }",
  "./run": "export const onSound = () => () => {}; export const ownSound = () => ({ volume: 80, muted: false, follow: true, ambience: 80 }); export const setAmbienceWaiting = () => {}; export const sound = () => ({ serverNow: () => globalThis.__server.now }); export const soundOn = () => true; export const watchAmbienceAudible = () => {};",
  "./words": "export const soundError = (e) => String(e?.message ?? e);",
  "../../errors": "export const fail = () => {};",
  "../../strings": "export const LANG = 'en';",
  // Which window of the device sounds is soundHere.test.mjs's.
  "./here": "export const soundsHere = () => true; export const soundSeat = () => {}; export const installSoundHere = () => {}; export const onHere = () => () => {};",
  "../../board/soundStrings": "export const soundStrings = () => ({ failed: '', sourceFailed: () => '' });",
  "../../version": "export const fromRoot = (p) => p;",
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
    stdin: { contents: `export * from "./src/table/sound/ambience";`, resolveDir: ".", loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "node",
    plugins: [stub],
    outfile: `test/.bundles/ambienceRejoin-${w}.test-bundle.mjs`,
    logLevel: "error",
  });
}

const listeners = new EventTarget();
globalThis.addEventListener = listeners.addEventListener.bind(listeners);
globalThis.window = globalThis;
globalThis.document = { hidden: false, addEventListener() {}, createElement: () => ({ canPlayType: () => "probably" }) };

/** The server's table: one ambience channel per scene, a control naming an older revision refused. */
function server() {
  const s = { now: 0, wires: new Map(), log: [] };
  const wire = (scene, path, revision, state = "playing") => ({ channel: "ambience", table: "T", board: "b.canvas", scene, revision, source: { kind: "file", path }, state, position_ms: 0, anchor_ms: s.now, master: 100, looping: false, duration_ms: 1000, by: "", by_id: "", unseen: false, unheard: [], cannot: [] });
  s.command = (name, a) => {
    if (name === "readText") return Promise.resolve({ status: "ok", data: { text: "## Taverna\n![[a.mp3]]\n![[b.mp3]]\n![[c.mp3]]\n" } });
    if (name === "tablePlayScene") {
      const [path, at] = a;
      const was = s.wires.get(at.scene);
      const w = wire(at.scene, path, (was?.revision ?? 0) + 1);
      s.wires.set(at.scene, w);
      s.log.push(`play ${path}`);
      return Promise.resolve({ status: "ok", data: { playback: w, unheard: [] } });
    }
    if (name === "tableSound") {
      const [wish, revision, , , , , at] = a;
      return Promise.resolve().then(() => {
        const was = s.wires.get(at.scene);
        if (!was || was.revision !== revision) {
          s.log.push(`refused ${wish}`);
          return { status: "error", error: { kind: "refused", message: "stale" } };
        }
        const w = { ...was, revision: was.revision + 1, state: wish === "stop" ? "stopped" : was.state };
        s.wires.set(at.scene, w);
        s.log.push(wish);
        return { status: "ok", data: w };
      });
    }
    return Promise.resolve({ status: "ok", data: null });
  };
  s.playback = () => [...s.wires.values()];
  return s;
}

mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
globalThis.__server = server();
const A = await import("./.bundles/ambienceRejoin-a.test-bundle.mjs");
const B = await import("./.bundles/ambienceRejoin-b.test-bundle.mjs");
A.installAmbience();
B.installAmbience();

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
async function second() {
  globalThis.__server.now += 1000;
  mock.timers.tick(1000);
  await settle();
}
const at = { board: "b.canvas", scene: "s1" };
const ask = () => Promise.resolve("without");
let s;
let F = "";
let n = 0;
beforeEach(() => {
  for (const w of [A, B]) w.setAmbienceTable(null);
  s = globalThis.__server = server();
  F = `F${++n}`;
});

describe("a scene's ambience playlist and a rejoin of the same table", () => {
  test("the window that started it moves it on after the rejoin, each track once", async () => {
    A.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await A.playAmbience(at, "list.md", { loop: false, volume: 100 }, ask);
    await settle();
    A.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    for (let i = 0; i < 5; i++) await second();
    assert.deepEqual(s.log, ["play a.mp3", "play b.mp3", "play c.mp3", "stop"]);
  });

  test("another table's join forgets what was asked at the first", async () => {
    A.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await A.playAmbience(at, "list.md", { loop: false, volume: 100 }, ask);
    await settle();
    A.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: `${F}-other` });
    await second();
    assert.deepEqual(s.log, ["play a.mp3"], "not moved on at once: it is not this window's track there");
  });
});

describe("a change while a scene's sound plays (2026-12-23)", () => {
  test("Repeat turned on goes round from the last track, turned off ends the list", async () => {
    A.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await A.playAmbience(at, "list.md", { loop: false, volume: 100 }, ask);
    await settle();
    assert.equal(await A.loopAmbience(at, "list.md", true), null);
    for (let i = 0; i < 4; i++) await second();
    assert.deepEqual(s.log, ["play a.mp3", "play b.mp3", "play c.mp3", "play a.mp3", "play b.mp3"], "round again");
    assert.equal(await A.loopAmbience(at, "list.md", false), null);
    for (let i = 0; i < 4; i++) await second();
    assert.deepEqual(s.log.slice(5), ["play c.mp3", "stop"], "to the end, once");
  });

  test("Repeat pressed in a window that does not walk the list loops no track of it", async () => {
    A.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await A.playAmbience(at, "list.md", { loop: false, volume: 100 }, ask);
    await settle();
    B.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    assert.equal(await B.loopAmbience(at, "list.md", true), null);
    await settle();
    assert.deepEqual(s.log, ["play a.mp3"], "nothing sent: the list would never end");
  });

  test("Repeat of a track after another window's list there is the track's", async () => {
    B.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await B.playAmbience(at, "list.md", { loop: false, volume: 100 }, ask);
    await settle();
    A.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    await A.playAmbience(at, "z.mp3", { loop: false, volume: 100 }, ask);
    await settle();
    B.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    assert.equal(await B.loopAmbience(at, "z.mp3", true), null);
    assert.equal(s.log.at(-1), "loop");
  });

  test("quick steps of the volume: none refused, the last one kept", async () => {
    A.setAmbienceTable({ table: "T", controls: true, playback: [], folder: F });
    await A.playAmbience(at, "a.mp3", { loop: true, volume: 100 }, ask);
    await settle();
    const said = await Promise.all([90, 80, 70, 60].map((v) => A.changeAmbience(at, "master", v)));
    assert.deepEqual(said, [null, null, null, null]);
    assert.ok(!s.log.some((l) => l.startsWith("refused")), s.log.join(", "));
  });
});

describe("a scene's track past its end that nobody moves on", () => {
  test("is stopped by a game master's window after a few seconds, once across his windows", async () => {
    // Played by a window that closed since; two others of his at the table.
    await s.command("tablePlayScene", ["a.mp3", at]);
    A.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    B.setAmbienceTable({ table: "T", controls: true, playback: s.playback(), folder: F });
    await second();
    await second();
    assert.deepEqual(s.log, ["play a.mp3"], "not at once: the window that runs the list may still move it on");
    for (let i = 0; i < 6; i++) await second();
    assert.equal(s.log.filter((l) => l === "stop").length, 1, "stopped once across the windows");
    assert.equal(s.wires.get("s1").state, "stopped");
  });

  test("a player's window never stops it", async () => {
    await s.command("tablePlayScene", ["a.mp3", at]);
    A.setAmbienceTable({ table: "T", controls: false, playback: s.playback(), folder: F });
    for (let i = 0; i < 8; i++) await second();
    assert.deepEqual(s.log, ["play a.mp3"]);
  });
});
