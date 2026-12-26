// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail on the board (ADR 0124, steps R1 and R2, and the ping):
// what the table's layer (`playLayer.tsx`) puts over the board once the
// board has a scene and this browser shows the rail. One mode at a time:
//
// - Medir, Paredes, Névoa and Teleporte open today's editors (the ruler,
//   the walls, the fog, the teleport points), whose bars become the mode's
//   sub-column with no Concluir: leaving a mode is choosing another. An
//   editor opened some other way (Jogar's bar, a phone's sheet) brings its
//   mode; one closed by itself (no scene left to measure) brings Tokens.
// - Tokens (`tokensMode.tsx`): only tokens, doors and notes answer, the
//   rest pans; Excalidraw gets no pointer and no key.
// - Desenho is Excalidraw, the tokens and the scene's maps locked (the
//   guard, `tokenGuard.ts`, as for a player: a press selects, never drags).
// - Notas: a click on a card selects it and opens its note beside; its
//   tools (R8, `railNotes.ts`) pin, make, place and hide notes. Som opens
//   the scene's sound and its sources' editor (`soundLayer.tsx`, R9).
//
// The keys (`railModel.ts`): T X M P N J G, Alt + the letter in Desenho
// (in Tokens mode T marks the token under the pointer as a target, Shift + T
// adds it, `targets.ts`); K
// pings where the pointer is (Shift + K: "Trazer todos aqui"); outside
// Desenho, Delete, Backspace, ⌘X and Excalidraw's tool letters reach
// nothing. Esc never changes the mode. A mode change is said politely.
// The game master's mode is remembered for this board in this browser; a
// player always lands in Tokens.

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { doorsOf } from "./doorButtons";
import { type El, nodeData } from "./model";
import { isToken } from "./token";
import { importVerb } from "./importPlace";
import { pasteAt, pasteThrough } from "./pasteAt";
import { prettyKeys } from "../keyNames";
import { moveFree } from "./moveFree";
import { type PlayScene, rectOf } from "./play";
import { bringAt } from "./ping";
import { usePings } from "./pingLayer";
import { type ModeId, type Offered, type ReaderTool, type Seat, READER_TOOLS, actForKey, boardKey, drawKey, landing, modeForKey, pauseForKey, pingForKey, railModes, readerToolOf, rememberMode, rememberedMode } from "./railModel";
import { openScenes } from "./annotations";
import { spaceTapped } from "./boardNav";
import { type RailState } from "./railState";
import { railStrings } from "./railStrings";
import { ModeRail, type RailFoot, SubColumn, type SubTool } from "./modeRail";
import { type ScenesPlay } from "./sceneLayer";
import { type ViewNow } from "./sceneDraw";
import { typing } from "./tokenGuard";
import { type EmptyItem, TokensMode } from "./tokensMode";
import { ICO } from "./tools";
import { type BoardHost } from "./types";
import { type Moves } from "./useMoves";
import { useWalk } from "./useWalk";
import { WalkLayer, padToken } from "./walkLayer";
import { duplicateTokens, pasteTokens, tokensInClipboard } from "./tokenAdd";
import { type NotesActs, noteOf, useUnreleased } from "./railNotes";
import { type TokenGroup } from "./tokenGroup";
import { hitPile, hitToken, pileTakes } from "./playHit";
import { boardNumbering, labelsOf, tokensOf } from "./token";
import { myTargets, onBoard, retarget, targetForKey, targetOf } from "./targets";
import { setTargets } from "./targetMarks";
import { targetStrings } from "./targetStrings";

type Box = { x: number; y: number; width: number; height: number };

/** Whether an Esc is the board's to let its targets go: on the board (not
 *  in the Tokens layer, which keeps its own order, nor in a dialog, a menu
 *  or a field), or on the page with this board in front (as useMoves.ts
 *  lets a selected token go). */
function escLetsGo(e: KeyboardEvent, root: HTMLElement): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  // A bring's or a call's question is up: its Esc is Não (M14).
  if ((root.closest(".leaf") ?? document).querySelector(".board-bring-ask")) return false;
  const t = e.target;
  if (t === document.body) {
    if (!root.isConnected || root.offsetParent === null) return false;
    const pane = root.closest(".pane");
    return !pane || pane.classList.contains("focused") || document.querySelectorAll(".pane").length <= 1;
  }
  if (!(t instanceof Element) || !root.contains(t) || typing(t)) return false;
  return t.closest('.board-tokens-mode, [role="dialog"], [role="menu"]') === null;
}

type Deps = {
  rail: RailState;
  host: BoardHost;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  container?: RefObject<HTMLDivElement | null> | undefined;
  live: RefObject<ViewNow>;
  watch?: ((cb: (v: ViewNow) => void) => () => void) | undefined;
  phone: boolean;
  scenes: readonly PlayScene[];
  elements: readonly El[];
  selected: El | undefined;
  master: boolean;
  writable: boolean;
  /** No rail, no input of its own. */
  hidden: boolean;
  /** The player window (the TV, R6): Tokens mode with no rail — the canvas
   *  pans and zooms, nothing is selected, moved, pinged or opened. */
  tv?: boolean | undefined;
  sp?: ScenesPlay | undefined;
  mv: Moves;
  /** The game master's "Trazer todos aqui" to a rectangle (a room's). */
  bringTo?: ((rect: Box) => void) | undefined;
  /** The game master's "＋ Token" at the view's middle. */
  addToken?: ((scene: PlayScene) => void) | undefined;
  /** A player's "Meu token" (her rail's foot and H), when she has a token here. */
  mine?: RailFoot | undefined;
  /** The game master's "Trazer todos aqui" from the foot (the selection, else the view). */
  bringHere?: (() => void) | undefined;
  /** Notas mode's acts (R8): pin, new note, card, hide. */
  notes?: NotesActs | undefined;
  /** What is done to several tokens at once (tokenLayer.tsx). */
  group?: TokenGroup | undefined;
  /** C: the selected token's sheet (a player's own, with none selected). */
  sheet?: (() => void) | undefined;
};

