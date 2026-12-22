// Every refusal says one status line (the real-app test of 2026-11-21, I5
// and UX 1): a player's drag of a token not hers, and the eraser of one who
// only sees the board over a stroke not hers, were taken back in silence.
// The words in both languages, and the places that say them.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/moveStrings.ts", "src/board/annotateStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/refusals",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { refusedMoveLine } = await import("./.bundles/refusals/moveStrings.mjs");
const { refusedInsideLine } = await import("./.bundles/refusals/annotateStrings.mjs");

test("a token not hers, a stroke not hers: one line each, in both languages, never whose", () => {
  assert.equal(refusedMoveLine("not your token", "pt-BR"), "Esse token não é seu.");
  assert.equal(refusedMoveLine("not your token", "en"), "That token is not yours.");
  assert.equal(refusedInsideLine("not your stroke", "pt-BR"), "Esse traço não é seu.");
  assert.equal(refusedInsideLine("not your stroke", "en"), "That stroke is not yours.");
});

test("the drag and the eraser say it", () => {
  const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
  assert.match(read("board/tokensMode.tsx"), /if \(el\) live\.current\.notMine\?\.\(\);/);
  assert.match(read("board/railLayer.tsx"), /notMine=\{kind === "tokens" \? \(\) => d\.mv\.tell\(host\.looks\?\.said \?\? d\.mv\.ms\.notYours\)/);
  const room = read("boardRoom.ts");
  assert.match(room, /this\.handlers\.refused\?\.\(NOT_YOUR_TOKEN\)/);
  assert.match(room, /this\.handlers\.refused\?\.\(NOT_YOUR_STROKE\)/);
});

test("a player's window never asks the shares she cannot use (real-app 2026-11-21 M12)", () => {
  const s = readFileSync(new URL("../src/shares.ts", import.meta.url), "utf8");
  const load = s.slice(s.indexOf("export async function loadShares"));
  assert.ok(load.indexOf('a.seat === "player" || a.seat === "visitor"') < load.indexOf("commands.shareList()"), "asked only after the seat is known not a player's");
});

test("the foot's fading hint takes its height with it, never a tall empty box beside the status (real-app 2026-11-21 M8)", () => {
  const css = readFileSync(new URL("../css/rail.css", import.meta.url), "utf8");
  assert.match(css, /@keyframes board-hint-out \{ to \{[^}]*max-width: 0; max-height: 0;/);
});

test("the target said in the status line too, so an older one never stays (real-app 2026-11-21 M3)", () => {
  const rail = readFileSync(new URL("../src/board/railLayer.tsx", import.meta.url), "utf8");
  assert.match(rail, /const sayTarget = \(line: string\): void => \{\n\s+setSaid\(line\);\n\s+host\.status\(line\);/);
  assert.doesNotMatch(rail, /setSaid\(mine\.includes\(id\)/);
});

test("the scene chip: Dia, Penumbra, Escuro as one choice with the level checked; Clima › a submenu (real-app 2026-11-21 UX 4, UX 5, M1)", () => {
  const t = readFileSync(new URL("../src/board/tableLayer.tsx", import.meta.url), "utf8");
  assert.match(t, /\[\["daylight", SUN\], \["dim", HALF\], \["dark", MOON\]\]/);
  assert.match(t, /checked: dl\.level === level/);
  assert.match(t, /label: `\$\{as\.weather\} ›`[^\n]*sub,/);
  const bar = readFileSync(new URL("../src/board/playBar.tsx", import.meta.url), "utf8");
  assert.match(bar, /if \(it\.sub\) return setSubOf\(it\);/);
  assert.match(bar, /opens=\{it\.sub !== undefined\}/);
  const row = readFileSync(new URL("../src/board/vttUi.tsx", import.meta.url), "utf8");
  assert.match(row, /aria-haspopup=\{p\.opens \? "menu" : undefined\}/);
});

test("the board takes the keys on landing, on a scene chosen and on closing the help; its ring is quiet (real-app 2026-11-21 UX 10, M2)", () => {
  const rp = readFileSync(new URL("../src/board/railPlay.tsx", import.meta.url), "utf8");
  // First landing (a board just opened), a call's landing (just opened
  // when it is the board's first), go to mine, help closed.
  assert.equal((rp.match(/d\.focus\?\.\(true\);/g) ?? []).length, 1, "first landing");
  assert.equal((rp.match(/d\.focus\?\.\(want\.first\);/g) ?? []).length, 1, "a call's landing");
  assert.equal((rp.match(/d\.focus\?\.\(\);/g) ?? []).length, 2, "go to mine, help closed");
  const tl = readFileSync(new URL("../src/board/tableLayer.tsx", import.meta.url), "utf8");
  assert.match(tl, /window\.requestAnimationFrame\(\(\) => focusBoard\(\)\);/);
  // The layer drawn a frame after her first landing: looked for again.
  assert.match(tl, /else if \(tries > 0\) window\.requestAnimationFrame\(\(\) => focusBoard\(opened, tries - 1\)\);/);
  // Fable 2026-11-22 ui M7: from outside the board's tab only a board just
  // opened takes the focus.
  assert.match(tl, /if \(!opened && a && a !== document\.body && !tab\?\.contains\(a\)\) return;/);
  assert.match(tl, /focus: focusBoard,/);
  const css = readFileSync(new URL("../css/rail.css", import.meta.url), "utf8");
  assert.match(css, /\.board-tokens-mode:focus-visible \{ box-shadow: inset 0 0 0 2px color-mix\(in oklch, var\(--ink\) 38%, transparent\); \}/);
});

test("the empty board's right click in Tokens mode offers Watabou, Colar and Marcar ponto to who runs the scenes (real-app 2026-11-21 UX 6)", () => {
  const rl = readFileSync(new URL("../src/board/railLayer.tsx", import.meta.url), "utf8");
  assert.match(rl, /emptyItems=\{kind === "tokens" && bits\?\.runs \? emptyItems : undefined\}/);
  assert.match(rl, /id: "import"[\s\S]*id: "paste"[\s\S]*id: "ping"/);
  const tm = readFileSync(new URL("../src/board/tokensMode.tsx", import.meta.url), "utf8");
  assert.match(tm, /const items = p\.emptyItems\?\.\(at, \{ x: e\.clientX, y: e\.clientY \}\) \?\? \[\];/);
});

test("the scene sound's pop-out stays after choosing, Tocar next; tocando only once it starts (real-app 2026-11-21 UX 9, M9)", () => {
  const sub = readFileSync(new URL("../src/board/subRail.tsx", import.meta.url), "utf8");
  assert.match(sub, /closest\?\.\("\.confirm, \[role='dialog'\], \[role='alertdialog'\]"\)\) return;/);
  const layer = readFileSync(new URL("../src/board/soundLayer.tsx", import.meta.url), "utf8");
  assert.match(layer, /querySelector<HTMLElement>\('\[data-testid="board-sound-play"\]'\)\?\.focus\(\)/);
  assert.match(layer, /const ok = await starts;\n\s+if \(ok !== false\) say\(ss\.said\(target\.name, true\)\);/);
  const amb = readFileSync(new URL("../src/table/sound/ambience.ts", import.meta.url), "utf8");
  assert.match(amb, /started: \(\) => \{\n\s+setBlocked\(false\);[\s\S]{0,120}?settleStart\(true\);/);
  assert.match(amb, /settleStart\(false\);/);
});

test("the phone: one undo on a board with a scene; no Trocar arquivo where the card is not hers to change (real-app 2026-11-21 M13)", () => {
  const css = readFileSync(new URL("../css/boardphone.css", import.meta.url), "utf8");
  // The top bar's undo only: its redo stays, the only one a phone has
  // (Fable 2026-11-22 ui I2).
  assert.match(css, /html:has\(\.leaf\.board-face:not\(\[hidden\]\) \.board-table-bar\) \.phone-head \.phone-undo \{ display: none; \}/);
  assert.doesNotMatch(css, /\.board-table-bar\) \.phone-head \.phone-(hist|redo) \{ display: none; \}/);
  const view = readFileSync(new URL("../src/board/view.tsx", import.meta.url), "utf8");
  assert.match(view, /relink=\{!tokenInPlay && mayRelink\(selectedData\) \? relink : undefined\}/);
  assert.match(view, /if \(readOnly \|\| asReader !== null \|\| host\.room\?\.reader === true\) return false;/);
});

test("a reader's pen: a choice, never 'Caneta: desligado'; her first stroke kept until her scenes are known (real-app 2026-11-21 M4)", () => {
  const rail = readFileSync(new URL("../src/board/modeRail.tsx", import.meta.url), "utf8");
  assert.match(rail, /toggle=\{t\.pressed !== undefined && !t\.choice\}/);
  assert.match(readFileSync(new URL("../src/board/railLayer.tsx", import.meta.url), "utf8"), /pressed: readerTool === t\.id,[\s\S]{0,200}choice: true,/);
  const room = readFileSync(new URL("../src/boardRoom.ts", import.meta.url), "utf8");
  assert.match(room, /this\.early = \{ scene, user: true, background \};/);
  assert.match(room, /if \(early && this\.open_\.length > 0\) this\.scene\(early\.scene, early\.background, true\);/);
});

test("a name gone a moment from the room is still named a little (real-app 2026-11-21 M14)", () => {
  const c = readFileSync(new URL("../src/collab.ts", import.meta.url), "utf8");
  assert.match(c, /const PRESENCE_GRACE_MS = 5000;/);
  assert.match(c, /const left = Math\.max\(PRESENCE_GRACE_MS - \(now - at\), this\.graceTill - now\);\n\s+if \(left > 0\) \{\n\s+names\.add\(n\);/);
  // The held name's end is what the presence was last told: the same
  // person back is a change (e2e notify.spec "presence: by default").
  assert.match(c, /this\.graceTimer = undefined;[\s\S]{0,300}this\.seen = this\.others\(\);\n\s+this\.handlers\.presence\?\.\(\);/);
  // Fable 2026-11-22 ui M11: the wait is to the soonest held name's end
  // (two names gone 3 s apart: the second was held up to 10 s), and leaving
  // the room ends it (it called others() on a destroyed awareness).
  assert.match(c, /soonest = Math\.min\(soonest, left\)/);
  assert.match(c, /window\.clearTimeout\(this\.graceTimer\);\n\s+this\.graceTimer = window\.setTimeout\(/);
  assert.match(c, /leave\(\): void \{[\s\S]{0,200}window\.clearTimeout\(this\.graceTimer\);/);
});
