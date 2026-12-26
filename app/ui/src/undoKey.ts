// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** The edit command a key asks for: ⌘Z (Ctrl+Z off a Mac) is undo, ⌘⇧Z
 *  redo, and off a Mac Ctrl+Y redo too, as Windows has it; any other key,
 *  or one with ⌥ or with both ⌘ and Ctrl, none. No DOM: the key's fields. */
export function undoCommandOf(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">, mac: boolean): "undo" | "redo" | null {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === "z") return e.shiftKey ? "redo" : "undo";
  if (k === "y" && !mac && !e.shiftKey) return "redo";
  return null;
}
