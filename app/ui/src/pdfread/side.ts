// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The PDF reader's side panel: the document's contents, its pages in small,
// the marks kept in its companion note, and the search's results. One tab at
// a time, each built when first shown and for the document in front.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { icon, type IconName } from "../icons";
import { COLORS, type Marks, type Passage } from "./marks";
import type { SideTab } from "./place";
import type { PdfWords } from "./words";

export type Hit = { page: number; match: number; before: string; hit: string; after: string };

export type SideHost = {
  words: PdfWords;
  doc: () => PDFDocumentProxy | null;
  /** A page's printed number, or its place in the file. */
  label: (page: number) => string;
  page: () => number;
  goToDest: (dest: string | unknown[]) => void;
  openUrl: (url: string) => void;
  goToPage: (page: number) => void;
  goToPassage: (p: Passage) => void;
  passageMenu: (p: Passage, x: number, y: number) => void;
  goToHit: (hit: Hit) => void;
  openNotes: () => void;
  chosen: (tab: SideTab | null) => void;
};

type OutlineItem = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const ICONS: Record<SideTab, IconName> = { outline: "outline", pages: "grid", marks: "highlight", hits: "search" };
const TABS: SideTab[] = ["outline", "pages", "marks", "hits"];
/** The width of a page drawn small, in CSS pixels. */
const THUMB = 116;
let ids = 0;

export class PdfSide {
  readonly el = h("aside", "pdf-side");
  private readonly tabs = new Map<SideTab, HTMLButtonElement>();
  private readonly body = h("div", "pdf-side-body");
  private tab: SideTab | null = null;
  /** The document each tab was last built for. */
  private built = new Map<SideTab, PDFDocumentProxy | null>();
  private marks: Marks = { passages: [], bookmarks: [] };
  private hits: { list: Hit[]; more: boolean } | null = null;
  private thumbs: IntersectionObserver | null = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly panes = new Map<SideTab, HTMLElement>();

  constructor(private readonly host: SideHost) {
    const w = host.words;
    this.el.setAttribute("aria-label", w.side);
    this.el.hidden = true;
    const strip = h("div", "pdf-side-tabs");
    strip.setAttribute("role", "tablist");
    strip.setAttribute("aria-label", w.side);
    const n = ++ids;
    for (const tab of TABS) {
      const b = h("button", "ghost iconic");
      b.type = "button";
      b.title = w[tab];
      b.id = `pdf-side-tab-${n}-${tab}`;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", w[tab]);
      b.append(icon(ICONS[tab]));
      b.addEventListener("click", () => this.show(tab));
      b.addEventListener("keydown", (e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (d === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const next = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]!;
        this.show(next);
        this.tabs.get(next)?.focus();
      });
      const pane = h("div", `pdf-side-pane pdf-side-${tab}`);
      pane.id = `pdf-side-pane-${n}-${tab}`;
      pane.setAttribute("role", "tabpanel");
      pane.setAttribute("aria-labelledby", b.id);
      b.setAttribute("aria-controls", pane.id);
      pane.hidden = true;
      this.panes.set(tab, pane);
      this.tabs.set(tab, b);
      strip.append(b);
      this.body.append(pane);
    }
    this.el.append(strip, this.body);
  }

  get current(): SideTab | null {
    return this.tab;
  }

  /** Show a tab; null closes the panel. `say` false: as it was kept. */
  show(tab: SideTab | null, say = true): void {
    this.tab = tab;
    this.el.hidden = tab === null;
    for (const [id, b] of this.tabs) {
      const on = id === tab;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on || (tab === null && id === "outline") ? 0 : -1;
      this.panes.get(id)!.hidden = !on;
    }
    if (tab) this.fill(tab);
    if (say) this.host.chosen(tab);
  }

  /** Another document in front, or none: every tab starts over. */
  reset(): void {
    this.thumbs?.disconnect();
    this.thumbs = null;
    this.built.clear();
    this.hits = null;
    for (const p of this.panes.values()) p.replaceChildren();
    if (this.tab) this.fill(this.tab);
  }

  setMarks(marks: Marks): void {
    this.marks = marks;
    this.built.delete("marks");
    if (this.tab === "marks") this.fill("marks");
  }

  /** The results of the search in the bar; null: no search. */
  setHits(hits: { list: Hit[]; more: boolean } | null): void {
    this.hits = hits;
    this.built.delete("hits");
    if (this.tab === "hits") this.fill("hits");
  }

  /** The page in front changed. */
  pageChanged(): void {
    if (this.tab === "pages") this.paintPage(true);
  }

