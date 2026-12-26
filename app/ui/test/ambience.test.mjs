// Animated maps (ADR 0121 items 9 and 11): a video map's names, when it
// plays, its poster's size and the source the desktop reads whole; the
// scene's weather as written and read, its fields moved and drawn — and
// what a frame costs at 1,500 pixels, the maintainer's "Verso must be
// light" (target: under 1 ms of the window's own work a frame). The Rust
// side names the poster the same way (video_map.rs), and the core serves
// the weather's two keys only (canvas_scene.rs).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import { cpuNow } from "./cpu.mjs";

await esbuild.build({
  entryPoints: ["src/board/videoMap.ts", "src/board/weather.ts", "src/board/weatherDraw.ts", "src/board/ambienceStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/ambience",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const vm = await import("./.bundles/ambience/videoMap.mjs");
const w = await import("./.bundles/ambience/weather.mjs");
const wd = await import("./.bundles/ambience/weatherDraw.mjs");
const { AMBIENCE_STRINGS } = await import("./.bundles/ambience/ambienceStrings.mjs");

test("a video map's poster is named as the core names it", () => {
  for (const v of ["a.mp4", "Mapas/Caverna.WEBM", "x/y.m4v", "z.mov"]) assert.ok(vm.isVideoFile(v), v);
  for (const p of ["a.png", "Mapas/a.mp4.png", "x.md"]) assert.ok(!vm.isVideoFile(p), p);
  // Two videos of one stem, two posters (board-ui M12); an old poster by
  // the stem is still one.
  assert.equal(vm.posterOf("Mapas/caverna.mp4"), "Mapas/caverna.mp4.poster.jpg");
  assert.equal(vm.posterOf("caverna.webm"), "caverna.webm.poster.jpg");
  assert.ok(vm.isPoster("Mapas/caverna.mp4.poster.jpg") && vm.isPoster("Mapas/caverna.poster.jpg") && !vm.isPoster("Mapas/caverna.jpg"));
  const rust = readFileSync(new URL("../../../crates/verso-core/src/video_map.rs", import.meta.url), "utf8");
  assert.match(rust, /pub const POSTER_SUFFIX: &str = "\.poster\.jpg";/);
  const exts = /pub const VIDEO_EXTENSIONS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
  assert.ok(exts);
  assert.deepEqual([...exts[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), ["m4v", "mov", "mp4", "webm"]);
});

test("a turned video map is drawn turned for the players, as the game master's card is (item 4 of the review of 2026-12-06)", () => {
  assert.deepEqual(vm.videoTurn(0.5), { transform: "rotate(0.5rad)" });
  for (const none of [0, null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(vm.videoTurn(none), {});
  const layer = readFileSync(new URL("../src/board/sceneLayer.tsx", import.meta.url), "utf8");
  assert.match(layer, /board-fog-video-turn" style=\{videoTurn\(m\.angle\)\}/);
});

test("a video plays only shown, on the screen and with motion not reduced", () => {
  assert.equal(vm.plays({ hidden: false, reduced: false, onScreen: true }), true);
  assert.equal(vm.plays({ hidden: true, reduced: false, onScreen: true }), false);
  assert.equal(vm.plays({ hidden: false, reduced: true, onScreen: true }), false);
  assert.equal(vm.plays({ hidden: false, reduced: false, onScreen: false }), false);
});

test("a video plays straight from its address everywhere, the desktop's scheme answering byte ranges (I3 of 2026-11-21)", () => {
  const play = readFileSync(new URL("../src/board/videoPlay.ts", import.meta.url), "utf8");
  assert.doesNotMatch(play, /createObjectURL/, "no copy in memory");
  assert.equal(vm.readWhole, undefined);
  const scheme = readFileSync(new URL("../../src-tauri/src/protocol.rs", import.meta.url), "utf8");
  assert.match(scheme, /serve_range/);
});

test("a poster's frame is read a little in, after a seek (WebKit's empty first frame)", () => {
  assert.equal(vm.posterTime(60), 0.1);
  assert.equal(vm.posterTime(0.1), 0.05);
  assert.equal(vm.posterTime(NaN), 0);
  assert.match(readFileSync(new URL("../src/board/videoPoster.ts", import.meta.url), "utf8"), /addEventListener\("seeked"/);
});

test("a video map keeps its last frame drawn when the window goes behind another (real-app 2026-11-22: the Mac's video maps vanished while Calendar had focus)", () => {
  // The still under the video is drawn small: never a 4K canvas.
  assert.deepEqual(vm.stillSize(1024, 768), { w: 1024, h: 768 });
  assert.deepEqual(vm.stillSize(3840, 2160), { w: 2048, h: 1152 });
  assert.equal(vm.stillSize(0, 0), null);
  const card = readFileSync(new URL("../src/board/videoCard.tsx", import.meta.url), "utf8");
  // A canvas lies under the video, the still drawn into it.
  assert.match(card, /<canvas[^>]*className="board-video-still"/);
  assert.ok(card.indexOf("board-video-still") < card.indexOf("<video"), "the still is under the video");
  const play = readFileSync(new URL("../src/board/videoPlay.ts", import.meta.url), "utf8");
  // The frame is kept before each pause, at the first frame, and when the
  // window loses the focus (before macOS hides the page and WebKit lets the
  // video's layer go).
  assert.match(play, /keep\(\);\s*el\.pause\(\)/);
  assert.match(play, /addEventListener\("loadeddata", keep\)/);
  assert.match(play, /window\.addEventListener\("blur", keep\)/);
  assert.match(play, /window\.removeEventListener\("blur", keep\)/);
  const css = readFileSync(new URL("../css/board.css", import.meta.url), "utf8");
  assert.match(css, /\.board-card-video > \.board-video-still \{[^}]*position: absolute/);
});

test("a poster is the video's size, its longest side at most a fogged map's", () => {
  assert.deepEqual(vm.posterSize(1920, 1080), { w: 1920, h: 1080 });
  assert.deepEqual(vm.posterSize(16384, 8192), { w: 8192, h: 4096 });
  assert.equal(vm.posterSize(0, 10), null);
});

test("the weather's frame rate is the device's: one of the choices, 30 by default (decided 2026-11-21)", () => {
  assert.equal(wd.WEATHER_FPS, 30);
  assert.deepEqual([...wd.WEATHER_FPS_CHOICES], [12, 24, 30, 60]);
  assert.equal(wd.weatherFps(undefined), 30);
  assert.equal(wd.weatherFps(12), 12);
  assert.equal(wd.weatherFps(60), 60);
  for (const bad of [0, 7, -30, 1000, "12", null, Number.NaN]) assert.equal(wd.weatherFps(bad), 30, String(bad));
});

test("a scene's weather is read, written and taken off as the core serves it", () => {
  const scene = { grid: null, map: null, anchor: null, rest: {} };
  assert.equal(w.weatherOf({}), null);
  const rain = w.withWeather(scene, { kind: "rain", strength: "strong" });
  assert.deepEqual(rain.rest.weather, { kind: "rain", strength: "strong" });
  assert.deepEqual(w.weatherOf(rain.rest), { kind: "rain", strength: "strong" });
  assert.equal(w.weatherOf({ weather: { kind: "hail" } }), null, "a kind not known draws nothing");
  assert.deepEqual(w.weatherOf({ weather: { kind: "snow", strength: "x" } }), { kind: "snow", strength: "medium" });
  assert.equal(w.weatherOf({ weather: "rain" }), null);
  assert.ok(!("weather" in w.withWeather(rain, null).rest));
  // Every key it writes is one the core serves.
  const rust = readFileSync(new URL("../../../crates/verso-core/src/canvas_scene.rs", import.meta.url), "utf8");
  const keys = /pub const PUBLIC_WEATHER_KEYS: \[&str; \d+\] = \[([^\]]*)\]/.exec(rust);
  assert.ok(keys);
  assert.deepEqual([...keys[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), Object.keys(rain.rest.weather).sort());
  const scenes = /pub const PUBLIC_SCENE_KEYS: \[&str; \d+\] =\s*\[([^\]]*)\]/.exec(rust);
  assert.ok(scenes && /WEATHER/.test(scenes[1]));
  assert.match(rust, /pub const WEATHER: &str = "weather";/);
});

test("a field stays in its square, and a late frame does not jump", () => {
  for (const kind of w.WEATHER_KINDS) {
    const f = wd.fieldOf({ kind, strength: "strong" }, 3);
    assert.equal(f.x.length, wd.COUNTS[kind].strong);
    for (let i = 0; i < 200; i++) wd.step(f, 1 / 30);
    wd.step(f, 60);
    for (let i = 0; i < f.x.length; i++) {
      assert.ok(f.y[i] >= 0 && f.y[i] <= 1, `${kind} y ${f.y[i]}`);
      assert.ok(f.x[i] >= -0.31 && f.x[i] <= 1.31, `${kind} x ${f.x[i]}`);
    }
  }
  // The same seed, the same field (no frame draws differently in two windows' tests).
  assert.deepEqual([...wd.fieldOf({ kind: "rain", strength: "light" }, 9).x], [...wd.fieldOf({ kind: "rain", strength: "light" }, 9).x]);
});

/** A 2D context that counts its calls. */
function stub() {
  const calls = { moveTo: 0, lineTo: 0, stroke: 0, fill: 0, rect: 0, drawImage: 0, fillRect: 0, clip: 0 };
  const ctx = {
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: "butt",
    save() {},
    restore() {},
    beginPath() {},
    clip() {
      calls.clip++;
    },
    rect() {
      calls.rect++;
    },
    moveTo() {
      calls.moveTo++;
    },
    lineTo() {
      calls.lineTo++;
    },
    stroke() {
      calls.stroke++;
    },
    fill() {
      calls.fill++;
    },
    fillRect() {
      calls.fillRect++;
    },
    drawImage() {
      calls.drawImage++;
    },
  };
  return { ctx, calls };
}

test("a field is drawn as one path, clipped to its scene", () => {
  const box = { x: 0, y: 0, w: 1500, h: 1500 };
  const rain = stub();
  wd.draw(rain.ctx, wd.fieldOf({ kind: "rain", strength: "strong" }), box, 2, null);
  assert.equal(rain.calls.stroke, 1);
  assert.equal(rain.calls.moveTo, wd.COUNTS.rain.strong);
  assert.equal(rain.calls.clip, 1);
  const snow = stub();
  wd.draw(snow.ctx, wd.fieldOf({ kind: "snow", strength: "medium" }), box, 2, null);
  assert.equal(snow.calls.fill, 1);
  const mist = stub();
  wd.draw(mist.ctx, wd.fieldOf({ kind: "mist", strength: "light" }), box, 2, {});
  assert.equal(mist.calls.drawImage, wd.COUNTS.mist.light);
  // Where nothing moves, one still tint.
  const still = stub();
  wd.tint(still.ctx, { kind: "rain", strength: "light" }, box);
  assert.equal(still.calls.fillRect, 1);
  assert.equal(still.calls.moveTo, 0);
});

test("the drifting mist shows on a light map: its clouds at least half opaque (real-app 2026-11-21 M16)", () => {
  for (const strength of ["light", "medium", "strong"]) {
    const s = stub();
    let alpha = 0;
    Object.defineProperty(s.ctx, "globalAlpha", { set: (v) => (alpha = Math.max(alpha, v)), get: () => alpha });
    wd.draw(s.ctx, wd.fieldOf({ kind: "mist", strength }), { x: 0, y: 0, w: 1500, h: 1500 }, 2, {});
    assert.ok(alpha >= 0.5, `${strength}: ${alpha}`);
  }
  assert.ok(wd.COUNTS.mist.light >= 4);
});

test("zoomed into a large scene, only the clouds that meet the screen are drawn; a pan is drawn at once (Fable 2026-11-21 board-ui M13)", () => {
  const f = wd.fieldOf({ kind: "mist", strength: "strong" });
  const all = stub();
  wd.draw(all.ctx, f, { x: 0, y: 0, w: 1500, h: 1500 }, 2, {});
  assert.equal(all.calls.drawImage, f.x.length, "the whole scene on the screen: every cloud");
  const zoomed = stub();
  // The scene 20 screens wide, the screen at its top-left corner.
  wd.draw(zoomed.ctx, f, { x: 0, y: 0, w: 30000, h: 30000 }, 2, {}, { w: 1500, h: 1000 });
  assert.ok(zoomed.calls.drawImage < f.x.length, `${zoomed.calls.drawImage} of ${f.x.length}`);
  const src = readFileSync(new URL("../src/board/weatherLayer.tsx", import.meta.url), "utf8");
  assert.match(src, /if \(frame\) \{\n\s+paint\(0\);\n\s+return;/, "a view change paints at once while the loop runs");
});

test("a scene off the screen is not drawn", () => {
  const v = { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 };
  assert.equal(wd.onScreen({ x: 900, y: 0, width: 100, height: 100 }, v, 2), null);
  assert.deepEqual(wd.onScreen({ x: 100, y: 50, width: 100, height: 100 }, v, 2), { x: 200, y: 100, w: 200, h: 200 });
});

test("MEASURE a frame of weather at 1,500 pixels costs well under a millisecond of the window's work", () => {
  const box = { x: 0, y: 0, w: 1500, h: 1500 };
  const frames = 600;
  const out = [];
  for (const kind of w.WEATHER_KINDS) {
    const f = wd.fieldOf({ kind, strength: "strong" }, 5);
    const { ctx } = stub();
    // Warmed, then timed.
    for (let i = 0; i < 60; i++) {
      wd.step(f, 1 / 30);
      wd.draw(ctx, f, box, 2, {});
    }
    const t0 = cpuNow();
    for (let i = 0; i < frames; i++) {
      wd.step(f, 1 / 30);
      wd.draw(ctx, f, box, 2, {});
    }
    const ms = (cpuNow() - t0) / frames;
    out.push(`${kind} ${ms.toFixed(4)} ms`);
    assert.ok(ms < 1, `${kind}: ${ms} ms a frame`);
  }
  console.log(`MEASURE weather, strong, 1500 px, step + path a frame: ${out.join(", ")}`);
});

test("the weather's and the video's words are in both languages", () => {
  const { pt, en } = AMBIENCE_STRINGS;
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  for (const k of [...w.WEATHER_KINDS, "none"]) assert.ok(pt.kinds[k] && en.kinds[k] && pt.kinds[k] !== en.kinds[k], k);
  for (const k of w.STRENGTHS) assert.ok(pt.strengths[k] && en.strengths[k], k);
  assert.match(pt.weatherOf("Cripta", pt.kinds.rain, pt.strengths.strong), /Cripta.*chuva, forte/);
  assert.match(en.weatherOf("Crypt", en.kinds.snow, en.strengths.light), /Crypt.*snow, light/);
});
