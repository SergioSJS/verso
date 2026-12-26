// A folder whose first read waits on macOS's permission (Documents,
// Desktop, Downloads, iCloud Drive: the system's prompt is up) or that macOS
// refused: the window says so, in plain words and where the permission is
// given, instead of staying blank (ADR 0051, as built 2026-11-20; the
// maintainer's D1 of 2026-11-19).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

for (const [entry, out] of [
  ["src/folderPermissionSays.ts", "folderPermission"],
  ["src/strings.ts", "folderPermissionStrings"],
]) {
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: `test/.bundles/${out}.test-bundle.mjs`,
    logLevel: "error",
  });
}
const { permissionSays, refusalHolds, REFUSAL_HOLDS_MS, Refusal } = await import("./.bundles/folderPermission.test-bundle.mjs");
const { pt, en } = await import("./.bundles/folderPermissionStrings.test-bundle.mjs");

describe("a folder waiting on macOS", () => {
  test("is said where the folder would be, in a window with none yet", () => {
    const said = permissionSays({ window: "main", state: "waiting" }, "main", false);
    assert.ok(said);
    assert.equal(said.inPlace, true);
    assert.equal(said.refused, false);
    assert.match(said.status, /macOS/);
  });
  test("is said in the status bar only over a folder already shown", () => {
    const said = permissionSays({ window: "main", state: "waiting" }, "main", true);
    assert.equal(said.inPlace, false);
    assert.match(said.status, /macOS/);
  });
  test("is another window's business when it names another window", () => {
    assert.equal(permissionSays({ window: "window-2", state: "waiting" }, "main", false), null);
  });
});

describe("a folder macOS refused", () => {
  test("says where the permission is given", () => {
    const said = permissionSays({ window: "main", state: "refused" }, "main", false);
    assert.equal(said.refused, true);
    assert.match(said.body, /Files and Folders|Arquivos e Pastas/);
  });
  test("a failed opening right after it is that refusal, not a fault", () => {
    assert.equal(refusalHolds(1000, 1000 + 50), true);
    assert.equal(refusalHolds(1000, 1000 + REFUSAL_HOLDS_MS), false);
    assert.equal(refusalHolds(null, 5000), false);
  });
  test("the refusal is taken by the one opening it ended, never by a later failure; a folder shown forgets it (Fable 2026-11-21 sound-web M5)", () => {
    const r = new Refusal();
    assert.equal(r.take(1000), false, "none said");
    r.said(1000);
    assert.equal(r.take(1050), true, "the opening it ended");
    assert.equal(r.take(1100), false, "another failure says its own words");
    r.said(2000);
    r.clear();
    assert.equal(r.take(2050), false, "a folder shown: forgotten");
  });
});

describe("in both languages", () => {
  test("every line is in Portuguese and English, and says macOS", () => {
    for (const k of ["folderWaitTitle", "folderWaitBody", "folderRefusedTitle", "folderRefusedBody"]) {
      assert.equal(typeof pt[k], "string", k);
      assert.equal(typeof en[k], "string", k);
      assert.notEqual(pt[k], en[k], k);
    }
    assert.match(pt.folderWaitTitle, /permissão do macOS/);
    assert.match(en.folderWaitTitle, /macOS permission/);
    // A slow network share waits as long and macOS asks nothing: "may be" (Fable 2026-11-21 sound-web M6).
    assert.match(pt.folderWaitTitle, /pode estar esperando/);
    assert.match(en.folderWaitTitle, /may be waiting/);
    assert.match(pt.folderWaitBody, /não perguntar nada/);
    assert.match(en.folderWaitBody, /asks nothing/);
    assert.match(pt.folderRefusedBody, /Ajustes do Sistema › Privacidade e Segurança › Arquivos e Pastas/);
    assert.match(en.folderRefusedBody, /System Settings › Privacy & Security › Files and Folders/);
  });
});
