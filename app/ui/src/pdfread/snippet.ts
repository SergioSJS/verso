// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words around a result of the search. pdf.js counts a page's letters
// without the ends of its lines; shown, a line's end is a space.

export type PageText = {
  /** The page's letters, as the search counts them. */
  text: string;
  /** The places in it where a line begins. */
  breaks: number[];
};

export function pageText(items: readonly object[]): PageText {
  let text = "";
  const breaks: number[] = [];
  for (const i of items) {
    if (!("str" in i) || typeof i.str !== "string") continue;
    text += i.str;
    if ("hasEOL" in i && i.hasEOL && breaks.at(-1) !== text.length) breaks.push(text.length);
  }
  return { text, breaks };
}

/** The letters from `from` to `to`, a space where a line begins after `from`
 *  (at it too, with `first`) and before `to` (at it too, with `last`). */
function piece({ text, breaks }: PageText, from: number, to: number, first: boolean, last: boolean): string {
  let out = "";
  let at = from;
  for (const b of breaks) {
    if (b < from || b > to || (b === from && !first) || (b === to && !last)) continue;
    out += `${text.slice(at, b)} `;
    at = b;
  }
  return (out + text.slice(at, to)).replace(/\s+/g, " ");
}

export function around(page: PageText, from: number, to: number, reach: number): { before: string; hit: string; after: string } {
  const start = Math.max(0, from - reach);
  const end = Math.min(page.text.length, to + reach);
  return {
    before: (start > 0 ? "…" : "") + piece(page, start, from, false, true),
    hit: piece(page, from, to, false, false),
    after: piece(page, to, end, true, false) + (end < page.text.length ? "…" : ""),
  };
}
