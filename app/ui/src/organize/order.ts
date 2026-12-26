// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { h } from "../dom";
import { allEntries, allFiles, allNotes } from "../folder";
import { withoutStills } from "../videoStills";
import { icon } from "../icons";
import { spaces } from "../layout/spaces";
import { FolderLeaf } from "../leaves/folderView";
import { orderToggle } from "../main";
import { MenuItem } from "../menu";
import { dirOf, name } from "../paths";
import { saveSettings, settings } from "../settings";
import { LOCALE, t } from "../strings";
import { drawnOrder, placed } from "../tree/dropPlace";
import { allFolders, listAll } from "../tree/tree";
import { ensureFolderNote, folderNotesAt } from "./folderNotes";
import { getNoteDoc, parseFrontmatterListProp, updateEntryListProperty } from "./frontmatter";

export function paintOrderToggle(): void {
  orderToggle.replaceChildren(icon(settings.manualOrder ? "grip" : "sortAz"));
  orderToggle.setAttribute("aria-pressed", String(settings.manualOrder));
  orderToggle.title = settings.manualOrder ? t.orderToAlphabetical : t.orderToCustom;
}

export function pinBadge(): HTMLElement {
  const s = h("span", "pin-badge");
  s.append(icon("pin", t.pinToFolder));
  return s;
}

export function withoutMd(s: string): string {
  return s.toLowerCase().endsWith(".md") ? s.slice(0, -3) : s;
}

export function cleanPinTarget(target: string): string {
  let s = target.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith("[[") && s.endsWith("]]")) {
    s = s.slice(2, -2).trim();
  }
  if (s.toLowerCase().endsWith(".md")) {
    s = s.slice(0, -3);
  }
  return s.toLowerCase();
}

export function isItemPinned(itemPath: string, folder: string, pinnedList: string[]): boolean {
  if (!pinnedList || pinnedList.length === 0) return false;
  const prefix = folder ? `${folder}/` : "";
  const rel = folder ? (itemPath.startsWith(prefix) ? itemPath.slice(prefix.length) : itemPath) : itemPath;
  const bareName = itemPath.split("/").pop() ?? itemPath;
  const cleanBare = withoutMd(bareName).toLowerCase();
  const cleanRel = withoutMd(rel).toLowerCase();
  const cleanFull = withoutMd(itemPath).toLowerCase();

  return pinnedList.some((p) => {
    const cp = cleanPinTarget(p);
    return cp === cleanBare || cp === cleanRel || cp === cleanFull;
  });
}

/** Where an item stands in an `order:` list: its exact name first, else the
 *  same name without `.md` — a note and a folder of one name are two items. */
export function orderIndex(order: readonly string[], rel: string): number {
  const exact = order.indexOf(rel);
  return exact >= 0 ? exact : order.findIndex((o) => withoutMd(o) === withoutMd(rel));
}
/** The order mode changed: the tree and the open folder pages sort again. */
export function orderModeChanged(): void {
  paintOrderToggle();
  void listAll();
  for (const sp of spaces) for (const p of sp.layout.panes()) for (const l of p.leaves) if (l instanceof FolderLeaf) void l.load(l.path);
}
/** The tree's two orders (the maintainer, 2026-10-02): alphabetical, or
 *  custom — each folder's `order:`. A switch of the whole tree, the
 *  "Order by dragging" setting: going alphabetical keeps every custom
 *  order, and going back finds them as they were. The mode in use is
 *  checked. */
export function orderMenuItems(): MenuItem[] {
  const set = (custom: boolean) => {
    if (settings.manualOrder === custom) return;
    settings.manualOrder = custom;
    saveSettings();
    orderModeChanged();
  };
  return [
    [t.orderAlphabetical, () => set(false), settings.manualOrder ? "sort" : "check"],
    [t.orderCustom, () => set(true), settings.manualOrder ? "check" : "sort"],
  ];
}

/** A folder's items — its folders and files, by their names in it — in the
 *  order the tree draws them (`renderTree`): the order a drop or a move up
 *  or down starts from. It used to put the items its `order:` does not name
 *  in one alphabetical run, folders among files, unlike the tree. */
