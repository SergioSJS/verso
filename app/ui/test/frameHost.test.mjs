// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The window's own minimise, maximise and close (frame.ts, ADR 0072) are
// drawn only where the host has windows, as its capabilities say (ADR
// 0027): never on a phone. The real-phone test of 2026-11-22: on Android,
// after a reload, the three buttons showed at the top right — the folder
// was shown again before the host's first answer came, the capabilities
// were asked again, and the first answer, now stale, handed back the
// desktop's set the window assumes until an answer.

import { after, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { Window } from "happy-dom";

const win = new Window({ url: "tauri://localhost/index.html" });
for (const name of ["window", "document", "HTMLElement", "Node", "Element", "localStorage", "addEventListener", "removeEventListener", "dispatchEvent", "Event", "CustomEvent", "getComputedStyle", "location", "screen", "ResizeObserver", "MutationObserver"]) {
  globalThis[name] = name === "window" ? win : typeof win[name] === "function" && !/^[A-Z]/.test(name) ? win[name].bind(win) : win[name];
}
// An Android phone's web view.
Object.defineProperty(globalThis, "navigator", { value: { platform: "Linux aarch64", language: "pt-BR", languages: ["pt-BR"], userAgent: "Mozilla/5.0 (Linux; Android 13) Mobile" }, configurable: true });
globalThis.isTauri = true;
// The frame's measuring is not this test's: a frame never comes.
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};

const MOBILE = { host: "mobile", can: ["write", "copy_path", "updates", "devtools", "local_folders", "shared_storage"], latency_ms: null };
const DESKTOP = { host: "desktop", can: ["write", "reveal", "copy_path", "windows", "web_views", "agents", "updates", "devtools", "local_folders", "loose_files"], latency_ms: null };

/** The host's answers to `capabilities`, each held until the test lets it go. */
let held = [];
let answer = MOBILE;
win.__TAURI_INTERNALS__ = {
  invoke: (cmd) => {
    if (cmd === "capabilities") return new Promise((done) => held.push(() => done(answer)));
    if (cmd === "window_server") return Promise.resolve(null);
    return Promise.resolve(null);
  },
  transformCallback: () => 0,
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
};
globalThis.__TAURI_INTERNALS__ = win.__TAURI_INTERNALS__;
// The page's fixed parts some module looks up as it loads.
for (const id of ["open", "folder", "collapse", "ribbon", "search", "search-label", "search-clear", "status", "report-bug", "words", "notes-heading", "notes", "tree-root", "spaces", "panes", "top-progress", "top-progress-fill", "index-progress", "index-progress-bar", "index-progress-label"]) {
  const e = document.createElement("div");
  e.id = id;
  document.body.append(e);
}

await esbuild.build({
  entryPoints: ["src/frame.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/frameHost.test-bundle.mjs",
  logLevel: "error",
});

// The page's observers and timers end with it.
after(() => {
  setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref();
});

const later = () => new Promise((r) => setTimeout(r, 20));

test("on a phone, a folder shown again before the host answered draws no window buttons", async () => {
  const { installFrame } = await import("./.bundles/frameHost.test-bundle.mjs?phone");
  held = [];
  answer = MOBILE;
  installFrame();
  // The reload: the folder is shown again before the first answer came.
  dispatchEvent(new Event("verso:folder-shown"));
  await later();
  assert.equal(held.length, 2, "asked twice");
  // The first, now stale, answer comes first.
  held[0]();
  await later();
  held[1]();
  await later();
  assert.equal(document.querySelector(".frame-controls") !== null, false, "no minimise, maximise, close on a phone");
  assert.equal(document.body.classList.contains("framed"), false);
});
