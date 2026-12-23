// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The calendars of other services on this device (Google's, Outlook's, any
// with an `.ics` address; ADR 0127 item 8): which there are, which the open
// folder shows, and what each has, read again while a calendar is on screen.
// Their addresses are passwords and stay with the app, in the system's
// keychain: the window has names, and the text that came.

import { can } from "../can";
import { commands, type CalendarAnswer, type CalendarLink, type CalendarProblem } from "../bindings";
import { currentFolder } from "../folder";
import { readIcs } from "./ics";
import { type CalItem, namesFor } from "./model";

/** How long what was read is good for: asked again after it, and only while
 *  somebody is looking. A service that did not answer is asked sooner. */
const GOOD = 15 * 60_000;
const SOON = 60_000;
const KEPT = "verso.calendar.links";

type Held = { items: CalItem[]; at: number; problem: CalendarProblem | null; reading: boolean };
export type LinkShown = { link: CalendarLink; key: string; on: boolean; problem: CalendarProblem | null; reading: boolean };

let list: CalendarLink[] = [];
const held = new Map<string, Held>();
/** The ones each folder shows, by its key: one added in a folder is of that
 *  folder until another asks for it. */
let on: Record<string, string[]> = {};
try {
  on = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as typeof on;
} catch { /* no storage: none shows */ }
let tell: () => void = () => {};
/** Told when something of them changes. */
export const onLinks = (run: () => void): void => void (tell = run);

export const mayLink = (): boolean => can("calendar_links");
export const linkKey = (id: string): string => `link:${id}`;
const shows = (id: string): boolean => (on[currentFolder] ?? []).includes(id);
export const linksShown = (): LinkShown[] =>
  mayLink() ? list.map((link) => ({ link, key: linkKey(link.id), on: shows(link.id), problem: held.get(link.id)?.problem ?? null, reading: held.get(link.id)?.reading ?? false })) : [];
export const linkedItems = (): CalItem[] => (mayLink() ? list.flatMap((l) => (shows(l.id) ? (held.get(l.id)?.items ?? []) : [])) : []);

function show(id: string, yes: boolean): void {
  on = { ...on, [currentFolder]: [...(on[currentFolder] ?? []).filter((x) => x !== id), ...(yes ? [id] : [])] };
  try {
    localStorage.setItem(KEPT, JSON.stringify(on));
  } catch { /* no storage: until it closes */ }
}
export function toggleLink(id: string, yes: boolean): void {
  show(id, yes);
  tell();
  if (yes) void readLinks();
}

function itemsOf(link: CalendarLink, text: string): CalItem[] {
  return readIcs(text).map((e) => ({
    id: `${linkKey(link.id)}\n${e.uid}`,
    path: "",
    title: e.title,
    key: linkKey(link.id),
    start: e.start,
    end: e.end,
    time: e.time,
    endKey: null,
    endTime: e.endTime,
    rule: e.recur ? { n: e.recur.n, unit: e.recur.unit } : null,
    until: null,
    except: [],
    own: true,
    names: namesFor("date"),
    movable: false,
    linked: { calendar: link.name, place: e.place, text: e.text, url: e.url, odd: e.odd, times: e.times },
  }));
}
function take(id: string, a: CalendarAnswer | null): void {
  const was = held.get(id);
  let items = was?.items ?? [], problem: CalendarProblem | null = a ? a.problem : "unreachable";
  try {
    if (a?.text && a.link) items = itemsOf(a.link, a.text);
  } catch (e) {
    // Whatever is written there, it is asked again and the rest goes on.
    console.warn("a calendar was not read", e);
    problem = "not_a_calendar";
  }
  // What was read stays while it cannot be read again, and is said to be old.
  held.set(id, { items, at: Date.now(), problem, reading: false });
}
async function readOne(id: string): Promise<void> {
  const was = held.get(id);
  if (was?.reading) return;
  held.set(id, { items: was?.items ?? [], at: was?.at ?? 0, problem: was?.problem ?? null, reading: true });
  tell();
  const r = await commands.calendarLinkRead(id);
  if (list.some((l) => l.id === id)) take(id, r.status === "ok" ? r.data : null);
  tell();
}
/** The ones shown, read where what there is of them is old: when a calendar
 *  comes on screen, and when the window comes back to the front. */
export async function readLinks(): Promise<void> {
  if (!mayLink()) return;
  const r = await commands.calendarLinks();
  if (r.status !== "ok") return;
  const changed = JSON.stringify(r.data) !== JSON.stringify(list);
  list = r.data;
  for (const id of [...held.keys()]) if (!list.some((l) => l.id === id)) held.delete(id);
  if (changed) tell();
  await Promise.all(list.filter((l) => {
    const h = held.get(l.id);
    return shows(l.id) && (!h || Date.now() - h.at >= (h.problem ? SOON : GOOD));
  }).map((l) => readOne(l.id)));
}
export const readAgain = (id: string): Promise<void> => readOne(id);

/** Added and shown in this folder; why not, when it was not. */
export async function addLink(address: string, name: string): Promise<CalendarLink | CalendarProblem> {
  const r = await commands.calendarLinkAdd(address, name);
  if (r.status !== "ok") return "unreachable";
  const { link, problem } = r.data;
  if (!link) return problem ?? "unreachable";
  if (!list.some((l) => l.id === link.id)) list = [...list, link];
  take(link.id, r.data);
  show(link.id, true);
  tell();
  return link;
}
/** Another name, or — with none — read no more. Whether it was done. */
export async function changeLink(id: string, name: string | null): Promise<boolean> {
  const r = await commands.calendarLinkChange(id, name);
  if (r.status !== "ok") return false;
  if (name === null) {
    list = list.filter((l) => l.id !== id);
    held.delete(id);
    for (const folder of Object.keys(on)) on[folder] = on[folder]!.filter((x) => x !== id);
    show(id, false);
  } else {
    list = list.map((l) => (l.id === id ? { ...l, name: name.trim() || l.name } : l));
    for (const i of held.get(id)?.items ?? []) if (i.linked) i.linked.calendar = name.trim() || i.linked.calendar;
  }
  tell();
  return true;
}
