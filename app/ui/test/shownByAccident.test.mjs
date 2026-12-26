// What shows the players things by accident (the play test of 2026-12-22):
// the pure parts of what is asked before vision goes off or a scene stops
// being one, a scene hidden whole, and a press on the fog's own items.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: {
    contents: 'export * from "./src/board/sceneLeaves"; export { isScene, canHide, isHidden, hiddenData } from "./src/board/hidden"; export { underFog } from "./src/board/fogUnder";',
    resolveDir: ".",
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/shownByAccident.test-bundle.mjs",
  logLevel: "error",
});
const m = await import("./.bundles/shownByAccident.test-bundle.mjs");

const painted = (base, ...ops) => ({ base, ops });

describe("vision off", () => {
  test("a scene with no fog, or a fog with a hole, is bare; one covered whole is not", () => {
    assert.equal(m.bareUnder(null), true);
    assert.equal(m.bareUnder(painted("clear")), true);
    assert.equal(m.bareUnder(painted("clear", ["rect", "cover", 0, 0, 1, 1])), true);
    assert.equal(m.bareUnder(painted("covered", ["rect", "reveal", 0, 0, 1, 1])), true);
    assert.equal(m.bareUnder(painted("covered")), false);
  });
});

describe("a scene that stops being one", () => {
  test("a bare scene goes with no question", () => {
    assert.deepEqual(m.leaving({ grid: {} }, null, true, false), { loses: false, shows: false, dark: false });
    assert.deepEqual(m.leaving({ walls: [], lights: [] }, null, true, false), { loses: false, shows: false, dark: false });
  });
  test("what was made for it is lost, and what fog or vision hid is shown to the players of a served board", () => {
    assert.deepEqual(m.leaving({ walls: [1] }, null, true, false), { loses: true, shows: false, dark: false });
    assert.deepEqual(m.leaving({ vision: { scope: "party" } }, null, true, false), { loses: true, shows: true, dark: true });
    assert.deepEqual(m.leaving({}, painted("covered"), true, false), { loses: true, shows: true, dark: true });
    assert.deepEqual(m.leaving({}, painted("clear"), true, false), { loses: true, shows: false, dark: false });
  });
  test("fog or vision is said whoever would see it, as its deletion asks for it anywhere", () => {
    assert.equal(m.leaving({ vision: { scope: "party" } }, null, false, false).dark, true);
    assert.equal(m.leaving({}, painted("covered"), true, true).dark, true);
    assert.equal(m.leaving({ walls: [1] }, null, true, false).dark, false);
  });
  test("nobody is shown anything where no server serves the board, nor of a scene hidden whole", () => {
    assert.equal(m.leaving({ vision: { scope: "party" } }, painted("covered"), false, false).shows, false);
    assert.equal(m.leaving({ vision: { scope: "party" } }, painted("covered"), true, true).shows, false);
  });
});

describe("a scene hidden whole", () => {
  const frame = { id: "f", type: "frame", x: 0, y: 0, width: 10, height: 10, customData: { canvas: { id: "f", type: "group", x: 0, y: 0, width: 10, height: 10, verso: { scene: { version: 1 } } } } };
  test("a canvas group's frame takes the flag beside its scene record; a plain frame of Excalidraw's does not count", () => {
    assert.equal(m.isScene(frame), true);
    assert.equal(m.isScene({ ...frame, customData: {} }), false);
    assert.equal(m.isScene({ ...frame, isDeleted: true }), false);
    const hidden = { ...frame, customData: m.hiddenData(frame, true) };
    assert.equal(m.isHidden(hidden), true);
    assert.deepEqual(hidden.customData.canvas.verso.scene, { version: 1 });
    // Not one of the "new items hidden", nor of "show everything hidden".
    assert.equal(m.canHide(frame), false);
  });
});

describe("a press on the fog's items", () => {
  const fog = { id: "fog", type: "rectangle", locked: true, customData: { verso: { fog: { scene: "f", n: 1, op: ["all", "cover"] } } } };
  const line = { id: "line", type: "line" };
  const all = () => true;
  test("is what lies under them, not a padlock over nothing", () => {
    assert.equal(m.underFog([line, fog], all).id, "line");
    assert.equal(m.underFog([fog], all), "nothing");
    assert.equal(m.underFog([line], all), null, "no fog in the way: Excalidraw's own answer");
    assert.equal(m.underFog([line, fog], (e) => e.id === "line"), null);
  });
  test("what is over the fog, a card and a locked thing keep Excalidraw's own answer", () => {
    assert.equal(m.underFog([fog, line], all), null);
    assert.equal(m.underFog([{ id: "c", type: "embeddable" }, line, fog], all), null);
    assert.equal(m.underFog([{ ...line, locked: true }, fog], all), null);
  });
});