  private fill(tab: SideTab): void {
    const doc = this.host.doc();
    if (!doc || (this.built.has(tab) && this.built.get(tab) === doc)) {
      if (doc && tab === "pages") this.paintPage(true);
      return;
    }
    this.built.set(tab, doc);
    const pane = this.panes.get(tab)!;
    if (tab === "outline") void this.fillOutline(pane, doc);
    else if (tab === "pages") void this.fillPages(pane, doc);
    else if (tab === "marks") this.fillMarks(pane);
    else this.fillHits(pane);
  }

  private hint(pane: HTMLElement, text: string): void {
    pane.replaceChildren(h("p", "pdf-side-hint", text));
  }

  // ---- The contents ------------------------------------------------------

  private async fillOutline(pane: HTMLElement, doc: PDFDocumentProxy): Promise<void> {
    const items = await doc.getOutline().catch(() => null);
    if (this.host.doc() !== doc) return;
    if (!items || items.length === 0) return this.hint(pane, this.host.words.noOutline);
    // A single root (the book's title) opens on its chapters.
    pane.replaceChildren(this.outlineList(items, items.length === 1));
  }

  private outlineList(items: OutlineItem[], open: boolean): HTMLElement {
    const list = h("ul", "pdf-outline");
    for (const item of items) {
      const li = h("li");
      const row = h("div", "pdf-outline-row");
      const title = item.title.replace(/\s+/g, " ").trim() || "—";
      const go = h("button", "pdf-outline-item", title);
      go.type = "button";
      go.title = title;
      if (item.bold) go.style.fontWeight = "600";
      if (item.italic) go.style.fontStyle = "italic";
      go.addEventListener("click", () => {
        if (item.url) this.host.openUrl(item.url);
        else if (item.dest) this.host.goToDest(item.dest as string | unknown[]);
      });
      const kids = (item.items ?? []) as OutlineItem[];
      if (kids.length > 0) {
        const fold = h("button", "ghost iconic pdf-outline-fold");
        fold.type = "button";
        fold.setAttribute("aria-label", this.host.words.unfold(title));
        fold.append(icon("chevronRight"));
        // Its children are built when first opened: a rulebook's contents
        // run to thousands of lines.
        let below: HTMLElement | null = null;
        const set = (on: boolean) => {
          fold.setAttribute("aria-expanded", String(on));
          if (on && !below) li.append((below = this.outlineList(kids, false)));
          if (below) below.hidden = !on;
        };
        fold.addEventListener("click", () => set(fold.getAttribute("aria-expanded") !== "true"));
        row.append(fold, go);
        li.append(row);
        set(open);
      } else {
        row.append(h("span", "pdf-outline-fold"), go);
        li.append(row);
      }
      list.append(li);
    }
    return list;
  }

  // ---- The pages in small --------------------------------------------------

  private async fillPages(pane: HTMLElement, doc: PDFDocumentProxy): Promise<void> {
    const first = await doc.getPage(1).catch(() => null);
    if (!first || this.host.doc() !== doc) return;
    const size = first.getViewport({ scale: 1 });
    const list = h("div", "pdf-thumbs");
    for (let n = 1; n <= doc.numPages; n++) {
      const b = h("button", "pdf-thumb");
      b.type = "button";
      b.dataset["page"] = String(n);
      const label = this.host.label(n);
      b.setAttribute("aria-label", label);
      const box = h("span", "pdf-thumb-page");
      box.style.aspectRatio = `${size.width} / ${size.height}`;
      b.append(box, h("span", "pdf-thumb-label", label));
      b.addEventListener("click", () => this.host.goToPage(n));
      list.append(b);
    }
    pane.replaceChildren(list);
    // Only what is near the panel's view is drawn, and it is let go once
    // far: the pages of a long book never sit in memory together.
    this.thumbs?.disconnect();
    this.thumbs = new IntersectionObserver(
      (seen) => {
        for (const s of seen) {
          const b = s.target as HTMLElement;
          if (s.isIntersecting) {
            b.dataset["near"] = "1";
            this.queue = this.queue.then(() => this.drawThumb(b, doc)).catch(() => undefined);
          } else {
            delete b.dataset["near"];
            b.querySelector("canvas")?.remove();
          }
        }
      },
      { root: this.body, rootMargin: "400px 0px" },
    );
    for (const b of list.children) this.thumbs.observe(b);
    this.paintPage(true);
  }

