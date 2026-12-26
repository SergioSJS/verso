// A board in a server window while its link is down (decided 2026-12-06):
// its room is out of reach from the drop (`server-gone`, a connection lost or
// a try that found the server out of reach) until the rejoin takes the window
// back, and the board reads only meanwhile; back in the same room it is
// editable again by itself. A synced folder's board goes local instead and is
// never down; a board with no room (this computer's folder) is not touched. A
// room come back another says the last moments' edits may be lost only when
// something the room held had not been written (`waiting`): before, a board
// said so after every restart, the new room holding no element yet.
// collab.ts and boardRoom.ts are the real ones; leaves/boardDown.ts too.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";

const stub = {
  name: "stub",
  setup(build) {
    build.onResolve({ filter: /^@tauri-apps\/api\/(core|event|webviewWindow)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    // The leaf's module, for its pure rules: what it reaches of the window, played.
    const leafStubs = {
      "../opening": "export const opening = {};",
      "../dom": "export const h = () => ({ setAttribute() {}, classList: { add() {}, remove() {} } }); export const ui = { status: {} };",
      "./conflict": "export const fileMade = async () => {}; export const typedCopy = async () => 'same';",
      "../strings": "export const t = {};",
      "../platform": "export const MAC = true;",
      "./text": "import { Annotation } from '@codemirror/state'; export const fromDisk = Annotation.define();",
    };
    build.onResolve({ filter: /.*/ }, (a) => (/leaves\/boardDown\.ts$/.test(a.importer) && leafStubs[a.path] ? { path: a.path, namespace: "leaf" } : undefined));
    build.onLoad({ filter: /.*/, namespace: "leaf" }, (a) => ({ contents: leafStubs[a.path], loader: "js", resolveDir: process.cwd() }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
      contents:
        a.path === "@tauri-apps/api/core"
          ? "export const invoke = (cmd, args) => globalThis.__invoke(cmd, args); export const convertFileSrc = (p) => p; export const isTauri = () => false; export const addPluginListener = async () => ({}); export class Channel {}"
          : a.path === "@tauri-apps/api/event"
            ? "export const listen = async (name, cb) => { (globalThis.__heard[name] ??= []).push(cb); return () => {}; }; export const emit = async () => {};"
            : "export const getCurrentWebviewWindow = () => ({ label: 'w' });",
      loader: "js",
      resolveDir: process.cwd(),
    }));
  },
};
globalThis.__heard = {};
await esbuild.build({
  stdin: { contents: 'export * from "./src/boardRoom"; export * from "./src/collab"; export { boardReadsOnly, editKey } from "./src/leaves/boardDown"; export { liveLine } from "./src/coeditWords";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  external: ["yjs", "y-protocols/awareness", "@codemirror/state"],
  plugins: [stub],
  outfile: "test/.bundles/boardDown.test-bundle.mjs",
  logLevel: "error",
});
const target = new EventTarget();
globalThis.window = globalThis;
globalThis.addEventListener = target.addEventListener.bind(target);
globalThis.dispatchEvent = target.dispatchEvent.bind(target);
globalThis.document ??= { documentElement: { lang: "en", style: {} }, getElementById: () => null, querySelector: () => null };
globalThis.navigator ??= { userAgent: "node", platform: "MacIntel" };
const c = await import("./.bundles/boardDown.test-bundle.mjs");

const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};
const b64 = (u) => Buffer.from(u).toString("base64");
const rect = (id) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, version: 2, versionNonce: 5, isDeleted: false });

/** A board's room as the server holds it: one element drawn, every edit
 *  written (`saved` is the count of edits), or none drawn yet (a room made
 *  again from the file). */
function roomState({ drawn, shadow = false }) {
  const d = new Y.Doc();
  const meta = d.getMap("meta");
  if (shadow) meta.set("shadow", true);
  meta.set("base", '{"nodes":[],"edges":[]}');
  if (drawn) {
    const e = rect("r1");
    d.getMap("elements").set(`r1\n${e.version}\n${e.versionNonce}`, JSON.stringify(e));
    meta.set("seeded", true);
    meta.set("edit:7", 1);
    meta.set("saved", "edit:7=1;");
  }
  return b64(Y.encodeStateAsUpdate(d));
}

/** What the side answers: `host` "server" (a server window) or "desktop" (a
 *  synced folder); the room's epoch and state; the link up or down. */
