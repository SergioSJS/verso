// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's line in Play's bar (ADR 0121 item 13): "In this scene:
// Ana, Bia · Elsewhere: Bruno (Torre)", one line that gives way (an
// ellipsis) before the bar's verbs; each name that is somewhere takes him
// there. On a narrow bar the same names are items behind "More", in the
// same order.

import { type JSX } from "react";
import { type VttItem } from "./vttUi";
import { type WhereLine, type WhereName } from "./useWhere";

export function WhereLineView({ line }: { line: WhereLine }): JSX.Element {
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
  // The whole line in words: its tooltip, and its name, when the row cuts it.
  const words = (ns: readonly WhereName[]): string => ns.map((n) => (n.where === null ? n.name : ws.elseItem(n.name, n.where))).join(", ");
  const full = `${ws.here}: ${line.here.length > 0 ? words(line.here) : ws.nobodyHere}${line.elsewhere.length > 0 ? ` · ${ws.elsewhere}: ${words(line.elsewhere)}` : ""}`;
  return (
    <span className="board-play-where" role="group" aria-label={`${ws.lineLabel}. ${full}`} title={full} data-testid="board-play-where">
      <span className="board-play-where-part" data-testid="board-play-where-here">
        <span className="board-play-where-key">{ws.here}:</span> {line.here.length > 0 ? line.here.map(name) : ws.nobodyHere}
      </span>
      {line.elsewhere.length > 0 && (
        <span className="board-play-where-part" data-testid="board-play-where-else">
          {" · "}
          <span className="board-play-where-key">{ws.elsewhere}:</span> {line.elsewhere.map(name)}
        </span>
      )}
    </span>
  );
}

/** The same names as items of "More", on a narrow bar. */
export function whereItems(line: WhereLine): VttItem[] {
  const { ws } = line;
  const item = (n: WhereName, here: boolean): VttItem => {
    const label = here ? ws.hereItem(n.name) : ws.elseItem(n.name, n.where ?? ws.out);
    return n.go ? { id: `where-${n.id}`, icon: "compass", label, title: ws.go(n.name), run: n.go, testId: `board-play-where-item-${n.id}` } : { id: `where-${n.id}`, label, run: () => undefined, note: true };
  };
  return [{ id: "where-sep", label: "", run: () => undefined, sep: true }, { id: "where-note", label: ws.lineLabel, run: () => undefined, note: true }, ...line.here.map((n) => item(n, true)), ...line.elsewhere.map((n) => item(n, false))];
}
