// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The doors as buttons over the board, outside the wall editor (ADR 0121
// item 7): in the game master's window only, one small round button on
// each door's middle with its state as an icon (open, shut, locked,
// secret) and as words for a screen reader; a click opens a shut door (a
// locked one is unlocked first, a second click opens it: the gate's D17)
// and shuts an open one. Placed in screen pixels as the view moves,
// without drawing React again, and sized with the zoom — 0.4 of a cell,
// never under 12 px — so it keeps its
// size relative to the map, as in every VTT; a door out of the view is
// not shown. In Play the stage takes the pointer for them (a token first,
// then a door: `playHit.ts`), and the buttons stay for the keyboard. On the
// board a finger's press is judged the same way before a button has it
// (tokenGuard.ts, `touchHit` in pressHit.ts): a door answers a finger 44 px
// across at any zoom, however small it is drawn, and a token beside it wins.

import { type JSX, useEffect, useLayoutEffect, useRef } from "react";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import type { Wall } from "./walls";
import { DOOR_SEEN } from "./wallsDraw";
import { doorSide } from "./playHit";
import { type DoorSeen, type WallStrings } from "./wallsStrings";

/** A door's menu asked by the keyboard, on its button: the mode opens it. */
export const DOOR_MENU = "verso:board-door-menu";

/** The icons, drawn in a 16-unit box: a door shut, ajar, a padlock, a door with a question. */
export const ICON: Record<DoorSeen, string> = {
  shut: "M4.5 2.5h7v11h-7zM9.5 8.2v.1",
  open: "M4.5 2.5h7v11h-7M4.5 2.5l4 1.5v11l-4-1.5zM7 8.5v.1",
  locked: "M4 7.5h8v6H4zM5.8 7.5V5.5a2.2 2.2 0 0 1 4.4 0v2M8 10v1.5",
  secret: "M4.5 2.5h7v11h-7zM6.6 6.4a1.5 1.5 0 1 1 1.9 1.4c-.4.2-.5.5-.5.9M8 10.8v.1",
};

export const seenOf = (w: Wall): DoorSeen => (w.door?.secret && !w.door.open ? "secret" : w.door?.open ? "open" : w.door?.locked ? "locked" : "shut");


/** The doors' middles in board units, with their scene's cell. */
export const doorsOf = (scenes: readonly { id: string; box: Box; list: readonly Wall[]; grid?: { size: number } | null }[]) =>
  scenes.flatMap((s) => s.list.filter((w) => w.door).map((w) => ({ s, w, cell: s.grid?.size ?? 64, x: s.box.x + (w.line[0] + w.line[2]) / 2, y: s.box.y + (w.line[1] + w.line[3]) / 2 })));

export function DoorButtons({ ws, scenes, watch, onToggle }: { ws: WallStrings; scenes: readonly { id: string; box: Box; list: readonly Wall[]; grid?: { size: number } | null }[]; watch: (cb: (v: ViewNow) => void) => () => void; onToggle: (scene: string, wall: string) => void }): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const doors = doorsOf(scenes);
  const at = useRef(doors);
  at.current = doors;
  /** The view last placed for: the buttons placed again for it after each
   *  drawing, when a scene moved under a still view (its map dragged, the
   *  scene with it: the maintainer's shot of 2026-11-22, the doors' buttons
   *  left where the scene had been until the view next moved). */
  const lastView = useRef<ViewNow | null>(null);
  const placeRef = useRef<((v: ViewNow) => void) | null>(null);
  useLayoutEffect(() => {
    if (lastView.current) placeRef.current?.(lastView.current);
  });
  useEffect(() => {
    const place = (v: ViewNow): void => {
      lastView.current = v;
      const kids = Array.from(root.current?.children ?? []) as HTMLElement[];
      at.current.forEach((d, i) => {
        const b = kids[i];
        if (!b) return;
        const sx = (d.x + v.scrollX) * v.zoom;
        const sy = (d.y + v.scrollY) * v.zoom;
        const out = sx < -20 || sy < -20 || sx > v.width + 20 || sy > v.height + 20;
        b.style.display = out ? "none" : "";
        const side = `${doorSide(d.cell, v.zoom)}px`;
        if (b.style.width !== side) {
          b.style.width = side;
          b.style.height = side;
        }
        b.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, -50%)`;
      });
    };
    placeRef.current = place;
    if (lastView.current) place(lastView.current);
    return watch(place);
  }, [watch, doors.length]);
  return (
    <div className="board-doors" ref={root} role="group" aria-label={ws.doorsGroup} data-testid="board-doors">
      {doors.map((d, i) => {
        const seen = seenOf(d.w);
        const label = d.w.door?.secret && d.w.door.open ? ws.doorSecretOpen(i + 1) : ws.doorSeen(seen, i + 1);
        return (
          <button
            key={`${d.s.id}:${d.w.id}`}
            type="button"
            className={`board-door is-${seen}`}
            style={{ ["--door" as string]: DOOR_SEEN[seen] }}
            aria-label={label}
            title={label}
            data-door={d.w.id}
            data-state={seen}
            onPointerDown={(e) => e.stopPropagation()}
            // The menu key on a door (the pointer's right click is the mode's).
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.dispatchEvent(new CustomEvent(DOOR_MENU, { bubbles: true, detail: { scene: d.s.id, wall: d.w.id } }));
            }}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(d.s.id, d.w.id);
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
}
