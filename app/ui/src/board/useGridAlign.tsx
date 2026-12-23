// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid aligner (the maintainer's decisions of 2026-11-19, A1–A13; it
// replaces "Cena e grade…"'s two clicks over one cell and its modal over a
// dimmed map): a narrow panel at the board's right (a strip under the
// scene's bar until 2026-12-22, over the very map) — on a phone a bottom
// sheet of at most a third of the height, in the same order — while the
// map stays at full opacity and the grid is drawn live over it in the
// two-tone aligning ink (sceneDraw.ts `align`). The guess comes first, in
// the decided order (gridGuess.ts: UVTT, the file's name, the picture's
// analysis in a worker when the setting lets it, the picture's size only
// as a suggestion's chip), with its reason; the person then corrects it by
// hand: dragging anywhere moves the grid (Space, the middle button or two
// fingers move the view), the handles move it and size its cell about the
// last point placed, the arrows, + and − and [ ] step it, *Medir N casas*
// measures over many cells, a ×4 loupe follows a drag, *Cantos* shows the
// four corners. A live count says how many of the map's lines the grid
// lies on. Nothing is written until *Pronto*: one write, one undo step, so
// nobody else sees the nudges (A12). Esc or *Cancelar* leaves the grid as
// it was.

import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Box, type Drift, type Grid, type Pt, type Scene, defaultGrid, gridless, isGridless } from "./scene";
import { type MapFrame, type AlignType, cellsBetween, controlKeeps, cornerNodes, fromPicture, grown, handlesOf, keyStep, measured, moved, nodeNear, pixelOf, resized, sizeDragged, tidy, toPicture, turned, withPictureCell } from "./gridAlignModel";
import { type ClientGuess, detectGrid, dropSupport, edgesFor, supportOf } from "./gridDetectClient";
import { decide, readName, sizeSuggestions, type Reason } from "./gridGuess";
import { type GridAlignStrings, gridAlignStrings } from "./gridAlignStrings";
import { GridAlignStrip, type StripState } from "./gridAlignStrip";
import { type ViewNow, drawGrids } from "./sceneDraw";
import { pictureBlob } from "./pictureBlob";
import { isVideoFile } from "./videoMap";
import { frameBlob } from "./videoPoster";
import { spaceHeld } from "./boardNav";
import { fitRect } from "./play";
import { type BoardHost } from "./types";

/** A scene as the aligner reads it (sceneLayer.tsx's `Live`). */
export type AlignLive = { id: string; name: string; box: Box; scene: Scene; map: { id: string; box: Box; file: string } | null; drift: Drift };

/** What is left clear round a scene just made, a share of the view. */
const FIT_PAD = 0.08;

/** Why the aligner opened: a scene just made (the guess run), the bar's
 *  *Grade* or a drift's badge (the grid as it is). */
export type AlignWhy = "made" | "bar" | "drift";

/** What the scene layer draws while aligning: this scene's preview grid,
 *  in the aligning ink unless the look is being judged. */
export type AlignPreview = { id: string; grid: Grid | null; align: boolean };

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  phone: boolean;
  watch: (cb: (v: ViewNow) => void) => () => void;
  live: RefObject<ViewNow>;
  paint: () => void;
  /** The scenes as the layer last read them (drawn and placed from). */
  scenes: readonly AlignLive[];
  hashOf: (file: string) => Promise<string | null>;
  /** The grid saved: one write of the scene, its anchor refreshed. */
  save: (s: AlignLive, grid: Grid | null) => void;
  /** "Mais da cena…": the scene's dialog. */
  more: (id: string) => void;
  follow: (s: AlignLive) => void;
  keep: (s: AlignLive) => void;
};

type Drag =
  | { kind: "move"; from: Pt; grid: Grid; pivot: Pt | null; id: number }
  | { kind: "size"; pivot: Pt; id: number }
  | { kind: "pan"; from: [number, number]; scroll: [number, number]; id: number };