  private async drawThumb(b: HTMLElement, doc: PDFDocumentProxy): Promise<void> {
    const box = b.querySelector<HTMLElement>(".pdf-thumb-page");
    if (!box || !b.dataset["near"] || box.firstChild || !b.isConnected || this.host.doc() !== doc) return;
    const page = await doc.getPage(Number(b.dataset["page"]));
    const natural = page.getViewport({ scale: 1 });
    box.style.aspectRatio = `${natural.width} / ${natural.height}`;
    const viewport = page.getViewport({ scale: (THUMB * Math.min(2, window.devicePixelRatio || 1)) / natural.width });
    const canvas = h("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    if (b.dataset["near"] && this.host.doc() === doc) box.replaceChildren(canvas);
  }

  private paintPage(follow: boolean): void {
    const pane = this.panes.get("pages")!;
    const now = String(this.host.page());
    pane.querySelector('[aria-current="page"]')?.removeAttribute("aria-current");
    const b = pane.querySelector<HTMLElement>(`.pdf-thumb[data-page="${now}"]`);
    b?.setAttribute("aria-current", "page");
    if (!follow || !b) return;
    // Only the panel scrolls, and only when the page left its view.
    const [box, view] = [b.getBoundingClientRect(), this.body.getBoundingClientRect()];
    if (box.top < view.top) this.body.scrollTop -= view.top - box.top + 8;
    else if (box.bottom > view.bottom) this.body.scrollTop += box.bottom - view.bottom + 8;
  }

  // ---- The marks -----------------------------------------------------------

  private fillMarks(pane: HTMLElement): void {
    const w = this.host.words;
    const { passages, bookmarks } = this.marks;
    if (passages.length === 0 && bookmarks.length === 0) return this.hint(pane, w.noMarks);
    const open = h("button", "ghost pdf-notes-open");
    open.type = "button";
    open.append(icon("note"), h("span", "", w.openNotes));
    open.addEventListener("click", () => this.host.openNotes());
    const list = h("ul", "pdf-marks");
    const rows = [
      ...bookmarks.map((b) => ({ page: b.page, order: -1, el: this.markRow(b.page, "", null) })),
      ...passages.map((p) => ({ page: p.page, order: p.s[0], el: this.markRow(p.page, p.text, p) })),
    ].sort((a, b) => a.page - b.page || a.order - b.order);
    for (const r of rows) list.append(r.el);
    pane.replaceChildren(open, list);
  }

  private markRow(page: number, text: string, p: Passage | null): HTMLElement {
    const w = this.host.words;
    const li = h("li", "pdf-mark");
    const b = h("button", "pdf-mark-go");
    b.type = "button";
    const sign = h("span", "pdf-mark-sign");
    if (p) {
      sign.dataset["color"] = COLORS.includes(p.color) ? p.color : "yellow";
      sign.append(h("span", "sr-only", w.colours[p.color]));
    } else sign.append(icon("bookmark"));
    const words = h("span", "pdf-mark-words");
    words.append(h("span", "pdf-mark-page", this.host.label(page)));
    if (text) words.append(h("span", "pdf-mark-text", text));
    b.append(sign, words);
    b.addEventListener("click", () => (p ? this.host.goToPassage(p) : this.host.goToPage(page)));
    li.append(b);
    if (p) {
      const more = h("button", "ghost iconic pdf-mark-more");
      more.type = "button";
      more.append(icon("more"));
      more.setAttribute("aria-label", w.marks);
      more.title = w.marks;
      more.addEventListener("click", () => {
        const r = more.getBoundingClientRect();
        this.host.passageMenu(p, r.left, r.bottom);
      });
      li.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.host.passageMenu(p, e.clientX, e.clientY);
      });
      li.append(more);
    }
    return li;
  }

  // ---- The search's results --------------------------------------------------

  private fillHits(pane: HTMLElement): void {
    const w = this.host.words;
    if (!this.hits || this.hits.list.length === 0) return this.hint(pane, w.noSearch);
    const list = h("ul", "pdf-hits");
    for (const hit of this.hits.list) {
      const li = h("li");
      const b = h("button", "pdf-hit");
      b.type = "button";
      const line = h("span", "pdf-hit-line");
      line.append(hit.before, h("mark", "", hit.hit), hit.after);
      b.append(h("span", "pdf-mark-page", this.host.label(hit.page)), line);
      b.addEventListener("click", () => this.host.goToHit(hit));
      li.append(b);
      list.append(li);
    }
    pane.replaceChildren(list);
    if (this.hits.more) pane.append(h("p", "pdf-side-hint", w.hitsMore(this.hits.list.length)));
  }

  destroy(): void {
    this.thumbs?.disconnect();
    this.thumbs = null;
  }
}
