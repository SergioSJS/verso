// Sound per scene in the window (ADR 0124 item 11): board/sounds.ts mirrors
// the core's rule (`board_sound.rs`) on the very vectors the Rust test
// reads, and the editor's changes write only what the core reads.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/sounds.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/sounds",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const so = await import("./.bundles/sounds/sounds.mjs");

const v = JSON.parse(readFileSync(new URL("../../../crates/verso-core/src/board_sound_vectors.json", import.meta.url), "utf8"));
const node = v.scene;
const box = { x: node.x, y: node.y, width: node.width, height: node.height };
const record = node.verso.scene;

describe("positional sound (the core's vectors)", () => {
  for (const c of v.cases) {
    test(c.name, () => {
      const open = (id) => ((c.open ?? []).includes(id) ? true : undefined);
      const got = so.heardIn(box, record, c.listeners, open).map((h) => [h.path, h.gain]);
      assert.deepEqual(got, c.heard);
    });
  }
});

const scene = (rest) => ({ id: "s", name: "Cripta", box: { x: 100, y: 50, width: 800, height: 400 }, scene: { grid: { type: "square", size: 40, distance: 5, unit: "ft" }, map: null, anchor: null, rest } });

describe("the record", () => {
  test("the sources read as the core reads them", () => {
    const list = so.boardSounds([scene(record)]);
    assert.equal(list.length, v.sources);
    assert.deepEqual(list[0], { id: "so1", scene: "s", sceneName: "Cripta", x: 200, y: 150, rel: [100, 100], radius: 30, src: "Sons/fogueira.mp3", volume: 80 });
  });

  test("the ambience writes only what differs from its defaults", () => {
    const s = scene({});
    const made = so.setSound([s], "s", { src: "Sons/vento.mp3" }).get("s");
    assert.deepEqual(made.rest.sound, { src: "Sons/vento.mp3" });
    assert.deepEqual(so.soundOf(made), { src: "Sons/vento.mp3", loop: true, volume: 100, call: true });
    const off = so.setSound([{ ...s, scene: made }], "s", { loop: false, call: false, volume: 40 }).get("s");
    assert.deepEqual(off.rest.sound, { src: "Sons/vento.mp3", loop: false, volume: 40, call: false });
    assert.equal(so.setSound([{ ...s, scene: off }], "s", null).get("s").rest.sound, undefined);
    assert.equal(so.soundOf(scene({ sound: { src: 3 } }).scene), null);
  });

  test("a source is put, moved inside its scene, changed and removed", () => {
    const s = scene({});
    const { id, changed } = so.addSound([s], [300, 250], "Sons/rio.mp3", () => 0.5);
    assert.equal(id, "so-80000000");
    const after = { ...s, scene: changed.get("s") };
    assert.deepEqual(after.scene.rest.sounds, [{ id, x: 200, y: 200, radius: 30, src: "Sons/rio.mp3" }]);
    const moved = { ...s, scene: so.moveSound([after], id, [5000, 60]).get("s") };
    assert.deepEqual([moved.scene.rest.sounds[0].x, moved.scene.rest.sounds[0].y], [800, 10]);
    const set = { ...s, scene: so.setSoundSource([moved], id, { radius: 12, volume: 55, src: "Sons/mar.mp3" }).get("s") };
    assert.deepEqual(set.scene.rest.sounds[0], { id, x: 800, y: 10, radius: 12, src: "Sons/mar.mp3", volume: 55 });
    assert.equal(so.removeSound([set], id).get("s").rest.sounds, undefined);
    assert.equal(so.addSound([s], [0, 0], "Sons/rio.mp3").id, null, "outside every scene");
  });
});

// The game master's window heard a source behind a door the table opened
// as if the door were shut (review 2026-12-06): the board's hearing read the
// door in the file, the server the table's state.
describe("what the game master hears follows the doors the table opened (review 2026-12-06)", () => {
  const shut = v.cases.find((c) => c.name === "the river through the shut door, muffled");
  const opened = v.cases.find((c) => c.name === "the river through the open door");
  test("the table's door states, of the scene heard, open the door", () => {
    const doors = new Map([
      ["S:d1", { scene: "S", wall: "d1", open: true, locked: false }],
      ["T:d1", { scene: "T", wall: "d1", open: false, locked: false }],
    ]);
    const open = so.doorsOf(doors, "S");
    assert.equal(open("d1"), true);
    assert.equal(open("d2"), undefined, "a door the table keeps nothing of: its file's");
    assert.equal(so.doorsOf(doors, "T")("d1"), false);
    const got = so.heardIn(box, record, shut.listeners, open).map((h) => [h.path, h.gain]);
    assert.deepEqual(got, opened.heard);
  });
  test("useSounds hands the board's door states to the hearing", () => {
    const src = readFileSync(new URL("../src/board/useSounds.tsx", import.meta.url), "utf8");
    assert.match(src, /heardIn\(s\.box, sceneData\(s\.scene\), \[mid\], doorsOf\(doorsRef\.current, s\.id\)\)/);
    const layer = readFileSync(new URL("../src/board/sceneLayer.tsx", import.meta.url), "utf8");
    assert.match(layer, /useSounds\(\{[^\n]*doors: walls\.played/);
  });
});
