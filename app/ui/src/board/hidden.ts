// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Hiding what is on a board from the players (ADR 0121 step T5): the pure
// parts. A card, a pin or an edge is hidden by `verso.secret` on its canvas
// data (ADR 0090 item 5); a drawn element by `customData.verso.secret`
// (read by `canvas_secret::drawn_is_secret`). "New items hidden" (item 6,
// decided 2026-11-16) makes what the game master places born hidden: the
// flag is on the element in the very update that first carries it, so no
// version of it is ever sent without the flag.

import { isFogItem } from "./fog";
import { isArea } from "./area";
import { flagged } from "./maps";
import { type CanvasNode, type El, isSecret } from "./model";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The canvas data of a card, a pin or an edge, which keeps its flag under
 *  its own `verso`; null for a drawn element (its flag is `customData`'s). */
function canvasOf(e: El): CanvasNode | null {
  const c = e.customData?.canvas;
  return isRecord(c) ? (c as CanvasNode) : null;
}

/** The flag a drawn element carries under `customData.verso`, as the core
 *  reads it: any `secret` but `false` or `null` counts. */
function marked(e: El): boolean {
  const v = e.customData?.["verso"];
  return isRecord(v) && "secret" in v && v["secret"] !== false && v["secret"] !== null && v["secret"] !== undefined;
}

/** Whether the element carries the flag Verso writes (the one this module
 *  can take off). */
export function isHidden(e: El): boolean {
  const c = canvasOf(e);
  return c ? isSecret(c) : marked(e);
}

/** Whether the element is one the board keeps a flag on: any element but a
 *  scene's frame (a group: no secret group, fails the same as before) and a
 *  fog item (ADR 0121 T11a′: never served whatever it holds, and never
 *  counted among what the game master hid). */
export function canHide(e: El): boolean {
  // Nor an area (ADR 0121 item 3): a marker for the whole table, deleted, never hidden.
  return !e.isDeleted && e.type !== "frame" && !isFogItem(e) && !isArea(e);
}

/** A group's frame, hidden by hand alone (its chip's menu, the right-click
 *  menu, the card's button): never born hidden, nor shown by "Show
 *  everything hidden", which would hand the players a scene being prepared. */
export const isScene = (e: El): boolean => e.type === "frame" && !e.isDeleted && canvasOf(e) !== null;

/** The element's `customData` with the flag set or taken off; every other
 *  key kept, and `verso` gone when it is left empty. */
export function hiddenData(e: El, on: boolean): NonNullable<El["customData"]> {
  const data: NonNullable<El["customData"]> = { ...(e.customData ?? {}) };
  const c = canvasOf(e);
  if (c) {
    data.canvas = flagged(c, { secret: on }) as never;
    return data;
  }
  const verso = isRecord(data["verso"]) ? { ...data["verso"] } : {};
  if (on) verso["secret"] = true;
  else delete verso["secret"];
  if (Object.keys(verso).length > 0) data["verso"] = verso;
  else delete data["verso"];
  return data;
}

/** A copy of the element hidden (or shown); its version is the caller's. */
export function withHidden<T extends El>(e: T, on: boolean): T {
  return { ...e, customData: hiddenData(e, on) };
}

/** How many of `els` are hidden (the ones Verso's flag marks). */
export const hiddenCount = (els: readonly El[]): number => els.filter((e) => canHide(e) && isHidden(e)).length;

/** The window's memory of what it has seen on the board, for "new items
 *  hidden": `seen` is every id the window has held (the file's, the room's,
 *  its own); `born` the ids placed while the mode was on. */
export type Born = { seen: Set<string>; born: Set<string> };

export const newBorn = (initial: readonly El[]): Born => ({ seen: new Set(initial.map((e) => e.id)), born: new Set() });

/** What to send for the scene `els`: an element placed while the mode is on
 *  (an id never seen before) is hidden in the copy, and so stays while its
 *  id is in `born` (a redo, a move in progress). `mark` makes the copy;
 *  `changed` says whether any element was copied (the board then also puts
 *  the copies in its own scene). Takes `seen` up to date. */
export function pass<T extends El>(els: readonly T[], memory: Born, on: boolean, mark: (e: T) => T): { elements: readonly T[]; changed: boolean } {
  let changed = false;
  const out = els.map((e) => {
    if (!memory.seen.has(e.id)) {
      memory.seen.add(e.id);
      if (on && canHide(e)) memory.born.add(e.id);
    }
    if (memory.born.has(e.id) && canHide(e) && !isHidden(e)) {
      changed = true;
      return mark(e);
    }
    return e;
  });
  return { elements: changed ? out : els, changed };
}

/** Ids the room brought in are not the game master's: seen, never born. */
export function seenFromRoom(memory: Born, ids: readonly string[]): void {
  for (const id of ids) memory.seen.add(id);
}
