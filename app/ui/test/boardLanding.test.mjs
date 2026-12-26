// Where a teleport lands a token (ADR 0121 item 21), in the window:
// landing.ts mirrors the core (`board_landing`) on the very vectors the
// Rust test reads.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/landing.ts", "src/board/teleportFar.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/boardLanding",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const land = await import("./.bundles/boardLanding/landing.mjs");
const far = await import("./.bundles/boardLanding/teleportFar.mjs");

const v = JSON.parse(readFileSync(process.env.LANDING_VECTORS ?? new URL("../../../crates/verso-core/src/board_landing_vectors.json", import.meta.url), "utf8"));
const scenes = far.scenesOfCanvas({ nodes: v.nodes });

/** Where the case lands. */
const standing = (c) => {
  const s = scenes.find((x) => x.id === c.scene);
  return land.placeAt(scenes, s, s.cell, c.at, c.cells ?? 1, { taken: c.taken ?? [], door: (_, w) => (c.open?.includes(w) ? true : undefined) });
};

describe("where a teleport lands (the core's vectors)", () => {
  for (const c of v.cases) {
    test(c.name, () => {
      const got = standing(c);
      if (c.rect === null) return assert.equal(got, null);
      assert.ok(got, "no room");
      got.forEach((n, i) => assert.ok(Math.abs(n - c.rect[i]) < 1e-6, `${JSON.stringify(got)}`));
    });
  }
});

test("a hidden token's place is taken for another hidden one alone", () => {
  const token = (id, x, secret) => ({ id, type: "file", file: `${id}.md`, x, y: 0, width: 70, height: 70, verso: { token: { size: 1 }, ...(secret ? { secret: true } : {}) } });
  const nodes = [token("a", 0), token("b", 70), token("orc", 140, true), { id: "card", type: "text", x: 210, y: 0, width: 70, height: 70 }];
  assert.deepEqual(land.takenBy(nodes, nodes[0]), [[70, 0, 140, 70]]);
  assert.deepEqual(land.takenBy(nodes, token("troll", 0, true)), [[0, 0, 70, 70], [70, 0, 140, 70], [140, 0, 210, 70]]);
});
