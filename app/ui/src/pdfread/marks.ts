// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a PDF's companion note (`<name> — Notes.md`, beside it) says of the
// PDF: the passages marked and the pages bookmarked. The note is the only
// place they are kept — the PDF is never written. Pure: text in, text out,
// every line it does not change kept to the byte.
//
// A passage is a quote callout whose link names the page and the selection,
// as it always was; its colour is one more word of the link's fragment
// (`&color=green`), and yellow, the default, says nothing. A bookmark is a
// list line with the 🔖 mark and a link to the page.

export const COLORS = ["yellow", "green", "blue", "pink"] as const;
export type Color = (typeof COLORS)[number];
export const asColor = (raw: unknown): Color => COLORS.find((c) => c === raw) ?? "yellow";

/** Start span and offset, end span and offset in the page's text layer:
 *  the numbers of `selection=`. */
export type Selected = [number, number, number, number];
export type Passage = {
  page: number;
  s: Selected;
  color: Color;
  /** The line of the note (from 1) that holds the link. */
  line: number;
  /** The quoted words, when the link heads a callout. */
  text: string;
};
export type Bookmark = { page: number; line: number; title: string };
export type Marks = { passages: Passage[]; bookmarks: Bookmark[] };

/** A link to the PDF `base` with a fragment, whatever path stands before the
 *  name (`./`, `../`, from the root), as the link format setting writes it. */
function linkTo(base: string): RegExp {
  return new RegExp(`\\[\\[(?:[^\\]|#\\n]*/)?${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}#([^\\]|\\n]*)(?:\\|([^\\]\\n]*))?\\]\\]`, "g");
}

type Target = { page: number; s: Selected | null; color: Color };

function targetOf(fragment: string): Target | null {
  const page = /(?:^|&)page=(\d+)/.exec(fragment);
  if (!page) return null;
  const s = /(?:^|&)selection=(\d+),(\d+),(\d+),(\d+)/.exec(fragment);
  return {
    page: Number(page[1]),
    s: s ? [Number(s[1]), Number(s[2]), Number(s[3]), Number(s[4])] : null,
    color: asColor(/(?:^|&)color=(\w+)/.exec(fragment)?.[1]),
  };
}

/** The page and the selection a link's fragment names; null for neither. */
export function fragmentTarget(fragment: string): { page: number; s: Selected | null } | null {
  return targetOf(fragment);
}

export function passageFragment(page: number, s: Selected, color: Color = "yellow"): string {
  return `page=${page}&selection=${s.join(",")}${color === "yellow" ? "" : `&color=${color}`}`;
}

const same = (a: Selected, b: Selected): boolean => a.every((n, i) => n === b[i]);
const bare = (line: string): string => line.replace(/\r$/, "");
const isHead = (line: string): boolean => /^>\s*\[!/.test(line);
const isBookmark = (line: string): boolean => /^\s*[-*+]\s+🔖/u.test(line);

/** The line after the last of the callout that starts at `i`. */
function calloutEnd(lines: readonly string[], i: number): number {
  let end = i + 1;
  while (end < lines.length && (lines[end] ?? "").startsWith(">") && !isHead(lines[end] ?? "")) end++;
  return end;
}

export function readMarks(text: string, base: string): Marks {
  const lines = text.split("\n").map(bare);
  const re = linkTo(base);
  const out: Marks = { passages: [], bookmarks: [] };
  lines.forEach((line, i) => {
    for (const m of line.matchAll(re)) {
      const t = targetOf(m[1] ?? "");
      if (!t) continue;
      if (t.s) {
        const body = isHead(line) ? lines.slice(i + 1, calloutEnd(lines, i)).map((l) => l.replace(/^>\s?/, "")).join(" ").trim() : "";
        out.passages.push({ page: t.page, s: t.s, color: t.color, line: i + 1, text: body });
      } else if (isBookmark(line)) {
        out.bookmarks.push({ page: t.page, line: i + 1, title: (m[2] ?? "").trim() });
      }
    }
  });
  return out;
}

/** The line that marks a passage: the callout's own when there is one, else
 *  the first that links to it. */
function lineOf(lines: readonly string[], base: string, page: number, s: Selected): number {
  const re = linkTo(base);
  let first = -1;
  for (let i = 0; i < lines.length; i++) {
    for (const m of (lines[i] ?? "").matchAll(re)) {
      const t = targetOf(m[1] ?? "");
      if (!t?.s || t.page !== page || !same(t.s, s)) continue;
      if (isHead(lines[i] ?? "")) return i;
      if (first < 0) first = i;
    }
  }
  return first;
}

/** Whether the callout of a passage holds more than the one line the reader
 *  writes: words of the person's, which go with it. */
export function hasOwnWords(text: string, base: string, page: number, s: Selected): boolean {
  const lines = text.split("\n").map(bare);
  const i = lineOf(lines, base, page, s);
  return i >= 0 && isHead(lines[i] ?? "") && calloutEnd(lines, i) - i > 2;
}

/** The note without a passage's callout and the blank line before it; null
 *  when the passage is not there, or is a link in the person's own sentence,
 *  which is theirs to change. */
export function withoutPassage(text: string, base: string, page: number, s: Selected): string | null {
  const lines = text.split("\n");
  const plain = lines.map(bare);
  const i = lineOf(plain, base, page, s);
  if (i < 0 || !isHead(plain[i] ?? "")) return null;
  const from = i > 0 && plain[i - 1] === "" ? i - 1 : i;
  lines.splice(from, calloutEnd(plain, i) - from);
  return lines.join("\n");
}

/** The note with a passage in another colour; null when it is not there. */
export function recoloured(text: string, base: string, page: number, s: Selected, color: Color): string | null {
  const lines = text.split("\n");
  const i = lineOf(lines.map(bare), base, page, s);
  if (i < 0) return null;
  const re = linkTo(base);
  lines[i] = (lines[i] ?? "").replace(re, (link: string, fragment: string) => {
    const t = targetOf(fragment);
    if (!t?.s || t.page !== page || !same(t.s, s)) return link;
    const kept = fragment.replace(/&color=\w*/g, "");
    return link.replace(`#${fragment}`, () => `#${kept}${color === "yellow" ? "" : `&color=${color}`}`);
  });
  return lines.join("\n");
}

/** The note without the bookmark of `page`; null when it has none. */
export function withoutBookmark(text: string, base: string, page: number): string | null {
  const at = readMarks(text, base).bookmarks.find((b) => b.page === page);
  if (!at) return null;
  const lines = text.split("\n");
  lines.splice(at.line - 1, 1);
  return lines.join("\n");
}
