// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { convertFileSrc } from "@tauri-apps/api/core";
import { commands } from "../bindings";
import { afterFileChange, flushed, stopped } from "../changes";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { setFocusMode, focusModeOn } from "../focusMode";
import { currentFolder } from "../folder";
import { ask } from "../dialog";
import { Pane } from "../layout/pane";
import { crumbsFor, crumbsNav, layout, leavesOf, liveHolder, openIn, persistSoon } from "../layout/spaces";
import { fetchFirst, opening } from "../opening";
import { dirOf, Kind } from "../paths";
import { showMenu } from "../menu";
import { PdfView, type PdfOptions, type PdfStrings } from "../pdf";
import { type Color, type Passage, type Selected, fragmentTarget, hasOwnWords, passageFragment, readMarks, recoloured, withoutBookmark, withoutPassage } from "../pdfread/marks";
import { loadPlace, savePlace } from "../pdfread/place";
import { pdfWords } from "../pdfread/words";
import { linkText } from "../resolve";
import { roomSide } from "../collab";
import { appendLines, writeLive } from "../roomWrites";
import { LANG, t } from "../strings";
import { markCurrent } from "../tree/tree";
import { Leaf } from "./leaf";
import type { NoteLeaf } from "./note";

/* A PDF, read in the app: pages, text, search, its place kept, and the marks
 * of its companion note beside the file. */
export class PdfLeaf extends Leaf {
  readonly kind: Kind = "pdf";
  readonly crumbs = crumbsNav();
  readonly view: PdfView;
  constructor(pane: Pane) {
    super(pane);
    this.view = new PdfView({
      ...pdfHost(() => this.path),
      onPage: (page, total, label) => (ui.words.textContent = total ? `${t.pdfPage} ${label} ${t.pdfOf} ${total}${label === String(page) ? "" : ` (${page})`}` : ""),
      full: {
        place: () => (this.path ? loadPlace(currentFolder, this.path) : null),
        keep: (place) => this.shownPath && savePlace(currentFolder, this.shownPath, place),
        mark: (m) => void markInNotes(this.path, m.page, m.s, m.color, m.text),
        recolor: (p, color) => void changeMark(this.path, (was, base) => recoloured(was, base, p.page, p.s, color), words.recoloured),
        unmark: (p) => void eraseMark(this.path, p),
        showMark: (p) => void showInNotes(this.path, p),
        bookmark: (page, title, on) => void bookmarkInNotes(this.path, page, title, on),
        focusMode: () => setFocusMode(!focusModeOn()),
      },
    });
    const head = h("header", "leaf-head");
    head.append(this.crumbs);
    this.el.append(head, this.view.el);
    // The companion may have been written in its own tab meanwhile.
    this.el.addEventListener("focusin", (e) => {
      if (!(e.relatedTarget instanceof Node && this.el.contains(e.relatedTarget))) void this.loadPassages();
    });
  }
  /** The file the pages on screen are of: a place is kept under its name,
   *  not under that of the file the tab is turning to. */
  private shownPath = "";
  /** `loading`: what a link to a page waits for before it goes there. */
  load(path: string, _force?: boolean, page?: number): Promise<void> {
    return (this.loading = this.read(path, page));
  }
  private async read(path: string, page?: number): Promise<void> {
    this.path = path;
    this.setTitle(path.split("/").pop() ?? path);
    this.view.container.setAttribute("aria-label", path.split("/").pop() ?? path);
    this.crumbs.replaceChildren(...crumbsFor(path));
    await Promise.resolve();
    if (this.quiet(path)) return void (this.deferred = true);
    const marks = this.loadPassages();
    await fetchFirst(path);
    if (this.path !== path) return;
    const opened = this.view.load(convertFileSrc(path, "verso"), page);
    // What was shown has been kept by now (PdfView.load, before it waits).
    this.shownPath = path;
    await opened;
    await marks;
    markCurrent();
    persistSoon();
  }
  /** The passages the companion note marks, painted on the pages. */
  async loadPassages(): Promise<void> {
    const path = this.path;
    const text = path ? await companionText(path) : null;
    if (this.path === path) this.view.setMarks(text === null ? { passages: [], bookmarks: [] } : readMarks(text, fileName(path)));
  }
  /** Files changed outside the window: the PDF is read again where it was,
   *  its marks with it. */
  folderChanged(changed: ReadonlySet<string>): void {
    if (changed.has(this.path)) void this.load(this.path, true);
    else if (changed.has(companionOf(this.path))) void this.loadPassages();
  }
  /** Where a link's fragment points: its page, and the passage when the
   *  companion marks it. */
  goToFragment(fragment: string): void {
    const to = fragmentTarget(fragment);
    if (to) this.view.jumpTo(to.page, to.s);
  }
  override focusContent(): void {
    this.view.container.focus();
  }
  override destroy(): void {
    this.view.destroy();
  }
}

