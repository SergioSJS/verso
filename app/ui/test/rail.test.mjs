// The VTT mode rail (ADR 0124, steps R1 and R2) and the ping, the parts
// with no DOM: the modes in their order for each seat (Iluminação absent,
// no dead button; a dimmed mode keeps its place), the mode a window lands
// in, the letters (plain outside Desenho, Alt + the letter in Desenho and
// anywhere, never in a field) and their collision with the window's own
// keys and Excalidraw's Alt keys, the keys kept from Excalidraw outside
// Desenho, the roving focus, the phone's bottom bar (seven and ⋯ at
// 390 px), the strings in both languages, and the ping: its form as the
// server relays it, a ping told once, only inside its scene, gone after
// about two seconds, and the 5 s a player has to say Não to a bring.

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["src/board/railModel.ts", "src/board/ping.ts", "src/board/railStrings.ts", "src/board/moveStrings.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  outdir: "test/.bundles/rail",
  outExtension: { ".js": ".mjs" },
  external: ["@excalidraw/excalidraw"],
  logLevel: "error",
});
await esbuild.build({ entryPoints: ["src/play/soloPause.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/rail", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const m = await import("./.bundles/rail/railModel.mjs");
const p = await import("./.bundles/rail/ping.mjs");
const { railStrings } = await import("./.bundles/rail/railStrings.mjs");
const sp = await import("./.bundles/rail/soloPause.mjs");
const { moveStrings } = await import("./.bundles/rail/moveStrings.mjs");

const ALL = { measure: true, walls: true, fog: true, teleport: true, light: false, noDraw: null };
// Iluminação is offered once built (T13): `light` true where the editor is.
const WHY = { noMeasure: "sem grade" };
const ids = (list) => list.map((x) => x.id);
const key = (k, more = {}) => ({ key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : "", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...more });

describe("the rail's modes", () => {
  test("who runs the table: the ADR's order, Iluminação absent until T13", () => {
    assert.deepEqual(ids(m.railModes("master", ALL, WHY)), ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "sound"]);
    assert.deepEqual(ids(m.railModes("master", { ...ALL, light: true }, WHY)), ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"]);
  });
  test("a player and one who only sees: Tokens · Desenho · Medir · Notas, the same order (a reader's strokes, decided 2026-11-20)", () => {
    assert.deepEqual(ids(m.railModes("player", ALL, WHY)), ["tokens", "draw", "measure", "notes"]);
    assert.deepEqual(ids(m.railModes("reader", ALL, WHY)), ["tokens", "draw", "measure", "notes"]);
    // Where no scene lets the players annotate: dimmed in its place, with the reason.
    const off = m.railModes("reader", { ...ALL, noDraw: "nenhuma cena aqui deixa anotar" }, WHY);
    assert.deepEqual(ids(off), ["tokens", "draw", "measure", "notes"]);
    assert.equal(off.find((x) => x.id === "draw").off, "nenhuma cena aqui deixa anotar");
  });
  test("a reader's Desenho: the pen, the marker and the eraser, nothing else; Excalidraw's letters reach none of its tools", () => {
    assert.deepEqual(m.READER_TOOLS.map((t) => t.id), ["pen", "marker", "eraser"]);
    assert.deepEqual(m.READER_TOOLS.map((t) => t.tool), ["freedraw", "freedraw", "eraser"]);
    assert.ok(m.readerToolOf("freedraw") && m.readerToolOf("eraser"));
    for (const t of ["selection", "rectangle", "text", "arrow", "hand", "laser", "image"]) assert.equal(m.readerToolOf(t), false, t);
    // Her letters are kept from Excalidraw as outside Desenho.
    for (const k of ["r", "t", "a", "Delete"]) assert.equal(m.drawKey(key(k), "reader"), "keep", k);
    assert.equal(m.drawKey(key("z", { metaKey: true }), "reader"), "pass");
    // Another seat's Desenho is Excalidraw's whole.
    for (const k of ["r", "Delete"]) assert.equal(m.drawKey(key(k), "player"), "pass", k);
  });
  test("a mode that cannot be used now keeps its place, dimmed with its reason", () => {
    const list = m.railModes("player", { ...ALL, measure: false, noDraw: "não pode desenhar aqui" }, WHY);
    assert.deepEqual(ids(list), ["tokens", "draw", "measure", "notes"]);
    assert.equal(list.find((x) => x.id === "draw").off, "não pode desenhar aqui");
    assert.equal(list.find((x) => x.id === "measure").off, "sem grade");
    assert.equal(list.find((x) => x.id === "tokens").off, null);
  });
  test("the order is the ADR's whatever is offered", () => {
    for (const seat of ["master", "player", "reader"]) {
      const got = ids(m.railModes(seat, { ...ALL, light: true }, WHY));
      assert.deepEqual(got, [...got].sort((a, b) => m.MODES.indexOf(a) - m.MODES.indexOf(b)), seat);
    }
  });
});

describe("where a window lands", () => {
  const modes = m.railModes("master", ALL, WHY);
  test("a player and one who only sees: always Tokens", () => {
    assert.equal(m.landing("player", "walls", m.railModes("player", ALL, WHY)), "tokens");
    assert.equal(m.landing("reader", "measure", m.railModes("reader", ALL, WHY)), "tokens");
  });
  test("who runs it: the mode he last used here, Tokens the first time or when it is gone", () => {
    assert.equal(m.landing("master", null, modes), "tokens");
    assert.equal(m.landing("master", "fog", modes), "fog");
    assert.equal(m.landing("master", "light", modes), "tokens");
    assert.equal(m.landing("master", "nonsense", modes), "tokens");
    assert.equal(m.landing("master", "measure", m.railModes("master", { ...ALL, measure: false }, WHY)), "tokens");
  });
});

describe("the rail's keys", () => {
  const modes = m.railModes("master", ALL, WHY);
  test("T X M P N J G choose their modes outside Desenho", () => {
    const got = Object.fromEntries(["t", "x", "m", "p", "n", "j", "g"].map((k) => [k, m.modeForKey(key(k), "tokens", modes)]));
    assert.deepEqual(got, { t: "tokens", x: "draw", m: "measure", p: "walls", n: "fog", j: "notes", g: "teleport" });
    assert.equal(m.modeForKey(key("M"), "walls", modes), "measure");
  });
  test("in Desenho only Alt + the letter, read by its place (Alt + T types † on a Mac)", () => {
    assert.equal(m.modeForKey(key("t"), "draw", modes), null);
    assert.equal(m.modeForKey({ ...key("t"), key: "†", altKey: true }, "draw", modes), "tokens");
    assert.equal(m.modeForKey({ ...key("p"), key: "π", altKey: true }, "tokens", modes), "walls");
  });
  test("never with ⌘, Ctrl or Shift; never a mode not offered or dimmed", () => {
    for (const more of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) assert.equal(m.modeForKey(key("p", more), "tokens", modes), null);
    assert.equal(m.modeForKey(key("l"), "tokens", modes), null);
    assert.equal(m.modeForKey(key("p"), "tokens", m.railModes("player", ALL, WHY)), null);
    assert.equal(m.modeForKey(key("m"), "tokens", m.railModes("master", { ...ALL, measure: false }, WHY)), null);
  });
  test("K pings, Shift + K brings everyone; Alt + K in Desenho", () => {
    assert.equal(m.pingForKey(key("k"), "tokens"), "ping");
    assert.equal(m.pingForKey(key("k", { shiftKey: true }), "measure"), "bring");
    assert.equal(m.pingForKey(key("k"), "draw"), null);
    assert.equal(m.pingForKey({ ...key("k"), key: "˚", altKey: true }, "draw"), "ping");
    assert.equal(m.pingForKey(key("k", { metaKey: true }), "tokens"), null);
  });
  test("outside Desenho Excalidraw gets no key that changes the board or its tool", () => {
    assert.equal(m.boardKey(key("Delete"), "tokens", true), "keep");
    assert.equal(m.boardKey(key("Backspace"), "measure", false), "keep");
    assert.equal(m.boardKey(key("x", { metaKey: true }), "tokens", true), "keep");
    assert.equal(m.boardKey(key("d", { ctrlKey: true }), "tokens", true), "keep");
    assert.equal(m.boardKey(key("r"), "tokens", false), "keep");
    assert.equal(m.boardKey(key("1"), "tokens", false), "keep");
    // What others listen to passes: ⌘Z, the arrows, Space, Esc, W A S D on a token.
    assert.equal(m.boardKey(key("z", { metaKey: true }), "tokens", true), "pass");
    for (const k of ["ArrowUp", " ", "Escape", "Enter", "Tab"]) assert.equal(m.boardKey(key(k), "tokens", true), "pass", k);
    assert.equal(m.boardKey(key("w"), "tokens", true), "pass");
    assert.equal(m.boardKey(key("w"), "tokens", false), "keep");
    // Desenho is Excalidraw's.
    assert.equal(m.boardKey(key("Delete"), "draw", true), "pass");
    assert.equal(m.boardKey(key("r"), "draw", false), "pass");
  });
  test("the letters collide with none of the window's keys, nor with Excalidraw's Alt keys", () => {
    const src = readFileSync("src/keys.ts", "utf8");
    const block = (name) => src.slice(src.indexOf(name)).split(/\n\}|\]\);/)[0];
    const window = new Set([...block("export const DEFAULT_KEYS").matchAll(/:\s*"([^"]+)"/g)].map((x) => x[1].toLowerCase()));
    for (const x of [...block("export const RESERVED").matchAll(/"([^"]+)"/g)].map((x) => x[1].toLowerCase())) window.add(x);
    for (const x of [...block("export const PLAIN_HOTKEYS").matchAll(/"([^"]+)"/g)].map((x) => x[1].toLowerCase())) window.add(x);
    assert.ok(window.has("mod-k") && window.has("alt-enter") && window.has("mod-z"), "the window's keys were read");
    const ours = [...Object.values(m.MODE_KEYS), m.PING_KEY];
    const alt = new Set(m.EXCALIDRAW_ALT.map((x) => x.toLowerCase()));
    for (const l of ours) {
      for (const combo of [l, `alt-${l}`, `shift-${l}`, `alt-shift-${l}`]) {
        assert.ok(!window.has(combo), `${combo} is a window key`);
        assert.ok(!alt.has(combo), `${combo} is Excalidraw's`);
      }
    }
    assert.equal(new Set(ours).size, ours.length, "one letter per mode");
    // H (Meu token) and C (the sheet), plain and with Alt (decided 2026-11-19).
    for (const l of [m.MINE_KEY, m.SHEET_KEY]) {
      assert.ok(!ours.includes(l), `${l} is a mode's letter`);
      for (const combo of [l, `alt-${l}`]) {
        assert.ok(!window.has(combo), `${combo} is a window key`);
        assert.ok(!alt.has(combo), `${combo} is Excalidraw's`);
      }
    }
  });
  test("W A S D step a selected token as the arrows do, in Tokens (and every mode but Desenho); Desenho keeps Excalidraw's letters (decided 2026-11-20)", () => {
    // The step letters are no mode's, nor the ping's, Meu token's or the sheet's.
    const taken = [...Object.values(m.MODE_KEYS), m.PING_KEY, m.MINE_KEY];
    for (const l of m.STEP_LETTERS) assert.ok(!taken.includes(l), `${l} is the rail's`);
    // C is the sheet: never a step (a hex grid's south-east is S or D with Shift).
    assert.ok(!m.STEP_LETTERS.includes(m.SHEET_KEY));
    for (const k of ["w", "a", "s", "d", "W"]) {
      assert.equal(m.stepKey(key(k), "tokens"), true, k);
      assert.equal(m.boardKey(key(k), "tokens", true), "pass", k);
      assert.equal(m.stepKey(key(k), "draw"), false, `${k} is Excalidraw's in Desenho`);
    }
    // A hex grid's slanted neighbours pass to the token too.
    for (const k of ["q", "e", "z"]) assert.equal(m.boardKey(key(k), "tokens", true), "pass", k);
    // The arrows step in every mode, Desenho too (free there, as before).
    for (const k of ["ArrowUp", "ArrowLeft"]) for (const mode of ["tokens", "draw"]) assert.equal(m.stepKey(key(k), mode), true, `${k} in ${mode}`);
    // Never with a modifier; never a letter that is no step.
    assert.equal(m.stepKey(key("w", { metaKey: true }), "tokens"), false);
    assert.equal(m.stepKey(key("r"), "tokens"), false);
    // No rail (a board with no scene): as before, the letters step.
    assert.equal(m.stepKey(key("d"), undefined), true);
  });
  test("a key steps a token only in Tokens (judged) and Desenho (free); an editor's arrows are its cursor's (Fable 2026-11-21 board-ui I1)", () => {
    assert.equal(m.stepIn("tokens"), "judged");
    assert.equal(m.stepIn("draw"), "free");
    assert.equal(m.stepIn(undefined), "free");
    for (const mode of ["measure", "walls", "fog", "notes", "teleport", "light", "sound"]) assert.equal(m.stepIn(mode), null, mode);
    // Every mode is answered: a new mode must say how it steps.
    for (const mode of m.MODES) assert.ok(["judged", "free", null].includes(m.stepIn(mode)), mode);
  });
  test("Tokens mode finds the tokens again only when an element changed, not on each pointer move (Fable 2026-11-21 board-ui M7)", () => {
    const src = readFileSync(new URL("../src/board/tokensMode.tsx", import.meta.url), "utf8");
    const list = src.slice(src.indexOf("const tokenList = () => {"), src.indexOf("const stopHold"));
    assert.match(list, /if \(!c \|\| c\.given !== given \|\| c\.stamp !== stamp\) \{/);
    assert.match(list, /const stamp = all \? elementsStamp\(all\) : "";/);
  });
  test("a player's window reads the scene in view when the view moves, never on a timer (Fable 2026-11-21 board-ui M6)", () => {
    const src = readFileSync(new URL("../src/board/railPlay.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /setInterval\(/, "no tick with nothing changing");
    assert.match(src, /return watch\(\(v\) => \{/);
    assert.match(src, /if \(id === seen\.current\) return;/, "drawn again only for another scene");
    assert.match(readFileSync(new URL("../src/board/tableLayer.tsx", import.meta.url), "utf8"), /    live,\n    watch,\n    move:/);
  });
  test("H is Meu token and C the sheet: plain outside Desenho, Alt + the letter in it; never with ⌘, Ctrl or Shift", () => {
    assert.equal(m.actForKey(key("h"), "tokens"), "mine");
    assert.equal(m.actForKey(key("c"), "notes"), "sheet");
    assert.equal(m.actForKey(key("h"), "draw"), null);
    assert.equal(m.actForKey({ ...key("h"), key: "˙", altKey: true }, "draw"), "mine");
    assert.equal(m.actForKey({ ...key("c"), key: "ç", altKey: true }, "draw"), "sheet");
    for (const more of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) assert.equal(m.actForKey(key("c", more), "tokens"), null);
    assert.equal(m.actForKey(key("t"), "tokens"), null);
    assert.equal(m.modeForKey(key("h"), "tokens", m.railModes("master", ALL, WHY)), null);
  });
});

describe("Space pauses (the game master's; solo play too)", () => {
  test("a plain Space in Tokens, Notas and Som; never in Desenho or an editor, never with a modifier", () => {
    for (const mode of ["tokens", "notes", "sound"]) assert.ok(m.pauseForKey(key(" "), mode), mode);
    for (const mode of ["draw", "measure", "walls", "fog", "teleport"]) assert.ok(!m.pauseForKey(key(" "), mode), mode);
    for (const more of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) assert.ok(!m.pauseForKey(key(" ", more), "tokens"));
    assert.ok(!m.pauseForKey(key("p"), "tokens"));
    // Space is no mode's letter and passes on to the board's pan when held.
    assert.equal(m.modeForKey(key(" "), "tokens", m.railModes("master", ALL, WHY)), null);
    assert.equal(m.boardKey(key(" "), "tokens", false), "pass");
  });
});

describe("solo play's pause (answer B2)", () => {
  test("kept by folder and board; what storage holds read back safely", () => {
    assert.notEqual(sp.soloPauseKey("A", "b.canvas"), sp.soloPauseKey("B", "b.canvas"));
    assert.notEqual(sp.soloPauseKey("A", "b.canvas"), sp.soloPauseKey("A", "c.canvas"));
    assert.deepEqual(sp.soloPausedOf(null), []);
    assert.deepEqual(sp.soloPausedOf("not json"), []);
    assert.deepEqual(sp.soloPausedOf('{"a":1}'), []);
    assert.deepEqual(sp.soloPausedOf('["cena", 3, "", "cena", "outra"]'), ["cena", "outra"]);
    assert.equal(sp.soloPausedOf(JSON.stringify(Array.from({ length: 900 }, (_, i) => `s${i}`))).length, sp.SOLO_PAUSE_MOST);
  });
  test("pausing and going on", () => {
    assert.deepEqual(sp.soloPauseNext([], "cena", true), ["cena"]);
    assert.deepEqual(sp.soloPauseNext(["cena"], "cena", true), ["cena"]);
    assert.deepEqual(sp.soloPauseNext(["cena", "outra"], "cena", false), ["outra"]);
    assert.deepEqual(sp.soloPauseNext(["outra"], "cena", false), ["outra"]);
  });
  test("its words name no game master, in both languages", () => {
    for (const lang of ["pt-BR", "en"]) {
      const solo = moveStrings(lang, true);
      const table = moveStrings(lang);
      assert.notEqual(solo.pausedBannerMaster, table.pausedBannerMaster);
      for (const line of [solo.pausedBannerMaster, solo.pauseTitle, solo.resumeTitle, solo.pausedSaid("Cripta"), solo.resumedSaid("Cripta"), solo.pausedThere("Cripta")]) assert.doesNotMatch(line, /mestre|game master/i, line);
      assert.equal(solo.pause, table.pause);
    }
    assert.deepEqual(Object.keys(moveStrings("pt-BR").solo).sort(), Object.keys(moveStrings("en").solo).sort());
  });
});

describe("the rail's focus and the phone's bar", () => {
  test("↑ ↓ Home End rove and wrap; ← → on a flat bar", () => {
    assert.equal(m.roveTo(0, "ArrowDown", 5), 1);
    assert.equal(m.roveTo(0, "ArrowUp", 5), 4);
    assert.equal(m.roveTo(4, "ArrowDown", 5), 0);
    assert.equal(m.roveTo(2, "Home", 5), 0);
    assert.equal(m.roveTo(2, "End", 5), 4);
    assert.equal(m.roveTo(2, "ArrowRight", 5), null);
    assert.equal(m.roveTo(2, "ArrowRight", 5, true), 3);
    assert.equal(m.roveTo(0, "a", 5), null);
  });
  test("at 390 px eight places: seven modes and ⋯, the rest behind it in the same order", () => {
    assert.equal(m.fitting(390), 8);
    const modes = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
    const { row, rest } = m.phoneBar(modes, 390);
    assert.deepEqual(row, ["a", "b", "c", "d", "e", "f", "g"]);
    assert.deepEqual(rest, ["h", "i"]);
    assert.deepEqual(m.phoneBar(modes.slice(0, 8), 390), { row: modes.slice(0, 8), rest: [] });
  });
  test("the game master's eight modes and Trazer todos aqui (QA F3): seven and ⋯ at 390 px, the foot behind ⋯ last; nothing past the bar from 320 to 430 px", () => {
    const gm = ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "sound", "bring"];
    const at390 = m.phoneBar(gm, 390, m.FOOT_DIVIDER);
    assert.deepEqual(at390.row, gm.slice(0, 7));
    assert.deepEqual(at390.rest, ["sound", "bring"]);
    for (let w = 320; w <= 430; w += 2) {
      const { row, rest } = m.phoneBar(gm, w, m.FOOT_DIVIDER);
      const used = (row.length + (rest.length > 0 ? 1 : 0)) * 44 + (rest.length === 0 ? m.FOOT_DIVIDER : 0);
      assert.ok(used <= w - 32, `${w} px: ${used} px of buttons`);
      assert.deepEqual([...row, ...rest], gm, `${w} px: the same order`);
    }
    // A player's four modes and Meu token fit at 320 px.
    const her = ["tokens", "draw", "measure", "notes", "mine"];
    assert.deepEqual(m.phoneBar(her, 320, m.FOOT_DIVIDER), { row: her, rest: [] });
  });
});

describe("the rail's words", () => {
  test("a finger's hints name no mouse button, no click and no key (QA of 2026-11-20, F11)", () => {
    for (const lang of ["pt-BR", "en"]) {
      const r = railStrings(lang);
      for (const k of ["tokensHintTouch", "notesHintTouch", "helpTouch"]) {
        assert.ok(r[k], `${lang} ${k}`);
        assert.doesNotMatch(r[k], /bot[aã]o direito|right button|\(K\)|\bClique|\bClick|\bmouse\b/i, `${lang} ${k}: ${r[k]}`);
      }
    }
  });
  test("both languages say every mode, its key in its tooltip, and the same things", () => {
    const pt = railStrings("pt-BR");
    const en = railStrings("en");
    assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
    for (const id of m.MODES) {
      assert.ok(pt.mode[id] && en.mode[id], id);
      if (id !== "tokens") assert.notEqual(pt.mode[id], en.mode[id], id);
      assert.notEqual(pt.desc[id], en.desc[id], id);
      assert.match(pt.tip(id, false), new RegExp(`\\b${m.MODE_KEYS[id].toUpperCase()}\\b`));
      assert.match(en.tip(id, true), /Alt|⌥/);
    }
    assert.equal(pt.mode.walls, "Paredes");
    assert.equal(pt.said("walls"), "Modo Paredes");
    assert.equal(en.said("walls"), "Walls mode");
    assert.equal(pt.rail, "Modos da mesa");
    assert.equal(en.rail, "Table modes");
  });
});

describe("the ping", () => {
  test("its form as the server relays it; anything else is not one", () => {
    assert.deepEqual(p.pingOf({ scene: "cena", at: [1, 2.5], n: 3, id: "x" }), { scene: "cena", at: [1, 2.5], n: 3 });
    for (const bad of [null, "cena", { at: [1, 2], n: 1 }, { scene: "", at: [1, 2], n: 1 }, { scene: "c", at: [1], n: 1 }, { scene: "c", at: ["a", 2], n: 1 }, { scene: "c", at: [1e300, 2], n: 1 }, { scene: "c", at: [1, 2] }, { scene: "c", at: [1, 2], n: -1 }, { scene: "c", at: [1, 2], n: 1.5 }, { scene: "x".repeat(129), at: [1, 2], n: 1 }])
      assert.equal(p.pingOf(bad), null, JSON.stringify(bad));
  });
  test("told once per person and number, only inside a scene the window has, for about two seconds", () => {
    const seen = new p.PingsSeen();
    const scenes = [{ id: "cena", box: { x: 0, y: 0, width: 100, height: 100 } }];
    const a = { scene: "cena", at: [50, 50], n: 1 };
    assert.ok(seen.take("ana", a, scenes, 1000));
    assert.ok(!seen.take("ana", a, scenes, 1100), "the same ping again");
    assert.ok(seen.take("bia", a, scenes, 1100), "another person's");
    assert.ok(!seen.take("ana", { ...a, n: 2, scene: "outra" }, scenes, 1200), "a scene this window does not have");
    assert.ok(!seen.take("ana", { ...a, n: 3, at: [150, 50] }, scenes, 1200), "a point outside its scene");
    assert.deepEqual(seen.live(1500).map((x) => x.who), ["ana", "bia"]);
    assert.deepEqual(seen.live(1000 + p.PING.showMs + 1).map((x) => x.who), ["bia"]);
    assert.deepEqual(seen.live(1100 + p.PING.showMs + 1), []);
  });
  test("a ping in the presence when the window comes is old", () => {
    const seen = new p.PingsSeen();
    seen.known("ana", { scene: "cena", at: [1, 1], n: 4 });
    assert.ok(!seen.take("ana", { scene: "cena", at: [1, 1], n: 4 }, [{ id: "cena", box: { x: 0, y: 0, width: 9, height: 9 } }], 0));
  });
  test("a hold is a ping when it stays still long enough; a move first is a pan", () => {
    assert.equal(p.holdState({ ms: p.PING.holdMs - 1, px: 0 }), "wait");
    assert.equal(p.holdState({ ms: p.PING.holdMs, px: 2 }), "ping");
    assert.equal(p.holdState({ ms: 100, px: p.PING.holdPx + 1 }), "moved");
  });
  test("Trazer todos aqui: the game master's view, its middle at the spot", () => {
    assert.deepEqual(p.bringAt({ x: 0, y: 0, width: 400, height: 200 }, { x: 1000, y: 500 }), { x: 800, y: 400, width: 400, height: 200 });
  });
  test("Esc or N answers Não while a bring's or a call's question is up, said in the status (Fable 2026-11-21 board-ui M14)", () => {
    const k = (key, more = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...more });
    assert.equal(p.answersNo(k("Escape"), false), true);
    assert.equal(p.answersNo(k("Escape"), true), true, "Esc even in a field");
    assert.equal(p.answersNo(k("n"), false), true);
    assert.equal(p.answersNo(k("N"), false), true);
    assert.equal(p.answersNo(k("n"), true), false, "N typed in a field is a letter");
    assert.equal(p.answersNo(k("n", { metaKey: true }), false), false);
    assert.equal(p.answersNo(k("y"), false), false);
    // N chooses no mode a player has.
    for (const mode of ["tokens", "draw", "measure", "notes"]) assert.notEqual(m.MODE_KEYS[mode], "n", mode);
    for (const lang of ["pt-BR", "en"]) assert.match(railStrings(lang).askKeys, /Esc/);
    for (const f of ["../src/play/callAsk.ts", "../src/board/tableLayer.tsx"]) assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /answersNo\(e, typing\(e\.target\)\)/, f);
  });
  test("a player has five seconds to say Não; counted down in whole seconds", () => {
    assert.equal(p.askLeft(0, 0), 5);
    assert.equal(p.askLeft(0, 100), 5);
    assert.equal(p.askLeft(0, 4001), 1);
    assert.equal(p.askLeft(0, 5000), 0);
    assert.equal(p.askLeft(0, 9000), 0);
  });
});
