// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { commands, type NoteText } from "../bindings";
import { ask } from "../dialog";
import { button, h } from "../dom";
import { allFiles, allNotes } from "../folder";
import { icon } from "../icons";
import { calm } from "../format";
import { Pane } from "../layout/pane";
import { openNote, persistSoon } from "../layout/spaces";
import { DOUBLE_CLICK_MS, tapKind, type Tap } from "./tapKind";
import { arrowDir, firstCurrent, walk } from "./graphWalk";
import { createNote } from "../files";
import { Kind, dirOf, kindOf, name } from "../paths";
import { type MissingLink, type MissingNode, missingNodes } from "./graphMissing";
import { st } from "../screen/strings";
import { t } from "../strings";
import { markCurrent } from "../tree/tree";
import { Leaf } from "./leaf";
import { arrange, groups, ringsOf, Sim } from "./graphLayout";
import { pickNames } from "./graphLabels";
import { folderKeys, keyOf, type FolderKey } from "./graphFolders";
import { wheelSense } from "../board/boardNav";

/** How long typing in the filter must pause before the count is announced. */
const COUNT_PAUSE_MS = 1000;

/* The graph: every note and board of the vault and every resolved link, or
 * the neighbourhood of one note to a chosen depth. Drawn in SVG, zoomed and
 * panned, filtered by name or tag, coloured by folder.
 *
 * It opens still and whole in the pane (the maintainer, 2026-12-22): where
 * everything stands is worked out first (`graphLayout.ts`), and what moves on
 * the screen is only a short way from one arrangement to the next, or the
 * notes linked to the one being dragged. */
export type GraphOpts = { filter: string; tag: string; depth: number; orphans: boolean; repel: number; distance: number; size: number; colors: boolean; labels: boolean; existingOnly: boolean; boards: boolean; panel: boolean };
/** Under this zoom a phone's graph names only the centred and the tapped note
 *  (the maintainer, 2026-11-10), but for a graph of few notes. */
const FAR_ZOOM = 1.2;
const FEW = 24;
export const GRAPH_DEFAULTS: GraphOpts = { filter: "", tag: "", depth: 2, orphans: true, repel: 1, distance: 1, size: 1, colors: true, labels: true, existingOnly: true, boards: true, panel: true };
/** The way from one arrangement to the next, in ms. */
const WAY = 320;
/** Above this many notes the next arrangement is shown at once. */
const MANY = 1500;
/** What a new arrangement may take before the window goes on, in ms: the
 *  first time (a vault of a thousand is done in it), and each time after. */
const FIRST = 80;
const SLICE = 14;
/** A name longer than this is cut; the note under the pointer says it whole. */
const LONG = 30;
const NS = "http://www.w3.org/2000/svg";

type GNode = { id: string; x: number; y: number; degree: number; depth: number; r: number; folder: FolderKey | null; board: boolean; text: string; wide: number; missing?: MissingNode };
type Shape = { nodes: GNode[]; links: [number, number][] };
type View = { zoom: number; x: number; y: number };
type Dot = { g: SVGGElement; n: GNode; near: Set<number> };

/** A name's width at the size it is drawn, measured once. */
const widths = new Map<string, number>();
let ruler: CanvasRenderingContext2D | null = null;
function widthOf(text: string): number {
  const known = widths.get(text);
  if (known !== undefined) return known;
  ruler ??= document.createElement("canvas").getContext("2d");
  let w = text.length * 6;
  if (ruler) {
    ruler.font = `11px ${getComputedStyle(document.documentElement).getPropertyValue("--ui") || "sans-serif"}`;
    w = ruler.measureText(text).width;
  }
  widths.set(text, w);
  return w;
}
/** A phone: its names are few from afar. */
const narrow = window.matchMedia("(max-width: 760px), (pointer: coarse) and (max-height: 500px)");
const titleOf = (path: string): string => name(path).replace(/\.canvas$/i, "");
const shortened = (s: string): string => (s.length > LONG ? `${s.slice(0, LONG - 1).trimEnd()}…` : s);

