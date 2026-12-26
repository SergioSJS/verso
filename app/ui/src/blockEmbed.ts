// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** What an embed of a note shows: the whole note, or, for `![[nota#^id]]`,
 *  the block the id names — its lines, rendered by the core as the rest of
 *  the note is (spec Q3, Q21; with the id twice, the last, Q4). */

import { commands, type NoteText } from "./bindings";

/** The `^id` an embed's target names, if any (`nota#^id`, `nota#^id|alias`). */
export function blockOfTarget(target: string): string | null {
  const m = /#\^([A-Za-z0-9-]+)/.exec(target.split("|")[0] ?? "");
  return m?.[1] ?? null;
}

/** What follows the last `#` of a target ("" for none): a heading, `^id`
 *  or a PDF's `page=3`. `[[Nota#Um#Dois]]` names `Dois`. */
export function fragmentOf(target: string): string {
  const bare = target.split("|")[0] ?? "";
  const i = bare.indexOf("#");
  if (i < 0) return "";
  const parts = bare.slice(i + 1).split("#").filter((p) => p.trim() !== "");
  return (parts[parts.length - 1] ?? "").trim();
}

/** The line (from 1) of a note's text where `part` begins — a heading, as it
 *  is read (`## *Porão* ^p` is "Porão"), or the block whose line carries the
 *  `^id`, the last of two (spec Q4) — or null. Code blocks are passed over. */
export function lineOfPart(text: string, part: string): number | null {
  const lines = text.split(/\r?\n/);
  const id = part.startsWith("^") ? part.slice(1) : null;
  const want = part.toLowerCase().replace(/^#+\s*/, "").trim();
  let fence: string | null = null;
  let found: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (fence === null || (mark[0] === fence[0] && mark.length >= fence.length))) fence = fence === null ? mark : null;
    else if (fence !== null) continue;
    else if (id !== null) {
      if (new RegExp(`(?:^|\\s)\\^${id.replace(/[^A-Za-z0-9-]/g, "")}\\s*$`).test(line)) found = i + 1;
    } else {
      const head = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line)?.[1];
      if (head === undefined) continue;
      const read = head.replace(/\s+\^[A-Za-z0-9-]+\s*$/, "").replace(/\s+#+\s*$/, "").replace(/[*_`~=]/g, "").trim().toLowerCase();
      if (read === want || read === want.replace(/[*_`~=]/g, "") || read.replace(/\s+/g, "-") === want) return i + 1;
    }
  }
  return found;
}

/** Whether `note` has the block `target` names (true for a target with no
 *  `^id`): with none, its embed is the whole note. */
export const hasBlock = (target: string, note: NoteText): boolean => {
  const id = blockOfTarget(target);
  return id === null || note.blocks.some((b) => b.id === id);
};

/** The HTML an embed of `note` shows for `target`. */
export async function embeddedHtml(target: string, note: NoteText): Promise<string> {
  const id = blockOfTarget(target);
  if (!id) return note.html;
  const block = [...note.blocks].reverse().find((b) => b.id === id);
  if (!block) return note.html;
  return commands.renderMarkdown(dedent(note.lines.slice(block.first_line - 1, block.last_line)));
}

/** The block's lines as one text, the indent of its first line taken off
 *  every line: a nested item keeps its own nesting and loses the depth it
 *  had in the note, which on its own — a tab, four spaces — reads as an
 *  indented code block. Measured in columns, a tab reaching the next
 *  multiple of four as the parser reads it, so a child indented with a tab
 *  under a parent indented with spaces stays a child. A line indented less
 *  than the first loses all of its indent. */
export function dedent(lines: string[]): string {
  const width = columns(lines[0] ?? "");
  if (width === 0) return lines.join("\n");
  // What is left of a line's indent is written as spaces, measured from
  // its original columns: a tab kept as a tab would start at a new column
  // and change its width.
  return lines.map((line) => " ".repeat(Math.max(0, columns(line) - width)) + line.replace(/^[ \t]+/, "")).join("\n");
}

/** The columns the leading blanks of `line` span. */
function columns(line: string): number {
  let col = 0;
  for (const ch of line) {
    if (ch === " ") col++;
    else if (ch === "\t") col += 4 - (col % 4);
    else break;
  }
  return col;
}
