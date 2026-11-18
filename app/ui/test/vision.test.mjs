// Token vision (ADR 0121 item 10, step T12), the window's pure parts: a
// scene's vision settings and a token's vision read as the core reads them
// and written with every default left out, the ghosts and the squares in
// sight read from a served fog, the squares a viewer is shown (covered,
// explored, in sight) and the players' sight's edge, the drag's pace (5 a
// second, the end told once), the bits packed as the core packs them, and
// the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/vision.ts", "src/board/visionStrings.ts", "src/board/fog.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/vision",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const v = await import("./.bundles/vision/vision.mjs");
const words = await import("./.bundles/vision/visionStrings.mjs");
const fog = await import("./.bundles/vision/fog.mjs");

const scene = (rest) => ({ grid: null, map: null, anchor: null, rest });
const token = (rest) => ({ size: 1, rest });

describe("a scene's vision", () => {
  test("is the key's presence; each value read, failing closed as the core", () => {
    assert.equal(v.visionOf({}), null);
    assert.deepEqual(v.visionOf({ vision: {} }), { scope: "player", live: false, ghosts: true });
    assert.deepEqual(v.visionOf({ vision: { scope: "party", live: true, ghosts: "off" } }), { scope: "party", live: true, ghosts: false });
    // A word it does not know: per player; a vision that is no object: the defaults.
    assert.deepEqual(v.visionOf({ vision: { scope: "zq", live: "yes" } }), { scope: "player", live: false, ghosts: true });
    assert.deepEqual(v.visionOf({ vision: true }), { scope: "player", live: false, ghosts: true });
    // Any ghosts key turns them off (the core reads its presence).
    assert.equal(v.visionOf({ vision: { ghosts: false } }).ghosts, false);
  });

  test("is written with every default left out, and taken away whole", () => {
    assert.deepEqual(v.visionData({ scope: "player", live: false, ghosts: true }), {});
    assert.deepEqual(v.visionData({ scope: "token", live: true, ghosts: false }), { scope: "token", live: true, ghosts: "off" });
    const on = v.withVision(scene({ annotate: "off" }), { scope: "party", live: false, ghosts: true });
    assert.deepEqual(on.rest, { annotate: "off", vision: { scope: "party" } });
    assert.deepEqual(v.withVision(on, null).rest, { annotate: "off" });
  });
});

describe("a token's vision", () => {
  test("none sees all around without limit; values read and bounded", () => {
    assert.deepEqual(v.tokenVisionOf(token({})), { range: null, angle: 360, facing: 0 });
    assert.deepEqual(v.tokenVisionOf(token({ vision: { range: 30, angle: 90, facing: 270 } })), { range: 30, angle: 90, facing: 270 });
    assert.deepEqual(v.tokenVisionOf(token({ vision: { range: -1, angle: 900 } })), { range: null, angle: 360, facing: 0 });
    assert.equal(v.tokenVisionOf(token({ vision: { range: 0 } })).range, 0, "a range of 0 sees nothing, kept");
  });

  test("is left out when every value is its default; other keys kept", () => {
    assert.equal(v.tokenVisionData({ range: null, angle: 360, facing: 0 }), null);
    assert.equal(v.tokenVisionData({ range: null, angle: 360, facing: 45 }), null, "a facing means nothing all around");
    assert.deepEqual(v.tokenVisionData({ range: 0, angle: 360, facing: 0 }), { range: 0 });
    assert.deepEqual(v.tokenVisionData({ range: 60, angle: 120, facing: 90 }), { range: 60, angle: 120, facing: 90 });
    const t = v.withTokenVision(token({ darkvision: 60, vision: { range: 5 } }), { range: null, angle: 360, facing: 0 });
    assert.deepEqual(t.rest, { darkvision: 60 });
    assert.deepEqual(v.withTokenVision(t, { range: 30, angle: 360, facing: 0 }).rest, { darkvision: 60, vision: { range: 30 } });
  });

  test("a field's text: empty is unlimited, a comma a decimal point", () => {
    assert.equal(v.fieldNumber(""), null);
    assert.equal(v.fieldNumber(" 7,5 "), 7.5);
    assert.equal(v.fieldNumber("x"), "bad");
    assert.equal(v.heavy(1000, null), true);
    assert.equal(v.heavy(1000, 30), false);
    assert.equal(v.heavy(10, null), false);
  });
});

