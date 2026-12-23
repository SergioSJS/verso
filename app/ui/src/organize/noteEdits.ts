// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note's text with its properties changed from a view — a card moved to a
// column, an event to another day —, the lines of those keys alone. Pure.

import type { PropertyValue } from "../bindings";
import { type Edit, headKeys, headText, keyText, propertyChange } from "../props";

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

/** `text` with the change that took `before` to `after` taken back. While the
 *  properties are as they were left, they are put back to the letter; when
 *  something else of them changed meanwhile, only the lines of the keys that
 *  change touched, and only if they still say what it wrote. Nothing is
 *  undone over what somebody wrote since: "stale". */
export function undone(text: string, before: string, after: string): { text: string } | { refused: string } {
  const now = headText(text), left = headText(after), was = headText(before);
  if (now === left) return { text: was + text.slice(now.length) };
  let out = text;
  for (const key of new Set([...headKeys(before), ...headKeys(after)])) {
    const own = keyText(before, key), wrote = keyText(after, key);
    if (own === wrote) continue;
    if (keyText(text, key) !== wrote) return { refused: "stale" };
    const edits: NoteEdit[] = own === null ? [[key, { op: "remove" }]] : [...(wrote === null ? [[key, { op: "create" }] as NoteEdit] : []), [key, { op: "lines", lines: own.split("\n") }]];
    const next = withEdits(out, edits);
    if ("refused" in next) return next;
    out = next.text;
  }
  return { text: out };
}
