// The map picture under fog, as tiles (ADR 0121 item 9, step T11b), the
// window's part: the pyramid as the core cuts it, the tiles a view wants at
// its level, a tile asked again only when its own squares change, the tiles
// kept by the account's name of them and dropped at sign-out, the kinds of
// picture, and the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/fogTiles.ts", "src/board/fogStrings.ts", "src/board/moveStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/fogTiles",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const t = await import("./.bundles/fogTiles/fogTiles.mjs");
const words = await import("./.bundles/fogTiles/fogStrings.mjs");

const map = (over = {}) => ({ state: "ready", width: 800, height: 600, levels: 3, tile: 256, x: 0, y: 0, w: 800, h: 600, picture: "ab12", ...over });

describe("the pyramid", () => {
  test("as the core cuts it: levels, tiles and each level's size", () => {
    assert.deepEqual(t.pyramid(256, 256), { levels: 1, total: 1 });
    assert.deepEqual(t.pyramid(800, 600), { levels: 3, total: 12 + 4 + 1 });
    assert.equal(t.pyramid(8192, 8192).levels, 6);
    assert.deepEqual(t.levelSize(600, 300, 1), [300, 150]);
    assert.deepEqual(t.levelSize(601, 301, 1), [301, 151]);
  });
  test("a served box with no number is missing tiles, not a box at 0", () => {
    const m = t.fogMapOf({ ...map(), x: null });
    assert.equal(m.state, "missing");
    assert.equal(t.fogMapOf(map()).state, "ready");
  });
});

describe("the tiles a view wants", () => {
  test("its level by the zoom, and the tiles of the view's box", () => {
    assert.equal(t.levelFor(map(), 1), 0);
    assert.equal(t.levelFor(map(), 0.5), 1);
    assert.equal(t.levelFor(map(), 0.01), 2);
    const all = t.tilesIn(map(), 0, [0, 0, 800, 600]);
    assert.equal(all.length, 12);
    const one = t.tilesIn(map(), 0, [10, 10, 20, 20]);
    assert.deepEqual(one.map((x) => [x.level, x.x, x.y]), [[0, 0, 0]]);
    assert.deepEqual(one[0].box, { x: 0, y: 0, w: 256, h: 256 });
    const edge = t.tilesIn(map(), 0, [790, 590, 799, 599])[0];
    assert.deepEqual(edge.box, { x: 768, y: 512, w: 32, h: 88 });
    assert.deepEqual(t.tilesIn(map(), 0, [900, 0, 1000, 10]), []);
  });
  test("the columns and rows a view meets, and whether a pan stays within the tiles asked", () => {
    // 800 × 600 pixels on 1600 × 1200 units: a level-0 tile is 512 units.
    const big = map({ w: 1600, h: 1200 });
    assert.deepEqual(t.spanOf(big, 0, [10, 10, 520, 20]), [0, 1, 0, 0]);
    assert.deepEqual(t.spanOf(big, 0, [10, 10, 520, 20], 1), [0, 2, 0, 1]);
    assert.deepEqual(t.spanOf(big, 1, [10, 10, 520, 20]), [0, 0, 0, 0]);
    assert.equal(t.spanOf(big, 0, [1700, 0, 1800, 10]), null);
    // tilesIn is the span's tiles.
    assert.equal(t.tilesIn(big, 0, [10, 10, 520, 20], 1).length, 3 * 2);
    // Asked for [0, 0, 500, 400] with a tile more each way: columns 0–1,
    // rows 0–1. A pan of a few units stays; one into column 2 does not
    // (the view the tiles were asked for is the last zoom's, which a pan
    // never changes: its tiles were never asked, the maintainer's Retina
    // test of 2026-11-24).
    const asked = [0, 0, 500, 400];
    assert.equal(t.spanHolds(big, 0, asked, [100, 50, 600, 450], 1), true);
    assert.equal(t.spanHolds(big, 0, asked, [600, 50, 1100, 450], 1), false);
    assert.equal(t.spanHolds(big, 0, asked, [0, 600, 500, 1000], 1), true);
    assert.equal(t.spanHolds(big, 0, asked, [0, 1030, 500, 1190], 1), false);
    // Without the margin, any new column is a new tile.
    assert.equal(t.spanHolds(big, 0, asked, [100, 50, 600, 450], 0), false);
    // A view off the picture needs nothing; one coming back from off it does.
    assert.equal(t.spanHolds(big, 0, asked, [2000, 0, 2500, 400], 1), true);
    assert.equal(t.spanHolds(big, 0, [2000, 0, 2500, 400], asked, 1), false);
  });
  test("a tile's key changes only when its own squares do", () => {
    const sq = (covered) => ({ x: 0, y: 0, step: 8, cols: 100, rows: 75, covered });
    const none = new Uint8Array(100 * 75);
    const box = { x: 0, y: 0, w: 256, h: 256 };
    assert.equal(t.tileSig(sq(none), box), "clear");
    assert.equal(t.tileSig(null, box), "clear");
    const far = none.slice();
    far[74 * 100 + 99] = 1;
    assert.equal(t.tileSig(sq(far), box), "clear", "a square outside the tile");
    const near = none.slice();
    near[3 * 100 + 4] = 1;
    const a = t.tileSig(sq(near), box);
    assert.notEqual(a, "clear");
    const other = none.slice();
    other[4 * 100 + 3] = 1;
    assert.notEqual(t.tileSig(sq(other), box), a);
  });
});

