// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How much of the window is the work and how much is the frame around it
// (the space audit of 2026-11-20, ADR 0076 "The chrome gives the room
// back"): a point every 8 px, and what is on top there. "Useful" is the
// board's map and a note's text column; the paper beside the text is
// neither. The groups are the audit's, first match wins.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const CHROME = [
  ["ribbon", "nav.ribbon"],
  ["sidebar", "aside.side, .side-divider, .drawer-veil"],
  ["right", "aside.right"],
  ["notices", ".work-notices"],
  ["tabs", ".pane .tabs"],
  ["head", ".leaf-head"],
  ["scene-bar", ".board-play-bar"],
  ["status", "footer.status-bar"],
  ["phone-bar", "nav.bottom-bar"],
  ["title-props", ".note-sheet .title-row, .note-sheet .props"],
  ["ex-top", ".Island.App-toolbar, .board-ex-tools, .main-menu-trigger, .App-toolbar"],
  ["ex-foot", ".zoom-actions, .undo-redo-buttons, .help-icon, .disable-zen-mode"],
  ["rail", ".board-rail, .board-sub"],
  ["hint", ".board-edit-foot, .board-play-help, .board-play-zoom"],
  ["focus-exit", ".focus-exit"],
];
const USEFUL = [
  ["useful-canvas", ".board-canvas, .board-play-stage"],
  ["useful-text", ".preview, .cm-content, .cm-editor"],
  ["sheet-margin", ".note-sheet"],
];

/** The share of each group, in per cent of the window's points. */
export async function measure(page) {
  return page.evaluate(([CHROME, USEFUL]) => {
    const W = innerWidth, H = innerHeight, step = 8, counts = {};
    const all = [...CHROME, ...USEFUL];
    for (let y = step / 2; y < H; y += step) {
      for (let x = step / 2; x < W; x += step) {
        const el = document.elementFromPoint(x, y);
        if (!el) continue;
        let g = "other";
        for (const [n, s] of all) if (el.closest(s)) { g = n; break; }
        counts[g] = (counts[g] || 0) + 1;
      }
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const pct = {};
    for (const k in counts) pct[k] = +((100 * counts[k]) / total).toFixed(1);
    const useful = +((pct["useful-canvas"] || 0) + (pct["useful-text"] || 0)).toFixed(1);
    return { W, H, pct, useful };
  }, [CHROME, USEFUL]);
}

/** Where a run leaves its measures and pictures: in Docker the mounted
 *  results folder (scripts/check-e2e.sh copies the rest back only on a
 *  failure), else e2e/results. */
export function outDir() {
  const dir = existsSync("/out/e2e") ? "/out/e2e/space" : "e2e/results/space";
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function keep(name, data) {
  writeFileSync(`${outDir()}/${name}.json`, JSON.stringify(data, null, 1));
}

/** The chrome's controls on screen that are covered, cut by the window or
 *  laid over one another: each visible button of the header rows, the tab
 *  bar, the status bar and the focus mode's corner, tested on the painted
 *  pixels — what lies at its middle is itself or inside it. */
export async function faults(page) {
  return page.evaluate(() => {
    const W = innerWidth, H = innerHeight, out = [];
    const sel = ".leaf:not([hidden]) .leaf-head button, .pane .tabs button, .status-bar button, .focus-exit, .ribbon button, .phone-head button";
    const seen = [...document.querySelectorAll(sel)].filter((b) => {
      const r = b.getBoundingClientRect();
      // (A path's folders slide out under its fade, inside its clipped box, by design.)
      return r.width > 2 && r.height > 2 && b.checkVisibility({ visibilityProperty: true, opacityProperty: false }) && !b.closest("[hidden], .menu") && !b.matches(".crumbs .crumb");
    });
    const name = (b) => (b.getAttribute("aria-label") || b.title || b.textContent || b.className).trim().slice(0, 30);
    for (const b of seen) {
      const r = b.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) { out.push(`${name(b)}: outside the window`); continue; }
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!at || !(b === at || b.contains(at))) out.push(`${name(b)}: covered by ${at ? at.className || at.tagName : "nothing"}`);
    }
    return out;
  });
}
