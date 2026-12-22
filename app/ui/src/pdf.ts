// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A PDF reader on pdf.js's own viewer components: pages, text layer,
// zoom, find. Ours around it: the bar, the side panel (pdfread/side.ts), a
// link to a page or to a selected passage (`#page=N&selection=a,b,c,d`, as
// Obsidian writes it), the marks kept in the companion note painted on the
// page (pdfread/paint.ts), and the place each PDF was left at
// (pdfread/place.ts). The bytes come through the core's `verso://` protocol
// like any file, a piece at a time (pdfread/source.ts). A PDF inside a note,
// a board or a preview is the same reader without what belongs to a tab of
// its own (`PdfOptions.full`).

import { GlobalWorkerOptions, PasswordResponses, getDocument, type PDFDocumentLoadingTask, type PDFDocumentProxy } from "pdfjs-dist";
import { EventBus, PDFFindController, type PDFHistory, PDFLinkService, PDFViewer, ScrollMode, SpreadMode } from "pdfjs-dist/web/pdf_viewer.mjs";
import { clampPage } from "./pdfSpec";
import { type IconName, icon } from "./icons";
import type { MenuItem } from "./menu";
import { danger } from "./menuDanger";
import { COLORS, type Color, type Marks, type Passage, type Selected, asColor, passageFragment } from "./pdfread/marks";
import { boxOf, offsetIn, paintPage, passageAt, spansOf, unpaint } from "./pdfread/paint";
import { type Place, type SideTab, type Tone, loadLook, saveLook } from "./pdfread/place";
import { type Hit, PdfSide } from "./pdfread/side";
import { type PageText, around, pageText } from "./pdfread/snippet";
import { openSource } from "./pdfread/source";
import type { PdfWords } from "./pdfread/words";
import { note } from "./report";
import { asset, fromRoot } from "./version";

GlobalWorkerOptions.workerSrc = new URL(asset("pdf.worker.min.mjs"), document.baseURI).href;

// WebKit has no async iteration over ReadableStream, which pdf.js uses to
// read a page's text. The same loop, spelled out.
type AsyncIterableStream = ReadableStream & { [Symbol.asyncIterator]?: unknown; values?: unknown };
const proto = ReadableStream.prototype as AsyncIterableStream;
if (!proto[Symbol.asyncIterator]) {
  const iterate = async function* (this: ReadableStream) {
    const reader = this.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  };
  Object.defineProperty(proto, Symbol.asyncIterator, { value: iterate, writable: true, configurable: true });
  if (!proto.values) Object.defineProperty(proto, "values", { value: iterate, writable: true, configurable: true });
}

export type PdfStrings = {
  page: string;
  prevPage: string;
  nextPage: string;
  of: string;
  zoomIn: string;
  zoomOut: string;
  fitWidth: string;
  fitPage: string;
  spreadSingle: string;
  spreadOdd: string;
  spreadEven: string;
  search: string;
  noHits: string;
  hits: (n: number, current: number) => string;
  copyPageLink: string;
  quoteSelection: string;
  selectFirst: string;
  /** The PDF could not be read; pdf.js's or the HTTP status's own text
   *  follows as the detail. */
  loadFailed: string;
  words: PdfWords;
};

export type PdfOptions = {
  strings: PdfStrings;
  onCopyLink: (fragment: string) => void;
  onQuote: (fragment: string, page: number, text: string) => void;
  onStatus: (message: string) => void;
  /** `label`: the page's printed number, when the PDF has them. */
  onPage: (page: number, total: number, label: string) => void;
  menu: (x: number, y: number, items: MenuItem[], title?: string) => void;
  /** A web address in the PDF's contents: opened outside, never here. */
  openUrl: (url: string) => void;
  /** What a PDF in a tab of its own has and one drawn inside something else
   *  has not: the side panel, its place kept, and the marks. */
  full?: {
    place: () => Place | null;
    keep: (place: Place) => void;
    mark: (passage: { page: number; s: Selected; color: Color; text: string }) => void;
    recolor: (p: Passage, color: Color) => void;
    unmark: (p: Passage) => void;
    showMark: (p: Passage | null) => void;
    /** `title`: the page's printed number. */
    bookmark: (page: number, title: string, on: boolean) => void;
    focusMode: () => void;
  };
};

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

type Spot = { page: number; left: number; top: number };
type Picked = { page: number; s: Selected; text: string };
type Fit = "page-width" | "page-fit";

const ZOOMS = [50, 75, 100, 125, 150, 200, 300, 400];
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 6;
/** The most results listed in the side panel. */
const MAX_HITS = 500;
/** Up to this width the bar is one row (css/pdf.css has the same number):
 *  what it leaves out is in the view menu. */
const NARROW = 620;
/** Letters shown around a result. */
const AROUND = 40;

/** The readers open in the window: a page's colours are the reader's, so a
 *  change shows in all of them. */
const readers = new Set<PdfView>();

export class PdfView {
  readonly el = h("div", "pdf");
  readonly bar = h("div", "pdf-bar");
  readonly body = h("div", "pdf-body");
  readonly container = h("div", "pdf-scroll");
  readonly pageInput = h("input", "pdf-page");
  readonly total = h("span", "pdf-total");
  readonly searchInput = h("input", "pdf-search");
  readonly searchInfo = h("span", "pdf-search-info");
  private readonly zoomLabel = h("button", "ghost pdf-zoom-now");
  private readonly backBtn: HTMLButtonElement;
  private readonly sideBtn: HTMLButtonElement | null = null;
  private readonly hitsBtn: HTMLButtonElement | null = null;
  private readonly markPage: HTMLButtonElement | null = null;
  private readonly side: PdfSide | null = null;
  private readonly findBtn: HTMLButtonElement;
  private readonly pick = h("div", "pdf-pick");
  private readonly message = h("div", "pdf-message");
  private readonly eventBus = new EventBus();
  private readonly linkService: PDFLinkService;
  private readonly findController: PDFFindController;
  private readonly viewer: PDFViewer;
  private readonly ends = new AbortController();
  private stop: AbortController | null = null;
  private task: PDFDocumentLoadingTask | null = null;
  private doc: PDFDocumentProxy | null = null;
  private token = 0;
  /** Says the current document is being torn down (see `quietOnTeardown`). */
  private markGone: (() => void) | null = null;
  private marks: Marks = { passages: [], bookmarks: [] };
  private labels: string[] | null = null;
  private url = "";
  private pendingPage = 1;
  /** Where the PDF was left: taken once, when its pages are first laid out. */
  private start: Place | null = null;
  private fitMode: Fit | null = "page-width";
  private spot: Spot | null = null;
  private keepTimer = 0;
  private readonly backs: Spot[] = [];
  private readonly forwards: Spot[] = [];
  private picked: Picked | null = null;
  private pickTimer = 0;
  private pressing = false;
  /** A passage asked for on a page not drawn yet. */
  private awaited: Passage | null = null;
  private sought = "";
  private matchCase = false;
  private wholeWord = false;
  private findTimer = 0;
  private hitsTimer = 0;
  private gathering = 0;
  private readonly texts = new Map<number, PageText>();

