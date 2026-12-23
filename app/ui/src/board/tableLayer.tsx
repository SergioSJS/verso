// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table on the board (ADR 0121 item 13; ADR 0124, one board for
// everyone since Jogar was removed, step R7): the mode rail and its modes
// (`railLayer.tsx`), the top bar (the scene chip, where they are, the
// switches, Desfazer · Trazer todos aqui · Janela do jogador · ⋯), Jogar's
// pieces on the board (`railPlay.tsx`), and "Trazer todos aqui": the game
// master's act that moves every viewer's camera to a rectangle, and what a
// viewer does when it comes — her window asks first and moves after 5 s
// with no "Não"; the camera glides there (jumps, with reduced motion),
// waits for a drag in progress, announces it politely without naming the
// place, and keeps "Voltar para onde eu estava". What is sent is a
// rectangle and a number, never an element's id; the server relays it only
// from the game master (`presence.rs`).
//
// The player window (`/v/`, ADR 0121 T7b'; ADR 0124 R6, the TV) is this
// board as the chosen player is served it: read-only, in Tokens mode with no
// rail (the canvas pans and zooms, nothing is selected or moved), full
// screen with F, and it follows "Trazer todos aqui" at once, with no
// question and no way back (`tvLayer.tsx`). The board (`view.tsx`) only
// places what this returns.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { covered } from "./covered";
import { hiddenData, isHidden } from "./hidden";
import { hiddenStrings } from "./hiddenStrings";
import { HALF, MOON, SUN } from "./lightDraw";
import { type El } from "./model";
import { sceneHolding } from "./tokenFit";
import { type Cam, type PlayScene, between, bringTarget, busy, cameraAt, distinctNames, meets, playScenes, rectOf, sceneNear } from "./play";
import { type ScenesPlay } from "./sceneLayer";
import { PlayBar } from "./playBar";
import { type Box } from "./scene";
import { type Watch } from "./mapsView";
import { ask } from "../dialog";
import { type PlayStrings, playStrings } from "./playStrings";
import { type ViewNow } from "./sceneDraw";
import { MoveNotice } from "./moveNotice";
import { BoardIcon, ICO } from "./tools";
import { type BoardHost, type BoardVerb } from "./types";
import { playOnCall } from "./soundCall";
import { useMoves } from "./useMoves";
import { useUndo } from "./useUndo";
import { downNow } from "./roomDown";
import { nodeData } from "./model";
import { duplicateScene } from "./sceneCopyLayer";
import { isToken, tokenNote } from "./token";
import { sceneOf } from "./scene";
import { visionOf } from "./vision";
import { visionStrings } from "./visionStrings";
import { sayHeld } from "./heldLine";
import { sightSaid, turnVisionOn } from "./visionQuick";
import { type Land, useWhere } from "./useWhere";
import { useTeleportFollow } from "./teleportFollow";
import { useTeleportShut } from "./teleportShut";
import { addTokenFromPicker } from "./playAdd";
import { guardedOf, plainOf, shownScenes, useMapGuard } from "./mapPicture";
import { useBoardUnseen } from "./boardUnseen";
import { Ico } from "./vttUi";
import { useReadTime } from "./readTime";
import { PLAYERS } from "./fog";
import { type RailState } from "./railState";
import { useRail } from "./railLayer";
import { useRailPlay } from "./railPlay";
import { type NotesActs } from "./railNotes";
import { type TokenGroup } from "./tokenGroup";
import { whereStrings } from "../play/whereStrings";
import { railStrings } from "./railStrings";
import { answersNo, askLeft, PING } from "./ping";
import { typing } from "./tokenGuard";
import { type MenuItem } from "./barModel";
import { keysAtHand } from "../screen/openFocus";
import { ambienceStrings } from "./ambienceStrings";
import { STRENGTHS, WEATHER_KINDS, type WeatherKind } from "./weather";

/** A cloud, the weather's submenu (Lucide's `cloud`, ISC). */
/** What falls or drifts, under the cloud of *Clima*. */
const WEATHER_ICO: Record<WeatherKind, string> = {
  rain: "M11.2 8.5H5.6a3.2 3.2 0 1 1 3-4.1h.8a2.1 2.1 0 1 1 1.8 4.1zM5.5 11l-.8 2.5M8.3 11l-.8 2.5M11.1 11l-.8 2.5",
  snow: "M8 2v12M2.8 5l10.4 6M13.2 5 2.8 11M6.5 3 8 4.5 9.5 3M6.5 13 8 11.5 9.5 13",
  mist: "M3 5h10M2 8h9M5 11h9",
};
const CLOUD = "M11.6 12.7H6a4.7 4.7 0 1 1 4.5-6h1.1a3 3 0 1 1 0 6z";
import { TvChrome, tvOf } from "./tvLayer";