export class GraphLeaf extends Leaf {
  readonly kind: Kind = "graph";
  readonly svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  readonly world = document.createElementNS("http://www.w3.org/2000/svg", "g");
  readonly title = h("h1", "note-title");
  readonly count = h("span", "graph-count");
  /** What a screen reader hears of the count: the same words, a second after
   *  typing in the filter stops (A11Y.16), not at every key. */
  private readonly countLive = h("span", "sr-only");
  private countTimer = 0;
  readonly controls = h("aside", "graph-controls");
  readonly legend = h("div", "graph-legend");
  private opts: GraphOpts = { ...GRAPH_DEFAULTS };
  private edges: [string, string][] = [];
  private tags: { name: string; notes: string[] }[] = [];
  /** Links no note answers to, asked of the core once the filter that hides
   *  them is turned off (spec Q14, decision B). */
  private missingLinks: MissingLink[] | null = null;
  /** The core would not name missing notes here (a shared folder). */
  private missingRefused = false;
  private nodes: GNode[] = [];
  private links: [number, number][] = [];
  /** The arrangement being worked out, and the notes on their way to it. */
  private working = 0;
  private raf = 0;
  private view: View = { zoom: 1, x: 0, y: 0 };
  /** The person moved or zoomed the view: it is theirs until the graph is
   *  another one, or *Fit*. */
  private touched = false;
  /** The smallest zoom: the whole of a very large vault is under it. */
  private least = 0.15;
  /** A fit asked while the stage had no size, done once it has one. */
  private unfit = false;
  /** The folder changed while the graph was out of sight. */
  private stale = false;
  private news = 0;
  private readonly sized: ResizeObserver;
  private readonly busy = h("p", "graph-busy", st.graphBusy);
  /** The note the arrows are on: kept across redraws, so a click that centres
   *  the graph (and redraws every node) does not lose the keyboard. */
  private cur: string | null = null;
  /** The note the arrows reached, said once to a screen reader. */
  private readonly curLive = h("span", "sr-only graph-current-live");
  /** The one control that clears the centre, the filter and the tag. */
  private readonly showAll = button("ghost graph-show-all", st.graphShowAll);
  /** The same control inside the controls panel, for where the panel covers the head. */
  private readonly showAllInPanel = button("ghost graph-show-all in-panel", st.graphShowAll);
  private filterInput: HTMLInputElement | null = null;
  private filterClear: HTMLButtonElement | null = null;
  constructor(pane: Pane) {
    super(pane);
    try {
      const raw = localStorage.getItem("verso.graph");
      if (raw) this.opts = { ...GRAPH_DEFAULTS, ...(JSON.parse(raw) as Partial<GraphOpts>) };
    } catch { /* no storage */ }
    const top = h("header", "leaf-head");
    top.append(h("span", "crumbs", t.graph));
    const stage = h("div", "graph-stage");
    this.svg.setAttribute("class", "graph");
    // A graph drawn while its tab was hidden measured a stage of 0 px and
    // stayed in the corner (seen on the phone, 2026-11-10): fitted again once
    // the stage has a size, kept in place on any other resize.
    this.sized = new ResizeObserver(() => {
      if (this.svg.getBoundingClientRect().width === 0) return;
      if (this.unfit || !this.touched) this.fit();
      else this.applyView();
      this.syncPanel();
      if (this.stale) this.folderChanged();
    });
    this.sized.observe(this.svg);
    // The drawing is a group of notes, named by the graph's title.
    this.title.id = `verso-graph-${this.tab.id}`;
    this.svg.setAttribute("role", "group");
    this.svg.setAttribute("aria-labelledby", this.title.id);
    this.edgesDrawn.setAttribute("class", "edges");
    this.edgesLit.setAttribute("class", "edges lit");
    this.world.append(this.edgesDrawn, this.edgesLit, this.dotsIn);
    this.svg.append(this.world);
    // The graph takes the keys: one Tab stop, focused by a click on the
    // background or on a note (a click used to leave the focus on a note that
    // centring then redrew away, so the arrows reached nothing).
    this.svg.tabIndex = 0;
    this.svg.addEventListener("keydown", (e) => this.onKey(e));
    // The current note is lit, and the graph ringed, for the keys only: a
    // click on the background dimmed all but a note nobody had chosen.
    const keys = (on: boolean): void => void this.svg.classList.toggle("by-keys", on);
    this.svg.addEventListener("pointerdown", () => { this.svg.focus({ preventScroll: true }); keys(false); if (this.lit >= 0) this.light(null); }, true);
    this.svg.addEventListener("keydown", () => keys(true), true);
    this.svg.addEventListener("focus", () => { keys(true); this.markCurrent(false); });
    this.svg.addEventListener("blur", () => this.light(null));
    this.showAll.dataset["role"] = "whole";
    for (const b of [this.showAll, this.showAllInPanel]) {
      b.hidden = true;
      b.addEventListener("click", () => this.clearAll());
    }
    this.curLive.setAttribute("role", "status");
    const head = h("div", "graph-head");
    // On a phone, or in a pane under 520 px, the controls are a panel
    // closed by default, opened by this button over the graph (ADR 0076
    // item 3; `css/screen.css` says when it shows).
    this.controls.id = `verso-graph-controls-${this.tab.id}`;
    const toggle = h("button", "ghost graph-controls-toggle");
    toggle.type = "button";
    toggle.append(icon("filter"), h("span", "", st.graphControls));
    toggle.setAttribute("aria-controls", this.controls.id);
    toggle.setAttribute("aria-expanded", "false");
    const body = h("div", "graph-body");
    // Beside the graph where there is room: open as it was left. Over it
    // elsewhere: closed until asked for.
    body.classList.toggle("controls-shut", !this.opts.panel);
    toggle.addEventListener("click", () => {
      if (getComputedStyle(this.controls).position === "absolute") body.classList.toggle("controls-open");
      else {
        this.opts.panel = !this.opts.panel;
        body.classList.toggle("controls-shut", !this.opts.panel);
        this.save();
      }
      this.syncPanel();
    });
    this.toggle = toggle;
    head.append(this.title, this.count, this.countLive, this.showAll, toggle);
    // How many notes and links the filters leave, announced once the typing
    // pauses; the count drawn changes at once.
    this.countLive.setAttribute("role", "status");
    this.count.setAttribute("aria-hidden", "true");
    // The help for the input the screen has: a finger, or a mouse and keys.
    const hint = h("p", "graph-hint");
    const coarse = window.matchMedia("(pointer: coarse)");
    const paintHint = (): void => void (hint.textContent = coarse.matches ? st.graphHintTouch : t.graphHint);
    paintHint();
    coarse.addEventListener("change", paintHint);
    this.busy.setAttribute("role", "status");
    this.busy.hidden = true;
    const foot = h("div", "graph-foot");
    foot.append(hint, this.zoomRow());
    stage.append(head, this.svg, this.busy, foot, this.curLive);
    body.append(stage, this.controls);
    this.el.append(top, body);
    this.buildControls();
    this.wireStage();
  }
  override headings(): NoteText["headings"] {
    return [];
  }
  private save(): void {
    try { localStorage.setItem("verso.graph", JSON.stringify(this.opts)); } catch { /* no storage */ }
  }
  private buildControls(): void {
    const c = this.controls;
    c.append(this.showAllInPanel);
    const field = (label: string, input: HTMLElement) => {
      const l = h("label", "graph-field");
      l.append(h("span", "", label), input);
      c.append(l);
      return l;
    };
    const filter = h("input", "graph-filter");
    filter.type = "search";
    filter.placeholder = t.graphFilter;
    filter.setAttribute("aria-label", t.graphFilter);
    filter.value = this.opts.filter;
    filter.addEventListener("input", () => { this.opts.filter = filter.value; this.save(); this.rebuild(); });
    // Esc in the field clears it; the keys stay the field's, not the window's.
    filter.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape" && filter.value !== "") { e.preventDefault(); this.clearFilter(); }
    });
    this.filterInput = filter;
    const clearX = button("ghost iconic graph-filter-clear", st.graphClearFilter);
    clearX.textContent = "×";
    clearX.setAttribute("aria-label", st.graphClearFilter);
    clearX.title = st.graphClearFilter;
    clearX.hidden = filter.value === "";
    clearX.addEventListener("click", () => { this.clearFilter(); filter.focus(); });
    this.filterClear = clearX;
    const wrap = h("div", "graph-filter-wrap");
    wrap.append(filter, clearX);
    c.append(wrap);
    const tag = h("select");
    tag.addEventListener("change", () => { this.opts.tag = tag.value; this.save(); this.rebuild(); });
    tag.dataset["role"] = "tag";
    field(t.tags, tag);
    const depth = h("select");
    for (const d of [1, 2, 3]) {
      const o = h("option", "", String(d));
      o.value = String(d);
      o.selected = this.opts.depth === d;
      depth.append(o);
    }
    depth.addEventListener("change", () => { this.opts.depth = Number(depth.value); this.save(); void this.load(this.path); });
    field(t.graphDepth, depth).dataset["role"] = "depth";
    const check = (label: string, key: "orphans" | "colors" | "labels" | "existingOnly" | "boards") => {
      const box = h("input");
      box.type = "checkbox";
      box.checked = this.opts[key];
      box.addEventListener("change", () => {
        this.opts[key] = box.checked;
        this.save();
        if (key === "existingOnly" && !box.checked) void this.askMissing().then(() => this.rebuild());
        else this.rebuild();
      });
      const l = h("label", "graph-check");
      l.append(box, h("span", "", label));
      c.append(l);
    };
    check(st.graphExisting, "existingOnly");
    check(st.graphBoards, "boards");
    check(t.graphOrphans, "orphans");
    check(t.graphLabels, "labels");
    check(t.graphColors, "colors");
    const slider = (label: string, key: "repel" | "distance" | "size") => {
      const r = h("input");
      r.type = "range";
      r.min = "0.3"; r.max = "2.5"; r.step = "0.05";
      r.value = String(this.opts[key]);
      r.addEventListener("input", () => { this.opts[key] = Number(r.value); this.save(); if (key === "size") this.restyle(); else this.rebuild(); });
      field(label, r);
    };
    slider(t.graphRepel, "repel");
    slider(t.graphDistance, "distance");
    slider(t.graphSize, "size");
    c.append(this.legend);
  }
  private zoomRow(): HTMLElement {
    const row = h("div", "graph-zoom");
    const zb = (ic: string, title: string, run: () => void) => {
      const b = button("ghost iconic", title, ic);
      b.addEventListener("click", run);
      row.append(b);
    };
    zb("zoomOut", t.graphZoomOut, () => this.zoomTo(this.view.zoom / 1.25));
    zb("zoomIn", t.graphZoomIn, () => this.zoomTo(this.view.zoom * 1.25));
    zb("fitWidth", t.graphFit, () => { this.touched = false; this.fit(true); });
    return row;
  }
  /** Whether the controls show, for the button that opens them. */
  private syncPanel(): void {
    this.toggle?.setAttribute("aria-expanded", String(getComputedStyle(this.controls).display !== "none"));
  }
  private wireStage(): void {
    const svg = this.svg;
    // Two fingers of a trackpad move the graph, a mouse's wheel zooms it
    // about the pointer, and so does a pinch or Ctrl: told apart as the
    // board does, gesture by gesture. By the sideways part alone, a stroke
    // of two fingers was now one, now the other (2026-12-22).
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const at = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
      const { deltaX, deltaY, shiftKey } = e;
      const pinch = e.ctrlKey || e.metaKey;
      const lines = e.deltaMode === 0 ? 1 : 30;
      wheelSense.sense(e, (pad) => {
        if (!pinch && (pad || shiftKey)) {
          const side = shiftKey && deltaX === 0 ? deltaY : deltaX;
          this.panTo(this.view.x - side * lines, this.view.y - (shiftKey && deltaX === 0 ? 0 : deltaY * lines));
        } else this.zoomTo(this.view.zoom * Math.exp(-deltaY * lines * (pinch ? 0.01 : 0.0025)), at);
      });
    }, { passive: false });
    // A trackpad's pinch in WebKit: a gesture, not a wheel. Two fingers on
    // a touch screen are the pointers' (below), which every engine sends:
    // the gesture is left to them then.
    let pinchStart = 1;
    svg.addEventListener("gesturestart", (e) => { e.preventDefault(); pinchStart = this.view.zoom; });
    svg.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      if (fingers.size > 1) return;
      const scale = (e as Event & { scale: number }).scale;
      this.zoomTo(pinchStart * scale);
    });
    // Two fingers pinch and pan by pointer events (ADR 0076 item 3): the
    // zoom follows the distance between them, about their middle, and the
    // graph follows the middle.
    const fingers = new Map<number, { x: number; y: number }>();
    let two: { d: number; mx: number; my: number; zoom: number; px: number; py: number } | null = null;
    const pair = (): { d: number; mx: number; my: number } | null => {
      const [a, b] = [...fingers.values()];
      if (!a || !b) return null;
      const r = svg.getBoundingClientRect();
      return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2 - r.left - r.width / 2, my: (a.y + b.y) / 2 - r.top - r.height / 2 };
    };
    svg.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const p = fingers.size === 2 ? pair() : null;
      if (p) two = { ...p, zoom: this.view.zoom, px: this.view.x, py: this.view.y };
    }, true);
    svg.addEventListener("pointermove", (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const p = two ? pair() : null;
      if (!two || !p || two.d === 0) return;
      const next = this.held(two.zoom * (p.d / two.d));
      const k = next / two.zoom;
      // The point under the fingers' first middle stays under their middle.
      this.touched = true;
      this.setView({ zoom: next, x: p.mx - (two.mx - two.px) * k, y: p.my - (two.my - two.py) * k });
    }, true);
    const lift = (e: PointerEvent): void => {
      fingers.delete(e.pointerId);
      if (fingers.size < 2) two = null;
    };
    svg.addEventListener("pointerup", lift, true);
    svg.addEventListener("pointercancel", lift, true);
    svg.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target as Element).closest(".node")) return;
      const start = { x: e.clientX, y: e.clientY, px: this.view.x, py: this.view.y };
      svg.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        // A second finger came: the pinch moves the graph now.
        if (two || ev.pointerId !== e.pointerId) return;
        this.panTo(start.px + (ev.clientX - start.x), start.py + (ev.clientY - start.y));
      };
      const up = () => { svg.removeEventListener("pointermove", move); svg.removeEventListener("pointerup", up); };
      svg.addEventListener("pointermove", move);
      svg.addEventListener("pointerup", up);
    });
  }
  /** The filter text emptied: the graph shows what the centre and the tag leave. */
  private clearFilter(): void {
    this.opts.filter = "";
    if (this.filterInput) this.filterInput.value = "";
    this.save();
    this.rebuild();
  }
  /** Everything narrowing the view cleared at once: no centre, no filter, no
   *  tag. The whole vault's graph, as it opens from the ribbon. */
  private clearAll(): void {
    this.opts.filter = "";
    this.opts.tag = "";
    if (this.filterInput) this.filterInput.value = "";
    const tagSel = this.controls.querySelector<HTMLSelectElement>('select[data-role="tag"]');
    if (tagSel) tagSel.value = "";
    this.save();
    if (this.path !== "") void this.load("");
    else this.rebuild();
    this.svg.focus({ preventScroll: true });
  }
  /** The clear control shows whenever a centre, a filter or a tag narrows the view. */
  private syncClear(): void {
    const narrowed = this.path !== "" || this.opts.filter.trim() !== "" || this.opts.tag !== "";
    this.showAll.hidden = !narrowed;
    this.showAllInPanel.hidden = !narrowed;
    if (this.filterClear) this.filterClear.hidden = this.opts.filter === "";
  }
  /** The arrows, Home and End walk the notes, Enter opens, Shift-Enter centres. */
  private onKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dir = arrowDir(e.key);
    if (dir || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const to = dir ? walk(this.nodes, this.cur, dir) : (e.key === "Home" ? this.nodes[0] : this.nodes[this.nodes.length - 1])?.id ?? null;
      if (to) this.setCurrent(to, true);
      return;
    }
    if (e.key !== "Enter" && e.key !== " ") return;
    const n = this.nodes.find((x) => x.id === this.cur);
    if (!n) return;
    e.preventDefault();
    this.lastTap = null;
    if (e.shiftKey && !n.missing) void this.load(n.id);
    else this.openNode(n);
  }
  /** Open the note, or for one that does not exist yet make it, as a click on
   *  its link in a note does. */
  private openNode(n: GNode): void {
    if (n.missing) void this.make(n.missing);
    else openNote(n.id, false);
  }
  /** Make this note the current one: ringed, its neighbours lit, in view, and
   *  said to a screen reader. */
  private setCurrent(id: string, say: boolean): void {
    this.cur = id;
    this.markCurrent(say);
    const n = this.nodes.find((x) => x.id === id);
    if (n && say) this.reveal(n);
  }
  private markCurrent(say: boolean): void {
    let now = -1;
    this.dots.forEach((d, i) => {
      const on = d.n.id === this.cur;
      d.g.classList.toggle("current", on);
      if (on) now = i;
    });
    if (now >= 0) {
      const { g, n } = this.dots[now]!;
      this.svg.setAttribute("aria-activedescendant", g.id);
      if (document.activeElement === this.svg && this.svg.classList.contains("by-keys")) this.light(now);
      else this.names();
      if (say) this.curLive.textContent = st.graphCurrent(this.said(n));
    } else this.svg.removeAttribute("aria-activedescendant");
  }
  private said(n: GNode): string {
    return n.missing ? st.graphMissingNode(n.missing.target) : n.board ? st.graphBoardNode(titleOf(n.id)) : name(n.id);
  }
  /** A zoom kept to what the graph allows. */
  private held(zoom: number): number {
    return Math.max(this.least, Math.min(6, zoom));
  }
  /** Zoom about a point of the stage, from its middle; the middle by default. */
  private zoomTo(zoom: number, at = { x: 0, y: 0 }): void {
    const next = this.held(zoom);
    const k = next / this.view.zoom;
    this.touched = true;
    this.setView({ zoom: next, x: at.x - (at.x - this.view.x) * k, y: at.y - (at.y - this.view.y) * k });
  }
  private panTo(x: number, y: number): void {
    this.touched = true;
    this.setView({ zoom: this.view.zoom, x, y });
  }
  /** The person took the view: what was on its way there stands at once. */
  private setView(v: View): void {
    if (this.arrive) this.arrive();
    this.view = v;
    this.applyView();
  }
  /** The view that shows everything, with room for the names at its edges. */
  private whole(nodes: readonly GNode[]): View | null {
    const r = this.svg.getBoundingClientRect();
    if (nodes.length === 0 || r.width === 0) return null;
    const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const n of nodes) { e.x0 = Math.min(e.x0, n.x); e.x1 = Math.max(e.x1, n.x); e.y0 = Math.min(e.y0, n.y); e.y1 = Math.max(e.y1, n.y); }
    // The graph of one note has it in the middle of the pane.
    const c = this.path === "" ? undefined : nodes.find((n) => n.id === this.path);
    if (c) {
      const w = Math.max(c.x - e.x0, e.x1 - c.x), hgt = Math.max(c.y - e.y0, e.y1 - c.y);
      Object.assign(e, { x0: c.x - w, x1: c.x + w, y0: c.y - hgt, y1: c.y + hgt });
    }
    // Clear of the handles at a phone's edges.
    const side = Math.min(64, r.width * 0.14);
    const zoom = Math.max(0.02, Math.min(1.6, (r.width - 2 * side) / Math.max(e.x1 - e.x0, 1), (r.height - 64) / Math.max(e.y1 - e.y0, 1)));
    this.least = Math.min(0.15, zoom * 0.7);
    return { zoom, x: (-(e.x0 + e.x1) / 2) * zoom, y: (-(e.y0 + e.y1) / 2) * zoom + 6 };
  }
  /** Everything in view. `gently`: on the way there, not at once. */
  private fit(gently = false): void {
    const v = this.whole(this.nodes);
    this.unfit = v === null && this.nodes.length > 0;
    if (!v) return;
    if (gently && !calm.matches) this.travel(this.nodes, this.nodes.map((n) => [n.x, n.y]), v);
    else if (!this.arrive) { this.view = v; this.applyView(); }
  }
  private applyView(): void {
    const r = this.svg.getBoundingClientRect();
    const { zoom, x, y } = this.view;
    this.world.setAttribute("transform", `translate(${r.width / 2 + x} ${r.height / 2 + y}) scale(${zoom})`);
    if (this.scaled === zoom) return;
    // A note grows with the root of the zoom and a name not at all, so both
    // are read from afar and near (css/panels.css).
    this.scaled = zoom;
    this.world.style.setProperty("--dot", String(1 / Math.sqrt(zoom)));
    this.world.style.setProperty("--grown", String(Math.sqrt(zoom)));
    this.world.style.setProperty("--flat", String(1 / zoom));
    if (!this.naming) this.naming = requestAnimationFrame(() => { this.naming = 0; this.names(); });
  }
  private scaled = 0;
  private naming = 0;
  /** The names shown: those that fit, the centre's and the current note's
   *  first, then the notes with most links; with notes lit, only theirs. */
  private names(): void {
    const { zoom } = this.view;
    const grown = Math.sqrt(zoom);
    const at = this.nodes.map((n) => ({ x: n.x * zoom, y: n.y * zoom, r: this.radius(n) * grown, w: n.wide }));
    const first = this.nodes.flatMap((n, i) => (n.id === this.path || n.id === this.cur ? [i] : []));
    let order = this.byLinks;
    if (this.shown) order = order.filter((i) => this.shown!.has(i));
    else if (!this.opts.labels || (narrow.matches && zoom < FAR_ZOOM && this.nodes.length > FEW)) order = [];
    const sure = new Set([...(this.lit >= 0 ? [this.lit] : []), ...first]);
    const named = pickNames(at, [...new Set([...sure, ...order])], sure.size);
    this.dots.forEach((d, i) => {
      d.g.classList.toggle("named", named.has(i));
      d.g.classList.toggle("under", named.get(i) === "under");
    });
  }
  /** A note the keyboard reached, panned to the middle when it is outside
   *  the stage: a focused note must not be out of sight (WCAG 2.4.11). */
  private reveal(n: GNode): void {
    const r = this.svg.getBoundingClientRect();
    const { zoom } = this.view;
    const x = r.width / 2 + this.view.x + n.x * zoom;
    const y = r.height / 2 + this.view.y + n.y * zoom;
    const edge = 24;
    if (x >= edge && x <= r.width - edge && y >= edge && y <= r.height - edge) return;
    this.panTo(-n.x * zoom, -n.y * zoom);
  }
  /** The folder changed: the links are asked again once it is quiet, and the
   *  graph follows only when they are others; out of sight, when it shows. */
  folderChanged(): void {
    this.stale = true;
    window.clearTimeout(this.news);
    if (this.svg.getBoundingClientRect().width === 0) return;
    this.news = window.setTimeout(() => {
      this.stale = false;
      void this.ask().then((path) => {
        if (path === null) return;
        if (this.path !== "" && !this.has(this.path)) return this.clearAll();
        if (this.signature() !== this.drawn) this.rebuild(true);
      });
    }, 500);
  }
  private has(path: string): boolean {
    return allNotes.includes(path) || allFiles.includes(path);
  }
  /** What the graph is made of: the same, and nothing is drawn again. */
  private signature(): string {
    return JSON.stringify([this.edges, allNotes, this.opts.boards ? allFiles.filter((f) => kindOf(f) === "board") : [], this.missingLinks, this.tags]);
  }
  private drawn = "";
  async load(path: string): Promise<void> {
    this.path = path;
    if (path !== "") this.cur = path;
    const local = path !== "";
    this.setTitle(local ? `${t.graph}: ${name(path)}` : t.graphWhole);
    this.title.textContent = local ? `${t.graphOf} ${name(path)}` : t.graphWhole;
    if ((await this.ask()) === null) return;
    const depthField = this.controls.querySelector<HTMLElement>('[data-role="depth"]');
    if (depthField) depthField.hidden = !local;
    this.syncClear();
    this.touched = false;
    this.rebuild();
    markCurrent();
    persistSoon();
  }
  /** The links and the tags, asked of the core; null when another graph was
   *  asked for meanwhile. */
  private async ask(): Promise<string | null> {
    const path = this.path;
    const [edges, tags] = await Promise.all([commands.graph(), commands.listTags()]);
    if (this.path !== path) return null;
    this.edges = edges.status === "ok" ? edges.data.map((e) => [e.from, e.to] as [string, string]) : [];
    this.tags = tags.status === "ok" ? tags.data : [];
    const tagSel = this.controls.querySelector<HTMLSelectElement>('select[data-role="tag"]');
    if (tagSel) {
      tagSel.replaceChildren(h("option", "", t.graphAllTags));
      (tagSel.firstElementChild as HTMLOptionElement).value = "";
      for (const tg of this.tags) {
        const o = h("option", "", `#${tg.name} (${tg.notes.length})`);
        o.value = tg.name;
        o.selected = this.opts.tag === tg.name;
        tagSel.append(o);
      }
    }
    this.missingLinks = null;
    this.missingRefused = false;
    if (!this.opts.existingOnly) await this.askMissing();
    return this.path === path ? path : null;
  }
  /** The links no note answers to, once per load; none when the core will not
   *  say (a shared folder), so the graph is then the existing files. */
  private async askMissing(): Promise<void> {
    if (this.missingLinks) return;
    const r = await commands.graphUnresolved();
    this.missingLinks = r.status === "ok" ? r.data : [];
    this.missingRefused = r.status !== "ok";
  }
  /** Nodes and edges after the filters, then where they stand. `going`: the
   *  same graph with news in it, which goes on from where it is. */
  private rebuild(going = false): void {
    this.syncClear();
    this.drawn = this.signature();
    const local = this.path !== "";
    const boards = allFiles.filter((f) => kindOf(f) === "board" && (this.opts.boards || f === this.path));
    const all = new Set([...allNotes, ...boards]);
    let keep: Set<string>;
    let depthOf = new Map<string, number>();
    if (local) {
      // Breadth-first from the note, both directions, to the depth chosen.
      keep = new Set([this.path]);
      depthOf.set(this.path, 0);
      let frontier = new Set([this.path]);
      for (let d = 1; d <= this.opts.depth && frontier.size > 0; d++) {
        const next = new Set<string>();
        for (const [a, b] of this.edges) {
          for (const [from, to] of [[a, b], [b, a]] as const) {
            if (frontier.has(from) && !keep.has(to) && all.has(to)) {
              keep.add(to);
              depthOf.set(to, d);
              next.add(to);
            }
          }
        }
        frontier = next;
      }
    } else keep = new Set(all);
    const q = this.opts.filter.trim().toLowerCase();
    if (q) {
      const tagQ = q.startsWith("tag:") ? q.slice(4).replace(/^#/, "") : "";
      if (tagQ) {
        const inTag = new Set(this.tags.filter((tg) => tg.name.toLowerCase() === tagQ || tg.name.toLowerCase().startsWith(`${tagQ}/`)).flatMap((tg) => tg.notes));
        keep = new Set(Array.from(keep).filter((p) => inTag.has(p) || p === this.path));
      } else keep = new Set(Array.from(keep).filter((p) => p.toLowerCase().includes(q) || p === this.path));
    }
    if (this.opts.tag) {
      const inTag = new Set(this.tags.filter((tg) => tg.name === this.opts.tag).flatMap((tg) => tg.notes));
      keep = new Set(Array.from(keep).filter((p) => inTag.has(p) || p === this.path));
    }
    const edges: [string, string][] = this.edges.filter(([a, b]) => keep.has(a) && keep.has(b) && a !== b);
    const degree = new Map<string, number>();
    for (const [a, b] of edges) {
      degree.set(a, (degree.get(a) ?? 0) + 1);
      degree.set(b, (degree.get(b) ?? 0) + 1);
    }
    // Notes that do not exist yet, from the notes the filters kept.
    let missing: MissingNode[] = [];
    if (!this.opts.existingOnly && this.missingLinks) {
      const shaped = missingNodes(this.missingLinks, keep, local ? { depthOf, maxDepth: this.opts.depth } : undefined);
      missing = shaped.nodes;
      for (const [a, b] of shaped.edges) {
        edges.push([a, b]);
        degree.set(a, (degree.get(a) ?? 0) + 1);
        degree.set(b, (degree.get(b) ?? 0) + 1);
      }
    }
    if (!this.opts.orphans) keep = new Set(Array.from(keep).filter((p) => (degree.get(p) ?? 0) > 0 || p === this.path));
    const paths = Array.from(keep);
    // The folders' colours are the vault's, the same in every filter.
    const folders = folderKeys([...allNotes, ...boards]);
    const dot = (d: number, centre: boolean): number => (centre ? 10 : 3.5 + Math.min(6.5, Math.sqrt(d) * 1.35));
    const node = (id: string, depth: number, miss?: MissingNode): GNode => {
      const text = shortened(miss ? miss.target : titleOf(id));
      const d = degree.get(id) ?? 0;
      return { id, x: 0, y: 0, degree: d, depth, r: dot(d, id === this.path), folder: miss ? null : keyOf(folders, id), board: !miss && kindOf(id) === "board", text, wide: widthOf(text), ...(miss ? { missing: miss } : {}) };
    };
    const nodes = [...paths.map((id) => node(id, depthOf.get(id) ?? 1)), ...missing.map((m) => node(m.id, m.depth, m))];
    const at = new Map(nodes.map((n, i) => [n.id, i]));
    const shown = edges.filter(([from, to]) => at.has(from) && at.has(to));
    // Two notes that link to each other are one line.
    const once = new Map<string, [number, number]>();
    for (const [from, to] of shown) {
      const i = at.get(from)!, j = at.get(to)!;
      once.set(i < j ? `${i} ${j}` : `${j} ${i}`, [i, j]);
    }
    const nBoards = nodes.filter((n) => n.board).length;
    let counted = st.graphCount(paths.length - nBoards, nBoards, shown.length, missing.length);
    // Every action shows something: the filter turned off in a shared folder says why nothing appeared.
    if (!this.opts.existingOnly && this.missingRefused) counted += ` · ${st.graphMissingShared}`;
    this.count.textContent = counted;
    window.clearTimeout(this.countTimer);
    if (this.countLive.textContent === "") this.countLive.textContent = counted;
    else this.countTimer = window.setTimeout(() => void (this.countLive.textContent = counted), COUNT_PAUSE_MS);
    this.lay({ nodes, links: [...once.values()] }, going);
  }
  /** Where everything stands, worked out out of sight: at once for most
   *  vaults, between the window's frames for a very large one, what was
   *  drawn staying until it is ready. */
  private lay(next: Shape, going: boolean): void {
    window.clearTimeout(this.working);
    const r = this.svg.getBoundingClientRect();
    const was = new Map(going ? this.nodes.map((n) => [n.id, [n.x, n.y] as const]) : []);
    const order = new Map(next.nodes.map((n) => n.folder?.folder ?? "").sort().map((f, i) => [f, i]));
    const steps = arrange({
      size: next.nodes.map((n) => n.r * this.opts.size),
      links: next.links,
      repel: this.opts.repel,
      distance: this.opts.distance,
      depth: next.nodes.map((n) => (n.id === this.path ? 0 : n.depth)),
      centre: this.path === "" ? -1 : next.nodes.findIndex((n) => n.id === this.path),
      group: next.nodes.map((n) => order.get(n.folder?.folder ?? "") ?? 0),
      aspect: r.width > 0 ? Math.max(0.5, Math.min(2.4, r.width / r.height)) : 1.4,
      ...(going ? { was: (i: number) => was.get(next.nodes[i]!.id) ?? null } : {}),
    });
    const go = (room: number): void => {
      const until = performance.now() + room;
      for (;;) {
        const got = steps.next();
        if (got.done) {
          this.busy.hidden = true;
          this.show(next, Array.from(got.value.x, (x, i) => [x, got.value.y[i]!]), going);
          return;
        }
        if (performance.now() > until) break;
      }
      this.busy.hidden = false;
      this.working = window.setTimeout(() => go(SLICE), 0);
    };
    go(FIRST);
  }
  /** The next arrangement drawn: what was here goes to its new place, and
   *  the view to where all of it is seen; at the first, it is just there. */
  private show(next: Shape, to: [number, number][], going: boolean): void {
    this.arrive?.();
    this.stop();
    const old = new Map(this.nodes.map((n) => [n.id, n]));
    const target = next.nodes.map((n, i) => ({ ...n, x: to[i]![0], y: to[i]![1] }));
    const v = going && this.touched ? this.view : this.whole(target);
    const still = old.size === 0 || calm.matches || v === null || next.nodes.length > MANY;
    next.nodes.forEach((n, i) => { const o = still ? undefined : old.get(n.id); [n.x, n.y] = o ? [o.x, o.y] : to[i]!; });
    this.nodes = next.nodes;
    this.links = next.links;
    this.byLinks = this.nodes.map((_, i) => i).sort((a, b) => this.nodes[b]!.degree - this.nodes[a]!.degree || a - b);
    this.unfit = v === null && this.nodes.length > 0;
    this.draw();
    if (still) {
      if (v) this.view = v;
      this.applyView();
      this.names();
    } else this.travel(this.nodes, to, v);
  }
  /** On the way from one arrangement to the next; called, it is there. */
  private arrive: (() => void) | null = null;
  private travel(nodes: GNode[], to: [number, number][], view: View): void {
    this.arrive?.();
    const from = nodes.map((n) => [n.x, n.y] as const);
    const was = this.view;
    const began = performance.now();
    const at = (k: number): void => {
      nodes.forEach((n, i) => { n.x = from[i]![0] + (to[i]![0] - from[i]![0]) * k; n.y = from[i]![1] + (to[i]![1] - from[i]![1]) * k; });
      // The zoom by its ratio: as fast at the start of the way as at its end.
      const zoom = was.zoom * Math.pow(view.zoom / was.zoom, k);
      this.view = { zoom, x: was.x + (view.x - was.x) * k, y: was.y + (view.y - was.y) * k };
      this.put();
      this.applyView();
    };
    let frame = 0;
    this.arrive = () => {
      cancelAnimationFrame(frame);
      this.arrive = null;
      at(1);
      this.names();
    };
    const tick = (): void => {
      const k = Math.min(1, (performance.now() - began) / WAY);
      if (k >= 1) return this.arrive?.();
      at(1 - Math.pow(1 - k, 3));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
  private color(n: GNode): string {
    if (n.id === this.path) return "var(--seal)";
    if (!this.opts.colors || !n.folder) return "var(--brass)";
    return `oklch(62% 0.13 ${n.folder.hue})`;
  }
  private radius(n: GNode): number {
    return n.r * this.opts.size;
  }
  private restyle(): void {
    for (const { g, n } of this.dots) this.shape(g, n);
    this.names();
  }
  /** A note a dot, a board a square: apart by more than the colour. */
  private shape(g: SVGGElement, n: GNode): void {
    const r = this.radius(n);
    g.style.setProperty("--r", String(r));
    const mark = g.querySelector("circle, rect");
    if (mark instanceof SVGCircleElement) mark.setAttribute("r", String(r));
    else if (mark) for (const [k, v] of Object.entries({ x: -r, y: -r, width: 2 * r, height: 2 * r, rx: r * 0.35 })) mark.setAttribute(k, String(v));
  }
  private readonly edgesDrawn = document.createElementNS(NS, "path");
  private readonly edgesLit = document.createElementNS(NS, "path");
  private readonly dotsIn = document.createElementNS(NS, "g");
  private dots: Dot[] = [];
  /** The notes by how many links they have: who is named first. */
  private byLinks: number[] = [];
  /** The note lit, and those shown with it (its neighbours, or a folder's). */
  private lit = -1;
  private shown: Set<number> | null = null;
  /** The folder kept lit from the legend. */
  private folderLit: string | null = null;
  private toggle: HTMLButtonElement | null = null;
  /** The last click on a node, kept here because centring redraws the nodes. */
  private lastTap: Tap = null;
  /** The notes and lines of an arrangement, made anew. */
  private draw(): void {
    this.lit = -1;
    this.shown = null;
    this.svg.classList.remove("lighting");
    const near = this.nodes.map(() => new Set<number>());
    for (const [a, b] of this.links) { near[a]!.add(b); near[b]!.add(a); }
    this.dots = this.nodes.map((n, i) => {
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", `node${n.id === this.path ? " center" : ""}${n.missing ? " missing" : ""}${n.board ? " board" : ""}`);
      g.setAttribute("data-id", n.id);
      g.id = `${this.title.id}-n${i}`;
      // Its note where the pointer rests, and under a finger held still
      // (ADR 0085 items 2 and 5). A note that does not exist has none.
      if (!n.missing && !n.board) {
        g.setAttribute("data-preview-path", n.id);
        g.setAttribute("data-preview-press", "");
      }
      // What the pointer meets is wider than what is seen.
      const reach = document.createElementNS(NS, "ellipse");
      reach.setAttribute("class", "reach");
      reach.setAttribute("rx", "1");
      reach.setAttribute("ry", "1");
      const mark = document.createElementNS(NS, n.board ? "rect" : "circle");
      // A note that does not exist yet is hollow and dashed (css), not only
      // another colour (A11Y.12).
      if (!n.missing) mark.style.fill = this.color(n);
      const label = document.createElementNS(NS, "text");
      label.textContent = n.text;
      g.append(reach, mark, label);
      this.shape(g, n);
      this.wireNode(g, n, i);
      // From the keyboard the graph is one Tab stop (its stage, see onKey);
      // the notes are named and reached through it.
      g.setAttribute("role", "button");
      g.setAttribute("aria-label", this.said(n));
      return { g, n, near: near[i]! };
    });
    this.put();
    this.dotsIn.replaceChildren(...this.dots.map((d) => d.g));
    this.cur = firstCurrent(this.nodes, this.path, this.cur);
    this.markCurrent(false);
    this.drawLegend();
    if (this.folderLit !== null) this.lightFolder(this.folderLit);
  }
  /** Everything where it stands now. All the lines are one shape: a vault's
   *  thousands of links cost the engine one drawing. */
  private put(): void {
    for (const { g, n } of this.dots) g.setAttribute("transform", `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`);
    this.edgesDrawn.setAttribute("d", this.linesOf(this.links));
    this.putLit();
  }
  /** The lines of the note lit; with none, those of the note the graph is
   *  about, quieter. */
  private putLit(): void {
    const of = this.lit >= 0 ? this.lit : this.shown || this.path === "" ? -1 : this.nodes.findIndex((n) => n.id === this.path);
    this.edgesLit.setAttribute("d", of < 0 ? "" : this.linesOf(this.links.filter(([a, b]) => a === of || b === of)));
  }
  private linesOf(links: readonly [number, number][]): string {
    return links.map(([a, b]) => {
      const p = this.nodes[a]!, q = this.nodes[b]!;
      return `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    }).join("");
  }
  /** A note and its neighbours lit and named, the rest dimmed, by the pointer
   *  or the keyboard alike; null puts all of it back. */
  private light(i: number | null): void {
    const on = i !== null && this.dots[i] !== undefined;
    if (!on && this.folderLit !== null) return this.lightFolder(this.folderLit);
    this.lit = on ? i : -1;
    this.lightOnly(on ? new Set([i, ...this.dots[i]!.near]) : null);
    this.putLit();
  }
  private lightFolder(folder: string): void {
    this.lit = -1;
    this.lightOnly(new Set(this.nodes.flatMap((n, i) => (n.folder?.folder === folder ? [i] : []))));
    this.putLit();
  }
  private lightOnly(shown: Set<number> | null): void {
    this.shown = shown;
    this.svg.classList.toggle("lighting", shown !== null);
    this.dots.forEach((d, i) => d.g.classList.toggle("dim", shown !== null && !shown.has(i)));
    this.names();
  }
  private wireNode(g: SVGGElement, n: GNode, i: number): void {
    let moved = false;
    g.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      moved = false;
      const start = { x: e.clientX, y: e.clientY, nx: n.x, ny: n.y };
      let drag: ((x: number, y: number) => void) | null = null;
      g.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent): void => {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) <= 3) return;
        if (!moved) { moved = true; this.arrive?.(); start.nx = n.x; start.ny = n.y; drag = this.drag(i); }
        drag?.(start.nx + dx / this.view.zoom, start.ny + dy / this.view.zoom);
      };
      const up = (): void => {
        g.removeEventListener("pointermove", move);
        g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up);
        this.letGo?.();
      };
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerup", up);
      g.addEventListener("pointercancel", up);
    });
    // A click centres the graph on the note; a second on it, inside the
    // double-click interval, opens it (a hollow one: makes it). Both mouse
    // and touch arrive as `click`; a drag does neither. The graph waits for
    // the second click before it moves: the note must still be under it.
    g.addEventListener("click", () => {
      if (moved) return;
      this.cur = n.id;
      this.markCurrent(false);
      const r = tapKind(this.lastTap, n.id, performance.now());
      this.lastTap = r.last;
      window.clearTimeout(this.centring);
      if (r.kind === "double") this.openNode(n);
      else if (!n.missing && n.id !== this.path) this.centring = window.setTimeout(() => void this.load(n.id), DOUBLE_CLICK_MS);
    });
    g.addEventListener("mouseenter", () => this.light(i));
    g.addEventListener("mouseleave", () => this.light(null));
  }
  private centring = 0;
  /** The folders' colours, each a button that keeps its notes lit. */
  private drawLegend(): void {
    this.legend.replaceChildren();
    const row = (mark: HTMLElement, text: string, tag: "span" | "button" = "span"): HTMLElement => {
      const el = h(tag, "graph-legend-item");
      el.append(mark, h("span", "", text));
      this.legend.append(el);
      return el;
    };
    if (this.opts.colors) {
      const here = new Map(this.nodes.flatMap((n) => (n.folder ? [[n.folder.folder, n.folder] as const] : [])));
      if (this.folderLit !== null && !here.has(this.folderLit)) this.folderLit = null;
      for (const f of [...here.values()].sort((a, b) => (a.folder < b.folder ? -1 : 1))) {
        const dot = h("span", "graph-legend-dot");
        dot.style.background = `oklch(62% 0.13 ${f.hue})`;
        const b = row(dot, f.label, "button") as HTMLButtonElement;
        b.type = "button";
        b.title = f.folder;
        b.setAttribute("aria-pressed", String(this.folderLit === f.folder));
        b.addEventListener("click", () => {
          this.folderLit = this.folderLit === f.folder ? null : f.folder;
          for (const o of this.legend.querySelectorAll("button")) o.setAttribute("aria-pressed", String(o === b && this.folderLit !== null));
          if (this.folderLit === null) this.light(null);
          else this.lightFolder(this.folderLit);
        });
      }
    } else this.folderLit = null;
    if (this.nodes.some((n) => n.board)) row(h("span", "graph-legend-dot square"), st.graphBoardLegend);
    if (this.nodes.some((n) => n.missing)) row(h("span", "graph-legend-dot missing"), st.graphMissingLegend);
  }
  /** A note that does not exist yet, made — once the person says yes — in the
   *  folder of the first note that links to it and opened (the way a click on
   *  its link does). */
  private async make(m: MissingNode): Promise<void> {
    // A click, an Enter or a double click on a hollow node is easy to give
    // by accident: it asks first (G.1b, decided 2026-10-21).
    if (!(await ask(st.graphMakeAsk(m.target), { yes: st.graphMakeYes, no: t.cancel }))) return;
    const made = await createNote(dirOf(m.from[0] ?? ""), m.target, this.pane);
    if (made !== "exists" && this.el.isConnected) void this.load(this.path);
  }
  /** A note in the hand: it goes where the pointer does, and the notes it is
   *  linked to follow, all the others still. With reduced motion, or in a
   *  group of thousands, only the note itself moves. */
  private drag(i: number): (x: number, y: number) => void {
    this.stop();
    const n = this.nodes[i]!;
    const group = groups(this.nodes.length, this.links).find((g) => g.includes(i)) ?? [i];
    let latest = { x: n.x, y: n.y };
    if (calm.matches || group.length < 2 || group.length > MANY) {
      this.letGo = () => { this.letGo = null; };
      return (x, y) => { n.x = x; n.y = y; this.put(); };
    }
    const at = new Map(group.map((id, k) => [id, k]));
    const sim = new Sim(group.length, this.links.flatMap(([a, b]) => (at.has(a) ? [[at.get(a)!, at.get(b)!] as const] : [])), this.opts.repel, this.opts.distance);
    group.forEach((id, k) => { sim.x[k] = this.nodes[id]!.x; sim.y[k] = this.nodes[id]!.y; });
    sim.mid = { x: sim.x.reduce((m, v) => m + v, 0) / group.length, y: sim.y.reduce((m, v) => m + v, 0) / group.length };
    sim.pin = at.get(i)!;
    if (this.path !== "") {
      const c = this.nodes.findIndex((o) => o.id === this.path);
      if (at.has(c) && c !== i) sim.mid = { x: this.nodes[c]!.x, y: this.nodes[c]!.y };
      if (at.has(c)) sim.rings = ringsOf(group.map((id) => (id === c ? 0 : this.nodes[id]!.depth)), this.opts.distance);
    }
    let alpha = 0.12;
    let held = true;
    const tick = (): void => {
      if (held) { sim.x[sim.pin] = latest.x; sim.y[sim.pin] = latest.y; }
      else alpha *= 0.9;
      sim.step(alpha);
      group.forEach((id, k) => { this.nodes[id]!.x = sim.x[k]!; this.nodes[id]!.y = sim.y[k]!; });
      this.put();
      if (alpha > 0.01) this.raf = requestAnimationFrame(tick);
      else { this.raf = 0; this.names(); }
    };
    this.raf = requestAnimationFrame(tick);
    this.letGo = () => { this.letGo = null; held = false; };
    return (x, y) => { latest = { x, y }; };
  }
  /** The note in the hand let go: it stays by where it was left. */
  private letGo: (() => void) | null = null;
  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  override destroy(): void {
    this.sized.disconnect();
    for (const w of [this.countTimer, this.working, this.news, this.centring]) window.clearTimeout(w);
    cancelAnimationFrame(this.naming);
    this.arrive?.();
    this.stop();
  }
}
