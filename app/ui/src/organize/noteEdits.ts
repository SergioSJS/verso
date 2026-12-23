// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note's text with its properties changed from a view — a card moved to a
// column, an event to another day —, the lines of those keys alone. Pure.

import type { PropertyValue } from "../bindings";
import { type Edit, propertyChange } from "../props";

export type NoteEdit = [key: string, edit: Edit];

/** `text` with one key changed: made when it is absent, and nothing to do
 *  when an absent one is to go; the reason when it cannot be written. */
function withEdit(text: string, wanted: string, edit: Edit): { text: string } | { refused: string } {
  // The core reads a property ignoring its case (bases/eval.rs): the key
  // the note already has is the one written, not a second one beside it.
  const fm = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text)?.[1] ?? "";
  const keys = [...fm.matchAll(/^([^\s#\-][^:\n]*?)[ \t]*:(?:\s|$)/gm)].map((m) => m[1] ?? "");
  const alike = keys.filter((k) => k.toLowerCase() === wanted.toLowerCase());
  const key = keys.includes(wanted) || alike.length !== 1 ? wanted : (alike[0] ?? wanted);
  let out = text;
  const apply = (e: Edit): string | null => {
    const c = propertyChange(out, key, e);
    if ("refused" in c) return c.refused;
    out = out.slice(0, c.change.from) + c.change.insert + out.slice(c.change.to);
    return null;
  };
  let refused = apply(edit);
  if (refused === "changed" && edit.op === "remove") refused = null;
  if (refused === "changed" && (edit.op === "set" || edit.op === "add")) refused = apply({ op: "create" }) ?? apply(edit);
  return refused === null ? { text: out } : { refused };
}
/** All of the changes, or none and why. */
export function withEdits(text: string, edits: readonly NoteEdit[]): { text: string } | { refused: string } {
  let out = text;
  for (const [key, edit] of edits) {
    const next = withEdit(out, key, edit);
    if ("refused" in next) return next;
    out = next.text;
  }
  return { text: out };
}
/** `text` with `key` holding `value`: the key's lines only (props.ts), the
 *  key made when absent. */
export const withProperty = (text: string, key: string, value: PropertyValue): { text: string } | { refused: string } => withEdits(text, [[key, { op: "set", value }]]);
