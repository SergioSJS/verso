// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tokens of the play view (ADR 0121 P0-2, P0-3, P0-7): drawn in the
// scene's units under the camera (their picture, round), and over them, at
// one size on the screen whatever the zoom, what a game master knows from
// other tables' name plates — the name and the bar under each token, hidden
// when the token is too small on screen for them; the selected one's own
// ring thicker in the accent (token.css) and, not by colour alone, its
// plate made solid. The pointer never reaches these: the stage hits a token by its
// padded circle (playHit.ts). The keyboard does: Tab walks the tokens,
// Enter opens a token's sheet, the arrows move one this viewer moves.
// A token's move is drawn gliding, its plate with it (glide.ts).

import { type CSSProperties, type JSX, type KeyboardEvent, memo, useEffect, useLayoutEffect, useRef } from "react";
import { Glides } from "./glide";
import { type Cam } from "./play";
import { BAR_FROM, barShown, plateShown } from "./playHit";
import { type PlayStrings } from "./playStrings";
import { type CanvasNode, type El } from "./model";
import { TokenCard, useTokenFace } from "./tokenCard";
import { TokenFace } from "./tokenFaceBox";
import { type BoardHost } from "./types";

export type PlayTok = {
  el: El;
  node: CanvasNode;
  at: { left: number; top: number; width: number; height: number };
  name: string;
  label: string;
  hidden: boolean;
  mine: boolean;
  fogged: boolean;
  dragged: boolean;
  selected: boolean;
  /** A further token of its note: its own hit points (token.ts `labelsOf`). */
  shared: boolean;
};

/** The play view's tokens gliding: the tokens in the scene's units, their
 *  plates and rings in screen pixels (`plateZoom`). */
const glides = new Glides();
let plateZoom = 1;
const one = (): number => 1;
const zoomNow = (): number => plateZoom;

/** The selected token's HUD (its ring of buttons, tokenPanel.tsx) moved
 *  with the token's glide, by the same `translate` as its ring and plate:
 *  placed round where the token is, it was drawn at the cell before the
 *  token reached it (the maintainer's report of 2026-11-19). Only while it
 *  is round the token (`data-mode="ring"`; the strip at the foot stays,
 *  token.css). Returns what stops it. */
export const glideHud = (id: string, el: HTMLElement): (() => void) => glides.show(id, el, zoomNow);

/** A ref that has `glides` move the element showing the token `id`. */
const glideRef =
  (id: string, scale: () => number) =>
  (el: HTMLElement | null): (() => void) | undefined =>
    el ? glides.show(id, el, scale) : undefined;

/** A token's box in the world, placed by a transform: a box placed by
 *  `left` and `top` is painted snapped to a whole unit of the world before
 *  the stage's zoom, so a token between cells (dragged, moved free) was
 *  drawn up to a unit off the place it holds, 18 px at 1800 % (the ring
 *  spec, 2026-11-19); a transform is drawn where it says. The glide's own
 *  `translate` goes on top of it (glide.ts). */
export const placed = (at: PlayTok["at"]): CSSProperties => ({ left: 0, top: 0, width: at.width, height: at.height, transform: `translate(${at.left}px, ${at.top}px)` });

export function PlayTokenWorld({ toks, host, tick, ps, moveLabel, paused, onFocus, onKey, said }: { toks: readonly PlayTok[]; host: BoardHost; tick: number; ps: PlayStrings; moveLabel: (name: string) => string; paused: boolean; onFocus: (id: string) => void; onKey: (e: KeyboardEvent<HTMLDivElement>, id: string) => void; /** Changes when a move is refused (useMoves's `said.n`). */ said?: number | undefined }): JSX.Element {
  // Where each token is: a change since the last render glides (dragged
  // ones are drawn under the pointer).
  useLayoutEffect(() => {
    for (const t of toks) glides.place(t.el.id, t.at.left, t.at.top, Math.max(t.at.width, t.at.height), t.dragged);
    glides.keep(new Set(toks.map((t) => t.el.id)));
  }, [toks]);
  // Something said (a refusal): a step leaning toward its cell comes back.
  const saidWas = useRef(said);
  useEffect(() => {
    if (said !== saidWas.current) glides.refused();
    saidWas.current = said;
  }, [said]);
  const refs = useRef(new Map<string, ReturnType<typeof glideRef>>());
  const refOf = (id: string): ReturnType<typeof glideRef> => {
    let r = refs.current.get(id);
    if (!r) refs.current.set(id, (r = glideRef(id, one)));
    return r;
  };
  const key = (e: KeyboardEvent<HTMLDivElement>, id: string): void => {
    // A step key: its move leans toward the cell until the room took it
    // (with no room nothing judges it: it goes at once).
    if (host.room?.moveToken) glides.expect(id);
    onKey(e, id);
    if (!e.defaultPrevented || e.key === "Enter") glides.unexpect(id);
  };
  return (
    <>
      {toks.map((t) => (
        <div
          key={t.el.id}
          ref={refOf(t.el.id)}
          className={`board-play-token${t.hidden ? " is-hidden" : ""}${t.mine ? " is-mine" : ""}${t.dragged ? " is-dragged" : ""}${t.selected ? " is-selected" : ""}`}
          style={placed(t.at)}
          data-testid="board-play-token"
          data-token={t.el.id}
          tabIndex={0}
          role="button"
          aria-label={t.mine ? moveLabel(t.name) : t.name}
          aria-pressed={t.selected}
          aria-describedby={t.mine ? "board-play-move-help" : undefined}
          aria-disabled={t.mine && paused ? true : undefined}
          onFocus={() => onFocus(t.el.id)}
          onKeyDown={(e) => key(e, t.el.id)}
        >
          {/* At one size, scaled to the token (tokenFaceBox.tsx): a token of a fine grid keeps its face's proportions. */}
          <TokenFace w={t.at.width} h={t.at.height}>
            <TokenCard id={t.el.id} node={t.node} host={host} tick={tick} label={t.label} players={null} active={false} shared={t.shared} selected={t.selected} />
          </TokenFace>
          {t.hidden && <span className="sr-only">{ps.hiddenFromPlayers}</span>}
        </div>
      ))}
    </>
  );
}

