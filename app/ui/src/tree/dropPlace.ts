// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* Where a row dragged in the tree lands, and the custom order it makes —
   pure, with no page or disk, so that the tests read it as the tree uses it. */

/** Before a row, after it, or into it (a folder's row, or the folder of a file's row). */
export type RowPlace = "before" | "after" | "into";

/** The share of a folder's row, at its top and at its bottom, that puts the
 *  dragged row before or after the folder; its middle drops into it. */
export const FOLDER_EDGE = 0.25;

/** Where a drop at height `y` on a row lands.
 *  - `folder`: the row is a folder's; `open`: the folder shows its rows.
 *  - `sibling`: the dragged row and this one share a folder (only then is
 *    there a place among them to choose); `manual`: the tree is in custom
 *    order (in alphabetical order a place among siblings means nothing).
 *  A file's row is cut in two halves. A folder's row keeps its middle for
 *  "into" and gives its top quarter to "before" and its bottom quarter to
 *  "after" — except an open folder, whose bottom edge touches its own first
 *  row: there "after" would be drawn inside it, so it drops into it. */
export function rowPlace(top: number, height: number, y: number, folder: boolean, open: boolean, sibling: boolean, manual: boolean): RowPlace {
  if (!sibling || !manual) return "into";
  const at = height > 0 ? (y - top) / height : 0.5;
  if (!folder) return at > 0.5 ? "after" : "before";
  if (at < FOLDER_EDGE) return "before";
  if (!open && at > 1 - FOLDER_EDGE) return "after";
  return "into";
}

/** A folder's items in the order the tree draws them: those its `order:`
 *  names first, in that order (by `indexOf`, the same matching the tree
 *  uses), then its unnamed folders, then its unnamed files, each by name. */
export function drawnOrder(order: readonly string[], folders: readonly string[], files: readonly string[], indexOf: (order: readonly string[], rel: string) => number, compare: (a: string, b: string) => number): string[] {
  const listed: { rel: string; at: number }[] = [];
  const restFolders: string[] = [];
  const restFiles: string[] = [];
  for (const f of folders) {
    const at = order.length > 0 ? indexOf(order, f) : -1;
    if (at >= 0) listed.push({ rel: f, at });
    else restFolders.push(f);
  }
  for (const f of files) {
    const at = order.length > 0 ? indexOf(order, f) : -1;
    if (at >= 0) listed.push({ rel: f, at });
    else restFiles.push(f);
  }
  listed.sort((a, b) => a.at - b.at);
  return [...listed.map((l) => l.rel), ...restFolders.sort(compare), ...restFiles.sort(compare)];
}

/** `list` with `dragged` taken out and put back before or after `target`,
 *  the place counted once `dragged` is out; at the end when `target` is
 *  null or not in the list. `indexOf` finds an item by its name. */
export function placed(list: readonly string[], dragged: string, target: string | null, after: boolean, indexOf: (list: readonly string[], rel: string) => number): string[] {
  const from = indexOf(list, dragged);
  const item = from >= 0 ? list[from]! : dragged;
  const rest = list.filter((_, k) => k !== from);
  const to = target === null ? -1 : indexOf(rest, target);
  const at = to >= 0 ? (after ? to + 1 : to) : rest.length;
  rest.splice(at, 0, item);
  return rest;
}