describe("the tiles kept", () => {
  test("by the account's name of them, dropped at sign-out", () => {
    const at = { level: 0, x: 1, y: 2 };
    const ana = t.tileKey(map({ picture: "ana1" }), "b.canvas", "s", at, "clear");
    const bia = t.tileKey(map({ picture: "bia2" }), "b.canvas", "s", at, "clear");
    assert.notEqual(ana, bia);
    t.keepTile(ana, "data:image/webp;base64,AA");
    assert.equal(t.heldTile(ana), "data:image/webp;base64,AA");
    assert.equal(t.heldTile(bia), undefined, "another account finds none");
    t.dropFogTiles();
    assert.equal(t.heldTile(ana), undefined);
    assert.equal(t.heldCount(), 0);
  });
  test("a painted picture is cut lossy, a drawn one lossless", () => {
    assert.equal(t.isPainted("mapas/cripta.jpg"), true);
    assert.equal(t.isPainted("mapas/cripta.webp"), true);
    assert.equal(t.isPainted("mapas/cripta.png"), false);
  });
});

describe("the words", () => {
  test("in both languages, the same keys", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    assert.match(pt.preparing("Cripta", 3, 17), /3 de 17/);
    assert.match(en.missing("Crypt"), /has not reached you/);
    assert.match(pt.players, /jogadores/);
  });
});

