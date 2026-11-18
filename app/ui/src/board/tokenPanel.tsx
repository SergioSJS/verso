// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A selected token's panel (ADR 0121 item 4; P0-2), the same on the board
// (Prepare) and in the play view (Play): in place of Excalidraw's shape
// properties (stroke, fill, line width…, which mean nothing for a token;
// css/token.css hides them while a token is selected), what a token is: its
// name, its bar as one pill (− value +), its sheet, and for who runs the
// scene its size, its public face, hiding it, the initiative, its settings,
// its picture, and — apart, last and red — taking it off the board. A
// player is shown only what she may do: her sheet, her bar, how she moves.
// Every control is an icon and a short word (vttUi.tsx). The server judges
// every write whatever this shows.

import { type CSSProperties, type JSX, type KeyboardEvent, type Ref, useMemo } from "react";
import { useFileText } from "./dataCard";
import { type CanvasNode } from "./model";
import { MAX_SIZE, MIN_SIZE, type Token, ownHp, tokenNote } from "./token";
import { noteBar, withBar } from "./tokenBar";
import { type TokenStrings } from "./tokenStrings";
import { type TokenPanelStrings } from "./tokenPanelStrings";
import { type BoardHost } from "./types";
import { Ico, VttButton, VttStepper } from "./vttUi";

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
  /** Under the game master's painted fog (said beside the name). */
  fogged?: boolean;
  onSize: (n: number) => void;
  onSettings: () => void;
  onMaker: (() => void) | null;
  onInitiative: (() => void) | null;
  onHide: (() => void) | null;
  onRemove: () => void;
  /** A further token of its note (token.ts `labelsOf`): its bar is its own
   *  hit points, written on the token (`onOwnHp`), not the note's. */
  shared?: boolean;
  onOwnHp?: (current: number, max: number) => void;
  /** The sheet opened beside (Play keeps the table); else in place. */
  aside?: boolean;
  /** The panel's way out (Play, a phone's sheet). */
  onClose?: () => void;
  /** Where the panel lies (Play: beside the token). */
  style?: CSSProperties;
  className?: string;
  /** The panel's element: the board places it beside its token as the view
   *  moves, without drawing React again (the gate's D3). */
  panelRef?: Ref<HTMLElement> | undefined;
};

/** A bar of hit points, by its key (the sheet's own label may be in
 *  another language than the window's). */
const HP = /^(hp|hp_current|current_hp|pv|pv_atual|vida|health)$/i;

/** A finger's window: the hint about the arrows is not said there. */
const coarse = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

// Excalidraw takes Enter and Space on the canvas: kept for the panel's buttons.
const keep = (e: KeyboardEvent<HTMLElement>): void => {
  if (e.key === "Enter" || e.key === " ") e.stopPropagation();
};

