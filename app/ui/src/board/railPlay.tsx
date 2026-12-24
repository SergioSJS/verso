// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Jogar's pieces on the board (ADR 0124 item 6, step R4), for the mode
// rail: what a player had in Jogar, on the one board.
//
// - She lands on the board with the camera on her own token (`landCam`:
//   her tokens' box grown by four cells, the token 36–96 px across), once
//   per board shown. A call lands her on the place the game master called
//   her to (2026-11-20), centred; with no place, on her token there.
// - *Meu token* (H; Alt+H in Desenho): the foot of her rail, after a
//   divider, hidden while she has no token on this board; it glides to her
//   token in the scene in view (else her first), at least 44 px across.
// - C: the selected token's sheet beside; a player with none selected, her
//   own token's.
// - With no token of hers in the scene in view, I6's line says so on the
//   board, with the way to her token in another scene.
// - The first time she plays on the rail, a short help line, once (this
//   browser remembers it).
//
// The lines stand in the rail's stack of notes at the board's top
// (`railLayer.tsx`), with the pause and a call's question.

import { type JSX, type RefObject, useEffect, useRef, useState } from "react";
import { type El } from "./model";
import { type Cam, type PlayScene, fitRect, rectOf, sceneNear, tokensIn } from "./play";
import { landCam, mineCam, resizedCam, sameCam } from "./playCam";
import { type PlayStrings } from "./playStrings";
import { type RailFoot } from "./modeRail";
import { type RailStrings } from "./railStrings";
import { type Box } from "./scene";
import { type ViewNow } from "./sceneDraw";
import { ICO } from "./tools";
import { tokenNote } from "./token";
import { type BoardHost } from "./types";
import { type Land } from "./useWhere";

type Deps = {
  /** The rail is on this board now (a scene, not the player window). */
  on: boolean;
  /** A table's player (not who runs it, not the TV). */
  player: boolean;
  host: BoardHost;
  ps: PlayStrings;
  rs: RailStrings;
  scenes: readonly PlayScene[];
  elements: readonly El[];
  selected: El | undefined;
  movable: (el: El) => boolean;
  placed: ReadonlyMap<string, { x: number; y: number }>;
  live: RefObject<ViewNow>;
  /** The board's camera moved there: glided, or at once. */
  move: (to: Cam, glide: boolean) => void;
  /** A call's landing is waiting for this board: it lands her instead. */
  waiting: () => boolean;
  /** The board takes the keys (its Tokens layer), unless the person is
   *  typing elsewhere: on entering a scene and on closing the help (UX 10
   *  and M2 of the real-app test of 2026-11-21: her first T needed a click).
   *  `opened`: the board was just opened, so the focus may come from
   *  outside its tab too. */
  focus?: ((opened?: boolean) => void) | undefined;
  /** The board's view as it moves (sceneLayer's `watch`). */
  watch?: ((cb: (v: ViewNow) => void) => () => void) | undefined;
};

const HELP_KEY = "verso.board.rail.help";
/** How long a player's landing looks for her tokens at short steps. After it
 *  she is taken to them when they come to be known, if she left the view as
 *  it was. */
const LAND_WAIT_MS = 4000;
/** How long after a landing a change of the board's size is taken for the
 *  board settling (a board just opened grows as its bars settle). */
const LAND_SETTLE_MS = 1500;
const helpSeen = (): boolean => {
  try {
    return localStorage.getItem(HELP_KEY) === "1";
  } catch {
    return true;
  }
};

const boundsOf = (bs: readonly Box[]): Box | null => {
  if (bs.length === 0) return null;
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
};

