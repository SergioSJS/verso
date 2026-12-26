// A reader (the server says `read_only: true` with an epoch) stays in the
// room across reconnections and sends nothing; its one-shot visit leaves the
// room it was put in (night review 2026-10-30, I1, I2, M5).

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import * as Y from "yjs";

const stub = {
  name: "stub",
  setup(build) {
    build.onResolve({ filter: /^@tauri-apps\/api\/(core|event|webviewWindow)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
      contents:
        a.path === "@tauri-apps/api/core"
          ? "export const invoke = (cmd, args) => globalThis.__invoke(cmd, args); export const convertFileSrc = (p) => p; export const isTauri = () => false; export const addPluginListener = async () => ({}); export class Channel {}"
          : a.path === "@tauri-apps/api/event"
            ? "export const listen = async () => () => {}; export const emit = async () => {};"
            : "export const getCurrentWebviewWindow = () => ({ label: 'w' });",
      loader: "js",
      resolveDir: process.cwd(),
    }));
  },
};
await esbuild.build({
  stdin: { contents: 'export * from "./src/collab";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  external: ["yjs"],
  plugins: [stub],
  outfile: "test/.bundles/readerRejoin.test-bundle.mjs",
  logLevel: "error",
});
const target = new EventTarget();
globalThis.window = globalThis;
globalThis.addEventListener = target.addEventListener.bind(target);
globalThis.dispatchEvent = target.dispatchEvent.bind(target);
globalThis.document ??= { documentElement: { lang: "pt-BR", style: {} }, getElementById: () => null, querySelector: () => null, createElement: () => ({ style: {}, classList: { add() {}, toggle() {} }, append() {}, setAttribute() {} }) };
globalThis.navigator ??= { userAgent: "node" };
const c = await import("./.bundles/readerRejoin.test-bundle.mjs");

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};
const b64 = (u) => Buffer.from(u).toString("base64");
const state = (text) => {
  const d = new Y.Doc();
  d.getText("verso").insert(0, text);
  return b64(Y.encodeStateAsUpdate(d));
};

let calls;
let epoch;
let readOnly;
beforeEach(() => {
  calls = [];
  epoch = "e1";
  readOnly = true;
  globalThis.__invoke = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === "capabilities") return { can: ["collab"], host: "server" };
    if (cmd === "collab_join") return { read_only: readOnly, epoch, kind: "text", update: state("um\n"), revision: "r", rolls: [], user: "Ana" };
    // The server refuses a reader's update before looking at it.
    if (cmd === "collab_update" && readOnly) throw { kind: "refused", message: "refused" };
    return null;
  };
});

function handlers(log) {
  return { saved() {}, conflict() {}, remote() {}, closed: (why) => log.push(`closed:${why ?? ""}`) };
}

test("a reader rejoining the same room pushes nothing and is not thrown out", async () => {
  const log = [];
  const s = await c.joinCollab("a.md", handlers(log));
  assert.ok(s?.reader);
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.equal(calls.filter((x) => x === "collab_update").length, 0, "a reader never sends");
  assert.deepEqual(log, [], "no closed, no false 'could not be kept'");
  assert.ok(s.live && s.open);
  s.leave();
});

test("a reader whose document took the disk's text is remade from the room, nothing pushed", async () => {
  const log = [];
  const s = await c.joinCollab("b.md", handlers(log));
  // What yCollab does for a `fromDisk` change outside a live room.
  s.doc.getText("verso").insert(0, "DISK");
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.equal(calls.filter((x) => x === "collab_update").length, 0, "the disk's text never goes to the room");
  assert.deepEqual(log, ["closed:"], "the editor is remade, with no 'lost' line");
});

test("a writer still sends its state on a rejoin (control)", async () => {
  readOnly = false;
  const log = [];
  const s = await c.joinCollab("w.md", handlers(log));
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.equal(calls.filter((x) => x === "collab_update").length, 1);
  s.leave();
});

test("a reader's visit leaves the room it was put in", async () => {
  const v = await c.roomSide.visit("v.md");
  assert.equal(v, null);
  assert.equal(calls.filter((x) => x === "collab_leave").length, 1, "left");
});

test("a visit to a file in no room (mixed line ends) has nothing to leave", async () => {
  epoch = "";
  const v = await c.roomSide.visit("m.md");
  assert.equal(v, null);
  assert.equal(calls.filter((x) => x === "collab_leave").length, 0);
});

test("a writer's visit still works and leaves once", async () => {
  readOnly = false;
  const v = await c.roomSide.visit("x.md");
  assert.ok(v);
  assert.equal(v.text(), "um\n");
  await v.leave();
  assert.equal(calls.filter((x) => x === "collab_leave").length, 1);
});

