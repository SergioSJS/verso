// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An event as a form: its name, when it starts and ends, whether it comes
// back, and the folder a new one goes in. What it answers is written as the
// note's properties (write.ts); every way out but the yes button is a no.

import { inTurn } from "../dialog";
import { h } from "../dom";
import { focusOnOpen } from "../screen/openFocus";
import { isoOf, parseIso } from "./days";
import { type Rule, writeRule, parseRule } from "./repeat";
import { type Draft, endsFirst, hourText, minutesOf } from "./write";
import type { Words } from "./words";

const RULES = ["daily", "weekly", "every 2 weeks", "monthly", "yearly"];
let made = 0;

export type FormOptions = {
  words: Words;
  /** A thing that is there: its name and folder are the note's own. `lasts`:
   *  it may have an end and come back. */
  editing: { lasts: boolean } | null;
  folders: string[];
  /** What is wrong with a name or a folder, or nothing. */
  wrong(d: Draft): string | null;
};

export function askEvent(d: Draft, o: FormOptions): Promise<Draft | null> {
  return inTurn(() => new Promise<Draft | null>((resolve) => {
    const { s } = o.words;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = `cal-form-${++made}`;
    const shade = h("div", "confirm");
    const box = h("form", "confirm-box cal-form");
    box.noValidate = true;
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = h("h2", "", o.editing ? s.editEvent : s.newEvent);
    title.id = id;
    box.setAttribute("aria-labelledby", id);

    const field = (type: string, value: string, label: string): HTMLInputElement => {
      const i = h("input");
      i.type = type;
      i.value = value;
      i.setAttribute("aria-label", label);
      return i;
    };
    /** A day or an hour, saying which while it is empty (a phone does not). */
    const part = (i: HTMLInputElement): HTMLElement => {
      const w = h("span", `cal-form-in${i.type === "time" ? " hour" : ""}`);
      w.dataset["hint"] = i.type === "time" ? s.hintHour : s.hintDay;
      w.append(i);
      return w;
    };
    const line = (label: string, ...fields: HTMLElement[]): HTMLElement => {
      const r = h("div", "cal-form-line");
      const box = h("div", "cal-form-fields");
      box.append(...fields);
      r.append(h("span", "cal-form-label", label), box);
      return r;
    };
    const name = field("text", d.name, s.name);
    name.autocomplete = "off";
    const day = field("date", isoOf(d.day), s.startDay), at = field("time", hourText(d.at), s.startHour);
    const endDay = field("date", d.endDay === null ? "" : isoOf(d.endDay), s.endDay), endAt = field("time", hourText(d.endAt), s.endHour);
    at.title = s.hourHint;
    const repeat = h("select");
    repeat.setAttribute("aria-label", s.repeats);
    const now = d.rule ? writeRule(d.rule) : "";
    for (const r of ["", ...RULES, ...(now && !RULES.includes(now) ? [now] : [])]) {
      const op = h("option", "", r === "" ? s.never : o.words.rule(parseRule(r)!));
      op.value = r;
      repeat.append(op);
    }
    repeat.value = now;
    const until = field("date", d.until === null ? "" : isoOf(d.until), s.until);
    until.title = s.untilHint;
    const untilLine = line(s.until, part(until), h("span", "cal-form-hint", s.untilHint));
    const folder = field("text", d.folder, s.folder);
    folder.autocomplete = "off";
    folder.placeholder = s.folderTop;
    const known = h("datalist");
    known.id = `${id}-folders`;
    known.append(...o.folders.map((f) => { const op = h("option"); op.value = f; return op; }));
    folder.setAttribute("list", known.id);
    const wrong = h("p", "cal-form-wrong");
    wrong.setAttribute("role", "alert");
    wrong.hidden = true;

    const lasts = o.editing?.lasts ?? true;
    const no = h("button", "ghost", s.cancel);
    no.type = "button";
    const yes = h("button", "save", o.editing ? s.save : s.create);
    yes.type = "submit";
    const actions = h("div", "confirm-actions");
    actions.append(no, yes);
    box.append(
      title,
      ...(o.editing ? [h("p", "cal-form-of", d.name)] : [line(s.name, name)]),
      line(s.starts, part(day), part(at)),
      ...(lasts ? [line(s.ends, part(endDay), part(endAt)), line(s.repeats, repeat), untilLine] : []),
      ...(o.editing ? [] : [line(s.folder, folder, known)]),
      wrong,
      actions,
    );
    shade.append(box);

    const read = (): Draft | null => {
      const from = parseIso(day.value);
      if (from === null) return null;
      const rule: Rule | null = repeat.value ? parseRule(repeat.value) : null;
      return { name: name.value.trim(), folder: folder.value.trim().replace(/^\/+|\/+$/g, ""), day: from, at: minutesOf(at.value), endDay: parseIso(endDay.value), endAt: minutesOf(endAt.value), rule, until: rule ? parseIso(until.value) : null };
    };
    const refuse = (text: string, where: HTMLElement): void => {
      wrong.textContent = text;
      wrong.hidden = false;
      where.focus();
    };
    const paint = (): void => {
      untilLine.hidden = repeat.value === "";
      endDay.min = day.value;
      for (const w of box.querySelectorAll<HTMLElement>(".cal-form-in")) w.classList.toggle("blank", w.querySelector("input")!.value === "");
      wrong.hidden = true;
    };
    let was = parseIso(day.value);
    day.addEventListener("change", () => {
      // Its last day goes along, as when it is dragged.
      const from = parseIso(day.value), last = parseIso(endDay.value);
      if (from !== null && was !== null && last !== null) endDay.value = isoOf(last + from - was);
      was = from ?? was;
    });
    box.addEventListener("input", paint);
    box.addEventListener("change", paint);
    paint();

    let done = false;
    const finish = (value: Draft | null): void => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus, true);
      shade.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
      resolve(value);
    };
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      // An hour half typed is no hour to the page: said, not left out.
      const half = [day, at, endDay, endAt, until].find((i) => i.validity.badInput && i.getClientRects().length > 0);
      if (half) return refuse(s.halfDate, half);
      const v = read();
      if (!v) return refuse(s.noDay, day);
      if (!o.editing && v.name === "") return refuse(s.noName, name);
      if (v.endAt !== null && v.at === null) return refuse(s.noEndHour, at);
      if (endsFirst(v)) return refuse(s.endFirst, endDay);
      const why = o.editing ? null : o.wrong(v);
      if (why) return refuse(why, name);
      finish(v);
    });
    no.addEventListener("click", () => finish(null));
    shade.addEventListener("mousedown", (e) => {
      if (e.target !== shade) return;
      e.preventDefault();
      finish(null);
    });
    // While it is open no key reaches the app behind it; Tab stays in it.
    const onKey = (e: KeyboardEvent): void => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        finish(null);
      } else if (e.key === "Tab") {
        const all = [...box.querySelectorAll<HTMLElement>("input, select, button")].filter((x) => x.getClientRects().length > 0);
        const first = all[0], last = all[all.length - 1];
        // A date's own parts are walked by the browser: only the ends turn.
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    const onFocus = (e: FocusEvent): void => {
      if (!box.contains(e.target as Node)) focusOnOpen(o.editing ? day : name);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus, true);
    document.body.append(shade);
    focusOnOpen(o.editing ? day : name, { select: !o.editing });
  }));
}