export function TokenPanel({ ts, ps, host, node, token, name, tick, master, movable, hidden, fogged, onSize, onSettings, onMaker, onInitiative, onHide, onRemove, shared = false, onOwnHp, aside, onClose, style, className, panelRef }: TokenPanelProps): JSX.Element {
  const note = tokenNote(node);
  const seen = note !== null && host.exists(note);
  const text = useFileText(host, note ?? "", tick, seen);
  const sheet = useMemo(() => (typeof text === "string" ? noteBar(text) : null), [text]);
  // A further token's own value is the game master's: anyone else is
  // never served it (the core's allowlist), and sees no number for it.
  const own = shared ? ownHp(token, sheet?.max ?? 0) : null;
  const bar = sheet && shared ? (master ? { ...sheet, current: own ?? sheet.max } : null) : sheet;
  const hpLabel = (b: NonNullable<typeof bar>): string => (HP.test(b.key) ? (shared ? ps.hpToken : ps.hpSheet) : shared ? ps.barToken(b.label || ps.bar) : ps.barSheet(b.label || ps.bar));
  const step = async (by: number): Promise<void> => {
    if (shared) {
      if (bar && onOwnHp) onOwnHp(bar.current + by, bar.max);
      return;
    }
    if (!bar || !note || !host.tokens) return;
    const done = await host.tokens.write(note, (t) => withBar(t, (noteBar(t)?.current ?? bar.current) + by));
    if (done === "refused") host.status(ts.barRefused);
    else if (done === "changed") host.status(ts.barChanged);
  };
  const fill = bar && bar.max > 0 ? bar.current / bar.max : 0;
  return (
    <section ref={panelRef} className={`board-token-panel${className ? ` ${className}` : ""}`} style={style} aria-label={ps.panel(name)} onKeyDown={keep} onPointerDown={(e) => e.stopPropagation()} data-testid="board-token-panel">
      <header className="board-token-panel-head">
        <h3 className="board-token-panel-name">{name}</h3>
        {fogged && (
          <span className="board-token-panel-fog" title={ps.underFogTitle} data-testid="board-token-panel-fog">
            <Ico d="M2 5.5c2-1.5 4 1.5 6 0s4-1.5 6 0M2 9c2-1.5 4 1.5 6 0s4-1.5 6 0M2 12.5c2-1.5 4 1.5 6 0s4-1.5 6 0" />
            {ps.underFog}
          </span>
        )}
        {hidden && master && (
          <span className="board-token-panel-fog" title={ps.hideTitle}>
            <Ico name="eyeOff" />
            {ps.hiddenShort}
          </span>
        )}
        {onClose && <VttButton icon="close" label={ps.close} compact onClick={onClose} className="board-token-panel-x" testId="board-token-panel-close" />}
      </header>
      {bar ? (
        host.tokens && (!shared || onOwnHp) ? (
          <VttStepper
            label={hpLabel(bar)}
            value={`${bar.current} / ${bar.max}`}
            less={ts.barLess(hpLabel(bar))}
            more={ts.barMore(hpLabel(bar))}
            onLess={() => void step(-1)}
            onMore={() => void step(1)}
            fill={fill}
            testIds={{ less: "board-token-panel-less", more: "board-token-panel-more", value: "board-token-panel-value" }}
          />
        ) : (
          <div className="vtt-pill" role="group" aria-label={ts.barOf(bar.label, bar.current, bar.max)}>
            <span className="vtt-pill-label">{hpLabel(bar)}</span>
            <span className="vtt-pill-value" data-testid="board-token-panel-value">
              <span className="vtt-pill-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` }} />
              <span className="vtt-pill-num">
                {bar.current} / {bar.max}
              </span>
            </span>
          </div>
        )
      ) : seen && master ? (
        <p className="board-token-panel-hint">{ps.noBar}</p>
      ) : null}
      <div className="board-token-panel-acts" role="group">
        {seen && <VttButton icon="note" label={ps.noteShort} title={aside ? ps.noteAsideTitle : ps.openNoteTitle} onClick={() => host.openFile(note, aside === true)} testId="board-token-panel-open" />}
        {master && onHide && <VttButton icon={hidden ? "eyeOff" : "eye"} label={hidden ? ps.hiddenShort : ps.hideShort} title={ps.hideTitle} pressed={hidden} onClick={onHide} testId="board-token-panel-hide" />}
        {master && onInitiative && <VttButton icon="list" label={ps.initiativeShort} title={ts.addInitiativeTitle} onClick={onInitiative} testId="board-token-panel-initiative" />}
        {master && <VttButton icon="gear" label={ps.settingsShort} title={ps.settingsTitle} onClick={onSettings} testId="board-token-panel-settings" />}
        {master && onMaker && <VttButton icon="image" label={ps.makerShort} title={ps.maker} onClick={onMaker} testId="board-token-panel-maker" />}
      </div>
      {master && (
        <>
          <VttStepper
            label={ps.size}
            value={ts.cells(token.size)}
            less={ps.sizeLess}
            more={ps.sizeMore}
            onLess={() => onSize(token.size - 1)}
            onMore={() => onSize(token.size + 1)}
            lessOff={token.size <= MIN_SIZE}
            moreOff={token.size >= MAX_SIZE}
            testIds={{ value: "board-token-panel-size" }}
          />
          <div className="board-token-panel-face-row">
            <span className="board-token-panel-label">{ps.faceShort}</span>
            <span className={`board-token-panel-face${token.name ? "" : " is-none"}`}>{token.name || ps.noFace}</span>
            <VttButton icon="edit" label={ps.setFace} title={ps.setFaceTitle} compact onClick={onSettings} testId="board-token-panel-face" />
          </div>
          <div className="board-token-panel-danger">
            <VttButton icon="trash" label={ps.remove} title={ps.removeTitle} danger onClick={onRemove} testId="board-token-panel-remove" />
          </div>
        </>
      )}
      {!master && <p className="board-token-panel-hint">{movable ? (coarse() ? ps.moveTouch : ps.move) : ps.noMove}</p>}
    </section>
  );
}
