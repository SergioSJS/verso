#!/usr/bin/env node
// The window's menus and floating boxes keep one shape (ADR 0126). The icon
// of a menu's row is held by the types (`RowIcon` in app/ui/src/icons.ts,
// `MenuItem` in menu.ts: a row without one does not compile); this holds what
// no type can see:
//
// 1. a menu's row is the shared one, never written by hand: `role="menuitem"`
//    on a raw element only in the files of HAND, each with its reason;
// 2. no floating box lays its buttons side by side and wraps them: a rule of
//    app/ui/css with `position: absolute` or `fixed` and `flex-wrap: wrap`
//    fails, but for the messages of STRIPS (words and their answer);
// 3. a field is not drawn with the page's hairline: a rule of app/ui/css for
//    an input, a select or a textarea with `border: … var(--hair)` fails. The
//    line of a control is `--control-line`, 3:1 on every paper (base.css).
// 4. the answers of a dialog have one shape: only ANSWERS says how a button of
//    one of ROWS looks; another file's rule that gives it a font, a padding, a
//    height, a line or a radius fails.
//
// Node and git only. Tests: scripts/check-ui-shape.test.mjs.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Files that write a menu's row themselves: how many, and why. */
export const HAND = {
  "app/ui/src/menu.ts": [1, "the window's own menu: the shared row itself"],
  "app/ui/src/board/vttUi.tsx": [1, "the board's own menu: the shared row itself"],
  "app/ui/src/winMenu.ts": [1, "the menu bar of Windows and Linux, as the system draws it"],
  "app/ui/src/board/hiddenLayer.tsx": [1, "a row inside Excalidraw's right-click menu, whose rows have no icon"],
  "app/ui/src/board/tools.tsx": [1, "a row inside Excalidraw's main menu, in its clothes, with its icon"],
  "app/ui/src/statblock/editor/shell.ts": [1, "a block's kind with a line on what it is, under its icon and name"],
  "app/ui/src/board/tokenPanel.tsx": [4, "the answers to a question, and a size's less and more"],
};

/** Floating boxes that may wrap: a message and its answer, never a menu. */
export const STRIPS = {
  ".board-hidden-ask": "a question on what is hidden, and its answers",
  ".look-offer": "the offer of a look, and its answers",
  ".board-map-guard-ask": "the map guard's question, and its answers",
  ".board-map-guard-chip": "the map guard's notice, and its button",
};

/** The style sheet that dresses a dialog's answers, and the rows it dresses. */
export const ANSWERS = "app/ui/css/answers.css";
export const ROWS = ["confirm-actions", "conflict-actions", "web-actions", "look-offer", "embed-gate-actions", "board-card-gate-actions", "board-export-actions", "board-token-dialog-actions"];
const ANSWER = new RegExp(`\\.(?:${ROWS.join("|")})(?![\\w-]).*[\\s>](?:button|\\.(?:save|ghost|primary|btn|vtt-btn))(?![\\w-])[^\\s>+~]*$`);
const SHAPE = /(?:^|[;\s])(?:font(?:-size|-weight)?|padding(?:-block|-inline)?|(?:min-)?height|border(?:-radius|-width)?|line-height|letter-spacing):/;

const RAW = [/<(?:button|div|a|li|label)\b[^<]*?\brole=(?:"menuitem\w*"|\{[^}]*"menuitem)/gs, /setAttribute\(\s*"role",[^)]*"menuitem/g];

/** What is wrong in a source file of the window. */
export function sourceProblems({ path, text }) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
  const found = RAW.reduce((n, re) => n + (bare.match(re)?.length ?? 0), 0);
  const max = HAND[path]?.[0] ?? 0;
  if (found > max) return [`${path}: ${found} menu row${found > 1 ? "s" : ""} written by hand, ${max} allowed: use MenuRow (board/vttUi.tsx), PickedMenu (board/pickedMenu.tsx) or showMenu (menu.ts)`];
  if (found < max) return [`${path}: ${found} menu row${found === 1 ? "" : "s"} written by hand, ${max} allowed: lower its count in scripts/check-ui-shape.mjs`];
  return [];
}

/** What is wrong in a style sheet. */
export function styleProblems({ path, text }) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  for (const [, selectors, body] of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (path !== ANSWERS && SHAPE.test(body)) {
      for (const s of selectors.split(",").map((x) => x.trim())) {
        if (ANSWER.test(s)) out.push(`${path}: ${s} dresses a dialog's answers: their one shape is ${ANSWERS}`);
      }
    }
    if (/border(-color)?:[^;]*var\(--hair\)/.test(body)) {
      for (const s of selectors.split(",").map((x) => x.trim())) {
        if (/(^|[\s>+~])(input|select|textarea)(?![\w-])[^\s>+~]*$/.test(s)) out.push(`${path}: ${s} is a field drawn with the page's hairline: its line is var(--control-line)`);
      }
    }
    if (!/position:\s*(absolute|fixed)/.test(body) || !/flex-wrap:\s*wrap|flex-flow:[^;]*\bwrap\b/.test(body)) continue;
    for (const s of selectors.split(",").map((x) => x.trim())) {
      if (!(s in STRIPS)) out.push(`${path}: ${s} floats and wraps its row: one thing on each line, in a column (flex-direction: column)`);
    }
  }
  return out;
}

function main() {
  process.chdir(fileURLToPath(new URL("..", import.meta.url)));
  const files = execFileSync("git", ["ls-files", "-z", "--", "app/ui/src", "app/ui/css", "app/ui/style.css"], { encoding: "utf8" }).split("\0");
  const read = (path) => ({ path, text: readFileSync(path, "utf8") });
  const sources = files.filter((f) => /\.tsx?$/.test(f) && !/^app\/ui\/src\/(bindings|demoVault|demoVaultEn)\.ts$/.test(f));
  const styles = files.filter((f) => f.endsWith(".css"));
  const problems = [...sources.map(read).flatMap(sourceProblems), ...styles.map(read).flatMap(styleProblems)];
  for (const gone of Object.keys(HAND).filter((f) => !sources.includes(f))) problems.push(`scripts/check-ui-shape.mjs names ${gone}, which is not there`);
  if (problems.length > 0) {
    for (const p of problems) console.log(`${p} (ADR 0126)`);
    process.exit(1);
  }
  console.log(`menus and floating boxes: ok, ${sources.length} sources and ${styles.length} style sheets`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