describe("a tile the server did not serve though it is open here (I2 of 2026-11-21)", () => {
  const sq = (covered) => ({ x: 0, y: 0, step: 100, cols: 4, rows: 2, covered: covered ? Uint8Array.from(covered) : null });
  test("wholly under this window's fog: as it should be", () => {
    const box = { x: 0, y: 0, w: 200, h: 100 };
    assert.equal(t.tileCovered(sq([1, 1, 0, 0, 0, 0, 0, 0]), box), true);
    assert.equal(t.tileCovered(sq([1, 0, 0, 0, 0, 0, 0, 0]), box), false, "one square open");
    assert.equal(t.tileCovered(sq(null), box), false, "no fog");
    assert.equal(t.tileCovered(null, box), false);
  });
  test("asked again, later each time, never kept as none", () => {
    t.dropFogTiles();
    const key = t.tileKey(map(), "b.canvas", "s", { level: 0, x: 0, y: 0 }, "clear");
    assert.equal(t.missWait(key, 0), 0, "never missed: now");
    t.missTile(key, 0);
    assert.equal(t.heldTile(key), undefined, "not kept as none");
    assert.equal(t.wasMissed(key), true);
    assert.equal(t.missWait(key, 0), 1000);
    assert.equal(t.missWait(key, 1000), 0, "due after a second");
    t.missTile(key, 1000);
    assert.equal(t.missWait(key, 1000), 2000);
    for (let i = 0; i < 10; i++) t.missTile(key, 5000);
    assert.equal(t.missWait(key, 5000), t.MISS_WAIT_MOST, "at most every 15 s");
    t.servedTile(key);
    assert.equal(t.wasMissed(key), false, "served at last");
    t.missTile(key, 0);
    t.dropFogTiles();
    assert.equal(t.wasMissed(key), false, "dropped at sign-out");
  });
  test("a tile answered 'later' waits a second before it is asked again (I1 of 2026-11-22)", () => {
    t.dropFogTiles();
    const key = t.tileKey(map(), "b.canvas", "s", { level: 0, x: 1, y: 0 }, "clear");
    assert.equal(t.tileWait(key, 0), 0, "never paced: now");
    t.laterTile(key, 0);
    assert.equal(t.tileWait(key, 0), t.LATER_WAIT, "not asked again at once");
    assert.equal(t.tileWait(key, 500), t.LATER_WAIT - 500);
    assert.equal(t.tileWait(key, t.LATER_WAIT), 0, "due after the wait");
    assert.equal(t.wasMissed(key), false, "paced is not missed");
    t.laterTile(key, 0);
    t.missTile(key, 0);
    t.missTile(key, 0);
    assert.equal(t.tileWait(key, 0), 2000, "the longer of the two waits");
    t.laterTile(key, 0);
    t.servedTile(key);
    assert.equal(t.tileWait(key, 0), 0, "served at last");
    t.laterTile(key, 0);
    t.dropFogTiles();
    assert.equal(t.tileWait(key, 0), 0, "dropped at sign-out");
  });
  test("a scene looked at anew asks its tiles at once (N2 of 2026-11-22)", () => {
    t.dropFogTiles();
    const mine = t.tileKey(map(), "b.canvas", "s2", { level: 0, x: 0, y: 0 }, "clear");
    const other = t.tileKey(map(), "b.canvas", "s1", { level: 0, x: 0, y: 0 }, "clear");
    const elsewhere = t.tileKey(map(), "c.canvas", "s2", { level: 0, x: 0, y: 0 }, "clear");
    for (let i = 0; i < 6; i++) for (const k of [mine, other, elsewhere]) t.missTile(k, 0);
    t.laterTile(mine, 0);
    assert.equal(t.tileWait(mine, 0), t.MISS_WAIT_MOST);
    t.freshScene("b.canvas", "s2");
    assert.equal(t.tileWait(mine, 0), 0, "the scene's own: now");
    assert.equal(t.wasMissed(mine), false);
    assert.equal(t.tileWait(other, 0), t.MISS_WAIT_MOST, "another scene keeps its wait");
    assert.equal(t.tileWait(elsewhere, 0), t.MISS_WAIT_MOST, "another board's keeps its wait");
  });
  test("the words while the tiles come, in both languages", () => {
    assert.equal(words.fogStrings("pt-BR").loading, "Carregando o mapa…");
    assert.equal(words.fogStrings("en").loading, "Loading the map…");
  });
});

