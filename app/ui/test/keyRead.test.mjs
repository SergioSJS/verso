// The letter, the digit and the combination a key says on keyboards that are
// not a US one (2026-12-23): Dvorak's letters lie elsewhere, AZERTY's digits
// need Shift, a Mac's Alt types signs, a Cyrillic keyboard has no Latin
// letter.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

Object.defineProperty(globalThis, "navigator", { value: { platform: "Win32", userAgent: "Windows" }, configurable: true });
await esbuild.build({ entryPoints: ["src/board/keyRead.ts", "src/chord.ts", "src/board/railModel.ts"], bundle: true, format: "esm", platform: "node", outdir: "test/.bundles/keyRead", outbase: "src", outExtension: { ".js": ".mjs" }, logLevel: "error" });
const { letterOf, digitOf } = await import("./.bundles/keyRead/board/keyRead.mjs");
const { comboOf } = await import("./.bundles/keyRead/chord.mjs");
const { pingForKey } = await import("./.bundles/keyRead/board/railModel.mjs");

const k = (key, code, over = {}) => ({ key, code, keyCode: 0, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...over });

describe("a key read", () => {
  test("the letter is the one typed; by its place only when none is", () => {
    assert.equal(letterOf(k("t", "KeyK")), "t", "Dvorak's T lies where K does");
    assert.equal(letterOf(k("a", "KeyQ")), "a", "AZERTY");
    assert.equal(letterOf(k("T", "KeyT", { shiftKey: true })), "t");
    assert.equal(letterOf(k("†", "KeyT", { altKey: true })), "t", "Alt + T on a Mac");
    assert.equal(letterOf(k("е", "KeyT")), "t", "a Cyrillic keyboard");
    assert.equal(letterOf(k("¬", "KeyP", { altKey: true, keyCode: 76 })), "l", "Alt + L on a Mac's Dvorak");
    assert.equal(letterOf(k("Enter", "Enter")), "");
    assert.equal(pingForKey(k("t", "KeyK"), "tokens"), null, "Dvorak's T is no ping");
    assert.equal(pingForKey(k("k", "KeyV"), "tokens"), "ping");
  });
  test("the digit is the one typed, or its key's with no Shift", () => {
    assert.equal(digitOf(k("1", "Digit1")), 1);
    assert.equal(digitOf(k("&", "Digit1")), 1, "AZERTY");
    assert.equal(digitOf(k("1", "Digit1", { shiftKey: true })), 1, "AZERTY with Shift");
    assert.equal(digitOf(k("!", "Digit1", { shiftKey: true })), null, "a US keyboard's !");
    assert.equal(digitOf(k("End", "Numpad1")), null, "the numpad with no digits on");
    assert.equal(digitOf(k("a", "KeyA")), null);
  });
  test("a shortcut's digit on AZERTY is the one its key is marked with", () => {
    const ctrl = { ctrlKey: true };
    assert.equal(comboOf(k("&", "Digit1", ctrl)), "Mod-1", "it went to workspace 7");
    assert.equal(comboOf(k("è", "Digit7", ctrl)), "Mod-7");
    assert.equal(comboOf(k("!", "Slash", ctrl)), "Mod-!");
    // A sign that is a shortcut of its own stays one: AZERTY's 6 types "-".
    assert.equal(comboOf(k("-", "Digit6", ctrl)), "Mod--", "zooms out");
    assert.equal(comboOf(k("+", "Digit1", ctrl)), "Mod-=", "Czech: zooms in");
    // As before on a US and on a German keyboard.
    assert.equal(comboOf(k("1", "Digit1", ctrl)), "Mod-1");
    assert.equal(comboOf(k("!", "Digit1", { ctrlKey: true, shiftKey: true })), "Mod-Shift-1");
    assert.equal(comboOf(k("P", "KeyP", { ctrlKey: true, shiftKey: true })), "Mod-Shift-p");
    assert.equal(comboOf(k("+", "BracketRight", ctrl)), "Mod-=", "German: + is a key of its own, and zooms in");
    assert.equal(comboOf(k("Shift", "ShiftLeft", { shiftKey: true })), "");
  });
});
