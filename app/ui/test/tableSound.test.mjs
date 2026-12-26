// Music at the table (ADR 0116 section A): the arithmetic every window
// plays by — the server's clock as NTP estimates it, where a track should be,
// the drift bands, the loop's wrap, a track's end, the gain — and the
// soundboard a note is: headings as scenes, next and previous over a scene,
// the formats an engine says it plays. The player is tried in
// e2e/table-sound.spec.mjs, the server's rules in tests_table_sound.rs.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { readFileSync } from "node:fs";

await esbuild.build({
  stdin: { contents: `export * from "./src/table/sound/sync"; export * from "./src/table/sound/scene"; export * from "./src/table/sound/formats"; export * from "./src/table/sound/source"; export * from "./src/table/sound/library"; export * from "./src/table/sound/ambienceEnds"; export * from "./src/table/sound/endWatch"; export * from "./src/table/sound/heardOwners";`, resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/tableSound.test-bundle.mjs",
  logLevel: "error",
});
const m = await import("./.bundles/tableSound.test-bundle.mjs");

describe("the server's clock", () => {
  test("the first answer is used at once, then the one with the smallest round trip", () => {
    const c = new m.Clock();
    assert.equal(c.offset(), null);
    assert.equal(c.serverNow(1000), 1000, "its own before any answer");
    c.add({ sent: 0, received: 200, server: 5100 });
    assert.equal(c.offset(), 5000);
    c.add({ sent: 1000, received: 1020, server: 6040 });
    assert.equal(c.offset(), 5030, "the short round trip wins");
    assert.equal(c.serverNow(2000), 7030);
  });
  test("with enough samples, the median of the best half", () => {
    const c = new m.Clock();
    for (const [rtt, off] of [[10, 100], [12, 104], [14, 98], [300, 900], [11, 102], [500, -800]]) c.add({ sent: 0, received: rtt, server: off + rtt / 2 });
    // Best half by round trip: 10 (100), 11 (102), 12 (104); median 102.
    assert.equal(c.offset(), 102);
  });
  test("an answer that came before it was asked is not one", () => {
    const c = new m.Clock();
    c.add({ sent: 100, received: 50, server: 1 });
    c.add({ sent: NaN, received: 50, server: 1 });
    assert.equal(c.count, 0);
  });
});

describe("where the track should be", () => {
  const t = (over) => ({ state: "playing", positionMs: 1000, anchorMs: 10_000, looping: false, durationMs: 60_000, ...over });
  test("playing, it moves with the server's clock", () => {
    assert.equal(m.expectedMs(t(), 12_500), 3500);
    assert.equal(m.expectedMs(t(), 9_000), 1000, "never before the anchor");
  });
  test("paused stays; stopped is the start", () => {
    assert.equal(m.expectedMs(t({ state: "paused" }), 99_999), 1000);
    assert.equal(m.expectedMs(t({ state: "stopped" }), 99_999), 0);
  });
  test("a loop wraps at its length; a track that does not stops at its end, and has ended", () => {
    assert.equal(m.expectedMs(t({ looping: true }), 10_000 + 61_000), 2000);
    assert.equal(m.expectedMs(t(), 10_000 + 61_000), 60_000);
    assert.equal(m.ended(t(), 10_000 + 58_999), false);
    assert.equal(m.ended(t(), 10_000 + 59_000), true);
    assert.equal(m.ended(t({ looping: true }), 10_000 + 99_000), false, "a loop never ends");
    assert.equal(m.ended(t({ durationMs: null }), 10_000 + 99_000), false, "a length not known yet");
  });
  test("a late joiner lands where the others are", () => {
    // Joined 42 s after the master pressed play, with a clock 3 s ahead.
    const c = new m.Clock();
    c.add({ sent: 0, received: 40, server: 3020 });
    const local = 10_000 + 42_000 - 3000;
    assert.equal(m.expectedMs(t({ positionMs: 0 }), c.serverNow(local)), 42_000);
  });
});

describe("the drift bands", () => {
  test("within 60 ms nothing; to 400 ms the rate, at most 3 %; past it a seek", () => {
    assert.deepEqual(m.fix(1000, 1050), { kind: "none" });
    const slow = m.fix(1000, 1200);
    assert.equal(slow.kind, "rate");
    assert.ok(slow.rate > 1 && slow.rate <= 1.03, String(slow.rate));
    const fast = m.fix(1300, 1000);
    assert.ok(fast.rate < 1 && fast.rate >= 0.97, String(fast.rate));
    assert.deepEqual(m.fix(1000, 1401), { kind: "seek", toMs: 1401 });
  });
  test("across a loop's wrap the element is near, not a track away", () => {
    assert.deepEqual(m.fix(59_980, 20, 60_000), { kind: "none" });
    assert.equal(m.fix(59_800, 100, 60_000).kind, "rate");
  });
});

describe("the gain", () => {
  test("the master's volume times the person's own; nothing muted or not following", () => {
    assert.equal(m.gain(50, 50, false), 0.25);
    assert.equal(m.gain(100, 100, true), 0);
    assert.equal(m.gain(100, 100, false, false), 0);
    assert.equal(m.gain(200, -5, false), 0, "bounded");
    assert.equal(m.gain(NaN, 100, false), 1);
  });
  test("a position as the strip writes it", () => {
    assert.equal(m.clockText(0), "0:00");
    assert.equal(m.clockText(65_400), "1:05");
    assert.equal(m.clockText(3_725_000), "1:02:05");
  });
});

describe("the soundboard is a note", () => {
  const files = ["Música/taverna.mp3", "Música/chuva.ogg", "Música/batalha.m4a", "Música/fim.wav", "Sons/porta.mp3"];
  const resolve = (target) => files.find((f) => f === target || f.endsWith(`/${target}`) || f.replace(/\.[^.]+$/, "").endsWith(`/${target}`)) ?? null;
  const note = [
    "Links before any heading [[Sons/porta.mp3]]",
    "# Taverna",
    "- [[Música/taverna.mp3]]",
    "- ![[chuva.ogg]] and [[Notes]]",
    "- [a link](Música/batalha.m4a)",
    "```",
    "[[Música/fim.wav]] in a code block is not a track",
    "```",
    "`[[Música/fim.wav]]` in code neither",
    "## Batalha",
    "- [[Música/batalha.m4a|the fight]]",
    "- [[Música/fim.wav#x]]",
    "- [[https://example.com/a.mp3]]",
    "# Empty",
    "nothing",
  ].join("\n");
  test("headings name scenes; the scene's tracks are its links and embeds, each once", () => {
    const scenes = m.scenesOf(note, resolve);
    assert.deepEqual(scenes, [
      { name: "", tracks: ["Sons/porta.mp3"] },
      { name: "Taverna", tracks: ["Música/taverna.mp3", "Música/chuva.ogg", "Música/batalha.m4a"] },
      { name: "Batalha", tracks: ["Música/batalha.m4a", "Música/fim.wav"] },
    ]);
  });
  test("next and previous walk the scene; at the end, nothing, or the first with loop", () => {
    const scene = m.sceneWith(m.scenesOf(note, resolve), "Música/chuva.ogg");
    assert.equal(scene.name, "Taverna");
    assert.equal(m.nextIn(scene, "Música/chuva.ogg"), "Música/batalha.m4a");
    assert.equal(m.nextIn(scene, "Música/batalha.m4a"), null);
    assert.equal(m.nextIn(scene, "Música/batalha.m4a", true), "Música/taverna.mp3");
    assert.equal(m.previousIn(scene, "Música/taverna.mp3"), null);
    assert.equal(m.previousIn(scene, "Música/taverna.mp3", true), "Música/batalha.m4a");
    assert.equal(m.previousIn(scene, "Música/chuva.ogg"), "Música/taverna.mp3");
    assert.equal(m.nextIn(null, "x.mp3"), null);
    assert.equal(m.nextIn(scene, "Sons/porta.mp3"), null, "not in this scene");
  });
  test("a file linked in two scenes plays in the one its button is under", () => {
    const text = "# A\n- [[x.mp3]]\n- [[y.mp3]]\n```\n# Not a heading\n```\n# B\n- [[y.mp3]]\n";
    const scenes = m.scenesOf(text, (t) => t);
    assert.equal(m.sceneUnder(scenes, "y.mp3", "B").name, "B");
    assert.equal(m.sceneUnder(scenes, "y.mp3", "A").name, "A");
    assert.equal(m.sceneUnder(scenes, "y.mp3", "Elsewhere").name, "A", "the first that holds it");
    assert.equal(m.headingBefore(text, text.indexOf("[[y.mp3]]")), "A");
    assert.equal(m.headingBefore(text, text.lastIndexOf("[[y.mp3]]")), "B");
    assert.equal(m.headingBefore(text, text.indexOf("Not a heading") + 3), "A", "a fenced block's line is no heading");
    assert.equal(m.headingBefore("- [[x.mp3]]", 3), null);
  });
  test("a sound file by its name; a track's name is the file's", () => {
    assert.equal(m.isAudio("a/b.MP3"), true);
    assert.equal(m.isAudio("a/b.flac|x"), true);
    assert.equal(m.isAudio("a/b.md"), false);
    assert.equal(m.trackName("Música/A taverna.mp3"), "A taverna");
  });
});

describe("the Music tab's library", () => {
  const files = ["Música/b.mp3", "Música/a.m4a", "notas.md", "c.wav", "Sons/Porta/rangido.ogg", "img.png"];
  test("every folder that holds sound files is a list, in name order, nothing else", () => {
    assert.deepEqual(m.folderLists(files), [
      { kind: "folder", source: "", scene: "", tracks: ["c.wav"] },
      { kind: "folder", source: "Música", scene: "", tracks: ["Música/a.m4a", "Música/b.mp3"] },
      { kind: "folder", source: "Sons/Porta", scene: "", tracks: ["Sons/Porta/rangido.ogg"] },
    ]);
  });
  test("a note that links sound files is a playlist, a list per scene", () => {
    const lists = m.noteLists("Mesa/Trilha.md", "# Taverna\n- [[a.m4a]]\n# Nada\ntexto\n# Estrada\n- [[b.mp3]]\n", (t) => `Música/${t}`);
    assert.deepEqual(lists.map((l) => [m.listLabel(l, "Raiz"), l.tracks]), [["Trilha › Taverna", ["Música/a.m4a"]], ["Trilha › Estrada", ["Música/b.mp3"]]]);
    assert.equal(m.listLabel({ kind: "folder", source: "", scene: "", tracks: [] }, "Raiz"), "Raiz");
    assert.deepEqual(m.asScene(lists[0], "Raiz"), { name: "Trilha › Taverna", tracks: ["Música/a.m4a"] });
  });
  test("the filter keeps the tracks whose path matches every word, accents and case aside, or a list whose name does", () => {
    const lists = m.folderLists(files);
    assert.deepEqual(m.filterLists(lists, "MUSICA b", "Raiz").map((l) => l.tracks), [["Música/b.mp3"]]);
    assert.deepEqual(m.filterLists(lists, "porta", "Raiz").map((l) => l.tracks), [["Sons/Porta/rangido.ogg"]]);
    assert.deepEqual(m.filterLists(lists, "raiz", "Raiz").map((l) => l.tracks), [["c.wav"]]);
    assert.equal(m.filterLists(lists, "nada assim", "Raiz").length, 0);
    assert.equal(m.filterLists(lists, "  ", "Raiz").length, 3);
  });
});

describe("the formats an engine plays", () => {
  test("canPlayType's maybe and probably are a yes, nothing is a no", () => {
    const engine = (mime) => (mime === "audio/mpeg" ? "probably" : mime === "audio/mp4" ? "maybe" : "");
    assert.equal(m.canPlay("a.mp3", engine), true);
    assert.equal(m.canPlay("a.m4a", engine), true);
    assert.equal(m.canPlay("a.ogg", engine), false);
    assert.equal(m.canPlay("a.txt", engine), false);
    assert.equal(m.canPlay("a.mp3", () => { throw new Error("x"); }), false);
  });
  test("a WAV or FLAC over 30 MB is large; an MP3 never", () => {
    assert.equal(m.large("a.wav", 31 * 1024 * 1024), true);
    assert.equal(m.large("a.flac", 10), false);
    assert.equal(m.large("a.mp3", 300 * 1024 * 1024), false);
    assert.equal(m.large("a.wav", null), false);
  });
});

describe("the state a window plays from", () => {
  test("the contract's playback read: numbers that may be null are numbers; an unknown state is stopped", () => {
    const wire = { table: "", channel: "music", revision: 3, source: { kind: "file", path: "a.mp3" }, unseen: false, state: "playing", position_ms: null, anchor_ms: 5, master: 70, looping: true, duration_ms: null, by: "Ana", by_id: "a", unheard: ["Bia"], cannot: [] };
    const p = m.readPlayback(wire);
    assert.equal(p.revision, 3);
    assert.equal(p.positionMs, 0);
    assert.equal(p.anchorMs, 5);
    assert.equal(p.path, "a.mp3");
    assert.deepEqual(p.unheard, ["Bia"]);
    assert.equal(m.readPlayback({ ...wire, state: "odd" }).state, "stopped");
    assert.equal(m.readPlayback({ ...wire, unseen: true, source: null }).path, null);
  });
  test("alone in a folder of this computer the state is the window's: play, pause, seek, loop, stop", () => {
    let now = 1000;
    const s = m.localSound(() => now);
    assert.equal(s.shared, false);
    assert.equal(s.controls(), true);
    assert.equal(s.music(), null);
    void s.play("a.mp3", { durationMs: 10_000 });
    assert.equal(s.music().state, "playing");
    assert.equal(s.music().revision, 1);
    now = 4000;
    void s.change("pause");
    assert.equal(s.music().positionMs, 3000);
    void s.change("seek", 500);
    assert.equal(s.music().positionMs, 500);
    void s.change("loop", null, true);
    assert.equal(s.music().looping, true);
    void s.change("master", 30);
    assert.equal(s.music().master, 30);
    void s.change("stop");
    assert.equal(s.music().state, "stopped");
    assert.equal(s.music().revision, 6);
  });
});

describe("the server's music", () => {
  const wire = (over) => ({ table: "", channel: "music", revision: 1, source: { kind: "file", path: "a.mp3" }, unseen: false, state: "playing", position_ms: 0, anchor_ms: 1000, master: 100, looping: false, duration_ms: 5000, by: "Mestre", by_id: "m", unheard: [], cannot: [], ...over });
  function fakeApi() {
    const heard = new Map();
    const calls = [];
    return {
      calls,
      tell: (event, payload) => heard.get(event)?.(payload),
      api: {
        play: async (path, opts, table) => {
          calls.push(["play", path, opts.ask, table]);
          return path === "hidden.mp3" && opts.ask ? { status: "ok", data: { playback: null, unheard: ["Ana"] } } : { status: "ok", data: { playback: wire({ revision: 2, source: { kind: "file", path } }), unheard: [] } };
        },
        change: async (wish, revision) => {
          calls.push(["change", wish, revision]);
          return wish === "resume" ? { status: "error", error: { kind: "refused", message: "the music changed meanwhile" } } : { status: "ok", data: wire({ revision: revision + 1, state: "paused" }) };
        },
        time: async () => ({ status: "ok", data: { now_ms: 50_000 } }),
        cannot: async (revision) => {
          calls.push(["cannot", revision]);
          return { status: "ok", data: null };
        },
        listen: async (event, fn) => {
          heard.set(event, fn);
          return () => heard.delete(event);
        },
      },
    };
  }
  test("starts from the join, takes the events of its table, never an older revision", async () => {
    const f = fakeApi();
    const s = await m.serverSound({ api: f.api, table: "", controls: true, playback: [wire({ revision: 3 })], explain: (e) => e.message, now: () => 0 });
    assert.equal(s.shared, true);
    assert.equal(s.music().revision, 3);
    f.tell("table-playback", wire({ revision: 2, state: "paused" }));
    assert.equal(s.music().state, "playing", "an older state told late");
    f.tell("table-playback", wire({ table: "Outra", revision: 9 }));
    assert.equal(s.music().revision, 3, "another table's");
    f.tell("table-playback", wire({ revision: 4, unseen: true, source: null }));
    assert.equal(s.music().path, null);
    assert.equal(s.music().unseen, true);
    s.close();
  });
  test("the clock is the server's once it answers", async () => {
    const f = fakeApi();
    const s = await m.serverSound({ api: f.api, table: "", controls: false, playback: [], explain: (e) => e.message, now: () => 10_000 });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(s.serverNow(), 50_000);
    s.close();
  });
  test("a hidden file asks first; a control names the revision it was made on; a refusal is told", async () => {
    const f = fakeApi();
    const s = await m.serverSound({ api: f.api, table: "", controls: true, playback: [], explain: (e) => e.message, now: () => 0 });
    assert.deepEqual(await s.play("hidden.mp3", { ask: true }), { unheard: ["Ana"] });
    assert.equal(s.music(), null, "nothing plays until the master decides");
    assert.deepEqual(await s.play("a.mp3", { ask: true }), {});
    assert.equal(s.music().revision, 2);
    assert.equal(await s.change("pause"), null);
    assert.deepEqual(f.calls.at(-1), ["change", "pause", 2]);
    assert.equal(s.music().state, "paused");
    assert.equal(await s.change("resume"), "the music changed meanwhile");
    s.cannotPlay(3);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(f.calls.at(-1), ["cannot", 3]);
    s.close();
  });
  test("quick steps of the volume go one at a time, each over the answer to the last, and only the newest waits (2026-12-23)", async () => {
    // The server as it judges: a change made on another revision is refused.
    let rev = 1;
    const sent = [];
    const f = fakeApi();
    f.api.change = async (wish, revision, value) => {
      sent.push([wish, value]);
      await new Promise((r) => setTimeout(r, 5));
      return revision === rev ? { status: "ok", data: wire({ revision: ++rev, master: wish === "master" ? value : 100 }) } : { status: "error", error: { message: "the music changed meanwhile" } };
    };
    const s = await m.serverSound({ api: f.api, table: "", controls: true, playback: [wire()], explain: (e) => e.message, now: () => 0 });
    const said = await Promise.all([95, 90, 85, 80, 75].map((v) => s.change("master", v)));
    assert.deepEqual(said, [null, null, null, null, null], "none refused");
    assert.deepEqual(sent, [["master", 95], ["master", 75]].slice(-sent.length), "the ones between are never sent");
    assert.equal(s.music().master, 75);
    // Another wish waits its turn too, and is never let go of.
    assert.deepEqual(await Promise.all([s.change("master", 60), s.change("pause")]), [null, null]);
    assert.deepEqual(sent.slice(-2).map((x) => x[0]), ["master", "pause"]);
    s.close();
  });
});

describe("a scene's sound that ends, and one that cannot be played (Fable 2026-11-21 sound-web I1, I2)", () => {
  const door = (over = {}) => ({ revision: 3, path: "verso:sound/porta-abrindo-1", unseen: false, state: "playing", positionMs: 0, anchorMs: 10_000, master: 80, looping: false, durationMs: 1200, by: "", byId: "", unheard: [], cannot: [], ...over });
  const played = (states) => new Map([...states].map(([k, v]) => [k, v.path]));
  test("an effect played once is stopped when it ends, so Tocar and Tocar ao chamar play it again", () => {
    const states = new Map([["b\u0000s", door()]]);
    assert.deepEqual(m.endSteps(states, new Map(), 10_500, played(states)), [], "still sounding");
    assert.deepEqual(m.endSteps(states, new Map(), 11_300, played(states)), [{ key: "b\u0000s", to: null }], "ended: stopped");
    assert.equal(m.sounding(door(), 10_500), true);
    assert.equal(m.sounding(door(), 11_300), false, "ended: the button says Tocar");
    assert.equal(m.sounding(door({ state: "stopped" }), 10_100), false);
    assert.equal(m.sounding(door({ looping: true }), 99_000), true, "a loop never ends");
    assert.deepEqual(m.endSteps(new Map([["k", door({ looping: true })]]), new Map(), 99_000, new Map([["k", door().path]])), []);
    assert.deepEqual(m.endSteps(new Map([["k", door({ durationMs: null })]]), new Map(), 99_000, new Map([["k", door().path]])), [], "a length not known yet: not ended");
  });
  test("a playlist goes on to its next track, wraps when it loops, and stops at its end", () => {
    const list = { tracks: ["a.mp3", "b.mp3"], loop: false };
    const at = (path, loop = false) => m.endSteps(new Map([["k", door({ path })]]), new Map([["k", { ...list, loop }]]), 20_000, new Map([["k", path]]));
    assert.deepEqual(at("a.mp3"), [{ key: "k", to: "b.mp3" }]);
    assert.deepEqual(at("b.mp3"), [{ key: "k", to: null }]);
    assert.deepEqual(at("b.mp3", true), [{ key: "k", to: "a.mp3" }]);
  });
  // The game master with two windows at the table (Atlas bug hunt 2026-12-03):
  // the one that did not play the scene knows no playlist and never stops it.
  test("only the window that played a scene moves it on at its end", () => {
    const states = new Map([["k", door({ path: "a.mp3" })]]);
    const lists = new Map([["k", { tracks: ["a.mp3", "b.mp3"], loop: false }]]);
    assert.deepEqual(m.endSteps(states, lists, 20_000, new Map([["k", "a.mp3"]])), [{ key: "k", to: "b.mp3" }]);
    assert.deepEqual(m.endSteps(states, new Map(), 20_000, new Map()), [], "the other window: nothing, never a stop");
    assert.deepEqual(m.endSteps(states, new Map(), 20_000, new Map([["k", "z.mp3"]])), [], "a track another window played since");
  });
  test("a scene's sound that cannot be played tells the table on the ambience channel and says it, in both languages", () => {
    const src = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
    assert.doesNotMatch(src, /failed: \(\) => undefined/, "the player's failure is not dropped");
    assert.match(src, /tableCannotPlay\(m\.revision, "ambience", table\.table, \{ board: h\.board, scene: h\.scene \}\)/);
    assert.match(src, /fail\(soundStrings\(LANG\)\.failed\)/);
    assert.match(src, /retryPlain\(el\) \|\| sourceCannotPlay/, "a source's second error is said");
    const words = readFileSync(new URL("../src/board/soundStrings.ts", import.meta.url), "utf8");
    assert.equal((words.match(/sourceFailed:/g) ?? []).length, 2, "pt and en");
  });
  test("a hidden window does not ask what it hears every two seconds, and asks again when shown (sound-web M3)", () => {
    const src = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
    const ask = src.slice(src.indexOf("async function askHeard"), src.indexOf("async function askHeard") + 400);
    assert.match(ask, /document\.hidden\) return;/);
    assert.match(src, /visibilitychange", \(\) => void \(document\.hidden \|\| askHeard\(\)\)/);
  });
});

describe("which window moves the table's music on at a track's end (Atlas bug hunt 2026-12-03)", () => {
  const at = (path, revision) => ({ path, revision });
  test("the window that asked for the track moves it on, once", () => {
    const w = new m.EndWatch();
    w.asking("a.mp3");
    w.heard(at("a.mp3", 4));
    assert.equal(w.moveOn(at("a.mp3", 4)), true);
    assert.equal(w.moveOn(at("a.mp3", 4)), false, "once");
    w.asking("b.mp3");
    w.heard(at("a.mp3", 4));
    w.heard(at("b.mp3", 5));
    assert.equal(w.moveOn(at("b.mp3", 5)), true, "the next one too");
  });
  test("another window of the game master, which knows no scene, never stops it", () => {
    const other = new m.EndWatch();
    other.heard(at("a.mp3", 4));
    assert.equal(other.moveOn(at("a.mp3", 4)), false);
  });
  test("a track another window played since is no longer this one's", () => {
    const w = new m.EndWatch();
    w.asking("a.mp3");
    w.heard(at("a.mp3", 4));
    w.heard(at("c.mp3", 6));
    assert.equal(w.moveOn(at("c.mp3", 6)), false);
  });
  test("another table, or the server's music begun again: the revision counted afresh", () => {
    const w = new m.EndWatch();
    w.asking("a.mp3");
    w.heard(at("a.mp3", 1));
    assert.equal(w.moveOn(at("a.mp3", 1)), true);
    w.reset();
    w.asking("a.mp3");
    w.heard(at("a.mp3", 1));
    assert.equal(w.moveOn(at("a.mp3", 1)), true, "after a table switch the same revision moves on again");
    w.heard(at("a.mp3", 3));
    assert.equal(w.moveOn(at("a.mp3", 3)), true);
    w.heard(null);
    w.asking("a.mp3");
    w.heard(at("a.mp3", 1));
    assert.equal(w.moveOn(at("a.mp3", 1)), true, "a revision that went back is a new track");
  });
  // run.ts with the watch, across a rejoin and between windows: soundRejoin.test.mjs.
  test("a track another window asked for is stopped once, and only once", () => {
    const w = new m.EndWatch();
    w.heard(at("a.mp3", 1));
    assert.equal(w.moveOn(at("a.mp3", 1)), false);
    assert.equal(w.unowned(at("a.mp3", 1)), true);
    assert.equal(w.unowned(at("a.mp3", 1)), false);
    w.asking("b.mp3");
    w.heard(at("b.mp3", 2));
    assert.equal(w.unowned(at("b.mp3", 2)), false, "its own track is moved on, never stopped as nobody's");
  });
});

// An iPhone's lock screen, a call or Siri leave the window's audio context
// suspended or interrupted; the music routed through it (player.ts `route`)
// still "plays", into nothing. Before 2026-12-03 only the dice's sound or the
// chime (dice3d/audio.ts `armAudio`, gated by their switches) woke it, and
// the table's gesture listener only when a play had been refused.
describe("a context the system put to sleep (Atlas bug hunt 2026-12-03)", () => {
  const src = readFileSync(new URL("../src/table/sound/run.ts", import.meta.url), "utf8");
  test("any gesture wakes it, whatever the dice's sound and the chime say", () => {
    assert.match(src, /if \(blocked \|\| shareWaiting \|\| sleeping\(audioContext\(\)\?\.state\)\) hearTable\(\);/);
    assert.match(src, /return state === "suspended" \|\| state === "interrupted";/);
  });
  test("its sleep is watched and said as Hear the table while the music plays", () => {
    assert.match(src, /c\.addEventListener\("statechange"/);
    assert.match(src, /const now = sleeping\(c\.state\) && \(tableAudible\(\) \|\| ambienceAudible\(\)\);/);
    assert.match(src, /blocked: blocked \|\| asleep/);
  });
  test("the player still routes the music through the shared context", () => {
    const player = readFileSync(new URL("../src/table/sound/player.ts", import.meta.url), "utf8");
    assert.match(player, /const node = routeMedia\(this\.el, ctx\);/);
  });
});

// A scene's track whose length nobody reported (review 2026-12-06): the game
// master's window reported it only for the scene it plays, so a playlist's
// second track, or an effect, played while he looked at another scene never
// ended. The window that asked for a track learns its length wherever it is.
describe("a scene's track length is learned by the window that asked for it, wherever it looks (review 2026-12-06)", () => {
  const door = (over = {}) => ({ revision: 3, path: "b.mp3", unseen: false, state: "playing", positionMs: 0, anchorMs: 10_000, master: 80, looping: false, durationMs: null, by: "", byId: "", unheard: [], cannot: [], ...over });
  test("the scenes this window played, playing, not looping, with no length; not the one its own player reads", () => {
    const states = new Map([
      ["A", door({ path: "a2.mp3" })],
      ["B", door({ path: "b.mp3" })],
      ["C", door({ path: "c.mp3", durationMs: 4000 })],
      ["D", door({ path: "d.mp3", looping: true })],
      ["E", door({ path: "e.mp3", state: "stopped" })],
      ["F", door({ path: "f.mp3" })],
    ]);
    const mine = new Map([["A", "a2.mp3"], ["B", "b.mp3"], ["C", "c.mp3"], ["D", "d.mp3"], ["E", "e.mp3"], ["F", "other.mp3"]]);
    assert.deepEqual(m.lengthsWanted(states, mine, "B"), [{ key: "A", path: "a2.mp3" }]);
    assert.deepEqual(m.lengthsWanted(states, mine, null).map((w) => w.key), ["A", "B"]);
    assert.deepEqual(m.lengthsWanted(states, new Map(), null), [], "another window of the game master: nothing");
  });
  test("ambience.ts probes those lengths each second and reports them as the scene's duration", () => {
    const src = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
    assert.match(src, /lengthsWanted\(states, mine, /);
    assert.match(src, /void changeAmbience\(at, "duration", ms\)/);
    assert.match(src, /function watchEnds\(\): void \{\n  if \(!runsAmbience\(\)\) return;\n  probeLengths\(\);/);
  });
});

// A track that does not load or decode in the window that runs the playlist
// (review 2026-12-06, decided 2026-12-06): skipped to the next with a notice
// naming the file; when every track failed, the list stops and says so.
describe("a playlist's track that cannot be played in the window that runs it (review 2026-12-06)", () => {
  const tracks = ["a.mp3", "b.ogg", "c.mp3"];
  test("the next track not failed yet; the end of a list that does not loop; all failed", () => {
    assert.deepEqual(m.afterFailure(tracks, false, "b.ogg", new Set(["b.ogg"])), { to: "c.mp3", all: false });
    assert.deepEqual(m.afterFailure(tracks, false, "c.mp3", new Set(["c.mp3"])), { to: null, all: false }, "the list's end: it ends");
    assert.deepEqual(m.afterFailure(tracks, true, "c.mp3", new Set(["c.mp3"])), { to: "a.mp3", all: false }, "a looping list wraps");
    assert.deepEqual(m.afterFailure(tracks, true, "c.mp3", new Set(["c.mp3", "a.mp3"])), { to: "b.ogg", all: false }, "a failed track is passed over");
    assert.deepEqual(m.afterFailure(tracks, true, "c.mp3", new Set(tracks)), { to: null, all: true }, "every track failed: no spinning");
    assert.deepEqual(m.afterFailure(tracks, false, "b.ogg", new Set(tracks)), { to: null, all: true });
    assert.deepEqual(m.afterFailure(["x.mp3"], true, "x.mp3", new Set(["x.mp3"])), { to: null, all: true });
    assert.deepEqual(m.afterFailure(tracks, false, "z.mp3", new Set(["z.mp3"])), { to: null, all: false }, "a track not of the list: nothing to walk");
  });
  test("the music and a scene's sound skip on a failure, only in the window that asked for the track, and say it in both languages", () => {
    const run = readFileSync(new URL("../src/table/sound/run.ts", import.meta.url), "utf8");
    assert.match(run, /skipFailed\(/);
    assert.match(run, /ends\.moveOn\(m\)/);
    const amb = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
    assert.match(amb, /afterFailure\(list\.tracks, list\.loop, /);
    const words = readFileSync(new URL("../src/table/sound/strings.ts", import.meta.url), "utf8");
    assert.equal((words.match(/skipped: \(name\) =>/g) ?? []).length, 2, "pt and en");
    assert.equal((words.match(/noneCouldPlay: "/g) ?? []).length, 2, "pt and en");
  });
});

// The person's own volume, mute and Follow are kept on this device
// (localStorage), but each window read them once, when it loaded: a mute in
// the laptop's window left the TV's window of the same app playing (review
// 2026-12-06). Which of two windows sounds is not decided; the shared
// setting reaching every window is a plain defect.
describe("the person's own sound settings reach every window of the device (review 2026-12-06)", () => {
  test("run.ts reads them again when another window writes them, and plays by them at once", () => {
    const src = readFileSync(new URL("../src/table/sound/run.ts", import.meta.url), "utf8");
    assert.match(src, /addEventListener\("storage", \(e\) => \{\n\s+if \(e\.key !== KEY && e\.key !== null\) return;\n\s+own = readOwn\(\);\n\s+changed\(\);/);
  });
});

// A scene's ambience or a positional source refused by the engine before
// the person's first touch (autoplay), or a context put to sleep while only
// they played, was silent with nothing on screen (review 2026-12-06): the
// same "Hear the table" the music gets now shows.
describe("a scene's sound waiting for a gesture asks for it as the music does (review 2026-12-06)", () => {
  const run = readFileSync(new URL("../src/table/sound/run.ts", import.meta.url), "utf8");
  const amb = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
  test("ambience.ts tells run.ts when its sound waits, and when it plays again", () => {
    assert.match(amb, /function setBlocked\(on: boolean\): void \{\n\s+blocked = on;\n\s+setAmbienceWaiting\(on\);/);
    assert.doesNotMatch(amb, /blocked = true\)/, "every refusal goes through setBlocked");
    assert.match(amb, /blocked: \(\) => setBlocked\(true\)/);
    assert.match(amb, /\.play\(\)\.catch\(\(e: unknown\) => void \(refused\(e\) && setBlocked\(true\)\)\)/);
    assert.match(amb, /watchAmbienceAudible\(/);
  });
  test("the Music tab and the strip show Hear the table for it; a sleeping context counts it", () => {
    assert.match(run, /ambienceWaiting/);
    assert.match(run, /const now = sleeping\(c\.state\) && \(tableAudible\(\) \|\| ambienceAudible\(\)\);/);
    const tab = readFileSync(new URL("../src/table/sound/tab.ts", import.meta.url), "utf8");
    assert.match(tab, /\|\| shareWaiting \|\| ambienceWaiting\) lines\.push\(this\.hear\)/);
    const mini = readFileSync(new URL("../src/table/sound/mini.ts", import.meta.url), "utf8");
    assert.match(mini, /const show = soundOn\(\) && \(track \|\| !!live \|\| ambienceWaiting \|\|/);
    // In a window that does not sound the table (here.ts), Sound here stands in for it.
    assert.match(mini, /this\.hear\.hidden = elsewhere \|\| !\(\(track && blocked && !!m\?\.path\) \|\| shareWaiting \|\| ambienceWaiting\);/);
  });
});

// A positional loop made before the window's audio context exists (an
// iPhone before its first tap) is given its gain through `el.volume`, which
// iOS ignores; the first tap made the context and replayed the loops but
// never routed them, so they played at full volume until something else
// re-ran `loopsFor` (review 2026-12-06). The loops are routed, and their
// gain set, once the context runs.
describe("a scene's loops made before the first tap get their gain once the context runs (review 2026-12-06)", () => {
  const amb = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
  test("loopsFor routes only with a running context; the context's start runs it again", () => {
    assert.match(amb, /l\.node \?\?= ctx \? routeMedia\(l\.el, ctx\) : null;/);
    const own = readFileSync(new URL("../src/dice3d/ownOutput.ts", import.meta.url), "utf8");
    assert.match(own, /if \(ctx\.state !== "running"\) return null;/, "a context not running yet routes nothing");
    assert.match(amb, /whenContext\(\(c\) => \{\n\s+changed\(\);\n\s+c\.addEventListener\("statechange", \(\) => void \(c\.state === "running" && changed\(\)\)\);/);
  });
});

// Two boards open side by side (split view), both run by this window: closing
// one cleared what the whole window heard, and the other's positional loops
// stopped until its view moved (review 2026-12-06).
describe("what the window hears, with several boards working it out (review 2026-12-06)", () => {
  test("the last board to tell wins; one closing leaves the other's", () => {
    const o = new m.HeardOwners();
    const a = {};
    const b = {};
    assert.deepEqual(o.set(a, ["river"]), ["river"]);
    assert.deepEqual(o.set(b, ["fire"]), ["fire"], "the last to tell");
    assert.deepEqual(o.set(b, null), ["river"], "b closed: a's stays heard");
    assert.deepEqual(o.set(a, ["river", "wind"]), ["river", "wind"]);
    assert.equal(o.set(a, null), null, "none left: a player's window asks the server");
    assert.equal(o.set(a, null), null, "closing twice is harmless");
  });
  test("each board names itself to the window's hearing", () => {
    const amb = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
    assert.match(amb, /export function setHeardHere\(owner: object, list: readonly \{ path: string; gain: number \}\[\] \| null\): void \{\n\s+const now = owners\.set\(owner, list\);/);
    const use = readFileSync(new URL("../src/board/useSounds.tsx", import.meta.url), "utf8");
    assert.match(use, /setHeardHere\(me, s \?/);
    assert.match(use, /setHeardHere\(me, null\)/);
  });
});
