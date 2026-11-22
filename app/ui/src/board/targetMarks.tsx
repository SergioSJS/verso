// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Targets on the board (ADR 0124's T, built 2026-11-21): the marks drawn on
// the tokens the viewer may see (`tokenPlate.tsx TokenMarks`), a small ring
// per person in that person's colour along the token's top edge — mine
// first, and a dashed ring round a token I target — each named for a
// screen reader ("Alvo de Ana: Goblin 2"); the token's HUD button
// (`TargetButton`); and the one way this window's targets change
// (`setTargets`: kept for the board, told to the room as a presence). What
// a player is told of the others' targets the server judged: only on
// tokens she is served (`presence.rs`).

import { type JSX, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MARKS_SHOWN, type Mark, initialOf, markPlaces, marksKey, marksOn, myTargets, retarget } from "./targets";
import { type TargetStrings, targetStrings } from "./targetStrings";
import { type BoardHost } from "./types";
import { VttButton } from "./vttUi";
import { type El } from "./model";

/** This window's targets on the board become `ids`: kept, and told to the
 *  others at the table (solo: kept only). */
export function setTargets(host: BoardHost, ids: readonly string[]): void {
  myTargets.set(host.path(), ids);
  host.room?.targets?.(ids);
}

/** The others' targets as the room tells them. */
function peopleOf(host: BoardHost): { id: string; name: string; color: string; targets: readonly string[] }[] {
  const room = host.room;
  if (!room) return [];
  return [...room.people()].flatMap(([id, p]) => (p.targets && p.targets.length > 0 ? [{ id, name: p.username, color: p.color.stroke, targets: p.targets }] : []));
}

/** Who targets which of the `shown` tokens now, drawn again only when it
 *  changes (the room's presence changes with every cursor's move). */
function useMarks(host: BoardHost, shown: ReadonlySet<string>): Map<string, Mark[]> {
  const board = host.path();
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const now = (): Map<string, Mark[]> => marksOn({ ids: myTargets.get(board), name: host.room?.me ?? "", color: host.room?.color ?? "" }, peopleOf(host), shownRef.current);
  const [, bump] = useState(0);
  const last = useRef("");
  useEffect(() => {
    const again = (): void => {
      const k = marksKey(now());
      if (k === last.current) return;
      last.current = k;
      bump((n) => n + 1);
    };
    // A room joined later is told the targets kept for this board.
    const mine = myTargets.get(board);
    if (mine.length > 0) host.room?.targets?.(mine);
    const offMine = myTargets.watch(board, again);
    const offRoom = host.room?.watchPeople(again);
    return () => {
      offMine();
      offRoom?.();
    };
  }, [board, host.room]);
  const marks = now();
  last.current = marksKey(marks);
  return marks;
}

type Tok = { e: El; label: string };

/** The marks of the tokens in `tokens`, on the marks' plane (its pixels for
 *  the view `scrollX`, `scrollY`, `z`). */
export function TargetMarks({ tokens, scrollX, scrollY, z, host }: { tokens: readonly Tok[]; scrollX: number; scrollY: number; z: number; host: BoardHost }): JSX.Element | null {
  const ts = targetStrings(host.lang);
  const marks = useMarks(host, new Set(tokens.map((t) => t.e.id)));
  if (marks.size === 0) return null;
  // Big enough to read the marker's initial (UX 8 of 2026-11-21: tiny
  // dots in like colours).
  const SIZE = 18;
  return (
    <>
      {tokens.flatMap(({ e, label }) => {
        const list = marks.get(e.id);
        if (!list) return [];
        const left = (e.x + scrollX) * z;
        const top = (e.y + scrollY) * z;
        const w = e.width * z;
        const h = e.height * z;
        const out: JSX.Element[] = [];
        if (list.some((m) => m.mine)) {
          const color = list.find((m) => m.mine)?.color;
          out.push(<span key={`ring:${e.id}`} className="board-token-targeted" aria-hidden="true" data-targeted={e.id} style={{ left: left - 4, top: top - 4, width: w + 8, height: h + 8, ...(color ? { borderColor: color } : {}) }} />);
        }
        markPlaces(list.length, w, SIZE).forEach((p, i) => {
          const m = list[i]!;
          out.push(
            <span key={`mark:${e.id}:${m.who}`} className={`board-token-target${m.mine ? " is-mine" : ""}${m.color ? " has-color" : ""}`} role="img" aria-label={m.mine ? ts.markMine(label) : ts.mark(m.name, label)} title={m.mine ? ts.markMine(label) : ts.mark(m.name, label)} data-target-mark={e.id} data-target-who={m.mine ? "me" : m.name} style={{ left: left + p.x - SIZE / 2, top: top + p.y - SIZE / 2, width: SIZE, height: SIZE, ...(m.color ? { background: m.color } : {}) }}>
              <span aria-hidden="true">{initialOf(m.name)}</span>
            </span>,
          );
        });
        if (list.length > MARKS_SHOWN) {
          const rest = list.length - MARKS_SHOWN;
          out.push(
            <span key={`more:${e.id}`} className="board-token-target-more" role="img" aria-label={ts.more(rest)} style={{ left: left + w - SIZE * MARKS_SHOWN - 10, top: top - SIZE / 2 - SIZE / 4 }}>
              +{rest}
            </span>,
          );
        }
        return out;
      })}
    </>
  );
}

/** The token's HUD button: this person's target on it, on or off (kept with
 *  the others: Foundry's HUD target). */
export function TargetButton({ host, id, name, className }: { host: BoardHost; id: string; name: string; className: string }): JSX.Element {
  const board = host.path();
  const ts: TargetStrings = targetStrings(host.lang);
  const mine = useSyncExternalStore(
    (cb) => myTargets.watch(board, cb),
    () => myTargets.get(board),
  );
  const on = mine.includes(id);
  return (
    <VttButton
      d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M8 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7"
      label={on ? ts.targetOff : ts.targetOn}
      title={ts.targetTitle}
      pressed={on}
      compact
      onClick={() => {
        setTargets(host, retarget(mine, id, true));
        host.status(on ? ts.saidOff(name) : ts.said(name));
      }}
      className={className}
      testId="board-token-panel-target"
    />
  );
}
