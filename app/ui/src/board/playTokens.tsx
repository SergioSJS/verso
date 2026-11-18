// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tokens of the play view (ADR 0121 P0-2, P0-3, P0-7): drawn in the
// scene's units under the camera (their picture, round), and over them, at
// one size on the screen whatever the zoom, what a game master knows from
// other tables' name plates — the name and the bar under each token, hidden
// when the token is too small on screen for them, and the selected one's
// ring (the accent's colour and, not by colour alone, the plate made
// solid). The pointer never reaches these: the stage hits a token by its
// padded circle (playHit.ts). The keyboard does: Tab walks the tokens,
// Enter opens a token's sheet, the arrows move one this viewer moves.

import { type JSX, type KeyboardEvent, memo } from "react";
import { type Cam } from "./play";
import { BAR_FROM, barShown, plateShown } from "./playHit";
import { type PlayStrings } from "./playStrings";
import { type CanvasNode, type El } from "./model";
import { TokenCard, useTokenFace } from "./tokenCard";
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

export function PlayTokenWorld({ toks, host, tick, ps, moveLabel, paused, onFocus, onKey }: { toks: readonly PlayTok[]; host: BoardHost; tick: number; ps: PlayStrings; moveLabel: (name: string) => string; paused: boolean; onFocus: (id: string) => void; onKey: (e: KeyboardEvent<HTMLDivElement>, id: string) => void }): JSX.Element {
  return (
    <>
      {toks.map((t) => (
        <div
          key={t.el.id}
          className={`board-play-token${t.hidden ? " is-hidden" : ""}${t.mine ? " is-mine" : ""}${t.dragged ? " is-dragged" : ""}${t.fogged ? " is-fogged" : ""}${t.selected ? " is-selected" : ""}`}
          style={t.at}
          data-testid="board-play-token"
          data-token={t.el.id}
          tabIndex={0}
          role="button"
          aria-label={t.mine ? moveLabel(t.name) : t.name}
          aria-pressed={t.selected}
          aria-describedby={t.mine ? "board-play-move-help" : undefined}
          aria-disabled={t.mine && paused ? true : undefined}
          onFocus={() => onFocus(t.el.id)}
          onKeyDown={(e) => onKey(e, t.el.id)}
        >
          <TokenCard id={t.el.id} node={t.node} host={host} tick={tick} label={t.label} players={null} active={false} shared={t.shared} />
          {t.hidden && <span className="sr-only">{ps.hiddenFromPlayers}</span>}
          {t.fogged && <span className="sr-only">{ps.underFog}</span>}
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
  return (
    <>
      {t.selected && <span className="board-play-ring" style={{ left: x, top: y, width: side + 8, height: side + 8 }} aria-hidden="true" />}
      <span className={`board-play-plate${t.selected ? " is-selected" : ""}${small ? " is-small" : ""}`} style={{ left: x, top: y + side / 2 + 3, ...(small ? { maxWidth: Math.max(64, 3 * side) } : {}) }} aria-hidden="true" data-testid="board-play-plate">
        <span className="board-play-plate-name" style={small ? { maxWidth: Math.max(64, 3 * side) } : undefined}>
          {face.name || ps.hiddenFromPlayers}
          {t.fogged && <em> · {ps.underFog}</em>}
        </span>
        {bar && face.fill !== null && (
          <span className={`board-play-plate-bar${face.state ? ` is-${face.state}` : ""}`} data-testid="board-play-plate-bar">
            <span className="board-play-plate-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, face.fill)) * 100)}%` }} />
            <span className="board-play-plate-value">{face.bar ? `${face.bar.current}/${face.bar.max}` : face.state ? face.ts.state[face.state] : ""}</span>
          </span>
        )}
      </span>
    </>
  );
});

/** The plates and the ring, in screen pixels for the camera now. */
export function PlayPlates({ toks, cam, host, tick, ps }: { toks: readonly PlayTok[]; cam: Cam; host: BoardHost; tick: number; ps: PlayStrings }): JSX.Element {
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