/** Squares packed as the core packs them: eight a byte, the first the lowest bit, deflated, base64. */
const packed = (bits) => {
  const p = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => {
    if (b) p[i >> 3] |= 1 << (i & 7);
  });
  return deflateSync(p).toString("base64");
};

describe("what a served fog carries", () => {
  test("its ghosts, with their frozen face; malformed ones left out", () => {
    const served = {
      v: 1,
      step: 8,
      cols: 2,
      rows: 1,
      bits: "",
      ghosts: [
        { id: "orc", x: 10, y: 20, w: 50, h: 50, face: { name: "Orc", image: "Anexos/orc.webp", size: 1 } },
        { id: "nameless", x: 0, y: 0, w: 50, h: 50, face: {} },
        { id: "bad", x: "1", y: 0, w: 50, h: 50 },
        { id: "flat", x: 0, y: 0, w: 0, h: 50 },
        "zq",
      ],
    };
    assert.deepEqual(v.ghostsOf(served), [
      { id: "orc", x: 10, y: 20, w: 50, h: 50, name: "Orc", image: "Anexos/orc.webp" },
      { id: "nameless", x: 0, y: 0, w: 50, h: 50, name: "", image: "" },
    ]);
    assert.deepEqual(v.ghostsOf({ v: 1 }), []);
    assert.deepEqual(v.viewGhosts([{ id: "a", x: 1, y: 2, w: 3, h: 4, name: "A", image: "" }, { id: "b", x: null, y: 2, w: 3, h: 4, name: "", image: "" }]), [{ id: "a", x: 1, y: 2, w: 3, h: 4, name: "A", image: "" }]);
    assert.equal(v.sightBitsOf({ sight: "abc" }), "abc");
    assert.equal(v.sightBitsOf({ sight: "" }), null);
    assert.equal(v.sightBitsOf({}), null);
  });

  test("the squares in sight decode as the covered ones do", async () => {
    const sight = [1, 1, 0, 0, 1, 0, 0, 0, 0, 1];
    assert.deepEqual([...(await fog.bitsOf(packed(sight), 10))], sight);
    assert.equal(await fog.bitsOf("not base64!", 4), null);
  });

  test("the key a decoded picture is kept by changes with the sight and the switch", () => {
    const s = { kind: "served", step: 8, cols: 1, rows: 1, bits: "B" };
    const a = v.servedKey(s, { fog: { sight: "S" }, vision: {} });
    assert.notEqual(a, v.servedKey(s, { fog: { sight: "T" }, vision: {} }));
    assert.notEqual(a, v.servedKey(s, { fog: { sight: "S" } }));
  });
});

describe("the squares a viewer is shown", () => {
  test("covered as served; uncovered in sight clear, the rest explored", () => {
    const covered = Uint8Array.from([1, 0, 0, 0]);
    const sight = Uint8Array.from([1, 1, 0, 0]);
    assert.deepEqual([...v.layerOf(covered, sight)], [v.COVERED, v.CLEAR, v.EXPLORED, v.EXPLORED]);
    // Nothing in sight: every uncovered square only remembered.
    assert.deepEqual([...v.layerOf(covered, null)], [v.COVERED, v.EXPLORED, v.EXPLORED, v.EXPLORED]);
  });

  test("the players' sight's edge: a side out of sight, or the border", () => {
    // 4 × 3, sight a 3 × 3 block at the left.
    const s = Uint8Array.from([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0]);
    assert.deepEqual([...v.edgesOf(s, 4, 3)], [2, 2, 2, 0, 2, 1, 2, 0, 2, 2, 2, 0]);
  });
});

