// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's line in Play's bar (ADR 0121 item 13): "In this scene:
// Ana, Bia · Elsewhere: Bruno (Torre)", each name that is somewhere taking
// him there. Where the row is short it never cuts every name off (the real
// round of 2026-11-18: "Nesta cena: …" and nothing else): first the words
// "In this scene:" / "Elsewhere:" give way to an icon each (`bare`), then
// the line becomes one chip, "2 here · 1 away", that opens the list of
// names, each one a way there (playBar.tsx picks the form, whereModel.ts
// `narrowerForm`). A phone's bar starts as the chip.

import { type JSX, type Ref } from "react";
import { Ico } from "./vttUi";
import { type MenuItem } from "./barModel";
import { type WhereLine, type WhereName } from "./useWhere";
import { whereEntries } from "./whereModel";

/** The line's words, whole: its tooltip and its name when a form cuts them. */
export function whereWords(line: WhereLine): string {
  const { ws } = line;
  const words = (ns: readonly WhereName[]): string => ns.map((n) => (n.where === null ? n.name : ws.elseItem(n.name, n.where))).join(", ");
  return `${ws.here}: ${line.here.length > 0 ? words(line.here) : ws.nobodyHere}${line.elsewhere.length > 0 ? ` · ${ws.elsewhere}: ${words(line.elsewhere)}` : ""}`;
}

export function WhereLineView({ line, form, boxRef }: { line: WhereLine; form: "full" | "bare"; boxRef?: Ref<HTMLSpanElement> | undefined }): JSX.Element {
  const { ws } = line;
  const name = (n: WhereName, i: number, all: readonly WhereName[]): JSX.Element => {
    const words = n.where === null ? n.name : ws.elseItem(n.name, n.where);
    return (
      <span key={n.id}>
        {n.go ? (
          <button type="button" className="board-play-where-name" onClick={n.go} title={ws.go(n.name)} data-where={n.id}>
            {words}
          </button>
        ) : (
          <span className="board-play-where-name is-out" data-where={n.id}>
            {words}
          </span>
        )}
        {i < all.length - 1 ? ", " : ""}
      </span>
    );
  };
  // The part's key: its words, or (bare) an icon with the words for a screen reader.
  const key = (words: string, icon: "pin" | "foldedMap"): JSX.Element =>
    form === "full" ? (
      <span className="board-play-where-key">{words}:</span>
    ) : (
      <span className="board-play-where-key is-icon" title={words}>
        <Ico name={icon} />
        <span className="sr-only">{words}:</span>
      </span>
    );
  const full = whereWords(line);
  return (
    <span ref={boxRef} className={`board-play-where is-${form}`} role="group" aria-label={`${ws.lineLabel}. ${full}`} title={full} data-testid="board-play-where" data-form={form}>
      <span className="board-play-where-part" data-testid="board-play-where-here">
        {key(ws.here, "pin")} {line.here.length > 0 ? line.here.map(name) : ws.nobodyHere}
      </span>
      {line.elsewhere.length > 0 && (
        <span className="board-play-where-part" data-testid="board-play-where-else">
          {" · "}
          {key(ws.elsewhere, "foldedMap")} {line.elsewhere.map(name)}
        </span>
      )}
    </span>
  );
}

/** The chip's list: a heading per part, each name a way there (a name out
 *  of any scene is said, not offered). */
export function whereItems(line: WhereLine): MenuItem[] {
  const { ws } = line;
  return whereEntries(line.here, line.elsewhere).map((e, i): MenuItem => {
    if (e.kind === "head") return { id: `where-head-${e.part}`, label: e.part === "here" ? ws.here : ws.elsewhere, run: () => undefined, note: true };
    if (e.kind === "nobody") return { id: `where-nobody-${i}`, label: ws.nobodyHere, run: () => undefined, note: true };
    const n = e.n;
    const label = e.part === "here" ? n.name : ws.elseItem(n.name, n.where ?? ws.out);
    return n.go ? { id: `where-${n.id}`, icon: "compass", label, title: ws.go(n.name), run: n.go, testId: `board-play-where-item-${n.id}` } : { id: `where-${n.id}`, label, run: () => undefined, note: true, testId: `board-play-where-item-${n.id}` };
  });
}
