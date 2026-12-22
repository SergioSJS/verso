// Where everyone is at a table (ADR 0121 item 13; whereModel.ts,
// whereStrings.ts): the scenes a board file names, the game master's line
// split into this scene and elsewhere, a place in words, the place a token's
// call gives, and the words in both languages.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/whereModel.ts", "src/play/whereStrings.ts", "src/play/arriveRule.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/where",
  outExtension: { ".js": ".mjs" },
  logLevel: "error",
});
const m = await import("./.bundles/where/board/whereModel.mjs");
const s = await import("./.bundles/where/play/whereStrings.mjs");
const arrive = await import("./.bundles/where/play/arriveRule.mjs");

const place = (by_id, name, board, scene) => ({ by_id, name, board, scene });

describe("a board file's scenes", () => {
  test("a group with a scene is one, by its label; anything else is not", () => {
    const text = JSON.stringify({
      nodes: [
        { id: "a", type: "group", label: "Cripta", verso: { scene: { version: 1 } } },
        { id: "b", type: "group", label: "Só um grupo" },
        { id: "c", type: "group", label: "  ", verso: { scene: {} } },
        { id: "d", type: "text", text: "x", verso: { scene: {} } },
        null,
      ],
    });
    assert.deepEqual([...m.scenesInCanvas(text, "Sem nome")], [
      ["a", "Cripta"],
      ["c", "Sem nome"],
    ]);
  });
  test("a file that is not a board names none", () => {
    assert.equal(m.scenesInCanvas("{nope").size, 0);
    assert.equal(m.scenesInCanvas("[]").size, 0);
    assert.equal(m.scenesInCanvas('{"nodes":3}').size, 0);
  });
});

describe("the game master's line", () => {
  const people = [place("1", "Ana", "Mundo/Mapa.canvas", "s1"), place("2", "Bruno", "Mundo/Torre.canvas", "t"), place("3", "Bia", "Mundo/Mapa.canvas", "s1"), place("4", "Caio", null, null), place("5", "Duda", "Mundo/Mapa.canvas", "s2")];
  test("this scene and elsewhere, each in the order given", () => {
    const { here, elsewhere } = m.splitPlaces(people, "Mundo/Mapa.canvas", "s1");
    assert.deepEqual(here.map((p) => p.name), ["Ana", "Bia"]);
    assert.deepEqual(elsewhere.map((p) => p.name), ["Bruno", "Caio", "Duda"]);
  });
  test("with no scene open, nobody is in it", () => {
    assert.equal(m.splitPlaces(people, "Mundo/Mapa.canvas", null).here.length, 0);
  });
  test("a place in words: the scene first, then its board; the board alone, or out of any scene", () => {
    const names = (b, sc) => (b === "Mundo/Torre.canvas" && sc === "t" ? "Topo" : null);
    // The gate of 2026-11-18: "Bruno Cripta dos Sussurros › C…" cut the scene.
    assert.equal(m.placeWords(people[1], names, "fora de cena"), "Topo · Torre");
    assert.ok(m.placeWords(people[1], names, "x", null).startsWith("Topo"));
    assert.equal(m.placeWords(people[0], names, "fora de cena"), "Mapa");
    assert.equal(m.placeWords(people[3], names, "fora de cena"), "fora de cena");
    // In the board the line is drawn in: the scene's name alone.
    assert.equal(m.placeWords(people[4], () => "Salão", "x", "Mundo/Mapa.canvas"), "Salão");
    assert.equal(m.placeWords(people[1], names, "x", "Mundo/Mapa.canvas"), "Topo · Torre");
    // The board the game master is on: the scene's name alone, its board not said.
    assert.equal(m.placeWords(people[1], names, "x", "Mundo/Torre.canvas"), "Topo");
  });
  test("a board's name has no folder and no .canvas", () => {
    assert.equal(m.boardName("A/B/Cena Um.canvas"), "Cena Um");
    assert.equal(m.boardName("x.CANVAS"), "x");
  });
});

