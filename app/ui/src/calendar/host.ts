// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The window's side of the calendar: the folder's dated things (source.ts),
// what is done to one — opened, moved, made longer, edited, called off for a
// day, deleted —, and the day's own note (ADR 0093). A change is written as
// the note's properties, and can be taken back from the word that says it.

import { may } from "../access";
import { baseStrings, LOCALE } from "../strings";
import { calendarPeriods, periodicConf } from "../periodic/notes";
import { commands } from "../bindings";
import { afterFileChange } from "../changes";
import { dailyNote, dailyPath } from "../daily";
import { ui } from "../dom";
import { fail, nameTaken } from "../errors";
import { deleteNote } from "../files";
import { allNotes } from "../folder";
import { openNote } from "../layout/spaces";
import { danger, type MenuItem, showMenu } from "../menu";
import { showMoveToast } from "../moveToast";
import { changeNoteProperties } from "../organize/frontmatter";
import { type NoteEdit, withEdits } from "../organize/noteEdits";
import { dirOf, name } from "../paths";
import { isoOf } from "./days";
import { askEvent } from "./form";
import { type CalItem, dayAt, type Shown } from "./model";
import type { At } from "./parts";
import { eventFolder, folders, hueOf, items, keepFolder, keptFolder, keys, readFailed, startKey, toggleKey } from "./source";
import { calStrings } from "./strings";
import type { ViewHost } from "./view";
import { Words } from "./words";
import { type Draft, draftOf, movedBy, resized, without, written } from "./write";

const lang = LOCALE === "pt-BR" ? "pt-BR" : "en";
export const words = new Words(LOCALE, calStrings(lang));
const { s } = words;
/** Signs no note's name can have: the disk's and the links' own. */
const BAD = /[\\/:*?"<>|#^[\]]/;

/** One change at a time: the second starts from what the first wrote. */
let last: Promise<unknown> = Promise.resolve();
/** The changes to a note, said with the way back. */
function change(item: CalItem, edits: NoteEdit[], said: () => string): Promise<boolean> {
  const next = last.then(async () => {
    const back = await changeNoteProperties(item.path, edits);
    if (back) showMoveToast(said(), () => void back());
    return back !== null;
  });
  last = next.catch(() => undefined);
  return next;
}
function move({ item, start }: Shown, by: number, more = false): Promise<boolean> {
  const moved = movedBy(item, by, !more);
  return change(item, moved.edits, () => {
    const to = moved.start + start - item.start;
    return (item.rule ? s.movedAll : s.moved)(item.title, `${words.long(dayAt(to))}${item.time ? `, ${words.hour(to)}` : ""}`);
  });
}

async function edit(item: CalItem): Promise<void> {
  const d = await askEvent(draftOf(item, item.title, dirOf(item.path)), { words, editing: { lasts: item.own }, folders: [], wrong: () => null });
  const edits = d ? written(d, item, item.key) : [];
  if (d && edits.length > 0) await change(item, edits, () => s.changed(item.title, words.long(d.day)));
}

const pathOf = (d: Draft): string => (d.folder ? `${d.folder}/${d.name}` : d.name);
function wrongWith(d: Draft): string | null {
  if (BAD.test(d.name) || d.name.startsWith(".")) return s.badName;
  if (allNotes.some((p) => p.toLowerCase() === `${pathOf(d)}.md`.toLowerCase())) return s.nameTaken(d.name, d.folder || "/");
  return may(d.folder, "createNote") ? null : s.noRight(d.folder || "/");
}
/** `done`: the day the new one is on, to be shown. */
async function create(at: At, done: (day: number) => void): Promise<void> {
  const d = await askEvent(
    // The folder used last, the one most events are in, or one of its own.
    { name: "", folder: keptFolder() ?? eventFolder() ?? s.folderName, day: at.from, at: at.start ?? null, endDay: at.to > at.from && at.end === undefined ? at.to : null, endAt: at.end ?? null, rule: null, until: null },
    { words, editing: null, folders: folders(), wrong: wrongWith },
  );
  if (!d) return;
  const text = withEdits(`# ${d.name}\n\n`, written(d, null, startKey()));
  if ("refused" in text) return;
  const r = await commands.createNote(pathOf(d), text.text);
  if (r.status !== "ok") return r.error.kind === "exists" ? nameTaken(s.nameTaken(d.name, d.folder || "/")) : fail(r.error);
  keepFolder(d.folder);
  await afterFileChange();
  showMoveToast(s.created(d.name, words.long(d.day)), null);
  done(d.day);
}

/** The host of a calendar of the whole folder. `show`: takes it to a day. */
export function windowHost(show: (day: number) => void): ViewHost {
  const periods = calendarPeriods();
  return {
    words,
    lang,
    s: baseStrings,
    weekStart: periods.weekStart,
    week: periods.week,
    weekNo: (day) => periods.week(day)?.number ?? null,
    month: periods.month,
    year: periods.year,
    hue: hueOf,
    many: () => new Set(items().map((i) => i.key.toLowerCase())).size > 1,
    open: (path, aside) => void openNote(path, aside),
    create: () => (may("", "createNote") || folders().length > 0 ? (at) => void create(at, show) : null),
    move,
    resize: (x, end) => change(x.item, resized(x.item, x, end), () => s.resized(x.item.title, x.item.time ? words.hour(x.start) : words.brief(x.first), x.item.time ? words.hour(end) : words.brief(dayAt(end)))),
    menu: (x, px, py) => {
      const { item } = x;
      const rows: MenuItem[] = [
        [s.openNote, () => void openNote(item.path, false), "note"],
        [s.openAside, () => void openNote(item.path, true), "split"],
        ...(item.movable
          ? ([
              ["—", () => {}],
              [s.edit, () => void edit(item), "calendar"],
              ...(item.rule ? [[s.cancelOne(words.brief(x.first)), () => void change(item, without(item, x.first), () => s.cancelled(item.title, words.long(x.first))), "close"] as MenuItem] : []),
            ] as MenuItem[])
          : []),
        ...(may(item.path, "delete") ? ([["—", () => {}], danger([s.remove, () => void deleteNote(item.path), "trash"] as MenuItem)] as MenuItem[]) : []),
      ];
      showMenu(px, py, rows, name(item.path));
    },
    daily: {
      on: () => periodicConf().periods.day.on,
      has: (day) => allNotes.includes(dailyPath(isoOf(day))),
      open: (day) => void dailyNote(isoOf(day)),
      may: () => may(dirOf(dailyPath(isoOf(0))), "createNote"),
    },
    copy: (text) => void navigator.clipboard.writeText(text),
    status: (text) => void (ui.status.textContent = text),
    keys: { list: keys, toggle: toggleKey },
    failed: readFailed,
  };
}
