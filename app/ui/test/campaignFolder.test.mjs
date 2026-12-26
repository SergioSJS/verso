// What the game master's window says of a file that follows its folder (ADR
// 0113 item 2): the server lists the paths with an access of their own, the
// folders with them, and nothing of such a file. Read as "nothing said, so
// hidden", every note the table saw through its folder wore the lock of a
// hidden one (the rehearsal of the jump from beta.4, 2026-12-25).

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

// The table's state and what is counted of it; the window around them is not
// asked anything here.
const REAL = new Set(["campaign", "campaignPlayers", "audience", "campaignParts"]);
await esbuild.build({
  stdin: { contents: 'export * from "./src/campaign"; export { seenBy, editedBy } from "./src/campaignPlayers"; export { noteCounts } from "./src/campaignParts";', resolveDir: "." },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/campaignFolder.test-bundle.mjs",
  logLevel: "error",
  plugins: [
    {
      name: "the window around",
      setup(b) {
        b.onResolve({ filter: /.*/ }, (a) => (a.kind === "entry-point" || REAL.has(a.path.replace(/^.*\//, "")) ? undefined : { path: a.path.replace(/^.*\//, ""), namespace: "around" }));
        b.onLoad({ filter: /.*/, namespace: "around" }, () => ({ contents: "module.exports = globalThis.__around;" }));
      },
    },
  ],
});
const NOTES = ["Notas/Aberta.md", "Notas/Barao.md", "Notas/Ana/Ficha.md", "Solta.md", "Fora/Regra.md"];
const around = { allNotes: NOTES, allFolders: ["", "Notas", "Notas/Ana", "Fora"], tableViewer: () => "owner", LANG: "en", LOCALE: "en", ui: { treeRoot: { querySelectorAll: () => [] } }, refreshCan: () => undefined };
globalThis.__around = new Proxy(around, { get: (t, k) => (k === "__esModule" ? true : k in t ? t[k] : () => undefined) });
globalThis.addEventListener ??= () => undefined;
globalThis.dispatchEvent ??= () => true;
const { setStatus, noteAudience, hiddenFromTable, noteState, blindTo, seenBy, editedBy, noteCounts } = await import("./.bundles/campaignFolder.test-bundle.mjs");

const PLAYERS = [
  { id: "ana", name: "Ana", roots: [""] },
  { id: "bia", name: "Bia", roots: [""] },
];
const note = (path, kind, sees, edits = [], more = {}) => ({ path, released: kind !== "hidden", audience: { kind }, secret_name: false, grant: { kind: "none" }, sees, edits, ...more });
const status = (notes, tables = [{ root: "", open: true }]) => ({ viewer: "owner", tables, notes, players: PLAYERS, can_invite: false });

test("a note of a folder the table sees is not hidden, one hidden on its own is, and one no folder gives is", () => {
  setStatus(status([note("Notas", "table", ["ana", "bia"]), note("Notas/Barao.md", "hidden", [])]));
  assert.equal(noteAudience("Notas/Aberta.md").kind, "table");
  assert.equal(hiddenFromTable("Notas/Aberta.md"), false);
  assert.equal(hiddenFromTable("Notas/Barao.md"), true);
  assert.equal(hiddenFromTable("Solta.md"), true);
  assert.deepEqual(blindTo("Notas/Aberta.md"), []);
  assert.deepEqual(blindTo("Notas/Barao.md"), ["Ana", "Bia"]);
  assert.deepEqual(noteCounts(""), { released: 2, hidden: 3 });
});

test("the nearest folder says it, and the table's own folder is the last asked", () => {
  setStatus(status([note("", "table", ["ana", "bia"]), note("Notas", "hidden", []), note("Notas/Ana", "players", ["ana"], ["ana"], { audience: { kind: "players", accounts: ["ana"] } })]));
  assert.equal(noteAudience("Solta.md").kind, "table");
  assert.equal(hiddenFromTable("Notas/Aberta.md"), true);
  assert.deepEqual(noteState("Notas/Ana/Ficha.md").edits, ["ana"]);
  assert.deepEqual(blindTo("Notas/Ana/Ficha.md"), ["Bia"]);
  // A folder above the table's says nothing of it.
  setStatus(status([note("", "table", ["ana", "bia"])], [{ root: "Notas", open: true }]));
  assert.equal(hiddenFromTable("Notas/Aberta.md"), true);
  assert.equal(hiddenFromTable("Fora/Regra.md"), false, "outside every table nothing is hidden from one");
});

test("the players' lists count the notes a folder gives, and never the folder", () => {
  setStatus(status([note("Notas", "table", ["ana", "bia"]), note("Notas/Barao.md", "hidden", []), note("Notas/Ana", "table", ["ana", "bia"], ["ana"]), note("Fora/mapa.png", "table", ["bia"])]));
  assert.deepEqual(seenBy("", "ana"), ["Notas/Aberta.md", "Notas/Ana/Ficha.md"]);
  assert.deepEqual(seenBy("", "bia"), ["Fora/mapa.png", "Notas/Aberta.md", "Notas/Ana/Ficha.md"]);
  assert.deepEqual(editedBy("", "ana"), ["Notas/Ana/Ficha.md"]);
  assert.deepEqual(editedBy("", "bia"), []);
});
