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

  test("bars at the pane's foot: the ⋯ menu ends above them, its height held to the room it has", () => {
    const phone = { btn: 44, left: 2, right: 1, pill: { width: 130, height: 44 } };
    const none = placeHud(tok(150, 300, 60), 390, 844, phone);
    // A tool bar and its sub-rail of 90 px: the menu's room is 90 px less.
    const foot = placeHud(tok(150, 300, 60), 390, 844, phone, [], { own: null, others: [] }, 90);
    assert.equal(foot.mode, "ring");
    const bottom = (at) => (at.menu.up ? at.right.y + 44 - at.menu.top : at.right.y + at.menu.top + at.menu.max);
    assert.ok(bottom(foot) <= 844 - 90 - HUD_INSET + 1, `the menu ends at ${bottom(foot)}`);
    assert.ok(foot.menu.max <= none.menu.max || foot.menu.up !== none.menu.up);
    assert.ok(foot.menu.max >= 120);
  });

  test("a token out of the pane, or nothing to show: not drawn", () => {
    assert.equal(placeHud(tok(-300, 400), W, H, GM).mode, "none");
    assert.equal(placeHud(tok(700, 1200), W, H, GM).mode, "none");
    assert.equal(placeHud(tok(700, 400), W, H, { btn: 32, left: 0, right: 0, pill: null }).mode, "none");
  });

  // The maintainer's test of 2026-11-18: the pill lay over "Esconder dos
  // jogadores", half of it on a desktop, nearly all on a phone, whenever the
  // token was smaller than its column of two.
  const PHONE = { btn: 44, left: 2, right: 1, pill: { width: 168, height: 44 } };
  const meet = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  test("a token smaller than its column: the pill above the column, no part over another (desktop and phone)", () => {
    for (const [s, w, h, t] of [
      [GM, W, H, tok(700, 400, 40)],
      [PHONE, 390, 844, tok(170, 400, 36)],
    ]) {
      const at = placeHud(t, w, h, s);
      assert.equal(at.mode, "ring");
      const rs = rects(at, s);
      const pill = rs.find((r) => r.name === "pill");
      const left = rs.find((r) => r.name === "left");
      assert.ok(left.y < t.top, "the column of two rises over the token's top");
      assert.ok(pill.y + pill.h <= left.y, "the pill above it");
      for (const a of rs) for (const b of rs) if (a !== b) assert.equal(meet(a, b), false, `${a.name} over ${b.name}`);
    }
  });

  test("at every size, place and zoom: no part over another, over the token, out of the pane or over a bar", () => {
    const bar = { left: 300, top: 0, width: 340, height: 70 };
    let rings = 0;
    for (const [s, w, h, bands] of [
      [GM, W, H, []],
      [GM, W, H, [{ left: 0, top: 0, width: W, height: 44 }, bar]],
      [PHONE, 390, 844, []],
      [PHONE, 390, 844, [{ left: 0, top: 0, width: 390, height: 84 }]],
    ]) {
      for (const side of [12, 24, 40, 70, 120, 260]) {
        for (let x = -side / 2; x < w; x += 37) {
          for (let y = -side / 2; y < h; y += 41) {
            const t = tok(x, y, side);
            const at = placeHud(t, w, h, s, bands);
            if (at.mode !== "ring") continue;
            rings++;
            const rs = rects(at, s);
            for (const a of rs) {
              assert.equal(overlaps(a, t), false, `${a.name} over the token ${JSON.stringify(t)}`);
              assert.ok(inside(a, w, h), `${a.name} out of the pane`);
              for (const b of bands) assert.equal(meet(a, { x: b.left, y: b.top, w: b.width, h: b.height }), false, `${a.name} over a bar at ${JSON.stringify(t)}`);
              for (const b of rs) if (a !== b) assert.equal(meet(a, b), false, `${a.name} over ${b.name} at ${JSON.stringify(t)}`);
            }
          }
        }
      }
    }
    assert.ok(rings > 1000, `${rings} rings`);
  });

  test("under a bar on the pane's top (Alt-drag to the top): the columns under it, the pill below the token", () => {
    const band = { left: 0, top: 0, width: W, height: 48 };
    const t = tok(700, 40, 40);
    const at = placeHud(t, W, H, GM, [band]);
    assert.equal(at.mode, "ring");
    const rs = rects(at, GM);
    for (const r of rs) assert.ok(r.y >= 48, `${r.name} under the bar`);
    const pill = rs.find((r) => r.name === "pill");
    assert.ok(pill.y >= t.top + t.height, "the pill below the token");
    // A bar to one side does not move a pill that is clear of it.
    const free = placeHud(tok(700, 400, 40), W, H, GM, [{ left: 0, top: 0, width: 200, height: 48 }]);
    assert.deepEqual(free, placeHud(tok(700, 400, 40), W, H, GM));
  });

  test("a player: her sheet on the left, no ⋯; her pill when she edits the note", () => {
    const at = placeHud(tok(700, 400), W, H, { btn: 32, left: 1, right: 0, pill: { width: 110, height: 32 } });
    assert.equal(at.mode, "ring");
    assert.equal(at.right, null);
    assert.ok(at.left && at.pill);
  });
});

