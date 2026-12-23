// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The arrows round a selected token on a touch screen, a way tapped and its
// "Mover?" (ADR 0121 item 5a, decided 2026-11-21): over the map, following
// the view. An arrow is one cell, held it repeats; the question says how far
// and moves nothing without *Sim*; a walk under way shows *Parar*.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useReducer, useRef } from "react";
import { type El } from "./model";
import { type MoveStrings } from "./moveStrings";
import { type Grid } from "./scene";
import { type Walk, type Way } from "./useWalk";
import { PAD_BTN, padRing, padSteps, type Wind } from "./walk";

const BTN = PAD_BTN;
/** How long an arrow is held before it repeats, and how often then. */
const HOLD_MS = 350;
const REPEAT_MS = 130;
/** What the question takes of the foot, from the map's lower edge and to each
 *  side of its middle, a finger's width of air with it (css/walk.css). */
const ASK_ROOM = 232;
const ASK_HALF = 200;

type Props = {
  ms: MoveStrings;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  walk: Walk;
  /** The token the arrows stand round, as it is drawn; null: no arrows. */
  token: { id: string; name: string; box: { x: number; y: number; width: number; height: number }; grid: Grid | null } | null;
  /** One cell by an arrow; `held`: its repeat. */
  step: (id: string, d: readonly [number, number], wind: Wind, held: boolean) => void;
  letGo: (wind: Wind) => void;
};

export function WalkLayer({ ms, api, walk, token, step, letGo }: Props): JSX.Element | null {
  const [, moved] = useReducer((n: number) => n + 1, 0);
  const shown = token !== null || walk.asked !== null || walk.going !== null;
  useEffect(() => {
    if (!shown) return;
    return api.current?.onScrollChange(() => moved());
  }, [api, shown]);
  const atHead = useRef<boolean | null>(null);
  const held = useRef<{ wind: Wind; timer: number; off: () => void } | null>(null);
  const release = (): void => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    window.clearTimeout(h.timer);
    h.off();
    letGo(h.wind);
  };
  /** The finger's lift heard on the whole window, whatever became of the
   *  button under it (2026-12-22: the arrow gone at the screen's edge took
   *  the lift with it, and the token walked into the wall for ever). */
  const heardUp = (pointer: number): (() => void) => {
    const up = (e: PointerEvent): void => {
      if (e.pointerId === pointer) stopHold.current();
    };
    const gone = (): void => stopHold.current();
    const hidden = (): void => {
      if (document.visibilityState === "hidden") gone();
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("blur", gone);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("blur", gone);
      document.removeEventListener("visibilitychange", hidden);
    };
  };
  const stopHold = useRef(release);
  stopHold.current = release;
  // Away with the token it moved (another selected, the buttons opened).
  useEffect(() => () => stopHold.current(), [token?.id]);

  if (!walk.asked && !walk.going) atHead.current = null;
  const st = api.current?.getAppState();
  if (!shown || !st) return null;
  const z = st.zoom.value;
  const on = (x: number, y: number): [number, number] => [(x + st.scrollX) * z, (y + st.scrollY) * z];

  const way: Way | null = walk.asked ?? walk.going;
  const line = way?.points.map(([x, y]) => on(x, y).map((v) => Math.round(v * 10) / 10).join(",")).join(" ");
  const last = way ? on(...way.points[way.points.length - 1]!) : null;
  // The question stands at the foot, or at the head when the place tapped is
  // where it would stand: settled as the way is asked, not as the view moves.
  if (last) atHead.current ??= last[1] > st.height - ASK_ROOM && Math.abs(last[0] - st.width / 2) < ASK_HALF;
  const askClass = atHead.current ? "board-walk-ask is-head" : "board-walk-ask";

  let pad: JSX.Element | null = null;
  if (token && !way) {
    const { id, box, grid } = token;
    const [cx, cy] = on(box.x + box.width / 2, box.y + box.height / 2);
    const steps = padSteps(grid);
    // Clear of the token, and of one another.
    const ring = padRing(Math.max(box.width, box.height) * z, steps.length);
    const fits = (x: number, y: number): boolean => x >= BTN / 2 && y >= BTN / 2 && x <= st.width - BTN / 2 && y <= st.height - BTN / 2;
    pad = (
      <div className="board-walk-pad" role="group" aria-label={ms.pad(token.name)} data-testid="board-walk-pad">
        {steps.map(({ wind, d, turn }) => {
          const [x, y] = [cx + ring * Math.cos(turn), cy + ring * Math.sin(turn)];
          // The one held stays under the finger, on screen or not.
          if (!fits(x, y) && held.current?.wind !== wind) return null;
          return (
            <button
              key={wind}
              type="button"
              className="board-walk-step"
              style={{ transform: `translate(${Math.round(x - BTN / 2)}px, ${Math.round(y - BTN / 2)}px)` }}
              aria-label={ms.winds[wind]}
              title={ms.winds[wind]}
              data-testid={`board-walk-${wind}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                release();
                step(id, d, wind, false);
                const again = (): void => {
                  step(id, d, wind, true);
                  if (held.current) held.current.timer = window.setTimeout(again, REPEAT_MS);
                };
                held.current = { wind, timer: window.setTimeout(again, HOLD_MS), off: heardUp(e.pointerId) };
              }}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
              onContextMenu={(e) => e.preventDefault()}
              // A keyboard's or a screen reader's press: no pointer came before it.
              onClick={(e) => e.detail === 0 && step(id, d, wind, false)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${(turn * 180) / Math.PI}deg)` }}>
                <path d="M3.5 8h8.5M8.5 4.5 12 8l-3.5 3.5" />
              </svg>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="board-walk" data-testid="board-walk">
      {way && line && last && (
        <svg className="board-walk-way" aria-hidden="true" data-testid="board-walk-way" data-steps={way.points.length - 1}>
          <polyline className="board-tokens-path-under" fill="none" points={line} />
          <polyline className="board-tokens-path" fill="none" points={line} />
          <circle className="board-walk-end" cx={last[0]} cy={last[1]} r={9} />
        </svg>
      )}
      {pad}
      {walk.asked && (
        <div
          className={askClass}
          role="alertdialog"
          aria-label={ms.walkAsk(walk.asked.far)}
          data-testid="board-walk-ask"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            walk.no();
          }}
        >
          <b>{ms.walkAsk(walk.asked.far)}</b>
          <button type="button" className="vtt-btn" onClick={walk.no} data-testid="board-walk-no">
            {ms.walkNo}
          </button>
          <button type="button" className="vtt-btn is-primary" onClick={walk.yes} data-testid="board-walk-yes">
            {ms.walkYes}
          </button>
        </div>
      )}
      {walk.going && (
        <div className={askClass} role="status" data-testid="board-walk-going">
          <b>{ms.walkGoing}</b>
          <button type="button" className="vtt-btn" onClick={walk.stop} data-testid="board-walk-stop">
            {ms.walkStop}
          </button>
        </div>
      )}
    </div>
  );
}

/** The token the arrows stand round: the one selected, where it is drawn. */
export function padToken(el: El | undefined, at: { x: number; y: number } | undefined, name: string, grid: Grid | null): Props["token"] {
  if (!el) return null;
  return { id: el.id, name, box: { x: at?.x ?? el.x, y: at?.y ?? el.y, width: el.width, height: el.height }, grid };
}
