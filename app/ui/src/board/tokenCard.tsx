// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token drawn on the board (ADR 0121 item 4; step T4): round, its
// picture (the token's own, then the note's `token-image` property for
// whoever sees the note, then the initials), its name as this viewer reads
// it, numbered over what they were served, and its bar — the note's first
// tracker for whoever sees the note, its value as text; the coarse state,
// as a word, for whoever does not and only while the game master shows it.
// A token is never entered (ADR 0121 P0-1): its bar is changed in its
// panel (tokenPanel.tsx), an ordinary write of the note, refused without
// Edits on it.

import { type JSX, memo, useEffect, useMemo, useState } from "react";
import { useFileText } from "./dataCard";
import { type CanvasNode } from "./model";
import { type BarState, STATE_FILL, coarseState, initials, isFaceOnly, notePicture, ownHp, pictureOf, tokenNote, tokenOf } from "./token";
import { noteBar } from "./tokenBar";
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

/** What a token shows this viewer (its picture, name, bar and the words
 *  for it), for the board's card and the play view's plate alike. A
 *  further token of a note (`shared`, token.ts `labelsOf`) shows the note's
 *  tracker at its own value to the game master, and to anyone else only
 *  the coarse state it is served (its own value never is). */
export function useTokenFace(id: string, node: CanvasNode, host: BoardHost, tick: number, label: string, players: string | null, shared = false) {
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
  const sheet = useMemo(() => (noteText ? noteBar(noteText) : null), [noteText]);
  const own = shared && sheet ? ownHp(token, sheet.max) : null;
  const master = host.tokens?.master() ?? false;
  const bar = useMemo(() => (!sheet || !shared ? sheet : master && own !== null ? { ...sheet, current: own } : null), [sheet, shared, master, own]);
  const picture = pictureOf(token, seen ? fromNote : null);
  const [broken, setBroken] = useState<string | null>(null);
  const shownPicture = picture && broken !== picture ? picture : null;
  const state: BarState | null = bar ? coarseState(bar.current, bar.max) : token.bar && token.state ? token.state : null;
  // The coarse state served to the players follows this token's own
  // value for a further token of a note, the note's otherwise.
  useEffect(() => {
    if (bar) heard.get(host)?.(id, coarseState(bar.current, bar.max));
  }, [bar?.current, bar?.max, host, id]);
  const name = label || (isFaceOnly(node) ? ts.hiddenToken : "");
  const barText = bar ? ts.barOf(bar.label, bar.current, bar.max) : state ? ts.barState(ts.state[state]) : null;
  const said = [ts.token(name), players ? ts.players(players) : null, barText].filter(Boolean).join(", ");
  return { ts, token, note, bar, picture: shownPicture, setBroken, state, name, barText, said, fill: bar ? (bar.max > 0 ? bar.current / bar.max : 0) : state ? STATE_FILL[state] : null };
}

function TokenCardOf({ id, node, host, tick, label, players, shared }: { id: string; node: CanvasNode; host: BoardHost; tick: number; label: string; players: string | null; active?: boolean; shared?: boolean }): JSX.Element {
  const { ts, bar, picture: shownPicture, setBroken, state, name, said, fill } = useTokenFace(id, node, host, tick, label, players, shared);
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
        <span className={`board-token-bar${state ? ` is-${state}` : ""}`} aria-hidden="true">
          <span className="board-token-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` }} />
          <span className="board-token-value">{bar ? `${bar.current}/${bar.max}` : state ? ts.state[state] : ""}</span>
        </span>
      )}
    </div>
  );
}

export const TokenCard = memo(TokenCardOf);
