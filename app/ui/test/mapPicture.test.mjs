// The map picture of a scene with vision or fog kept from the players (ADR
// 0121 item 9, Q6b; the gate of 2026-11-18, B1), the parts with no DOM:
// which scenes are guarded and with which pictures, which of them the
// players can still read, which scenes were just given vision, and the
// words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/mapPictureModel.ts", "src/board/mapPictureStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/mapPicture",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const m = await import("./.bundles/mapPicture/mapPictureModel.mjs");
const { mapGuardStrings } = await import("./.bundles/mapPicture/mapPictureStrings.mjs");

const scenes = [
  { id: "cripta", name: "Cripta", map: { file: "Mapas/Cripta.png" } },
  { id: "torre", name: "Torre", map: { file: "Mapas/Torre.png" } },
  { id: "praia", name: "Praia", map: null },
  { id: "vila", name: "Vila", map: { file: "Mapas/Vila.png" } },
];

describe("The map picture's guard", () => {
  test("a scene with vision or fog and a map is guarded, with its players' picture", () => {
    const covers = (id) => id !== "vila";
    const players = (id) => (id === "torre" ? "Mapas/Torre jogadores.png" : null);
    assert.deepEqual(m.guardedOf(scenes, covers, players), [
      { id: "cripta", name: "Cripta", paths: ["Mapas/Cripta.png"] },
      { id: "torre", name: "Torre", paths: ["Mapas/Torre.png", "Mapas/Torre jogadores.png"] },
    ]);
  });
  test("readable: a picture the players can still open; unknown is not counted", () => {
    const g = m.guardedOf(scenes, () => true, () => null);
    const hidden = new Map([["Mapas/Cripta.png", false], ["Mapas/Torre.png", true]]);
    assert.deepEqual(m.readableOf(g, hidden).map((x) => x.id), ["cripta"]);
    assert.deepEqual(m.readableOf(g, new Map()), []);
  });
  // The review of 2026-12-22: an imported map, hidden, with no fog and no
  // vision, was an empty white scene to the players and nobody was told.
  test("unshown: a map nothing says what the players see of, its picture hidden from them; unknown is not counted", () => {
    const covers = (id) => id === "cripta";
    const players = (id) => (id === "torre" ? "Mapas/Torre jogadores.png" : null);
    const plain = m.plainOf(scenes, covers, players);
    assert.deepEqual(plain, [{ id: "vila", name: "Vila", paths: ["Mapas/Vila.png"] }]);
    assert.deepEqual(m.unshownOf(plain, new Map([["Mapas/Vila.png", true]])), plain);
    assert.deepEqual(m.unshownOf(plain, new Map([["Mapas/Vila.png", false]])), []);
    assert.deepEqual(m.unshownOf(plain, new Map()), []);
  });
  // A scene he keeps from the players while he prepares it was named too,
  // and one press put its map in their files.
  test("unshown: never a scene kept from the players, by its own mark or by the hidden group it stands in", () => {
    const at = (x, y, width, height) => ({ box: { x, y, width, height } });
    const all = [
      { ...scenes[0], ...at(0, 0, 100, 100) },
      { ...scenes[1], ...at(500, 500, 100, 100) },
      { ...scenes[3], ...at(900, 0, 100, 100) },
    ];
    const frame = (id, b, hidden, scene = true) => ({ id, type: "frame", ...b.box, isDeleted: false, customData: { canvas: { type: "group", verso: { ...(scene ? { scene: {} } : {}), ...(hidden ? { secret: true } : {}) } } } });
    const els = [frame("cripta", all[0], true), frame("torre", all[1], false), frame("vila", all[2], false), frame("g", at(450, 450, 300, 300), true, false)];
    assert.deepEqual(m.shownScenes(all, els).map((s) => s.id), ["vila"]);
    // A hidden group that only touches the scene hides it no more than the server does.
    assert.deepEqual(m.shownScenes(all, [...els.slice(0, 3), frame("g", at(550, 550, 300, 300), true, false)]).map((s) => s.id), ["torre", "vila"]);
    assert.deepEqual(m.shownScenes(all, [...els.slice(0, 3), { ...els[3], isDeleted: true }]).map((s) => s.id), ["torre", "vila"]);
  });
  test("vision just turned on: a scene there before without it; none on the first look, none for a scene new to the board", () => {
    const was = (scenes, vision) => ({ scenes: new Set(scenes), vision: new Set(vision) });
    assert.deepEqual(m.turnedOn(null, new Set(["cripta"])), []);
    assert.deepEqual(m.turnedOn(was(["cripta", "torre"], ["cripta"]), new Set(["cripta", "torre"])), ["torre"]);
    assert.deepEqual(m.turnedOn(was(["cripta"], ["cripta"]), new Set()), []);
    // The board read after a first look with nothing in it: no scene was there.
    assert.deepEqual(m.turnedOn(was([], []), new Set(["cripta"])), []);
  });
  test("the words name the scene, in both languages", () => {
    const pt = mapGuardStrings("pt-BR");
    const en = mapGuardStrings("en");
    assert.match(pt.ask("Cripta"), /^Em Cripta .*escondê-la deles agora\?/);
    assert.match(en.ask("Crypt"), /^In Crypt .*hide it from them now\?/);
    assert.equal(pt.warn("Cripta, Torre"), "Os jogadores ainda abrem a figura do mapa de Cripta, Torre na pasta.");
    assert.equal(en.warn("Crypt"), "Players can still open the map picture of Crypt in the folder.");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  });
});