let side;
let calls;
const OLD = "the server runs Verso 0.9.0-beta.4, which would show its players what a scene hides: update the server";
beforeEach(() => {
  side = { host: "server", epoch: "e1", state: roomState({ drawn: true }), up: true };
  calls = [];
  c.forgetCapabilities();
  globalThis.__invoke = async (cmd) => {
    calls.push(cmd);
    if (cmd === "capabilities") return { can: ["collab"], host: side.host };
    if (cmd === "collab_join") {
      if (!side.up) throw { kind: "unavailable", message: "offline" };
      if (side.sceneHere) throw { kind: "unavailable", message: OLD };
      return { kind: "board", epoch: side.epoch, update: side.state, revision: "r", rolls: [], user: "Mestre" };
    }
    if (cmd === "collab_update" && !side.up) throw { kind: "unavailable", message: "offline" };
    if (cmd === "collab_update" && side.old) throw { kind: "refused", message: OLD };
    return null;
  };
});

const gone = (what) => {
  for (const cb of globalThis.__heard["server-gone"] ?? []) cb({ payload: { url: "https://mesa", what, address: null, reason: null } });
};

function handlers(log) {
  return { saved() {}, conflict() {}, remote() {}, closed: (why) => log.push(`closed:${why ?? ""}`) };
}

async function join(path, log) {
  const s = await c.joinBoard(path, handlers(log), true);
  assert.ok(s, "joined");
  const news = [];
  s.watchDown((n) => news.push(n));
  return { s, news };
}

test("a server window's board: down at the drop, read-only, and editable again back in the same room", async () => {
  const log = [];
  const { s, news } = await join("Mesa.canvas", log);
  assert.equal(s.down, false);
  assert.equal(c.boardReadsOnly(true, s), false, "in the room, the game master edits");
  side.up = false;
  gone("connection");
  assert.equal(s.down, true, "the drop puts the room out of reach");
  assert.equal(c.boardReadsOnly(true, s), true, "and the board reads only");
  s.downTried();
  assert.deepEqual(news, ["down", "tried"], "an edit tried meanwhile is told, never silent");
  // Another try that finds the server out of reach changes nothing.
  gone("unreachable");
  assert.deepEqual(news, ["down", "tried"]);
  side.up = true;
  dispatchEvent(new Event("verso:reconnected"));
  await settle();
  assert.equal(s.down, false, "back in the same room");
  assert.equal(c.boardReadsOnly(true, s), false, "editable again by itself");
  assert.deepEqual(news, ["down", "tried", "up"]);
  assert.deepEqual(log, [], "nothing closed, nothing said lost");
  s.leave();
});

test("an end that is not a drop (a session, a folder, a closed table) is no link down", async () => {
  const { s, news } = await join("Fim.canvas", []);
  for (const what of ["session", "folder", "closed", "version", "seat", "moved"]) gone(what);
  assert.equal(s.down, false);
  assert.deepEqual(news, []);
  s.downTried();
  assert.deepEqual(news, [], "nothing tried is said while the room is in reach");
  s.leave();
});

test("a synced folder's board goes local instead, never down; a board with no room is not touched", async () => {
  side.host = "desktop";
  const { s, news } = await join("Sync.canvas", []);
  assert.equal(s.synced, true);
  gone("connection");
  assert.equal(s.down, false);
  assert.deepEqual(news, []);
  assert.equal(c.boardReadsOnly(true, s), false);
  // This computer's folder: no room at all.
  assert.equal(c.boardReadsOnly(true, null), false);
  assert.equal(c.boardReadsOnly(false, null), true, "one who only reads the folder, as before");
  s.leave();
});

test("a room come back another with every edit written reads the board anew and says nothing was lost", async () => {
  const log = [];
  const { s } = await join("Nova.canvas", log);
  side.up = false;
  gone("connection");
  side.up = true;
  side.epoch = "e2";
  side.state = roomState({ drawn: false });
  dispatchEvent(new Event("verso:reconnected"));
  await settle();
  assert.deepEqual(log, ["closed:"], "read anew, with no line of a loss");
});

test("a room come back another while an edit of the last moments was never written: said", async () => {
  const log = [];
  const { s } = await join("Perdida.canvas", log);
  side.up = false;
  // An edit of the instant before the window knew: it goes, and the link takes it nowhere.
  s.doc.transact(() => {
    s.entries.set(`r2\n1\n9`, JSON.stringify({ ...rect("r2"), version: 1, versionNonce: 9 }));
    s.meta.set(`edit:${s.doc.clientID}`, 1);
  }, "board");
  await settle();
  gone("connection");
  side.up = true;
  side.epoch = "e2";
  side.state = roomState({ drawn: false });
  dispatchEvent(new Event("verso:reconnected"));
  await settle();
  assert.deepEqual(log, ["closed:lost"]);
});

