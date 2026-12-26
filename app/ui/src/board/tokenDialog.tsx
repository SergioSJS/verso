// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's settings, "Ajustes do token" (ADR 0121 item 4; the game
// master's): its size in cells, its public face (the name and picture a
// player who does not see the note is given), the bars — which of the
// note's trackers the token shows ("Barra: [PV ▾]", the first by default,
// or none) and a second, small one (the maintainer's request of
// 2026-11-18), the game master's display setting that no one else is
// served (`canvas_token::HELD_TOKEN_KEYS`) —, the players' coarse bar, its
// sight, the solo party mark, and "Make it a card again". Every button is
// an icon with its words, as the token's HUD (2026-11-18).

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import { useFileText } from "./dataCard";
import { type Grid } from "./scene";
import { type BarChoice, type Token, SIZES, barChoice, barState, sizeOf, sizeText, withBarChoice } from "./token";
import { noteBars } from "./tokenBar";
import { type MakerStrings } from "./tokenMakerStrings";
import { type TokenStrings } from "./tokenStrings";
import { type BoardHost } from "./types";
import { TokenVisionFields } from "./visionFields";
import { TokenLightFields } from "./lightFields";
import { lightStrings } from "./lightStrings";
import { isParty, withParty } from "./solo";
import { type VisionStrings } from "./visionStrings";
import { VttButton } from "./vttUi";

/** The select's value for "no bar". */
const NONE = "\u0000none";

export type TokenDialogProps = {
  ts: TokenStrings;
  ms: MakerStrings;
  onMake: (() => void) | null;
  vision: { vs: VisionStrings; unit: string; walls: number; grid: Grid | null };
  host: BoardHost;
  name: string;
  token: Token;
  /** The token's note (its trackers listed), when this window sees it. */
  note: string | null;
  tick: number;
  /** A further token of its note: its bar is its own hit points, whose
   *  coarse state the card keeps (not the note's value). */
  shared: boolean;
  onApply: (t: Token) => void;
  onUnmake: () => void;
  onClose: () => void;
};

