// The token maker (ADR 0121 item 19; step T4b): the crop's geometry (held
// inside the picture, moved by keys and by a drag, zoomed), the drawing (the
// circle's clip, the ring inside the edge, the corners left alone), the
// output's size, the new file's name (never a name taken), the link written,
// and the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/tokenMaker.ts", "src/board/tokenMakerStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/tokenMaker",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const m = await import("./.bundles/tokenMaker/tokenMaker.mjs");
const { makerStrings } = await import("./.bundles/tokenMaker/tokenMakerStrings.mjs");

const IMG = { w: 400, h: 200 };

describe("the crop", () => {
  test("starts at the picture's centre with its shorter side across the circle", () => {
    const c = m.startCrop(IMG);
    assert.deepEqual(c, { zoom: 1, cx: 200, cy: 100 });
    assert.deepEqual(m.sourceSquare(c, IMG), { sx: 100, sy: 0, side: 200 });
  });
  test("is held inside the picture and within the zoom's range", () => {
    const c = m.clampCrop({ zoom: 99, cx: -50, cy: 9999 }, IMG);
    assert.equal(c.zoom, m.MAX_ZOOM);
    const { sx, sy, side } = m.sourceSquare(c, IMG);
    assert.ok(sx >= 0 && sy >= 0 && sx + side <= IMG.w && sy + side <= IMG.h);
    assert.equal(m.clampCrop({ zoom: 0.2, cx: 200, cy: 100 }, IMG).zoom, m.MIN_ZOOM);
    assert.deepEqual(m.clampCrop({ zoom: NaN, cx: NaN, cy: NaN }, IMG), { zoom: 1, cx: 200, cy: 100 });
  });
  test("a key moves it by a share of what the circle shows, never out of the picture", () => {
    let c = m.startCrop(IMG);
    c = m.panBy(c, IMG, m.PAN_STEP, 0);
    assert.equal(c.cx, 210);
    for (let i = 0; i < 40; i++) c = m.panBy(c, IMG, m.PAN_STEP_BIG, 0);
    assert.equal(c.cx, 300);
    assert.equal(m.panBy(c, IMG, 0, 1).cy, 100);
    const z = m.zoomTo(m.startCrop(IMG), IMG, 2);
    assert.equal(m.panBy(z, IMG, 0.1, 0).cx, 210);
  });
  test("a drag makes the picture follow the pointer", () => {
    const c = m.dragBy(m.startCrop(IMG), IMG, 32, 0, 256);
    assert.equal(c.cx, 200 - 32 * (200 / 256));
  });
  test("zoom is by steps and by value, about the same centre", () => {
    const c = m.zoomBy(m.startCrop(IMG), IMG, m.ZOOM_STEP);
    assert.ok(Math.abs(c.zoom - 1.1) < 1e-9);
    assert.equal(c.cx, 200);
    assert.equal(m.zoomBy(c, IMG, 1 / 100).zoom, m.MIN_ZOOM);
    assert.equal(m.zoomTo(c, IMG, 4).zoom, 4);
  });
  test("the output is the source's own pixels, within the bounds", () => {
    assert.equal(m.outputSize(m.startCrop({ w: 4000, h: 3000 }), { w: 4000, h: 3000 }), m.OUT_MAX);
    assert.equal(m.outputSize(m.zoomTo(m.startCrop(IMG), IMG, 8), IMG), m.OUT_MIN);
    assert.equal(m.outputSize(m.startCrop({ w: 300, h: 300 }), { w: 300, h: 300 }), 300);
  });
});

function pen() {
  const calls = [];
  const rec = (name) => (...args) => calls.push([name, ...args]);
  const p = { calls, lineWidth: 0, strokeStyle: "" };
  for (const n of ["clearRect", "save", "restore", "beginPath", "arc", "clip", "stroke", "drawImage"]) p[n] = rec(n);
  return p;
}

describe("the drawing", () => {
  test("the crop's square clipped to the circle, then the ring inside the edge", () => {
    const p = pen();
    m.drawToken(p, "IMG", IMG, m.startCrop(IMG), { width: 10, color: "#ff0000" }, 200);
    const names = p.calls.map((c) => c[0]);
    assert.deepEqual(names, ["clearRect", "save", "beginPath", "arc", "clip", "drawImage", "restore", "save", "beginPath", "arc", "stroke", "restore"]);
    assert.deepEqual(p.calls[3], ["arc", 100, 100, 100, 0, Math.PI * 2]);
    assert.deepEqual(p.calls[5], ["drawImage", "IMG", 100, 0, 200, 200, 0, 0, 200, 200]);
    // The ring: 10% of 200 = 20 wide, its centre line at radius 90 so its outer edge is the circle's.
    assert.deepEqual(p.calls[9], ["arc", 100, 100, 90, 0, Math.PI * 2]);
    assert.equal(p.lineWidth, 20);
    assert.equal(p.strokeStyle, "#ff0000");
  });
  test("no ring when its width is nothing; its width is held to the maximum", () => {
    const p = pen();
    m.drawToken(p, "IMG", IMG, m.startCrop(IMG), { width: 0, color: "#fff" }, 100);
    assert.equal(p.calls.some((c) => c[0] === "stroke"), false);
    assert.equal(m.ringPixels(100, { width: 90, color: "" }), 20);
    assert.equal(m.ringPixels(256, { width: 6, color: "" }), 15);
  });
});

describe("the new file", () => {
  test("beside the note, named after it, and a free name when taken (any letter case)", () => {
    assert.equal(m.tokenFileName("Monstros", "Goblin", "webp", []), "Monstros/Goblin token.webp");
    assert.equal(m.tokenFileName("", "Goblin", "png", ["Goblin token.png"]), "Goblin token 2.png");
    assert.equal(m.tokenFileName("a", "Goblin", "webp", ["a/goblin TOKEN.webp", "a/Goblin token 2.webp"]), "a/Goblin token 3.webp");
    assert.equal(m.tokenFileName("", "  ", "webp", []), "token token.webp");
  });
  test("never the source picture: a source named like the result is only passed over", () => {
    assert.equal(m.tokenFileName("", "Goblin", "webp", ["Goblin token.webp"]), "Goblin token 2.webp");
  });
  test("the property names it by a wikilink, and the note's own name comes from its path", () => {
    assert.equal(m.tokenLink("Monstros/Goblin token.webp"), "[[Goblin token.webp]]");
    assert.equal(m.baseOf("Monstros/Goblin.md"), "Goblin");
    assert.equal(m.baseOf("Dr. Who.md"), "Dr. Who");
  });
  test("a picture to read is one of the browser's formats", () => {
    assert.ok(m.IMAGE_FILE.test("a.PNG") && m.IMAGE_FILE.test("b.webp") && !m.IMAGE_FILE.test("c.pdf") && !m.IMAGE_FILE.test("d.md"));
  });
});

describe("the words", () => {
  test("every word in both languages, the same shape", () => {
    const pt = makerStrings("pt-BR");
    const en = makerStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    for (const k of Object.keys(en)) {
      assert.equal(typeof pt[k], typeof en[k]);
      if (typeof en[k] === "string") assert.ok(en[k] !== "" && pt[k] !== "", k);
    }
    assert.match(en.willWrite("a.webp", "Dir"), /a\.webp/);
    assert.match(pt.done("a.webp", "Goblin"), /token-image/);
    assert.deepEqual(Object.keys(pt.tokenColour), ["seal", "ink", "paper"]);
  });
});
