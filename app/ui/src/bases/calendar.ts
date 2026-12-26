// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The calendar layout, a Verso extension (ADR 0053): Obsidian documents no
// calendar view, and the keys are the ones community calendar views write
// in public bases — `startDate`, `endDate`, `weekStartDay`. The calendar of
// the window (ADR 0127) over this view's rows: each note on the day its date
// property names, across the days to its end date if the view has one. A note
// moved to another day has its date written; a new one is made with it.

import type { PropertyValue } from "../bindings";
import { addMonths, DAY, parseIso, partsOf, todayDay } from "../calendar/days";
import { type CalItem, dateOf, dayAt, namesFor, type Shown, writeDate } from "../calendar/model";
import { calStrings } from "../calendar/strings";
import { movedBy, resized } from "../calendar/write";
import type { NoteEdit } from "../organize/noteEdits";
import { CalendarView, type Mode, type ViewHost } from "../calendar/view";
import { Words } from "../calendar/words";
import { h, noteKey } from "./cells";
import { columnOf, titleOf } from "./cards";
import type { RenderCtx } from "./view";

/** The one colour of a view of one date. */
const HUE = 48;

type Conf = { startId: string; start: string | null; end: string | null };
type Kept = { ctx: RenderCtx; conf: Conf; sig: string; view: CalendarView; destroy(): void };

const monthKey = (ctx: RenderCtx): string => `verso.baseMonth.${ctx.key}.${ctx.view.name}`;
/** The month and the way of seeing it, as they were left on this machine. */
function left(ctx: RenderCtx): { at: number; mode: Mode } {
  const today = todayDay();
  let m: RegExpExecArray | null = null;
  try {
    m = /^(\d{4}-\d{2})(?: (month|week|agenda))?$/.exec(localStorage.getItem(monthKey(ctx)) ?? "");
  } catch {
    // No storage: this month.
  }
  const first = m ? parseIso(`${m[1]}-01`) : null;
  const here = first === null || (today >= first && today < addMonths(first, 1));
  return { at: here ? today : first, mode: (m?.[2] as Mode | undefined) ?? "month" };
}
function leave(ctx: RenderCtx, mode: Mode, at: number): void {
  const { y, m } = partsOf(at);
  try {
    localStorage.setItem(monthKey(ctx), `${y}-${String(m + 1).padStart(2, "0")} ${mode}`);
  } catch {
    // No storage.
  }
}

function itemsOf(ctx: RenderCtx, { startId, start, end }: Conf): CalItem[] {
  const endId = String(ctx.view["endDate"] ?? "");
  const startCol = columnOf(ctx, startId), endCol = endId ? columnOf(ctx, endId) : -1;
  const out: CalItem[] = [];
  for (const g of ctx.groups) for (const row of g.rows) {
    const at = dateOf(row.cells[startCol]);
    if (!at) continue;
    const last = endCol >= 0 ? dateOf(row.cells[endCol]) : null;
    const stands = last !== null && last.ms >= at.ms;
    out.push({
      id: `${row.path}\n${startId}`,
      path: row.path,
      title: titleOf(ctx, row),
      key: start ?? startId,
      start: at.ms,
      end: stands ? last.ms : at.ms,
      time: at.time,
      endKey: stands ? end : null,
      endTime: stands && last.time,
      rule: null,
      until: null,
      except: [],
      own: end !== null,
      names: { ...namesFor(start ?? ""), ...(end ? { end } : {}) },
      movable: row.note && start !== null && ctx.host.edits(row.path),
    });
  }
  return out;
}

function hostOf(now: () => Kept): ViewHost {
  const lang = now().ctx.host.locale === "pt-BR" ? "pt-BR" : "en";
  const words = new Words(now().ctx.host.locale, calStrings(lang));
  const text = (ms: number, time: boolean): PropertyValue => ({ kind: "text", value: writeDate(ms, time) });
  const write = async (path: string, edits: NoteEdit[], said: () => string): Promise<boolean> => {
    const { ctx } = now();
    const done = await ctx.host.change(path, edits, said);
    ctx.refresh();
    return done;
  };
  return {
    words,
    lang,
    s: now().ctx.s,
    weekStart: () => (now().ctx.view["weekStartDay"] === "monday" ? 1 : 0),
    hue: () => HUE,
    many: () => false,
    open: (p, aside) => now().ctx.host.open(p, aside),
    create: () => {
      const { ctx, conf } = now();
      if (!conf.start || (ctx.host.readOnly?.() ?? false)) return null;
      return (at) => {
        const time = at.start !== undefined;
        const props: [string, PropertyValue][] = [[conf.start!, text(at.from * DAY + (at.start ?? 0) * 60_000, time)]];
        if (conf.end && (at.to > at.from || at.end !== undefined)) props.push([conf.end, text(at.to * DAY + (at.end ?? 0) * 60_000, at.end !== undefined)]);
        ctx.newNote(props);
      };
    },
    move: ({ item }: Shown, by, more = false) => {
      const moved = movedBy(item, by, !more);
      return write(item.path, moved.edits, () => words.s.moved(item.title, `${words.long(dayAt(moved.start))}${item.time ? `, ${words.hour(moved.start)}` : ""}`));
    },
    resize: (shown, end) => {
      const { item } = shown;
      return write(item.path, resized(item, shown, end), () => words.s.resized(item.title, item.time ? words.hour(item.start) : words.brief(dayAt(item.start)), item.time ? words.hour(end) : words.brief(dayAt(end))));
    },
    menu: ({ item }, x, y) => now().ctx.host.menu(x, y, [
      [words.s.openNote, () => now().ctx.host.open(item.path, false), "note"],
      [words.s.openAside, () => now().ctx.host.open(item.path, true), "split"],
    ]),
    copy: (t) => void now().ctx.host.copy(t),
    status: (t) => now().ctx.host.status(t),
  };
}

export function renderCalendar(ctx: RenderCtx): HTMLElement {
  const startId = typeof ctx.view["startDate"] === "string" ? ctx.view["startDate"] : "";
  if (!startId) return h("p", "base-hint", ctx.s.chooseDate);
  const endId = typeof ctx.view["endDate"] === "string" ? ctx.view["endDate"] : "";
  const conf: Conf = { startId, start: noteKey(startId), end: endId ? noteKey(endId) : null };
  // The same view drawn again keeps where it is; another one starts over.
  const sig = JSON.stringify([ctx.key, ctx.view.name, conf, ctx.host.readOnly?.() ?? false]);
  let kept = ctx.keep.get("calendar") as Kept | undefined;
  if (kept?.sig === sig) kept.ctx = ctx;
  else {
    kept?.destroy();
    const made = { ctx, conf, sig } as Kept;
    made.view = new CalendarView(hostOf(() => made), { fill: false, brief: ctx.embedded, ...left(ctx), keep: (mode, at) => leave(made.ctx, mode, at) });
    made.destroy = () => made.view.destroy();
    ctx.keep.set("calendar", (kept = made));
  }
  kept.view.set(itemsOf(ctx, conf));
  return kept.view.el;
}
