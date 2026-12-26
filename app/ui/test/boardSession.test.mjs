// A board's session (boardRoom.ts) with the room played here and the
// board played by a pane that does what Excalidraw does when it is handed
// elements: it puts them in order by their fractional index and, where two
// share a place, gives one a new index — a new version of it, with a new
// nonce, made in place on the object it was handed (`syncInvalidIndices`).
// Every window does that to the same element, each with its own nonce;
// the versions must go to the room, and the windows settle on one (seen on
// macOS, 2026-10-13: each window drew two elements one version ahead of
// the room, never sent, for good).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import * as Y from "yjs";

/** The host's contract, played here: a room that relays. */
const stub = {
  name: "stub",
  setup(build) {
    build.onResolve({ filter: /^@tauri-apps\/api\/(core|event|webviewWindow)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
      contents:
        a.path === "@tauri-apps/api/core"
          ? "export const invoke = (cmd, args) => globalThis.__invoke(cmd, args);"
          : a.path === "@tauri-apps/api/event"
            ? "export const listen = async () => () => {}; export const emit = async () => {};"
            : "export const getCurrentWebviewWindow = () => ({ label: 'w' });",
      loader: "js",
    }));
  },
};
await esbuild.build({
  stdin: { contents: 'export * from "./src/boardRoom"; export * from "./src/collab"; export * from "./src/board/roomModel";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  external: ["yjs"],
  plugins: [stub],
  outfile: "test/.bundles/boardSession.test-bundle.mjs",
  logLevel: "error",
});
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.document ??= { documentElement: { lang: "pt-BR", style: {} }, getElementById: () => null };
const b = await import("./.bundles/boardSession.test-bundle.mjs");

const b64 = (u) => Buffer.from(u).toString("base64");

/** The room: its document, and what it relays to each session, late. */
function room() {
  const doc = new Y.Doc();
  doc.getMap("meta").set("base", '{"nodes":[],"edges":[]}');
  const sessions = [];
  const queue = [];
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") {
      api.sent++;
      Y.applyUpdate(doc, Buffer.from(args.update, "base64"));
      for (const s of sessions) if (s !== current) queue.push([s, args.update]);
    }
    return null;
  };
  let current = null;
  const api = {
    doc,
    join(n) {
      const s = new b.BoardSession(`Mesa.canvas`, { update: b64(Y.encodeStateAsUpdate(doc)), revision: "r1", user: "Ana", epoch: "e1" }, { saved() {}, conflict() {}, closed() {}, remote() {} });
      s.n = n;
      sessions.push(s);
      return s;
    },
    /** `s` acts: what it sends is relayed as from it. */
    as(s, act) {
      current = s;
      act();
      current = null;
    },
    /** What is relayed so far reaches its session, at once, in this task. */
    deliverNow() {
      while (queue.length) {
        const [s, u] = queue.shift();
        s.applyRemote(u);
      }
    },
    /** Everything relayed reaches its session. */
    sent: 0,
    async deliver() {
      // The sessions' beats (`PUSH_EVERY`), as from each.
      const beat = async () => {
        for (const s of sessions) {
          current = s;
          s.push();
          current = null;
        }
        await new Promise((r) => setTimeout(r, 0));
      };
      await beat();
      // At most so many at a time: two boards answering each other for
      // ever show as a count that keeps growing, not as a hang.
      for (let n = 0; queue.length && n < 50; n++) {
        const [s, u] = queue.shift();
        s.applyRemote(u);
        await beat();
      }
    },
  };
  return api;
}

/** A board, as Excalidraw keeps one: handed elements, it orders them and
 *  gives a new index — a new version, in place — to one that shares its
 *  place with the one before. */
function pane(session, r, layOut = null, layOutTimes = Infinity) {
  let laidOut = 0;
  const p = {
    scene: [],
    /** What the person has in the hand (a drag): kept as it is drawn. */
    held: new Set(),
    apply(remote, _background, gone) {
      const merged = b.mergeScene(p.scene, remote, p.held, (e) => session.mine(e), gone);
      let prev = "";
      for (const e of merged) {
        if (e.isDeleted) continue;
        if (e.index <= prev) {
          e.index = `${prev}V`;
          e.version += 1;
          e.versionNonce = Math.floor(Math.random() * 2 ** 31);
        }
        prev = e.index;
        // An engine of its own: a text laid out its way, a new version.
        if (layOut && e.type === "text" && e.width !== layOut && laidOut++ < layOutTimes) {
          e.width = layOut;
          e.version += 1;
          e.versionNonce = Math.floor(Math.random() * 2 ** 31);
        }
      }
      p.scene = merged;
      const now = new Map(merged.map((e) => [e.id, e]));
      // The board changed: it tells its room, as onChange does; what it
      // changed goes out on the session's own beat.
      session.scene(p.scene, "transparent", false);
      // Taken: the room's version, or a copy of it with its index repaired.
      const took = remote.filter((e) => now.get(e.id) === e || (now.get(e.id)?.version === e.version && now.get(e.id)?.versionNonce === e.versionNonce)).map((e) => e.id);
      for (const id of gone?.keys() ?? []) if (now.get(id)?.isDeleted ?? true) took.push(id);
      return took;
    },
    people() {},
  };
  session.attach(p, []);
  return p;
}