describe("The token's HUD clear of the plates (the real round of 2026-11-18 on a phone)", () => {
  // A phone's sizes: 44 px buttons, a pill of a label, −, value, +.
  const PH = { btn: 44, left: 2, right: 1, pill: { width: 165, height: 44 } };
  const PLAYER = { btn: 44, left: 1, right: 0, pill: { width: 165, height: 44 } };
  const W2 = 390;
  const H2 = 844;
  const box = (left, top, width, height) => ({ left, top, width, height });
  const meets = (r, b) => r.x < b.left + b.width && r.x + r.w > b.left && r.y < b.top + b.height && r.y + r.h > b.top;

  test("the pill slides along its token, off a neighbour's plate (\"Ana\" was cut to \"na\")", () => {
    // Bia at 177..213; Ana to her upper right, her plate under her.
    const t = tok(177, 375, 36);
    const ana = box(261, 290, 41, 41);
    const anaPlate = box(262, 334, 36, 16);
    const own = box(178, 414, 34, 16);
    const plain = placeHud(t, W2, H2, PLAYER);
    const before = rects(plain, PLAYER).find((r) => r.name === "pill");
    assert.ok(meets(before, anaPlate) || meets(before, ana), "the case of the shot: the centred pill meets Ana");
    const at = placeHud(t, W2, H2, PLAYER, [], { own, others: [ana, anaPlate] });
    const p = rects(at, PLAYER).find((r) => r.name === "pill");
    assert.equal(meets(p, anaPlate), false, "clear of Ana's plate");
    assert.equal(meets(p, ana), false, "clear of Ana");
    // Still over its own token's middle, and not over its token.
    assert.ok(p.x <= 195 && p.x + p.w >= 195);
    assert.equal(overlaps(p, t), false);
    assert.ok(inside(p, W2, H2));
  });

  test("with no room beside it above, the pill goes below the token and below its own plate", () => {
    const t = tok(177, 375, 36);
    const own = box(160, 414, 70, 30);
    // A wall of other tokens above.
    const others = [box(8, 300, 374, 60)];
    const at = placeHud(t, W2, H2, PLAYER, [], { own, others });
    const p = rects(at, PLAYER).find((r) => r.name === "pill");
    assert.ok(p.y >= own.top + own.height, "under its own plate");
    for (const o of others) assert.equal(meets(p, o), false);
  });

  test("where nothing is clear the pill stays where it was (never off its token)", () => {
    const t = tok(177, 375, 36);
    const all = [box(0, 0, 390, 844)];
    const plain = rects(placeHud(t, W2, H2, PLAYER), PLAYER).find((r) => r.name === "pill");
    const p = rects(placeHud(t, W2, H2, PLAYER, [], { own: null, others: all }), PLAYER).find((r) => r.name === "pill");
    assert.deepEqual(p, plain);
  });

  test("a column clears its own token's plate by a gap (the sheet's button touched \"Goblin 1 / PV atuais\")", () => {
    // Goblin 1: a small token, a column of two taller than it, a plate wider than it.
    const t = tok(200, 640, 36);
    const own = box(180, 679, 76, 34);
    const plain = rects(placeHud(t, W2, H2, PH), PH);
    const near = (r) => r.x < own.left + own.width + 6 && r.x + r.w + 6 > own.left && r.y < own.top + own.height + 6 && r.y + r.h + 6 > own.top;
    assert.ok(plain.some((r) => r.name !== "pill" && near(r)), "the case of the shot: a column at the plate");
    const at = placeHud(t, W2, H2, PH, [], { own, others: [] });
    assert.equal(at.mode, "ring");
    for (const r of rects(at, PH)) {
      assert.equal(near(r), false, `${r.name} a gap from the plate`);
      assert.equal(overlaps(r, t), false, r.name);
      assert.ok(inside(r, W2, H2), r.name);
    }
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

// The gate of 2026-11-19 (060-cripta-token-look.png): at 50 % the selected
// token's round buttons lay over the token beside it. The HUD keeps clear
// of the other tokens where it can: a column that would cover one goes to
// the other side; a pill slides or goes below. Where nothing round the
// token is clear (tokens on every side), the buttons stay round it, over
// a neighbour (the maintainer's B3, 2026-11-19: never the strip at the
// foot for that), and never over each other.
describe("The token's HUD never hides a neighbouring token where it can", () => {
  const near = (t, others) => ({ own: null, others: [], tokens: others });
  /** No part of the HUD over another, nor over its own token. */
  const apart = (at, s, t) => {
    const rs = rects(at, s);
    for (const a of rs) {
      assert.equal(overlaps(a, t), false, `${a.name} over its own token`);
      for (const b of rs) if (a !== b) assert.equal(overlaps(a, { left: b.x, top: b.y, width: b.w, height: b.h }), false, `${a.name} over ${b.name}`);
    }
  };
  test("tokens on every side at 50 %: the ring, over a neighbour, its parts apart", () => {
    const t = tok(700, 400, 32);
    const others = [tok(732, 400, 32), tok(668, 400, 32), tok(700, 368, 32), tok(700, 432, 32)];
    const at = placeHud(t, W, H, GM, [], near(t, others));
    assert.equal(at.mode, "ring");
    apart(at, GM, t);
  });
  // The gate of 2026-11-19 (d), c-081-hud50-jogar.png: in Jogar at 50 %,
  // Bia's plate wider than her pushed her left column out past it, and her
  // ⋯, over Ana 2 two cells to the right, went to the left at the column's
  // first place: it lay over the eye and the note.
  test("its own plate wide and a neighbour two cells right: the ⋯ never over the other column", () => {
    const t = tok(700, 400, 32);
    const own = { left: 662, top: 435, width: 108, height: 38 };
    const ana = tok(764, 400, 32);
    const s = { btn: 32, left: 2, right: 1, pill: { width: 200, height: 32 } };
    const at = placeHud(t, W, H, s, [], { own, others: [ana, { left: 754, top: 435, width: 52, height: 18 }], tokens: [ana] });
    assert.equal(at.mode, "ring");
    apart(at, s, t);
    for (const r of rects(at, s)) assert.equal(overlaps(r, own), false, `${r.name} over its plate`);
  });
  // The merge's loose end (2026-11-20): on a phone at a low zoom, a token
  // near the left edge — its left column flipped to the right — and its
  // plate wider than it: both columns were pushed past the plate to the
  // same place, one over the other.
  test("on a phone at a low zoom near the left edge, its plate wider than it: the columns apart, inside the pane", () => {
    const s = { btn: 44, left: 2, right: 1, pill: { width: 120, height: 32 } };
    let rings = 0;
    for (let x = 0; x < 120; x += 3) {
      for (const side of [10, 16, 24, 32]) {
        const t = tok(x, 400, side);
        const own = { left: x + side / 2 - 60, top: 400 + side + 2, width: 120, height: 20 };
        const at = placeHud(t, 390, 844, s, [], { own, others: [], tokens: [] });
        if (at.mode !== "ring") continue;
        rings++;
        apart(at, s, t);
        for (const r of rects(at, s)) assert.ok(inside(r, 390, 844), `${r.name} out of the pane at x=${x}, ${side}`);
      }
    }
    assert.ok(rings > 100, `${rings} rings`);
  });
  test("its own plate wide, nothing near: the columns beside it, apart", () => {
    const t = tok(700, 400, 32);
    const own = { left: 662, top: 435, width: 108, height: 38 };
    const s = { btn: 32, left: 2, right: 1, pill: { width: 200, height: 32 } };
    const at = placeHud(t, W, H, s, [], { own, others: [], tokens: [] });
    apart(at, s, t);
  });
  test("one beside it on the right: that column goes to the left, the ring kept", () => {
    const t = tok(700, 400, 32);
    const others = [tok(732, 400, 32)];
    const at = placeHud(t, W, H, GM, [], near(t, others));
    assert.equal(at.mode, "ring");
    for (const r of rects(at, GM)) for (const o of others) assert.equal(overlaps(r, o), false, r.name);
    for (const r of rects(at, GM)) assert.equal(overlaps(r, t), false, `${r.name} over its own token`);
  });
  test("one above it: the pill below, nothing over it", () => {
    const t = tok(700, 400, 32);
    const others = [tok(700, 330, 32), tok(600, 340, 32), tok(800, 340, 32)];
    const at = placeHud(t, W, H, GM, [], near(t, others));
    assert.equal(at.mode, "ring");
    for (const r of rects(at, GM)) for (const o of others) assert.equal(overlaps(r, o), false, r.name);
  });
  test("none near: as before", () => {
    const t = tok(700, 400, 32);
    assert.deepEqual(placeHud(t, W, H, GM, [], near(t, [tok(100, 100, 32)])), placeHud(t, W, H, GM));
  });
});
