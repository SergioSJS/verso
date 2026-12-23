// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The folder's dated things, read once for every calendar on screen (the side
// panel's, a tab's): each note with a date among its properties, as a base
// would list them (ADR 0053), so that who sees no note sees none here. Read
// again when the notes change, and only while a calendar is on screen.

import { may } from "../access";
import { commands } from "../bindings";
import { currentFolder } from "../folder";
import { allFolders } from "../tree/tree";
import { dirOf, name } from "../paths";
import { periodOfPath } from "../periodic/notes";
import { settings } from "../settings";
import { LOCALE } from "../strings";
import { HUES } from "../leaves/graphFolders";
import { linkedItems, linksShown, onLinks, readLinks } from "./linked";
import { type CalItem, isKeptDate, isStart, itemsOf } from "./model";
import type { KeyShown } from "./side";
import type { Mode } from "./view";

const NOTES = `filters: 'note.values().filter(value.isType("date")).length > 0'
formulas:
  all: note
views:
  - type: table
    name: calendar
    order: [file.name, formula.all]
`;
/** A room's word that it wrote its file comes many times while somebody
 *  types: asked once they rest. */
const PAUSE = 300;

/* ---- What this machine keeps: how it is seen and which dates show ---- */
const KEPT = "verso.calendar";
/** `last`: the folder the last event went in, by the folder open. */
type Kept = { mode: Mode; on: string[]; off: string[]; last: Record<string, string> };
const kept: Kept = { mode: "month", on: [], off: [], last: {} };
try {
  Object.assign(kept, JSON.parse(localStorage.getItem(KEPT) ?? "{}"));
} catch { /* no storage: as it starts */ }
export function keep(change: Partial<Kept>): void {
  Object.assign(kept, change);
  try {
    localStorage.setItem(KEPT, JSON.stringify(kept));
  } catch { /* no storage */ }
}
export const keptMode = (): Mode => (["month", "week", "agenda"].includes(kept.mode) ? kept.mode : "month");
export const keptFolder = (): string | null => {
  const last = kept.last[currentFolder];
  return last !== undefined && (last === "" || allFolders.includes(last)) && may(last, "createNote") ? last : null;
};
export const keepFolder = (folder: string): void => keep({ last: { ...kept.last, [currentFolder]: folder } });
/** The core reads a property ignoring its case: so do its colour and its box. */
const plain = (key: string): string => key.toLowerCase();
const showsKey = (key: string): boolean => kept.on.includes(plain(key)) || (!kept.off.includes(plain(key)) && !isKeptDate(key));

/* ---- The things ---- */
let all: CalItem[] = [];
let hues = new Map<string, number>();
let of = "";
let failed = false;
let asked = 0;
let timer = 0;
let stale = true;
/** Every calendar, and whether it is on screen now. */
const listeners = new Map<() => void, () => boolean>();
const tell = (): void => { for (const run of listeners.keys()) run(); };
onLinks(tell);
export function listen(run: () => void, seen: () => boolean): () => void {
  listeners.set(run, seen);
  return () => void listeners.delete(run);
}
/** One of them came on screen: read what changed while none was. */
export function wake(): void {
  if (stale || of !== currentFolder) void read();
  void readLinks();
}
const seen = (): boolean => [...listeners.values()].some((s) => s());
/** Back at the window after a while: another calendar may have changed. */
addEventListener("focus", () => { if (seen()) void readLinks(); });
export const readFailed = (): boolean => failed;
export const items = (): CalItem[] => [...(of === currentFolder ? all.filter((i) => showsKey(i.key)) : []), ...linkedItems()];
/** Another service's calendar takes the first colour the notes' dates left. */
export const hueOf = (key: string): number => {
  const link = linksShown().findIndex((l) => l.key === key);
  return hues.get(plain(key)) ?? HUES[link < 0 ? 0 : (hues.size + link) % HUES.length]!;
};
/** The date properties there are, what a note starts with first. */
export function keys(): KeyShown[] {
  const by = new Map<string, KeyShown>();
  for (const i of all) {
    const k = by.get(plain(i.key));
    if (k) k.notes++;
    else by.set(plain(i.key), { key: i.key, notes: 1, on: showsKey(i.key) });
  }
  return [...by.values()].sort((a, b) => Number(isStart(b.key)) - Number(isStart(a.key)) || a.key.localeCompare(b.key));
}
export function toggleKey(key: string, on: boolean): void {
  const k = plain(key);
  keep({ on: [...kept.on.filter((x) => x !== k), ...(on ? [k] : [])], off: [...kept.off.filter((x) => x !== k), ...(on ? [] : [k])] });
  tell();
}
/** The property most of the folder's events start with; "date" with none. */
export function startKey(): string {
  return keys().filter((k) => isStart(k.key)).sort((a, b) => b.notes - a.notes)[0]?.key ?? "date";
}

async function read(): Promise<void> {
  const seq = ++asked, folder = currentFolder;
  if (!folder) return;
  stale = false;
  const r = await commands.queryBase({ path: null, text: NOTES, this: null, view: null, extra: [], now: Date.now(), offset: -new Date().getTimezoneOffset(), lang: LOCALE });
  if (seq !== asked || folder !== currentFolder) return;
  failed = r.status !== "ok";
  // Not answered (the server out of reach): what was known stays, and is said
  // to be that; asked again at the next news.
  if (failed) stale = true;
  if (!failed || of !== folder) all = [];
  of = folder;
  if (r.status === "ok") {
    const templates = `${settings.templates.trim().replace(/^\/+|\/+$/g, "").toLowerCase()}/`;
    for (const g of r.data.groups) for (const row of g.rows) {
      const props = row.cells[1];
      // A day's own note is on its day already; a template is of no day.
      if (!row.note || props?.kind !== "object" || (templates !== "/" && row.path.toLowerCase().startsWith(templates)) || periodOfPath(row.path)) continue;
      all.push(...itemsOf(row.path, name(row.path), props.value, may(row.path, "edit")));
    }
  }
  hues = new Map(keys().map((k, i) => [plain(k.key), HUES[i % HUES.length]!]));
  tell();
}
function soon(): void {
  stale = true;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { if (seen()) wake(); }, PAUSE);
}
for (const news of ["verso:notes-changed", "verso:room-saved", "verso:access-changed", "verso:files-listed"]) addEventListener(news, soon);

/** The folders that hold events, the one of most first. */
function eventFolders(): string[] {
  const count = new Map<string, number>();
  for (const i of all) if (isStart(i.key)) count.set(dirOf(i.path), (count.get(dirOf(i.path)) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f]) => f).filter((f) => may(f, "createNote"));
}
export const eventFolder = (): string | null => eventFolders().find((f) => f !== "") ?? null;
/** The folders an event may go in, those that hold some first. */
export const folders = (): string[] => [...new Set([...eventFolders(), ...[...allFolders].sort((a, b) => a.localeCompare(b)).filter((f) => may(f, "createNote"))])].filter((f) => f !== "");