const words = pdfWords(LANG);
const fileName = (path: string): string => path.split("/").pop() ?? path;
const stemOf = (pdf: string): string => fileName(pdf).replace(/\.pdf$/i, "");

export function pdfStrings(): PdfStrings {
  return { page: t.pdfPage, prevPage: t.pdfPrev, nextPage: t.pdfNext, of: t.pdfOf, zoomIn: t.zoomIn, zoomOut: t.zoomOut, fitWidth: t.fitWidth, fitPage: t.fitPage, spreadSingle: t.spreadSingle, spreadOdd: t.spreadOdd, spreadEven: t.spreadEven, search: t.pdfSearch, noHits: t.pdfNoHits, hits: t.pdfHits, copyPageLink: t.copyPageLink, quoteSelection: t.quoteSelection, selectFirst: t.selectFirst, loadFailed: t.pdfLoadFailed, words };
}

/** What every PDF reader of the window asks of it, for the file at `path()`:
 *  in a tab, in a note, on a board. */
export function pdfHost(path: () => string): PdfOptions {
  return {
    strings: pdfStrings(),
    onCopyLink: (fragment) => void navigator.clipboard.writeText(`[[${fileName(path())}#${fragment}]]`).then(() => (ui.status.textContent = t.pageLinkCopied)),
    onQuote: (fragment, page, text) => void quoteIntoNotes(path(), fragment, page, text),
    onStatus: (m) => (ui.status.textContent = m),
    onPage: () => {},
    menu: showMenu,
    openUrl: (url) => void commands.openUrl(url),
  };
}

/** A PDF's companion note — `<name> — Notes.md` beside the file, created on
 *  first use —, where its quotes, marks and bookmarks are. */
export function companionOf(pdf: string): string {
  const dir = dirOf(pdf);
  return `${dir ? dir + "/" : ""}${stemOf(pdf)} — ${t.pdfNotes}.md`;
}

/** The companion's text, or null when there is none: as its room has it when
 *  it is live here, which holds a quote before the room writes the file. */
async function companionText(pdf: string): Promise<string | null> {
  const path = companionOf(pdf);
  const held = liveHolder(path)?.text();
  if (held !== undefined) return held;
  const r = await opening.readNote(path);
  return r.status === "ok" ? r.data.text : null;
}

/** Change the companion note, or make it with `first` after its heading and
 *  the PDF's embed (null: a change of what is there only). Written over the
 *  revision that was read. Where it was written — its room, or the disk —,
 *  or null: what stopped it is said. */
async function writeCompanion(pdf: string, change: (was: string) => string | null, first: string[] | null): Promise<"room" | "disk" | null> {
  const notePath = companionOf(pdf);
  // The companion live in its room — here, or only elsewhere, which this
  // window joins for the write: it goes in as typing goes, the others see
  // it come, and the room writes the file (ADR 0082, decided 2026-10-12).
  const live = await writeLive(notePath, liveHolder(notePath), change, roomSide);
  if (live === "refused") {
    ui.status.textContent = words.ownSentence;
    return null;
  }
  if (live === "room" || live === "same") return "room";
  // The companion open in a tab: its text saved first, or nothing is written.
  const unsaved = await flushed(leavesOf(notePath));
  if (unsaved.length > 0) {
    stopped(unsaved);
    return null;
  }
  const existing = await opening.readNote(notePath);
  let failed;
  if (existing.status === "ok") {
    const next = change(existing.data.text);
    if (next === null) {
      ui.status.textContent = words.ownSentence;
      return null;
    }
    const r = await commands.writeNote(notePath, next, existing.data.revision);
    failed = r.status === "ok" ? null : r.error;
  } else {
    if (!first) return null;
    const r = await commands.createNote(notePath, `# ${t.pdfNotes} — ${stemOf(pdf)}\n\n![[${linkText(notePath, pdf)}]]\n\n${first.join("\n")}\n`);
    failed = r.status === "ok" ? null : r.error;
  }
  if (failed) {
    fail(failed);
    return null;
  }
  await afterFileChange();
  // Read again where nothing was typed meanwhile; elsewhere the next save
  // meets the new text and shows the difference.
  for (const l of leavesOf(notePath)) if (!l.dirty) void l.load(notePath, true);
  return "disk";
}