async function siblingsInOrder(folder: string): Promise<{ list: string[] } | null> {
  const fn = await ensureFolderNote(folder);
  if (!fn) return null;
  const doc = await getNoteDoc(fn);
  const entry = allEntries.get(fn);
  const fallbackOrder = entry?.label?.order ? [...entry.label.order] : [];
  const currentOrder = doc !== null ? parseFrontmatterListProp(doc, "order") : fallbackOrder;
  const prefix = folder ? `${folder}/` : "";
  const directFiles = [...allNotes, ...withoutStills(allFiles)]
    .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes("/") && p !== fn && !folderNotesAt(folder).has(p))
    .map((p) => p.slice(prefix.length));
  const directFolders = allFolders.filter((f) => f.startsWith(prefix) && f !== folder && !f.slice(prefix.length).includes("/")).map((f) => f.slice(prefix.length));
  const byName = (a: string, b: string): number => name(a).localeCompare(name(b), LOCALE, { numeric: true });
  return { list: drawnOrder(currentOrder, directFolders, directFiles, orderIndex, byName) };
}
/** The name of `path` in `folder`. */
function relIn(folder: string, path: string): string {
  const prefix = folder ? `${folder}/` : "";
  return folder && path.startsWith(prefix) ? path.slice(prefix.length) : path;
}

/** A row dragged in the tree put before or after a sibling (`targetPath`),
 *  or last when `targetPath` is null: the folder's whole order is written. */
export async function reorderInFolder(folder: string, draggedPath: string, targetPath: string | null, placeAfter: boolean): Promise<void> {
  if (!settings.manualOrder) return;
  const items = await siblingsInOrder(folder);
  if (!items) return;
  const next = placed(items.list, relIn(folder, draggedPath), targetPath === null ? null : relIn(folder, targetPath), placeAfter, orderIndex);
  await updateEntryListProperty(folder, "folder", "order", next);
}

export async function moveTreeItemOrder(path: string, direction: -1 | 1): Promise<void> {
  const folder = dirOf(path);
  const items = await siblingsInOrder(folder);
  if (!items) return;
  const orderedList = items.list;
  const idx = orderIndex(orderedList, relIn(folder, path));
  if (idx < 0) return;
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= orderedList.length) return;
  const item = orderedList[idx]!;
  orderedList.splice(idx, 1);
  orderedList.splice(nextIdx, 0, item);
  await updateEntryListProperty(folder, "folder", "order", orderedList);
}

export async function pinItemToFolder(folder: string, itemPath: string): Promise<void> {
  const fn = await ensureFolderNote(folder);
  if (!fn) return;
  const doc = await getNoteDoc(fn);
  const entry = allEntries.get(fn);
  const fallbackPinned = entry?.label?.pinned ? [...entry.label.pinned] : [];
  const currentPinned = doc !== null ? parseFrontmatterListProp(doc, "pinned") : fallbackPinned;
  if (isItemPinned(itemPath, folder, currentPinned)) return;
  const prefix = folder ? `${folder}/` : "";
  const rel = folder ? (itemPath.startsWith(prefix) ? itemPath.slice(prefix.length) : itemPath) : itemPath;
  const linkTarget = rel.endsWith(".md") ? rel.slice(0, -3) : rel;
  const quoted = `"[[${linkTarget}]]"`;
  currentPinned.push(quoted);
  await updateEntryListProperty(folder, "folder", "pinned", currentPinned);
}

export async function unpinItemFromFolder(folder: string, itemPath: string): Promise<void> {
  const fn = await ensureFolderNote(folder);
  if (!fn) return;
  const doc = await getNoteDoc(fn);
  const entry = allEntries.get(fn);
  const fallbackPinned = entry?.label?.pinned ? [...entry.label.pinned] : [];
  const currentPinned = doc !== null ? parseFrontmatterListProp(doc, "pinned") : fallbackPinned;
  const newPinned = currentPinned.filter((p) => !isItemPinned(itemPath, folder, [p]));
  await updateEntryListProperty(folder, "folder", "pinned", newPinned);
}
