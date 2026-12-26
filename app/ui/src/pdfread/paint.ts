// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The marked passages drawn on the pages, as the browser's own highlights
// over the text layer. A highlight's name belongs to the whole window, so the
// readers open in it share one per colour: each says what it draws, and the
// names are painted from all of them.

import { COLORS, type Color, type Passage } from "./marks";

type Drawn = { passage: Passage; range: Range };
/** What each reader draws, by page. */
const readers = new Map<object, Map<number, Drawn[]>>();

const registry = (): Map<string, unknown> | undefined => (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
const Ctor = (): (new (...r: Range[]) => unknown) | undefined => (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

export const markName = (color: Color): string => `verso-mark-${color}`;

function repaint(): void {
  const names = registry();
  const Highlight = Ctor();
  if (!names || !Highlight) return;
  for (const color of COLORS) {
    const ranges: Range[] = [];
    for (const pages of readers.values()) for (const drawn of pages.values()) for (const d of drawn) if (d.passage.color === color) ranges.push(d.range);
    if (ranges.length === 0) names.delete(markName(color));
    else names.set(markName(color), new Highlight(...ranges));
  }
}

/** The text spans of a page's text layer, in reading order. */
export function spansOf(layer: Element): HTMLElement[] {
  return Array.from(layer.querySelectorAll<HTMLElement>(":scope > span, :scope > br")).filter((e) => e.tagName === "SPAN");
}

/** The text node of a span that holds its `offset`-th letter: a search
 *  splits a span's text into several. */
function pointIn(span: HTMLElement | undefined, offset: number): [Node, number] | null {
  if (!span) return null;
  const walk = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  let left = offset;
  let last: Text | null = null;
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (left <= n.length) return [n, left];
    left -= n.length;
    last = n;
  }
  return last ? [last, last.length] : null;
}

/** The offset in the whole of a span's text of a place in one of its nodes. */
export function offsetIn(span: HTMLElement, node: Node, offset: number): number {
  if (node.nodeType !== Node.TEXT_NODE) return 0;
  const walk = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  let before = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n === node) return before + offset;
    before += n.textContent?.length ?? 0;
  }
  return offset;
}

/** Draw `passages` on one page of `reader`, in place of what was there. */
export function paintPage(reader: object, page: number, layer: Element | null, passages: readonly Passage[]): void {
  const pages = readers.get(reader) ?? new Map<number, Drawn[]>();
  readers.set(reader, pages);
  const drawn: Drawn[] = [];
  const spans = layer && passages.length > 0 ? spansOf(layer) : [];
  for (const passage of passages) {
    const start = pointIn(spans[passage.s[0]], passage.s[1]);
    const end = pointIn(spans[passage.s[2]], passage.s[3]);
    // A passage the text layer no longer matches: not drawn.
    if (!start || !end) continue;
    const range = document.createRange();
    range.setStart(...start);
    range.setEnd(...end);
    if (!range.collapsed) drawn.push({ passage, range });
  }
  if (drawn.length === 0 && !pages.has(page)) return;
  if (drawn.length === 0) pages.delete(page);
  else pages.set(page, drawn);
  repaint();
}

/** A reader closed, or showing another document. */
export function unpaint(reader: object): void {
  if (readers.delete(reader)) repaint();
}

/** The passage of `reader` drawn under a point of the window. */
export function passageAt(reader: object, x: number, y: number): Passage | null {
  for (const drawn of readers.get(reader)?.values() ?? []) {
    for (const d of drawn) {
      for (const r of d.range.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return d.passage;
    }
  }
  return null;
}

/** The first box of a passage drawn on its page, to bring it into view. */
export function boxOf(reader: object, p: Passage): DOMRect | null {
  const d = readers.get(reader)?.get(p.page)?.find((x) => x.passage.s.every((n, i) => n === p.s[i]));
  return d?.range.getClientRects()[0] ?? null;
}
