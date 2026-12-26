// What the app answers for a server of a release before its own is told by
// its words, which `app/src-tauri/src/compat.rs` writes: read from there, so
// that a change of them on one side alone fails here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

const built = await esbuild.build({ entryPoints: ["src/oldServer.ts"], bundle: true, format: "esm", write: false, logLevel: "error" });
const { oldServerOf } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

const rust = readFileSync("../src-tauri/src/compat.rs", "utf8");

test("the app's two answers for an older server are told, with its release", () => {
  const shown = /const SCENE_SHOWN: &str = "([^"]+)"/.exec(rust)?.[1];
  assert.match(rust, /"the server runs Verso \{server\}, \{SCENE_SHOWN\}: update the server"/);
  assert.deepEqual(oldServerOf(`the server runs Verso 0.9.0-beta.4, ${shown}: update the server`), { of: "scene", version: "0.9.0-beta.4" });
  const command = /"(the server runs Verso \{server\}, which does not do this yet: update the server)"/.exec(rust)?.[1];
  assert.deepEqual(oldServerOf(command.replace("{server}", "0.8.4")), { of: "command", version: "0.8.4" });
});

test("any other message is none", () => {
  for (const m of ["", "not on a server", "the server runs Verso 9.0.0 (build abc, contract 3), this app 0.9.0 (build d, contract 1): update the one that is behind"]) assert.equal(oldServerOf(m), null, m);
});
