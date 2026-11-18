// A selected token's HUD (the maintainer's test of 2026-11-18: "quando
// clica no token aparecem botões flutuantes em volta"), the parts with no
// DOM: where its columns and its hit points' pill go round the token —
// never over it, inside the pane, a column moved to the other side near an
// edge, a strip where the ring does not fit, nothing with the token out of
// the pane — and its words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/panelPlace.ts", "src/board/tokenPanelStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenHud",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const { placeHud, HUD_INSET, HUD_MENU } = await import("./.bundles/tokenHud/panelPlace.mjs");
const { tokenPanelStrings } = await import("./.bundles/tokenHud/tokenPanelStrings.mjs");

const GM = { btn: 32, left: 2, right: 1, pill: { width: 110, height: 32 } };
const W = 1500;
const H = 1000;
const tok = (left, top, side = 70) => ({ left, top, width: side, height: side });

/** The rectangles a placed HUD covers, in the pane's pixels. */
function rects(at, s) {
  const col = (n) => n * s.btn + (n - 1) * 6;
  const out = [];
  if (at.left) out.push({ name: "left", x: at.left.x, y: at.left.y, w: s.btn, h: col(s.left) });
  if (at.right) out.push({ name: "right", x: at.right.x, y: at.right.y, w: s.btn, h: col(s.right) });
  if (at.pill) out.push({ name: "pill", x: at.pill.x, y: at.pill.y, w: s.pill.width, h: s.pill.height });
  return out;
}
const overlaps = (r, t) => r.x < t.left + t.width && r.x + r.w > t.left && r.y < t.top + t.height && r.y + r.h > t.top;
const inside = (r, w, h) => r.x >= HUD_INSET - 1e-9 && r.y >= HUD_INSET - 1e-9 && r.x + r.w <= w - HUD_INSET + 1e-9 && r.y + r.h <= h - HUD_INSET + 1e-9;

describe("The token's HUD, placed", () => {
  test("in the open: a column on each side, centred on the token, the pill above; none over the token", () => {
    const t = tok(700, 400);
    const at = placeHud(t, W, H, GM);
    assert.equal(at.mode, "ring");
    const [l, r, p] = rects(at, GM);
    assert.ok(l.x + l.w <= t.left, "left column left of the token");
    assert.ok(r.x >= t.left + t.width, "right column right of the token");
    assert.ok(p.y + p.h <= t.top, "the pill above");
    assert.equal(Math.round(l.y + l.h / 2), 435);
    assert.equal(Math.round(p.x + p.w / 2), 735);
    for (const x of [l, r, p]) assert.equal(overlaps(x, t), false, x.name);
    // The HUD's own box holds every part.
    for (const x of [l, r, p]) assert.ok(x.x >= at.box.left && x.y >= at.box.top && x.x + x.w <= at.box.left + at.box.width && x.y + x.h <= at.box.top + at.box.height);
  });

  test("at the pane's left edge the left column goes to the right, beside the other one", () => {
    const t = tok(10, 400);
    const at = placeHud(t, W, H, GM);
    assert.equal(at.mode, "ring");
    assert.ok(at.left.x > at.right.x, "beyond the right column");
    assert.ok(at.right.x >= t.left + t.width);
    for (const x of rects(at, GM)) {
      assert.equal(overlaps(x, t), false, x.name);
      assert.ok(inside(x, W, H), x.name);
    }
  });

  test("at the right edge the ⋯ column goes to the left, and its menu opens leftwards", () => {
    const t = tok(1420, 400);
    const at = placeHud(t, W, H, GM);
    assert.equal(at.mode, "ring");
    assert.ok(at.right.x + 32 <= at.left.x + 1e-9 || at.right.x < at.left.x, "the ⋯ column beyond the left one");
    assert.ok(at.left.x + 32 <= t.left);
    // Its menu opens leftwards, inside the pane.
    assert.ok(at.menu.left < 0);
    const mx = at.right.x + at.menu.left;
    assert.ok(mx >= HUD_INSET && mx + HUD_MENU.width <= W - HUD_INSET);
    for (const x of rects(at, GM)) assert.equal(overlaps(x, t), false, x.name);
  });

  test("at the top the pill goes below; near the bottom the columns are held inside and the menu opens upwards", () => {
    const top = placeHud(tok(700, 12), W, H, GM);
    assert.ok(top.pill.y >= 12 + 70);
    const low = placeHud(tok(700, 940), W, H, GM);
    assert.equal(low.mode, "ring");
    for (const x of rects(low, GM)) assert.ok(inside(x, W, H), x.name);
    assert.equal(low.menu.up, true);
    assert.ok(low.right.y + 32 - low.menu.top - HUD_MENU.height >= HUD_INSET);
  });

  test("a token wider than the pane, or a phone zoomed in: one strip at the foot", () => {
    assert.equal(placeHud(tok(-200, 100, 1900), W, H, GM).mode, "strip");
    const phone = { btn: 44, left: 2, right: 1, pill: { width: 130, height: 44 } };
    assert.equal(placeHud(tok(40, 200, 320), 390, 844, phone).mode, "strip");
    // The same phone at a lower zoom: the ring fits.
    const ring = placeHud(tok(150, 300, 60), 390, 844, phone);
    assert.equal(ring.mode, "ring");
    for (const x of rects(ring, phone)) assert.ok(inside(x, 390, 844), x.name);
    // No side has the menu's room: it opens under its button, inside the pane.
    const mx = ring.right.x + ring.menu.left;
    assert.ok(mx >= HUD_INSET && mx + HUD_MENU.width <= 390 - HUD_INSET, `menu at ${mx}`);
    assert.equal(ring.menu.top, 44 + 6);
    assert.equal(ring.menu.up, false);
  });

  test("a token out of the pane, or nothing to show: not drawn", () => {
    assert.equal(placeHud(tok(-300, 400), W, H, GM).mode, "none");
    assert.equal(placeHud(tok(700, 1200), W, H, GM).mode, "none");
    assert.equal(placeHud(tok(700, 400), W, H, { btn: 32, left: 0, right: 0, pill: null }).mode, "none");
  });

  test("a player: her sheet on the left, no ⋯; her pill when she edits the note", () => {
    const at = placeHud(tok(700, 400), W, H, { btn: 32, left: 1, right: 0, pill: { width: 110, height: 32 } });
    assert.equal(at.mode, "ring");
    assert.equal(at.right, null);
    assert.ok(at.left && at.pill);
  });
});

describe("The HUD's words", () => {
  test("in both languages, the same keys", () => {
    const pt = tokenPanelStrings("pt-BR");
    const en = tokenPanelStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.equal(pt.hpSheet, "PV da ficha");
    assert.equal(pt.hpToken, "PV deste token");
    assert.equal(en.hpToken, "HP (this token)");
    assert.equal(pt.removeAsk("Ana"), "Tirar Ana do board? A nota continua na pasta.");
    assert.equal(en.removeAsk("Ana"), "Take Ana off the board? The note stays in the folder.");
    assert.equal(pt.show, "Mostrar aos jogadores");
    assert.equal(en.more, "More token actions");
  });
});