export function TokenDialog({ ts, ms, onMake, vision, host, name, token, note, tick, shared, onApply, onUnmake, onClose }: TokenDialogProps): JSX.Element {
  const [t, setT] = useState<Token>(token);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, []);
  const seen = note !== null && host.exists(note);
  const text = useFileText(host, note ?? "", tick, seen);
  const bars = useMemo(() => (typeof text === "string" ? noteBars(text) : []), [text]);
  const choice = barChoice(t);
  const first = bars[0]?.key;
  const mainKey = choice.main === null ? NONE : (choice.main ?? first ?? NONE);
  const missing = (k: string | undefined): boolean => k !== undefined && k !== NONE && !bars.some((b) => b.key === k);
  const setChoice = (c: BarChoice): void =>
    setT((w) => {
      // The note's first tracker is written as nothing: it stays the first.
      const main = c.main !== undefined && c.main !== null && c.main === first ? undefined : c.main;
      return withBarChoice(w, { ...(main !== undefined ? { main } : {}), ...(c.second ? { second: c.second } : {}) });
    });
  const pick = async (): Promise<void> => {
    const got = await host.pickFile("", { pictures: true, title: ts.pickPictureAsk, ...(note ? { near: note } : {}) });
    if (got) setT((w) => ({ ...w, image: got }));
  };
  const none = choice.main === null;
  const apply = (): void => {
    const out: Token = { ...t, name: t.name?.trim() || undefined };
    // No bar: nothing for the players' coarse state either.
    if (none) delete out.bar;
    // The players' state from the bar now shown (a further token's own
    // value is kept by its card).
    const shown = choice.main === null ? null : bars.find((b) => b.key === (choice.main ?? first));
    if (out.bar && shown && !shared) {
      // A tracker with no maximum written has none (token.ts `barState`).
      const state = barState(shown);
      if (state) out.state = state;
      else delete out.state;
    }
    onApply(out);
  };
  return (
    <div
      className="board-export board-token-dialog"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="board-export-box" role="dialog" aria-modal="true" aria-label={ts.dialogTitle(name)} ref={box} data-testid="board-token-dialog">
        {/* A wide card in two columns (the real-Mac review of 2026-11-23:
            one narrow column, its Light under three screens of scrolling):
            the face, the bar and the light at the left, the sight at the
            right, the size beside the title, the buttons always in view. */}
        <div className="board-token-dialog-head">
          <h2>{ts.dialogTitle(name)}</h2>
          <label className="board-scene-field board-token-size" htmlFor="token-size" title={ts.sizeHint}>
            <span>{ts.size}</span>
            {/* ¼, ½, 1 … 8 (the decision of 2026-11-26): the sizes a token
                takes, each said in words to a screen reader. */}
            <select id="token-size" value={String(t.size)} onChange={(e) => setT((w) => ({ ...w, size: sizeOf(Number(e.target.value)) }))} data-testid="board-token-size">
              {SIZES.map((n) => (
                <option key={n} value={String(n)} aria-label={ts.cellsSaid(n)}>
                  {sizeText(n)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="board-token-cols">
        <div className="board-token-col">
        <fieldset className="board-scene-look">
          <legend>{ts.faceHeading}</legend>
          <p className="board-token-hint">{ts.faceHint}</p>
          <label className="board-scene-field" htmlFor="token-name">
            <span>{ts.faceName}</span>
            <input id="token-name" type="text" maxLength={200} value={t.name ?? ""} onChange={(e) => setT((w) => ({ ...w, name: e.target.value }))} data-testid="board-token-name" />
          </label>
          <label className="board-scene-check">
            <input type="checkbox" checked={t.label === true} onChange={(e) => setT((w) => ({ ...w, label: e.target.checked }))} aria-describedby="token-label-hint" data-testid="board-token-label" /> {ts.labelShown}
          </label>
          <small id="token-label-hint">{ts.labelHint}</small>
          <div className="board-scene-field">
            <span>{ts.facePicture}</span>
            <output className="board-token-image" data-testid="board-token-image">
              {t.image ?? ts.noPicture}
            </output>
            <div className="board-token-dialog-actions">
              <VttButton icon="folderOpen" label={ts.pickPicture} onClick={() => void pick()} testId="board-token-pick" />
              {t.image && <VttButton icon="close" label={ts.clearPicture} onClick={() => setT((w) => ({ ...w, image: undefined }))} testId="board-token-clear" />}
            </div>
          </div>
          {onMake && (
            <div className="board-scene-field">
              <div className="board-token-dialog-actions">
                <VttButton icon="image" label={ms.open} title={ms.openHint} onClick={onMake} testId="board-token-make" />
              </div>
              <small>{ms.openHint}</small>
            </div>
          )}
        </fieldset>
        <fieldset className="board-scene-look">
          <legend>{ts.barHeading}</legend>
          {seen && bars.length === 0 && typeof text === "string" && <p className="board-token-hint">{ts.noTrackers}</p>}
          {bars.length > 0 && (
            <>
              <div className="board-scene-field">
                <label htmlFor="token-bar-key">{ts.barPick}</label>
                <select id="token-bar-key" value={mainKey} onChange={(e) => setChoice({ main: e.target.value === NONE ? null : e.target.value, ...(choice.second && e.target.value !== choice.second ? { second: choice.second } : {}) })} aria-describedby="token-bar-key-hint" data-testid="board-token-bar-key">
                  {bars.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                  {missing(mainKey) && <option value={mainKey}>{ts.barMissing(mainKey)}</option>}
                  <option value={NONE}>{ts.barNone}</option>
                </select>
                <small id="token-bar-key-hint">{ts.barPickHint}</small>
              </div>
              <div className="board-scene-field">
                <label htmlFor="token-bar2-key">{ts.bar2Pick}</label>
                <select id="token-bar2-key" value={choice.second ?? ""} disabled={none} onChange={(e) => setChoice({ ...(choice.main !== undefined ? { main: choice.main } : {}), ...(e.target.value ? { second: e.target.value } : {}) })} data-testid="board-token-bar2-key">
                  <option value="">{ts.barNone}</option>
                  {bars
                    .filter((b) => b.key !== mainKey)
                    .map((b) => (
                      <option key={b.key} value={b.key}>
                        {b.label}
                      </option>
                    ))}
                  {missing(choice.second) && choice.second && <option value={choice.second}>{ts.barMissing(choice.second)}</option>}
                </select>
              </div>
            </>
          )}
          <label className="board-scene-check">
            <input type="checkbox" checked={t.bar === true && !none} disabled={none} onChange={(e) => setT((w) => ({ ...w, bar: e.target.checked }))} data-testid="board-token-bar" /> {ts.barShown}
          </label>
          <small>{ts.barHint}</small>
        </fieldset>
        <TokenLightFields ls={lightStrings(host.lang)} lang={host.lang} token={t} onChange={setT} unit={vision.unit} />
        </div>
        <div className="board-token-col">
        <TokenVisionFields vs={vision.vs} lang={host.lang} token={t} onChange={setT} unit={vision.unit} walls={vision.walls} players={host.players?.() ?? []} />
        {host.solo?.there() === true && (
          <label className="board-scene-check" title={vision.vs.partyHint}>
            <input type="checkbox" checked={isParty(t)} onChange={(e) => setT((w) => withParty(w, e.target.checked))} data-testid="board-token-party" /> {vision.vs.party}
          </label>
        )}
        </div>
        </div>
        <div className="board-token-dialog-actions is-foot">
          <VttButton icon="note" label={ts.unmake} className="board-token-unmake" onClick={onUnmake} testId="board-token-unmake" />
          <span className="board-export-gap" />
          <VttButton icon="close" label={ts.cancel} onClick={onClose} testId="board-token-cancel" />
          <VttButton icon="check" label={ts.apply} primary onClick={apply} testId="board-token-apply" />
        </div>
      </div>
    </div>
  );
}