describe("a map card cropped or turned (review 2026-12-06; a crop hides, decided 2026-12-06)", () => {
  // A turned or flipped card serves no tile while something is covered
  // (fails closed: its tiles are laid upright, `scene_anchor::card_turned`);
  // a cropped one serves its players only the crop's part, which the game
  // master's window cuts (`scene_anchor::card_crop`).
  const card = (over = {}, node = {}) => ({ id: "m", type: "embeddable", angle: 0, customData: { canvas: { id: "m", type: "file", file: "mapa.jpg", ...node } }, ...over });
  const crop = { x: 0.5, y: 0, w: 0.5, h: 1 };
  test("upright and whole: neither turned nor cropped", () => {
    assert.equal(t.mapTurned(card()), false);
    assert.equal(t.mapTurned(card({ scale: [1, 1] })), false);
    assert.equal(t.mapTurned(undefined), false);
    assert.equal(t.mapCropped(card()), false);
    assert.equal(t.mapCropped(card({}, { verso: { crop: null } })), false);
    assert.equal(t.mapCropped(undefined), false);
  });
  test("turned or flipped: turned; a crop is no turn", () => {
    assert.equal(t.mapTurned(card({ angle: Math.PI / 2 })), true);
    assert.equal(t.mapTurned(card({ scale: [-1, 1] })), true);
    assert.equal(t.mapTurned(card({}, { verso: { crop } })), false);
    assert.equal(t.mapCropped(card({}, { verso: { crop } })), true);
    // A crop that does not read is still a crop: the server serves nothing.
    assert.equal(t.mapCropped(card({}, { verso: { crop: "left" } })), true);
  });
  test("the element's own angle wins over its node's", () => {
    assert.equal(t.mapTurned(card({ angle: 0 }, { verso: { angle: 1.5708 } })), false);
  });
  test("the crop's part in whole pixels, and none for a crop that names none", () => {
    assert.deepEqual(t.cropRect(800, 600, { x: 0, y: 0, w: 0.5, h: 1 }), { x: 0, y: 0, w: 400, h: 600 });
    assert.deepEqual(t.cropRect(800, 600, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }), { x: 400, y: 300, w: 400, h: 300 });
    // Rounded to the nearest pixel; past the picture held to its edge.
    assert.deepEqual(t.cropRect(1001, 1001, { x: 0.1234, y: 0, w: 0.8766, h: 1.0001 }), { x: 124, y: 0, w: 877, h: 1001 });
    for (const bad of [{ x: 0, y: 0, w: 0, h: 1 }, { x: -0.1, y: 0, w: 0.5, h: 1 }, { x: 0, y: 0, w: NaN, h: 1 }, { x: 1, y: 0, w: 0.5, h: 1 }, { x: 0, y: 0, w: 0.0001, h: 1 }]) {
      assert.equal(t.cropRect(800, 600, bad), null, JSON.stringify(bad));
    }
  });
  test("what his window does: cut the crop the server names, never the whole picture for an older server", () => {
    const plain = {};
    const cropped = { cropped: true };
    assert.equal(t.cutPlan({ needed: false, ready: false, crop: null }, cropped), "none");
    assert.equal(t.cutPlan({ needed: true, ready: true, crop }, cropped), "none");
    assert.equal(t.cutPlan({ needed: true, ready: false, crop }, cropped), "cut");
    assert.equal(t.cutPlan({ needed: true, ready: false, crop: null }, plain), "cut");
    // A server from before 2026-12-06 names no crop: nothing is cut.
    assert.equal(t.cutPlan({ needed: true, ready: false }, cropped), "old-server");
    assert.equal(t.cutPlan({ needed: true, ready: false }, plain), "cut");
    // Turned: nothing cut, said.
    assert.equal(t.cutPlan({ needed: true, ready: false, crop }, { turned: true, cropped: true }), "turned");
    assert.equal(t.cutPlan({ needed: false, ready: false, crop: null }, { turned: true }), "none");
  });
  test("the words, in both languages", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.match(pt.turned("Cripta"), /Cripta.*girado/);
    assert.match(en.turned("Crypt"), /Crypt.*turned/);
    assert.doesNotMatch(pt.turnedShort, /recortado/);
    assert.doesNotMatch(en.turnedShort, /cropped/);
    assert.match(pt.turnedShort, /girado/);
    assert.match(en.turnedShort, /turned/);
    assert.match(pt.croppedOld("Cripta"), /Cripta.*recortado.*servidor/);
    assert.match(en.croppedOld("Crypt"), /Crypt.*cropped.*server/);
    assert.match(pt.croppedOldShort, /servidor/);
    assert.match(en.croppedOldShort, /server/);
  });
});

describe("a fogged map past 8,192 pixels (review 2026-12-06, render-fog-light 2)", () => {
  // Refused once per picture, never decoded again after each fog stroke:
  // the game master's window keeps the refusal by the picture's hash, and
  // says the true reason, with the size.
  test("the refusal kept by the picture's hash", () => {
    assert.equal(t.tooLargeOf("h-big"), undefined);
    const e = new t.PictureTooLarge(20000, 6000, 16384);
    assert.equal(e instanceof Error, true);
    assert.deepEqual([e.width, e.height, e.most], [20000, 6000, 16384]);
    t.keepTooLarge("h-big", e);
    assert.deepEqual(t.tooLargeOf("h-big"), { width: 20000, height: 6000, most: 16384, mb: 0, here: false });
    assert.equal(t.tooLargeOf("h-other"), undefined, "another picture (or the same one made smaller) is cut");
    assert.equal(t.tooLargeOf(""), undefined, "no hash: nothing kept");
  });
  test("the words say the size and the side, not 'try again', in both languages", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.match(pt.tooLarge("Cripta", 20000, 6000, 16384), /Cripta.*20000 × 6000.*16\.384/);
    assert.match(en.tooLarge("Crypt", 20000, 6000, 16384), /Crypt.*20000 × 6000.*16,384/);
    assert.match(en.tooLarge("Crypt", 9000, 6000, 8192), /Crypt.*9000 × 6000.*8,192.*this device or this server/);
    assert.match(pt.tooLarge("Cripta", 9000, 6000, 8192), /8\.192.*neste aparelho ou neste servidor/);
    assert.doesNotMatch(en.tooLarge("Crypt", 20000, 6000, 16384), /try again|this device/);
    assert.match(pt.tooLargeShort, /grande demais/);
    assert.match(en.tooLargeShort, /too large/);
  });
});

