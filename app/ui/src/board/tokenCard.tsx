// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token drawn on the board (ADR 0121 item 4; step T4): round, its
// picture (the token's own, then the note's `token-image` property for
// whoever sees the note, then the initials). Pure at rest (the maintainer's
// decision of 2026-11-24): nothing of it outside its square, no plate, no
// bar; its name written inside it, on a strip at its foot, only while the
// game master switched it on (`label`, tokenName.ts) and as this viewer
// reads it, numbered as the board numbers it (token.ts). Its name, its bars — the
// tracker the game master chose (the note's first by default; none;
// 2026-11-18) for whoever sees the note, a second, small one when he chose
// it, the coarse state for whoever does not and only while the game master
// shows it — are in its HUD when it is acted on (tokenPanel.tsx), and in
// its accessible name. A token hidden from the players carries, for the
// game master alone, an eye-slash badge (2026-11-18; a player is never
// served it).
// A token is never entered (ADR 0121 P0-1): its bar is changed in its
// panel (tokenPanel.tsx), an ordinary write of the note, refused without
// Edits on it.

import { type JSX, memo, useContext, useEffect, useMemo, useState } from "react";
import { TokenFacesCtx } from "./tokenDraw";
import { useFileText } from "./dataCard";
import { type CanvasNode, isSecret } from "./model";
import { type BarState, STATE_FILL, barChoice, barMax, barState, initials, isFaceOnly, noFace, notePicture, ownHp, pictureOf, tokenNote, tokenOf } from "./token";
import { noteBar } from "./tokenBar";
import { tokenStrings } from "./tokenStrings";
import { isMark } from "./tokenState";
import { type BoardHost } from "./types";
import { Ico } from "./vttUi";

/** Who hears of the coarse states this window reads of its notes' bars:
 *  the board's token layer, which keeps a token's served state in step
 *  for the game master (`tokenLayer.tsx`). One listener per board. */
const heard = new WeakMap<BoardHost, (id: string, state: BarState) => void>();
export function hearBarStates(host: BoardHost, run: ((id: string, state: BarState) => void) | null): void {
  if (run) heard.set(host, run);
  else heard.delete(host);
}

