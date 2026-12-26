// The window's top row (the maintainer, 2026-12-06; src/topRowCore.ts): the
// arrows beside the file list's toggle take the focused pane's steps and
// say when there is none, and the corners the row keeps clear hold the
// system's buttons and the row's own groups, framed or not. The row on
// screen is tried in e2e/top-row.spec.mjs.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: `export * from "./src/topRowCore"; export * from "./src/menuRowKeys";`, resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/topRow.test-bundle.mjs",
  logLevel: "error",
});
const m = await import("./.bundles/topRow.test-bundle.mjs");

/** A pane whose history has `n` steps, at step `at`. */
const trail = (n, at) => ({ canGo: (d) => at + d >= 0 && at + d < n });

describe("the arrows", () => {
  test("no pane, or a pane with one place: both dimmed", () => {
    assert.deepEqual(m.navState(null), { back: false, forward: false });
    assert.deepEqual(m.navState(undefined), { back: false, forward: false });
    assert.deepEqual(m.navState(trail(1, 0)), { back: false, forward: false });
  });
  test("at the end of the history: back only; at its start: forward only; between: both", () => {
    assert.deepEqual(m.navState(trail(3, 2)), { back: true, forward: false });
    assert.deepEqual(m.navState(trail(3, 0)), { back: false, forward: true });
    assert.deepEqual(m.navState(trail(3, 1)), { back: true, forward: true });
  });
});

describe("the corners the top row keeps", () => {
  const W = 1440;
  const left = { left: 78, right: 170 };
  const right = { left: 1404, right: 1432 };
  test("macOS: the system's 78 px, or the group beside them, whichever reaches further", () => {
    assert.deepEqual(m.corners({ frame: "mac", fullscreen: false, width: W, menuRight: 0, leftGroup: null, rightGroup: null }), { left: 78, right: 0 });
    assert.deepEqual(m.corners({ frame: "mac", fullscreen: false, width: W, menuRight: 0, leftGroup: left, rightGroup: right }), { left: 170, right: 36 });
  });
  test("macOS in full screen: its buttons hide; the groups still keep theirs", () => {
    assert.deepEqual(m.corners({ frame: "mac", fullscreen: true, width: W, menuRight: 0, leftGroup: null, rightGroup: null }), { left: 0, right: 0 });
    assert.deepEqual(m.corners({ frame: "mac", fullscreen: true, width: W, menuRight: 0, leftGroup: { left: 0, right: 100 }, rightGroup: null }), { left: 100, right: 0 });
  });
  test("Windows and Linux: the menu button and the three buttons, or the groups past them", () => {
    assert.deepEqual(m.corners({ frame: "windows", fullscreen: false, width: W, menuRight: 45, leftGroup: null, rightGroup: null }), { left: 45, right: 138 });
    assert.deepEqual(m.corners({ frame: "windows", fullscreen: false, width: W, menuRight: 45, leftGroup: { left: 45, right: 141.2 }, rightGroup: { left: 1270, right: 1298 } }), { left: 142, right: 170 });
  });
  test("no frame (a browser's window): the groups alone; none shown (a phone), nothing kept", () => {
    assert.deepEqual(m.corners({ frame: null, fullscreen: false, width: W, menuRight: 0, leftGroup: { left: 0, right: 100 }, rightGroup: right }), { left: 100, right: 36 });
    assert.deepEqual(m.corners({ frame: null, fullscreen: false, width: W, menuRight: 0, leftGroup: null, rightGroup: null }), { left: 0, right: 0 });
  });
  test("a group of no width (hidden, a phone's layout) keeps nothing", () => {
    assert.deepEqual(m.corners({ frame: null, fullscreen: false, width: W, menuRight: 0, leftGroup: { left: 0, right: 0 }, rightGroup: { left: 0, right: 0 } }), { left: 0, right: 0 });
  });
});

describe("where the toggles are", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const status = html.slice(html.indexOf('<footer class="status-bar">'), html.indexOf("</footer>"));
  test("in the top row's groups, not in the status bar", () => {
    assert.doesNotMatch(status, /toggle-side|toggle-right/);
    assert.match(html, /<div id="top-left"[^>]*>\s*<button id="toggle-side"[^>]*>\s*<\/button>\s*<span class="top-pill">\s*<button id="nav-back"[^>]*>\s*<\/button>\s*<button id="nav-forward"/);
    assert.match(html, /<div id="top-right"[^>]*>\s*<button id="toggle-right"/);
  });
  test("the left group comes before the side bar and its folder's picker, which is a row under the top row", () => {
    assert.ok(html.indexOf('id="top-left"') < html.indexOf('<aside class="side">'));
    assert.match(html, /<aside class="side">\s*<div class="side-top"><\/div>\s*<header class="side-head">/);
  });
  test("a phone's layout shows no group (its bottom bar is unchanged)", () => {
    const css = readFileSync(new URL("../css/toprow.css", import.meta.url), "utf8");
    assert.match(css, /@media \(max-width: 760px\), \(pointer: coarse\) and \(max-height: 500px\) \{\s*\.top-group, \.side-top, \.frame-strip \{ display: none; \}/);
  });
});

// A pane's tools (2026-12-06, "too many icons"): the "+" and one ⋯, the
// way back from a maximized pane shown only while it is; the rest is the
// ⋯'s menu, its rows with their keys.
describe("a pane's tools", () => {
  const pane = readFileSync(new URL("../src/layout/pane.ts", import.meta.url), "utf8");
  test("only the new note, the restore while maximized, and the ⋯", () => {
    assert.match(pane, /this\.tools\.append\(plus, this\.restore, this\.fold\);/);
    const css = readFileSync(new URL("../css/panels.css", import.meta.url), "utf8");
    assert.match(css, /\.pane-restore \{ display: none; \}\s*\.panes\.maximized \.pane-tools > \.pane-restore \{ display: inline-flex; \}/);
  });
  test("no back or forward of its own: the top row's are the pair", () => {
    assert.doesNotMatch(pane, /backButton|forwardButton/);
  });
  test("a menu row carries its keys; a row without keys stays as it was", () => {
    const row = ["Maximizar painel", () => {}];
    assert.equal(m.keyed(row, "Mod-Shift-m"), row);
    assert.equal(m.keysOf(row), "Mod-Shift-m");
    const plain = ["Abas na vertical", () => {}];
    m.keyed(plain, "");
    assert.equal(m.keysOf(plain), "");
  });
});