describe("a fogged map up to 16,384 pixels a side (decided 2026-12-06: the limit raised)", () => {
  // A computer cuts up to 16,384 a side (what its web view decodes into
  // one bitmap); a phone or tablet keeps 8,192; the server takes 16,384.
  test("a computer cuts up to 16,384 a side, a phone or tablet up to 8,192", () => {
    assert.equal(t.cutSideMost(false), 16384);
    assert.equal(t.cutSideMost(true), 8192);
    for (const [w, h] of [[8192, 8192], [8193, 600], [12288, 12288], [16384, 16384], [16384, 300]]) {
      assert.equal(t.sideRefused(w, h, t.cutSideMost(false)), false, `${w} × ${h} on a computer`);
    }
    assert.equal(t.sideRefused(16385, 10, t.cutSideMost(false)), true);
    assert.equal(t.sideRefused(8192, 4000, t.cutSideMost(true)), false);
    assert.equal(t.sideRefused(8193, 10, t.cutSideMost(true)), true);
    assert.equal(t.sideRefused(0, 10, 16384), true);
  });
  test("the drawn scene and the poster stay at 8,192: drawn whole on one canvas", () => {
    assert.equal(t.SIDE_MOST, 8192);
  });
  test("the tile plan of a 12,288 and a 16,384 map: levels, tiles, sizes", () => {
    assert.deepEqual(t.pyramid(12288, 12288), { levels: 7, total: 48 * 48 + 24 * 24 + 12 * 12 + 6 * 6 + 3 * 3 + 2 * 2 + 1 });
    assert.deepEqual(t.pyramid(16384, 16384), { levels: 7, total: 4096 + 1024 + 256 + 64 + 16 + 4 + 1 });
    assert.deepEqual(t.levelSize(16384, 16384, 6), [256, 256]);
    assert.deepEqual(t.levelSize(12288, 12288, 6), [192, 192]);
    assert.deepEqual(t.pyramid(16384, 300), { levels: 7, total: 64 * 2 + 32 + 16 + 8 + 4 + 2 + 1 });
  });
  test("a 16,384 map on the board: the level for the zoom and the tiles where they lie", () => {
    // Laid in an 8,192-unit box: two pixels a unit.
    const m = map({ width: 16384, height: 16384, levels: 7, x: 0, y: 0, w: 8192, h: 8192 });
    assert.equal(t.levelFor(m, 2), 0, "a screen pixel a picture pixel: the first level");
    assert.equal(t.levelFor(m, 1 / 32), 6, "zoomed far out: the top level");
    assert.equal(t.levelFor(m, 1 / 4096), 6, "never past the top level");
    const top = t.tilesIn(m, 6, [0, 0, 8192, 8192]);
    assert.deepEqual(top.map((x) => [x.level, x.x, x.y, x.box.w]), [[6, 0, 0, 8192]]);
    // The last tile of the first level: its square on the board.
    const corner = t.tilesIn(m, 0, [8191, 8191, 8192, 8192]);
    assert.deepEqual(corner.map((x) => [x.x, x.y, x.box]), [[63, 63, { x: 8064, y: 8064, w: 128, h: 128 }]]);
  });
  test("past 8,192² what was decoded is checked; a picture this web view cannot decode whole is refused here", () => {
    assert.equal(t.CHECKED_PIXELS, 8192 * 8192);
    const e = new t.PictureTooLarge(12288, 12288, 16384, 0, true);
    t.keepTooLarge("h-here", e);
    assert.equal(t.tooLargeOf("h-here").here, true);
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.match(t.refusedWords(en, "Crypt", e), /Crypt.*12288 × 12288.*this device can open at once/);
    assert.match(t.refusedWords(pt, "Cripta", e), /Cripta.*12288 × 12288.*este aparelho consegue abrir/);
    assert.match(t.refusedWords(en, "Crypt", new t.PictureTooLarge(20000, 6000, 16384)), /20000 × 6000.*16,384/);
    assert.match(t.refusedWords(en, "Crypt", new t.PictureTooLarge(16384, 16384, 0, 384)), /384 MB/);
  });
  test("a server's refusal of the tiles' bytes is read too", () => {
    assert.equal(t.serverBytesMost("a picture's tiles hold at most 384 MB together"), 384);
    assert.equal(t.serverBytesMost("a fogged map is at most 8192 pixels on its longest side"), null);
    const e = new t.PictureTooLarge(16384, 16384, 0, 384);
    t.keepTooLarge("h-heavy", e);
    assert.equal(t.tooLargeOf("h-heavy").mb, 384);
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.match(en.tooHeavy("Crypt", 384), /Crypt.*384 MB.*JPEG or WebP/);
    assert.match(pt.tooHeavy("Cripta", 384), /Cripta.*384 MB.*JPEG ou WebP/);
  });
  test("an older server's refusal names the side it takes", () => {
    assert.equal(t.serverSideMost("a fogged map is at most 8192 pixels on its longest side"), 8192);
    assert.equal(t.serverSideMost("a fogged map is at most 16384 pixels on its longest side"), 16384);
    assert.equal(t.serverSideMost("the picture changed since it was cut: cut it again"), null);
  });
});

