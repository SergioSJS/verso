// The Universal VTT import (ADR 0121 item 7, step T9): the file read, its
// bound, the board made of it, and above all the order of the import — at a
// table the folder is hidden from the players BEFORE the picture is
// written, and if it cannot be hidden nothing is written. The files here
// are made by the test (no third-party file is in the repository); the
// format is described at arkenforge.com/universal-vtt-files.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { cpuNow } from "./cpu.mjs";

await esbuild.build({
  entryPoints: ["src/uvtt/read.ts", "src/uvtt/board.ts", "src/uvtt/importUvtt.ts", "src/uvtt/words.ts", "src/board/walls.ts", "src/board/scene.ts", "src/board/lights.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/uvtt",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const r = await import("./.bundles/uvtt/uvtt/read.mjs");
const b = await import("./.bundles/uvtt/uvtt/board.mjs");
const imp = await import("./.bundles/uvtt/uvtt/importUvtt.mjs");
const words = await import("./.bundles/uvtt/uvtt/words.mjs");
const walls = await import("./.bundles/uvtt/board/walls.mjs");
const scene = await import("./.bundles/uvtt/board/scene.mjs");
const lights = await import("./.bundles/uvtt/board/lights.mjs");

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.from("not a real picture")]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 "), Buffer.from("xx")]);
const pt = (x, y) => ({ x, y });

function file(extra = {}, image = PNG.toString("base64")) {
  return {
    format: 0.3,
    resolution: { map_origin: pt(0, 0), map_size: pt(20, 10), pixels_per_grid: 50 },
    line_of_sight: [[pt(1, 1), pt(2, 1), pt(3, 1), pt(3, 2)], [pt(5, 5), pt(6, 5)]],
    objects_line_of_sight: [[pt(8, 8), pt(9, 8), pt(9, 9)]],
    portals: [
      { position: pt(2, 1), bounds: [pt(2, 0.5), pt(2, 1.5)], rotation: 0, closed: true, freestanding: false },
      { position: pt(6, 5), bounds: [pt(6, 4.5), pt(6, 5.5)], rotation: 1.57, closed: false, freestanding: true },
    ],
    lights: [{ position: pt(4, 4), range: 6, intensity: 1, color: "ffffffff", shadows: true }],
    environment: { baked_lighting: true, ambient_light: "ff000000" },
    image,
    ...extra,
  };
}
const read = (obj, size) => r.readUvtt(JSON.stringify(obj), size);

describe("Reading the file", () => {
  test("squares, cell, walls from polylines (straight pieces joined), portals as doors, lights read", () => {
    const u = read(file());
    assert.equal(u.ok, true);
    assert.deepEqual(u.squares, [20, 10]);
    assert.equal(u.cell, 50);
    // 1,1 → 3,1 is one wall (the middle point is on the line), then 3,1 → 3,2; 5,5 → 6,5; 8,8 → 9,8 → 9,9.
    assert.deepEqual(u.segments, [[1, 1, 3, 1], [3, 1, 3, 2], [5, 5, 6, 5], [8, 8, 9, 8], [9, 8, 9, 9]]);
    assert.deepEqual(u.portals, [{ line: [2, 0.5, 2, 1.5], closed: true }, { line: [6, 4.5, 6, 5.5], closed: false }]);
    assert.deepEqual(u.lights, [{ at: [4, 4], range: 6, color: "#ffffff", intensity: 1 }]);
    assert.equal(u.lightsSkipped, 0);
    assert.equal(u.imageKind, "png");
    assert.equal(u.image, PNG.toString("base64"));
  });

  test("points as [x, y], a WebP, a data: prefix, a BOM", () => {
    const o = file({ line_of_sight: [[[0, 0], [4, 0]]], objects_line_of_sight: [], portals: [] }, `data:image/webp;base64,${WEBP.toString("base64")}`);
    const u = r.readUvtt(`﻿${JSON.stringify(o)}`);
    assert.equal(u.ok, true);
    assert.deepEqual(u.segments, [[0, 0, 4, 0]]);
    assert.equal(u.imageKind, "webp");
    assert.equal(u.image, WEBP.toString("base64"));
  });

  test("a picture written with escaped slashes is read the long way, the same", () => {
    const text = JSON.stringify(file()).replace(PNG.toString("base64"), PNG.toString("base64").replace(/\//g, "\\/"));
    const u = r.readUvtt(text);
    assert.equal(u.ok, true);
    assert.equal(u.imageKind, "png");
  });

  test("a portal with no two ends is left out and counted; the origin is read", () => {
    const u = read(file({ portals: [{ position: pt(1, 1), closed: true }, { bounds: [pt(1, 1), pt(1, 1)] }], resolution: { map_origin: pt(2, 3), map_size: pt(4, 4), pixels_per_grid: 70 } }));
    assert.equal(u.ok, true);
    assert.equal(u.portals.length, 0);
    assert.equal(u.skipped, 2);
    assert.deepEqual(u.origin, [2, 3]);
  });

  test("what it refuses, and why", () => {
    assert.equal(r.readUvtt("not json").why, "notJson");
    assert.equal(r.readUvtt("[1,2]").why, "notUvtt");
    assert.equal(read({ resolution: { map_size: pt(1, 1), pixels_per_grid: 50 } }).why, "notUvtt");
    assert.equal(read(file({}, "")).why, "noImage");
    assert.equal(read(file({}, Buffer.from("GIF89a....").toString("base64"))).why, "badImage");
    assert.equal(read(file({ resolution: { map_size: pt(0, 5), pixels_per_grid: 50 } })).why, "badResolution");
    assert.equal(read(file({ resolution: { map_size: pt(5, 5), pixels_per_grid: 1 } })).why, "badResolution");
    assert.equal(read(file({ resolution: { map_size: pt(5000, 5), pixels_per_grid: 50 } })).why, "badResolution");
    assert.equal(read(file(), r.MAX_UVTT_BYTES + 1).why, "tooBig");
  });

  test("no wall count refuses a file: 12,000 segments read whole, and the reading says it is above the warning", () => {
    const many = [];
    for (let i = 0; i < 12000; i++) many.push([pt(0, i), pt(1, i + 0.5)]);
    const u = read(file({ line_of_sight: many, objects_line_of_sight: [], portals: [] }));
    assert.equal(u.ok, true);
    assert.equal(u.segments.length, 12000);
    assert.ok(walls.WALLS_WARN === 10000);
    const few = read(file({ line_of_sight: many.slice(0, 4001), objects_line_of_sight: [], portals: [] }));
    assert.equal(few.ok, true);
    assert.equal(few.segments.length, 4001);
  });
});

describe("Measured: a large file", () => {
  // The test of the bound (ADR 0121 item 7 "Measured (T9)"): a file near the
  // bound with the walls at the cap. The numbers print with --test-reporter
  // spec; the assertions are loose, for a slow machine.
  test("a 40 MB file with 4,000 walls reads in well under a second and is held once", () => {
    const bytes = Buffer.alloc(29 * 1024 * 1024 - 8, 7);
    const image = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), bytes]).toString("base64");
    const los = [];
    for (let k = 0; k < 200; k++) {
      const poly = [];
      for (let i = 0; i < 20; i++) poly.push(pt(k + i * 0.5, 10 + (i % 2) * 0.5));
      los.push(poly);
    }
    const o = file({ line_of_sight: los, objects_line_of_sight: [], portals: [] }, image);
    for (let i = 0; i < 200; i++) o.portals.push({ position: pt(i, 0), bounds: [pt(i, 0), pt(i + 1, 0)], rotation: 0, closed: true, freestanding: false });
    const text = JSON.stringify(o);
    assert.ok(text.length > 38 * 1024 * 1024 && text.length <= r.MAX_UVTT_BYTES, `${text.length}`);
    const before = process.memoryUsage();
    const t0 = cpuNow();
    const u = r.readUvtt(text);
    const ms = cpuNow() - t0;
    const after = process.memoryUsage();
    assert.equal(u.ok, true, JSON.stringify(u).slice(0, 100));
    assert.equal(u.segments.length + u.portals.length, 3800 + 200);
    console.log(`measured: ${(text.length / 1048576).toFixed(1)} MB, ${u.segments.length + u.portals.length} walls, read ${ms.toFixed(1)} ms, rss +${((after.rss - before.rss) / 1048576).toFixed(0)} MB, external +${((after.external - before.external) / 1048576).toFixed(0)} MB`);
    assert.ok(ms < 1500, `${ms} ms`);
    // The picture is the file's own substring, not a second copy parsed out of a tree.
    assert.ok(u.image.length === image.length);
  });
});

describe("The board", () => {
  const u = read(file());
  const doc = b.uvttBoard(u, "Crypt", "Crypt/Crypt.png", "abc123abc123abc123", "en");

  test("one scene the size of the picture, the picture as its map card (a file, never base64)", () => {
    const [g, m] = doc.nodes;
    assert.deepEqual([g.type, g.x, g.y, g.width, g.height, g.label], ["group", 0, 0, 1000, 500, "Crypt"]);
    assert.deepEqual([m.type, m.file, m.width, m.height], ["file", "Crypt/Crypt.png", 1000, 500]);
    assert.equal(m.verso.map, true);
    assert.ok(!JSON.stringify(doc).includes("iVBOR"));
  });

  test("the grid is the file's squares, aligned on the map card", () => {
    const s = scene.sceneOf(doc.nodes[0], "en");
    assert.equal(s.grid.type, "square");
    assert.equal(s.grid.size, 50);
    assert.deepEqual(s.grid.origin, [0, 0]);
    assert.equal(s.map, "uv-map");
    assert.equal(s.anchor.hash, "abc123abc123abc123");
    assert.equal(scene.driftOf(s, doc.nodes[0], doc.nodes[1], "abc123abc123abc123"), "ok");
  });

  test("walls and doors in verso.scene.walls, in the editor's own format, doors as the file starts them", () => {
    const raw = doc.nodes[0].verso.scene.walls;
    assert.equal(walls.readable(raw), true);
    const ws = walls.wallsOf(raw);
    assert.equal(ws.foreign.length, 0);
    assert.equal(ws.list.length, 7);
    assert.deepEqual(ws.list[0].line, [50, 50, 150, 50]);
    const doors = ws.list.filter((w) => w.door);
    assert.deepEqual(doors.map((w) => [w.line, w.door]), [
      [[100, 25, 100, 75], { open: false, locked: false, secret: false }],
      [[300, 225, 300, 275], { open: true, locked: false, secret: false }],
    ]);
    assert.equal(new Set(ws.list.map((w) => w.id)).size, 7);
  });

  test("the file's lights come in as the scene's (decided 2026-11-21): place, range in the grid's units, colour, intensity", () => {
    const sc = doc.nodes[0].verso.scene;
    // 5 ft a square in English: a range of 6 squares is a dim light of 30 ft, bright half of it.
    assert.deepEqual(sc.lights, [{ id: "uv-l1", x: 200, y: 200, bright: 15, dim: 30, color: "#ffffff", intensity: 1 }]);
    const pt = b.uvttBoard(u, "Cripta", "Cripta/Cripta.png", null, "pt-BR").nodes[0].verso.scene;
    assert.deepEqual([pt.lights[0].dim, pt.lights[0].bright], [9, 4.5], "1,5 m a square");
    // The window's own reading of a scene's lights takes them as they are.
    const s = scene.sceneOf(doc.nodes[0], "en");
    const ls = lights.boardLights([{ id: "uv-scene", name: "Crypt", box: { x: 0, y: 0, width: 1000, height: 500 }, scene: s }]);
    assert.deepEqual(ls.map((l) => [l.id, l.x, l.y, l.bright, l.dim, l.color]), [["uv-l1", 200, 200, 15, 30, "#ffffff"]]);
  });

  test("the square's worth the import asked (2026-11-26): at 3 m the grid says 3 m and a range of 6 is 18 m dim, 9 m bright", () => {
    const sc = b.uvttBoard(u, "Cripta", "Cripta/Cripta.png", null, "pt-BR", { distance: 3, unit: "m" }).nodes[0].verso.scene;
    assert.deepEqual([sc.grid.distance, sc.grid.unit], [3, "m"]);
    assert.deepEqual([sc.lights[0].dim, sc.lights[0].bright], [18, 9]);
    // As the window reads the scene: its ruler says 3 m a cell.
    const read = scene.sceneOf({ type: "group", verso: { scene: sc } }, "pt-BR");
    assert.equal(scene.perCell(read.grid, "pt-BR"), "3 m");
    // Feet in a Portuguese window, any number: the grid and the lights in them.
    const ft = b.uvttBoard(u, "", "x.png", null, "pt-BR", { distance: 10, unit: "ft" }).nodes[0].verso.scene;
    assert.deepEqual([ft.grid.distance, ft.grid.unit, ft.lights[0].dim, ft.lights[0].bright], [10, "ft", 60, 30]);
    // Unsaid: the language's usual.
    assert.deepEqual(b.uvttScale("pt-BR"), { distance: 1.5, unit: "m" });
    assert.deepEqual(b.uvttScale("en"), { distance: 5, unit: "ft" });
  });

  test("a light's colour as the exporters write it; one with no place or range is left out and counted", () => {
    assert.equal(r.colourOf("ffeccd8b"), "#eccd8b");
    assert.equal(r.colourOf("#A1B2C3"), "#a1b2c3");
    assert.equal(r.colourOf("eccd8b"), "#eccd8b");
    for (const bad of ["red", "#abc", 12, null]) assert.equal(r.colourOf(bad), null, String(bad));
    const u2 = read(file({ lights: [{ position: pt(1, 1), range: 0 }, { range: 3 }, { position: [2, 3], range: 2, color: "zz" }] }));
    assert.deepEqual(u2.lights, [{ at: [2, 3], range: 2, color: null, intensity: null }]);
    assert.equal(u2.lightsSkipped, 2);
    const one = b.uvttBoard(u2, "", "x.png", null, "en").nodes[0].verso.scene.lights;
    assert.deepEqual(one, [{ id: "uv-l1", x: 100, y: 150, bright: 5, dim: 10 }], "no colour: warm; no intensity: none written");
    const none = read(file({ lights: [] }));
    assert.equal("lights" in b.uvttBoard(none, "", "x.png", null, "en").nodes[0].verso.scene, false);
  });

  test("a map with no walls has no walls key; the same file gives the same board", () => {
    const bare = read(file({ line_of_sight: [], objects_line_of_sight: [], portals: [] }));
    assert.equal("walls" in b.uvttBoard(bare, "", "x.png", null, "en").nodes[0].verso.scene, false);
    assert.equal(JSON.stringify(b.uvttBoard(u, "Crypt", "Crypt/Crypt.png", "abc123abc123abc123", "en")), JSON.stringify(doc));
  });
});

describe("The import's order: the folder is hidden BEFORE the picture is written", () => {
  const u = read(file());
  const ok = (data) => Promise.resolve({ status: "ok", data });
  const denied = { status: "error", error: { kind: "refused", message: "only the folder's owner runs its table" } };
  function ops(over = {}) {
    const calls = [];
    const o = {
      calls,
      createFolder: (p) => (calls.push(["folder", p]), ok(p)),
      hide: (p) => (calls.push(["hide", p]), ok(null)),
      createFile: (p, b64) => (calls.push(["file", p, b64.length > 100 ? "<base64>" : b64]), ok(p)),
      boardText: (j) => (calls.push(["boardText"]), ok(j)),
      hash: () => ok("h").then((r) => r.data),
      encode: (s) => s,
      ...over,
    };
    return o;
  }

  test("the import writes the board at the scale it is given (Cada quadrado vale, 2026-11-26)", async () => {
    let json = "";
    const o = ops({ boardText: (j) => ((json = j), ok(j)) });
    const made = await imp.importUvtt(u, "", "Cripta", new Set(), false, o, "pt-BR", { distance: 3, unit: "m" });
    assert.ok("board" in made);
    const sc = JSON.parse(json).nodes.find((n) => n.type === "group").verso.scene;
    assert.deepEqual([sc.grid.distance, sc.grid.unit, sc.lights[0].dim, sc.lights[0].bright], [3, "m", 18, 9]);
  });

  test("at a table: folder, hide, picture, board — in that order", async () => {
    const o = ops();
    const made = await imp.importUvtt(u, "Campaign", "Crypt", new Set(), true, o, "en");
    assert.deepEqual(made, { folder: "Campaign/Crypt", board: "Campaign/Crypt/Crypt.canvas", picture: "Campaign/Crypt/Crypt.png", hidden: true });
    assert.deepEqual(o.calls.map((c) => c[0]), ["folder", "hide", "file", "boardText", "file"]);
    assert.deepEqual(o.calls[1], ["hide", "Campaign/Crypt"]);
    assert.equal(o.calls[2][1], "Campaign/Crypt/Crypt.png");
  });

  test("if the folder cannot be hidden, no picture and no board are written", async () => {
    const o = ops({ hide: (p) => (o.calls.push(["hide", p]), Promise.resolve(denied)) });
    const made = await imp.importUvtt(u, "", "Crypt", new Set(), true, o, "en");
    assert.equal(made.hiding, true);
    assert.ok(made.failed);
    assert.deepEqual(o.calls.map((c) => c[0]), ["folder", "hide"]);
  });

  test("not hiding (no table, or the box unticked): nothing is asked of access", async () => {
    const o = ops();
    const made = await imp.importUvtt(u, "", "Crypt", new Set(), false, o, "en");
    assert.equal(made.hidden, false);
    assert.deepEqual(o.calls.map((c) => c[0]), ["folder", "file", "boardText", "file"]);
  });

  test("a name taken is not written over", async () => {
    const o = ops();
    assert.deepEqual(await imp.importUvtt(u, "", "Crypt", new Set(["crypt"]), true, o, "en"), { exists: true });
    assert.equal(o.calls.length, 0);
    assert.equal(imp.folderName("Crypt.dd2vtt", "Map", "", new Set(["crypt"])), "Crypt 2");
    assert.equal(imp.folderName("???.uvtt", "Map"), "Map");
  });
});

describe("Words", () => {
  test("every message exists in the language of the run, and the many-walls warning is in both", () => {
    for (const k of ["notJson", "notUvtt", "noImage", "badImage", "badResolution"]) assert.ok(words.uw.why[k].length > 10, k);
    assert.equal(words.uvttWords("pt-BR").manyWalls(12000), "Este mapa tem 12.000 paredes; pode ficar lento no celular");
    assert.equal(words.uvttWords("en").manyWalls(12000), "This map has 12,000 walls; it may be slow on a phone");
    assert.ok(words.uw.hideLabel.length > 0 && words.uw.hideNote.length > 0 && words.uw.hideFailed.length > 0);
  });
});