test("a token's call gives the box round it, as a selection's bring", () => {
  assert.deepEqual(m.roundBox({ x: 100, y: 200, width: 70, height: 70 }), [100 - 37.5, 200 - 37.5, 145, 145]);
});

describe("the line short of room (the real round of 2026-11-18: \"Nesta cena: …\" and no name)", () => {
  test("it gives way in order: the words to icons, then one chip; the chip is the last", () => {
    assert.deepEqual(m.WHERE_FORMS, ["full", "bare", "chip"]);
    assert.equal(m.narrowerForm("full", true), "bare");
    assert.equal(m.narrowerForm("bare", true), "chip");
    assert.equal(m.narrowerForm("chip", true), "chip");
    // Words that fit keep their form.
    assert.equal(m.narrowerForm("full", false), "full");
    assert.equal(m.narrowerForm("bare", false), "bare");
  });
  test("a phone's bar starts as the chip, a wide one with every word", () => {
    assert.equal(m.firstForm(true), "chip");
    assert.equal(m.firstForm(false), "full");
  });
  test("the chip's list: this scene's names under its heading, then elsewhere's; nobody said", () => {
    const n = (id) => ({ id });
    const kinds = (es) => es.map((e) => (e.kind === "name" ? `${e.part}:${e.n.id}` : e.kind === "head" ? `#${e.part}` : "-"));
    assert.deepEqual(kinds(m.whereEntries([n("a"), n("b")], [n("c")])), ["#here", "here:a", "here:b", "#elsewhere", "elsewhere:c"]);
    assert.deepEqual(kinds(m.whereEntries([], [n("c")])), ["#here", "-", "#elsewhere", "elsewhere:c"]);
    assert.deepEqual(kinds(m.whereEntries([n("a")], [])), ["#here", "here:a"]);
  });
  test("the chip's words, in both languages", () => {
    assert.equal(s.whereStrings("pt-BR").chip(1, 2), "1 aqui · 2 fora");
    assert.equal(s.whereStrings("en").chip(1, 2), "1 here · 2 away");
    assert.match(s.whereStrings("pt-BR").chipLabel(1, 2), /^Onde estão os jogadores: 1 nesta cena, 2 em outra/);
  });
});

describe("the words", () => {
  const pt = s.whereStrings("pt-BR");
  const en = s.whereStrings("en");
  test("both languages say every key", () => {
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
  });
  test("the call's answer and the notice", () => {
    assert.equal(pt.reached(1) + pt.unseen(["Bia"]), "1 janela chamada. Bia não vê este board.");
    assert.equal(en.reached(2) + en.unseen(["Bia", "Caio"]), "2 windows called. Bia and Caio do not see this board.");
    assert.equal(pt.summoned("Cripta"), "O mestre te chamou para Cripta.");
    assert.equal(en.summoned(null), "The game master called you.");
  });
  test("a call to a scene a player is not served names her, to release it first (decided 2026-12-06)", () => {
    const r = { reached: 0, unseen: ["Caio"], scene_hidden: ["Ana", "Bia"] };
    assert.equal(s.summonSaid(pt, r), "Ninguém foi chamado. Caio não vê este board. Ana e Bia não veem esta cena: mostre a cena aos jogadores primeiro.");
    assert.equal(s.summonSaid(en, { reached: 1, unseen: [], scene_hidden: ["Ana"] }), "1 window called. Ana is not shown this scene: show it to the players first.");
    // A server from before 2026-12-06 answers no such list.
    assert.equal(s.summonSaid(en, { reached: 1, unseen: [] }, true), "1 window called. Who plays this token is not known here: everyone who sees the board was called.");
  });
  test("a called player whose token stands in another scene is told so (no black screen without a word)", () => {
    assert.equal(pt.tokenElsewhere("Cripta"), "Seu token está em Cripta: aqui você só vê o que o mestre mostrar.");
    assert.equal(en.tokenElsewhere("Cripta"), "Your token is in Cripta: here you only see what the game master shows.");
  });
});