describe("a player whose scene's map has not reached her", () => {
  // The same words whether the game master's computer is preparing it or
  // it was refused (too large, cropped): true either way, and nothing of
  // the map said.
  test("no promise that it is on its way, in both languages", () => {
    const pt = words.fogStrings("pt-BR");
    const en = words.fogStrings("en");
    assert.match(en.missing("Crypt"), /Crypt.*has not reached you.*covered/);
    assert.match(pt.missing("Cripta"), /Cripta.*não chegou para você.*coberta/);
    assert.doesNotMatch(en.missing("Crypt"), /yet/);
    assert.doesNotMatch(pt.missing("Cripta"), /ainda/);
    assert.match(en.waiting, /has not reached you/);
    assert.match(pt.waiting, /não chegou para você/);
  });
});

describe("what a tile on its way leaves bare (the review of 2026-12-22)", () => {
  // 8 × 4 squares of 10 units from (100, 0); a tile over the left 6 × 3.
  const sq = (covered) => ({ x: 100, y: 0, step: 10, cols: 8, rows: 4, covered: Uint8Array.from([...covered.join("")], (c) => (c === "#" ? 1 : 0)) });
  const box = { x: 100, y: 0, w: 60, h: 30 };
  const was = sq(["########", "##....##", "########", "########"]);
  test("the squares covered when it was cut and open now, as runs along the rows", () => {
    const now = sq(["##....##", "#......#", "########", "########"]);
    assert.deepEqual(t.bareRuns(was, now, box), [
      { x: 120, y: 0, w: 40, h: 10 },
      { x: 110, y: 10, w: 10, h: 10 },
    ]);
  });
  test("nothing where the same is open, or where less is", () => {
    assert.deepEqual(t.bareRuns(was, was, box), []);
    assert.deepEqual(t.bareRuns(was, sq(["########", "########", "########", "########"]), box), []);
  });
  test("the box whole when nothing was drawn there; nothing under a tile cut with no fog", () => {
    assert.deepEqual(t.bareRuns(null, was, box), [box]);
    assert.deepEqual(t.bareRuns({ ...was, covered: null }, was, box), []);
  });

  // The review of 2026-12-22: the coarse tile stretched beneath a drawn
  // scene's transparent ones showed as smudges along every line.
  test("the coarse tile is left out where the zoom's own lies over it", () => {
    const box = { x: 100, y: 0, w: 400, h: 200 };
    assert.equal(t.lessHoles(box, []), undefined);
    assert.equal(t.lessHoles(box, [{ x: 500, y: 0, w: 100, h: 100 }]), undefined, "beside it");
    assert.equal(t.lessHoles(box, [{ x: 200, y: 50, w: 100, h: 50 }]), "polygon(evenodd,0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,25% 25%,50% 25%,50% 50%,25% 50%,25% 25%,0% 0%)");
    // One that passes its edge ends at the edge.
    assert.ok(t.lessHoles(box, [{ x: 0, y: 0, w: 200, h: 100 }]).includes(",0% 0%,25% 0%,25% 50%,0% 50%,0% 0%,0% 0%)"));
  });
});
