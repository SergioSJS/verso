// Verso's own sounds (ADR 0124 item 11, the pack approved on 2026-11-21):
// the list the window offers, the files the build ships, the credits that
// name each one, and how a record names one (`verso:sound/<id>`).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/table/sound/builtin.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/builtinSounds",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
globalThis.document ??= { baseURI: "https://verso.test/v/abc" };
const b = await import("./.bundles/builtinSounds/builtin.mjs");

test("58 sounds, each named in both languages, an ambience or an effect, ambiences first", () => {
  const all = b.BUILTIN_SOUNDS;
  assert.equal(all.length, 58);
  assert.equal(new Set(all.map((s) => s.id)).size, 58);
  const kinds = all.map((s) => s.kind);
  assert.deepEqual(kinds, [...kinds].sort((x, y) => (x === y ? 0 : x === "ambience" ? -1 : 1)));
  for (const s of all) {
    assert.match(s.id, /^[a-z0-9-]{1,40}$/, s.id);
    assert.ok(s.pt.trim() && s.en.trim() && s.by.trim(), s.id);
    assert.ok(s.kind === "ambience" || s.kind === "effect", s.id);
    assert.equal(typeof s.loop, "boolean", s.id);
    if (s.kind === "effect") assert.equal(s.loop, false, `${s.id}: an effect plays once`);
    assert.match(s.page, /^https:\/\/(opengameart\.org\/content\/[a-z0-9-]+|freesound\.org\/people\/[A-Za-z0-9_.-]+\/sounds\/[0-9]+\/)$/, s.id);
  }
});

test("every sound ships as an MP3 of the window's own files, and nothing else does", () => {
  const files = readdirSync("sounds").sort();
  assert.deepEqual(files, b.BUILTIN_SOUNDS.map((s) => `${s.id}.mp3`).sort());
  let bytes = 0;
  for (const f of files) {
    const head = readFileSync(`sounds/${f}`).subarray(0, 3);
    assert.ok(head.toString("latin1") === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0), `${f}: an MP3`);
    bytes += statSync(`sounds/${f}`).size;
  }
  // Light (the standing rule): the whole pack under 12 MB, fetched on demand.
  // The maintainer raised the cap from 6 MiB on 2026-11-22 ("a gente cresceu o
  // app em funcionalidades"), which let the three ambience loops be about a minute.
  assert.ok(bytes < 12 * 1024 * 1024, `${bytes} bytes`);
  const sw = readFileSync("build-sw.mjs", "utf8");
  assert.match(sw, /const onDemand = \(p\) => p\.startsWith\("\/sounds\/"\)/);
  assert.match(readFileSync("package.json", "utf8"), /cp -R sounds dist\/sounds/);
});

test("the credits list each file with its author, page, CC0 and its bytes' hash", () => {
  const doc = readFileSync("../../docs/reference/built-in-sounds.md", "utf8");
  for (const s of b.BUILTIN_SOUNDS) {
    const row = doc.split("\n").find((l) => l.startsWith(`| \`${s.id}.mp3\` |`));
    assert.ok(row, s.id);
    const sha = createHash("sha256").update(readFileSync(`sounds/${s.id}.mp3`)).digest("hex");
    assert.ok(row.includes(sha), `${s.id}: its hash`);
    assert.ok(row.includes(s.by) && row.includes(s.page) && row.includes("CC0 1.0"), s.id);
  }
});

test("a record names one as verso:sound/<id>; anything else is a file or nothing", () => {
  assert.equal(b.builtinSrc("fogueira"), "verso:sound/fogueira");
  assert.equal(b.builtinOf("verso:sound/fogueira")?.kind, "ambience");
  assert.equal(b.builtinOf("verso:sound/porta-abre-1")?.loop, false);
  for (const no of ["fogueira", "verso:sound/nada", "verso:sound/../web.html", "Sons/fogueira.mp3", "verso:sound/fogueira.mp3"]) assert.equal(b.isBuiltin(no), false, no);
  assert.equal(b.builtinUrl("verso:sound/fogueira"), "https://verso.test/sounds/fogueira.mp3");
  assert.equal(b.builtinUrl("Sons/rio.mp3"), null);
  assert.equal(b.soundLabel("verso:sound/fogueira", "pt-BR"), "Fogueira / lareira");
  assert.equal(b.soundLabel("verso:sound/fogueira", "en"), "Campfire / hearth");
  assert.equal(b.soundLabel("Sons/rio.mp3", "en"), "rio");
  assert.equal(b.isTrack("verso:sound/rio"), true);
  assert.equal(b.isTrack("Sons/rio.mp3"), true);
  assert.equal(b.isTrack("Trilha.md"), false);
  assert.ok(existsSync("src/table/sound/builtinSounds.json"));
});

test("a source is offered only the ambiences that loop; the group does not say they all loop, and one that does not says it plays once (Fable 2026-11-21 sound-web M2)", () => {
  const once = b.BUILTIN_SOUNDS.filter((s) => s.kind === "ambience" && !s.loop).map((s) => s.id);
  assert.ok(once.includes("tempestade") && once.includes("mar"), "the two that play once");
  assert.equal(b.builtinOf("verso:sound/mar-ondas")?.loop, true, "the continuous sea loops");
  assert.deepEqual(b.builtinsFor(false), b.BUILTIN_SOUNDS, "a scene's sound: every one");
  const source = b.builtinsFor(true);
  assert.ok(source.length > 0 && source.every((s) => s.kind === "ambience" && s.loop), "a source: looping ambiences alone");
  const words = readFileSync(new URL("../src/table/sound/strings.ts", import.meta.url), "utf8");
  assert.doesNotMatch(words, /pickAmbiences: "[^"]*(repetem|loop)/, "the group says nothing every member does not do");
  assert.equal((words.match(/pickOnceDesc: "/g) ?? []).length, 2, "said once in both languages");
  assert.match(readFileSync(new URL("../src/table/sound/ask.ts", import.meta.url), "utf8"), /!s\.loop \? st\.pickOnceDesc/);
});

test("the credits point to Verso's own list, never a path of the private repository (real-app 2026-11-21 M10, M9)", () => {
  const credits = readFileSync("src/credits.ts", "utf8");
  assert.doesNotMatch(credits, /built-in-sounds\.md/);
  assert.match(credits, /Som › Som da cena › Escolher som…/);
  const ask = readFileSync("src/table/sound/ask.ts", "utf8");
  assert.match(ask, /st\.pickBy\(s\.by\)/);
  assert.match(ask, /!s\.loop \? `\$\{builtinName\(s, LANG\)\} · \$\{st\.pickOnce\}`/);
});