const el = (id, index, nonce) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, isDeleted: false, version: 1, versionNonce: nonce, index, groupIds: [], frameId: null });

test("two elements in one place: every window draws them repaired alike, at the room's versions, and nothing is sent for it", async () => {
  const r = room();
  const sessions = [0, 1, 2, 3].map((n) => r.join(n));
  // Three windows draw the board; a fourth changes it with no board of its
  // own (a text face's edit, a rename's rewrite).
  const panes = sessions.slice(0, 3).map((s) => pane(s, r));
  try {
  r.as(sessions[0], () => sessions[0].seed([]));
  await r.deliver();
  // Two elements put in the same place: every board, handed both, gives
  // the second a place of its own — in place, its own nonce each.
  const before = r.sent;
  r.as(sessions[3], () => sessions[3].patch([el("x1", "a5", 11), el("x2", "a5", 22)]));
  for (let i = 0; i < 6; i++) await r.deliver();
  const roomEls = b.resolve(r.doc.getMap("elements").entries());
  const ranks = (els) => JSON.stringify([...els].filter((e) => e.id.startsWith("x")).map((e) => `${e.id}:${e.version}:${e.versionNonce}`).sort());
  const drawn = (els) => JSON.stringify([...els].filter((e) => e.id.startsWith("x")).map((e) => `${e.id}:${e.index}`));
  const want = ranks(roomEls.values());
  if (process.env.DEBUG) { console.log("room", want); for (const p of panes) console.log("pane", ranks(p.scene), drawn(p.scene)); }
  // Every window draws the room's versions — none made one of its own —
  // and the same repaired order.
  for (const [i, p] of panes.entries()) assert.equal(ranks(p.scene), want, `window ${i} draws what the room does not hold`);
  for (const [i, s] of sessions.entries()) assert.equal(ranks(s.resolved().values()), want, `window ${i} holds another room`);
  assert.equal(want, JSON.stringify(["x1:1:11", "x2:1:22"]), "a version made for the repair");
  for (const p of panes.slice(1)) assert.equal(drawn(p.scene), drawn(panes[0].scene));
  const x = panes[0].scene.filter((e) => e.id.startsWith("x"));
  assert.deepEqual(x.map((e) => e.id), ["x1", "x2"]);
  assert.ok(x[0].index < x[1].index, `${x[0].index} < ${x[1].index}`);
  // Only the patch went to the room.
  assert.equal(r.sent - before, 1, "the repair was sent");
  } finally {
    for (const s of sessions) s.leave();
  }
});

test("two engines that lay a text out each their own way settle: the room's version stands, and the sending stops", async () => {
  const r = room();
  const sessions = [0, 1, 2].map((n) => r.join(n));
  // Two engines: one lays the text out 100 wide, the other 102.
  const panes = sessions.slice(0, 2).map((s, i) => pane(s, r, i === 0 ? 100 : 102));
  try {
    r.as(sessions[0], () => sessions[0].seed([]));
    await r.deliver();
    r.as(sessions[2], () => sessions[2].patch([{ ...el("t1", "a1", 5), type: "text", text: "olá", width: 90 }]));
    for (let i = 0; i < 40; i++) await r.deliver();
    const after = r.sent;
    for (let i = 0; i < 20; i++) await r.deliver();
    assert.equal(r.sent, after, "the two engines still answer each other");
    assert.ok(after < 40, `${after} updates for one text`);
    // The file is the room's, whatever each board shows.
    const roomEls = b.resolve(r.doc.getMap("elements").entries());
    assert.ok(roomEls.get("t1"));
  } finally {
    for (const s of sessions) s.leave();
    void panes;
  }
});

