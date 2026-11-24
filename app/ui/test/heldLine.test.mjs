// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A line the status bar must let be read (heldLine.ts): "“Cripta” is now a
// scene: the drawing inside it is its map…" was overwritten within
// milliseconds by the background's "The map of Cripta is ready for the
// players." (e2e/board-drawn-scene.spec.mjs raced on it). A held line stays
// its reading time; a background line said meanwhile waits for it, and is
// said then only if nothing newer took the bar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

// One bundle with quietStatus's "Saved.": the two share the held line.
await esbuild.build({
  stdin: { contents: 'export * from "./src/board/heldLine.ts"; export { flashSaved } from "./src/quietStatus.ts";', resolveDir: ".", loader: "ts" },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: "test/.bundles/heldLine.test-bundle.mjs",
  logLevel: "error",
});
const h = await import("./.bundles/heldLine.test-bundle.mjs");

/** A status bar and a clock of the test's own. */
function bar() {
  const b = { text: "", t: 0, timers: [] };
  b.status = (text) => void (b.text = text);
  b.current = () => b.text;
  b.later = (f, ms) => void b.timers.push({ at: b.t + ms, f });
  b.now = () => b.t;
  b.run = (to) => {
    b.t = to;
    for (const x of b.timers.filter((x) => x.at <= to)) x.f();
    b.timers = b.timers.filter((x) => x.at > to);
  };
  return b;
}

test("a line's reading time: 4 s at least, 10 s at most, longer for a longer line", () => {
  assert.equal(h.readingMs("Pronto."), 4000);
  assert.equal(h.readingMs("x".repeat(100)), 6000);
  assert.equal(h.readingMs("x".repeat(1000)), 10000);
});

test("a background line waits while a held line is read, then takes the bar", () => {
  const b = bar();
  const made = "“Cripta” agora é uma cena: o desenho dentro dela é o mapa, e a névoa e a visão valem sobre ele.";
  h.sayHeld(b.status, made, b.now());
  h.sayAfterHeld(b.status, b.current, "O mapa de Cripta está pronto para os jogadores.", b.now, b.later);
  assert.equal(b.text, made, "the scene's line is not overwritten at once");
  b.run(h.readingMs(made) - 1);
  assert.equal(b.text, made);
  b.run(h.readingMs(made));
  assert.equal(b.text, "O mapa de Cripta está pronto para os jogadores.");
});

test("a newer line said meanwhile is never overwritten by the waiting one", () => {
  const b = bar();
  h.sayHeld(b.status, "“Cripta” agora é uma cena.", b.now());
  h.sayAfterHeld(b.status, b.current, "O mapa de Cripta está pronto para os jogadores.", b.now, b.later);
  b.run(1000);
  b.status("Desfeito: Cripta");
  b.run(20000);
  assert.equal(b.text, "Desfeito: Cripta");
});

test("with no held line on the bar, a background line is said at once", () => {
  const b = bar();
  h.sayHeld(b.status, "“Cripta” agora é uma cena.", b.now());
  b.status("Outra coisa.");
  h.sayAfterHeld(b.status, b.current, "O mapa está pronto.", b.now, b.later);
  assert.equal(b.text, "O mapa está pronto.");
  // After its reading time, a held line holds nothing back.
  const c = bar();
  h.sayHeld(c.status, "Feito.", c.now());
  c.run(5000);
  h.sayAfterHeld(c.status, c.current, "Pronto.", c.now, c.later);
  assert.equal(c.text, "Pronto.");
});

test("the scene's line is held, and the map made ready waits for it", () => {
  const scene = readFileSync(new URL("../src/board/sceneLayer.tsx", import.meta.url), "utf8");
  assert.match(scene, /sayHeld\(host\.status, plain \? ss\.sceneConverted/);
  const fog = readFileSync(new URL("../src/board/fogMapView.tsx", import.meta.url), "utf8");
  assert.match(fog, /else if \(last\.ready\) sayAfterHeld\(status,/);
});

test("the routine \"Saved.\" of the scene's own save does not take a held line's place", () => {
  const b = bar();
  const el = { textContent: "" };
  const made = "“Cripta” agora é uma cena: o desenho dentro dela é o mapa, e a névoa e a visão valem sobre ele.";
  h.sayHeld((text) => void (el.textContent = text), made, 0);
  h.flashSaved(el, "Salvo.", () => null, () => undefined);
  assert.equal(el.textContent, made, "0.7 s after, the board's save said Salvo. over it (2026-11-24)");
  // The background line still waits for it, finding it on the bar.
  h.sayAfterHeld((text) => void (el.textContent = text), () => el.textContent, "O mapa de Cripta está pronto para os jogadores.", () => 700, b.later);
  assert.equal(el.textContent, made);
  // Anything else said takes it over, and a "Saved." after that is said.
  el.textContent = "Outra coisa.";
  h.flashSaved(el, "Salvo.", () => null, () => undefined);
  assert.equal(el.textContent, "Salvo.");
});
