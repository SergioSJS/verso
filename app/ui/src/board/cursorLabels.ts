// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The others' cursors as the board draws them (UX 7 of the real-app test of
// 2026-11-21: name-labelled cursors covered the game, and a person saw her
// own other device's cursor beside her own). `[PROPOSED]`: a cursor's name
// shows while it moves and fades after it stays still for `STILL_MS`; the
// cursor of one's own other window or device (the same name) is not drawn.
// Only what Excalidraw is handed changes: who is at the board, their
// targets and pings are as the room tells them.

import { type BoardPerson } from "./types";

/** How long a cursor stays still before its name goes. */
export const STILL_MS = 2000;

/** Where each cursor was last seen to move, and when. */
export type Seen = Map<string, { x: number; y: number; at: number }>;

/** `people` as Excalidraw draws them now, and in how many ms a name is next
 *  due to fade (null: none). `seen` is kept by the caller between calls. */
export function shownPeople(people: ReadonlyMap<string, BoardPerson>, me: string, seen: Seen, now: number): { people: Map<string, BoardPerson>; next: number | null } {
  const out = new Map<string, BoardPerson>();
  let next: number | null = null;
  for (const [id, p] of people) {
    // One's own other window or device: never drawn as a cursor.
    if (me !== "" && p.username === me) {
      const { pointer: _gone, ...rest } = p;
      out.set(id, rest);
      continue;
    }
    if (!p.pointer) {
      out.set(id, p);
      continue;
    }
    const was = seen.get(id);
    if (!was || was.x !== p.pointer.x || was.y !== p.pointer.y) seen.set(id, { x: p.pointer.x, y: p.pointer.y, at: now });
    const since = now - (seen.get(id)?.at ?? now);
    if (since >= STILL_MS) out.set(id, { ...p, username: "" });
    else {
      out.set(id, p);
      const due = STILL_MS - since;
      next = next === null ? due : Math.min(next, due);
    }
  }
  for (const id of [...seen.keys()]) if (!people.has(id)) seen.delete(id);
  return { people: out, next };
}