  constructor(private readonly opts: PdfOptions) {
    const s = opts.strings;
    const w = s.words;
    const full = opts.full;
    const btn = (ic: string, title: string, run: () => void) => {
      const b = h("button", "ghost iconic");
      b.type = "button";
      b.title = title;
      b.append(icon(ic, title));
      // The click must not steal the selection the action is about.
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", run);
      return b;
    };
    this.backBtn = btn("arrowLeft", w.backPlain, () => this.goBack());
    this.backBtn.classList.add("pdf-back");
    this.backBtn.hidden = true;
    this.pageInput.type = "text";
    this.pageInput.autocomplete = "off";
    this.pageInput.setAttribute("aria-label", s.page);
    this.pageInput.addEventListener("focus", () => this.pageInput.select());
    this.pageInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") this.goToTyped(this.pageInput.value);
      else if (e.key === "Escape") {
        this.setCurrent(this.page);
        this.container.focus();
      }
    });
    const pages = h("span", "pdf-pages");
    if (full) {
      this.sideBtn = btn("sidebar", w.side, () => this.toggleSide());
      this.sideBtn.setAttribute("aria-pressed", "false");
      pages.append(this.sideBtn);
    }
    pages.append(this.backBtn, btn("chevronUp", s.prevPage, () => this.step(-1)), this.pageInput, this.total, btn("chevronDown", s.nextPage, () => this.step(1)));
    const zoom = h("span", "pdf-zoom");
    this.zoomLabel.type = "button";
    this.zoomLabel.title = w.zoomMenu;
    this.zoomLabel.setAttribute("aria-haspopup", "menu");
    this.zoomLabel.textContent = "100%";
    this.zoomLabel.addEventListener("click", () => this.zoomMenu());
    const view = btn("reading", w.view, () => this.viewMenu(view));
    view.setAttribute("aria-haspopup", "menu");
    zoom.append(btn("zoomOut", `${s.zoomOut} (−)`, () => this.zoom(1 / 1.2)), this.zoomLabel, btn("zoomIn", `${s.zoomIn} (+)`, () => this.zoom(1.2)), view);
    this.searchInput.type = "search";
    this.searchInput.placeholder = s.search;
    this.searchInput.setAttribute("aria-label", s.search);
    this.searchInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") this.find(this.searchInput.value, e.shiftKey);
      else if (e.key === "Escape") {
        this.container.focus();
        this.showFind(false);
      }
    });
    this.searchInput.addEventListener("input", () => {
      window.clearTimeout(this.findTimer);
      const typed = this.searchInput.value;
      if (typed.trim() === "") return this.find("", false);
      // As it is typed, once there is a word to look for.
      if (typed.trim().length >= 2) this.findTimer = window.setTimeout(() => this.find(typed, false), 350);
    });
    // "3 of 10", "Nothing found": announced as they change.
    this.searchInfo.setAttribute("role", "status");
    const toggle = (text: string, title: string, set: (on: boolean) => void) => {
      const b = h("button", "ghost pdf-find-option", text);
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(on));
        set(on);
        // Another search of the same words: pdf.js starts over for any type
        // but "again".
        this.setHits(null);
        this.find(this.searchInput.value, false, "optionchange");
      });
      return b;
    };
    const find = h("span", "pdf-find");
    find.append(
      icon("search"),
      this.searchInput,
      toggle("Aa", w.matchCase, (on) => (this.matchCase = on)),
      toggle("ab|", w.wholeWord, (on) => (this.wholeWord = on)),
      btn("chevronUp", w.findPrevious, () => this.find(this.searchInput.value, true)),
      btn("chevronDown", w.findNext, () => this.find(this.searchInput.value, false)),
      this.searchInfo,
    );
    // In a narrow reader the search is a button, and a row of its own once
    // pressed.
    const open = btn("search", w.openSearch, () => this.showFind(!this.el.classList.contains("finding")));
    open.classList.add("pdf-find-open");
    open.setAttribute("aria-expanded", "false");
    this.findBtn = open;
    const acts = h("span", "pdf-acts");
    if (full) {
      this.hitsBtn = btn("list", w.hits, () => this.side?.show(this.side.current === "hits" ? null : "hits"));
      this.hitsBtn.hidden = true;
      find.append(this.hitsBtn);
      this.markPage = btn("bookmark", w.bookmarkAdd, () => this.toggleBookmark());
      this.markPage.setAttribute("aria-pressed", "false");
      acts.append(this.markPage, btn("highlight", w.mark, () => this.mark(asColor(loadLook().color))));
    }
    acts.append(btn("link", s.copyPageLink, () => opts.onCopyLink(this.fragment())), btn("quote", s.quoteSelection, () => this.quote()));
    this.bar.append(pages, zoom, open, find, acts);
    // The pages: a region named after the file (by the caller), in the
    // Tab order, so that the arrows and Page Down scroll them.
    this.container.tabIndex = 0;
    this.container.setAttribute("role", "region");
    this.container.append(h("div", "pdfViewer"));
    this.message.hidden = true;
    const stage = h("div", "pdf-stage");
    stage.append(this.container, this.message);
    if (full) {
      this.side = this.buildSide();
      this.body.append(this.side.el);
      this.buildPick();
      stage.append(this.pick);
    }
    this.body.append(stage);
    this.container.addEventListener("keydown", (e) => this.keys(e));
    this.container.addEventListener("click", (e) => this.clicked(e));
    this.wheel();
    this.pinch();
    this.el.append(this.bar, this.body);
    this.paintTone();
    readers.add(this);

    this.linkService = new PDFLinkService({ eventBus: this.eventBus });
    // A web address never takes the window away: the window's own guard of
    // links (main.ts) opens it outside. A PDF can hold any address, so the
    // engine opens none.
    this.linkService.addLinkAttributes = (link, url) => {
      link.href = url;
      link.title = url;
      link.rel = "noopener noreferrer nofollow";
      link.onclick = (e) => e.preventDefault();
    };
    // The steps back from a followed link are this reader's own: pdf.js's
    // history is the browser's, which is the window's.
    this.linkService.setHistory({
      pushCurrentPosition: () => this.remember(),
      push: () => {},
      pushPage: () => {},
      back: () => this.goBack(),
      forward: () => this.goForward(),
    } as unknown as PDFHistory);
    // pdf.js's own gives the focus to the page's text once it is drawn,
    // which pulls back a reader who has left the page by then, and takes the
    // zoom a link was made at.
    this.linkService.goToDestination = (dest) => this.goToDest(dest);
    this.findController = new PDFFindController({ eventBus: this.eventBus, linkService: this.linkService });
    this.viewer = new PDFViewer({
      container: this.container,
      eventBus: this.eventBus,
      linkService: this.linkService,
      findController: this.findController,
      textLayerMode: 1,
      removePageBorders: true,
    });
    this.linkService.setViewer(this.viewer);
    this.eventBus.on("pagesinit", () => {
      this.pagesReady = true;
      this.laidOut = false;
      this.fitWidth = -1;
      this.layOut();
    });
    this.eventBus.on("pagechanging", (e: { pageNumber: number }) => this.setCurrent(e.pageNumber));
    this.eventBus.on("scalechanging", (e: { scale: number }) => {
      this.zoomLabel.textContent = `${Math.round(e.scale * 100)}%`;
      this.hidePick();
    });
    this.eventBus.on("updateviewarea", (e: { location?: { pageNumber: number; left: number; top: number } }) => {
      if (!this.laidOut || !e.location) return;
      this.spot = { page: e.location.pageNumber, left: e.location.left, top: e.location.top };
      this.keepSoon();
    });
    this.eventBus.on("textlayerrendered", (e: { pageNumber: number }) => {
      this.paintPassages(e.pageNumber);
      if (this.awaited?.page === e.pageNumber) this.showPassage(this.awaited);
    });
    // The search splits a page's text where it lights it.
    this.eventBus.on("updatetextlayermatches", (e: { pageIndex: number }) => {
      if (this.marks.passages.length > 0) window.requestAnimationFrame(() => (e.pageIndex < 0 ? this.paintAll() : this.paintPassages(e.pageIndex + 1)));
    });
    this.eventBus.on("updatefindmatchescount", (e: { matchesCount: { current: number; total: number } }) => {
      this.searchInfo.textContent = e.matchesCount.total === 0 ? s.noHits : s.hits(e.matchesCount.total, e.matchesCount.current);
      this.gatherSoon();
    });
    this.eventBus.on("updatefindcontrolstate", (e: { matchesCount: { current: number; total: number }; state: number }) => {
      // state 1 = not found, 3 = pending
      if (e.state === 1) this.searchInfo.textContent = s.noHits;
      else if (e.state !== 3) this.searchInfo.textContent = e.matchesCount.total === 0 ? "" : s.hits(e.matchesCount.total, e.matchesCount.current);
      if (e.state !== 3) this.gatherSoon();
    });
    // Fitted again when the width changes, a frame later: scaling inside
    // the observer resizes what it observes (a loop WebKit reports).
    new ResizeObserver(() => {
      window.cancelAnimationFrame(this.fitFrame);
      this.fitFrame = window.requestAnimationFrame(() => this.layOut());
    }).observe(this.container);
    const look = loadLook();
    if (this.side && look.side && look.side !== "hits") this.side.show(look.side, false);
    this.paintSideBtn();
  }

  private laidOut = false;
  /** pdf.js has the document's pages (`pagesinit`): before that it has
   *  none, and any page number is "not a valid page" (console error). */
  private pagesReady = false;
  private fitWidth = -1;
  private fitFrame = 0;
  /** Whether the reader is on screen: pdf.js scrolls to a page when it
   *  scales, and cannot scroll what is not shown (a tab in the background,
   *  an embed off screen) — it says so in the console. */
  private shown(): boolean {
    return this.container.offsetParent !== null && this.container.clientWidth > 0;
  }
  /** The first fit and page once shown, and a fit again when the width
   *  changed. */
  private layOut(): void {
    if (!this.doc || !this.pagesReady || !this.shown()) return;
    const width = this.container.clientWidth;
    if (!this.laidOut) {
      const start = this.start;
      this.start = null;
      this.fitWidth = width;
      if (start) {
        // As it was left: the layout first, since the zoom is counted in it.
        this.fitMode = start.zoom === "page-width" || start.zoom === "page-fit" ? start.zoom : null;
        if (start.rotation) this.viewer.pagesRotation = start.rotation;
        if (start.scroll) this.viewer.scrollMode = start.scroll;
        if (start.spread) this.viewer.spreadMode = start.spread;
      }
      this.viewer.currentScaleValue = this.fitMode ?? start?.zoom ?? "page-width";
      const page = clampPage(this.pendingPage, this.viewer.pagesCount || this.doc.numPages);
      if (start && start.page === page && start.top !== undefined) this.goToSpot({ page, left: start.left ?? 0, top: start.top });
      else if (page > 1) this.viewer.currentPageNumber = page;
      this.laidOut = true;
      this.setCurrent(this.viewer.currentPageNumber);
      return;
    }
    if (this.fitMode && width !== this.fitWidth) {
      this.fitWidth = width;
      this.viewer.currentScaleValue = this.fitMode;
    }
  }

  /** `page`: the page a link names; none, and a PDF in its own tab opens
   *  where it was left. */
  async load(url: string, page?: number): Promise<void> {
    const token = ++this.token;
    this.keepNow();
    this.destroyDoc();
    this.url = url;
    this.start = this.opts.full?.place() ?? null;
    this.pendingPage = page ?? this.start?.page ?? 1;
    const stop = new AbortController();
    this.stop = stop;
    try {
      const source = await openSource(url, stop, (why) => {
        if (token === this.token) this.broke(why);
      });
      if (token !== this.token) return;
      const task = getDocument({ ...source, cMapUrl: fromRoot("cmaps/"), cMapPacked: true, standardFontDataUrl: fromRoot("standard_fonts/") });
      this.task = task;
      task.onPassword = (answer: (password: string) => void, reason: number) => {
        if (token === this.token) this.askPassword(answer, reason === PasswordResponses.INCORRECT_PASSWORD);
      };
      const doc = await task.promise;
      if (token !== this.token) return void task.destroy();
      this.doc = doc;
      this.say(null);
      this.markGone = quietOnTeardown(doc);
      this.total.textContent = `${this.opts.strings.of} ${doc.numPages}`;
      this.viewer.setDocument(doc);
      this.linkService.setDocument(doc, null);
      this.side?.reset();
      await this.readLabels(doc);
    } catch (e) {
      if (token !== this.token) return;
      const said = e instanceof Error ? e.message : String(e);
      // Told to the user and written down: the viewer answers for its
      // own exception, and the log keeps it (`report.ts`).
      note("ERROR", `pdf: ${said}`);
      const words = `${this.opts.strings.loadFailed} (${said})`;
      this.opts.onStatus(words);
      this.say([h("p", "", words)]);
    }
  }

  /** The page numbers as printed ("xii", "45"), when they are not just the
   *  pages counted from the first. */
  private async readLabels(doc: PDFDocumentProxy): Promise<void> {
    const labels = await doc.getPageLabels().catch(() => null);
    if (this.doc !== doc || !labels || labels.length !== doc.numPages || labels.every((l, i) => l === String(i + 1) || l === "")) return;
    this.labels = labels;
    this.viewer.setPageLabels(labels);
    this.setCurrent(this.page);
    this.side?.reset();
  }

  private label(page: number): string {
    return this.labels?.[page - 1] || String(page);
  }

  /** Words over the pages in place of the document; null takes them off. */
  private say(parts: HTMLElement[] | null): void {
    this.message.hidden = parts === null;
    this.message.replaceChildren(...(parts ?? []));
  }

  /** A piece of the file did not come once it was open. */
  private broke(why: string): void {
    const w = this.opts.strings.words;
    const changed = why === "changed";
    if (!changed) note("ERROR", `pdf: a piece of the file did not come: ${why}`);
    const again = h("button", "ghost", w.reload);
    again.type = "button";
    again.addEventListener("click", () => void this.load(this.url));
    this.say([h("p", "", changed ? w.changed : `${this.opts.strings.loadFailed} (${why})`), again]);
  }

  private askPassword(answer: (password: string) => void, wrong: boolean): void {
    const w = this.opts.strings.words;
    const form = h("form", "pdf-lock");
    const field = h("input");
    field.type = "password";
    field.autocomplete = "off";
    field.setAttribute("aria-label", w.password);
    field.placeholder = w.password;
    field.addEventListener("keydown", (e) => e.stopPropagation());
    const go = h("button", "save", w.unlock);
    go.type = "submit";
    const why = h("p", "", wrong ? w.wrongPassword : w.locked);
    why.setAttribute("role", "status");
    form.append(icon("lock"), why, field, go);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (field.value === "") return;
      go.disabled = true;
      answer(field.value);
    });
    this.say([form]);
    // Only where the person already is: an embed below the text they read
    // does not pull the keyboard to it.
    if (wrong || (this.opts.full && this.shown())) field.focus();
  }

  // ---- Where the PDF is ----------------------------------------------------

  private keepSoon(): void {
    if (!this.opts.full) return;
    window.clearTimeout(this.keepTimer);
    this.keepTimer = window.setTimeout(() => this.keepNow(), 400);
  }
  private keepNow(): void {
    window.clearTimeout(this.keepTimer);
    if (!this.opts.full || !this.doc || !this.laidOut || !this.spot) return;
    this.opts.full.keep({
      ...this.spot,
      zoom: this.fitMode ?? String(Math.round(this.viewer.currentScale * 1000) / 1000),
      spread: this.viewer.spreadMode,
      scroll: this.viewer.scrollMode,
      rotation: this.viewer.pagesRotation,
    });
  }

  get page(): number {
    return this.pagesReady ? this.viewer.currentPageNumber || 1 : 1;
  }

  private setCurrent(n: number): void {
    const total = this.doc?.numPages ?? 0;
    const label = this.label(n);
    this.pageInput.value = label;
    this.total.textContent = total === 0 ? "" : this.labels ? this.opts.strings.words.pageOf(n, total) : `${this.opts.strings.of} ${total}`;
    this.opts.onPage(n, total, label);
    this.side?.pageChanged();
    this.paintBookmark();
  }

  private goToTyped(typed: string): void {
    const text = typed.trim();
    const at = this.labels ? this.labels.findIndex((l) => l.toLowerCase() === text.toLowerCase()) : -1;
    const n = at >= 0 ? at + 1 : Number(text);
    if (text === "" || !Number.isFinite(n)) return this.setCurrent(this.page);
    this.jump(n);
    this.setCurrent(this.page);
  }

  /** To a page, leaving a way back to where the reader was. */
  jump(n: number): void {
    if (this.doc && clampPage(n, this.doc.numPages) !== this.page) this.remember();
    this.goTo(n);
  }

  /** The same, at a passage of the page when it is one of the marks. */
  jumpTo(page: number, s: Selected | null): void {
    const p = s && this.marks.passages.find((x) => x.page === page && x.s.every((n, i) => n === s[i]));
    if (!p || !this.doc) return this.jump(page);
    this.remember();
    this.goToPassage(p);
  }

  private step(by: -1 | 1): void {
    if (!this.doc || !this.laidOut) return;
    if (by < 0) this.viewer.previousPage();
    else this.viewer.nextPage();
  }

  goTo(n: number): void {
    // Not shown yet: the page is where it opens once it is.
    if (!this.doc || !this.laidOut || !this.pagesReady) this.pendingPage = Math.max(1, Math.round(n) || 1);
    else this.viewer.currentPageNumber = clampPage(n, this.doc.numPages);
  }

  private goToSpot(s: Spot): void {
    this.viewer.scrollPageIntoView({ pageNumber: s.page, destArray: [null, { name: "XYZ" }, s.left, s.top, null], allowNegativeOffset: true });
  }

  /** Where a link of the document, or a line of its contents, points. */
  private async goToDest(dest: unknown): Promise<void> {
    const doc = this.doc;
    if (!doc) return;
    const to: unknown = typeof dest === "string" ? await doc.getDestination(dest) : await dest;
    if (!Array.isArray(to)) return;
    const at: unknown = to[0];
    // A page by its reference in the file, or by its number from 0.
    const index = typeof at === "number" ? at : at && typeof at === "object" ? await doc.getPageIndex(at as Parameters<typeof doc.getPageIndex>[0]).catch(() => -1) : -1;
    if (this.doc !== doc || !this.laidOut || index < 0 || index >= doc.numPages) return;
    this.remember();
    this.viewer.scrollPageIntoView({ pageNumber: index + 1, destArray: to, ignoreDestinationZoom: true });
    this.container.focus({ preventScroll: true });
  }

  /** Where the reader is this instant: pdf.js tells of a scroll a frame
   *  later, and a step asked right after another starts from the first. */
  private here(): Spot | null {
    if (this.doc && this.laidOut && this.shown()) this.viewer.update();
    return this.spot;
  }

  /** Here is a place to come back to: a link, the contents, a result or a
   *  typed page is about to take the reader away. */
  private remember(): void {
    const here = this.here();
    if (!here) return;
    const last = this.backs.at(-1);
    if (!last || last.page !== here.page || Math.abs(last.top - here.top) > 2) this.backs.push(here);
    if (this.backs.length > 50) this.backs.shift();
    this.forwards.length = 0;
    this.paintBack();
  }
  private goBack(): void {
    const to = this.backs.pop();
    if (!to) return;
    const from = this.here();
    if (from) this.forwards.push(from);
    this.goToSpot(to);
    this.paintBack();
  }
  private goForward(): void {
    const to = this.forwards.pop();
    if (!to) return;
    const from = this.here();
    if (from) this.backs.push(from);
    this.goToSpot(to);
    this.paintBack();
  }
  private paintBack(): void {
    const w = this.opts.strings.words;
    const to = this.backs.at(-1);
    // The button goes while the keyboard is on it: the pages take it.
    if (!to && document.activeElement === this.backBtn) this.container.focus();
    this.backBtn.hidden = !to;
    const said = to ? w.back(this.label(to.page)) : w.backPlain;
    this.backBtn.title = said;
    this.backBtn.setAttribute("aria-label", said);
  }

  // ---- Zoom and layout -------------------------------------------------------

  /** Two fingers on the pages zoom them, not the whole window (ADR 0076
   *  item 10): the page's own pinch is kept everywhere else, for WCAG
   *  1.4.4; one finger still scrolls (`touch-action` in css/screen.css,
   *  which leaves the browser no pinch of its own here). Touch events, not
   *  pointer events: a browser that starts scrolling takes the pointers
   *  back, and the touches still come. The scale follows the distance
   *  between the fingers, set once a frame. */
  private pinch(): void {
    let start: { d: number; scale: number } | null = null;
    let frame = 0;
    const spread = (e: TouchEvent): number => {
      const [a, b] = [e.touches[0], e.touches[1]];
      return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
    };
    const c = this.container;
    c.addEventListener("touchstart", (e) => {
      start = e.touches.length === 2 && this.doc ? { d: spread(e), scale: this.viewer.currentScale } : null;
    }, { passive: true });
    c.addEventListener("touchmove", (e) => {
      if (!start || start.d === 0 || e.touches.length !== 2 || frame) return;
      const d = spread(e);
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      const at: [number, number] = [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (start) this.scaleTo((start.scale * d) / start.d, at);
      });
    }, { passive: true });
    c.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) start = null;
    }, { passive: true });
  }

  /** A trackpad's pinch (which comes as Ctrl and the wheel) and Ctrl or ⌘
   *  with a wheel zoom at the pointer, drawn again once the hand rests. */
  private wheel(): void {
    let frame = 0;
    let factor = 1;
    this.container.addEventListener(
      "wheel",
      (e) => {
        if (!(e.ctrlKey || e.metaKey) || !this.doc) return;
        e.preventDefault();
        // A notch of a wheel is a hundred pixels or three lines; a pinch
        // sends a few pixels at a time.
        const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        factor *= Math.exp(-Math.max(-60, Math.min(60, px)) * (Math.abs(px) < 20 ? 0.01 : 0.003));
        const at: [number, number] = [e.clientX, e.clientY];
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          const f = factor;
          factor = 1;
          this.scaleTo(this.viewer.currentScale * f, at);
        });
      },
      { passive: false },
    );
  }

  /** `at`: the point of the window that stays under the pointer. */
  private scaleTo(scale: number, at?: [number, number]): void {
    if (!this.doc || !this.laidOut) return;
    this.fitMode = null;
    const to = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, scale));
    // pdf.js rounds a step to a hundredth: a smaller one would be lost.
    if (at) this.viewer.updateScale({ scaleFactor: to / this.viewer.currentScale, drawingDelay: 300, origin: at });
    else this.viewer.currentScale = to;
    this.keepSoon();
  }

  private zoom(factor: number): void {
    this.scaleTo(this.viewer.currentScale * factor);
  }

  private fit(mode: Fit): void {
    this.fitMode = mode;
    if (this.doc && this.laidOut && this.shown()) this.viewer.currentScaleValue = mode;
    this.keepSoon();
  }

  private zooms(): MenuItem[] {
    const s = this.opts.strings;
    const now = Math.round(this.viewer.currentScale * 100);
    return [
      [s.fitWidth, () => this.fit("page-width"), "fitWidth", undefined, () => this.fitMode === "page-width"],
      [s.fitPage, () => this.fit("page-fit"), "fitPage", undefined, () => this.fitMode === "page-fit"],
      ...ZOOMS.map((z): MenuItem => [`${z}%`, () => this.scaleTo(z / 100), "search", undefined, () => this.fitMode === null && now === z]),
    ];
  }
  private zoomMenu(): void {
    const r = this.zoomLabel.getBoundingClientRect();
    this.opts.menu(r.left, r.bottom, this.zooms(), this.opts.strings.words.zoomMenu);
  }

  private viewMenu(from: HTMLElement): void {
    const s = this.opts.strings;
    const w = s.words;
    const r = from.getBoundingClientRect();
    const scroll = (label: string, mode: number, look: IconName): MenuItem => [label, () => this.lay(() => (this.viewer.scrollMode = mode)), look, undefined, () => this.viewer.scrollMode === mode];
    const spread = (label: string, mode: number, look: IconName): MenuItem => [label, () => this.lay(() => (this.viewer.spreadMode = mode)), look, undefined, () => this.viewer.spreadMode === mode];
    const tone = (id: Tone): MenuItem => [w.tones[id], () => {
      saveLook({ tone: id });
      for (const v of readers) v.paintTone();
    }, "palette", undefined, () => loadLook().tone === id];
    const focus = this.opts.full?.focusMode;
    const narrow = this.narrow();
    this.opts.menu(r.left, r.bottom, [
      ...(narrow ? [[w.zoomMenu, () => {}, "zoomIn", this.zooms()] as MenuItem] : []),
      [w.spread, () => {}, "reading", [spread(s.spreadSingle, SpreadMode.NONE, "note"), spread(s.spreadOdd, SpreadMode.ODD, "reading"), spread(s.spreadEven, SpreadMode.EVEN, "split")]],
      [w.scroll, () => {}, "expand", [scroll(w.scrollVertical, ScrollMode.VERTICAL, "expand"), scroll(w.scrollHorizontal, ScrollMode.HORIZONTAL, "fitWidth"), scroll(w.scrollPage, ScrollMode.PAGE, "note")]],
      [w.tone, () => {}, "palette", [tone("plain"), tone("sepia"), tone("dark")]],
      [w.rotateRight, () => this.rotate(90), "redo"],
      [w.rotateLeft, () => this.rotate(-90), "undo"],
      ...(narrow ? [[s.copyPageLink, () => this.opts.onCopyLink(this.fragment()), "link"] as MenuItem] : []),
      ...(focus ? [[w.focus, focus, "maximize"] as MenuItem] : []),
    ], w.view);
  }

  /** A change of layout, the zoom fitted to it and the page kept. */
  private lay(change: () => void): void {
    if (!this.doc || !this.laidOut) return;
    const page = this.page;
    change();
    if (this.fitMode) this.viewer.currentScaleValue = this.fitMode;
    this.viewer.currentPageNumber = page;
    this.keepSoon();
  }
  private rotate(by: number): void {
    this.lay(() => (this.viewer.pagesRotation = (this.viewer.pagesRotation + by + 360) % 360));
  }
  private paintTone(): void {
    this.el.dataset["tone"] = loadLook().tone;
  }

  /** The keys of the pages themselves; the scrolling keys stay the
   *  browser's, except where one page is shown at a time. */
  private keys(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.target !== this.container && !(e.target as HTMLElement).closest(".textLayer")) return;
    const c = this.container;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    const byPage = this.viewer.scrollMode === ScrollMode.PAGE;
    const wide = c.scrollWidth > c.clientWidth + 1;
    let run: (() => void) | null = null;
    if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      if (e.key === "ArrowLeft" && this.backs.length > 0) run = () => this.goBack();
      else if (e.key === "ArrowRight" && this.forwards.length > 0) run = () => this.goForward();
    } else if (plain) {
      const atEnd = c.scrollTop + c.clientHeight >= c.scrollHeight - 2;
      if (e.key === "+" || e.key === "=") run = () => this.zoom(1.2);
      else if (e.key === "-") run = () => this.zoom(1 / 1.2);
      else if (e.key === "0") run = () => this.fit("page-width");
      else if (e.key === "ArrowLeft" && !wide) run = () => this.step(-1);
      else if (e.key === "ArrowRight" && !wide) run = () => this.step(1);
      else if (byPage && e.key === "Home") run = () => this.jump(1);
      else if (byPage && e.key === "End") run = () => this.jump(this.doc?.numPages ?? 1);
      else if (byPage && atEnd && (e.key === "PageDown" || e.key === "ArrowDown" || (e.key === " " && !e.shiftKey))) run = () => this.step(1);
      else if (byPage && c.scrollTop <= 1 && (e.key === "PageUp" || e.key === "ArrowUp" || (e.key === " " && e.shiftKey))) run = () => this.step(-1);
      else if (e.key === "Escape" && !this.pick.hidden && this.picked) run = () => this.hidePick();
    }
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }

  // ---- The search --------------------------------------------------------------

  /** The search's own row, in a narrow reader; closed, the search ends. */
  private showFind(on: boolean): void {
    if (!this.narrow()) return;
    this.el.classList.toggle("finding", on);
    this.findBtn.setAttribute("aria-expanded", String(on));
    if (on) return this.searchInput.focus();
    this.searchInput.value = "";
    this.find("", false);
  }
  /** The app's own find key, on a PDF in a tab. */
  openFind(): void {
    this.showFind(true);
    this.searchInput.focus();
    this.searchInput.select();
  }
  private narrow(): boolean {
    return this.el.clientWidth <= NARROW;
  }

  find(query: string, previous: boolean, type = "again"): void {
    window.clearTimeout(this.findTimer);
    if (!this.doc) return;
    if (query.trim() === "") {
      this.sought = "";
      this.searchInfo.textContent = "";
      this.eventBus.dispatch("findbarclose", { source: this });
      this.setHits(null);
      return;
    }
    if (query !== this.sought) {
      this.remember();
      this.setHits(null);
    }
    this.sought = query;
    // "again", as pdf.js's own find bar sends on Enter: the same query moves
    // to the next (or previous) hit, a new one starts over. An empty type
    // is "the query changed" to pdf.js, which then goes back to the first.
    this.eventBus.dispatch("find", {
      source: this,
      type,
      query,
      caseSensitive: this.matchCase,
      entireWord: this.wholeWord,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false,
    });
  }

  private setHits(hits: { list: Hit[]; more: boolean } | null): void {
    if (hits === null) this.gathering++;
    if (this.hitsBtn) this.hitsBtn.hidden = !hits || hits.list.length === 0;
    this.side?.setHits(hits);
  }

  private gatherSoon(): void {
    if (!this.side || this.sought === "") return;
    window.clearTimeout(this.hitsTimer);
    this.hitsTimer = window.setTimeout(() => void this.gather(), 250);
  }

  /** The results as pdf.js has them so far, with the words around each. */
  private async gather(): Promise<void> {
    const doc = this.doc;
    const turn = ++this.gathering;
    if (!doc || this.sought === "") return;
    const at = (this.findController.pageMatches ?? []) as unknown as (number[] | undefined)[];
    const long = (this.findController.pageMatchesLength ?? []) as unknown as (number[] | undefined)[];
    const list: Hit[] = [];
    let more = false;
    for (let p = 0; p < at.length && !more; p++) {
      const found = at[p];
      if (!found || found.length === 0) continue;
      const text = await this.textOf(doc, p + 1);
      if (turn !== this.gathering) return;
      for (let i = 0; i < found.length; i++) {
        if (list.length >= MAX_HITS) {
          more = true;
          break;
        }
        const from = found[i]!;
        const to = from + (long[p]?.[i] ?? 0);
        list.push({ page: p + 1, match: i, ...around(text, from, to, AROUND) });
      }
    }
    this.setHits({ list, more });
  }

  /** A page's text as the search counts its letters. */
  private async textOf(doc: PDFDocumentProxy, page: number): Promise<PageText> {
    const had = this.texts.get(page);
    if (had !== undefined) return had;
    const content = await doc.getPage(page).then((p) => p.getTextContent({ disableNormalization: true })).catch(() => null);
    const text = pageText(content?.items ?? []);
    if (this.doc === doc) this.texts.set(page, text);
    return text;
  }

  /** A result chosen in the list: pdf.js only steps from one to the next, so
   *  the one it is at is set here, and its own drawing lights it and scrolls
   *  to it (e2e/pdf-reader.spec.mjs sees an upgrade that changes this). */
  private goToHit(hit: Hit): void {
    this.remember();
    const f = this.findController as unknown as { _selected: { pageIdx: number; matchIdx: number }; _offset: { pageIdx: number; matchIdx: number; wrapped: boolean }; _scrollMatches: boolean };
    const was = f._selected.pageIdx;
    const to = { pageIdx: hit.page - 1, matchIdx: hit.match };
    f._selected = { ...to };
    f._offset = { ...to, wrapped: false };
    f._scrollMatches = true;
    if (this.page !== hit.page) this.viewer.currentPageNumber = hit.page;
    for (const pageIndex of new Set([was, to.pageIdx])) if (pageIndex >= 0) this.eventBus.dispatch("updatetextlayermatches", { source: this.findController, pageIndex });
    const s = this.opts.strings;
    const matches = (this.findController.pageMatches ?? []) as unknown as (number[] | undefined)[];
    const count = (pages: (number[] | undefined)[]) => pages.reduce((n, x) => n + (x?.length ?? 0), 0);
    this.searchInfo.textContent = s.hits(count(matches), count(matches.slice(0, to.pageIdx)) + to.matchIdx + 1);
    this.narrowDone();
  }

  // ---- The side panel --------------------------------------------------------------

  private buildSide(): PdfSide {
    return new PdfSide({
      words: this.opts.strings.words,
      doc: () => this.doc,
      label: (p) => this.label(p),
      page: () => this.page,
      goToDest: (dest) => {
        void this.goToDest(dest);
        this.narrowDone();
      },
      openUrl: (url) => this.opts.openUrl(url),
      goToPage: (p) => {
        this.jump(p);
        this.narrowDone();
      },
      goToPassage: (p) => {
        this.remember();
        this.goToPassage(p);
        this.narrowDone();
      },
      passageMenu: (p, x, y) => this.passageMenu(p, x, y),
      goToHit: (hit) => this.goToHit(hit),
      openNotes: () => this.opts.full?.showMark(null),
      chosen: (tab: SideTab | null) => {
        saveLook({ side: tab });
        this.paintSideBtn();
      },
    });
  }

  private toggleSide(): void {
    if (!this.side) return;
    if (this.side.current) this.side.show(null);
    else this.side.show(this.sought ? "hits" : "outline");
  }

  private paintSideBtn(): void {
    this.sideBtn?.setAttribute("aria-pressed", String(Boolean(this.side?.current)));
    this.el.classList.toggle("with-side", Boolean(this.side?.current));
  }

  /** In a narrow reader the panel covers the pages: a choice in it closes it. */
  private narrowDone(): void {
    if (this.side?.current && getComputedStyle(this.side.el).position === "absolute") {
      this.side.show(null);
      this.container.focus({ preventScroll: true });
    }
  }

  // ---- The marks --------------------------------------------------------------------

  /** What the companion note marks, to paint on the pages and list. */
  setMarks(marks: Marks): void {
    // Read again each time the reader takes the focus: a list built again
    // under a press would lose its click.
    if (JSON.stringify(marks) === JSON.stringify(this.marks)) return;
    this.marks = marks;
    this.side?.setMarks(marks);
    this.paintBookmark();
    this.paintAll();
  }

  private paintBookmark(): void {
    if (!this.markPage) return;
    const on = this.marks.bookmarks.some((b) => b.page === this.page);
    const w = this.opts.strings.words;
    const said = on ? w.bookmarkRemove : w.bookmarkAdd;
    this.markPage.setAttribute("aria-pressed", String(on));
    this.markPage.title = said;
    this.markPage.setAttribute("aria-label", said);
  }
  private toggleBookmark(): void {
    if (!this.doc) return;
    this.opts.full?.bookmark(this.page, this.label(this.page), !this.marks.bookmarks.some((b) => b.page === this.page));
  }

  /** `page=N`, plus `&selection=a,b,c,d` when text is selected on a page. */
  private fragment(): string {
    const sel = this.selection();
    return sel ? passageFragment(sel.page, sel.s) : `page=${this.page}`;
  }

  /** The current selection as a passage of one page, or null when it is not
   *  on one. A selection that runs past its page's text ends with it. */
  private selection(): Picked | null {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const layer = (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.closest(".textLayer");
    if (!layer || !this.container.contains(layer)) return null;
    const page = Number(layer.closest<HTMLElement>(".page")?.dataset["pageNumber"] ?? "0");
    if (!page) return null;
    const spans = spansOf(layer);
    const locate = (node: Node, offset: number): [number, number] | null => {
      // The text of a marked-up PDF nests spans: the one that counts is the
      // layer's own.
      let span = (node instanceof Element ? node : node.parentElement)?.closest("span") ?? null;
      while (span && span.parentElement !== layer) span = span.parentElement?.closest("span") ?? null;
      if (!span) return null;
      const i = spans.indexOf(span);
      return i < 0 ? null : [i, offsetIn(span, node, offset)];
    };
    const held = spans.map((x, i) => (range.intersectsNode(x) && (x.textContent ?? "") !== "" ? i : -1)).filter((i) => i >= 0);
    const a = locate(range.startContainer, range.startOffset) ?? (held.length > 0 ? ([held[0]!, 0] as [number, number]) : null);
    const end = locate(range.endContainer, range.endOffset);
    const last = held.at(-1);
    const b = end ?? (last === undefined ? null : ([last, spans[last]?.textContent?.length ?? 0] as [number, number]));
    if (!a || !b) return null;
    const inside = end !== null || layer.contains(range.endContainer);
    const words = inside ? sel.toString() : spans.slice(a[0], b[0] + 1).map((x, i) => (x.textContent ?? "").slice(i === 0 ? a[1] : 0)).join(" ");
    const text = words.replace(/\s+/g, " ").trim();
    return text ? { page, s: [a[0], a[1], b[0], b[1]], text } : null;
  }

  private quote(): void {
    const sel = this.selection() ?? this.picked;
    if (!sel) return this.opts.onStatus(this.opts.strings.selectFirst);
    this.opts.onQuote(passageFragment(sel.page, sel.s), sel.page, sel.text);
    this.hidePick();
  }

  private mark(color: Color): void {
    const sel = this.selection() ?? this.picked;
    if (!sel) return this.opts.onStatus(this.opts.strings.selectFirst);
    saveLook({ color });
    this.opts.full?.mark({ ...sel, color });
    window.getSelection()?.removeAllRanges();
    this.hidePick();
  }

  /** The small bar beside a selection: the colours, copy, quote. */
  private buildPick(): void {
    const w = this.opts.strings.words;
    const signal = this.ends.signal;
    this.pick.hidden = true;
    this.pick.setAttribute("role", "toolbar");
    this.pick.setAttribute("aria-label", w.selection);
    // A press on it keeps the selection it is about.
    this.pick.addEventListener("pointerdown", (e) => e.preventDefault());
    this.pick.addEventListener("mousedown", (e) => e.preventDefault());
    for (const color of COLORS) {
      const b = h("button", "pdf-pick-color");
      b.type = "button";
      b.dataset["color"] = color;
      b.title = w.markIn(w.colours[color]);
      b.setAttribute("aria-label", b.title);
      b.addEventListener("click", () => this.mark(color));
      this.pick.append(b);
    }
    const act = (ic: string, label: string, run: () => void) => {
      const b = h("button", "ghost pdf-pick-act");
      b.type = "button";
      b.append(icon(ic), h("span", "", label));
      b.addEventListener("click", run);
      this.pick.append(b);
    };
    act("copy", w.copy, () => {
      const text = (this.selection() ?? this.picked)?.text;
      if (text) void navigator.clipboard.writeText(text).then(() => this.opts.onStatus(w.copied));
      this.hidePick();
    });
    act("quote", w.quote, () => this.quote());
    this.container.addEventListener("pointerdown", () => {
      this.pressing = true;
      this.hidePick();
    });
    for (const up of ["pointerup", "pointercancel"] as const) {
      window.addEventListener(up, () => {
        if (!this.pressing) return;
        this.pressing = false;
        this.pickSoon();
      }, { signal });
    }
    document.addEventListener("selectionchange", () => this.pickSoon(), { signal });
    this.container.addEventListener("scroll", () => this.hidePick(), { passive: true });
  }
  private pickSoon(): void {
    window.clearTimeout(this.pickTimer);
    if (this.pressing) return;
    this.pickTimer = window.setTimeout(() => this.showPick(), 180);
  }
  private showPick(): void {
    const sel = this.shown() ? this.selection() : null;
    if (!sel) return this.hidePick();
    this.picked = sel;
    const boxes = [...(window.getSelection()?.getRangeAt(0).getClientRects() ?? [])].filter((r) => r.width > 0 && r.height > 0);
    const [first, last] = [boxes[0], boxes.at(-1)];
    if (!first || !last) return;
    this.pick.hidden = false;
    const stage = this.container.getBoundingClientRect();
    const [wide, tall] = [this.pick.offsetWidth, this.pick.offsetHeight];
    // Above the selection; a finger's own menu stands there, so under it.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const above = first.top - stage.top - tall - 8;
    const below = last.bottom - stage.top + (touch ? 28 : 8);
    const top = touch || above < 4 ? below : above;
    this.pick.style.top = `${Math.max(4, Math.min(top, stage.height - tall - 8))}px`;
    this.pick.style.left = `${Math.max(4, Math.min(first.left - stage.left, stage.width - wide - 8))}px`;
  }
  private hidePick(): void {
    window.clearTimeout(this.pickTimer);
    this.picked = null;
    this.pick.hidden = true;
  }

  private clicked(e: MouseEvent): void {
    if (!this.opts.full || e.defaultPrevented || (e.target as HTMLElement).closest("a, button, input")) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const p = passageAt(this, e.clientX, e.clientY);
    if (p) this.passageMenu(p, e.clientX, e.clientY);
  }

  private passageMenu(p: Passage, x: number, y: number): void {
    const full = this.opts.full;
    const w = this.opts.strings.words;
    if (!full) return;
    this.opts.menu(x, y, [
      [w.showMark, () => full.showMark(p), "note"],
      [w.copyLink, () => this.opts.onCopyLink(passageFragment(p.page, p.s)), "link"],
      ...COLORS.map((c): MenuItem => [w.markIn(w.colours[c]), () => full.recolor(p, c), "highlight", undefined, () => p.color === c]),
      danger<MenuItem>([w.erase, () => full.unmark(p), "trash"]),
    ], w.marks);
  }

  private goToPassage(p: Passage): void {
    if (!this.doc) return;
    this.awaited = p;
    if (boxOf(this, p)) return this.showPassage(p);
    this.goTo(p.page);
  }
  private showPassage(p: Passage): void {
    const box = boxOf(this, p);
    this.awaited = null;
    if (!box) return;
    const c = this.container;
    const view = c.getBoundingClientRect();
    c.scrollTop += box.top - view.top - view.height / 4;
    if (box.left < view.left || box.right > view.right) c.scrollLeft += box.left - view.left - 40;
  }

  private paintAll(): void {
    for (const el of this.container.querySelectorAll<HTMLElement>(".page[data-page-number]")) this.paintPassages(Number(el.dataset["pageNumber"]));
  }
  private paintPassages(page: number): void {
    const layer = this.container.querySelector(`.page[data-page-number="${page}"] .textLayer`);
    paintPage(this, page, layer, this.marks.passages.filter((p) => p.page === page));
  }

  private destroyDoc(): void {
    // Before the destroy: the page requests it fails are then not told.
    this.markGone?.();
    this.markGone = null;
    this.stop?.abort();
    this.stop = null;
    void this.task?.destroy();
    this.task = null;
    this.doc = null;
    this.labels = null;
    this.pagesReady = false;
    this.laidOut = false;
    this.spot = null;
    this.awaited = null;
    this.sought = "";
    this.backs.length = 0;
    this.forwards.length = 0;
    this.texts.clear();
    window.clearTimeout(this.findTimer);
    window.clearTimeout(this.hitsTimer);
    this.paintBack();
    this.hidePick();
    this.setHits(null);
    this.say(null);
    unpaint(this);
  }

  destroy(): void {
    this.token++;
    this.keepNow();
    this.ends.abort();
    readers.delete(this);
    this.destroyDoc();
    this.side?.destroy();
    this.viewer.cleanup();
  }
}

