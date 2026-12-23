// The open files after an access changed (ADR 0113): a file is read again
// only when what the person may do with it changed. Every one was, so a note
// revealed took everyone's board off the screen (the play test of 2026-12-22).

import { test } from "node:test";
import assert from "node:assert/strict";

const { AccessFollow } = await import("../src/screen/accessFollow.js").catch(async () => {
  const esbuild = await import("esbuild");
  await esbuild.build({ entryPoints: ["src/screen/accessFollow.ts"], bundle: true, format: "esm", outfile: "test/.bundles/accessFollow.test-bundle.mjs" });
  return import("./.bundles/accessFollow.test-bundle.mjs");
});

const settled = () => new Promise((r) => setTimeout(r, 5));

/** An open tab that counts what is done to it. */
function tab(path, { reads = false, dirty = false, failed = false } = {}) {
  return { path, dirty, failed, reads: () => reads, loads: 0, relinks: 0, load() { this.loads++; }, relink() { this.relinks++; } };
}

/** A window that has heard who the person is already. */
function window_({ edits = [], untold = [], who = "player" } = {}) {
  const answers = { person: who, who: () => answers.person, told: async (p) => !untold.includes(p), mayEdit: (p) => edits.includes(p) };
  const follow = new AccessFollow(answers);
  follow.changed([]);
  return { follow, answers };
}

test("a note revealed leaves the other open files as they are, their links looked up again", async () => {
  const { follow } = window_({ edits: ["Ficha.md"] });
  const board = tab("Cena.canvas", { reads: true });
  const sheet = tab("Ficha.md");
  follow.changed([board, sheet]);
  await settled();
  assert.deepEqual([board.loads, sheet.loads], [0, 0]);
  assert.deepEqual([board.relinks, sheet.relinks], [1, 1]);
});

test("a right given or taken reads that file again, and only it", async () => {
  const { follow } = window_({ edits: ["Dada.md"] });
  const given = tab("Dada.md", { reads: true });
  const taken = tab("Tirada.md", { reads: false });
  const same = tab("Igual.md", { reads: true });
  follow.changed([given, taken, same]);
  await settled();
  assert.deepEqual([given.loads, taken.loads, same.loads], [1, 1, 0]);
});

test("a file with no word of it is read, which says why", async () => {
  const { follow } = window_({ untold: ["Escondida.md"] });
  const gone = tab("Escondida.md", { reads: true });
  follow.changed([gone]);
  await settled();
  assert.equal(gone.loads, 1);
});

test("another seat at the folder reads everything again: the parts kept from a player come with it", async () => {
  const { follow, answers } = window_({ edits: ["Ficha.md"] });
  const sheet = tab("Ficha.md");
  answers.person = "master";
  follow.changed([sheet]);
  await settled();
  assert.equal(sheet.loads, 1);
  follow.changed([sheet]);
  await settled();
  assert.equal(sheet.loads, 1);
});

test("what is typed is left alone, and a tab whose read had failed tries again", async () => {
  const { follow } = window_();
  const typed = tab("Escrita.md", { dirty: true });
  const failed = tab("Falhou.md", { failed: true });
  const empty = tab("");
  follow.changed([typed, failed, empty]);
  await settled();
  assert.deepEqual([typed.loads, failed.loads, empty.loads], [0, 1, 0]);
});

test("a tab that went to another file, or was typed in, while the word came is left alone", async () => {
  const { follow } = window_();
  const moved = tab("Antes.md");
  const typed = tab("Escrita.md");
  follow.changed([moved, typed]);
  moved.path = "Depois.md";
  typed.dirty = true;
  await settled();
  assert.deepEqual([moved.loads, moved.relinks, typed.loads, typed.relinks], [0, 0, 0, 0]);
});