export { tvOf };

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  selected: El | undefined;
  elements: readonly El[];
  live: RefObject<ViewNow>;
  phone: boolean;
  /** The board's own element: its keys move a selected token (T10). */
  container?: RefObject<HTMLDivElement | null>;
  /** Set when the person changed the board: what the board then saves. */
  touched?: { current: boolean };
  /** Filled with the asking of a torch of hers lit or put out (useMoves.ts), for the token's buttons, drawn before this layer. */
  torch?: { current: (id: string, lit: boolean) => void } | undefined;
  /** What the scenes give the table (doors, quick fog, the grid's aligner,
   *  token vision, the editors). */
  sp?: ScenesPlay;
  /** The board's view as it moves: the bar names the scene nearest its middle. */
  watch?: Watch;
  /** The mode rail's state (ADR 0124), the board's. */
  rail: RailState;
  /** Notas mode's acts (R8), the board's. */
  notes?: NotesActs | undefined;
  /** What is done to several tokens at once (tokenLayer.tsx). */
  group?: TokenGroup | undefined;
};

/** Excalidraw's own zoom range. */
const BOARD_ZOOM: [number, number] = [0.1, 30];
/** How long a glide takes, and how long a viewer's drag is waited for. */
const GLIDE_MS = 380;
const WAIT_MS = 5000;

const reduced = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The camera that shows `rect` in Excalidraw: its zoom held to its range. */
function boardCamera(rect: { x: number; y: number; width: number; height: number }, w: number, h: number): Cam {
  const c = cameraAt(rect, w, h);
  const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], c.zoom));
  return { zoom, scrollX: w / (2 * zoom) - (rect.x + rect.width / 2), scrollY: h / (2 * zoom) - (rect.y + rect.height / 2) };
}