/** pdf.js's viewer asks for every page of the document after the first
 *  paints and, when one request fails, writes `console.error` ("Unable to
 *  get page N to initialize viewer: Transport destroyed"). Closing the PDF
 *  or leaving its note meanwhile destroys the document and fails them, so
 *  a page request that fails after the returned function is called stays
 *  pending instead: nothing is logged and no page of the old document is
 *  ever handed to a view that now shows another. Pending, never settled,
 *  it holds nothing once the viewer lets go of it. */
function quietOnTeardown(doc: PDFDocumentProxy): () => void {
  let gone = false;
  const getPage = doc.getPage.bind(doc);
  doc.getPage = (n: number) =>
    getPage(n).then(
      (page) => (gone ? new Promise<never>(() => {}) : page),
      (e: unknown) => (gone ? new Promise<never>(() => {}) : Promise.reject(e)),
    );
  return () => {
    gone = true;
  };
}

/** A PDF's first page as a picture `width` CSS pixels wide — the cover a
 *  folder's view shows (backlog, 2026-10-07) — as a `data:` URL, or null
 *  when it cannot be read. `url` is the core's protocol; with `?thumb` a
 *  file only in the cloud answers nothing rather than coming down. */
export async function pdfCover(url: string, width: number): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = new Uint8Array(await res.arrayBuffer());
    const task = getDocument({ data, cMapUrl: fromRoot("cmaps/"), cMapPacked: true, standardFontDataUrl: fromRoot("standard_fonts/") });
    try {
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const scale = (width * window.devicePixelRatio) / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      return canvas.toDataURL("image/png");
    } finally {
      void task.destroy();
    }
  } catch {
    return null;
  }
}

export { parsePdfSpec, type PdfSpec } from "./pdfSpec";