test("the link gone, nobody is said to have left, and the line says so; back, they are named until heard again", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  const log = [];
  let painted = 0;
  const s = await c.joinBoard("Mesa.canvas", { ...handlers(log), presence: () => void painted++ }, true);
  const ana = new Awareness(new Y.Doc());
  ana.setLocalState({ user: { name: "Ana" } });
  s.applyAwareness(b64(encodeAwarenessUpdate(ana, [ana.clientID])));
  assert.deepEqual(s.others(), ["Ana"]);
  // Her presence lapses, no leave heard: this window's own link may be the
  // dead one, so she is named a while yet.
  removeAwarenessStates(s.awareness, [ana.clientID], "timeout");
  ctx.mock.timers.tick(10_000);
  assert.deepEqual(s.others(), ["Ana"], "said to have left by a window that hears nothing");
  painted = 0;
  side.up = false;
  gone("connection");
  assert.equal(painted, 1, "the line is painted again");
  ctx.mock.timers.tick(120_000);
  assert.deepEqual(s.others(), ["Ana"], "said to have left while out of reach");
  assert.equal(c.liveLine({ kind: "down" }, "pt-BR"), "sem conexão");
  // Back: her window renews its presence within 15 s.
  s.setDown(false);
  ctx.mock.timers.tick(15_000);
  assert.deepEqual(s.others(), ["Ana"]);
  // Not heard of again: she left meanwhile.
  ctx.mock.timers.tick(6_000);
  assert.deepEqual(s.others(), []);
  s.leave();
  ana.destroy();
});

test("the keys that change a board are told from those that do not", () => {
  const k = (key, mods = {}) => ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });
  assert.equal(c.editKey(k("z", { metaKey: true }), true), true, "⌘Z");
  assert.equal(c.editKey(k("z", { metaKey: true, shiftKey: true }), true), true, "⇧⌘Z");
  assert.equal(c.editKey(k("y", { ctrlKey: true }), false), true, "Ctrl+Y off a Mac");
  assert.equal(c.editKey(k("Delete")), true);
  assert.equal(c.editKey(k("Backspace")), true);
  assert.equal(c.editKey(k("d", { metaKey: true }), true), true, "⌘D duplicates");
  assert.equal(c.editKey(k("c", { metaKey: true }), true), false, "a copy changes nothing");
  assert.equal(c.editKey(k("ArrowLeft")), false, "a move is judged where it is made");
  assert.equal(c.editKey(k("f", { metaKey: true }), true), false, "a search reads");
});

test("whoever joins is told to the others at once, and told again after a refused edit has the window join anew (2026-12-22)", async () => {
  // Live at a table: a player's move into a wall was refused, and the others
  // read "Bia saiu do board" until her pointer moved again.
  side.state = roomState({ drawn: true, shadow: true });
  const said = [];
  const answer = globalThis.__invoke;
  let refuse = false;
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_awareness") said.push(args.update);
    if (cmd === "collab_update" && refuse) {
      refuse = false;
      throw { kind: "refused", message: "blocked: the token cannot go there" };
    }
    return answer(cmd, args);
  };
  /** Who the others see, from what this window told. */
  const others = new Awareness(new Y.Doc());
  const seen = () => {
    for (const u of said.splice(0)) applyAwarenessUpdate(others, Buffer.from(u, "base64"), "remote");
    return [...others.getStates().entries()].filter(([, s]) => s.user).map(([id, s]) => [id, s.user.name]);
  };
  const beat = () => new Promise((r) => setTimeout(r, 160));
  const { s } = await join("Presente.canvas", []);
  await beat();
  assert.deepEqual(seen(), [[s.doc.clientID, "Mestre"]], "sitting still, yet in the room");
  // Someone joins after her: she is told again, for the newcomer, and once.
  const late = new Awareness(new Y.Doc());
  late.setLocalStateField("user", { name: "Ana" });
  s.applyAwareness(b64(encodeAwarenessUpdate(late, [late.clientID])));
  await beat();
  assert.equal(said.length, 1, "the newcomer hears who was here");
  s.applyAwareness(b64(encodeAwarenessUpdate(late, [late.clientID])));
  await beat();
  assert.equal(said.length, 1, "one already known is no newcomer");
  late.destroy();
  const was = s.doc.clientID;
  refuse = true;
  s.doc.transact(() => s.entries.set("r3\n1\n9", JSON.stringify({ ...rect("r3"), version: 1, versionNonce: 9 })));
  await settle();
  await beat();
  assert.notEqual(s.doc.clientID, was, "a new document of the room's state");
  assert.deepEqual(seen(), [[s.doc.clientID, "Mestre"]], "here once, under its new name only");
  others.destroy();
  s.leave();
});