describe("where a call lands (the maintainer, 2026-11-20: where the game master called)", () => {
  const rect = [500, 400, 300, 200];
  const mine = { kind: "token", box: { x: 210, y: 280, width: 70, height: 70 }, side: 70 };
  const place = { kind: "rect", box: { x: 500, y: 400, width: 300, height: 200 } };
  test("a call on the rail lands on his place, never on her token there", () => {
    assert.deepEqual(m.landingOf({ called: true, rect }, true, mine), place);
    assert.deepEqual(m.landingOf({ called: true, rect }, true, null), place);
  });
  test("a call that carries no place lands on her token, else the scene", () => {
    assert.deepEqual(m.landingOf({ called: true, rect: null }, true, mine), mine);
    assert.equal(m.landingOf({ called: true, rect: null }, true, null), null);
  });
  test("off the rail (Jogar) and for any other request, the tokens first, then the place", () => {
    assert.deepEqual(m.landingOf({ called: true, rect }, false, mine), mine);
    assert.deepEqual(m.landingOf({ called: true, rect }, false, null), place);
    assert.deepEqual(m.landingOf({ called: false, rect }, true, mine), mine);
  });
  // A board just opened may not hold her token yet: its box, taken for a
  // place to fit, filled the screen with her face (1162 %, 2026-12-22).
  test("a teleport's place is her token's box, landed on as a token before the board holds it", () => {
    const box = [1216, 1088, 64, 64];
    assert.deepEqual(m.landingOf({ called: false, rect: box }, true, null), { kind: "token", box: { x: 1216, y: 1088, width: 64, height: 64 }, side: 64 });
    assert.equal(m.landingOf({ called: false, rect: null }, true, null), null);
  });
  test("a scene is served when her copy of the board names it; a hidden one is not", () => {
    const text = JSON.stringify({ nodes: [{ id: "cena", type: "group", label: "Cripta", verso: { scene: { version: 1 } } }] });
    assert.equal(m.servedScene(text, "cena"), true);
    assert.equal(m.servedScene(text, "zqcovil"), false);
    assert.equal(m.servedScene("not json", "cena"), false);
  });
});

describe("where a player's window with no tab lands (the VTT review of 2026-12-22)", () => {
  const t = (root, open = true) => ({ root, open });
  const files = ["Mundo/Heroina.md", "Mundo/Torre 10.canvas", "Mundo/Torre 9.canvas", "Fora.canvas"];
  test("only a player, only the open tables", () => {
    assert.deepEqual(arrive.tablesToLand({ viewer: "player", tables: [t("Vila"), t("Mundo"), t("Fechada", false)] }), ["Mundo", "Vila"]);
    for (const viewer of ["owner", "none"]) assert.deepEqual(arrive.tablesToLand({ viewer, tables: [t("Mundo")] }), []);
  });
  test("the board the table plays on, with its scene", () => {
    const now = new Map([["Mundo", { board: "Mundo/Torre 10.canvas", scene: "s" }]]);
    assert.deepEqual(arrive.landing(["Mundo"], now, files), { kind: "board", board: "Mundo/Torre 10.canvas", scene: "s" });
  });
  test("a board her list has not is never opened: the first she sees of the table is", () => {
    const now = new Map([["Mundo", { board: "Mundo/Segredo.canvas", scene: "s" }]]);
    assert.deepEqual(arrive.landing(["Mundo"], now, files), { kind: "board", board: "Mundo/Torre 9.canvas", scene: null });
  });
  test("a table with no board: its page; no table: nowhere", () => {
    assert.deepEqual(arrive.landing(["Vila"], new Map(), files), { kind: "page", root: "Vila" });
    assert.equal(arrive.landing([], new Map(), files), null);
  });
});
