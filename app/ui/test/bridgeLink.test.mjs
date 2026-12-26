// The browser window's connection (web/bridge.ts) when it dies without
// closing (the review of 2026-12-22): the window says it is down within
// seconds of a request nobody answers, tries again, and what the dead
// socket brings or says later is not heard. The socket, the server's other
// door (`/api/state`) and the clock are played.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import * as esbuild from "esbuild";

const stubs = {
  "@tauri-apps/api/event": "export const emit = async (e, p) => void globalThis.__said.push([e, p]);",
  "@tauri-apps/api/mocks": "export const mockIPC = (f) => { globalThis.__ipc = f; }; export const mockWindows = () => {};",
  "./api": "export const api = {}; export class ApiError extends Error {}; export const byApp = () => false; export const pageContract = () => ''; export const takesContract = () => true; export const signedIn = async () => null;",
  "./offline/manager": "export const noNetwork = () => false; export const offline = { keeps: () => false, connectionDown() {}, connectionUp: async () => {}, mark() {}, roleIs() {}, folderOpened() {} };",
  "./offline/strings": "export const o = () => ({});",
  "./notice": "export const notice = () => {};",
  "./pickFiles": "export const pickFiles = async () => [];",
  "./readLinkOwner": "export const readLinkCall = async () => null;",
  "./folderBinCall": "export const folderBinCall = async () => null;",
  "./localTable": "export const bridgeReady = () => {}; export const TABLE_BACK = \"verso:table-back\";",
  "./events": "export const eventCall = () => ({ handled: false });",
  "./strings": "export const w = () => ({ offline: 'offline', signedOut: 'out', phonesFull: () => '' });",
};
await esbuild.build({
  entryPoints: ["src/web/bridge.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/bridgeLink.test-bundle.mjs",
  logLevel: "error",
  plugins: [
    {
      name: "stubs",
      setup(build) {
        build.onResolve({ filter: /.*/ }, (a) => (a.importer.endsWith("web/bridge.ts") && stubs[a.path] ? { path: a.path, namespace: "stub" } : undefined));
        build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], loader: "js" }));
      },
    },
  ],
});

mock.timers.enable({ apis: ["Date", "setTimeout"], now: 5_000_000 });
const page = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
Object.assign(globalThis, {
  window: globalThis,
  document: doc,
  location: { search: "", protocol: "http:", host: "casa", origin: "http://casa", href: "http://casa/", pathname: "/" },
  addEventListener: page.addEventListener.bind(page),
  dispatchEvent: page.dispatchEvent.bind(page),
  __TAURI_INTERNALS__: {},
  __said: [],
});
Object.defineProperty(globalThis, "performance", { value: { now: () => Date.now() }, configurable: true });

/** The network: whether the server is there, for a socket and for a fetch. */
const net = { up: true };
const sockets = [];
const sent = () => sockets.at(-1).frames.map((f) => JSON.parse(f).cmd);
class Socket extends EventTarget {
  bufferedAmount = 0;
  frames = [];
  closed = false;
  constructor() {
    super();
    sockets.push(this);
    if (net.up) queueMicrotask(() => this.dispatchEvent(new Event("open")));
  }
  send(text) {
    this.frames.push(text);
    if (net.up) this.say({ id: JSON.parse(text).id, ok: null });
  }
  say(m) {
    queueMicrotask(() => this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify(m) })));
  }
  // Closing a connection nobody answers on: the browser says so much later.
  close() {
    this.closed = true;
  }
}
globalThis.WebSocket = Socket;
let fetched = 0;
globalThis.fetch = async () => {
  fetched++;
  if (!net.up) throw new TypeError("network");
  return { status: 200, ok: true, json: async () => ({ account: { id: "a" } }) };
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const pass = async (ms) => {
  for (let left = ms; left > 0; left -= 500) {
    mock.timers.tick(Math.min(500, left));
    await settle();
  }
};
const drops = () => globalThis.__said.filter(([e, p]) => e === "server-gone" && p.what === "connection").length;

const b = await import("./.bundles/bridgeLink.test-bundle.mjs");
b.startBridge(async () => null);
await settle();

test("a window that asks nothing sends nothing, for ten minutes", async () => {
  await globalThis.__ipc("read_text", { path: "a" });
  const before = sockets.at(-1).frames.length;
  await pass(600_000);
  assert.deepEqual([sockets.length, sockets.at(-1).frames.length - before, fetched, drops()], [1, 0, 0, 0]);
});

test("the link dies without closing: said within seconds of the next request, and back by itself", async () => {
  net.up = false;
  const asked = globalThis.__ipc("collab_awareness", {});
  asked.catch(() => undefined);
  await pass(4_000);
  assert.equal(drops(), 0);
  await pass(2_000);
  assert.equal(drops(), 1, "nothing said of a dead link");
  await assert.rejects(asked, { kind: "unavailable" });
  const dead = sockets[0];
  assert.ok(dead.closed);
  // Tried again and again, said once.
  await pass(40_000);
  assert.equal(drops(), 1);
  net.up = true;
  await pass(35_000);
  assert.ok(sockets.length > 1);
  const answered = await globalThis.__ipc("read_text", { path: "a" });
  assert.equal(answered, null);
  // What the dead one says long after is nothing to the one that took over.
  const n = sockets.length;
  dead.dispatchEvent(Object.assign(new Event("close"), { code: 1006, reason: "" }));
  await pass(5_000);
  assert.deepEqual([sockets.length, drops()], [n, 1]);
});

test("the browser says the network went: looked at now, and a server still in reach is no drop", async () => {
  const [n, d] = [sockets.length, drops()];
  dispatchEvent(new Event("offline"));
  await pass(20_000);
  assert.deepEqual([sockets.length, drops()], [n, d], "a server on this very machine");
  assert.ok(sent().includes("capabilities"));
  net.up = false;
  dispatchEvent(new Event("offline"));
  await settle();
  assert.equal(drops(), d + 1);
  net.up = true;
  await pass(30_000);
});

test("back from a while out of sight: looked at; from a moment, not", async () => {
  const f = fetched;
  const show = (v) => {
    doc.visibilityState = v;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  show("hidden");
  await pass(5_000);
  show("visible");
  await settle();
  assert.equal(fetched, f);
  show("hidden");
  await pass(60_000);
  show("visible");
  await settle();
  assert.equal(fetched, f + 1);
});

test("a connection neither open nor refused is given up; the network back, another takes its place at once", async () => {
  net.up = false;
  dispatchEvent(new Event("offline"));
  await pass(3_000);
  const n = sockets.length;
  assert.ok(n > 1);
  await pass(3_000);
  net.up = true;
  dispatchEvent(new Event("online"));
  await settle();
  assert.equal(sockets.length, n + 1);
  assert.equal(await globalThis.__ipc("read_text", { path: "a" }), null);
});