const Plate = memo(function Plate({ t, host, tick, ps, x, y, side }: { t: PlayTok; host: BoardHost; tick: number; ps: PlayStrings; x: number; y: number; side: number }): JSX.Element {
  const face = useTokenFace(t.el.id, t.node, host, tick, t.label, null, t.shared);
  // Under BAR_FROM the plate says the name only, its width a few tokens'
  // (the gate's D4: at the board's 50 % no token said whose it was).
  const bar = barShown(side, 1, t.selected);
  const small = side < BAR_FROM;
  const id = t.el.id;
  const plate = useRef<ReturnType<typeof glideRef>>(null);
  plate.current ??= glideRef(id, zoomNow);
  return (
    <>
      <span ref={plate.current} className={`board-play-plate${t.selected ? " is-selected" : ""}${small ? " is-small" : ""}`} style={{ left: x, top: y + side / 2 + 3, ...(small ? { maxWidth: Math.max(64, 3 * side) } : {}) }} aria-hidden="true" data-testid="board-play-plate" data-token-plate={id} data-side={Math.round(side)}>
        <span className="board-play-plate-name" style={small ? { maxWidth: Math.max(64, 3 * side) } : undefined}>
          {face.name || ps.hiddenFromPlayers}
        </span>
        {bar && face.fill !== null && (
          <span className={`board-play-plate-bar${face.state ? ` is-${face.state}` : ""}`} data-testid="board-play-plate-bar" data-bar={face.bar?.key}>
            <span className="board-play-plate-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, face.fill)) * 100)}%` }} />
            {/* The tracker's own name beside its value (2026-11-18: "the label uses the tracker's own name"). */}
            <span className="board-play-plate-value">{face.bar ? `${face.bar.label} ${face.bar.current}/${face.bar.max}` : face.state ? face.ts.state[face.state] : ""}</span>
          </span>
        )}
        {bar && face.bar2 && face.fill2 !== null && (
          <span className="board-play-plate-bar is-second" data-testid="board-play-plate-bar2" data-bar={face.bar2.key}>
            <span className="board-play-plate-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, face.fill2)) * 100)}%` }} />
            <span className="board-play-plate-value">{`${face.bar2.label} ${face.bar2.current}/${face.bar2.max}`}</span>
          </span>
        )}
      </span>
    </>
  );
});

/** The plates and the ring, in screen pixels for the camera now. */
export function PlayPlates({ toks, cam, host, tick, ps }: { toks: readonly PlayTok[]; cam: Cam; host: BoardHost; tick: number; ps: PlayStrings }): JSX.Element {
  plateZoom = cam.zoom;
  return (
    <div className="board-play-plates" aria-hidden="true">
      {toks.map((t) => {
        const side = Math.min(t.at.width, t.at.height) * cam.zoom;
        if (!plateShown(Math.min(t.at.width, t.at.height), cam.zoom) && !t.selected) return null;
        const x = (t.at.left + t.at.width / 2 + cam.scrollX) * cam.zoom;
        const y = (t.at.top + t.at.height / 2 + cam.scrollY) * cam.zoom;
        return <Plate key={t.el.id} t={t} host={host} tick={tick} ps={ps} x={x} y={y} side={side} />;
      })}
    </div>
  );
}