/** What a token shows this viewer (its picture, name, bar and the words
 *  for it), for the board's card and its HUD alike. A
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
  // The bars the game master chose (absent: the note's first tracker); a
  // player is never served the choice, so hers is the first.
  const choice = barChoice(token);
  const master = host.tokens?.master() ?? false;
  // A player reads the sheet's values only on her own tokens, those of a
  // note she edits (she moves them), as the HUD's pill (tokenPanel.tsx):
  // another player's token shows her its name, never its hit points (the
  // maintainer's phone at the table, 2026-11-22: Bia's "PV atuais 16/16"
  // over Ana's token). Whatever the window is served, it draws no more.
  const mine = master || !host.tokens || (note !== null && (host.tokens.movable?.(note) ?? true));
  const sheet = useMemo(() => (noteText && mine ? noteBar(noteText, choice.main) : null), [noteText, choice.main, mine]);
  // A further token's second bar would be the note's, not its own: none.
  const bar2 = useMemo(() => (noteText && mine && choice.second && !shared ? noteBar(noteText, choice.second) : null), [noteText, mine, choice.second, shared]);
  const own = shared && sheet ? ownHp(token, sheet.max) : null;
  const bar = useMemo(() => (!sheet || !shared ? sheet : master && own !== null ? { ...sheet, current: own } : null), [sheet, shared, master, own]);
  // Hidden from the players: told to the game master only (a player's
  // window is never served a hidden token, and shows no badge whatever).
  // So is one no player is served because it has no face of its own and
  // none of them sees its note (the play test of 2026-12-22: a creature put
  // on the map looked like any token, and the table saw nothing).
  const unseen = master && !isSecret(node) && noFace(token) && note !== null && (host.tokens?.unseen?.(note) ?? false);
  const hidden = master && (isSecret(node) || unseen);
  const picture = pictureOf(token, seen ? fromNote : null);
  const [broken, setBroken] = useState<string | null>(null);
  const shownPicture = picture && broken !== picture ? picture : null;
  // A tracker with no maximum written has no coarse state (barState).
  const state: BarState | null = bar ? barState(bar) : token.bar && token.state ? token.state : null;
  // The coarse state served to the players follows this token's own
  // value for a further token of a note, the note's otherwise.
  useEffect(() => {
    const s = barState(bar);
    if (s) heard.get(host)?.(id, s);
  }, [bar?.current, bar?.max, bar?.noMax, host, id]);
  const name = label || (isFaceOnly(node) ? ts.hiddenToken : "");
  const barText = bar ? ts.barOf(bar.label, bar.current, barMax(bar)) : state ? ts.barState(ts.state[state]) : null;
  const bar2Text = bar2 ? ts.barOf(bar2.label, bar2.current, barMax(bar2)) : null;
  const said = [ts.token(label), hidden ? (unseen ? ts.unseenBadge : ts.hiddenBadge) : null, ...(token.marks ?? []).filter(isMark).map((m) => ts.marks[m]), players ? ts.players(players) : null, barText, bar2Text].filter(Boolean).join(", ");
  const fill2 = bar2 ? (bar2.max > 0 && !bar2.noMax ? bar2.current / bar2.max : 0) : null;
  return { ts, token, note, bar, bar2, fill2, hidden, picture: shownPicture, setBroken, state, name, barText, said, fill: bar ? (bar.max > 0 && !bar.noMax ? bar.current / bar.max : 0) : state ? STATE_FILL[state] : null };
}

function TokenCardOf({ id, node, host, tick, label, players, shared, selected = false, named = false }: { id: string; node: CanvasNode; host: BoardHost; tick: number; label: string; players: string | null; active?: boolean; shared?: boolean; /** Selected: a square box round its cell, in the theme's accent (token.css). */ selected?: boolean; /** Its name written inside it, on a strip at its foot (tokenName.ts): the game master's switch on, the token wide enough on the screen, a name served. */ named?: boolean }): JSX.Element {
  // The face: the picture, or the initials when there is none, the
  // eye-slash badge, and the name's strip when it is on; the bars are the
  // HUD's (tokenPanel.tsx), never drawn at rest (2026-11-24).
  const { token, bar, bar2, hidden, picture: shownPicture, setBroken, state, name, said } = useTokenFace(id, node, host, tick, label, players, shared);
  // The strip says the name this viewer was served, never the placeholder.
  const strip = named && label.trim() !== "" ? label : null;
  // On the board, the face is drawn on the table's canvas (tokenDraw.ts):
  // told there, this card left unpainted.
  const faces = useContext(TokenFacesCtx);
  const initialsOf = initials(name || "?");
  const marks = (token.marks ?? []).join(" ");
  useEffect(() => {
    faces?.set(id, { picture: shownPicture, initials: initialsOf, hidden, selected, name: strip, marks: marks === "" ? undefined : marks.split(" ") });
  }, [faces, id, shownPicture, initialsOf, hidden, selected, strip, marks]);
  useEffect(() => () => faces?.set(id, null), [faces, id]);
  return (
    <div className={`board-token${isFaceOnly(node) ? " is-face" : ""}${hidden ? " is-hidden" : ""}${bar2 ? " has-bar2" : ""}${selected ? " is-selected" : ""}`} role="img" aria-label={said} title={said} data-testid="board-token" data-token={id} data-state={state ?? undefined} data-bar={bar?.key} data-bar2={bar2?.key} data-marks={marks === "" ? undefined : marks}>
      {shownPicture ? (
        <img className="board-token-picture" src={host.fileSrc(shownPicture)} alt="" draggable={false} decoding="async" onError={() => setBroken(shownPicture)} />
      ) : (
        <span className="board-token-initials" aria-hidden="true">
          {initials(name || "?")}
        </span>
      )}
      {hidden && (
        <span className="board-token-hidden" aria-hidden="true" data-testid="board-token-hidden">
          <Ico name="eyeOff" />
        </span>
      )}
      {strip !== null && (
        <span className="board-token-name" aria-hidden="true">
          {strip}
        </span>
      )}
    </div>
  );
}

export const TokenCard = memo(TokenCardOf);