describe("a live drag's pace", () => {
  test("at most once every 200 ms, the last place of a burst sent, the end told once", async () => {
    let now = 0;
    const sent = [];
    const p = new v.Pace((x, y, end) => sent.push([x, y, end]), 200, () => now);
    p.feed(1, 1);
    now = 50;
    p.feed(2, 2);
    now = 120;
    p.feed(3, 3);
    assert.deepEqual(sent, [[1, 1, false]], "the first at once, the burst waits");
    now = 200;
    await new Promise((r) => setTimeout(r, 220));
    assert.deepEqual(sent, [[1, 1, false], [3, 3, false]], "the last of the burst when its time came");
    assert.equal(p.dragging, true);
    p.end();
    assert.deepEqual(sent.at(-1), [3, 3, true]);
    p.end();
    assert.equal(sent.length, 3, "an end with no drag tells nothing");
    assert.equal(p.dragging, false);
  });

  test("an end drops what waits", async () => {
    let now = 0;
    const sent = [];
    const p = new v.Pace((x, y, end) => sent.push([x, y, end]), 200, () => now);
    p.feed(1, 1);
    now = 10;
    p.feed(2, 2);
    p.end();
    await new Promise((r) => setTimeout(r, 250));
    assert.deepEqual(sent, [[1, 1, false], [2, 2, true]]);
  });
});

test("the words, in both languages, the same keys", () => {
  const keys = (o) => Object.keys(o).sort();
  const pt = words.visionStrings("pt-BR");
  const en = words.visionStrings("en");
  assert.deepEqual(keys(pt), keys(en));
  for (const k of ["scopes", "scopeHints", "scopeGains"]) assert.deepEqual(keys(pt[k]), keys(en[k]), k);
  assert.deepEqual(keys(pt.scopes), [...v.SCOPES].sort());
  assert.equal(en.inSight("Crypt", ["Ana", "Bo", "Cy"], ["Orc"]), "Crypt: in sight Ana, Bo and Cy. Last seen: Orc.");
  assert.equal(pt.inSight("Cripta", [], []), "Cripta: nada à vista.");
  assert.match(en.resetAsk("Crypt"), /Devices keep what they already received/);
  assert.match(pt.forgetAsk("Cripta"), /Os aparelhos ficam com o que já receberam/);
});

test("the keys the window writes are the core's (verso.scene.vision, verso.token.vision)", async () => {
  const { readFileSync } = await import("node:fs");
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  assert.match(rust, /PUBLIC_VISION_KEYS: \[&str; 3\] = \["scope", "live", "ghosts"\]/);
  const core = readFileSync(new URL("../../../crates/verso-core/src/board_vision.rs", import.meta.url), "utf8");
  for (const k of ['"range"', '"angle"', '"facing"']) assert.ok(core.includes(k), `the core reads a token's ${k}`);
  assert.equal(v.VISION, "vision");
});

describe("why a token view shows nothing (2026-11-18)", () => {
  const u8 = (a) => Uint8Array.from(a);
  test("no square in sight is blind; nine in ten under painted fog is painted; else nothing to say", () => {
    assert.equal(v.viewWhy(u8([0, 0, 1]), null), "blind");
    assert.equal(v.viewWhy(u8([0, 0, 1]), u8([0, 0, 0])), "blind");
    assert.equal(v.viewWhy(u8([1, 1, 1, 1, 1, 1, 1, 1, 1, 0]), u8([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])), "painted");
    assert.equal(v.viewWhy(u8([1, 1, 1, 1, 1, 1, 1, 1, 0, 0]), u8([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])), null);
    assert.equal(v.viewWhy(u8([0, 0]), u8([1, 1])), null);
  });
  test("both languages name the token and the way out", () => {
    for (const lang of ["pt", "en"]) {
      const s = words.visionStrings(lang);
      assert.match(s.blind("Bia"), /Bia/);
      assert.match(s.underPaint("Bia"), /Bia/);
      assert.ok(s.sightToggle && s.sightToggleTitle);
    }
  });
});