// The review of the upgrade's fixes, 2026-12-24: a game master who made a
// scene on a live board, his server still of the release before, had the
// board read again from it, the scene gone with all he drew beside it.
test("a scene an old server may not have: a synced folder's board keeps it, local, and asks for the room again; a server window's says why", async () => {
  const timers = globalThis.setTimeout;
  const waits = [];
  let save;
  const draw = (s) => s.doc.getMap("elements").set("s1", JSON.stringify({ ...rect("s1"), customData: { canvas: { verso: { scene: {} } } } }));
  const joinToo = async (path, log) => {
    const s = await c.joinBoard(path, { ...handlers(log), local: (why) => log.push(`local:${why}`), refused: (why) => log.push(`refused:${why === OLD}`), settle: () => new Promise((done) => (save = done)) }, true);
    assert.ok(s, "joined");
    return s;
  };
  side.host = "desktop";
  side.old = true;
  const synced = (on) => dispatchEvent(new CustomEvent("verso:sync-state", { detail: { on, live: on, state: "synced", role: "owner" } }));
  synced(true);
  await settle();
  const log = [];
  const s = await joinToo("Cena.canvas", log);
  calls.length = 0;
  globalThis.setTimeout = (f, ms, ...a) => {
    if (ms >= 1500) waits.push(f);
    return timers(f, ms >= 1500 ? 2 ** 30 : ms, ...a);
  };
  try {
    draw(s);
    await settle();
    assert.deepEqual(log, ["refused:true", "local:old"], "said, and local: never closed");
    assert.equal(s.open && !s.live, true);
    assert.ok(s.doc.getMap("elements").has("s1"), "the scene is still on the board");
    assert.ok(calls.includes("collab_leave"), "out of the room on the server too");
    assert.equal(c.liveLine({ kind: "local", why: s.why }, "pt-BR"), "local — servidor antigo");
    // What is drawn meanwhile stays here, and is not sent.
    calls.length = 0;
    s.doc.getMap("elements").set("s2", JSON.stringify(rect("s2")));
    await settle();
    assert.equal(calls.includes("collab_update"), false);
  } finally {
    globalThis.setTimeout = timers;
  }
  assert.equal(waits.length > 0, true, "the room is asked for again");
  // The rehearsal of 2026-12-25: the first wait over before the board was
  // saved here, the old room, which knows no scene, took the tab back in.
  calls.length = 0;
  const joins = () => calls.filter((x) => x === "collab_join").length;
  waits.shift()();
  await settle();
  assert.equal(joins(), 0, "not before the board is saved here");
  globalThis.setTimeout = (f, ms, ...a) => {
    if (ms >= 1500) waits.push(f);
    return timers(f, ms >= 1500 ? 2 ** 30 : ms, ...a);
  };
  try {
    save(false);
    await settle();
    assert.equal(joins(), 0, "nor when it could not be");
    assert.equal(waits.length, 1, "asked again later");
    waits.shift()();
    await settle();
    // Saved: the app, which reads the scene in the file, refuses the room.
    side.sceneHere = true;
    save(true);
    await settle();
    assert.equal(joins(), 1);
    assert.equal(s.why, "old");
    assert.equal(s.live, false);
    // The link drops too: that is what is said, and the board is still
    // saved here before the room is asked for.
    s.goLocal("offline");
    void s.rejoin();
    await settle();
    assert.equal(joins(), 1, "the reason said last does not hide the scene kept");
    save(true);
    await settle();
    assert.equal(joins(), 2);
  } finally {
    globalThis.setTimeout = timers;
    side.sceneHere = false;
    s.leave();
    synced(false);
    await settle();
  }

  side.host = "server";
  c.forgetCapabilities();
  const said = [];
  const w = await joinToo("Janela.canvas", said);
  draw(w);
  await settle();
  assert.deepEqual(said, ["refused:true", "closed:rejected"], "the server's own file: read again, with the reason said");
});
