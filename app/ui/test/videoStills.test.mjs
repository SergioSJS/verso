// The still frame of a video map: shown in no list, and named with its video.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  stdin: { contents: 'export * from "./src/videoStills";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/videoStills.test-bundle.mjs",
  logLevel: "error",
});
const { stillsOf, withoutStills } = await import("./.bundles/videoStills.test-bundle.mjs");

test("a video's still is in no list, by its whole name or, made before, by its stem", () => {
  assert.deepEqual(withoutStills(["M/a.mp4", "M/a.mp4.poster.jpg", "M/b.webm", "M/b.poster.jpg", "M/c.jpg"]), ["M/a.mp4", "M/b.webm", "M/c.jpg"]);
});
test("a picture of that name with no video beside it is a file like any other", () => {
  const files = ["filme.poster.jpg", "M/a.mp4.poster.jpg", "a.mp4"];
  assert.deepEqual(withoutStills(files), files);
  const none = ["a.jpg", "b.png"];
  assert.equal(withoutStills(none), none);
});
test("what goes with a video that moves: its own still; the stem's only when no other video has it", () => {
  const to = (video, files) => stillsOf(video, files).map((n) => [n(video), n("N/z.mp4")]);
  assert.deepEqual(to("a.mp4", ["a.mp4", "a.mp4.poster.jpg", "a.poster.jpg"]), [["a.mp4.poster.jpg", "N/z.mp4.poster.jpg"], ["a.poster.jpg", "N/z.poster.jpg"]]);
  assert.deepEqual(to("a.mp4", ["a.mp4", "a.webm", "a.poster.jpg"]), []);
  assert.deepEqual(to("a.md", ["a.md", "a.md.poster.jpg"]), []);
});
