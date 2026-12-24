// The board's corner island (the triage of 2026-11-19, items 1 and 7): its
// names folded and unfolded at every frame, 162 to 222 times a second, at
// the maintainer's window — room 932 px, the island 395 px folded, its
// names estimated at 530 px and really 941 px unfolded. The island is
// icons only now, and its one decision (top row or footer) changes at most
// once for one size of the board, whatever the island's moving does to
// what is measured next.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: 'export * from "./src/board/toolsFold";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/toolsFold.test-bundle.mjs",
  logLevel: "error",
});
const { barFits, toolsBelow, FoldLatch, TOOLS_MARGIN } = await import("./.bundles/toolsFold.test-bundle.mjs");

/** Runs `frames` measurements of one board size, the layout answering each
 *  state with the island width it measures then; counts the changes. */
function run(latch, key, start, frames, widthOf, room) {
  let state = start;
  let changes = 0;
  for (let i = 0; i < frames; i++) {
    const next = latch.settle(key, state, toolsBelow(state, room, widthOf(state)));
    if (next !== state) changes++;
    state = next;
  }
  return { state, changes };
}

describe("the corner island's fold", () => {
  test("at the triage's numbers the island stays on the top row, unchanged", () => {
    // Icons only: 395 px in a room of 932, frame after frame.
    const { state, changes } = run(new FoldLatch(), "1806", false, 240, () => 395, 932);
    assert.equal(state, false);
    assert.equal(changes, 0);
  });

  test("a layout that answers each state with the other's width changes the state once, not every frame", () => {
    // The old loop's shape: one state measures 395 + 530 = 925 (fits 932),
    // the other the real 941 (does not). Whatever the widths, one change.
    const widthOf = (below) => (below ? 925 : 941);
    const { changes } = run(new FoldLatch(), "932", false, 240, widthOf, 932);
    assert.ok(changes <= 1, `${changes} changes for one size of the board`);
  });

  test("the margin: an island in the footer comes back only with room to spare", () => {
    assert.equal(toolsBelow(false, 932, 941), true);
    assert.equal(toolsBelow(true, 941, 941), true, "the island's width alone is not enough to come back");
    assert.equal(toolsBelow(true, 941 + TOOLS_MARGIN - 1, 941), true);
    assert.equal(toolsBelow(true, 941 + TOOLS_MARGIN, 941), false);
    assert.equal(toolsBelow(false, 941, 941), false, "on the top row, a row as wide as the island keeps it");
  });

  test("a real resize may change the decision again, once", () => {
    const latch = new FoldLatch();
    let s = latch.settle("900", false, true);
    assert.equal(s, true);
    assert.equal(latch.settle("900", s, false), true, "the echo of its own change is refused");
    s = latch.settle("1400", s, false);
    assert.equal(s, false, "a wider board brings it back");
    assert.equal(latch.settle("1400", s, true), false);
  });
});

test("a board with no room for the row of drawing tools has the compact one: a finger's row is wider", () => {
  // An iPad 970 px wide with its right panel open leaves the board 610.
  assert.equal(barFits(610, true, 17), false);
  assert.equal(barFits(970, true, 17), true);
  assert.equal(barFits(834, true, 17), true, "an iPad upright, no panel");
  assert.equal(barFits(970, true, 23.8), false, "the letters at their largest");
  assert.equal(barFits(650, false, 15), true);
  assert.equal(barFits(620, false, 15), false);
});
