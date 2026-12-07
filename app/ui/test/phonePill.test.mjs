// The phone's bar of verbs as a floating pill (the maintainer's variant B,
// 2026-12-07; src/screen/pill.ts, css/pill.css): five marks in the bar's
// order with Voltar out, named in both languages; it steps aside while the
// keyboard is up; and Android's Back, after closing what is open, steps
// back through the focused pane before it leaves the app
// (src/screen/backStep.ts). The pill on screen is tried in
// e2e/phone-pill.spec.mjs.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: `export * from "./src/screen/pill"; export * from "./src/screen/backStep"; export { screenStrings } from "./src/screen/strings";`, resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/phonePill.test-bundle.mjs",
  logLevel: "error",
});
const m = await import("./.bundles/phonePill.test-bundle.mjs");

describe("the pill's verbs", () => {
  test("five, in the bar's order, Voltar out", () => {
    assert.deepEqual(m.BAR_VERBS.map((v) => v.id), ["files", "search", "new", "commands", "panel"]);
  });
  test("named in Portuguese and in English", () => {
    assert.deepEqual(m.barWords(m.screenStrings.pt), ["Arquivos", "Buscar", "Nova nota", "Comandos", "Painel"]);
    assert.deepEqual(m.barWords(m.screenStrings.en), ["Files", "Search", "New note", "Commands", "Panel"]);
  });
  test("each keeps the class the rest of the window finds it by", () => {
    const cls = Object.fromEntries(m.BAR_VERBS.map((v) => [v.id, v.cls.split(" ")]));
    assert.ok(cls.files.includes("bar-files"));
    assert.ok(cls.new.includes("bar-write"));
    assert.ok(cls.commands.includes("bar-commands"));
    assert.ok(cls.panel.includes("bar-right"));
    for (const id of ["search", "new", "commands"]) assert.ok(cls[id].includes("bar-folder"), id);
  });
  test("the frame draws no back button of its own any more", () => {
    const frame = readFileSync("src/screen/frame.ts", "utf8");
    assert.doesNotMatch(frame, /barBack|arrowLeft|fitBar|ResizeObserver/);
  });
});

describe("the keyboard up: the pill steps aside", () => {
  const field = (tagName, extra = {}) => ({ tagName, ...extra });
  test("a field that types, on a touch screen", () => {
    assert.equal(m.keyboardUp(field("TEXTAREA"), true, 0), true);
    assert.equal(m.keyboardUp(field("INPUT", { type: "search" }), true, 0), true);
    assert.equal(m.keyboardUp(field("DIV", { isContentEditable: true }), true, 0), true);
  });
  test("not for a control that brings no keyboard, nor a read-only or disabled field", () => {
    for (const type of ["checkbox", "radio", "range", "button", "color", "file"]) assert.equal(m.keyboardUp(field("INPUT", { type }), true, 0), false, type);
    assert.equal(m.keyboardUp(field("INPUT", { readOnly: true }), true, 0), false);
    assert.equal(m.keyboardUp(field("TEXTAREA", { disabled: true }), true, 0), false);
    assert.equal(m.keyboardUp(field("BUTTON"), true, 0), false);
    assert.equal(m.keyboardUp(null, true, 0), false);
  });
  test("a fine pointer types on a keyboard of its own: the pill stays", () => {
    assert.equal(m.keyboardUp(field("TEXTAREA"), false, 0), false);
  });
  test("the screen says a keyboard covers the foot (iOS): up, whatever has the focus", () => {
    assert.equal(m.keyboardUp(null, false, 300), true);
  });
});

describe("Android's Back, in its order", () => {
  const all = { closed: true, layer: true, drawer: true, history: true };
  test("what Escape closed comes first", () => {
    assert.equal(m.backStep(all), "closed");
  });
  test("then a layer that stays keeps the app, before the drawer and the history", () => {
    assert.equal(m.backStep({ ...all, closed: false }), "stay");
  });
  test("then the drawer closes, before the pane steps back", () => {
    assert.equal(m.backStep({ ...all, closed: false, layer: false }), "drawer");
  });
  test("then the focused pane steps back through its history", () => {
    assert.equal(m.backStep({ closed: false, layer: false, drawer: false, history: true }), "history");
  });
  test("the app is left only with nothing open and no step back", () => {
    assert.equal(m.backStep({ closed: false, layer: false, drawer: false, history: false }), "leave");
  });
});

describe("the pill's layout (css/pill.css)", () => {
  const css = readFileSync("css/pill.css", "utf8");
  const PHONE = "@media (max-width: 760px), (pointer: coarse) and (max-height: 500px) {";
  const phone = css.slice(css.indexOf(PHONE));
  test("not drawn off a phone: the tablet and the desktop are unchanged", () => {
    assert.match(css.slice(0, css.indexOf(PHONE)), /\n\.bottom-bar \{ display: none; \}/);
  });
  test("on a phone it floats over the page, by one measure of room", () => {
    assert.match(phone, /\.bottom-bar \{\s*position: fixed;/);
    assert.match(phone, /--pill-room: calc\(var\(--pill-top\) \+ \.75rem\)/);
    assert.match(readFileSync("css/screen.css", "utf8"), /\.sheet \{ padding-bottom: calc\(max\(6rem, var\(--pill-room, 0px\) \+ 1rem\) \+ var\(--keyboard, 0px\)\); \}/);
  });
  test("it steps aside with the keyboard and with a drawer out", () => {
    assert.match(phone, /html\.keyboard-up \.bottom-bar, body\.side-open \.bottom-bar, body\.right-open \.bottom-bar \{\s*opacity: 0;[^}]*visibility: hidden;/);
  });
  test("solid paper where less transparency is asked", () => {
    assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.bottom-bar \{ background: var\(--paper-2\); -webkit-backdrop-filter: none; backdrop-filter: none; \}/);
  });
});