test("when the guard lets an engine's own layout stand, the board is handed the room's version once more and draws it", async () => {
  const r = room();
  const sessions = [0, 1, 2].map((n) => r.join(n));
  // Two engines lay the text out each its own way, answering each other,
  // on their first four intakes; after that each takes what it is handed.
  // The guard stops the sending, and the board is handed the room's
  // version once more: it draws it, not a layout of its own.
  const panes = [pane(sessions[0], r, 100, 4), pane(sessions[1], r, 102, 4)];
  try {
    r.as(sessions[0], () => sessions[0].seed([]));
    await r.deliver();
    r.as(sessions[2], () => sessions[2].patch([{ ...el("t1", "a1", 5), type: "text", text: "olá", width: 90 }]));
    for (let i = 0; i < 40; i++) await r.deliver();
    const roomT = b.resolve(r.doc.getMap("elements").entries()).get("t1");
    for (const [i, p] of panes.entries()) {
      const t = p.scene.find((e) => e.id === "t1");
      assert.equal(`${t.version}:${t.versionNonce}`, `${roomT.version}:${roomT.versionNonce}`, `window ${i} keeps a version of its own`);
    }
  } finally {
    for (const s of sessions) s.leave();
  }
});

/** A board as Excalidraw keeps its selection: changed at once by the
 *  board's own scene, and by a person's action (a key, a press) only when
 *  React renders, in a task of its own already queued. */
function selectingPane(session) {
  const p = {
    scene: [],
    selected: new Set(),
    /** A press selects `id`: drawn in a task to come. */
    press(id) {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        port1.close();
        p.selected.add(id);
      };
      port2.postMessage(null);
    },
    apply(remote) {
      const merged = b.mergeScene(p.scene, remote, new Set(), (e) => session.mine(e));
      // view.tsx: what the room deleted leaves the selection first.
      for (const e of merged) if (e.isDeleted) p.selected.delete(e.id);
      p.scene = merged;
      session.scene(p.scene, "transparent", false);
      const now = new Map(merged.map((e) => [e.id, e]));
      return remote.filter((e) => now.get(e.id)?.version === e.version && now.get(e.id)?.versionNonce === e.versionNonce).map((e) => e.id);
    },
    people() {},
  };
  session.attach(p, []);
  return p;
}

test("an element another deletes as this person's own press selects it is never drawn selected and deleted", async () => {
  const r = room();
  const [a, other] = [0, 1].map((n) => r.join(n));
  const pane = selectingPane(a);
  try {
    r.as(a, () => a.seed([]));
    r.as(other, () => other.patch([el("x", "a1", 5)]));
    await r.deliver();
    assert.ok(pane.scene.some((e) => e.id === "x" && !e.isDeleted));
    // The press selects x, to be drawn in a task already queued; the other
    // window's deletion of x arrives in this very task.
    pane.press("x");
    r.as(other, () => other.patch([{ ...el("x", "a1", 6), version: 9, isDeleted: true }]));
    r.deliverNow();
    for (let i = 0; i < 5; i++) await new Promise((res) => setTimeout(res, 5));
    assert.ok(pane.scene.some((e) => e.id === "x" && e.isDeleted), "the deletion was drawn");
    assert.ok(!pane.selected.has("x"), "a deleted element left selected");
  } finally {
    for (const s of [a, other]) s.leave();
  }
});

/** A shadow (ADR 0113 H): the room told this window it is in one. */
function shadowSession(refuse, unseeded = false) {
  let refusals = refuse;
  const doc = new Y.Doc();
  const els = doc.getMap("elements");
  const a = { id: "c1", type: "embeddable", x: 0, y: 0, width: 10, height: 10, isDeleted: false, version: 3, versionNonce: 9, index: "a1", groupIds: [], frameId: null, customData: { canvas: { id: "c1", type: "file", file: "Nada.md" } } };
  els.set("c1\n3\n9", JSON.stringify(a));
  doc.getMap("meta").set("base", '{"nodes":[],"edges":[]}');
  doc.getMap("meta").set("shadow", true);
  if (!unseeded) doc.getMap("meta").set("seeded", true);
  const calls = [];
  globalThis.__updates = [];
  globalThis.__invoke = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === "collab_update") globalThis.__updates.push(args.update);
    if (cmd === "collab_update" && refusals > 0) {
      refusals--;
      throw { kind: "refused", message: "no" };
    }
    if (cmd === "collab_join" && globalThis.__joinFails) throw new Error("link down");
    if (cmd === "collab_join" && globalThis.__joinDelay) await new Promise((r) => setTimeout(r, globalThis.__joinDelay));
    if (cmd === "collab_join") return { update: b64(Y.encodeStateAsUpdate(doc)), revision: "r2", epoch: "e1", read_only: false, kind: "board", user: "Ana" };
    return null;
  };
  const closed = [];
  const s = new b.BoardSession("Mesa.canvas", { update: b64(Y.encodeStateAsUpdate(doc)), revision: "r1", user: "Ana", epoch: "e1" }, { saved() {}, conflict() {}, closed: (why) => closed.push(why ?? "closed"), remote() {} });
  return { s, a, calls, closed };
}