export function useTable({ api, host, writable, selected, elements, live, phone, container, touched, torch, sp, watch, rail, notes, group }: Deps): { panel: JSX.Element | null; verbs: () => BoardVerb[]; bar: JSX.Element | null; layer: JSX.Element | null; dialog: JSX.Element | null } {
  const ps: PlayStrings = useMemo(() => playStrings(host.lang), [host.lang]);
  const rs = useMemo(() => railStrings(host.lang), [host.lang]);
  const tv = useMemo(tvOf, []);
  // The player window is never the game master's: whatever the board holds, a hidden thing is not drawn.
  const master = !tv && writable && (host.tokens?.master() ?? false);
  const scenes = useMemo(() => playScenes(elements, host.lang, host.strings), [elements, host.lang, host.strings]);
  // Tokens moved by keys and drops, and the scene's pause (ADR 0121 T10):
  // the player window moves nothing.
  const mv = useMoves({ api, host, scenes, elements, master, container: tv ? undefined : container, touched });
  if (torch) torch.current = mv.torch;
  // Whose the tokens are: who moves one, or — in *See as player*, where
  // nothing moves — what the server told of the player's sheets.
  const looks = host.looks;
  const [, setKnown] = useState(0);
  useEffect(() => looks?.changed(() => setKnown((n) => n + 1)), [looks]);
  const owned = (el: El): boolean => {
    if (!looks) return mv.movable(el);
    const node = el.isDeleted ? undefined : nodeData(el);
    const note = node && isToken(node) ? tokenNote(node) : null;
    return note !== null && looks.hers(note);
  };
  // ⌘Z: the board's steps and this window's own moves, one order (the decision of 2026-11-19).
  const undo = useUndo({ api, container: tv ? undefined : container, mv, master, refused: () => downNow(host.room) });
  const glide = useRef(0);
  // Where this viewer was before the game master moved them: the way back.
  const before = useRef<Cam | null>(null);
  const [moved, setMoved] = useState(false);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  // Where a call or a "go there" lands (set by useRailPlay, below).
  const railLanding = useRef<((id: string, at: Land) => void) | null>(null);

  const stop = (): void => {
    if (glide.current) window.cancelAnimationFrame(glide.current);
    glide.current = 0;
  };
  /** Move a camera from one place to another: at once with reduced motion. */
  const run = (from: Cam, to: Cam, apply: (c: Cam) => void): void => {
    stop();
    if (reduced()) {
      apply(to);
      return;
    }
    const t0 = performance.now();
    const step = (now: number): void => {
      const t = (now - t0) / GLIDE_MS;
      apply(between(from, to, t));
      glide.current = t < 1 ? window.requestAnimationFrame(step) : 0;
    };
    glide.current = window.requestAnimationFrame(step);
  };
  useEffect(() => stop, []);

  const boardCam = (): Cam => {
    const s = api.current?.getAppState();
    return { scrollX: s?.scrollX ?? 0, scrollY: s?.scrollY ?? 0, zoom: s?.zoom?.value ?? 1 };
  };
  const setBoard = (c: Cam): void => {
    // The view is set on purpose (a bring, a landing): the board no longer
    // fits itself to its pane when the pane settles.
    if (touched) touched.current = true;
    api.current?.updateScene({ appState: { scrollX: c.scrollX, scrollY: c.scrollY, zoom: { value: c.zoom } } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };
  const viewBox = (): Box | null => {
    const v = live.current;
    return v && v.width > 0 ? rectOf(v, v.width, v.height) : null;
  };

  // Bring everyone here: the rectangle of what this window shows (or of the
  // one thing selected on the board), told to the room.
  const canBring = master && host.room !== undefined;
  const bring = (): void => {
    if (!canBring) return;
    const view = viewBox();
    if (!view) return;
    // A selected element that is hidden is never the place: where it is would be told.
    const picked = selected && !selected.isDeleted ? selected : null;
    const rect = bringTarget(view, picked ? { x: picked.x, y: picked.y, width: picked.width, height: picked.height } : null, picked ? isHidden(picked) : false);
    bringAll(rect);
  };
  /** Everyone's view to `rect` (Juntar, decided 2026-11-19): the room's
   *  viewers of this board (the TV too), and every player who is elsewhere,
   *  called to the scene the place lies on — her window asks her first and
   *  lands where he called her (play/where.ts). */
  const bringAll = (rect: Box): void => {
    host.room?.bring([rect.x, rect.y, rect.width, rect.height]);
    host.status(ps.brought);
    const w = host.where;
    if (!w || !w.runs()) return;
    const mid = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    // The scene the place lies on, else the one nearest it (the chip's).
    const sc = scenesRef.current.filter((x) => mid.x >= x.box.x && mid.y >= x.box.y && mid.x <= x.box.x + x.box.width && mid.y <= x.box.y + x.box.height).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0] ?? sceneNear(scenesRef.current, rect);
    // Its sound starts (ADR 0124 item 11, *Tocar ao chamar*).
    if (sc) playOnCall(w.board(), sc.id, elements, host.lang);
    const away = (w.people() ?? []).filter((p) => p.board !== w.board()).map((p) => p.by_id);
    if (!sc || away.length === 0) return;
    // A secret scene calls nobody (decided 2026-12-06): who was not called is said.
    const hidden = (r: { scene_hidden?: readonly string[] }): string => (r.scene_hidden && r.scene_hidden.length > 0 ? whereStrings(host.lang).sceneHidden(r.scene_hidden) : "");
    void w.summon(sc.id, away, [rect.x, rect.y, rect.width, rect.height]).then((r) => host.status(r ? `${ps.brought} ${rs.called(r.reached)}${hidden(r)}` : rs.callFailed));
  };

  // "Trazer todos aqui" (ADR 0124, Juntar decided 2026-11-19): a player's
  // window asks first, and moves after 5 s with no "Não"; the player
  // window (the TV) always follows, with no question.
  const [asking, setAsking] = useState<{ who: string; started: number; go: () => void; left: number } | null>(null);
  useEffect(() => {
    if (!asking) return;
    const t = window.setInterval(() => {
      const left = askLeft(asking.started, performance.now());
      if (left > 0) return setAsking((a) => (a && a.left !== left ? { ...a, left } : a));
      window.clearInterval(t);
      setAsking(null);
      asking.go();
    }, 200);
    return () => window.clearInterval(t);
  }, [asking?.started]);
  // Esc or N answers Não while the question is up, said in the status
  // (Fable 2026-11-21 board-ui M14).
  useEffect(() => {
    if (!asking) return;
    if (keysAtHand()) host.status(rs.askKeys);
    const keys = (e: KeyboardEvent): void => {
      if (e.repeat || !answersNo(e, typing(e.target))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setAsking(null);
      host.status(rs.bringStayed);
    };
    window.addEventListener("keydown", keys, true);
    return () => {
      window.removeEventListener("keydown", keys, true);
      // The question's keys go with it (any later words stay): they stood
      // in the status bar for minutes (2026-12-22).
      const line = document.getElementById("status");
      if (line?.textContent === rs.askKeys) line.textContent = "";
    };
  }, [asking?.started]);
  // What a viewer does when the game master brings everyone to `rect`.
  const arrive = (rect: Box, who = ""): void => {
    if (tv) {
      // The TV goes to the place when it lies on a scene it is served.
      if (scenesRef.current.some((s) => meets(rect, s.box))) arriveNow(rect);
      return;
    }
    if (!master) {
      setAsking({ who, started: performance.now(), left: PING.askMs / 1000, go: () => arriveNow(rect) });
      return;
    }
    arriveNow(rect);
  };
  const arriveNow = (rect: Box): void => {
    // The TV has no way back: nobody stands at it to press it.
    if (!tv) {
      if (!before.current) before.current = boardCam();
      setMoved(true);
    }
    const go = (): void => {
      const v = live.current;
      if (!v || v.width <= 0) return;
      run(boardCam(), boardCamera(rect, v.width, v.height), setBoard);
    };
    // A drag in progress is not dropped by the camera (N-M10): the move waits.
    const began = performance.now();
    const wait = (): void => {
      if (busy(api.current?.getAppState() as never) && performance.now() - began < WAIT_MS) window.setTimeout(wait, 150);
      else go();
    };
    wait();
  };
  const arriveRef = useRef(arrive);
  arriveRef.current = arrive;

  useEffect(() => {
    const room = host.room;
    if (!room) return;
    const seen = new Map<string, number>();
    // A bring already in the presence when this window comes is old.
    for (const [id, p] of room.people()) if (p.bring) seen.set(id, p.bring.n);
    return room.watchPeople(() => {
      for (const [id, p] of room.people()) {
        const b = p.bring;
        if (!b || seen.get(id) === b.n) continue;
        seen.set(id, b.n);
        arriveRef.current({ x: b.rect[0], y: b.rect[1], width: b.rect[2], height: b.rect[3] }, p.username);
      }
    });
  }, [host.room]);

  const back = (): void => {
    // A glide still under way would carry the camera on to the place after it was sent back.
    stop();
    const b = before.current;
    before.current = null;
    setMoved(false);
    if (b) run(boardCam(), b, setBoard);
  };
  const dismiss = (): void => {
    before.current = null;
    setMoved(false);
  };
  useReadTime(moved, "board-bring-note", dismiss);

  // The player window (T7b'): the game master of a table on a server opens
  // the scene in view as a chosen player sees it, on a screen of its own.
  const playerWindow = master && host.tokens?.playWindow?.can() ? host.tokens.playWindow : undefined;
  const openWindow = (testId: string): void => {
    if (!playerWindow) return;
    const scene = sceneNear(scenesRef.current, viewBox());
    // This board's own button: another board's, in a tab behind, stands nowhere.
    const r = (container?.current?.closest(".leaf") ?? document).querySelector(`[data-testid="${testId}"]`)?.getBoundingClientRect();
    playerWindow.open({ x: r ? r.left : 40, y: r ? r.bottom : 80 }, scene?.id ?? null);
  };

  // The game master pauses the scene in view.
  const near = mv.canPause && !tv ? sceneNear(scenesRef.current, viewBox()) : null;
  const nearPaused = near ? mv.paused.has(near.id) : false;
  const togglePause = (): void => {
    const sc = sceneNear(scenesRef.current, viewBox());
    if (sc) mv.togglePause(sc);
  };

  // Where everyone is (ADR 0121 item 13): this window says where it plays;
  // a call or the game master's "go there" moves the board there.
  const landAt = (id: string | null, at: Land): void => {
    if (railLanding.current && !tv && id !== null) railLanding.current(id, at);
  };
  // The board's scene the bar names: the one nearest the view's middle.
  const [nearId, setNearId] = useState<string | null>(null);
  useEffect(() => (watch ? watch((v) => setNearId(sceneNear(scenesRef.current, v.width > 0 ? rectOf(v, v.width, v.height) : null)?.id ?? null)) : undefined), [watch]);
  const looking = (scenes.find((x) => x.id === nearId) ?? scenes[0])?.id ?? null;
  // A player is told of the pause of the scene she looks at, and of those
  // her tokens stand in; not of another's of the board (2026-12-22).
  const stops = (x: PlayScene): boolean => mv.canPause || x.id === looking || elements.some((e) => !e.isDeleted && owned(e) && sceneHolding(scenes, { x: e.x + e.width / 2, y: e.y + e.height / 2 })?.id === x.id);
  const pausedNames = scenes.filter((x) => mv.paused.has(x.id) && stops(x)).map((x) => x.name);
  const wh = useWhere({ host, scenes, elements, open: null, looking, master, windowed: tv !== null || looks !== undefined, movable: owned, land: landAt, view: viewBox, container, railed: true });
  const player = !tv && !master && host.tokens?.seat?.() === "player" && host.pause?.there() === true && host.pause.solo?.() !== true;

  // The board takes the keys (its Tokens layer), never away from a field
  // the person is typing in (UX 10 and M2 of the real-app test of
  // 2026-11-21: the first key needed a click on the board). Her first
  // landing comes a frame before the layer is drawn: it is looked for again
  // over a few frames. Only a board just opened (`opened`) takes the focus
  // from outside its tab; a call landing or a scene picked takes it only
  // from the page or from inside this board's tab, its chip's menu
  // included (Fable 2026-11-22 ui M7: the file tree, a note in another
  // pane or the chat lost the focus without a word).
  const focusBoard = (opened = false, tries = 20): void => {
    const a = document.activeElement;
    if (a?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
    const tab = container?.current?.closest(".leaf") ?? container?.current ?? null;
    if (!opened && a && a !== document.body && !tab?.contains(a)) return;
    const layer = container?.current?.querySelector<HTMLElement>(".board-tokens-mode");
    if (layer) layer.focus({ preventScroll: true });
    else if (tries > 0) window.requestAnimationFrame(() => focusBoard(opened, tries - 1));
  };
  const toScene = (id: string): void => {
    const sc = scenesRef.current.find((x) => x.id === id);
    const v = live.current;
    if (!sc || !v || v.width <= 0) return;
    setNearId(id);
    run(boardCam(), boardCamera(sc.box, v.width, v.height), setBoard);
    // After the chip's menu gives the focus back to the chip.
    window.requestAnimationFrame(() => focusBoard());
  };

  // The outline's scenes: each glides the board there.
  const panel =
    scenes.length > 0 && !tv ? (
      <section className="board-play-panel" data-testid="board-play-panel">
        <h3>{ps.scenes}</h3>
        <ul aria-label={ps.scenes}>
          {scenes.map((s) => (
            <li key={s.id}>
              <button type="button" className="board-outline-item" onClick={() => toScene(s.id)} data-scene-row={s.id}>
                {rs.sceneGo(s.name)}
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  // A teleported token takes the view with it (ADR 0121 item 21, T14): the
  // board's view goes there, for the token this window moved.
  const centredOn = (b: Box, zoom: number, w: number, h: number): Cam => ({ zoom, scrollX: w / (2 * zoom) - (b.x + b.width / 2), scrollY: h / (2 * zoom) - (b.y + b.height / 2) });
  // His view "Seeing as" a token follows it as hers does (2026-11-18).
  const seeingAs = master && sp?.seeing.viewing ? (sp.seeing.sees?.token ?? selected?.id ?? null) : null;
  const followNote = useTeleportFollow({
    elements,
    scenes,
    looking,
    master,
    windowed: tv !== null,
    movable: mv.movable,
    lastMoved: mv.lastMoved,
    selected: selected?.id ?? null,
    seeingAs,
    lang: host.lang,
    toBox: (box) => {
      const v = live.current;
      // In one frame with the token (teleportFollow.tsx, the UX review's
      // I5): a glide left the token in the far scene and the view behind.
      if (v && v.width > 0) {
        stop();
        setBoard(centredOn(box, v.zoom, v.width, v.height));
      }
    },
  });

  // A player's token on a teleport that does not take it: told him.
  const shutNote = useTeleportShut({ api, host, elements, scenes, on: master && !tv, lastMoved: mv.lastMoved });

  const barScene = scenes.find((x) => x.id === nearId) ?? scenes[0];
  const revealAll = (id: string): void => {
    void ask(ps.fogRevealAsk, { yes: ps.fogRevealYes, no: ps.cancel }).then((yes) => {
      if (yes) sp?.fog?.all(id, "reveal");
    });
  };
  // The pause is one switch: its name stays, its icon pressed says it
  // (2026-11-18). In a menu, where it is read, the words say what a press
  // does now (`inMenu`; 2026-12-22: "Pausar a cena" on a paused scene).
  const pauseOf = (sc: PlayScene): { on: boolean; run: () => void; label: string; title: string; inMenu?: { label: string; d: string } } | undefined => {
    if (!mv.canPause || tv) return undefined;
    const on = mv.paused.has(sc.id);
    return { on, run: () => mv.togglePause(sc), label: mv.ms.pause, title: on ? mv.ms.resumeTitle : mv.ms.pauseTitle, ...(on ? { inMenu: { label: mv.ms.resume, d: ICO.resume } } : {}) };
  };
  const scenesShort = distinctNames(scenes);
  // Token vision behind ⋯: the quick switch.
  const vsw = visionStrings(host.lang);
  const restOf = (id: string): Record<string, unknown> | undefined => {
    const f = elements.find((e) => e.id === id && !e.isDeleted);
    return f ? sceneOf(nodeData(f), host.lang)?.rest : undefined;
  };
  const hasVision = (id: string): boolean => {
    const rest = restOf(id);
    return rest !== undefined && visionOf(rest) !== null;
  };
  const visionOnOf = (s: PlayScene) =>
    master && !hasVision(s.id) && scenes.length > 0
      ? {
          label: vsw.quickOn,
          title: vsw.quickOnTitle,
          run: () => {
            const a = api.current;
            const r = a ? turnVisionOn(a, s.id, s.box, host.lang, host.tokens?.playerEdits) : null;
            if (!r) return;
            if (touched) touched.current = true;
            sayHeld(host.status, host.noTable?.there() ? vsw.noTableDone : sightSaid(vsw, r, host.lang));
          },
        }
      : undefined;
  // The map picture of a scene with vision or fog, kept from the players
  // (the gate's B1): a chip while one is readable (mapPicture.tsx).
  const sceneIds = useMemo(() => new Set(scenes.map((s) => s.id)), [scenes]);
  const visionIds = useMemo(() => new Set(scenes.filter((s) => hasVision(s.id)).map((s) => s.id)), [scenes, elements]);
  const [guarded, plain] = useMemo(() => {
    const covers = (id: string): boolean => visionIds.has(id) || (sp?.fog?.painted(id) ?? null) !== null;
    const players = (id: string): string | null => {
      const p = restOf(id)?.[PLAYERS];
      return typeof p === "string" ? p : null;
    };
    return [guardedOf(scenes, covers, players), plainOf(shownScenes(scenes, elements as unknown as El[]), covers, players)] as const;
  }, [scenes, elements, visionIds, sp?.fog]);
  const guard = useMapGuard({ host, active: master && !tv && host.sight?.there() === true, guarded, plain, scenes: sceneIds, vision: visionIds, raised: pausedNames.length > 0 });
  const unseen = useBoardUnseen(host, master && scenes.length > 0 && !tv && host.sight?.there() === true);
  const window_ = playerWindow ? (testId: string) => ({ label: ps.windowShort, title: ps.windowTitle, run: () => openWindow(testId) }) : undefined;
  // In a scene with vision cover-all does nothing to see (painted fog never
  // hides sight): its exploration begun again instead, asked first (the
  // maintainer, 2026-11-19: "não faz porra nenhuma").
  const restartOf = (id: string): (() => void) | undefined => {
    const r = sp?.seeing.restart;
    if (!r || !hasVision(id)) return undefined;
    const name = scenes.find((x) => x.id === id)?.name ?? "";
    return () =>
      void ask(vsw.resetAsk(name), { yes: vsw.resetYes, no: ps.cancel }).then((yes) => {
        if (yes) r(id);
      });
  };
  const fogAll = (id: string) => (sp?.fog ? { cover: () => sp.fog?.all(id, "cover"), reveal: () => revealAll(id), restart: restartOf(id) } : undefined);
  const wallsSeen = (sw: { on: boolean; toggle: () => void } | null | undefined) => (sw ? { label: ps.wallsShown, title: ps.wallsTitle, on: sw.on, run: sw.toggle } : undefined);
  const bringTo = canBring ? (r: Box): void => bringAll(r) : undefined;
  // Jogar's pieces on the board (R4): her landing, Meu token, C, her lines.
  const railActive = scenes.length > 0 && tv === null;
  const rp = useRailPlay({
    on: railActive,
    focus: focusBoard,
    player,
    host,
    ps,
    rs,
    scenes,
    elements,
    selected,
    movable: owned,
    placed: mv.placed,
    live,
    watch,
    move: (to, glides) => {
      const v = live.current;
      if (!v || v.width <= 0) return;
      const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], to.zoom));
      const mid = { x: v.width / (2 * to.zoom) - to.scrollX, y: v.height / (2 * to.zoom) - to.scrollY };
      const c = { zoom, scrollX: v.width / (2 * zoom) - mid.x, scrollY: v.height / (2 * zoom) - mid.y };
      if (glides) run(boardCam(), c, setBoard);
      else {
        stop();
        setBoard(c);
      }
    },
    waiting: wh.waiting,
  });
  railLanding.current = rp.landOn;
  const boardAddToken = master
    ? (sc: PlayScene): void => {
        const v = live.current;
        if (v && v.width > 0) addTokenFromPicker({ api, host, ps, touched, focus: () => container?.current?.querySelector<HTMLElement>(".board-tokens-mode")?.focus({ preventScroll: true }) }, sc, { scrollX: v.scrollX, scrollY: v.scrollY, zoom: v.zoom }, v.width, v.height);
      }
    : undefined;
  const railed = useRail({ rail, host, api, container, live, watch, phone, scenes, elements, selected, master, writable, hidden: false, tv: tv !== null, sp, mv, bringTo, bringHere: canBring ? bring : undefined, addToken: boardAddToken, mine: rp.mine, sheet: rp.sheet, notes, group });
  // A scene's name is its frame's: asked, and written as a double click on
  // the frame's own title writes it, one step of the history.
  const renameScene = async (sc: PlayScene): Promise<void> => {
    const said = await host.prompt(rs.sceneRenameAsk, sc.name === host.strings.untitledGroup ? "" : sc.name, false);
    const name = said?.trim();
    const a = api.current;
    if (!a || !name || name === sc.name) return;
    if (touched) touched.current = true;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === sc.id && !e.isDeleted ? newElementWith(e, { name } as never) : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  };
  // The scenes kept from the players, marked in the chip and its menu, and
  // the act that hides one or shows it (2026-12-22: it was only in Desenho,
  // on the frame's own border).
  const hs = hiddenStrings(host.lang);
  const hides = master && writable && host.secret !== undefined;
  const hiddenScenes = useMemo(() => new Set(hides ? elements.filter((e) => e.type === "frame" && !e.isDeleted && isHidden(e)).map((e) => e.id) : []), [hides, elements]);
  const hideScene = (sc: PlayScene): void => {
    const a = api.current;
    const frame = a?.getSceneElements().find((e) => e.id === sc.id);
    if (!a || !frame) return;
    const on = !isHidden(frame as unknown as El);
    if (touched) touched.current = true;
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === sc.id && !e.isDeleted ? newElementWith(e, { customData: hiddenData(e as unknown as El, on) } as never) : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    host.status((on ? hs.sceneHidden : hs.sceneShown)(sc.name));
  };
  // A scene duplicated from its menu: at a table hidden from the players as
  // it is made (it is being prepared), then the board goes there.
  const copyMade = useRef<string | null>(null);
  const copyScene = async (sc: PlayScene): Promise<void> => {
    const a = api.current;
    if (!a) return;
    if (touched) touched.current = true;
    copyMade.current = await duplicateScene(a, container?.current, sc.id, { hide: hides, lang: host.lang });
    if (copyMade.current && scenesRef.current.some((s) => s.id === copyMade.current)) goToCopy();
  };
  const goToCopy = (): void => {
    const id = copyMade.current;
    copyMade.current = null;
    if (id) toScene(id);
  };
  useEffect(() => {
    if (copyMade.current && scenes.some((s) => s.id === copyMade.current)) goToCopy();
  }, [scenes]);
  // The scene chip's acts (ADR 0124 item 10), for the scene it names: bring
  // everyone (Foundry's Activate), pause it, its grid (the aligner) and its
  // settings — who runs the table only.
  const sceneActs = (sc: PlayScene, runs: boolean): MenuItem[] => {
    if (!runs || !sp) return [];
    const out: MenuItem[] = [];
    if (canBring) out.push({ id: "scene-bring", d: ICO.bring, label: rs.sceneBring, desc: rs.sceneBringTitle, title: rs.sceneBringTitle, run: bring, testId: "board-scene-bar-scene-bring" });
    const pz = pauseOf(sc);
    if (pz) out.push({ id: "scene-pause", ...(pz.inMenu ?? { d: ICO.pause, label: rs.scenePause }), title: pz.title, run: pz.run, testId: "board-scene-bar-scene-pause" });
    if (hides) {
      const off = hiddenScenes.has(sc.id);
      out.push({ id: "scene-hide", icon: off ? "eye" : "eyeOff", label: off ? hs.sceneShow : hs.sceneHide, title: off ? hs.sceneShowTitle : hs.sceneHideTitle, run: () => hideScene(sc), testId: "board-scene-bar-scene-hide" });
    }
    // Dia · Penumbra · Escuro as one choice, the scene's level checked (UX 5
    // and M1 of the real-app test of 2026-11-21: in Penumbra the menu offered
    // Amanhecer and Penumbra, no Anoitecer and no mark of the level).
    const dl = sp.daylight(sc.id);
    if (dl) {
      for (const [level, d] of [["daylight", SUN], ["dim", HALF], ["dark", MOON]] as const) {
        out.push({ id: `scene-light-${level}`, d, label: dl.ls.levelName[level], title: dl.ls.levelTitle[level], run: () => dl.set(level), checked: dl.level === level, testId: `board-scene-bar-light-${level}` });
      }
    }
    // Clima › (UX 4 of 2026-11-21: the weather was four steps deep in the
    // scene's settings): none, or an effect at a strength, the scene's own checked.
    const wt = sp.weather(sc.id);
    if (wt) {
      const as = ambienceStrings(host.lang);
      const now = wt.now;
      const sub: MenuItem[] = [{ id: "weather-none", icon: "close", label: as.kinds.none, run: () => wt.set(null), checked: now === null, testId: "board-scene-bar-weather-none" }];
      for (const kind of WEATHER_KINDS) {
        for (const strength of STRENGTHS) {
          sub.push({ id: `weather-${kind}-${strength}`, d: WEATHER_ICO[kind], label: `${as.kinds[kind]} · ${as.strengths[strength].toLowerCase()}`, run: () => wt.set({ kind, strength }), checked: now?.kind === kind && now.strength === strength, testId: `board-scene-bar-weather-${kind}-${strength}` });
        }
      }
      out.push({ id: "scene-weather", d: CLOUD, label: `${as.weather} ›`, title: as.weatherHint, run: () => undefined, sub, testId: "board-scene-bar-weather" });
    }
    out.push({ id: "scene-grid", d: ICO.grid, label: ps.grid, title: ps.gridTitle, run: () => sp.align(sc.id), testId: "board-scene-bar-settings" });
    // The map lock (mapLock.ts, the maintainer's 2026-11-20): pressed while locked.
    const lk = sp.mapLock(sc.id);
    if (lk) out.push({ id: "scene-map-lock", icon: lk.locked ? "lock" : "unlock", label: lk.label, title: lk.title, run: lk.run, testId: "board-scene-bar-map-lock" });
    if (writable) out.push({ id: "scene-rename", d: "M11.2 2.6l2.2 2.2L5.6 12.6l-3 .8.8-3z", label: rs.sceneRename, title: rs.sceneRenameTitle, run: () => void renameScene(sc), testId: "board-scene-bar-scene-rename" });
    if (writable) out.push({ id: "scene-copy", icon: "copy", label: hides ? rs.sceneCopyHidden : rs.sceneCopy, title: rs.sceneCopyTitle, run: () => void copyScene(sc), testId: "board-scene-bar-scene-copy" });
    out.push({ id: "scene-settings", icon: "gear", label: rs.sceneSettings, title: rs.sceneSettingsTitle, run: () => sp.settings(sc.id), testId: "board-scene-bar-scene-settings" });
    return out;
  };
  let bar: JSX.Element | null = null;
  if (barScene && !tv && sp) {
    const b = sp.bar(barScene.id);
    // The scene chip, the where line, the switches, then Desfazer · Trazer
    // todos aqui · Janela do jogador · ⋯ (ADR 0124 item 5).
    const top = (
      <PlayBar
        ps={ps}
        title={ps.title(barScene.name)}
        scenes={scenesShort}
        hiddenScenes={hiddenScenes}
        hiddenWord={hs.sceneMark}
        scene={barScene.id}
        onScene={toScene}
        testId={b.runs ? "board-scene-bar" : "board-scene-bar-player"}
        className={`is-railed${b.runs ? "" : " is-player"}`}
        sheet={phone}
        undo={{ label: mv.ms.undo, title: master ? mv.ms.undoMasterTitle : mv.ms.undoTitle, run: () => undo.run(false), off: !undo.can.undo }}
        seen={b.runs ? wallsSeen(b.seen) : undefined}
        fogMode={b.runs && sp.seeing.fogMode ? sp.seeing.fogMode : undefined}
        pause={pauseOf(barScene)}
        bring={b.runs && bringTo ? { label: rs.bring, title: rs.bringTitle, run: bring } : undefined}
        window={b.runs ? window_?.("board-scene-bar-window") : undefined}
        visionOn={b.runs ? visionOnOf(barScene) : undefined}
        fogAll={b.runs && master ? fogAll(barScene.id) : undefined}
        where={b.runs ? (wh.line ?? undefined) : undefined}
        sceneActs={sceneActs(barScene, b.runs)}
      />
    );
    // Off a phone the bar is part of the tab's one header row (the
    // maintainer, 2026-11-20: "muito espaço, pouca utilidade na tela"):
    // the path, then the bar, then Board | Texto and who is here. A phone
    // hides that row on a board (boardphone.css): the bar stays docked.
    bar = host.headBar && !phone ? createPortal(top, host.headBar) : top;
  }
  // The phone's sheet of the board's verbs.
  const verbs = (): BoardVerb[] => {
    if (scenes.length === 0 || tv) return [];
    const out: BoardVerb[] = [];
    if (near) out.push({ id: "pause", label: nearPaused ? mv.ms.resume : mv.ms.pause, icon: nearPaused ? ICO.resume : ICO.pause, run: togglePause });
    if (canBring) out.push({ id: "bring", label: rs.bring, icon: ICO.bring, run: bring });
    if (playerWindow) out.push({ id: "window", label: ps.window, icon: ICO.window, run: () => openWindow("none") });
    return out;
  };

  // A bring's question (Juntar): Não within 5 s keeps her view. Over a
  // drawer that hides the board (the table's panel on a phone) it floats as a
  // call's does: there it was asked and answered unseen (2026-12-23).
  const askOver = asking !== null && covered(container?.current);
  const askNote = asking ? (
    <div className={`board-bring-note is-on board-bring-ask${askOver ? " table-call-ask" : ""}`} data-testid="board-bring-ask">
      <span role="status" aria-live="polite">
        {rs.bringAsk(asking.who)}
      </span>
      <button
        type="button"
        title={rs.bringNoTitle}
        aria-keyshortcuts="Escape N"
        onClick={() => {
          setAsking(null);
          host.status(rs.bringStayed);
        }}
        data-testid="board-bring-no"
      >
        {rs.bringNo} <span className="board-bring-left" data-testid="board-bring-left">{rs.bringLeft(asking.left)}</span>
      </button>
    </div>
  ) : null;
  // Moved by the game master: the way back.
  const bringNote = tv ? null : (
    <div className={`board-bring-note${moved ? " is-on" : ""}`} data-testid="board-bring-note">
      <span role="status" aria-live="polite" data-testid="board-bring-said">
        {moved ? ps.moved : ""}
      </span>
      {moved && (
        <>
          <button type="button" onClick={back} data-testid="board-bring-back">
            <Ico name="arrowLeft" />
            {ps.back}
          </button>
          <button type="button" onClick={dismiss} aria-label={ps.dismiss} title={ps.dismiss} data-testid="board-bring-dismiss">
            <Ico name="close" />
          </button>
        </>
      )}
    </div>
  );
  const pauseNote =
    pausedNames.length > 0 && !tv ? (
      <p className="board-pause-note is-railed" data-testid="board-pause-note">
        <BoardIcon d={ICO.pause} />
        <span>
          {mv.canPause ? mv.ms.pausedBannerMaster : mv.ms.pausedBanner}: {pausedNames.join(", ")}
        </span>
      </p>
    ) : null;
  const dialog = (
    <>
      <MoveNotice said={mv.said} ms={mv.ms} testId="board-move-said" />
      {guard.box}
    </>
  );
  // The notes stand in one stack at the board's top, inside its canvas,
  // under its top tools and clear of the rail's foot line and a phone's
  // rows: the pause, a bring's or a call's question, Back, the call's
  // notice, her own lines, and the map's picture still seen (at the foot
  // it lay over the fog editor's question, 2026-11-20). Where a token went
  // is last: it is up for seconds, and moves no button above it as it goes.
  const layer = tv ? (
    <>
      {railed.layer}
      <TvChrome ps={ps} name={tv.name} scenes={scenes} scene={tv.scene} live={live} watch={watch} fit={boardCamera} aim={setBoard} />
    </>
  ) : (
    <>
      {railed.layer}
      <div className="board-rail-stack" data-testid="board-rail-stack">
        {pauseNote}
        {askOver ? createPortal(askNote, document.body) : askNote}
        {bringNote}
        {wh.notice}
        {rp.notes}
        {guard.chip ?? unseen}
        {followNote}
        {shutNote}
      </div>
    </>
  );
  return { panel, verbs, bar, layer, dialog };
}
