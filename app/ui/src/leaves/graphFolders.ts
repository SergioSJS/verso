// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* The folders a graph's colours stand for. By the first folder alone, a
 * vault with everything in "Campaigns" was one colour, and two folders could
 * get the same (2026-12-22): the largest is opened into its own folders
 * while there are colours left, each folder with a colour of its own. Pure. */

export type FolderKey = {
  /** The folder's path; "" is the notes in none. */
  folder: string;
  /** Its name, with its parent's when another one here has the same. */
  label: string;
  hue: number;
  notes: number;
};

/** As many as are told apart at a glance. */
const MOST = 10;
/** One folder with more than this part of the notes is opened. */
const PART = 0.25;
/** Apart from each other, neighbours in the list far from each other. */
export const HUES = [48, 250, 145, 330, 200, 100, 285, 15, 170, 70];

const under = (path: string, folder: string): boolean => path.startsWith(`${folder}/`);
const next = (path: string, folder: string): string => {
  const rest = path.slice(folder === "" ? 0 : folder.length + 1);
  const cut = rest.indexOf("/");
  return cut < 0 ? folder : folder === "" ? rest.slice(0, cut) : `${folder}/${rest.slice(0, cut)}`;
};

export function folderKeys(paths: readonly string[], most = MOST): FolderKey[] {
  const inFolder = paths.filter((p) => p.includes("/"));
  const count = (list: readonly string[], folder: string): Map<string, string[]> => {
    const by = new Map<string, string[]>();
    for (const p of list) (by.get(next(p, folder)) ?? by.set(next(p, folder), []).get(next(p, folder))!).push(p);
    return by;
  };
  const now = count(inFolder, "");
  const shut = new Set<string>();
  for (;;) {
    const [folder, list] = [...now].filter(([f]) => !shut.has(f)).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))[0] ?? ["", []];
    if (list.length <= Math.max(3, inFolder.length * PART)) break;
    const parts = count(list, folder);
    if (parts.size === 1) {
      // One folder inside another and nothing beside it: go down.
      const only = [...parts.keys()][0]!;
      if (only === folder) { shut.add(folder); continue; }
      now.delete(folder);
      now.set(only, list);
      continue;
    }
    // Its largest folders get colours of their own while there are any; what
    // is left of it keeps its own.
    const inner = [...parts].filter(([f, l]) => f !== folder && l.length >= Math.max(3, inFolder.length * 0.05)).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, most - now.size);
    shut.add(folder);
    const gone = new Set(inner.flatMap(([, l]) => l));
    const left = list.filter((p) => !gone.has(p));
    if (left.length === 0) now.delete(folder);
    else now.set(folder, left);
    for (const [f, l] of inner) now.set(f, l);
  }
  // Too many at the first level: the smallest keep no colour of their own.
  const kept = [...now].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, most).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const last = (f: string): string => f.slice(f.lastIndexOf("/") + 1);
  return kept.map(([folder, list], i) => {
    const twin = kept.some(([o]) => o !== folder && last(o) === last(folder));
    return { folder, label: twin ? folder.split("/").slice(-2).join(" / ") : last(folder), hue: HUES[i % HUES.length]!, notes: list.length };
  });
}

/** The key of a note: the deepest folder of the list it is in. */
export function keyOf(keys: readonly FolderKey[], path: string): FolderKey | null {
  let best: FolderKey | null = null;
  for (const k of keys) if (under(path, k.folder) && (!best || k.folder.length > best.folder.length)) best = k;
  return best;
}