export function useRailPlay(d: Deps): {
  /** The player's rail foot: Meu token, or none. */
  mine: RailFoot | undefined;
  /** H. */
  toMine: (() => void) | undefined;
  /** C. */
  sheet: () => void;
  /** Where a call or a "go there" lands on the board. */
  landOn: (scene: string, at: Land) => void;
  /** Her lines in the stack of notes: no token here, the first help. */
  notes: JSX.Element | null;
} {
  const { scenes, elements, player, ps, rs } = d;
  const size = (): { w: number; h: number } | null => {
    const v = d.live.current;
    return v && v.width > 0 ? { w: v.width, h: v.height } : null;
  };
  const cam = (): Cam | null => {
    const v = d.live.current;
    return v && v.width > 0 ? { scrollX: v.scrollX, scrollY: v.scrollY, zoom: v.zoom } : null;
  };
  /** Her tokens in a scene, where they are now. */
  const mineIn = (sc: PlayScene): Box[] =>
    tokensIn(elements, sc)
      .filter((t) => d.movable(t.el))
      .map((t) => {
        const at = d.placed.get(t.el.id) ?? t.el;
        return { x: at.x, y: at.y, width: t.el.width, height: t.el.height };
      });
  const viewNow = (): Box | null => {
    const v = d.live.current;
    return v && v.width > 0 ? rectOf(v, v.width, v.height) : null;
  };
  const inView = (): PlayScene | null => sceneNear(scenes, viewNow());
  const hasAny = player && scenes.some((sc) => mineIn(sc).length > 0);

  /** The camera on her tokens of `sc` (landCam), or null. */
  const landing = (sc: PlayScene, own: readonly Box[]): Cam | null => {
    const box = boundsOf(own);
    const s = size();
    if (!box || !s) return null;
    const side = Math.min(...own.map((b) => Math.min(b.width, b.height)));
    return landCam(box, side, sc.grid?.size ?? side, sc.box, s.w, s.h);
  };

  // Once per board shown with the rail: on her token (a call waiting lands
  // her). Her tokens may be known a moment after the board (what she edits
  // comes with the table's state): tried again for a few seconds.
  // A board drawn again in this window (its room joined again) was landed
  // on already: it opens where she looked (`shownView`).
  const landed = useRef<number | null>(d.host.shownView?.() ? 0 : null);
  const [tries, setTries] = useState(0);
  /** The view of a landing that waits, once the board has settled. */
  const waited = useRef<Cam | null>(null);
  useEffect(() => {
    // Not forgotten when she stops being a player for a moment: the table's
    // state read again (a reveal changes who sees what) took her back to
    // her token from wherever she looked (the real-Mac review of
    // 2026-11-23). Another board is another layer, landed on afresh.
    if (!d.on || !player) return;
    // In a tab behind (the window opened again with her sheet in front) the
    // board has no size, and nothing to land on: the wait starts when it is
    // shown. Its time ran out before she came to it, and she met the whole
    // map with her token 10 px wide (the VTT review of 2026-12-22).
    if (landed.current === null && !size() && d.watch) {
      return d.watch((v) => {
        if (v.width > 0) setTries((n) => n + 1);
      });
    }
    const now = performance.now();
    if (landed.current === null) landed.current = -now;
    if (landed.current >= 0) return;
    if (d.waiting()) return void (landed.current = now);
    // The first opening on a phone, its copy just come and the table's state
    // still on its way, took longer than the wait: she met the whole map, her
    // token in another scene (on a real phone, 2026-12-23). She is taken to
    // it late, unless she moved the view meanwhile.
    const past = now + landed.current;
    if (!waited.current && past > LAND_SETTLE_MS) waited.current = cam();
    const c = cam();
    if (past > LAND_WAIT_MS && c && waited.current && !sameCam(c, waited.current)) return void (landed.current = now);
    const sc = scenes.find((x) => mineIn(x).length > 0);
    const to = sc ? landing(sc, mineIn(sc)) : null;
    if (to) {
      landed.current = now;
      d.move(to, false);
      // Late, the focus may be anywhere by now: it is left there.
      if (past <= LAND_WAIT_MS) d.focus?.(true);
      return;
    }
    if (past > LAND_WAIT_MS) return;
    const t = window.setTimeout(() => setTries((n) => n + 1), 150);
    return () => window.clearTimeout(t);
  }, [d.on, player, scenes, tries, hasAny]);

  const toMine = (): void => {
    const here = inView();
    const sc = here && mineIn(here).length > 0 ? here : scenes.find((x) => mineIn(x).length > 0);
    const own = sc ? mineIn(sc) : [];
    const c = cam();
    const s = size();
    if (!own[0] || !c || !s) return;
    d.move(mineCam(c, own[0], s.w, s.h), true);
  };

  const sheet = (): void => {
    const pick = (el: El | undefined): string | null => {
      if (!el || el.isDeleted) return null;
      for (const sc of scenes) {
        const t = tokensIn(elements, sc).find((x) => x.el.id === el.id);
        if (t) return tokenNote(t.node);
      }
      return null;
    };
    let note = pick(d.selected);
    if (!note && player) {
      const here = inView();
      const own = [...(here ? [here] : []), ...scenes].flatMap((sc) => tokensIn(elements, sc).filter((t) => d.movable(t.el)));
      note = own[0] ? tokenNote(own[0].node) : null;
    }
    if (note && d.host.exists(note)) d.host.openFile(note, true);
    else d.host.status(rs.noSheet);
  };

  // A call's (or a "go there"'s) landing, kept until the board can take it:
  // a board just opened may not know its size yet when the call arrives.
  const toLand = useRef<{ id: string; at: Land; first: boolean; since: number } | null>(null);
  const [landTries, setLandTries] = useState(0);
  const tryLand = (): boolean => {
    const want = toLand.current;
    if (!want) return true;
    const sc = scenes.find((x) => x.id === want.id);
    const s = size();
    if (!sc || !s) return false;
    toLand.current = null;
    let to: Cam | null = null;
    if (want.at?.kind === "token") to = landCam(want.at.box, want.at.side, sc.grid?.size ?? want.at.side, sc.box, s.w, s.h);
    // The place the game master called her to, centred (2026-11-20: "where
    // the GM called", not her token there).
    else if (want.at?.kind === "rect") to = fitRect(want.at.box, s.w, s.h, 0.03);
    else {
      const own = player ? mineIn(sc) : [];
      to = (own.length > 0 ? landing(sc, own) : null) ?? fitRect(sc.box, s.w, s.h, 0.03);
    }
    // On a board just opened it is at once, as her first landing is.
    d.move(to, !want.first);
    d.focus?.(want.first);
    settle(to, s);
    return true;
  };
  // The size the landing was worked out for may change just after it (the
  // board just opened grows as its bars settle: 765 then 791 px high, her
  // view's middle 7.6 units off the called place, 2026-11-24). The board's
  // own view signal (`watch`, which hears each change of its camera or
  // size, nothing at rest) is heard for LAND_SETTLE_MS: once the camera is
  // where the landing put it (at once, or at a glide's end), a new size
  // keeps the same place in its middle. Her first pan or zoom, a new
  // landing, or the board going ends it; so does the time, so that her own
  // resize of the window later is not taken for the board settling.
  const unsettle = useRef<(() => void) | null>(null);
  const settle = (to: Cam, at: { w: number; h: number }): void => {
    unsettle.current?.();
    const watch = d.watch;
    if (!watch) return;
    let want = to;
    let was = at;
    let arrived = false;
    let done = false;
    let off: (() => void) | null = null;
    const timer = window.setTimeout(() => end(), LAND_SETTLE_MS);
    const end = (): void => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      off?.();
      if (unsettle.current === end) unsettle.current = null;
    };
    unsettle.current = end;
    off = watch((v) => {
      if (done || v.width <= 0) return;
      const c: Cam = { scrollX: v.scrollX, scrollY: v.scrollY, zoom: v.zoom };
      if (!sameCam(c, want)) {
        if (arrived) end();
        return;
      }
      arrived = true;
      if (v.width === was.w && v.height === was.h) return;
      const now = { w: v.width, h: v.height };
      want = resizedCam(c, was, now);
      was = now;
      d.move(want, false);
    });
    if (done) off();
  };
  useEffect(() => () => unsettle.current?.(), []);
  const landOn = (id: string, at: Land): void => {
    // This board's landing: her own first landing, whose effect may run
    // just after, never undoes it.
    const first = landed.current === null || landed.current < 0;
    if (d.on && player) landed.current = performance.now();
    toLand.current = { id, at, first, since: performance.now() };
    if (!tryLand()) setLandTries((n) => n + 1);
  };
  useEffect(() => {
    const want = toLand.current;
    if (!want || tryLand()) return;
    if (performance.now() - want.since > LAND_WAIT_MS) return void (toLand.current = null);
    const t = window.setTimeout(() => setLandTries((n) => n + 1), 100);
    return () => window.clearTimeout(t);
  }, [landTries, scenes]);

  // Her lines: no token in the scene in view; the first help.
  const [help, setHelp] = useState(() => !helpSeen());
  const [, setTick] = useState(0);
  // The scene in view changes as the board moves: drawn again only when it
  // is another (Fable 2026-11-21 board-ui M6: a tick every 600 ms drew the
  // layer again on a phone with nothing changing). Her tokens moving are
  // new elements, which draw it anyway.
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const seen = useRef<string | null>(null);
  const watch = d.watch;
  useEffect(() => {
    if (!d.on || !player || !watch) return;
    return watch((v) => {
      const id = sceneNear(scenesRef.current, v.width > 0 ? rectOf(v, v.width, v.height) : null)?.id ?? null;
      if (id === seen.current) return;
      seen.current = id;
      setTick((n) => n + 1);
    });
  }, [d.on, player, watch]);
  const here = d.on && player ? inView() : null;
  // A window that only looks waits to be told whose the tokens are.
  const alone = here !== null && mineIn(here).length === 0 && d.host.looks?.known() !== false;
  const elsewhere = alone ? scenes.find((sc) => sc.id !== here?.id && mineIn(sc).length > 0) : undefined;
  const goElsewhere = (sc: PlayScene): void => {
    const to = landing(sc, mineIn(sc));
    if (to) d.move(to, true);
    d.focus?.();
  };
  const closeHelp = (): void => {
    setHelp(false);
    d.focus?.();
    try {
      localStorage.setItem(HELP_KEY, "1");
    } catch {
      // Nothing kept: shown again next time.
    }
  };
  // One card at a time: "Arraste o seu token… o botão Meu token" stood under
  // "Você não tem token nesta cena" (the VTT review of 2026-12-22). The help
  // waits for a token of hers to speak of.
  // It teaches moving: nothing moves in a window that only looks.
  const coach = help && hasAny && !alone && !d.host.looks;
  const notes =
    d.on && player && (alone || coach) ? (
      <>
        {alone && (
          <div className="board-rail-alone" role="status" data-testid="board-rail-alone">
            <p>{ps.alone}</p>
            {elsewhere && (
              <button type="button" onClick={() => goElsewhere(elsewhere)} data-testid="board-rail-alone-mine">
                {ps.aloneMine(elsewhere.name)}
              </button>
            )}
          </div>
        )}
        {coach && (
          <div className="board-rail-help" role="note" data-testid="board-rail-help">
            <p>{typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? rs.helpTouch : rs.help}</p>
            <button type="button" onClick={closeHelp} data-testid="board-rail-help-ok">
              {rs.helpOk}
            </button>
          </div>
        )}
      </>
    ) : null;

  const mine: RailFoot | undefined = hasAny ? { label: ps.mine, title: rs.mineTitle, run: toMine, testId: "board-rail-mine", d: ICO.bring } : undefined;
  return { mine, toMine: hasAny ? toMine : undefined, sheet, landOn, notes };
}