/** *Mover livre*'s icon (16 × 16): the four ways, no wall in them. */
const FREE = "M8 1.8v12.4M1.8 8h12.4M6 3.8l2-2 2 2M6 12.2l2 2 2-2M3.8 6l-2 2 2 2M12.2 6l2 2-2 2";
/** The eraser's icon (16 × 16). */
const ERASER = "M2.5 10.5l6-6.5 5 4.5-5 5.5H5.5zM7 13.5h7M5 7.5l5 4.5";

/** Whether the device's first pointer is a finger. */
const touchFirst = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** The modes whose editor the board already has. */
const EDITORS = ["measure", "walls", "fog", "teleport", "light", "sound"] as const;
type Editor = (typeof EDITORS)[number];
/** How long after a board is shown the mode it was left in may still come (ms). */
const LAND_MS = 15_000;
const isEditor = (m: ModeId): m is Editor => (EDITORS as readonly string[]).includes(m);

const holds = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;
const sceneAt = (scenes: readonly PlayScene[], p: { x: number; y: number }): PlayScene | null =>
  [...scenes].filter((s) => holds(s.box, p)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0] ?? null;

export function useRail(d: Deps): { layer: JSX.Element | null; active: boolean } {
  const { rail, host, api, sp, scenes, master } = d;
  const rs = useMemo(() => railStrings(host.lang), [host.lang]);
  const active = scenes.length > 0 && !d.hidden && !d.tv;
  const pings = usePings({ host, rs, scenes, live: d.live, watch: d.watch });
  const unreleased = useUnreleased(host, d.selected);

  // What the scenes offer now: the editors (who runs the scene), the ruler.
  const anyId = scenes[0]?.id;
  const bits = anyId && sp ? sp.bar(anyId) : null;
  const ruler = sp ? (scenes.map((s) => sp.bar(s.id).ruler).find((r) => r !== null) ?? null) : null;
  const tp = bits?.tools.find((t) => t.id === "teleports") ?? null;
  const lt = bits?.tools.find((t) => t.id === "lights") ?? null;
  const so = bits?.tools.find((t) => t.id === "sounds") ?? null;
  const tools: Record<Editor, { on: boolean; toggle: () => void } | null> = {
    measure: ruler,
    walls: bits?.runs && bits.walls ? bits.walls : null,
    fog: bits?.runs && bits.fog ? bits.fog : null,
    teleport: bits?.runs && tp ? { on: tp.on, toggle: tp.toggle } : null,
    light: bits?.runs && lt ? { on: lt.on, toggle: lt.toggle } : null,
    sound: bits?.runs && so ? { on: so.on, toggle: so.toggle } : null,
  };
  const seat: Seat = master ? "master" : host.room?.reader === true ? "reader" : "player";
  // One who only sees the board draws where a scene lets the players
  // annotate (0121 T10c; a reader's strokes, decided 2026-11-20).
  const readerMay = seat === "reader" && !host.looks && openScenes(d.elements).length > 0;
  const offered: Offered = { measure: ruler !== null, walls: tools.walls !== null, fog: tools.fog !== null, teleport: tools.teleport !== null, light: tools.light !== null, noDraw: d.writable || readerMay ? null : host.looks ? host.looks.said : seat === "reader" ? rs.readerNoDraw : rs.noDraw };
  const modes = railModes(seat, offered, { noMeasure: rs.noMeasure });
  const modesKey = modes.map((m) => `${m.id}:${m.off === null ? 1 : 0}`).join(",");
  const mode = rail.mode;
  const [said, setSaid] = useState("");
  const [free, setFree] = useState(moveFree.on());
  useEffect(() => moveFree.watch(setFree), []);

  // Where the window lands, once per board shown with its rail.
  const landed = useRef(false);
  // The mode he left the board in may not be there yet: a synced folder
  // learns a moment after the board that its table is his to run (on an
  // iPad, 2026-12-23), and until then only Tokens can be used. It comes when
  // it can, in the board's first moments, unless he chose one meanwhile.
  const settled = useRef(false);
  const landedAt = useRef(0);
  useEffect(() => {
    if (!active) {
      landed.current = false;
      settled.current = false;
      return;
    }
    const first = !landed.current;
    if (first) landedAt.current = performance.now();
    else if (settled.current || performance.now() - landedAt.current > LAND_MS) return;
    landed.current = true;
    const last = master ? rememberedMode(host.path()) : null;
    const to = landing(seat, last, modes);
    settled.current = to === last;
    if (first || settled.current) rail.setMode(to);
  }, [active, modesKey, master]);

  // A mode that can no longer be used (a reader's Desenho once no scene
  // lets the players annotate) gives way to Tokens.
  useEffect(() => {
    if (active && modes.some((m) => m.id === mode && m.off !== null)) rail.setMode("tokens");
  }, [active, modesKey, mode]);

  // A mode chosen by a key: the focus, lost with the surface it was on,
  // goes to the new mode's (Excalidraw's own in Desenho).
  // Until it is there the focus is on the page's body, and a key typed
  // then (the next mode's letter, typed quickly on a busy window) is still
  // the board's: `focusOnWay` (2026-11-22: J then X left Notas chosen).
  const refocus = useRef(false);
  const focusOnWay = useRef(false);
  // Desenho clicked: its tools' letters (P, R, T…) are Excalidraw's, heard
  // only on the drawing; they did nothing from the rail's button (2026-12-22).
  const toDrawing = useRef(false);
  useEffect(() => {
    if (!refocus.current) {
      focusOnWay.current = false;
      return;
    }
    refocus.current = false;
    const t = window.setTimeout(() => {
      focusOnWay.current = false;
      const ae = document.activeElement;
      const clicked = toDrawing.current;
      toDrawing.current = false;
      if (!clicked && ae && ae !== document.body) return;
      const root = d.container?.current?.querySelector<HTMLElement>(".excalidraw");
      const to = mode === "draw" ? root : root?.querySelector<HTMLElement>(".board-tokens-mode, .board-ruler, .board-walls, .board-fog, [data-board-tool]");
      to?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(t);
  }, [mode]);
  const choose = (m: ModeId, clicked = false): void => {
    settled.current = true;
    if (m === "tokens" || !isEditor(m) || tools[m]) {
      const root = d.container?.current?.closest(".board-root");
      refocus.current = (root !== null && root !== undefined && root.contains(document.activeElement)) || (focusOnWay.current && document.activeElement === document.body);
      focusOnWay.current = refocus.current;
      toDrawing.current = clicked && m === "draw" && mode !== "draw";
      rail.setMode(m);
      setSaid(rs.said(m));
      if (master) rememberMode(host.path(), m);
    }
  };

  // The mode's editor open, the others shut; an editor opened elsewhere
  // brings its mode, one shut by itself brings Tokens.
  const on: Record<Editor, boolean> = { measure: tools.measure?.on === true, walls: tools.walls?.on === true, fog: tools.fog?.on === true, teleport: tools.teleport?.on === true, light: tools.light?.on === true, sound: tools.sound?.on === true };
  const onKey = EDITORS.map((t) => (on[t] ? 1 : 0)).join("");
  const was = useRef(on);
  const toolsRef = useRef(tools);
  toolsRef.current = tools;
  useEffect(() => {
    const before = was.current;
    was.current = on;
    if (!active) return;
    const opened = EDITORS.find((t) => on[t] && !before[t] && t !== mode);
    if (opened) {
      settled.current = true;
      return void rail.setMode(opened);
    }
    if (isEditor(mode) && before[mode] && !on[mode]) rail.setMode("tokens");
  }, [onKey, active]);
  useEffect(() => {
    if (!active) return;
    const ts = toolsRef.current;
    if (isEditor(mode) && ts[mode] && !ts[mode]!.on) ts[mode]!.toggle();
    if (!isEditor(mode)) for (const t of EDITORS) if (ts[t]?.on) ts[t]!.toggle();
    // The mode's editor there only now (as above): Som stood chosen with
    // no tools and a map that answered no tap.
  }, [mode, active, isEditor(mode) && tools[mode] !== null]);

  // Excalidraw's own toolbar is Desenho's sub-column: hidden in the others.
  useEffect(() => {
    let root: HTMLElement | null = null;
    let frame = 0;
    let tries = 0;
    // Excalidraw's root may come a few frames after the board's scenes.
    const mark = (): void => {
      root = d.container?.current?.querySelector<HTMLElement>(".excalidraw") ?? null;
      if (!root) {
        if (tries++ < 60) frame = window.requestAnimationFrame(mark);
        return;
      }
      if (active) root.dataset["railMode"] = mode;
      else delete root.dataset["railMode"];
      // A reader's Desenho hides Excalidraw's toolbar too (rail.css).
      if (active && seat === "reader") root.dataset["railSeat"] = seat;
      else delete root.dataset["railSeat"];
    };
    mark();
    return () => {
      window.cancelAnimationFrame(frame);
      if (root) {
        delete root.dataset["railMode"];
        delete root.dataset["railSeat"];
      }
    };
  }, [active, mode, seat]);

  // A reader's Desenho: the tool she chose (the pen first), and only hers —
  // Excalidraw's Esc (the selection tool) or any other is taken back.
  const [readerTool, setReaderTool] = useState<ReaderTool["id"]>("pen");
  const readerToolRef = useRef(readerTool);
  readerToolRef.current = readerTool;
  const pickReaderTool = (id: ReaderTool["id"]): void => {
    const a = api.current;
    const t = READER_TOOLS.find((x) => x.id === id);
    if (!a || !t) return;
    setReaderTool(id);
    a.setActiveTool({ type: t.tool });
    if (t.width !== undefined) a.updateScene({ appState: { currentItemStrokeWidth: t.width, currentItemOpacity: t.opacity ?? 100 } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };
  const readerDraws = active && mode === "draw" && seat === "reader" && readerMay;
  useEffect(() => {
    const a = api.current;
    if (!readerDraws || !a) return;
    pickReaderTool(readerToolRef.current);
    let fixing = false;
    const off = a.onChange((_els, st) => {
      if (fixing || readerToolOf(st.activeTool.type)) return;
      fixing = true;
      window.setTimeout(() => {
        fixing = false;
        pickReaderTool(readerToolRef.current);
      }, 0);
    });
    return () => {
      off();
      api.current?.setActiveTool({ type: "selection" });
    };
  }, [readerDraws]);

  // The rail and the sub-columns start under the board's top-right tools,
  // wherever they end (one row or two, with a selection's actions): never
  // under them, at any size (the maintainer, 2026-11-19: responsiveness).
  useEffect(() => {
    if (!active) return;
    const host = d.container?.current;
    if (!host) return;
    // Excalidraw's root is read at each placing: it is made again once the
    // board is ready, and what was set on the first one was lost with it
    // (found by the foot's test, 2026-11-20).
    let root: HTMLElement | null = null;
    const watch = new ResizeObserver(() => place());
    const seen = new Set<HTMLElement>();
    const place = (): void => {
      const now = host.querySelector<HTMLElement>(".excalidraw");
      if (!now) return;
      if (now !== root) {
        root = now;
        watch.observe(now);
      }
      // The mode on the root made again too (its first was lost with it:
      // the game master's keys in Tokens mode went unjudged, through a
      // wall, F2's port of 2026-11-20; the CSS of the modes reads it).
      if (now.dataset["railMode"] !== mode) now.dataset["railMode"] = mode;
      if (seat === "reader" && now.dataset["railSeat"] !== seat) now.dataset["railSeat"] = seat;
      const parts = (): HTMLElement[] => Array.from(now.querySelectorAll<HTMLElement>(".layer-ui__wrapper__top-right > *, .excalidraw-ui-top-right > *, .layer-ui__wrapper .Island, .App-top-bar .Island"));
      const box = now.getBoundingClientRect();
      const list = parts();
      for (const e of list) if (!seen.has(e)) (seen.add(e), watch.observe(e));
      // Only what lies over the rail's column (the right edge, near the top) counts.
      const over = list.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.right > box.right - 80 && r.top < box.top + box.height / 3 && r.height < box.height / 3 && getComputedStyle(e).visibility !== "hidden";
      });
      const bottom = Math.max(0, ...over.map((e) => e.getBoundingClientRect().bottom - box.top));
      now.style.setProperty("--rail-top", `${Math.round(Math.max(56, bottom + 8))}px`);
      // And under whatever stands at the top's middle (Excalidraw's toolbar
      // in Desenho): where the pause's note goes.
      const mid = box.left + box.width / 2;
      const middle = list.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.left < mid + 180 && r.right > mid - 180 && r.top < box.top + box.height / 3 && r.height < box.height / 3 && getComputedStyle(e).visibility !== "hidden";
      });
      const under = Math.max(bottom, ...middle.map((e) => e.getBoundingClientRect().bottom - box.top));
      now.style.setProperty("--rail-under", `${Math.round(Math.max(56, under + 8))}px`);
      // The foot's line, centred, between the board's bottom islands that
      // stand at its height (zoom and undo on the left, help on the right):
      // at 1180 px the undo island cut its first letter (the Mac review of
      // 2026-11-20, M5a). Narrower, it wraps.
      const foot = now.querySelector<HTMLElement>(".board-edit-foot");
      const fb = foot?.getBoundingClientRect();
      if (fb && fb.height > 0) {
        const islands = Array.from(now.querySelectorAll<HTMLElement>(".layer-ui__wrapper__footer-left > *, .layer-ui__wrapper__footer-right > *, .footer-center > :not(.board-ex-tools)"));
        // Watched too: the zoom's island grows with its number (the line
        // itself is not: its width follows from this).
        for (const e of islands) if (!seen.has(e)) (seen.add(e), watch.observe(e));
        const low = islands
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && r.height > 0 && r.top < fb.bottom && r.bottom > fb.bottom - 12);
        const left = Math.max(box.left, ...low.filter((r) => r.left + r.width / 2 < mid).map((r) => r.right));
        const right = Math.min(box.right, ...low.filter((r) => r.left + r.width / 2 >= mid).map((r) => r.left));
        const half = Math.min(mid - left, right - mid) - 8;
        now.style.setProperty("--rail-foot-max", `${Math.round(Math.max(160, 2 * half))}px`);
      } else now.style.removeProperty("--rail-foot-max");
    };
    place();
    // Any part added later, wherever Excalidraw puts it (its top-right
    // island may come after the rail, outside its UI wrapper): read once a
    // frame at most.
    let frame = 0;
    // Only what can move the rail's measures: Excalidraw's islands and
    // toolbars, its root made again, the foot's line. Excalidraw redraws
    // its UI often (a nudge, a drag); reading the boxes at each of those
    // cost the board a forced layout a frame.
    const MEASURED = ".excalidraw, .Island, .App-toolbar, .board-edit-foot, .layer-ui__wrapper__footer-left, .layer-ui__wrapper__footer-right, .footer-center, .layer-ui__wrapper__top-right, .excalidraw-ui-top-right";
    const counts = (n: Node): boolean => n instanceof Element && (n.matches(MEASURED) || n.querySelector(MEASURED) !== null);
    const kids = new MutationObserver((records) => {
      if (!records.some((r) => Array.from(r.addedNodes).some(counts) || Array.from(r.removedNodes).some(counts))) return;
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    });
    kids.observe(host, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      kids.disconnect();
      window.cancelAnimationFrame(frame);
      root?.style.removeProperty("--rail-top");
      root?.style.removeProperty("--rail-under");
      root?.style.removeProperty("--rail-foot-max");
    };
  }, [active, mode]);

  // The pointer's last place over the board, for K and T: kept on the
  // screen and read on the board when the key comes, so a pan, a zoom or a
  // landing under a still pointer is counted (Fable 2026-11-21 board-ui M1).
  const client = useRef<{ x: number; y: number } | null>(null);
  const pointNow = (): { x: number; y: number } | null => {
    const c = client.current;
    const el = d.container?.current;
    const v = d.live.current;
    if (!c || !el || !v || v.zoom <= 0) return null;
    const r = el.getBoundingClientRect();
    return { x: (c.x - r.left) / v.zoom - v.scrollX, y: (c.y - r.top) / v.zoom - v.scrollY };
  };
  useEffect(() => {
    const el = d.container?.current;
    if (!el || !active) return;
    const moved = (e: PointerEvent): void => void (client.current = { x: e.clientX, y: e.clientY });
    const left = (): void => void (client.current = null);
    el.addEventListener("pointermove", moved, true);
    el.addEventListener("pointerleave", left);
    return () => {
      el.removeEventListener("pointermove", moved, true);
      el.removeEventListener("pointerleave", left);
    };
  }, [active]);

  const view = (): Box | null => {
    const v = d.live.current;
    return v && v.width > 0 ? rectOf(v, v.width, v.height) : null;
  };
  /** A ping at a board point (in a scene, else nothing); `bring`: the game
   *  master's Shift, everyone brought there too. */
  const pingAt = (at: { x: number; y: number }, bring: boolean): void => {
    const sc = sceneAt(scenes, at);
    if (!sc) return;
    // Told to nobody from a window that only looks.
    if (host.looks) return host.status(host.looks.said);
    pings.ping(sc, at);
    const v = view();
    if (bring && master && d.bringTo && v) d.bringTo(bringAt(v, at));
  };
  /** The scene at the view's middle, else the first. */
  const sceneInView = (): PlayScene | undefined => {
    const v = view();
    const mid = v ? { x: v.x + v.width / 2, y: v.y + v.height / 2 } : null;
    return (mid ? sceneAt(scenes, mid) : null) ?? scenes[0];
  };
  const selectedToken = d.selected && !d.selected.isDeleted && d.mv.movable(d.selected) ? d.selected : undefined;
  const walk = useWalk({ api, host, scenes, master, move: d.mv.hop, say: d.mv.tell, words: d.mv.ms });
  const [finger, setFinger] = useState(touchFirst);
  // Another mode, or another token: a way asked is let go of.
  const walkNo = walk.no;
  const walkStop = walk.stop;
  useEffect(() => () => (walkNo(), walkStop()), [mode, selectedToken?.id, walkNo, walkStop]);

  // T (ADR 0124's T, built 2026-11-21): the token under the pointer, else
  // the one selected (the keyboard's way, also with the pointer resting on
  // the board, M2), toggles this person's target on it; none lets go of
  // them all. Said politely. Kept by the board's path (M3).
  const tgs = targetStrings(host.lang);
  // Said in the rail's live words and in the status line alike, so the
  // status line never keeps an older target's (M3 of the real-app test of
  // 2026-11-21: "Alvo: Ana 2." stayed after a new target).
  const sayTarget = (line: string): void => {
    setSaid(line);
    host.status(line);
  };
  const target = (add: boolean): void => {
    const at = pointNow();
    const z = d.live.current?.zoom ?? 1;
    const toks = tokensOf(d.elements).map((t) => ({ id: t.el.id, ...(d.mv.placed.get(t.el.id) ?? t.el), width: t.el.width, height: t.el.height }));
    const sel = d.selected && toks.some((t) => t.id === d.selected?.id) ? d.selected.id : null;
    // Of several in one place, for who runs the scene the one selected, which
    // is drawn over the others; a player's own is not what she aims at.
    const under = !at ? null : master ? pileTakes(hitPile(toks, at.x, at.y, z, false), sel ? [sel] : [], false) : hitToken(toks, at.x, at.y, z, false);
    const id = targetOf(under, sel);
    const mine = onBoard(myTargets.get(host.path()), new Set(toks.map((t) => t.id)));
    if (!id) {
      if (mine.length > 0) sayTarget(tgs.cleared);
      return setTargets(host, []);
    }
    const name = labelsOf(d.elements, boardNumbering(host.path()), !!host.tokens && !host.tokens.master()).own.get(id) ?? "";
    setTargets(host, retarget(mine, id, add));
    sayTarget(mine.includes(id) ? tgs.saidOff(name) : tgs.said(name));
  };
  const letGoTargets = (): boolean => {
    if (myTargets.get(host.path()).length === 0) return false;
    setTargets(host, []);
    sayTarget(tgs.cleared);
    return true;
  };

  const select = (id: string | null): void => {
    api.current?.updateScene({ appState: { selectedElementIds: id ? { [id]: true } : {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };

  const selectMany = (ids: readonly string[]): void => {
    api.current?.updateScene({ appState: { selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])) } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };
  // Tokens pasted in Tokens mode (⌘V): on the cells under the pointer, one
  // step, never at the middle of a narrow pane (tokenAdd.ts).
  const pasteRef = useRef<(text: string) => boolean>(() => false);
  pasteRef.current = (text) => {
    const a = api.current;
    const copied = master && d.writable && a ? tokensInClipboard(text) : null;
    const v = view();
    const at = pointNow() ?? (v ? { x: v.x + v.width / 2, y: v.y + v.height / 2 } : null);
    if (!a || !copied || !at) return false;
    pasteTokens(a, copied, at, host.lang);
    return true;
  };
  useEffect(() => {
    if (!active) return;
    const root = d.container?.current;
    const onPaste = (e: ClipboardEvent): void => {
      if (!root || typing(e.target) || !(e.target === document.body || (e.target instanceof Node && root.contains(e.target)))) return;
      if (root.offsetParent === null) return;
      // Two boards side by side and the keyboard on neither: one alone
      // takes it, the one under the pointer when there is one.
      const over = e.target === document.body ? document.querySelector(".board-canvas:hover") : null;
      if (e.defaultPrevented || (over && over !== root && !root.contains(over) && !over.contains(root))) return;
      if (mode !== "tokens" || !pasteRef.current(e.clipboardData?.getData("text/plain") ?? "")) {
        // Anything else is Excalidraw's own paste, in every mode (another
        // board in sight beside this one: the pointer's).
        if (d.writable && (e.target !== document.body || client.current)) pasteThrough(root, client.current, api.current, mode === "draw");
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("paste", onPaste, true);
    return () => document.removeEventListener("paste", onPaste, true);
  }, [active, mode, d.container, d.writable]);

  // Space tapped: the game master pauses the scene in view, or it goes on
  // (ADR 0124 item 8; solo play too, answer B2).
  const pauseNow = master && d.mv.canPause
    ? (): void => {
        const sc = sceneInView();
        if (sc) d.mv.togglePause(sc);
      }
    : null;
  // The keys, before Excalidraw's (it listens on the document).
  const keysRef = useRef({ mode, modes, pingAt, choose, selectedToken, master, pauseNow, mine: d.mine?.run, sheet: d.sheet, seat, target, letGoTargets, busy: false });
  // Esc lets go of the targets last (drag, HUD, selection, targets), from
  // anywhere on the board or the page in front, not only the Tokens layer
  // (Fable 2026-11-21 board-ui M2).
  keysRef.current = { mode, modes, pingAt, choose, selectedToken, master, pauseNow, mine: d.mine?.run, sheet: d.sheet, seat, target, letGoTargets, busy: rail.hud !== null || (d.selected !== null && d.selected !== undefined) };
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      const root = d.container?.current?.closest<HTMLElement>(".board-root");
      if (root && e.key === "Escape" && escLetsGo(e, root)) {
        const k = keysRef.current;
        if (k.mode === "tokens" && !k.busy && k.letGoTargets()) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      const ours = e.target instanceof Node && (root?.contains(e.target) === true || (focusOnWay.current && e.target === document.body));
      if (!root || !ours || typing(e.target) || e.repeat) return;
      // A dialog over the board (the token's, its maker's) keeps its own
      // keys: no mode, no ping, no letter of the rail's (the maker's + and −
      // zoom its crop, F2's port of 2026-11-20).
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      // A tool's layer keeps the letters it answers (`data-keys`; the walls'
      // O opens a door where the rail's O is Som, F1's port of 2026-11-20).
      const own = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-keys]")?.dataset["keys"] : undefined;
      if (own && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && own.includes(e.key.toLowerCase())) return;
      // The grid aligner keeps its own keys (the arrows, + − [ ], Esc,
      // Enter); a letter chooses no mode there and reaches no Excalidraw
      // tool: it is put away by Pronto or Esc.
      if (e.target instanceof Element && e.target.closest(".board-grid-align")) {
        if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      const k = keysRef.current;
      const stop = (): void => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (k.pauseNow && spaceTapped(e) && pauseForKey(e, k.mode)) {
        stop();
        k.pauseNow();
        return;
      }
      // T in Tokens mode: a target (elsewhere it chooses Tokens).
      const tk = targetForKey(e, k.mode);
      if (tk) {
        stop();
        k.target(tk === "add");
        return;
      }
      const m = modeForKey(e, k.mode, k.modes);
      if (m) {
        stop();
        if (m !== k.mode) k.choose(m);
        return;
      }
      // H: her token; C: a token's sheet (ADR 0124 item 8, decided 2026-11-19).
      const act = actForKey(e, k.mode);
      const run = act === "mine" ? k.mine : act === "sheet" ? k.sheet : undefined;
      if (run) {
        stop();
        run();
        return;
      }
      const pk = pingForKey(e, k.mode);
      if (pk) {
        stop();
        const s = k.selectedToken;
        const v = view();
        const at = pointNow() ?? (s ? { x: s.x + s.width / 2, y: s.y + s.height / 2 } : v ? { x: v.x + v.width / 2, y: v.y + v.height / 2 } : null);
        if (at) k.pingAt(at, pk === "bring" && k.master);
        return;
      }
      if ((k.mode === "tokens" || k.mode === "notes" || k.mode === "sound") && boardKey(e, k.mode, k.selectedToken !== undefined) === "keep") stop();
      // A reader's Desenho: her tools are the sub-rail's, never Excalidraw's letters.
      if (k.mode === "draw" && drawKey(e, k.seat) === "keep") stop();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [active]);

  const walls = sp?.walls;
  // The game master's doors, or a player's (the doors she sees, 2026-11-22).
  const doors = (): { scene: string; wall: string; x: number; y: number }[] =>
    master ? (walls && walls.seen.on ? doorsOf(walls.scenes).map((x) => ({ scene: x.s.id, wall: x.w.id, x: x.x, y: x.y })) : []) : (sp?.playerDoors?.list() ?? []);
  const open = (file: string): void => {
    if (host.exists(file)) host.openFile(file, true);
  };
  // The empty board's right click in Tokens mode, for who runs the scenes
  // (UX 6 of the real-app test of 2026-11-21: it did nothing, and the
  // Watabou import lived only in Desenho's menu): import, paste, a point.
  const importer = importVerb(api, host, bits?.runs === true, d.container);
  const emptyItems = (at: { x: number; y: number }, client: { x: number; y: number }): EmptyItem[] => {
    // On a scene's map: *Mover mapa* and its lock first (mapMoveLayer.tsx, 2026-11-22).
    const out: EmptyItem[] = [...(sp?.mapItems(at) ?? [])];
    if (importer) out.push({ id: "import", icon: "foldedMap", label: importer.label, title: importer.title, run: importer.run });
    out.push({ id: "paste", icon: "paste", label: rs.emptyPaste, title: rs.emptyPasteTitle, run: () => void pasteAt(d.container?.current ?? null, client, api.current, { at, lang: host.lang }).then((got) => got === "pasted" || host.status((got === "empty" ? rs.emptyPasteNone : rs.emptyPasteKeys)(prettyKeys("Mod-v")))) });
    if (sceneAt(scenes, at)) out.push({ id: "ping", d: ICO.ping, label: rs.emptyPing, title: rs.emptyPingTitle, run: () => pingAt(at, false) });
    return out;
  };
  // A finger's tap on a scene's map: the way there of the token selected,
  // asked and shown (useWalk.ts); on a scene's map only, so a tap off it
  // still lets the token go.
  const canWalk = host.sight?.there() === true || host.solo?.there() === true;
  const walkTo = (id: string, at: { x: number; y: number }): boolean => {
    if (walk.going) {
      walk.stop();
      return true;
    }
    if (!canWalk || selectedToken?.id !== id || !sceneAt(scenes, at)) return false;
    walk.ask(id, at);
    return true;
  };
  const walkOff = (): boolean => {
    const on = walk.asked !== null || walk.going !== null;
    walk.no();
    walk.stop();
    return on;
  };
  // Several tokens selected: what is done to all of them at once.
  const groupItems = (ids: readonly string[]): EmptyItem[] => {
    const a = api.current;
    if (!a || !master || !d.writable) return [];
    const n = ids.length;
    return [
      ...(d.group ? [
        { id: "group-show", icon: "eye" as const, label: rs.groupShow(n), title: rs.groupShowTitle, run: () => d.group?.show(ids) },
        { id: "group-hide", icon: "eyeOff" as const, label: rs.groupHide(n), title: rs.groupHideTitle, run: () => d.group?.hide(ids) },
        ...(host.tokens?.initiative ? [{ id: "group-initiative", icon: "list" as const, label: rs.groupInitiative(n), title: rs.groupInitiativeTitle, run: () => d.group?.initiative(ids) }] : []),
      ] : []),
      { id: "group-copy", icon: "copy" as const, label: rs.groupCopy(n), title: rs.groupCopyTitle, run: () => void duplicateTokens(a, ids, host.lang) },
      ...(d.group ? [{ id: "group-remove", icon: "trash" as const, danger: true, label: rs.groupRemove(n), title: rs.groupRemoveTitle, run: () => d.group?.remove(ids) }] : []),
    ];
  };
  const input = (kind: "tokens" | "notes" | "pan"): JSX.Element => (
    <TokensMode
      key={kind}
      rs={rs}
      lang={host.lang}
      api={api}
      scenes={scenes}
      elements={kind === "tokens" ? d.elements : d.elements.filter((e) => !isToken(nodeData(e)))}
      movable={kind === "tokens" ? d.mv.movable : () => false}
      notMine={kind === "tokens" ? () => d.mv.tell(host.looks?.said ?? d.mv.ms.notYours) : undefined}
      under={kind === "tokens" ? (n, touch) => d.mv.tell(d.mv.ms.under(n, touch)) : undefined}
      emptyItems={kind === "tokens" && bits?.runs ? emptyItems : undefined}
      placed={d.mv.placed}
      moveTo={d.mv.moveTo}
      moveMany={kind === "tokens" ? d.mv.moveMany : undefined}
      selectMany={kind === "tokens" ? selectMany : undefined}
      groupItems={kind === "tokens" ? groupItems : undefined}
      doors={kind === "tokens" ? doors : () => []}
      flip={master ? walls?.flip : sp?.playerDoors?.turn}
      doorItems={master && kind === "tokens" && walls ? { of: walls.doorMenu, label: walls.ws.doorMenu } : undefined}
      selected={kind === "tokens" ? (d.selected?.id ?? null) : null}
      select={kind === "tokens" ? select : () => undefined}
      pick={kind === "notes" ? select : undefined}
      hud={rail.hud}
      setHud={kind === "tokens" ? rail.setHud : () => undefined}
      open={kind === "pan" ? () => undefined : open}
      ping={pingAt}
      pointer={host.room ? (x, y, down) => host.room?.pointer(x, y, "pointer", down ? "down" : "up") : undefined}
      letGoTargets={kind === "tokens" ? letGoTargets : undefined}
      walkTo={kind === "tokens" ? walkTo : undefined}
      walkOff={kind === "tokens" ? walkOff : undefined}
      finger={kind === "tokens" ? setFinger : undefined}
    />
  );
  if (d.tv && scenes.length > 0 && !d.hidden) {
    const tvInput = (
      <TokensMode
        rs={rs}
        lang={host.lang}
        api={api}
        scenes={scenes}
        elements={[]}
        movable={() => false}
        placed={d.mv.placed}
        moveTo={() => undefined}
        doors={() => []}
        selected={null}
        select={() => undefined}
        hud={null}
        setHud={() => undefined}
        open={() => undefined}
        ping={() => undefined}
      />
    );
    return { layer: <>{tvInput}{pings.layer}</>, active: false };
  }
  if (!active) return { layer: d.hidden ? null : pings.layer, active };

  const tokenTools: SubTool[] = master
    ? [
        ...(d.addToken ? [{ id: "add", label: rs.addToken, title: rs.addTokenTitle, run: () => { const sc = sceneInView(); if (sc) d.addToken?.(sc); }, icon: "plus" as const, testId: "board-rail-add-token" }] : []),
        { id: "free", label: rs.free, title: rs.freeTitle, run: () => moveFree.toggle(), pressed: free, d: FREE, testId: "board-rail-free" },
      ]
    : [];
  // Notas mode's tools (R8): who runs the table has them all; a player who
  // may draw here places her own card (judged as an annotation).
  const noteSel = noteOf(d.selected);
  const n = d.notes;
  const noteTools: SubTool[] = !n
    ? []
    : master
      ? [
          { id: "pin", label: rs.notesPin, title: rs.notesPinTitle, run: () => void n.pin(), icon: "pin" as const, testId: "board-rail-notes-pin" },
          { id: "new", label: rs.notesNew, title: rs.notesNewTitle, run: () => void n.create(), icon: "plus" as const, testId: "board-rail-notes-new" },
          { id: "card", label: rs.notesCard, title: rs.notesCardTitle, run: () => void n.card(), icon: "note" as const, testId: "board-rail-notes-card" },
          { id: "hide", label: rs.notesHide, title: noteSel ? rs.notesHideTitle : rs.notesPick, run: () => noteSel && n.secret(noteSel.id), pressed: noteSel?.secret ?? false, disabled: !noteSel, icon: "eyeOff" as const, testId: "board-rail-notes-hide" },
          ...(host.pins?.reveal
            ? [{ id: "reveal", label: rs.notesReveal, title: noteSel?.pin && noteSel.secret ? rs.notesRevealTitle : rs.notesPickPin, run: () => {
                const s = noteSel;
                if (s?.pin && s.secret) host.pins?.reveal?.(s.id, (d.container?.current ?? document).querySelector<HTMLElement>('[data-testid="board-rail-notes-reveal"]'), () => n.secret(s.id));
              }, disabled: !(noteSel?.pin && noteSel.secret), icon: "eye" as const, testId: "board-rail-notes-reveal" }]
            : []),
          ...(unreleased !== null ? [{ id: "release", label: rs.notesRelease, title: rs.notesReleaseTitle, run: () => void host.unreleased?.release(unreleased), icon: "unlock" as const, testId: "board-rail-notes-release" }] : []),
        ]
      : d.writable
        ? [{ id: "card", label: rs.notesCard, title: rs.notesCardTitle, run: () => void n.card(), icon: "note" as const, testId: "board-rail-notes-card" }]
        : [];
  // A reader's Desenho (decided 2026-11-20): the pen, the marker, the eraser.
  const readerWords: Record<ReaderTool["id"], { label: string; title: string }> = {
    pen: { label: rs.readerPen, title: rs.readerPenTitle },
    marker: { label: rs.readerMarker, title: rs.readerMarkerTitle },
    eraser: { label: rs.readerEraser, title: rs.readerEraserTitle },
  };
  const readerTools: SubTool[] = READER_TOOLS.map((t) => ({
    id: t.id,
    ...readerWords[t.id],
    run: () => pickReaderTool(t.id),
    pressed: readerTool === t.id,
    // A choice of three, never a switch: a click on the pen in use keeps it
    // and says its name, never "Caneta: desligado" (M4 of 2026-11-21).
    choice: true,
    ...(t.id === "pen" ? { icon: "edit" as const } : t.id === "marker" ? { icon: "highlight" as const } : { d: ERASER }),
    testId: `board-rail-reader-${t.id}`,
  }));
  // The game master's foot: Trazer todos aqui (the selection's box, else
  // his view, as the bar's); a player's: Meu token.
  const foot = !master ? d.mine : d.bringHere ? { label: rs.bring, title: rs.bringTitle, run: d.bringHere, testId: "board-rail-bring", d: ICO.bring } : undefined;

  // A finger's words where the pointer is a finger (QA of 2026-11-20, F11).
  const touch = touchFirst();
  const layer = (
    <>
      {mode === "tokens" && input("tokens")}
      {mode === "tokens" && (
        <WalkLayer
          ms={d.mv.ms}
          api={api}
          walk={walk}
          token={finger && rail.hud === null ? padToken(selectedToken, selectedToken && d.mv.placed.get(selectedToken.id), selectedToken ? (labelsOf(d.elements, boardNumbering(host.path()), !!host.tokens && !host.tokens.master()).own.get(selectedToken.id) ?? "") : "", selectedToken ? (sceneAt(scenes, { x: selectedToken.x + selectedToken.width / 2, y: selectedToken.y + selectedToken.height / 2 })?.grid ?? null) : null) : null}
          step={(id, to, wind, held) => d.mv.nudge(id, to, `pad-${wind}`, held)}
          letGo={(wind) => d.mv.letGo(`pad-${wind}`)}
        />
      )}
      {mode === "notes" && input("notes")}
      {pings.layer}
      <ModeRail rs={rs} modes={modes} mode={mode} choose={choose} foot={foot} phone={d.phone} />
      {mode === "tokens" && <SubColumn rs={rs} lang={host.lang} mode="tokens" tools={tokenTools} hint={touch ? rs.tokensHintTouch : rs.tokensHint} />}
      {mode === "notes" && <SubColumn rs={rs} lang={host.lang} mode="notes" tools={noteTools} hint={touch ? rs.notesHintTouch : rs.notesHint} />}
      {readerDraws && <SubColumn rs={rs} lang={host.lang} mode="draw" tools={readerTools} hint={rs.readerDrawHint} />}
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-rail-said">
        {said}
      </span>
    </>
  );
  return { layer, active };
}
