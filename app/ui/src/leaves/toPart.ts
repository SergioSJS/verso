// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** A tab taken to the part of its file a link names: a note's heading, a
 *  block's `^id`, a PDF's page. One rule for a note's links, a board's
 *  cards and the links inside them. */

import type { Leaf } from "./leaf";
import { NoteLeaf } from "./note";
import { PdfLeaf } from "./pdf";

export function toPart(leaf: Leaf | null, part: string): void {
  // Of a PDF, the page and the passage the link names.
  if (leaf instanceof PdfLeaf) return void leaf.loading.then(() => leaf.goToFragment(part));
  if (!part || !(leaf instanceof NoteLeaf)) return;
  void leaf.loading.then(() => {
    // `#^id`: the block the id names, from its first line (spec Q3,
    // Q21); with the id twice, the last (Q4).
    if (part.startsWith("^")) {
      const id = part.slice(1);
      const block = [...(leaf.note?.blocks ?? [])].reverse().find((b) => b.id === id);
      if (block) leaf.jumpTo(block.first_line);
      return;
    }
    const wanted = part.toLowerCase().replace(/^#+\s*/, "");
    const match = leaf.headings().find((h) => {
      const t = h.text.trim().toLowerCase();
      return t === wanted || t.replace(/\s+/g, "-") === wanted;
    });
    if (match) return leaf.jumpTo(match.line);
    const doc = leaf.editor.state.doc;
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i).text.trim();
      if (line.startsWith("#") && line.replace(/^#+\s*/, "").toLowerCase() === wanted) return leaf.jumpTo(i);
    }
  });
}
