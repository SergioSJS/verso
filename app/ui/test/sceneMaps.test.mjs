// A scene's map on the table's canvas (decided 2026-11-23, sceneMaps.ts):
// drawn from the camera of the frame, as the grid and the walls are. Here
// with no page: where the picture lies in its card, which of its halves a
// size on screen takes, and that the part drawn lands exactly where the
// grid's own arithmetic puts the card's corners at every zoom.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/sceneMaps.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sceneMaps",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const sm = await import("./.bundles/sceneMaps/sceneMaps.mjs");

/** A context that records its drawImage calls. */
const recorder = () => {
  const calls = [];
  return { calls, ctx: { drawImage: (...a) => calls.push(a) } };
};
const pic = (w, h) => {
  const sizes = [];
  for (let lw = w, lh = h; ; lw = Math.max(1, Math.round(lw / 2)), lh = Math.max(1, Math.round(lh / 2))) {
    sizes.push({ w: lw, h: lh });
    if (Math.max(lw, lh) <= 256) break;
  }
  return { w, h, sizes, levels: sizes.map((s, i) => ({ level: i, ...s })) };
};

describe("a scene's map on the table's canvas", () => {
  test("a map still being read is its card's paper, whole (\"Empty Web-Embed\" stood there, 2026-12-22)", () => {
    const rects = [];
    const ctx = { fillRect: (...a) => rects.push(a) };
    sm.drawWaiting(ctx, { x: 10, y: 20, width: 200, height: 100 }, { scrollX: 5, scrollY: -5, zoom: 2, width: 800, height: 600 }, 2, "#eee");
    assert.deepEqual(rects, [[60, 60, 800, 400]]);
    assert.equal(ctx.fillStyle, "#eee");
  });

  test("kept whole and centred in its card, as a picture card shows it", () => {
    assert.deepEqual(sm.containIn({ x: 0, y: 0, width: 200, height: 100 }, 100, 100), { x: 50, y: 0, width: 100, height: 100 });
    assert.deepEqual(sm.containIn({ x: 10, y: 20, width: 2048, height: 1536 }, 2048, 1536), { x: 10, y: 20, width: 2048, height: 1536 });
  });

  test("the level drawn is the smallest still as wide as it is shown", () => {
    const sizes = pic(4096, 4096).sizes;
    assert.equal(sm.levelFor(sizes, 5000), 0);
    assert.equal(sm.levelFor(sizes, 4096), 0);
    assert.equal(sm.levelFor(sizes, 2048), 1);
    assert.equal(sm.levelFor(sizes, 1500), 1);
    assert.equal(sm.levelFor(sizes, 10), sizes.length - 1);
  });

  test("its corners land where the grid's arithmetic puts them, at every zoom", () => {
    const p = pic(2048, 1536);
    const box = { x: 0, y: 0, width: 2048, height: 1536 };
    for (const zoom of [0.1, 0.37, 0.98, 1, 1.21, 4, 14]) {
      for (const dpr of [1, 2]) {
        const v = { scrollX: -300, scrollY: -200, zoom, width: 1400, height: 900 };
        const { ctx, calls } = recorder();
        sm.drawMap(ctx, p, box, v, dpr);
        assert.equal(calls.length, 1, `zoom ${zoom}`);
        const [src, sx, sy, sw, sh, dx, dy, dw, dh] = calls[0];
        const k = zoom * dpr;
        // The destination is the part of the card in view, in device pixels.
        const left = (box.x + v.scrollX) * k;
        const top = (box.y + v.scrollY) * k;
        assert.ok(Math.abs(dx - Math.max(0, left)) < 1e-6 && Math.abs(dy - Math.max(0, top)) < 1e-6);
        assert.ok(dx + dw <= v.width * dpr + 1e-6 && dy + dh <= v.height * dpr + 1e-6);
        // Source and destination at the same scale: a board point maps to
        // the same picture point whatever is cut.
        const f = src.w / (box.width * k);
        assert.ok(Math.abs(sw / dw - f) < 1e-9 && Math.abs(sh / dh - src.h / (box.height * k)) < 1e-9);
        assert.ok(Math.abs(sx - (dx - left) * f) < 1e-6 && Math.abs(sy - (dy - top) * (src.h / (box.height * k))) < 1e-6);
      }
    }
  });

  test("nothing drawn when the card is out of view", () => {
    const { ctx, calls } = recorder();
    sm.drawMap(ctx, pic(512, 512), { x: 5000, y: 5000, width: 512, height: 512 }, { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 }, 2);
    assert.equal(calls.length, 0);
  });
});
