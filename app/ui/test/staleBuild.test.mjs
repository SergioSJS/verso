// A server updated under an open page (web/staleBuild.ts, the play test of
// 2026-12-22): the window is told once, a piece that is missing reloads it
// whichever comes first, the piece or the new server's hello, and a
// network's failure on the same server reloads nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as esbuild from "esbuild";

const page = new EventTarget();
globalThis.addEventListener = page.addEventListener.bind(page);
const missing = () => page.dispatchEvent(new Event("verso:piece-missing"));
const rejects = (reason) => page.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));

let n = 0;
/** The module anew, as on a page just loaded, and what its window was told. */
async function fresh() {
  const outfile = `test/.bundles/staleBuild.test-bundle-${++n}.mjs`;
  await esbuild.build({ entryPoints: ["src/web/staleBuild.ts"], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
  const m = await import(`./.bundles/staleBuild.test-bundle-${n}.mjs`);
  const said = [];
  return { ...m, said, up: () => m.tellStale({ say: (c) => said.push(`say ${c}`), unsay: () => said.push("unsay"), reload: () => said.push("reload") }) };
}

test("another build is said once, and unsaid when the server goes back", async () => {
  const s = await fresh();
  s.helloOf("a");
  s.up();
  s.helloOf("a");
  s.helloOf("b");
  s.helloOf("b");
  s.helloOf("a");
  assert.deepEqual(s.said, ["unsay", "say b", "unsay"]);
});

test("a build that changed before the window was up is said when it is", async () => {
  const s = await fresh();
  s.helloOf("a");
  s.helloOf("b");
  s.up();
  assert.deepEqual(s.said, ["say b"]);
});

test("a page of another contract is told at its first hello, and once", async () => {
  const s = await fresh();
  s.helloOf("b", true);
  s.up();
  s.helloOf("b", true);
  assert.deepEqual(s.said, ["say b"]);
  // One that knew its server is told as of any other build.
  const known = await fresh();
  known.helloOf("a");
  known.up();
  known.helloOf("b", true);
  assert.deepEqual(known.said, ["unsay", "say b"]);
});

test("a missing piece reloads: after the new server's hello, or with it", async () => {
  const after = await fresh();
  after.helloOf("a");
  after.up();
  after.helloOf("b");
  rejects(new TypeError("Failed to fetch dynamically imported module: http://casa/chunks/view-UXQIHRVG.js"));
  assert.deepEqual(after.said, ["unsay", "say b", "reload"]);

  const before = await fresh();
  before.helloOf("a");
  before.up();
  missing();
  assert.deepEqual(before.said, ["unsay"]);
  before.helloOf("b");
  assert.deepEqual(before.said, ["unsay", "reload"]);
});

test("the network's failure on the same server, and any other rejection, reload nothing", async () => {
  const s = await fresh();
  s.helloOf("a");
  s.up();
  missing();
  s.helloOf("a");
  s.helloOf("b");
  rejects(new TypeError("Failed to fetch"));
  rejects(undefined);
  assert.deepEqual(s.said, ["unsay", "say b"]);
});

test("a missing piece is known in the three engines' words", async () => {
  const { isMissingPiece } = await fresh();
  for (const m of ["Failed to fetch dynamically imported module: x", "error loading dynamically imported module: x", "Importing a module script failed."]) assert.ok(isMissingPiece(new TypeError(m)), m);
  assert.ok(!isMissingPiece(new TypeError("Load failed")));
});
