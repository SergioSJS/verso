// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's note cards in Jogar (ADR 0121 item 13, as requested by the
// maintainer 2026-11-18: "Por que as notas somem ao entrar em Jogar?"), for
// whoever runs the scene — the game master, a co-game-master. Each card that
// lies in the open scene or overlaps it is drawn as the board draws a note's
// card (its title, then as many of its lines as its box holds), in the
// scene's units under Jogar's camera, over the map, the grid and the fog's
// veil and under the tokens, never moved by a selection. Read-only: nothing
// in it answers the pointer (the stage hits a card, after a token and a
// door, and a click opens the note beside Jogar); the keyboard reaches each
// one (Tab), and Enter or Space opens it beside. A card hidden from the
// players is drawn dimmed with a dashed edge and says so. A player is drawn
// none: item 13 (b) keeps her Jogar to the map, the grid and the tokens.

import { type JSX, type KeyboardEvent, memo, useEffect, useRef } from "react";
import { type PlayCard } from "./playCards";
import { type PlayStrings } from "./playStrings";
import { isHidden } from "./hidden";
import { nodeName } from "./model";
import { type BoardHost } from "./types";

function PlayNote({ card, host, tick, ps, onOpen }: { card: PlayCard; host: BoardHost; tick: number; ps: PlayStrings; onOpen: (file: string) => void }): JSX.Element {
  const body = useRef<HTMLDivElement>(null);
  const there = host.exists(card.file);
  const name = nodeName(card.node, host.strings);
  const hidden = isHidden(card.el);
  useEffect(() => {
    const el = body.current;
    if (!el || !there) return;
    void host.renderNote(el, card.file);
  }, [host, card.file, there, tick]);
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    e.stopPropagation();
    if (there) onOpen(card.file);
  };
  const { x, y, width, height } = card.el;
  return (
    <div
      className={`board-play-note${hidden ? " is-hidden" : ""}`}
      style={{ left: x, top: y, width, height }}
      data-testid="board-play-note"
      data-card={card.el.id}
      tabIndex={0}
      role="button"
      aria-label={ps.noteOpen(name)}
      aria-disabled={there ? undefined : true}
      onKeyDown={key}
    >
      <div className={`board-card board-card-file${there ? "" : " board-card-missing"}`} aria-hidden="true">
        <div className="board-card-head">
          <span className="board-card-title">{name}</span>
        </div>
        <div className="board-card-body preview" ref={body} />
      </div>
      {hidden && <span className="sr-only">{ps.hiddenFromPlayers}</span>}
    </div>
  );
}

const Note = memo(PlayNote);

/** The cards, in the board's order (the last on top). */
export function PlayNotes({ cards, host, tick, ps, onOpen }: { cards: readonly PlayCard[]; host: BoardHost; tick: number; ps: PlayStrings; onOpen: (file: string) => void }): JSX.Element {
  return (
    <>
      {cards.map((c) => (
        <Note key={c.el.id} card={c} host={host} tick={tick} ps={ps} onOpen={onOpen} />
      ))}
    </>
  );
}