test("a shadow never sends an element the board only bumped: same substance, new version", async () => {
  const { s, a, calls } = shadowSession(0);
  try {
    const p = { apply: () => [], people() {} };
    s.attach(p, []);
    for (let i = 0; i < 5; i++) {
      s.scene([{ ...a, version: 4 + i, versionNonce: 100 + i, seed: i }], "transparent", false);
      s.push();
    }
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(calls.filter((c) => c === "collab_update").length, 0);
    // Bringing it to the front is a change, and goes.
    s.scene([{ ...a, version: 12, versionNonce: 4, index: "zz" }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(calls.filter((c) => c === "collab_update").length, 1);
    // A real change goes.
    s.scene([{ ...a, version: 20, versionNonce: 5, x: 50 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(calls.filter((c) => c === "collab_update").length, 2);
  } finally {
    s.leave();
  }
});

test("a refused change in a shadow: one rejoin, the room's truth back in place, the view and the other elements kept, later edits sent", async () => {
  const { s, a, calls, closed } = shadowSession(1);
  const other = { ...a, id: "c2", index: "a2", version: 1, versionNonce: 2, customData: { canvas: { id: "c2", type: "text", text: "x" } } };
  // The room holds c1 only; c2 is the window's own, never accepted.
  const view = { scrollX: 240, scrollY: -130, zoom: 0.6 };
  let scene = [a];
  const told = [];
  const p = {
    apply(remote) {
      told.push(remote.map((e) => `${e.id}:${e.isDeleted ? "gone" : "in"}:${e.x}`));
      const m = new Map(scene.map((e) => [e.id, e]));
      for (const e of remote) m.set(e.id, e);
      scene = [...m.values()];
      s.scene(scene, "transparent", false);
      return remote.map((e) => e.id);
    },
    people() {},
  };
  try {
    s.attach(p, []);
    const moved = { ...a, version: 20, versionNonce: 5, x: 50 };
    scene = [moved, other];
    s.scene(scene, "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(calls.filter((c) => c === "collab_join").length, 1, "one rejoin");
    assert.deepEqual(closed, [], "never closed");
    // c1 back to the room's x, c2 (never accepted) gone; the view is the board's own.
    assert.ok(told.some((t) => t.includes("c2:gone:0") && t.includes("c1:in:0")), JSON.stringify(told));
    assert.ok(scene.find((e) => e.id === "c2").isDeleted && scene.find((e) => e.id === "c1").x === 0);
    assert.deepEqual(view, { scrollX: 240, scrollY: -130, zoom: 0.6 });
    // A following change reaches the room.
    const before = calls.filter((c) => c === "collab_update").length;
    s.scene([{ ...scene.find((e) => e.id === "c1"), version: 30, versionNonce: 8, x: 70 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(calls.filter((c) => c === "collab_update").length, before + 1, "later edits are sent");
    assert.equal(calls.filter((c) => c === "collab_join").length, 1);
  } finally {
    s.leave();
  }
});

test("refused again within moments with no change of the person's: no second rejoin, stopped and said once", async () => {
  const { s, a, calls, closed } = shadowSession(5);
  // Its board takes the room's state back, and says a change again by itself.
  s.attach({ apply: (els) => els.map((e) => e.id), people() {} }, []);
  s.scene([{ ...a, version: 20, versionNonce: 5, x: 50 }], "transparent", true);
  s.push();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(calls.filter((c) => c === "collab_join").length, 1);
  // The window re-sends with no change of the person's: refused again.
  s.scene([{ ...a, version: 21, versionNonce: 6, x: 60 }], "transparent", false);
  s.push();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(calls.filter((c) => c === "collab_join").length, 1, "no second rejoin");
  assert.deepEqual(closed, ["refused"]);
});

test("edits made while the room's state is on its way are kept, not undone, and sent after it is in", async () => {
  globalThis.__joinDelay = 60;
  const { s, a, calls, closed } = shadowSession(1);
  const mine = { ...a, id: "new1", index: "a9", version: 1, versionNonce: 3, x: 5, customData: { canvas: { id: "new1", type: "text", text: "hi" } } };
  let scene = [a];
  const p = {
    apply(remote) {
      const m = new Map(scene.map((e) => [e.id, e]));
      for (const e of remote) if (!(m.get(e.id) && s.mine(m.get(e.id)))) m.set(e.id, e);
      scene = [...m.values()];
      s.scene(scene, "transparent", false);
      return remote.map((e) => e.id);
    },
    people() {},
  };
  try {
    s.attach(p, []);
    s.scene([{ ...a, version: 20, versionNonce: 5, x: 50 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 20));
    // The refusal is answered; the room's state is still on its way.
    scene = [{ ...a, version: 20, versionNonce: 5, x: 50 }, mine];
    s.scene(scene, "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(closed, []);
    assert.equal(calls.filter((c) => c === "collab_join").length, 1);
    const sentNew = scene.find((e) => e.id === "new1");
    assert.ok(sentNew && !sentNew.isDeleted, "what the person made meanwhile is kept");
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(calls.filter((c) => c === "collab_update").length >= 2, "and sent after the state came in");
    // The batch after the rejoin carries what she did meanwhile, not the refused change.
    const later = new Y.Doc();
    Y.applyUpdate(later, Buffer.from(globalThis.__updates.at(-1), "base64"));
    const keys = [...later.getMap("elements").keys()];
    assert.ok(keys.some((k) => k.startsWith("new1\n")), keys.join("|"));
    assert.ok(!keys.some((k) => k.startsWith("c1\n20")), "the refused element is not sent again");
  } finally {
    globalThis.__joinDelay = 0;
    s.leave();
  }
});

/** The updates sent since `from`, as the element versions each carries. */
function carried(from) {
  return globalThis.__updates.slice(from).map((u) => {
    const d = new Y.Doc();
    Y.applyUpdate(d, Buffer.from(u, "base64"));
    return [...d.getMap("elements").entries()].map(([k, v]) => `${k.split("\n")[0]}:${JSON.parse(v).isDeleted ? "gone" : "in"}`);
  });
}

/** A board that takes the room's elements as Excalidraw does through
 *  `mergeScene` (its own version kept where `mine` says so) and tells its
 *  room what it holds after. */
function mergingPane(s, get, set, busy = new Set()) {
  return {
    apply(remote, _bg, gone) {
      set(b.mergeScene(get(), remote, busy, (e) => s.mine(e), gone));
      s.scene(get(), "transparent", false);
      return remote.map((e) => e.id).filter((id) => !busy.has(id));
    },
    people() {},
  };
}

// The battery of 2026-11-26: a player's eraser over the game master's
// stroke, refused; her board had taken in the deletion as it was put (a
// million versions ahead, `sendable`) while the room's state was on its
// way, that counted as hers, and went again — the harness's room, which
// refuses once, took it.
test("a deletion the room refused never goes again, though the board took in the version it put while the room's state was on its way", async () => {
  globalThis.__joinDelay = 60;
  const { s, a, closed } = shadowSession(1);
  let scene = [a];
  try {
    s.attach(mergingPane(s, () => scene, (x) => (scene = x)), []);
    const erased = { ...a, version: 4, versionNonce: 11, isDeleted: true };
    scene = [erased];
    s.scene(scene, "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(s.rejoining, true, "refused, the room's state on its way");
    // The board holds the deletion at the version the room was handed.
    scene = [b.sendable(erased, a)];
    s.scene(scene, "transparent", false);
    const from = globalThis.__updates.length;
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(closed, []);
    assert.deepEqual(carried(from).flat().filter((x) => x.startsWith("c1:")), [], "the refused deletion is not sent again");
    assert.equal(scene.find((e) => e.id === "c1").isDeleted, false, "her board shows the stroke again");
    assert.equal(s.resolved().get("c1").isDeleted, false, "the room's document never holds it");
  } finally {
    globalThis.__joinDelay = 0;
    s.leave();
  }
});

// The same battery, on a real server: a player's rectangle inside a scene
// whose switch was off, refused while she was still drawing it; the frames
// she drew meanwhile went again, were refused again, and her board left
// the room with the rectangle on it.
test("a shape the room refused, drawn on while the room's state was on its way, goes from the board and is never sent again", async () => {
  globalThis.__joinDelay = 60;
  const { s, a, closed } = shadowSession(1);
  const shape = (version, width) => ({ ...a, id: "r1", type: "rectangle", index: "a5", version, versionNonce: 40 + version, width, customData: undefined });
  let scene = [a];
  try {
    s.attach(mergingPane(s, () => scene, (x) => (scene = x)), []);
    scene = [a, shape(1, 5)];
    s.scene(scene, "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(s.rejoining, true, "refused, the room's state on its way");
    // She goes on drawing it: two more frames, then she lets go.
    for (const [v, w] of [[2, 30], [3, 60]]) {
      scene = [a, shape(v, w)];
      s.scene(scene, "transparent", true);
    }
    const from = globalThis.__updates.length;
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(closed, [], "never out of the room");
    assert.deepEqual(carried(from).flat().filter((x) => x.startsWith("r1:")), [], "the refused shape is not sent again");
    assert.equal(scene.find((e) => e.id === "r1")?.isDeleted ?? true, true, "gone from her board");
    assert.equal(s.resolved().has("r1"), false, "never in the room's document");
  } finally {
    globalThis.__joinDelay = 0;
    s.leave();
  }
});

// The whole battery on a slow machine, 2026-12-23: the room's state was in
// before she let the shape go. A board never takes from her what is in her
// hand, so the shape stayed, its last frames went out as a change of the
// board's own, were refused again, and her window left the room.
for (const [what, held] of [["a shape being drawn", false], ["a card being dragged", true]]) {
  test(`${what}, refused, and still in her hand once the room's state is in: never sent again, and put back when she lets go`, async () => {
    const { s, a, closed } = shadowSession(1);
    const id = held ? "c1" : "r1";
    const frame = (n) => (held ? { ...a, version: 3 + n, versionNonce: 40 + n, x: 20 * n } : { ...a, id, type: "rectangle", index: "a5", version: n, versionNonce: 40 + n, width: 12 * n, customData: undefined });
    const others = held ? [] : [a];
    const busy = new Set([id]);
    let scene = [a];
    try {
      s.attach(mergingPane(s, () => scene, (x) => (scene = x), busy), []);
      scene = [...others, frame(1)];
      s.scene(scene, "transparent", true);
      s.push();
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(s.rejoining, false, "the room's state is in");
      const from = globalThis.__updates.length;
      // She goes on with it, and lets go: the board says its last frame by itself.
      scene = [...others, frame(2)];
      s.scene(scene, "transparent", true);
      await new Promise((r) => setTimeout(r, 100));
      scene = [...others, frame(3)];
      s.scene(scene, "transparent", false);
      busy.clear();
      await new Promise((r) => setTimeout(r, 700));
      assert.deepEqual(closed, [], "never out of the room");
      assert.deepEqual(carried(from).flat().filter((x) => x.startsWith(`${id}:`)), [], "what was refused is not sent again");
      const now = scene.find((e) => e.id === id);
      if (held) assert.deepEqual([now.x, now.isDeleted], [0, false], "the card is where the room has it");
      else assert.equal(now?.isDeleted ?? true, true, "the shape is gone from her board");
      // Her next change of it goes, as any.
      scene = [...others, { ...(held ? a : frame(4)), version: 30, versionNonce: 77, x: 90, isDeleted: false }];
      s.scene(scene, "transparent", true);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(carried(from).flat().some((x) => x.startsWith(`${id}:`)), true, "a new change of it is sent");
    } finally {
      s.leave();
    }
  });
}

test("a rejoin that fails is the old way out: the board is read anew, nothing stays stuck", async () => {
  globalThis.__joinFails = true;
  const { s, a, closed } = shadowSession(1);
  try {
    s.attach({ apply: () => [], people() {} }, []);
    s.scene([{ ...a, version: 20, versionNonce: 5, x: 50 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(closed, ["lost"]);
    assert.equal(s.rejoining, false);
  } finally {
    globalThis.__joinFails = false;
  }
});

test("a room not drawn into yet: the refused change is not drawn into it, and the board goes back to the file's version", async () => {
  const { s, a } = shadowSession(1, true);
  let scene = [];
  const p = {
    apply(remote) {
      const m = new Map(scene.map((e) => [e.id, e]));
      for (const e of remote) m.set(e.id, e);
      scene = [...m.values()];
      s.scene(scene, "transparent", false);
      return remote.map((e) => e.id);
    },
    people() {},
  };
  s.attach(p, [{ ...a, version: 1, versionNonce: 1 }]);
  const room = s.doc.getMap("elements");
  assert.ok(room.size >= 1, "seeded");
  scene = [{ ...a, version: 1, versionNonce: 1 }];
  s.scene(scene, "transparent", false);
  const moved = { ...a, version: 20, versionNonce: 5, x: 50 };
  scene = [moved];
  s.scene(scene, "transparent", true);
  s.push();
  await new Promise((r) => setTimeout(r, 80));
  const back = scene.find((e) => e.id === "c1");
  assert.equal(back.x, 0, "back to the file's version");
  assert.equal(back.version, 3, "the room's version");
  const held = [...s.doc.getMap("elements").values()].map((v) => JSON.parse(v));
  assert.ok(held.every((e) => e.x !== 50), "the refused change is not in the room's document");
  s.leave();
});

test("the file of a shadow's board is sent again once every update is answered: the room set aside one made while an update was on its way", async () => {
  const { s, a, calls } = shadowSession(0);
  const order = [];
  const inner = globalThis.__invoke;
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "collab_update") await new Promise((r) => setTimeout(r, 400));
    const out = await inner(cmd, args);
    order.push(cmd);
    return out;
  };
  try {
    s.attach({ apply: () => [], people() {} }, []);
    s.scene([{ ...a, version: 20, versionNonce: 5, x: 50 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 100));
    // Another change while the first is unanswered: it waits behind it.
    s.scene([{ ...a, version: 30, versionNonce: 6, x: 60 }], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 1600));
    const canvases = order.filter((c) => c === "collab_canvas");
    assert.ok(canvases.length >= 2, order.join(","));
    assert.equal(order.at(-1) === "collab_canvas" || order.lastIndexOf("collab_canvas") > order.lastIndexOf("collab_update"), true, "the last file goes after the last update is answered");
    void calls;
  } finally {
    s.leave();
  }
});

test("an element the room takes away whole goes from every board, and nothing is sent back for it", async () => {
  // A player's shadow loses an element the fog or her sight hides now: every
  // entry of it removed, no deleted version put (ADR 0121 T11a, T12; the QA
  // server of 2026-11-18: tokens behind a wall stayed drawn after vision was
  // turned on, until she opened the board again).
  const r = room();
  const sessions = [0, 1].map((n) => r.join(n));
  const panes = sessions.map((s) => pane(s, r));
  try {
    r.as(sessions[0], () => sessions[0].seed([]));
    await r.deliver();
    r.as(sessions[1], () => sessions[1].patch([el("orc", "a1", 7), el("lit", "a2", 8)]));
    for (let i = 0; i < 4; i++) await r.deliver();
    for (const p of panes) assert.deepEqual(p.scene.filter((e) => !e.isDeleted).map((e) => e.id).sort(), ["lit", "orc"]);
    const before = r.sent;
    // The room (the server) takes the orc away: its keys removed.
    const map = r.doc.getMap("elements");
    const sv = Y.encodeStateVector(r.doc);
    r.doc.transact(() => {
      for (const k of [...map.keys()]) if (k.startsWith("orc\n")) map.delete(k);
    });
    const u = b64(Y.encodeStateAsUpdate(r.doc, sv));
    for (const s of sessions) s.applyRemote(u);
    for (let i = 0; i < 4; i++) await r.deliver();
    for (const [i, p] of panes.entries()) {
      const orc = p.scene.find((e) => e.id === "orc");
      assert.ok(!orc || orc.isDeleted, `window ${i} still draws the orc`);
      assert.ok(p.scene.some((e) => e.id === "lit" && !e.isDeleted), `window ${i} lost the card in sight`);
    }
    assert.equal(r.sent, before, "the board sent its deletion back");
    assert.ok(![...map.keys()].some((k) => k.startsWith("orc\n")), "the orc came back to the room");
  } finally {
    for (const s of sessions) s.leave();
  }
});

test("a token hidden while she holds it goes when she lets go, though nothing more is heard of it; shown again, it comes", async () => {
  const r = room();
  const s = r.join(0);
  const p = pane(s, r);
  try {
    r.as(s, () => s.seed([]));
    await r.deliver();
    r.as(s, () => s.patch([el("orc", "a1", 7), el("lit", "a2", 8)]));
    for (let i = 0; i < 4; i++) await r.deliver();
    const map = r.doc.getMap("elements");
    const told = (change) => {
      const sv = Y.encodeStateVector(r.doc);
      r.doc.transact(change);
      s.applyRemote(b64(Y.encodeStateAsUpdate(r.doc, sv)));
    };
    const drawn = () => p.scene.some((e) => e.id === "orc" && !e.isDeleted);
    const wait = (ms) => new Promise((go) => setTimeout(go, ms));
    const [key] = [...map.keys()].filter((k) => k.startsWith("orc\n"));
    const was = map.get(key);
    p.held = new Set(["orc"]);
    told(() => map.delete(key));
    await wait(400);
    assert.ok(drawn(), "taken from her hand");
    p.held = new Set();
    await wait(400);
    assert.ok(!drawn(), "she let go, and it is still drawn");
    // Shown again, at the version she had it: drawn again.
    told(() => map.set(key, was));
    await wait(50);
    assert.ok(drawn(), "shown again, and not drawn");
  } finally {
    s.leave();
  }
});

/** A game master's board (no shadow) in a room that let his window go
 *  until he joins again: an update is refused with the room's words
 *  `refusal` while `out`, and taken once he is back in. */
function masterSession(refusal = "join the board first") {
  const doc = new Y.Doc();
  doc.getMap("meta").set("base", '{"nodes":[],"edges":[]}');
  doc.getMap("meta").set("seeded", true);
  const calls = [];
  const state = { out: true };
  globalThis.__invoke = async (cmd, args) => {
    calls.push(cmd);
    if (cmd === "collab_update") {
      if (state.out) throw { kind: "refused", message: refusal };
      Y.applyUpdate(doc, Buffer.from(args.update, "base64"));
    }
    if (cmd === "collab_join") {
      state.out = false;
      return { update: b64(Y.encodeStateAsUpdate(doc)), revision: "r2", epoch: "e1", read_only: false, kind: "board", user: "Mestre" };
    }
    return null;
  };
  const closed = [];
  const s = new b.BoardSession("Masmorra.canvas", { update: b64(Y.encodeStateAsUpdate(doc)), revision: "r1", user: "Mestre", epoch: "e1" }, { saved() {}, conflict() {}, closed: (why) => closed.push(why ?? "closed"), remote() {} });
  s.attach({ apply: () => [], people() {} }, []);
  return { s, doc, calls, closed };
}

test("an edit the room refused because it no longer held the window: joined again, the edit sent again, never closed (the scenario test of 2026-11-22)", async () => {
  const { s, doc, calls, closed } = masterSession();
  try {
    // A teleport's point, the first edit after he went back to the tab.
    s.scene([el("tp1", "a5", 7)], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(closed, [], "the board is not read anew, and nothing is said of a dropped connection");
    assert.equal(calls.filter((c) => c === "collab_join").length, 1, "one join");
    const keys = [...doc.getMap("elements").keys()];
    assert.ok(keys.some((k) => k.startsWith("tp1\n")), `the edit reached the room: ${keys.join("|")}`);
    // A later edit goes as any.
    s.scene([el("tp1", "a5", 7), el("tp2", "a6", 8)], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 60));
    assert.ok([...doc.getMap("elements").keys()].some((k) => k.startsWith("tp2\n")));
    assert.equal(calls.filter((c) => c === "collab_join").length, 1);
  } finally {
    s.leave();
  }
});

test("an edit the room refused for its own reasons: the board is read anew, said as a refusal, never as a dropped connection", async () => {
  const { s, closed } = masterSession("you may only read this folder");
  try {
    s.scene([el("tp1", "a5", 7)], "transparent", true);
    s.push();
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(closed, ["rejected"]);
  } finally {
    s.leave();
  }
});

// A token hidden from a player while she holds it leaves her board when she
// lets go. Any other change of the room within those moments forgot it, and
// it stayed drawn there, to be picked and copied (2026-12-22).
test("an element the room took from her while she held it goes when she lets go, whatever else changes meanwhile", async () => {
  const r = room();
  const s = r.join(0);
  const p = pane(s, r);
  const told = (change) => {
    const before = Y.encodeStateVector(r.doc);
    r.doc.transact(() => change(r.doc.getMap("elements")));
    s.applyRemote(Buffer.from(Y.encodeStateAsUpdate(r.doc, before)).toString("base64"));
  };
  const put = (e) => told((m) => m.set(b.entryKey(e.id, { version: e.version, nonce: e.versionNonce }), JSON.stringify(e)));
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  try {
    const t = el("t", "a1", 3);
    put(t);
    put(el("o", "a2", 4));
    await wait(30);
    assert.deepEqual(p.scene.map((e) => e.id), ["t", "o"]);
    p.held.add("t");
    told((m) => [...m.keys()].filter((k) => k.startsWith("t\n")).forEach((k) => m.delete(k)));
    await wait(30);
    assert.equal(p.scene.find((e) => e.id === "t").isDeleted, false, "in her hand");
    // Another thing moves, twice, within the 300 ms.
    put({ ...el("o", "a2", 5), version: 2, x: 9 });
    await wait(30);
    put({ ...el("o", "a2", 6), version: 3, x: 19 });
    await wait(30);
    p.held.clear();
    await wait(700);
    assert.ok(p.scene.find((e) => e.id === "t")?.isDeleted ?? true, "gone once let go");
    assert.equal(p.scene.find((e) => e.id === "o").x, 19);
  } finally {
    s.leave();
  }
});
