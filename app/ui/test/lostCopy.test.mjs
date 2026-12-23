// A text file's tab in a server window, text typed while the connection was
// down, and the room come back another (the server restarted, or the drop
// outlasted the room's grace): the session closes the tab's room as "lost".
// Before, the tab read the file again over that text, and only a line said
// it "could not be kept". Now the text goes beside the file in a conflict's
// copy first (ADR 0073 item 7, Revisions 2026-10-12), then the file is read;
// when no copy can be made the text stays in the tab, out of the room, and
// the file is not read over it. A note's tab takes the same way through
// `keepTyped` (leaves/note/live.ts), over the same `typedCopy`; a board's
// tab copies nothing here (`copies` false). The tab's functions are those
// of leaves/textLive.ts over a tab played here; conflict.ts is the real one.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const stubbed = {
  "../collab": "export const closedLine = (why) => (why === 'lost' ? 'LOST LINE' : null);",
  "../coeditWords": "export const backSaid = () => ''; export const liveLine = () => ''; export const localSaid = () => '';",
  "../errors": "export const fail = (e) => { globalThis.__failed.push(e); };",
  "../files": "export const movingNow = () => false;",
  "../layout/spaces": "export const layout = {};",
  "../opening": "export const opening = { readText: async (path) => globalThis.__read(path) };",
  "../dom": "export const ui = globalThis.__ui; export const h = () => ({}); export const button = () => ({});",
  "./liveWho": "export const paintMark = () => {}; export const paintWho = () => {};",
  "./livePeople": "export const peopleChanged = () => []; export const sayOf = () => {};",
  "./note/live": "export const bar = () => ({}); export const say = () => {};",
  "../access": "export const may = () => globalThis.__may;",
  "../diff": "export const diffNode = () => ({});",
  "../looseStrings": "export const ls = {};",
};
const stub = {
  name: "stub",
  setup(build) {
    build.onResolve({ filter: /^@tauri-apps\/api\/(core|event|webviewWindow)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    build.onResolve({ filter: /.*/ }, (a) => (/leaves\/(textLive|conflict)\.ts$/.test(a.importer) && stubbed[a.path] ? { path: a.path, namespace: "stub" } : undefined));
    build.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
      contents:
        stubbed[a.path] ??
        (a.path === "@tauri-apps/api/core"
          ? "export const invoke = (cmd, args) => globalThis.__invoke(cmd, args); export const convertFileSrc = (p) => p; export const isTauri = () => false; export const addPluginListener = async () => ({}); export class Channel {}"
          : a.path === "@tauri-apps/api/event"
            ? "export const listen = async () => () => {}; export const emit = async () => {};"
            : "export const getCurrentWebviewWindow = () => ({ label: 'w' });"),
      loader: "js",
      resolveDir: process.cwd(),
    }));
  },
};
globalThis.__ui = { status: { textContent: "" } };
globalThis.navigator ??= { language: "en-US", userAgent: "node", platform: "MacIntel" };
globalThis.document ??= { documentElement: { lang: "en", style: {} } };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
await esbuild.build({
  stdin: { contents: 'export { roomClosed } from "./src/leaves/textLive";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  plugins: [stub],
  outfile: "test/.bundles/lostCopy.test-bundle.mjs",
  logLevel: "error",
});
const { roomClosed } = await import("./.bundles/lostCopy.test-bundle.mjs");

let steps, disk, refuseCreate;
beforeEach(() => {
  steps = [];
  disk = "line one\n";
  refuseCreate = null;
  globalThis.__may = true;
  globalThis.__failed = [];
  globalThis.__ui.status.textContent = "";
  globalThis.__read = async (path) => {
    steps.push(`read ${path}`);
    return { status: "ok", data: { text: disk, revision: "r2" } };
  };
  globalThis.__invoke = async (cmd, args) => {
    if (cmd === "app_info") return { device: "Mac" };
    if (cmd === "create_file") {
      if (refuseCreate) throw { kind: refuseCreate, message: refuseCreate };
      steps.push(`create ${args.path} ${Buffer.from(args.base64, "base64").toString()}`);
      return args.path;
    }
    if (cmd === "reindex" || cmd === "list_folder") return null;
    return null;
  };
});

/** A text file's tab as textLive.ts sees it, holding `typed`. */
function tab(path, typed) {
  const l = {
    path,
    saving: Promise.resolve(),
    dirty: true,
    roomText: () => typed,
    editor: { state: { doc: typed } },
    async load(p, force, _retry, over) {
      steps.push(`load ${p} ${force}`);
      l.over = over ?? null;
      l.typed = disk;
    },
    async keepOutOfRoom() {
      steps.push("kept out of the room");
    },
  };
  return l;
}

test("text typed meanwhile goes beside the file in a copy, before the file is read again", async () => {
  const l = tab("notes/log.txt", "line one\nline two typed offline\n");
  await roomClosed.call(l, "lost");
  const created = steps.findIndex((s) => s.startsWith("create "));
  const loaded = steps.indexOf("load notes/log.txt true");
  assert.ok(created >= 0, `a copy is made: ${steps.join(" | ")}`);
  assert.match(steps[created], /^create notes\/log .*\.txt line one\nline two typed offline\n$/);
  assert.ok(loaded > created, "the file is read again after the copy");
  assert.match(globalThis.__ui.status.textContent, /log .*\.txt/, "the status names the copy");
  assert.doesNotMatch(globalThis.__ui.status.textContent, /LOST LINE/);
});

test("no copy when the disk holds the tab's text already", async () => {
  const l = tab("notes/log.txt", "line one\n");
  await roomClosed.call(l, "lost");
  assert.equal(steps.filter((s) => s.startsWith("create ")).length, 0);
  assert.ok(steps.includes("load notes/log.txt true"));
});

test("a copy that cannot be made: the text stays in the tab, the file is not read over it", async () => {
  refuseCreate = "forbidden";
  const l = tab("notes/log.txt", "line one\nmine\n");
  await roomClosed.call(l, "lost");
  assert.ok(steps.includes("kept out of the room"));
  assert.ok(!steps.some((s) => s.startsWith("load ")), steps.join(" | "));
  assert.equal(globalThis.__failed.length, 1, "the refusal is said");
});

test("who may make no file here is not told so: nothing is asked of the server, and the text stays in the tab", async () => {
  globalThis.__may = false;
  await roomClosed.call(tab("notes/log.txt", "line one\nmine\n"), "lost");
  assert.ok(steps.includes("kept out of the room"));
  assert.equal(steps.filter((s) => s.startsWith("create ")).length, 0);
  assert.equal(globalThis.__failed.length, 0);
});

test("what can go over the text there is now goes over it, with no copy; after a copy, only what is typed since", async () => {
  const l = tab("notes/log.txt", "line one\nmine\n"), held = { base: "line one\n", text: "line one\nmine\n", put: false };
  await roomClosed.call(l, "typed", true, held);
  assert.deepEqual(steps, ["read notes/log.txt", "load notes/log.txt true"]);
  assert.equal(l.over, held);
  await roomClosed.call(l, "lost", true, held);
  assert.deepEqual(l.over, { base: "line one\nmine\n", text: "line one\nmine\n", put: false });
});

test("a board's tab copies nothing here; another close reads the file as before", async () => {
  const board = tab("maps/hall.canvas", "{}");
  await roomClosed.call(board, "lost", false);
  assert.deepEqual(steps, ["load maps/hall.canvas true"]);
  steps = [];
  await roomClosed.call(tab("notes/log.txt", "other"), undefined);
  assert.deepEqual(steps, ["load notes/log.txt true"]);
});

test("two holders of one room (a note's tab, a board's card on it) make one copy of the same text, not two", async () => {
  const typed = "line one\ntyped in the card while the link was down\n";
  await Promise.all([roomClosed.call(tab("notes/once.txt", typed), "lost"), roomClosed.call(tab("notes/once.txt", typed), "lost")]);
  assert.equal(steps.filter((s) => s.startsWith("create ")).length, 1, steps.join(" | "));
  // Asked again a moment later, as the card's close comes after the tab's.
  await roomClosed.call(tab("notes/once.txt", typed), "lost");
  assert.equal(steps.filter((s) => s.startsWith("create ")).length, 1, steps.join(" | "));
  assert.match(globalThis.__ui.status.textContent, /once .*\.txt/, "each names the one copy");
});
