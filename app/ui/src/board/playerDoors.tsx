// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's doors (decided by the maintainer on 2026-11-22: "o mestre pode
// deixar travado ou possível de abrir com um click em cima do icone de
// porta, COMO TODO VTT"). The server tells her the doors she sees now —
// where each icon goes, open or shut, locked or not (`table_doors_seen`;
// never a wall, never a secret door) — and a click on one asks it to turn
// it (`table_door_turn`): a locked one is refused with words. Asked again
// when the table says its doors changed, and when her board changed (her
// token moved: her sight with it), a moment after. The buttons are placed
// from the camera of each frame, as the game master's are (doorButtons.tsx).

import { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DoorSeen as Seen } from "../bindings";
import { ICON } from "./doorButtons";
import { doorSide } from "./playHit";
import type { ViewNow } from "./sceneDraw";
import type { BoardHost } from "./types";
import { DOOR_SEEN } from "./wallsDraw";
import { type DoorSeen, type WallStrings } from "./wallsStrings";

/** How long after a change of her board the doors are asked again (ms). */
const AGAIN_MS = 300;

const stateOf = (d: Seen): DoorSeen => (d.open ? "open" : d.locked ? "locked" : "shut");

/** What the play view takes of a player's doors: their places (Tokens
 *  mode hits them by place, as the game master's) and a turn. */
export type PlayerDoorsPlay = { list: () => { scene: string; wall: string; x: number; y: number }[]; turn: (scene: string, wall: string) => void };

export function usePlayerDoors({ host, ws, watch, changed, cellOf }: { host: BoardHost; ws: WallStrings; watch: (cb: (v: ViewNow) => void) => () => void; changed: number; cellOf: (scene: string) => number }): { layer: JSX.Element | null; play: PlayerDoorsPlay | null } {
  const doors = host.doors;
  const playing = doors?.playing?.() ?? false;
  const [list, setList] = useState<readonly Seen[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const at = useRef(list);
  at.current = list;
  const lastView = useRef<ViewNow | null>(null);
  const asked = useRef(0);

  const ask = (): void => {
    if (!doors?.seen) return;
    const n = ++asked.current;
    void doors.seen().then((l) => {
      if (n === asked.current && l) setList(l);
    });
  };
  // Asked at once, when the table says its doors changed, and a moment after her board changed.
  useEffect(() => {
    if (!playing) return;
    ask();
    return doors?.heardSeen?.(ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, doors]);
  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(ask, AGAIN_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed, playing]);

  // Placed from the camera of each frame.
  const place = (v: ViewNow): void => {
    lastView.current = v;
    const kids = Array.from(root.current?.children ?? []) as HTMLElement[];
    at.current.forEach((d, i) => {
      const b = kids[i];
      if (!b) return;
      const sx = ((d.x ?? 0) + v.scrollX) * v.zoom;
      const sy = ((d.y ?? 0) + v.scrollY) * v.zoom;
      const side = `${doorSide(cellOf(d.scene), v.zoom)}px`;
      if (b.style.width !== side) {
        b.style.width = side;
        b.style.height = side;
      }
      b.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -50%)`;
    });
  };
  // After each drawing: the doors may be told before the board's layer is
  // there to hold them (a slow device), and stayed one over the other in its
  // corner until the view next moved.
  useLayoutEffect(() => {
    if (lastView.current) place(lastView.current);
  });
  useEffect(() => {
    return watch(place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watch, list]);

  const turn = (d: Seen): void => {
    if (!doors?.turn) return;
    if (host.looks) return host.status(host.looks.said);
    // Asked of the server whatever the icon says: it may have been unlocked
    // a moment ago, and the server's word on a locked one is the same.
    void doors.turn(d.scene, d.wall).then((r) => {
      if (r === "locked") {
        host.status(ws.doorIsLocked);
        ask();
      }
      else if (r === null) host.status(ws.doorNotTurned);
      else {
        setList(r);
        host.status(d.open ? ws.doorShut : ws.doorOpened);
      }
    });
  };
  const play: PlayerDoorsPlay | null = playing
    ? {
        list: () => at.current.map((d) => ({ scene: d.scene, wall: d.wall, x: d.x ?? 0, y: d.y ?? 0 })),
        turn: (scene, wall) => {
          const d = at.current.find((x) => x.scene === scene && x.wall === wall);
          if (d) turn(d);
        },
      }
    : null;
  if (!playing || list.length === 0) return { layer: null, play };
  const layer = (
    <div className="board-doors board-doors-player" ref={root} role="group" aria-label={ws.doorsGroup} data-testid="board-doors-player">
      {list.map((d, i) => {
        const seen = stateOf(d);
        const label = ws.doorPlayer(seen, i + 1);
        return (
          <button
            key={`${d.scene}:${d.wall}`}
            type="button"
            className={`board-door is-${seen}`}
            style={{ ["--door" as string]: DOOR_SEEN[seen] }}
            aria-label={label}
            title={label}
            data-door={d.wall}
            data-state={seen}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              turn(d);
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={ICON[seen]} />
            </svg>
          </button>
        );
      })}
    </div>
  );
  return { layer, play };
}
