// A large picture drawn for the view only (the triage of 2026-11-19, item
// 5; pictureCut.ts): the canvas is never larger than the view, it stands on
// the device-pixel grid, the part of the picture it draws is the part the
// view shows (the picture's own pixels land where the camera has them), a
// view that only moves over a picture wholly in it draws nothing again,
// and no tile of a map is laid out past LAID_OUT_MAX.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/pictureCut.ts", "src/board/tokenFaceBox.tsx"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/pictureCut",
  outExtension: { ".js": ".mjs" },
  external: ["react", "react/jsx-runtime"],
  logLevel: "error",
});
const t = await import("./.bundles/pictureCut/pictureCut.mjs");
const f = await import("./.bundles/pictureCut/tokenFaceBox.mjs");

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

/** Where a point of the picture (its pixels) lands in the container, by
 *  the cut: through the source rectangle to the backing, then to the
 *  canvas's box. */
const landed = (c, scale, px, py) => ({
  x: c.left + (c.dx + ((px - c.sx) / c.sw) * c.dw) / scale,
  y: c.top + (c.dy + ((py - c.sy) / c.sh) * c.dh) / scale,
});

describe("pictureCut", () => {
  test("the board's map at 1800 % (the triage's case): a canvas the view's size, its pixels where the camera has them", () => {
    // Cripta: a picture 2048 × 1536 over 2048 × 1536 units; the view
    // 1806 × 1129 css px at 1800 %, at a page ratio of 0.9.
    const z = 18;
    const dpr = 0.9;
    const pic = { x: 0, y: 0, w: 2048 * z, h: 1536 * z };
    const clip = { x: 128 * z - 600, y: 300 * z - 500, w: 1806, h: 1129 };
    const c = t.pictureCut(pic, clip, { w: 2048, h: 1536 }, dpr);
    assert.ok(c);
    // Never larger than the view (one step of the backing over it).
    assert.ok(c.bw <= Math.ceil((clip.w * dpr) / t.BACKING_STEP) * t.BACKING_STEP);
    assert.ok(c.bh <= Math.ceil((clip.h * dpr) / t.BACKING_STEP) * t.BACKING_STEP);
    assert.ok(c.bw < t.LAID_OUT_MAX && c.bh < t.LAID_OUT_MAX);
    // On the device-pixel grid.
    close((c.left * dpr) % 1, 0);
    close((c.top * dpr) % 1, 0);
    // The wall at x = 128 lands at 128 · z in the container, and so does
    // every point of the part in view.
    for (const [px, py] of [[128, 300], [100, 280], [200, 330]]) {
      const at = landed(c, dpr, px, py);
      close(at.x, px * z, 1e-6);
      close(at.y, py * z, 1e-6);
    }
    // The source is the part in view, in the picture's pixels.
    close(c.sx, (clip.x - pic.x) / z);
    close(c.sw, clip.w / z);
  });

  test("nothing of the picture in view: no canvas", () => {
    assert.equal(t.pictureCut({ x: 0, y: 0, w: 100, h: 100 }, { x: 200, y: 0, w: 50, h: 50 }, { w: 10, h: 10 }, 1), null);
    assert.equal(t.pictureCut({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 50, h: 50 }, { w: 0, h: 10 }, 1), null);
  });

  test("a picture wholly in view: the same cut wherever the view moves, so nothing is drawn again", () => {
    const pic = { x: 40.3, y: 20.7, w: 300, h: 200 };
    const a = t.pictureCut(pic, { x: 0, y: 0, w: 1000, h: 800 }, { w: 600, h: 400 }, 2);
    const b = t.pictureCut(pic, { x: -13.37, y: 5.5, w: 1000, h: 800 }, { w: 600, h: 400 }, 2);
    assert.equal(t.cutKey(a), t.cutKey(b));
    // The whole picture is drawn.
    assert.deepEqual([a.sx, a.sy, a.sw, a.sh], [0, 0, 600, 400]);
  });

  test("a view panning past the map's edge keeps its backing's size within a step", () => {
    const pic = { x: 0, y: 0, w: 20000, h: 15000 };
    const sizes = new Set();
    for (let x = 18000; x < 19000; x += 7) sizes.add(t.pictureCut(pic, { x, y: 0, w: 1500, h: 900 }, { w: 2000, h: 1500 }, 1).bw);
    // 1000 px of pan, the part in view shrinking from 1500 to 1000: a few
    // sizes, not one per frame.
    assert.ok(sizes.size <= Math.ceil(1000 / t.BACKING_STEP) + 1, `${sizes.size} sizes`);
  });

  test("object-fit: contain, as the map's <img> had it", () => {
    assert.deepEqual(t.contain({ x: 0, y: 0, w: 400, h: 400 }, { w: 200, h: 100 }), { x: 0, y: 100, w: 400, h: 200 });
    assert.deepEqual(t.contain({ x: 10, y: 0, w: 100, h: 400 }, { w: 100, h: 100 }), { x: 10, y: 150, w: 100, h: 100 });
  });

  test("a map's tiles: the level beneath is never laid out past LAID_OUT_MAX", () => {
    // A picture 8192 wide, 6 levels; 256-px tiles.
    const top = 5;
    // Zoomed out: the whole picture (one tile of level 5) is small, kept.
    assert.equal(t.coarseLevel(256, 0.1, 3, top), top);
    // At 1600 % on a 0.9 screen: a pixel is 14.4 device px; a tile of
    // level 1 is 512 · 14.4 = 7373 ≤ 8192, of level 2 too large.
    assert.equal(t.coarseLevel(256, 14.4, 0, top), 1);
    for (const per of [0.5, 1, 2, 4, 8, 14.4, 32, 64]) {
      const lv = t.coarseLevel(256, per, 0, top);
      assert.ok(lv === 0 || 256 * 2 ** lv * per <= t.LAID_OUT_MAX, `level ${lv} at ${per}`);
    }
    // Never finer than the zoom's own.
    assert.equal(t.coarseLevel(256, 64, 2, top), 2);
  });
});

describe("a token's face", () => {
  // Laid out at 96 px whatever its units; seen larger (the board zoomed
  // in), laid out at the size it is seen and never scaled up (e06d1b6a,
  // the gate of 2026-11-19 (d): a portrait stretched from 96 px was
  // coarse while it was dragged in WebKit).
  test("laid out at 96 px whatever its units, at the size it is seen when larger, scaled to its box", () => {
    for (const [w, h, z] of [[13, 13, 16], [13, 13, 1], [73, 73, 1], [146, 73, 3], [10, 10, 0.5]]) {
      const s = f.faceStyle(w, h, z);
      const side = Math.max(f.TOKEN_FACE, w * z);
      assert.equal(s.width, `${side}px`);
      close(parseFloat(s.height), (side * h) / w);
      assert.ok(Number(/scale\(([^)]+)\)/.exec(s.transform)[1]) <= 1 + 1e-9, "never scaled up");
      const k = Number(/scale\(([^)]+)\)/.exec(s.transform)[1]);
      close(k * side, w * z, 1e-9);
      close(k * parseFloat(s.height), h * z, 1e-9);
    }
  });
});
