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
  stdin: { contents: `export * from "./src/screen/pill"; export * from "./src/screen/backStep"; export { browserBack } from "./src/screen/browserBack"; export { screenStrings } from "./src/screen/strings";`, resolveDir: ".", loader: "ts" },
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

describe("the bar not always there: a scroll takes it away and brings it back", () => {
  /** The bar after each place of a scroll that starts at `from`. */
  function walk(from, tops, max = 2000) {
    const roll = { at: from, turn: from };
    let says = null;
    return tops.map((top) => (says = m.rolled(roll, top, max) ?? says));
  }
  test("read on: it goes, once past a small move", () => {
    assert.deepEqual(walk(300, [310, 320, 324, 400]), [null, null, "away", "away"]);
  });
  test("scrolled back up a little, wherever the page is: it comes", () => {
    assert.deepEqual(walk(300, [900, 895, 890, 700]), ["away", "away", "back", "back"]);
  });
  test("counted from where the page turned, not from where the finger came down", () => {
    assert.deepEqual(walk(300, [900, 880, 890, 903, 904]), ["away", "back", "back", "back", "away"]);
  });
  test("a finger's tremble says nothing", () => {
    assert.deepEqual(walk(300, [304, 299, 303, 298]), [null, null, null, null]);
  });
  test("at the top it is there", () => {
    assert.deepEqual(walk(40, [100, 0]), ["away", "back"]);
  });
  test("iOS's spring past the end is no turn, and past the top no reading on", () => {
    assert.deepEqual(walk(1900, [2000, 2060, 2030, 2000]), ["away", "away", "away", "away"]);
    assert.deepEqual(walk(5, [-60, -30, 0]), ["back", "back", "back"]);
  });
  test("a page that is all but in sight keeps it", () => {
    assert.deepEqual(walk(0, [30, 60], 60), ["back", "back"]);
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
  test("read on, it sinks under the screen's foot, and takes no finger meanwhile; still where motion is reduced", () => {
    assert.match(phone, /html\.bar-away:not\(\.phone-bar-on\) \.bottom-bar \{\s*opacity: 0; translate: 0 calc\(var\(--pill-top\) \+ 8px\); visibility: hidden; pointer-events: none;/);
    const still = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    assert.match(still, /html\.bar-away:not\(\.phone-bar-on\) \.bottom-bar-item \.icon \{ transition: none; translate: none; \}/);
  });
  test("not always there is not never: no rule leaves it undrawn for the switch alone", () => {
    for (const f of ["css/phonehead.css", "css/pill.css", "css/screen.css"]) assert.doesNotMatch(readFileSync(f, "utf8"), /html:not\(\.phone-bar-on\) \.bottom-bar \{ display: none/, f);
  });
  test("solid paper where less transparency is asked", () => {
    assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.bottom-bar \{ background: var\(--paper-2\); -webkit-backdrop-filter: none; backdrop-filter: none; \}/);
  });
});

describe("the browser's Back on a phone goes back inside the window", () => {
  // The VTT review of 2026-12-22: from a sheet over the map it left Verso,
  // for the invitation already used.
  function browser({ touch = true, steps = 0 } = {}) {
    // A browser's history: the page before, and this page's entry.
    const entries = [{ url: "/before", state: null, page: "before" }, { url: "/?folder=f1", state: null, page: "verso" }];
    const b = { entries, at: 1, steps, stepped: 0, folder: "f1" };
    const host = {
      state: () => entries[b.at].state,
      replace: (state, url) => (entries[b.at] = { url, state, page: "verso" }),
      push: (state, url) => {
        entries.length = b.at + 1;
        entries.push({ url, state, page: "verso" });
        b.at += 1;
      },
      leave: () => (b.at -= 1),
      touch: () => touch,
    };
    const back = m.browserBack(host, () => (b.steps > 0 ? ((b.steps -= 1), (b.stepped += 1), true) : false), () => `/?folder=${b.folder}`);
    b.tap = back.arm;
    b.back = () => {
      b.at -= 1;
      if (entries[b.at].page === "verso") back.popped();
    };
    b.here = () => entries[b.at];
    return b;
  }
  test("each Back closes one thing, and only then the page before", () => {
    const b = browser({ steps: 2 });
    b.tap();
    b.back();
    assert.equal(b.here().page, "verso");
    b.back();
    assert.equal(b.stepped, 2);
    assert.equal(b.here().page, "verso");
    b.back();
    assert.equal(b.here().page, "before");
  });
  test("touches add no more entries than one", () => {
    const b = browser();
    for (let i = 0; i < 5; i++) b.tap();
    assert.equal(b.entries.length, 3);
  });
  test("a reload after a Back opens the folder shown, not the one it began on", () => {
    const b = browser({ steps: 1 });
    b.tap();
    b.folder = "f2";
    b.back();
    assert.equal(b.here().url, "/?folder=f2");
  });
  test("a computer's browser is left as it is", () => {
    const b = browser({ touch: false, steps: 3 });
    b.tap();
    assert.equal(b.entries.length, 2);
    b.back();
    assert.equal(b.here().page, "before");
    assert.equal(b.stepped, 0);
  });
  test("the invitation's page leaves the history once it is used", () => {
    for (const file of ["src/web/inviteJoin.ts", "src/web/pages.ts"]) assert.doesNotMatch(readFileSync(file, "utf8"), /location\.href = (landing|next)\(/, file);
  });
});
