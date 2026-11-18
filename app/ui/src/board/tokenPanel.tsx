// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A selected token's panel (ADR 0121 item 4): in place of Excalidraw's
// shape properties (stroke, fill, line width…, which mean nothing for a
// token; css/token.css hides them while a token is selected), what a token
// is: its name and its note (opened), its bar (the note's first tracker,
// its value as text, a step down and up), and for who runs the scene its
// size in cells, its public name, the initiative, the token maker, hiding
// it from the players, its settings and taking it off the board. A player
// is shown only what she may do: open her note, change her bar, move it.
// The server judges every write whatever this shows.

import { type JSX, type KeyboardEvent, useMemo } from "react";
import { useFileText } from "./dataCard";
import { type CanvasNode } from "./model";
import { MAX_SIZE, MIN_SIZE, type Token, tokenNote } from "./token";
import { noteBar, withBar } from "./tokenBar";
import { type TokenStrings } from "./tokenStrings";
import { type TokenPanelStrings } from "./tokenPanelStrings";
import { type BoardHost } from "./types";

export type TokenPanelProps = {
  ts: TokenStrings;
  ps: TokenPanelStrings;
  host: BoardHost;
  node: CanvasNode;
  token: Token;
  /** The name this window reads (the note's for the game master, the
   *  public face's for a player who does not see the note). */
  name: string;
  tick: number;
  /** Who runs the scene: the game master's verbs. */
  master: boolean;
  /** Whether this window may move the token. */
  movable: boolean;
  hidden: boolean;
  onSize: (n: number) => void;
  onSettings: () => void;
  onMaker: (() => void) | null;
  onInitiative: (() => void) | null;
  onHide: (() => void) | null;
  onRemove: () => void;
};

/** A bar of hit points, by its key (the sheet's own label may be in
 *  another language than the window's). */
const HP = /^(hp|hp_current|current_hp|pv|pv_atual|vida|health)$/i;

// Excalidraw takes Enter and Space on the canvas: kept for the panel's buttons.
const keep = (e: KeyboardEvent<HTMLElement>): void => {
  if (e.key === "Enter" || e.key === " ") e.stopPropagation();
};

export function TokenPanel({ ts, ps, host, node, token, name, tick, master, movable, hidden, onSize, onSettings, onMaker, onInitiative, onHide, onRemove }: TokenPanelProps): JSX.Element {
  const note = tokenNote(node);
  const seen = note !== null && host.exists(note);
  const text = useFileText(host, note ?? "", tick, seen);
  const bar = useMemo(() => (typeof text === "string" ? noteBar(text) : null), [text]);
  const step = async (by: number): Promise<void> => {
    if (!bar || !note || !host.tokens) return;
    const done = await host.tokens.write(note, (t) => withBar(t, (noteBar(t)?.current ?? bar.current) + by));
    if (done === "refused") host.status(ts.barRefused);
    else if (done === "changed") host.status(ts.barChanged);
  };
  const fill = bar && bar.max > 0 ? Math.max(0, Math.min(1, bar.current / bar.max)) : 0;
  return (
    <section className="board-token-panel" aria-label={ps.panel(name)} onKeyDown={keep} onPointerDown={(e) => e.stopPropagation()} data-testid="board-token-panel">
      <h3 className="board-token-panel-name">{name}</h3>
      {seen && (
        <button type="button" className="board-token-panel-open" title={ps.openNoteTitle} onClick={() => host.openFile(note, false)} data-testid="board-token-panel-open">
          {ps.openNote}
        </button>
      )}
      {bar ? (
        <div className="board-token-panel-row" role="group" aria-label={ts.barOf(bar.label, bar.current, bar.max)}>
          <span className="board-token-panel-label">{HP.test(bar.key) ? ps.hp : bar.label || ps.bar}</span>
          <div className="board-token-panel-bar">
            <span className="board-token-panel-fill" style={{ width: `${Math.round(fill * 100)}%` }} />
            <span className="board-token-panel-value" data-testid="board-token-panel-value">
              {bar.current} / {bar.max}
            </span>
          </div>
          {host.tokens && (
            <span className="board-token-panel-steps">
              <button type="button" aria-label={ts.barLess(bar.label)} title={ts.barLess(bar.label)} onClick={() => void step(-1)} data-testid="board-token-panel-less">
                −
              </button>
              <button type="button" aria-label={ts.barMore(bar.label)} title={ts.barMore(bar.label)} onClick={() => void step(1)} data-testid="board-token-panel-more">
                +
              </button>
            </span>
          )}
        </div>
      ) : seen && master ? (
        <p className="board-token-panel-hint">{ps.noBar}</p>
      ) : null}
      {master && (
        <>
          <div className="board-token-panel-row" role="group" aria-label={`${ps.size}: ${ts.cells(token.size)}`}>
            <span className="board-token-panel-label">{ps.size}</span>
            <span className="board-token-panel-value" data-testid="board-token-panel-size">
              {ts.cells(token.size)}
            </span>
            <span className="board-token-panel-steps">
              <button type="button" aria-label={ps.sizeLess} title={ps.sizeLess} disabled={token.size <= MIN_SIZE} onClick={() => onSize(token.size - 1)}>
                −
              </button>
              <button type="button" aria-label={ps.sizeMore} title={ps.sizeMore} disabled={token.size >= MAX_SIZE} onClick={() => onSize(token.size + 1)}>
                +
              </button>
            </span>
          </div>
          <div className="board-token-panel-row">
            <span className="board-token-panel-label">{ps.face}</span>
            <span className={`board-token-panel-face${token.name ? "" : " is-none"}`}>{token.name || ps.noFace}</span>
            <button type="button" className="board-token-panel-set" title={ps.setFaceTitle} onClick={onSettings} data-testid="board-token-panel-face">
              {ps.setFace}
            </button>
          </div>
          <div className="board-token-panel-acts">
            {onInitiative && (
              <button type="button" title={ts.addInitiativeTitle} onClick={onInitiative} data-testid="board-token-panel-initiative">
                {ts.addInitiative}
              </button>
            )}
            {onHide && (
              <button type="button" aria-pressed={hidden} title={ps.hideTitle} onClick={onHide} data-testid="board-token-panel-hide">
                {hidden ? ps.hidden : ps.hide}
              </button>
            )}
            <button type="button" title={ps.settingsTitle} onClick={onSettings} data-testid="board-token-panel-settings">
              {ps.settings}
            </button>
            {onMaker && (
              <button type="button" onClick={onMaker} data-testid="board-token-panel-maker">
                {ps.maker}
              </button>
            )}
            <button type="button" className="is-danger" title={ps.removeTitle} onClick={onRemove} data-testid="board-token-panel-remove">
              {ps.remove}
            </button>
          </div>
        </>
      )}
      {!master && <p className="board-token-panel-hint">{movable ? ps.move : ps.noMove}</p>}
    </section>
  );
}
