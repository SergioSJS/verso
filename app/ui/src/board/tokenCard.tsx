// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token drawn on the board (ADR 0121 item 4; step T4): round, its
// picture (the token's own, then the note's `token-image` property for
// whoever sees the note, then the initials), its name as this viewer reads
// it, numbered over what they were served, and its bar — the note's first
// tracker for whoever sees the note, its value as text; the coarse state,
// as a word, for whoever does not and only while the game master shows it.
// Entered (a second click on it), the bar's buttons change the note's
// tracker: an ordinary write of the note, refused without Edits on it.

import { type JSX, memo, useEffect, useMemo, useState } from "react";
import { useFileText } from "./dataCard";
import { type CanvasNode } from "./model";
import { type BarState, STATE_FILL, coarseState, initials, isFaceOnly, notePicture, pictureOf, tokenNote, tokenOf } from "./token";
import { noteBar, withBar } from "./tokenBar";
import { tokenStrings } from "./tokenStrings";
import { type BoardHost } from "./types";

/** Who hears of the coarse states this window reads of its notes' bars:
 *  the board's token layer, which keeps a token's served state in step
 *  for the game master (`tokenLayer.tsx`). One listener per board. */
const heard = new WeakMap<BoardHost, (id: string, state: BarState) => void>();
export function hearBarStates(host: BoardHost, run: ((id: string, state: BarState) => void) | null): void {
  if (run) heard.set(host, run);
  else heard.delete(host);
}

function TokenCardOf({ id, node, host, tick, label, players, active }: { id: string; node: CanvasNode; host: BoardHost; tick: number; label: string; players: string | null; active: boolean }): JSX.Element {
  const ts = useMemo(() => tokenStrings(host.lang), [host.lang]);
  const token = tokenOf(node) ?? { size: 1, rest: {} };
  const note = tokenNote(node);
  const seen = note !== null && host.exists(note);
  const text = useFileText(host, note ?? "", tick, seen);
  const noteText = typeof text === "string" ? text : null;
  const fromNote = useMemo(() => {
    if (!noteText || !note) return null;
    const target = notePicture(noteText);
    if (!target) return null;
    const path = host.tokens?.resolve(target, note) ?? (host.exists(target) ? target : null);
    return path && host.exists(path) ? path : null;
  }, [noteText, note, host]);
  const bar = useMemo(() => (noteText ? noteBar(noteText) : null), [noteText]);
  const picture = pictureOf(token, seen ? fromNote : null);
  const [broken, setBroken] = useState<string | null>(null);
  const shownPicture = picture && broken !== picture ? picture : null;
  const state: BarState | null = bar ? coarseState(bar.current, bar.max) : token.bar && token.state ? token.state : null;
  useEffect(() => {
    if (bar) heard.get(host)?.(id, coarseState(bar.current, bar.max));
  }, [bar, host, id]);
  const name = label || (isFaceOnly(node) ? ts.hiddenToken : "");
  const barText = bar ? ts.barOf(bar.label, bar.current, bar.max) : state ? ts.barState(ts.state[state]) : null;
  const said = [ts.token(name), players ? ts.players(players) : null, barText].filter(Boolean).join(", ");
  const step = async (by: number): Promise<void> => {
    if (!bar || !note || !host.tokens) return;
    const done = await host.tokens.write(note, (t) => withBar(t, (noteBar(t)?.current ?? bar.current) + by));
    if (done === "refused") host.status(ts.barRefused);
    else if (done === "changed") host.status(ts.barChanged);
  };
  const fill = bar ? (bar.max > 0 ? bar.current / bar.max : 0) : state ? STATE_FILL[state] : null;
  return (
    <div className={`board-token${isFaceOnly(node) ? " is-face" : ""}`} role="img" aria-label={said} title={said} data-testid="board-token" data-token={id} data-state={state ?? undefined}>
      {shownPicture ? (
        <img className="board-token-picture" src={host.fileSrc(shownPicture)} alt="" draggable={false} decoding="async" onError={() => setBroken(shownPicture)} />
      ) : (
        <span className="board-token-initials" aria-hidden="true">
          {initials(name || "?")}
        </span>
      )}
      <span className="board-token-name" aria-hidden="true">
        {name}
        {players && players !== name ? <span className="board-token-players"> · {ts.players(players)}</span> : null}
      </span>
      {fill !== null && (
        <span className={`board-token-bar${state ? ` is-${state}` : ""}`} aria-hidden={!active}>
          <span className="board-token-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` }} />
          <span className="board-token-value">{bar ? `${bar.current}/${bar.max}` : state ? ts.state[state] : ""}</span>
          {active && bar && host.tokens && (
            <>
              <button type="button" className="board-token-step" aria-label={ts.barLess(bar.label)} title={ts.barLess(bar.label)} onClick={() => void step(-1)}>
                −
              </button>
              <button type="button" className="board-token-step" aria-label={ts.barMore(bar.label)} title={ts.barMore(bar.label)} onClick={() => void step(1)}>
                +
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}

export const TokenCard = memo(TokenCardOf);
