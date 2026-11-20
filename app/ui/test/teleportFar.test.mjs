// A teleport point that leads to another board (ADR 0121 item 21; the
// maintainer's "ambos!" of 2026-11-19), in the window: teleportFar.ts
// mirrors the core (`board_teleport_far`) on the very vectors the Rust
// tests read, the editor links a point there and back (teleportEdit.ts),
// and a point whose far board or point is gone is told an orphan.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/teleportFar.ts", "src/board/teleportEdit.ts", "src/board/teleports.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/teleportFar",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const far = await import("./.bundles/teleportFar/teleportFar.mjs");
const edit = await import("./.bundles/teleportFar/teleportEdit.mjs");
const tp = await import("./.bundles/teleportFar/teleports.mjs");

const v = JSON.parse(readFileSync(new URL("../../../crates/verso-core/src/board_teleport_far_vectors.json", import.meta.url), "utf8"));

describe("a teleport to another board (the core's vectors)", () => {
  const here = far.scenesOfCanvas({ nodes: v.here });
  const there = far.scenesOfCanvas({ nodes: v.there });

  test("each case finds the far end where the core does", () => {
    for (const c of v.cases) {
      const got = far.farAfter(here, c.from, c.to);
      assert.deepEqual(got, c.far, c.name);
      if ("landing" in c) assert.equal(tp.landing(here, c.to, c.cells ?? 1), null, `${c.name}: landed here`);
      if (!("there" in c)) continue;
      const land = got ? far.landingThere(there, got.to, c.cells ?? 1) : null;
      assert.deepEqual(land, c.there, c.name);
    }
  });

  test("a board path is a board from the folder's root that climbs nowhere", () => {
    for (const [p, ok] of Object.entries(v.paths)) assert.equal(tp.boardPathOk(p), ok, JSON.stringify(p));
    assert.equal(tp.boardPathOk(`${"a".repeat(1024)}.canvas`), false);
  });

  test("a point whose board names no board leads nowhere", () => {
    const bad = here[0].points.find((p) => p.id === "tp-f2");
    assert.equal(bad.to, null);
    assert.equal(bad.board, undefined);
  });
});

describe("the editor links a point to another board", () => {
  const scene = (teleports) => ({ id: "s", name: "Salão", box: { x: 0, y: 0, width: 700, height: 700 }, scene: { version: 1, grid: null, rest: { teleports } } });

  test("linked there, its pair here lets go; unlinked, it leads nowhere; linked here again, the board goes", () => {
    const s = scene([{ id: "a", at: [10, 10], to: "b", shown: true }, { id: "b", at: [100, 100], to: "a" }]);
    let ch = edit.setFar([s], "a", { board: "Torre.canvas", to: "tp-t1" });
    let list = ch.get("s").rest.teleports;
    assert.deepEqual(list[0], { id: "a", at: [10, 10], to: "tp-t1", shown: true, board: "Torre.canvas" });
    assert.deepEqual(list[1], { id: "b", at: [100, 100] }, "its pair here leads nowhere now");
    const pts = edit.boardPoints([{ ...s, scene: ch.get("s") }]);
    assert.equal(pts[0].board, "Torre.canvas");
    assert.equal(edit.pairOf(pts, "a"), null, "no pair on this board");
    ch = edit.setFar([{ ...s, scene: ch.get("s") }], "a", null);
    assert.deepEqual(ch.get("s").rest.teleports[0], { id: "a", at: [10, 10], shown: true });
    const linked = edit.link([{ ...s, scene: { ...s.scene, rest: { teleports: [{ id: "a", at: [10, 10], to: "x", board: "Torre.canvas" }, { id: "b", at: [100, 100] }] } } }], { id: "a" }, { id: "b" }, { oneWay: true, shown: false });
    assert.deepEqual(linked.changed.get("s").rest.teleports[0], { id: "a", at: [10, 10], to: "b" });
  });
});

describe("a point whose far end is gone is an orphan", () => {
  test("the board unreadable or without the point: an orphan; there: none", async () => {
    const pts = [
      { id: "p1", scene: "s", sceneName: "", x: 0, y: 0, rel: [0, 0], to: "tp-t1", shown: true, board: "Torre.canvas" },
      { id: "p2", scene: "s", sceneName: "", x: 0, y: 0, rel: [0, 0], to: "tp-gone", shown: false, board: "Torre.canvas" },
      { id: "p3", scene: "s", sceneName: "", x: 0, y: 0, rel: [0, 0], to: "tp-x", shown: false, board: "Apagado.canvas" },
      { id: "p4", scene: "s", sceneName: "", x: 0, y: 0, rel: [0, 0], to: "q", shown: false },
    ];
    const reads = [];
    const read = async (b) => (reads.push(b), b === "Torre.canvas" ? new Set(["tp-t1"]) : null);
    assert.deepEqual([...(await far.orphansOf(pts, read))].sort(), ["p2", "p3"]);
    assert.deepEqual(reads, ["Torre.canvas", "Apagado.canvas"], "one read per board");
  });
});
