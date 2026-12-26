// Who sees through a token, and whether it gives sight (ADR 0121 item 10;
// decided by the maintainer 2026-11-18), the window's pure parts: read as
// the core reads `verso.token.vision.who` (failing closed to the game
// master alone), written with the default left out and every other key of
// the vision kept; off is a range of 0, on again 12 cells in the grid's
// units; the chosen players toggled; the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/visionWho.ts", "src/board/vision.ts", "src/board/visionStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/visionWho",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const w = await import("./.bundles/visionWho/visionWho.mjs");
const v = await import("./.bundles/visionWho/vision.mjs");
const words = await import("./.bundles/visionWho/visionStrings.mjs");

const token = (rest) => ({ size: 1, rest });

describe("who sees through a token", () => {
  test("is read as the core reads it, failing closed to the game master", () => {
    assert.deepEqual(w.whoOf(token({})), { kind: "editors" });
    assert.deepEqual(w.whoOf(token({ vision: { range: 18 } })), { kind: "editors" });
    assert.deepEqual(w.whoOf(token({ vision: { who: "players" } })), { kind: "players" });
    assert.deepEqual(w.whoOf(token({ vision: { who: "gm" } })), { kind: "gm" });
    assert.deepEqual(w.whoOf(token({ vision: { who: ["bia", "ana", "ana"] } })), { kind: "chosen", ids: ["ana", "bia"] });
    for (const bad of ["all", 3, null, ["ana", 3], [""], Array(w.WHO_MOST + 1).fill("a")]) {
      assert.deepEqual(w.whoOf(token({ vision: { who: bad } })), { kind: "gm" }, JSON.stringify(bad));
    }
    assert.deepEqual(w.whoOf(token({ vision: 3 })), { kind: "gm" });
  });

  test("is written with the default left out and the vision's other keys kept", () => {
    const t = token({ vision: { range: 18, angle: 90 }, other: 1 });
    assert.deepEqual(w.withWho(t, { kind: "players" }).rest, { vision: { range: 18, angle: 90, who: "players" }, other: 1 });
    assert.deepEqual(w.withWho(t, { kind: "gm" }).rest.vision.who, "gm");
    assert.deepEqual(w.withWho(t, { kind: "chosen", ids: ["b", "a", "b"] }).rest.vision.who, ["a", "b"]);
    assert.deepEqual(w.withWho(w.withWho(t, { kind: "gm" }), { kind: "editors" }).rest, t.rest);
    // Nothing else in the vision: the key goes.
    assert.deepEqual(w.withWho(token({ vision: { who: "gm" } }), { kind: "editors" }).rest, {});
    // What the window writes reads back as it was.
    for (const who of [{ kind: "editors" }, { kind: "players" }, { kind: "gm" }, { kind: "chosen", ids: ["ana"] }, { kind: "chosen", ids: [] }]) {
      assert.deepEqual(w.whoOf(w.withWho(token({}), who)), who);
    }
    // The range, angle and facing written again keep `who` when the
    // dialog sets it back (withTokenVision drops what it does not know).
    const kept = w.withWho(v.withTokenVision(w.withWho(t, { kind: "players" }), { range: 9, angle: 360, facing: 0 }), { kind: "players" });
    assert.deepEqual(kept.rest.vision, { range: 9, who: "players" });
  });

  test("the chosen players are toggled, sorted", () => {
    let who = { kind: "players" };
    who = w.toggled(who, "bia", true);
    who = w.toggled(who, "ana", true);
    assert.deepEqual(who, { kind: "chosen", ids: ["ana", "bia"] });
    assert.deepEqual(w.toggled(who, "ana", false), { kind: "chosen", ids: ["bia"] });
    assert.deepEqual(w.chosenOf({ kind: "gm" }), []);
  });
});

describe("a token's sight on or off", () => {
  test("off is a range of 0, which the core reads as seeing nothing; on again takes the 0 away", () => {
    assert.equal(w.sightOn(token({})), true, "no vision: all around, no limit");
    assert.equal(w.sightOn(token({ vision: { range: 0 } })), false);
    assert.equal(w.sightOn(token({ vision: 3 })), false);
    const off = w.withSight(token({ vision: { angle: 90, who: "players", darkvision: 12 } }), false);
    assert.deepEqual(off.rest.vision, { angle: 90, who: "players", darkvision: 12, range: 0 });
    assert.deepEqual(v.tokenVisionOf(off).range, 0);
    // On again (2026-11-21): no range given, in light it sees its whole line of sight.
    const on = w.withSight(off, true);
    assert.deepEqual(on.rest.vision, { angle: 90, who: "players", darkvision: 12 });
    assert.equal("vision" in w.withSight(w.withSight(token({}), false), true).rest, false, "nothing else: the key left out");
    // An old range a file holds is never touched by the switch turned on.
    assert.deepEqual(w.withSight(token({ vision: { range: 30 } }), true).rest.vision, { range: 30 });
  });
});

describe("an old range and a darkvision that does not read (Fable 2026-11-21 board-ui M9, M10)", () => {
  test("off and on again in one dialog puts the old range back", () => {
    const t0 = token({ vision: { range: 30, angle: 90 } });
    const off = w.withSight(t0, false, 30);
    assert.equal(off.rest.vision.range, 0);
    assert.deepEqual(w.withSight(off, true, 30).rest.vision, { range: 30, angle: 90 }, "the file's old range kept");
    assert.deepEqual(w.withSight(off, true).rest.vision, { angle: 90 }, "none kept: none written");
    assert.deepEqual(w.withSight(off, true, 0).rest.vision, { angle: 90 });
  });
  test("a darkvision that does not read is bad, never none; empty or 0 is none", () => {
    assert.equal(v.darkvisionText("12"), 12);
    assert.equal(v.darkvisionText("1,5"), 1.5);
    assert.equal(v.darkvisionText(""), null);
    assert.equal(v.darkvisionText("0"), null);
    for (const bad of ["abc", "-3", "12 m"]) assert.equal(v.darkvisionText(bad), "bad", bad);
    for (const lang of ["pt-BR", "en"]) assert.ok(words.visionStrings(lang).darkvisionBad, lang);
  });
});

describe("the words", () => {
  test("both languages say every choice", () => {
    for (const lang of ["pt-BR", "en"]) {
      const s = words.visionStrings(lang);
      for (const k of w.WHO_KINDS) assert.ok(s.whos[k], `${lang} ${k}`);
      assert.ok(s.who && s.sees && s.seesHint && s.darkvision("m").includes("m") && s.darkvisionHint && s.oldRange("30 ft").includes("30 ft") && s.chosenNone && s.chosenNobody && s.whoHint);
    }
    assert.equal(words.visionStrings("pt-BR").whos.editors, "Quem edita a nota");
    assert.equal(words.visionStrings("pt-BR").whos.players, "Todos os jogadores da mesa");
    assert.equal(words.visionStrings("pt-BR").whos.chosen, "Jogadores escolhidos");
    assert.equal(words.visionStrings("pt-BR").whos.gm, "Só o mestre");
    assert.equal(words.visionStrings("en").whos.editors, "Who edits the note");
    assert.equal(words.visionStrings("en").whos.players, "Every player at the table");
    assert.equal(words.visionStrings("en").whos.chosen, "Chosen players");
    assert.equal(words.visionStrings("en").whos.gm, "Only the game master");
  });
});