type Session = {
  id: string;
  /** The grid on entering (Cancel and Esc put it back: nothing was written). */
  was: Grid | null;
  grid: Grid;
  type: AlignType;
  pivot: Pt | null;
  linked: boolean;
  frame: MapFrame | null;
  reason: Reason | null;
  suggestions: number[];
  busy: boolean;
  handle: number | null;
  hits: { hit: number; lines: number } | null;
  measuring: { a: Pt | null; b: Pt | null; n: number; m: number } | null;
  corners: boolean;
  look: boolean;
  said: string;
  /** A scene just made: no guess found opens it on "Sem grade". */
  fresh: boolean;
  /** Changed by hand since the last guess was asked. */
  touched: boolean;
  /** Alinhar's tools unfolded: folded when the grid already lies on its
   *  map (an imported map's, or one aligned before), which then needs only
   *  its scale (2026-11-26). */
  tools: boolean;
};

const LOUPE = 132;
const LOUPE_ZOOM = 4;
const CORNER = 96;
/** A phone's corners, smaller: four in a row on 390 px. */
const CORNER_PHONE = 72;
const CORNER_ZOOM = 3;
/** The phone's sheet takes at most this share of the view's height. */
export const SHEET_SHARE = 0.34;
/** What the panel takes of the board's right side (`.board-grid-strip`). */
const PANEL_PX = 340;

/** The picture of the map, decoded once a session (the loupe and the corners). */
type Pic = { bmp: ImageBitmap | null; w: number; h: number };

