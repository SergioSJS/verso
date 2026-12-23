// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A key event read as the combination it is, for the shortcuts (keys.ts).
// No DOM of its own.

import { MAC } from "./platform";

/** What a US keyboard's signs are without Shift. */
const UNSHIFT: Record<string, string> = { "{": "[", "}": "]", "|": "\\", "<": ",", ">": ".", "?": "/", ":": ";", '"': "'", "~": "`", "!": "1", "@": "2", "#": "3", "$": "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0", "_": "-", "+": "=" };

/** The combination a key event is, as `Mod-Shift-x`; empty when it is only
 *  modifiers. Mod is ⌘ on macOS and Ctrl elsewhere; the other one is a
 *  modifier of its own (on macOS ⌃N moves the caret, it is not ⌘N). */
export function comboOf(e: KeyboardEvent): string {
  let key = e.key;
  // ⌥ changes the character on macOS (⌥T types †): the key's own letter.
  if (e.altKey && e.keyCode >= 65 && e.keyCode <= 90) key = String.fromCharCode(e.keyCode + 32);
  else if (e.altKey && e.keyCode >= 48 && e.keyCode <= 57) key = String.fromCharCode(e.keyCode);
  if (key === " ") key = "Space";
  else if (key.length === 1) {
    const digit = e.shiftKey ? null : /^Digit([0-9])$/.exec(e.code ?? "");
    const plain = UNSHIFT[key];
    // AZERTY's 1 types "&" and its "!" is a key of its own: a digit is read
    // from the key marked with it, and only Shift makes one of a sign.
    // A sign that is a shortcut of its own (⌘− zooms out; AZERTY's 6 types
    // it) stays the sign.
    if (digit && !/^[-+=/]$/.test(key)) key = digit[1]!;
    else if (plain && (e.shiftKey || !/[0-9]/.test(plain))) key = plain;
    key = key.toLowerCase();
  }
  if (["Meta", "Control", "Shift", "Alt", "Dead"].includes(key)) return "";
  const parts: string[] = [];
  if (MAC ? e.metaKey : e.ctrlKey) parts.push("Mod");
  if (MAC ? e.ctrlKey : e.metaKey) parts.push(MAC ? "Ctrl" : "Meta");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  parts.push(key);
  return parts.join("-");
}