// A server that restarted makes the room again from the file (the review of
// 2026-12-22: what a player typed meanwhile was read over and gone).
test("typed while the server restarted: it goes over the file as the old room left it", async () => {
  readOnly = false;
  const log = [];
  const hs = { ...handlers(log), closed: (why, held) => log.push([why, held?.base]) };
  // Nothing written since it joined.
  const s = await c.joinCollab("r1.md", hs);
  s.doc.getText("verso").insert(0, "zero ");
  epoch = "e2";
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.deepEqual(log, [["typed", "um\n"]]);
  // The room refused the first update for holding this window no more: the
  // same answer, never "the server refused a change".
  log.length = 0;
  epoch = "e1";
  const plain = globalThis.__invoke;
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") throw { kind: "refused", message: "join the note first" };
    return plain(cmd, args);
  };
  const s2 = await c.joinCollab("r2.md", hs);
  epoch = "e2";
  s2.doc.getText("verso").insert(0, "zero ");
  await settle();
  assert.deepEqual(log, [["typed", "um\n"]]);
});

// The play test of 2026-12-22: a player typing across a restart had seven
// words twice in her sheet and one lost.
test("the room gone as the link comes back is asked for by two at once: it closes once", async () => {
  readOnly = false;
  const log = [];
  const hs = { ...handlers(log), closed: (why, held) => log.push([why, held?.base]) };
  const plain = globalThis.__invoke;
  const s = await c.joinCollab("r4.md", hs);
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") throw { kind: "refused", message: "join the note first" };
    // The answers take their time: the edit's asking goes first.
    if (cmd === "collab_join") for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    return plain(cmd, args);
  };
  epoch = "e2";
  s.doc.getText("verso").insert(0, "zero ");
  for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.ok(calls.filter((x) => x === "collab_join").length >= 3, "both asked for the room");
  assert.deepEqual(log, [["typed", "um\n"]]);
});

test("the file stopped in the middle of the words being typed: they go over it, no copy", async () => {
  readOnly = false;
  const log = [];
  const hs = { ...handlers(log), closed: (why, held) => log.push([why, held?.base]) };
  const plain = globalThis.__invoke;
  const s = await c.joinCollab("r5.md", hs);
  const t = s.doc.getText("verso");
  t.insert(3, "p1 p2");
  await settle();
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") throw { kind: "unavailable", message: "" };
    if (cmd === "collab_join") return { read_only: false, epoch: "e7", kind: "text", update: state("um\np1"), revision: "r7", rolls: [], user: "Ana" };
    return plain(cmd, args);
  };
  t.insert(8, " p3");
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.deepEqual(log, [["typed", "um\np1"]]);
});

test("typed while the server restarted, the file changed meanwhile elsewhere: it goes over the change", async () => {
  readOnly = false;
  const log = [];
  const hs = { ...handlers(log), closed: (why, held) => log.push([why, held?.base]) };
  const s = await c.joinCollab("r8.md", hs);
  s.doc.getText("verso").insert(0, "zero ");
  await settle();
  // Taken by the room, which wrote nothing before it went; then more.
  globalThis.__down = true;
  const plain = globalThis.__invoke;
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") throw { kind: "unavailable", message: "" };
    if (cmd === "collab_join") return { read_only: false, epoch: "e8", kind: "text", update: state("zero um\noutro\n"), revision: "r8", rolls: [], user: "Ana" };
    return plain(cmd, args);
  };
  s.doc.getText("verso").insert(0, "mais ");
  // The update given up on its way, long before the link is back: what it
  // held is still what the room never had.
  await settle();
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.deepEqual(log, [["typed", "zero um\n"]]);
});

test("typed while the server restarted, the same words changed meanwhile: what the old room had is said with it", async () => {
  readOnly = false;
  const log = [];
  const hs = { ...handlers(log), closed: (why, held) => log.push([why, held?.base]) };
  const s = await c.joinCollab("r3.md", hs);
  s.doc.getText("verso").insert(0, "zero ");
  await settle();
  // Taken by the room, which wrote nothing before it went; then more.
  globalThis.__down = true;
  const plain = globalThis.__invoke;
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") throw { kind: "unavailable", message: "" };
    if (cmd === "collab_join") return { read_only: false, epoch: "e9", kind: "text", update: state("outro\n"), revision: "r9", rolls: [], user: "Ana" };
    return plain(cmd, args);
  };
  s.doc.getText("verso").delete(0, 5);
  s.doc.getText("verso").insert(0, "mais ");
  // The update given up on its way, long before the link is back: what it
  // held is still what the room never had.
  await settle();
  dispatchEvent(new CustomEvent("verso:reconnected"));
  await settle();
  assert.deepEqual(log, [["lost", "zero um\n"]]);
});
