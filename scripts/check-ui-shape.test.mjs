// Tests of the window's shape guardrail (scripts/check-ui-shape.mjs,
// ADR 0126): `node --test scripts/check-ui-shape.test.mjs`. A menu's row
// written by hand, a floating strip that wraps and a field drawn with the
// page's hairline fail.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWERS, HAND, STRIPS, sourceProblems, styleProblems } from "./check-ui-shape.mjs";

const file = (path, text) => ({ path, text });
const elsewhere = "app/ui/src/board/newTool.tsx";

test("a menu's row written by hand fails, however it is written", () => {
  for (const text of [
    '<button type="button" role="menuitem" onClick={run}>Travar</button>',
    '<button\n  type="button"\n  role="menuitemradio"\n>',
    '<button role={on ? "menuitemcheckbox" : "menuitem"}>',
    'b.setAttribute("role", "menuitem");',
    'b.setAttribute("role", check ? "menuitemcheckbox" : "menuitem");',
  ]) {
    assert.equal(sourceProblems(file(elsewhere, text)).length, 1, text);
  }
});

test("the shared row, a query for one and a comment pass", () => {
  for (const text of [
    '<MenuRow icon="lock" label={ws.lock} role="menuitemradio" onClick={run} />',
    'box.querySelector(\'[role="menuitem"]\')?.focus();',
    '// <button role="menuitem">\n/* setAttribute("role", "menuitem") */',
  ]) {
    assert.deepEqual(sourceProblems(file(elsewhere, text)), [], text);
  }
});

test("a listed file holds its count: one more fails, one less asks for a lower count", () => {
  const path = "app/ui/src/winMenu.ts";
  const row = 'b.setAttribute("role", "menuitem");\n';
  assert.equal(HAND[path][0], 1);
  assert.deepEqual(sourceProblems(file(path, row)), []);
  assert.match(sourceProblems(file(path, row + row))[0], /2 menu rows written by hand, 1 allowed/);
  assert.match(sourceProblems(file(path, ""))[0], /lower its count/);
});

test("a floating box that wraps its row fails; the strip of 2026-12-22 is one", () => {
  const css = ".board-edit-balloon { position: absolute; display: flex; flex-wrap: wrap; gap: .25rem; }";
  assert.match(styleProblems(file("app/ui/css/scene.css", css))[0], /\.board-edit-balloon floats and wraps/);
  assert.equal(styleProblems(file("a.css", ".x, .y { position: fixed; flex-flow: row wrap; }")).length, 2);
});

test("a column, a row that does not float and a listed message pass", () => {
  for (const css of [
    ".board-picked { position: absolute; display: flex; flex-direction: column; }",
    ".bar { display: flex; flex-wrap: wrap; }",
    "/* .x { position: absolute; flex-wrap: wrap } */",
    `${Object.keys(STRIPS)[0]} { position: absolute; display: flex; flex-wrap: wrap; }`,
  ]) {
    assert.deepEqual(styleProblems(file("a.css", css)), [], css);
  }
});

test("a field drawn with the page's hairline fails; a control's line, a row and a slider's box pass", () => {
  const bad = '.board-scene-field input[type="text"], .x select:focus { border: 1px solid var(--hair); }';
  assert.equal(styleProblems(file("a.css", bad)).length, 2);
  assert.equal(styleProblems(file("a.css", "textarea { border-color: var(--hair); }")).length, 1);
  for (const css of [
    ".x input { border: 1px solid var(--control-line); }",
    ".x:has(input) { border: 1px solid var(--hair); }",
    ".select-row, .input-with-icon { border: 1px solid var(--hair); }",
    ".x input + label { border: 1px solid var(--hair); }",
  ]) {
    assert.deepEqual(styleProblems(file("a.css", css)), [], css);
  }
});

test("a dialog that dresses its own answers fails; the one shape, a row's place and another box's buttons pass", () => {
  for (const css of [
    ".confirm-actions button { padding: .3rem .7rem; }",
    ".copy-box .confirm-actions button.ghost { font: 500 .84rem var(--ui); }",
    ".x .board-export-actions > .primary { min-height: 44px; }",
  ]) {
    assert.match(styleProblems(file("app/ui/css/panels.css", css))[0], /dresses a dialog's answers/, css);
    assert.deepEqual(styleProblems(file(ANSWERS, css)), [], css);
  }
  for (const css of [
    ".confirm-actions { display: flex; gap: .5rem; padding: .7rem 0; }",
    ".confirm-actions button { color: var(--ink); }",
    ".board-export-row button { padding: .3rem .7rem; }",
  ]) {
    assert.deepEqual(styleProblems(file("app/ui/css/panels.css", css)), [], css);
  }
});