export function useGridAlign({ api, host, phone, watch, live, paint, scenes, hashOf, save, more, follow, keep }: Deps): {
  on: boolean;
  open: (id: string, why: AlignWhy) => void;
  close: () => void;
  preview: () => AlignPreview | null;
  layer: JSX.Element | null;
} {
  const gs: GridAlignStrings = useMemo(() => gridAlignStrings(host.lang), [host.lang]);
  const [s, setS] = useState<Session | null>(null);
  const sRef = useRef<Session | null>(null);
  sRef.current = s;
  const pic = useRef<Pic>({ bmp: null, w: 0, h: 0 });
  const abort = useRef<AbortController | null>(null);
  const [view, setView] = useState<ViewNow | null>(null);
  const drag = useRef<Drag | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number; touch: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const loupeImg = useRef<HTMLCanvasElement>(null);
  const loupeGrid = useRef<HTMLCanvasElement>(null);

  const update = useCallback((f: (was: Session) => Session): void => {
    setS((was) => (was ? f(was) : was));
  }, []);
  /** The strip's line when nothing is being done: what the hand can do now. */
  const idle = (x: Session): string => (!sceneOf(x.id)?.map ? gs.noMap : x.type === "none" ? gs.readyNone : gs.ready);
  /** A change by the person's hand: a guess that comes later never lays
   *  itself over it (its reason and chips still shown). */
  const edit = useCallback((f: (was: Session) => Session): void => {
    setS((was) => (was ? { ...f(was), touched: true } : was));
  }, []);

  // The view followed while open: the handles and the loupe stay on the map.
  useEffect(() => {
    if (!s) return;
    setView(live.current ? { ...live.current } : null);
    return watch((v) => setView({ ...v }));
  }, [s?.id, watch, live]);
  // The layer takes the keys as it opens (the arrows, Enter, Esc).
  useEffect(() => {
    if (s) root.current?.focus({ preventScroll: true });
  }, [s?.id]);
  // The preview is drawn by the scene layer: told at each change.
  useEffect(() => {
    paint();
  }, [s?.grid, s?.type, s?.look, paint]);

  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const sceneOf = (id: string): AlignLive | undefined => scenesRef.current.find((x) => x.id === id);
  const auto = (): boolean => (host.prefs.gridDetect ?? (phone ? "ask" : "auto")) === "auto";

  /** The guess laid on the map (or "Sem grade" when none). */
  const apply = (sess: Session, g: ClientGuess | { grid: ClientGuess["grid"]; reason: Reason; suggestions: number[] }): Session => {
    const frame = sess.frame;
    const said = gs.reason(g.reason, host.lang, isVideoFile(sceneOf(sess.id)?.map?.file ?? ""));
    if (sess.touched) return { ...sess, reason: g.reason, suggestions: g.suggestions, busy: false, said: said || sess.said };
    if (!g.grid || !frame) return { ...sess, reason: g.reason, suggestions: g.suggestions, busy: false, said: said || gs.ready, type: sess.fresh && g.reason.kind !== "cancelled" ? "none" : sess.type };
    const found = fromPicture(g.grid, frame, sess.grid);
    // Width and height within 0.1 % of each other: one cell (the analysis's noise).
    const grid = Math.abs(found.size - found.sizeY) <= found.size * 0.001 ? { ...found, sizeY: found.size } : found;
    return { ...sess, grid, type: grid.type, reason: g.reason, suggestions: g.suggestions, busy: false, pivot: null, linked: Math.abs(grid.size - grid.sizeY) <= grid.size * 0.001, said };
  };

  // A video map is read as its still frame (M6 of 2026-11-21).
  const mapBlob = (file: string): Promise<Blob | null> => (isVideoFile(file) ? frameBlob(host.fileSrc(file)) : pictureBlob(host.fileSrc(file)));

  const detect = async (id: string, analyse: boolean, lay = true): Promise<void> => {
    const sc = sceneOf(id);
    if (!sc?.map) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    const blob = await mapBlob(sc.map.file);
    if (ac.signal.aborted || sRef.current?.id !== id) return;
    const w = pic.current.w;
    const h = pic.current.h;
    if (!blob) return update((x) => ({ ...x, busy: false, said: gs.reason({ kind: "unreadable" }, host.lang, isVideoFile(sc.map?.file ?? "")) }));
    if (!analyse) {
      // The name and the size alone (pure, cheap); the edges for the live
      // count in the worker, with no analysis.
      const g = decide({ name: readName(sc.map.file, w, h), suggestions: w && h ? sizeSuggestions(w, h) : [] });
      // A grid already set is never replaced by a guess: its picture's
      // sizes are offered as chips only.
      update((x) => (lay ? apply(x, g) : { ...x, suggestions: g.suggestions }));
      const e = await edgesFor(blob);
      if (e && sRef.current?.id === id) update((x) => ({ ...x, handle: e.handle }));
      return;
    }
    update((x) => ({ ...x, busy: true, said: gs.detecting }));
    const hash = await hashOf(sc.map.file);
    const g = await detectGrid(blob, sc.map.file, { ...(hash ? { hash } : {}), width: w, height: h, rotation: true, budgetMs: 3000, signal: ac.signal });
    if (ac.signal.aborted || sRef.current?.id !== id) return;
    update((x) => ({ ...apply(x, g), handle: g.handle ?? x.handle }));
    if (g.handle === null && sRef.current?.handle == null) {
      const e = await edgesFor(blob);
      if (e && sRef.current?.id === id) update((x) => ({ ...x, handle: e.handle }));
    }
  };

  const open = (id: string, why: AlignWhy): void => {
    const sc = sceneOf(id);
    if (!sc) return;
    const was = sc.scene.grid;
    const none = isGridless(was);
    const grid = tidy(was ? { ...was, shown: true, snap: was.snap || none } : defaultGrid(host.lang));
    const box: Box | null = sc.map ? { x: sc.map.box.x - sc.box.x, y: sc.map.box.y - sc.box.y, width: sc.map.box.width, height: sc.map.box.height } : null;
    // Lies on its map as it was aligned (Watabou's and Universal VTT's
    // imports write the anchor with the grid; *Pronto* refreshes it).
    const lies = why === "bar" && !none && sc.map !== null && sc.scene.anchor !== null && sc.drift === "ok";
    const first: Session = {
      id,
      was,
      grid: none && was ? { ...grid, snap: true } : grid,
      type: none ? "none" : grid.type,
      pivot: null,
      linked: Math.abs(grid.size - grid.sizeY) <= grid.size * 0.001,
      frame: null,
      reason: null,
      suggestions: [],
      busy: false,
      handle: null,
      hits: null,
      measuring: null,
      corners: false,
      look: false,
      said: !sc.map ? gs.noMap : none ? gs.readyNone : gs.ready,
      fresh: why === "made",
      touched: false,
      tools: !lies,
    };
    setS(first);
    sRef.current = first;
    pic.current = { bmp: null, w: 0, h: 0 };
    // A sheet (a phone, or a pane under 640 px as the panel's container
    // query has it), or the panel at the right: the map's middle clear of it.
    clearOf(sc, phone || (live.current?.width ?? Infinity) <= 640);
    if (!sc.map || !box) return;
    const file = sc.map.file;
    void (async () => {
      const blob = await mapBlob(file);
      let bmp: ImageBitmap | null = null;
      try {
        bmp = blob ? await createImageBitmap(blob) : null;
      } catch {
        bmp = null;
      }
      if (sRef.current?.id !== id) return bmp?.close();
      pic.current = { bmp, w: bmp?.width ?? 0, h: bmp?.height ?? 0 };
      const frame: MapFrame | null = bmp ? { box, width: bmp.width, height: bmp.height } : null;
      update((x) => ({ ...x, frame }));
      // A scene just made: the guess first (the analysis when the setting
      // lets it); the bar or a drift's badge: the grid as it is, its names
      // and sizes as suggestions, the analysis on *Detectar*.
      if (why === "made") await detect(id, auto());
      else await detect(id, false, false);
    })();
  };

  const openRef = useRef(open);
  openRef.current = open;

  /** The strip put away: the grid kept as set, or left as it was, said
   *  unless another act of it is what is being done (`quiet`). */
  const finish = (keepIt: boolean, quiet = false): void => {
    const cur = sRef.current;
    abort.current?.abort();
    if (cur) dropSupport(cur.handle);
    pic.current.bmp?.close();
    pic.current = { bmp: null, w: 0, h: 0 };
    drag.current = null;
    setPointer(null);
    setS(null);
    sRef.current = null;
    paint();
    if (!cur) return;
    if (!keepIt) {
      if (!quiet) host.status(gs.cancelled);
      return;
    }
    const sc = sceneOf(cur.id);
    if (!sc) return;
    const g = tidy(cur.grid);
    save(sc, cur.type === "none" ? gridless(host.lang, g) : { ...g, type: cur.type, shown: true });
    // A scene just made is left whole in view, to be played on (a map as
    // large as a card was a stamp in the middle of the board, 2026-12-22).
    const v = live.current;
    if (cur.fresh && v && v.width > 0) {
      const c = fitRect(sc.box, v.width, v.height, FIT_PAD);
      api.current?.updateScene({ appState: { scrollX: c.scrollX, scrollY: c.scrollY, zoom: { value: c.zoom } } as never, captureUpdate: CaptureUpdateAction.NEVER });
    }
    host.status(gs.saved);
  };

  /** The map's middle, where the handles are, out from under a phone's
   *  sheet; and out from under the panel, only when it stood there. */
  const clearOf = (sc: AlignLive, sheet: boolean): void => {
    const a = api.current;
    const v = live.current;
    if (!a || !v || v.zoom <= 0) return;
    const b = sc.map?.box ?? sc.box;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (sheet) {
      const free = v.height * (1 - SHEET_SHARE);
      return a.updateScene({ appState: { scrollX: v.width / 2 / v.zoom - cx, scrollY: free / 2 / v.zoom - cy } as never });
    }
    const free = v.width - PANEL_PX;
    const right = (cx + v.scrollX) * v.zoom + 3 * (sc.scene.grid?.size ?? 50) * v.zoom;
    if (right > free && free > 0) a.updateScene({ appState: { scrollX: free / 2 / v.zoom - cx } as never });
  };

  // The live count of the map's lines the grid lies on, after each change.
  useEffect(() => {
    if (!s || s.handle === null || !s.frame || s.type === "none") return;
    let gone = false;
    const id = window.requestAnimationFrame(() => {
      void supportOf(s.handle, toPicture({ ...s.grid, type: s.type === "none" ? s.grid.type : s.type }, s.frame as MapFrame)).then((r) => {
        if (!gone && r) update((x) => ({ ...x, hits: { hit: r.hit, lines: r.lines } }));
      });
    });
    return () => {
      gone = true;
      window.cancelAnimationFrame(id);
    };
  }, [s?.grid, s?.handle, s?.frame, s?.type]);

  const boardAt = (clientX: number, clientY: number): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX, clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const relOf = (p: Pt): Pt | null => {
    const sc = sRef.current ? sceneOf(sRef.current.id) : undefined;
    return sc ? [p[0] - sc.box.x, p[1] - sc.box.y] : null;
  };
  const step = (): [number, number] => pixelOf(sRef.current?.frame ?? null);
  /** Where the handles start: the map card's box in the scene, else the scene's. */
  const areaOf = (x: Session): Box => {
    const sc0 = sceneOf(x.id);
    return x.frame?.box ?? { x: 0, y: 0, width: sc0?.box.width ?? 0, height: sc0?.box.height ?? 0 };
  };
  const pivotOf = (x: Session): Pt => x.pivot ?? handlesOf(x.grid, null, areaOf(x)).move;

  const onKey = (e: React.KeyboardEvent): void => {
    const cur = sRef.current;
    if (!cur) return;
    // A text field keeps every key; a slider, a checkbox or a list all but Esc and Enter.
    const t = e.target as HTMLElement;
    if (t !== e.currentTarget && controlKeeps(t.tagName, t instanceof HTMLInputElement ? t.type : "", e.key)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (cur.measuring) return update((x) => ({ ...x, measuring: null, said: idle(x) }));
      return finish(false);
    }
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      return finish(true);
    }
    const k = keyStep(e.key, e.shiftKey, e.altKey);
    if (!k || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    const [kx, ky] = step();
    const pivot = pivotOf(cur);
    if (k.move) edit((x) => ({ ...x, grid: moved(x.grid, k.move![0] * kx, k.move![1] * ky) }));
    if (k.grow) edit((x) => ({ ...x, grid: grown(x.grid, pivot, k.grow! * kx) }));
    if (k.turn) edit((x) => ({ ...x, grid: turned(x.grid, pivot, x.grid.angle + k.turn!) }));
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    const cur = sRef.current;
    if (!cur || e.target !== e.currentTarget) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (spaceHeld()) return;
    const p = boardAt(e.clientX, e.clientY);
    const rel = p ? relOf(p) : null;
    if (!rel) return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    if (cur.measuring) {
      const at = rel;
      if (!cur.measuring.a) return update((x) => ({ ...x, measuring: { ...x.measuring!, a: at }, said: gs.measureSecond }));
      const nm = cellsBetween(cur.grid, cur.measuring.a, at);
      update((x) => ({ ...x, measuring: { ...x.measuring!, b: at, n: Math.max(cur.type === "square" ? 0 : 1, nm.n), m: nm.m }, said: gs.measureCount }));
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // A phone has no Space: one finger off the handles moves the view; and
    // so does any drag while Alinhar is folded (the grid already lies on
    // its map: never moved by a slip of the hand).
    if (e.pointerType === "touch" || !cur.tools) {
      const v = live.current;
      drag.current = { kind: "pan", from: [e.clientX, e.clientY], scroll: [v?.scrollX ?? 0, v?.scrollY ?? 0], id: e.pointerId };
      return;
    }
    drag.current = { kind: "move", from: rel, grid: cur.grid, pivot: cur.pivot, id: e.pointerId };
    setPointer({ x: e.clientX, y: e.clientY, touch: false });
  };
  const onHandleDown = (kind: "move" | "size") => (e: React.PointerEvent<HTMLElement>): void => {
    const cur = sRef.current;
    if (!cur) return;
    e.preventDefault();
    e.stopPropagation();
    const p = boardAt(e.clientX, e.clientY);
    const rel = p ? relOf(p) : null;
    if (!rel) return;
    root.current?.focus({ preventScroll: true });
    root.current?.setPointerCapture(e.pointerId);
    const h = handlesOf(cur.grid, cur.pivot, areaOf(cur));
    drag.current = kind === "move" ? { kind: "move", from: rel, grid: cur.grid, pivot: h.move, id: e.pointerId } : { kind: "size", pivot: h.move, id: e.pointerId };
    if (kind === "move") update((x) => ({ ...x, pivot: h.move }));
    setPointer({ x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" });
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.kind === "pan") {
      const a = api.current;
      const v = live.current;
      if (!a || !v) return;
      a.updateScene({ appState: { scrollX: d.scroll[0] + (e.clientX - d.from[0]) / v.zoom, scrollY: d.scroll[1] + (e.clientY - d.from[1]) / v.zoom } as never });
      return;
    }
    const p = boardAt(e.clientX, e.clientY);
    const rel = p ? relOf(p) : null;
    if (!rel) return;
    setPointer({ x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" });
    if (d.kind === "move") {
      const dx = rel[0] - d.from[0];
      const dy = rel[1] - d.from[1];
      edit((x) => ({ ...x, grid: moved(d.grid, dx, dy), pivot: d.pivot ? [d.pivot[0] + dx, d.pivot[1] + dy] : x.pivot }));
    } else edit((x) => ({ ...x, grid: sizeDragged(x.grid, d.pivot, rel, x.linked) }));
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setPointer(null);
    if (d.kind === "move") {
      const p = boardAt(e.clientX, e.clientY);
      const rel = p ? relOf(p) : null;
      // The last point placed: the intersection the drag let go nearest.
      if (rel) update((x) => ({ ...x, pivot: nodeNear(x.grid, rel) }));
    }
  };

  // The loupe: the map's own pixels under the pointer at ×4, the preview
  // grid in the aligning ink over them; above the finger on a touch.
  useEffect(() => {
    const cur = s;
    const v = view;
    const im = loupeImg.current;
    const gr = loupeGrid.current;
    if (!cur || !v || !pointer || !im || !gr) return;
    const sc = sceneOf(cur.id);
    if (!sc) return;
    const host_ = root.current?.getBoundingClientRect();
    const p = boardAt(pointer.x, pointer.y);
    if (!p || !host_) return;
    const dpr = window.devicePixelRatio || 1;
    const zl = v.zoom * LOUPE_ZOOM;
    paintZoomed(im, gr, sc, cur, p, zl, LOUPE, dpr, pic.current, host.dark() ? 0.02 : 0.9);
  }, [pointer, s?.grid, view]);

  const preview = (): AlignPreview | null => {
    const cur = sRef.current;
    if (!cur) return null;
    return { id: cur.id, grid: cur.type === "none" ? null : { ...cur.grid, type: cur.type, shown: true }, align: !cur.look };
  };

  const sc = s ? sceneOf(s.id) : undefined;
  const v = view;
  const toScreen = (rel: Pt): { left: number; top: number } | null => (sc && v ? { left: (sc.box.x + rel[0] + v.scrollX) * v.zoom, top: (sc.box.y + rel[1] + v.scrollY) * v.zoom } : null);
  const handles = s && s.tools && s.type !== "none" && !s.measuring ? handlesOf({ ...s.grid, type: s.type }, s.pivot, s.frame?.box ?? (sc ? { x: 0, y: 0, width: sc.box.width, height: sc.box.height } : { x: 0, y: 0, width: 0, height: 0 })) : null;
  const hMove = handles ? toScreen(handles.move) : null;
  const hSize = handles ? toScreen(handles.size) : null;
  const marks = s?.measuring ? [s.measuring.a, s.measuring.b].flatMap((p) => (p ? [toScreen(p)] : [])) : [];

  const state: StripState | null = s && sc
    ? {
        name: sc.name,
        type: s.type,
        grid: s.grid,
        frame: s.frame,
        mapped: sc.map !== null && sc.map !== undefined,
        linked: s.linked,
        busy: s.busy,
        said: s.said,
        hits: s.hits,
        suggestions: s.frame ? s.suggestions : [],
        measuring: s.measuring,
        corners: s.corners,
        look: s.look,
        drift: sc.drift,
        tools: s.tools,
      }
    : null;

  const strip = state && sc && s ? (
    <GridAlignStrip
      gs={gs}
      lang={host.lang}
      phone={phone}
      state={state}
      corners={s.corners ? cornerNodes({ ...s.grid, type: s.type === "none" ? s.grid.type : s.type }, s.frame?.box ?? { x: 0, y: 0, width: sc.box.width, height: sc.box.height }) : null}
      drawCorner={(im, gr, at) => {
        const v0 = live.current;
        if (!v0) return;
        paintZoomed(im, gr, sc, s, [sc.box.x + at[0], sc.box.y + at[1]], v0.zoom * CORNER_ZOOM, phone ? CORNER_PHONE : CORNER, window.devicePixelRatio || 1, pic.current, host.dark() ? 0.02 : 0.9);
      }}
      cornerPx={phone ? CORNER_PHONE : CORNER}
      onTools={(on) => update((x) => ({ ...x, tools: on, measuring: on ? x.measuring : null, corners: on ? x.corners : false, said: !on && x.measuring ? idle(x) : x.said }))}
      onScale={(patch) => update((x) => ({ ...x, grid: { ...x.grid, ...patch } }))}
      onType={(t) => edit((x) => ((y) => ({ ...y, said: x.measuring || (t === "none") === (x.type === "none") ? x.said : idle(y) }))({ ...x, type: t, grid: t === "none" ? x.grid : { ...x.grid, type: t } }))}
      onCell={(size, sizeY) => edit((x) => ({ ...x, grid: resized(x.grid, pivotOf(x), size, sizeY) }))}
      onGrow={(by) => edit((x) => ({ ...x, grid: grown(x.grid, pivotOf(x), by * step()[0]) }))}
      onLinked={(on) => edit((x) => ({ ...x, linked: on, grid: on ? resized(x.grid, pivotOf(x), x.grid.size, x.grid.size) : x.grid }))}
      onAngle={(a) => edit((x) => ({ ...x, grid: turned(x.grid, pivotOf(x), a) }))}
      onNudge={(dx, dy) => {
        const [kx, ky] = step();
        edit((x) => ({ ...x, grid: moved(x.grid, dx * kx, dy * ky) }));
      }}
      onDetect={() => {
        // Asked for: the guess may lay itself over the hand's changes.
        update((x) => ({ ...x, touched: false }));
        void detect(s.id, true);
      }}
      onMeasure={() => update((x) => ({ ...x, measuring: x.measuring ? null : { a: null, b: null, n: 0, m: 0 }, said: x.measuring ? idle(x) : gs.measureFirst }))}
      onMeasureCells={(n, m) => update((x) => (x.measuring ? { ...x, measuring: { ...x.measuring, n, m } } : x))}
      onMeasureApply={() =>
        edit((x) => {
          const me = x.measuring;
          if (!me?.a || !me.b) return x;
          const g = measured({ ...x.grid, type: x.type === "none" ? x.grid.type : x.type }, me.a, me.b, me.n, me.m, x.linked);
          if (!g) return { ...x, measuring: { a: null, b: null, n: 0, m: 0 }, said: gs.measureBad };
          const [kx] = pixelOf(x.frame);
          const cell = x.frame ? `${new Intl.NumberFormat(host.lang, { maximumFractionDigits: 2 }).format(g.size / kx)} px` : new Intl.NumberFormat(host.lang, { maximumFractionDigits: 2 }).format(g.size);
          return { ...x, grid: g, type: x.type === "none" ? "square" : x.type, pivot: me.b, measuring: null, said: gs.measured(cell) };
        })
      }
      onCorners={() => update((x) => ({ ...x, corners: !x.corners }))}
      onLook={(patch) => update((x) => ({ ...x, look: true, grid: { ...x.grid, ...patch } }))}
      onLookToggle={() => update((x) => ({ ...x, look: !x.look }))}
      onSuggest={(cell) => edit((x) => (x.frame ? { ...x, grid: withPictureCell(x.grid, x.frame, cell, pivotOf(x)), type: x.type === "none" ? "square" : x.type } : x))}
      onFollow={() => (finish(false, true), follow(sc))}
      onKeep={() => (finish(false, true), keep(sc))}
      onMore={() => (finish(false, true), more(sc.id))}
      onCancel={() => finish(false)}
      onDone={() => finish(true)}
    />
  ) : null;

  const layer = s ? (
    <div
      className="board-grid-align"
      ref={root}
      role="group"
      aria-label={gs.strip(sc?.name ?? "")}
      aria-describedby="board-grid-align-help"
      tabIndex={0}
      data-board-tool=""
      data-testid="board-grid-align"
      data-measuring={s.measuring ? "" : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => ((drag.current = null), setPointer(null))}
      onKeyDown={onKey}
    >
      <span id="board-grid-align-help" className="sr-only">
        {s.tools ? (phone ? `${gs.help} ${gs.phoneHelp}` : gs.help) : gs.helpFolded}
      </span>
      {hMove && (
        <button type="button" className="board-grid-handle is-move" style={{ left: `${hMove.left}px`, top: `${hMove.top}px` }} aria-label={gs.handleMove} onPointerDown={onHandleDown("move")} data-testid="board-grid-handle-move" />
      )}
      {hSize && (
        <button type="button" className="board-grid-handle is-size" style={{ left: `${hSize.left}px`, top: `${hSize.top}px` }} aria-label={gs.handleSize} onPointerDown={onHandleDown("size")} data-testid="board-grid-handle-size" />
      )}
      {marks.map((m, i) => m && <span key={i} className="board-grid-mark" style={{ left: `${m.left}px`, top: `${m.top}px` }} aria-hidden="true" />)}
      {pointer && (
        <div className="board-grid-loupe" style={loupeAt(pointer, root.current)} aria-hidden="true" data-testid="board-grid-loupe">
          <canvas ref={loupeImg} />
          <canvas ref={loupeGrid} />
        </div>
      )}
      {strip}
    </div>
  ) : null;

  // Leaving the board (or the scene gone) puts the aligner away, unwritten.
  useEffect(() => {
    if (s && !sc) finish(false);
  });
  useEffect(() => () => abort.current?.abort(), []);
  // The board says it is aligning by a class of its own, put on and taken
  // off with the aligner (rail.css, scene.css): the Mac app's WebKit did not
  // draw the mode rail again once the aligner left when it was hidden by
  // `:has(> .board-grid-align)` (N3 of the real-app retest of 2026-11-22).
  const aligning = s !== null;
  useEffect(() => {
    if (!aligning) return;
    const board = root.current?.closest(".excalidraw") ?? null;
    board?.classList.add("is-aligning");
    return () => board?.classList.remove("is-aligning");
  }, [aligning]);

  return { on: s !== null, open: (id, why) => openRef.current(id, why), close: () => finish(false), preview, layer };
}

/** The loupe's place: centred on the pointer, above the finger on a touch. */
function loupeAt(p: { x: number; y: number; touch: boolean }, root: HTMLElement | null): React.CSSProperties {
  const r = root?.getBoundingClientRect();
  const x = p.x - (r?.left ?? 0);
  const y = p.y - (r?.top ?? 0) - (p.touch ? LOUPE * 0.9 : 0);
  return { left: `${x - LOUPE / 2}px`, top: `${y - LOUPE / 2}px`, width: `${LOUPE}px`, height: `${LOUPE}px` };
}

/** A zoomed view of the map round the board point `at`: its own pixels
 *  on `im`, the preview grid in the aligning ink on `gr`. */
function paintZoomed(im: HTMLCanvasElement, gr: HTMLCanvasElement, sc: AlignLive, s: { grid: Grid; type: AlignType }, at: Pt, zoom: number, side: number, dpr: number, pic: Pic, ground: number): void {
  const px = Math.round(side * dpr);
  for (const c of [im, gr]) {
    if (c.width !== px) {
      c.width = px;
      c.height = px;
    }
  }
  const g = im.getContext("2d");
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, px, px);
  const half = side / 2 / zoom;
  const m = sc.map;
  if (pic.bmp && m) {
    const kx = pic.w / m.box.width;
    const ky = pic.h / m.box.height;
    const sx = (at[0] - half - m.box.x) * kx;
    const sy = (at[1] - half - m.box.y) * ky;
    g.imageSmoothingEnabled = false;
    g.drawImage(pic.bmp, sx, sy, 2 * half * kx, 2 * half * ky, 0, 0, px, px);
  }
  const ctx = gr.getContext("2d");
  if (!ctx || s.type === "none") return ctx?.clearRect(0, 0, px, px);
  drawGrids(ctx, [{ box: sc.box, grid: { ...s.grid, type: s.type, shown: true }, holes: [], light: ground, align: true }], { scrollX: -(at[0] - half), scrollY: -(at[1] - half), zoom, width: side, height: side }, dpr);
}