/** The readers of a PDF show what its companion says now. */
function marksChanged(pdf: string): void {
  for (const l of leavesOf(pdf)) if (l instanceof PdfLeaf) void l.loadPassages();
}

/** The callout a passage becomes: it links back to the page. */
function calloutOf(pdf: string, fragment: string, page: number, text: string): string[] {
  const link = linkText(companionOf(pdf), pdf);
  return [`> [!quote] [[${link}#${fragment}|${stemOf(pdf)}, ${t.pdfPage.toLowerCase()} ${page}]]`, ...text.split(/\n/).map((l) => `> ${l}`)];
}

/** A passage quoted into the companion note, which opens beside the PDF when
 *  it was made or changed on disk and no tab shows it. */
export async function quoteIntoNotes(pdf: string, fragment: string, page: number, text: string): Promise<void> {
  const quote = calloutOf(pdf, fragment, page, text);
  const notePath = companionOf(pdf);
  const where = await writeCompanion(pdf, (was) => appendLines(was, quote), quote);
  if (!where) return;
  marksChanged(pdf);
  // Live elsewhere, the others are writing in it: no tab is opened on it.
  if (where === "disk" && leavesOf(notePath).length === 0) {
    const pane = layout().focused ?? layout().panes()[0];
    if (pane) openIn(layout().split(pane, "row"), notePath);
  }
  ui.status.textContent = t.quoted;
}

/** A passage marked: the same callout in its colour, and the reader stays
 *  where it is. */
async function markInNotes(pdf: string, page: number, s: Selected, color: Color, text: string): Promise<void> {
  const lines = calloutOf(pdf, passageFragment(page, s, color), page, text);
  if (!(await writeCompanion(pdf, (was) => appendLines(was, lines), lines))) return;
  marksChanged(pdf);
  ui.status.textContent = words.marked;
}

async function changeMark(pdf: string, change: (was: string, base: string) => string | null, said: string): Promise<void> {
  if (!(await writeCompanion(pdf, (was) => change(was, fileName(pdf)), null))) return;
  marksChanged(pdf);
  ui.status.textContent = said;
}

async function eraseMark(pdf: string, p: Passage): Promise<void> {
  const text = await companionText(pdf);
  if (text !== null && hasOwnWords(text, fileName(pdf), p.page, p.s) && !(await ask(words.eraseAsk, { yes: words.eraseYes, no: t.cancel }))) return;
  await changeMark(pdf, (was, base) => withoutPassage(was, base, p.page, p.s), words.unmarked);
}

async function bookmarkInNotes(pdf: string, page: number, title: string, on: boolean): Promise<void> {
  if (!on) return changeMark(pdf, (was, base) => withoutBookmark(was, base, page), words.unbookmarked);
  const line = `- 🔖 [[${linkText(companionOf(pdf), pdf)}#page=${page}|${stemOf(pdf)}, ${t.pdfPage.toLowerCase()} ${title.replace(/[[\]|]/g, " ").trim() || page}]]`;
  // One list with the bookmark before it, when the note ends in one.
  const add = (was: string): string => {
    const after = /(?:^|\n)[-*+] 🔖[^\n]*?(\r?\n)$/u.exec(was);
    return after ? `${was}${line}${after[1]}` : appendLines(was, [line]);
  };
  if (!(await writeCompanion(pdf, add, [line]))) return;
  marksChanged(pdf);
  ui.status.textContent = words.bookmarked;
}

/** The companion note beside the PDF, at a passage's callout. */
async function showInNotes(pdf: string, p: Passage | null): Promise<void> {
  const notePath = companionOf(pdf);
  const text = await companionText(pdf);
  if (text === null) return;
  const line = p ? readMarks(text, fileName(pdf)).passages.find((x) => x.page === p.page && x.s.every((n, i) => n === p.s[i]))?.line : undefined;
  let leaf: Leaf | undefined = leavesOf(notePath)[0];
  if (leaf) leaf.pane.activate(leaf, true);
  else {
    const pane = layout().focused ?? layout().panes()[0];
    if (pane) leaf = openIn(layout().split(pane, "row"), notePath);
  }
  if (!leaf || !line) return;
  await leaf.loading;
  // By its kind, not its class: the note's module loads this one.
  if (leaf.kind !== "note") return;
  (leaf as NoteLeaf).setMode("live");
  leaf.jumpTo(line);
}
