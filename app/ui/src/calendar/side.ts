// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What stands beside the days, or under them: a field that goes to a date or
// works one out, what the picked days have, what comes up, and which date
// properties show. The same parts in the same order in the side panel, in the
// calendar's tab and under a base's calendar.

import { h } from "../dom";
import { icon } from "../icons";
import { type Answer, calc } from "./calc";
import { DAY, partsOf, weekFirst } from "./days";
import type { LinkShown } from "./linked";
import { type CalItem, onDay, type Shown, shownIn } from "./model";
import { type CalHost, heading, moveKey, redraw, row, type Stepped, tint, weekNumber } from "./parts";

export type KeyShown = { key: string; notes: number; on: boolean };
export type SideHost = CalHost & {
  lang: "pt-BR" | "en";
  copy(text: string): void;
  /** The date properties there are, and turning one on or off; absent in a
   *  base, whose calendar is of one. */
  keys?: { list(): KeyShown[]; toggle(key: string, on: boolean): void };
  /** The calendars of other services (linked.ts); absent where there can be
   *  none: a base, a page of a server's. */
  links?: { may(): boolean; list(): LinkShown[]; toggle(id: string, on: boolean): void; add(): void; menu(l: LinkShown, x: number, y: number): void };
  /** What was done, said in the status line. */
  status(text: string): void;
  /** The last reading was not answered: what shows is from before. */
  failed?: () => boolean;
};
export type SideActs = { pick(from: number, to: number): void };
/** How far ahead "coming up" looks, and how much of it is said. */
const AHEAD = 90;
const NEXT = 6;
/** How many things the picked days say, and with each "more". */
const ROWS = 60;
/** How long after the last key a text that is no date is said to be none. */
const PAUSE = 700;

export class CalendarSide {
  readonly el = h("div", "cal-side");
  private readonly form = h("form", "cal-calc");
  private readonly field = h("input", "cal-calc-field");
  private readonly answer = h("div", "cal-answer");
  private readonly wrong = h("p", "cal-wrong");
  private readonly picked = h("section", "cal-picked");
  private readonly next = h("section", "cal-next");
  private readonly shown = h("details", "cal-shown");
  private pause = 0;
  private today = 0;
  /** The days the list is of, and how much of it is said. */
  private of = { from: 0, to: 0 };
  private most = ROWS;
  private drawn: readonly CalItem[] = [];
  /** A thing the keys took to another day: the list goes there with it, and
   *  the keys stay its own until it is read back. */
  private follow: Shown | null = null;
  private drawing = false;
  /** `brief`: what the picked days have, alone. */
  constructor(private readonly host: SideHost, private readonly brief: boolean, private readonly acts: SideActs) {
    const { s } = host.words;
    this.field.type = "text";
    this.field.autocomplete = "off";
    this.field.spellcheck = false;
    this.field.placeholder = s.calcHint;
    const label = h("label", "cal-calc-label");
    label.append(h("span", "", s.calc), this.field);
    const go = h("button", "ghost iconic");
    go.type = "submit";
    go.append(icon("search"));
    go.title = s.calc;
    go.setAttribute("aria-label", s.calc);
    this.form.append(label, go);
    this.answer.setAttribute("role", "status");
    this.field.addEventListener("input", () => this.read());
    this.field.addEventListener("keydown", (e) => {
      // The field's keys are its own, not the window's.
      e.stopPropagation();
      if (e.key !== "Escape" || this.field.value === "") return;
      e.preventDefault();
      this.field.value = "";
      this.read();
    });
    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const a = this.asked();
      if (!a) return this.read(true);
      if (a.kind === "day") this.acts.pick(a.day, a.day);
      else this.acts.pick(a.from, a.to);
    });
    this.wrong.setAttribute("role", "status");
    this.wrong.hidden = true;
    this.picked.addEventListener("cal-stepped", (e) => {
      const { shown, days } = (e as CustomEvent<Stepped>).detail;
      if (this.of.from !== this.of.to) return;
      this.follow = shown;
      this.acts.pick(this.of.from + days, this.of.from + days);
    });
    this.picked.addEventListener("keydown", (e) => {
      const by = moveKey(e);
      if (e.target !== this.picked || by === 0 || !this.follow) return;
      e.preventDefault();
      const shown = this.follow;
      void host.move(shown, by * DAY, true).then((done) => { if (done) this.picked.dispatchEvent(new CustomEvent<Stepped>("cal-stepped", { detail: { shown, days: by } })); });
    });
    this.picked.addEventListener("focusout", () => { if (!this.drawing) this.follow = null; });
    this.el.append(...(brief ? [this.picked] : [this.form, this.answer, this.wrong, this.picked, this.next, this.shown]));
  }
  focusField(): void { this.field.focus(); this.field.select(); }

  private asked(): Answer | null { return calc(this.field.value, { today: this.today, lang: this.host.lang }); }
  /** Answered as it is typed; what is not understood is said once the typing
   *  stops, or at once when asked with Enter. */
  private read(now = false): void {
    window.clearTimeout(this.pause);
    const { words: w } = this.host, a = this.asked();
    if (a) return this.answer.replaceChildren(...this.said(a));
    this.answer.replaceChildren();
    if (this.field.value.trim() === "") return;
    const no = (): void => this.answer.replaceChildren(h("p", "cal-calc-no", w.s.calcNo));
    if (now) no();
    else this.pause = window.setTimeout(no, PAUSE);
  }
  /** An answer: what it is, what else can be said of it, and its copy. */
  private said(a: Answer): HTMLElement[] {
    const { words: w } = this.host;
    const { line, more } = w.answer(a, this.today, (day) => weekNumber(this.host, weekFirst(day, this.host.weekStart())));
    const copy = h("button", "ghost iconic");
    copy.type = "button";
    copy.append(icon("copy"));
    copy.title = w.s.copy;
    copy.setAttribute("aria-label", `${w.s.copy}: ${line}`);
    copy.addEventListener("click", () => { this.host.copy(line); this.host.status(w.s.copied(line)); });
    const head = h("div", "cal-answer-head");
    head.append(h("strong", "", line), copy);
    const list = h("p", "cal-answer-more", more.join(" · "));
    const counts = more.some((m) => m === w.s.workdays(Number(/^\d+/.exec(m)?.[0] ?? -1)));
    return [head, list, ...(counts ? [h("p", "cal-answer-hint", w.s.workdaysHint)] : [])];
  }

  draw(items: readonly CalItem[], from: number, to: number, today: number): void {
    this.today = today;
    if (this.field.value !== "") this.read();
    const first = Math.min(from, to), last = Math.max(from, to);
    if (first !== this.of.from || last !== this.of.to) this.most = ROWS;
    this.of = { from: first, to: last };
    this.drawn = items;
    this.wrong.hidden = !(this.host.failed?.() ?? false);
    this.wrong.textContent = this.wrong.hidden ? "" : this.host.words.s.failed;
    this.drawPicked(items, first, last);
    if (this.brief) return;
    this.drawNext(items, first, last);
    this.drawKeys();
  }

  private drawPicked(items: readonly CalItem[], from: number, to: number): void {
    const { host, today } = this, { words: w } = host, { s } = w;
    const head = h("header", "cal-side-head");
    const one = from === to;
    const title = heading(3, "cal-head", one ? w.short(from, partsOf(today).y) : w.span(from, to));
    head.append(title);
    if (one) head.append(h("span", "cal-side-rel", s.rel(from - today)));
    const may = host.create();
    if (may) {
      const plus = h("button", "ghost iconic cal-new-here");
      plus.type = "button";
      plus.append(icon("plus"));
      plus.title = s.newOn(one ? w.long(from) : w.span(from, to));
      plus.setAttribute("aria-label", plus.title);
      plus.addEventListener("click", () => may({ from, to }));
      head.append(plus);
    }
    const list = h("ul", "cal-list");
    const some = shownIn(items, from, to, this.most + 1), many = host.many();
    const shown = (one ? onDay(some, from) : some).slice(0, this.most);
    if (one && host.daily?.on() && (host.daily.has(from) || host.daily.may())) {
      const has = host.daily.has(from);
      const li = h("li", "cal-row cal-row-daily");
      const b = h("button", "cal-row-main");
      b.type = "button";
      b.append(icon(has ? "note" : "calendarDay"), h("span", "cal-row-title", has ? s.dailyOpen : s.dailyMake));
      b.addEventListener("click", () => host.daily!.open(from));
      li.append(b);
      list.append(li);
    }
    list.append(...shown.map((x) => row(x, host, today, one ? from : null, many)));
    // The sum of the picked days, unless it is the field's own answer.
    const asked = this.asked();
    const extra: HTMLElement[] = one || (asked?.kind === "span" && Math.min(asked.from, asked.to) === from && Math.max(asked.from, asked.to) === to) ? [] : [h("div", "cal-answer")];
    extra[0]?.append(...this.said({ kind: "span", from, to }));
    if (shown.length === 0) list.append(h("li", "cal-none", one ? s.nothing : s.nothingRange));
    if (some.length > this.most) {
      const li = h("li"), more = h("button", "ghost cal-later", s.showMore);
      more.type = "button";
      more.addEventListener("click", () => { this.most += ROWS; this.drawPicked(this.drawn, from, to); });
      li.append(more);
      list.append(li);
    }
    this.drawing = true;
    if (redraw(this.picked, () => this.picked.replaceChildren(head, ...extra, list), this.follow?.item.id ?? null)) this.follow = null;
    this.drawing = false;
    this.picked.setAttribute("aria-label", title.textContent ?? "");
    this.picked.classList.toggle("one", one);
  }

  private drawNext(items: readonly CalItem[], from: number, to: number): void {
    const { host, today } = this, { s } = host.words;
    // Each thing once — a session of every week does not fill the list —, and
    // none that the picked days say above.
    const seen = new Set<string>();
    const many = host.many();
    const list = shownIn(items, today, today + AHEAD).filter((x) => x.first >= today && (x.first > to || x.last < from) && !seen.has(x.item.id) && seen.add(x.item.id)).slice(0, NEXT);
    this.next.hidden = list.length === 0;
    const ul = h("ul", "cal-list");
    ul.append(...list.map((x) => row(x, host, today, null, many)));
    redraw(this.next, () => this.next.replaceChildren(heading(3, "cal-head", s.upcoming), ul));
    this.next.setAttribute("aria-label", s.upcoming);
  }

  private drawKeys(): void {
    const { host } = this, { s } = host.words;
    const keys = host.keys?.list() ?? [];
    const more = host.links?.may() ?? false, links = more ? host.links!.list() : [];
    this.shown.hidden = keys.length === 0 && !more;
    if (this.shown.hidden) return;
    const sum = h("summary", "", s.shown);
    sum.title = s.shownHint;
    const ul = h("ul", "cal-keys");
    for (const k of keys) {
      const li = h("li");
      tint(li, host.hue(k.key));
      const label = h("label");
      const box = h("input");
      box.type = "checkbox";
      box.checked = k.on;
      box.addEventListener("change", () => host.keys!.toggle(k.key, box.checked));
      label.append(box, h("span", "cal-key-dot"), h("span", "cal-key-name", k.key), h("span", "cal-key-count", String(k.notes)));
      li.append(label);
      ul.append(li);
    }
    const reached = (): HTMLElement[] => [...this.shown.querySelectorAll<HTMLElement>("input, button")];
    const at = reached().indexOf(document.activeElement as HTMLElement);
    this.shown.replaceChildren(sum, ul, ...(more ? this.others(links) : []));
    if (at >= 0) reached()[at]?.focus();
  }
  /** The other calendars, each turned on or off in this folder, and one more. */
  private others(links: LinkShown[]): HTMLElement[] {
    const { host } = this, { s } = host.words;
    const ul = h("ul", "cal-keys cal-links");
    ul.setAttribute("aria-label", s.links);
    for (const l of links) {
      const li = h("li");
      tint(li, host.hue(l.key));
      const label = h("label");
      const box = h("input");
      box.type = "checkbox";
      box.checked = l.on;
      box.addEventListener("change", () => host.links!.toggle(l.link.id, box.checked));
      label.append(box, h("span", "cal-key-dot"), h("span", "cal-key-name", l.link.name));
      label.title = l.link.host;
      const dots = h("button", "cal-row-menu ghost iconic");
      dots.type = "button";
      dots.append(icon("more"));
      dots.title = s.linkMenuOf(l.link.name);
      dots.setAttribute("aria-label", dots.title);
      dots.setAttribute("aria-haspopup", "menu");
      dots.addEventListener("click", () => { const r = dots.getBoundingClientRect(); host.links!.menu(l, r.left, r.bottom + 2); });
      li.append(label, dots);
      if (l.on && (l.reading || l.problem)) {
        const why = h("p", `cal-link-state${l.problem && !l.reading ? " wrong" : ""}`, l.reading ? s.linkReading : s.linkWrong[l.problem!]);
        why.setAttribute("role", "status");
        li.append(why);
      }
      ul.append(li);
    }
    const add = h("button", "ghost cal-link-add");
    add.type = "button";
    add.append(icon("plus"), h("span", "", s.linkAddMore));
    add.addEventListener("click", () => host.links!.add());
    return [...(links.length > 0 ? [heading(3, "cal-head cal-links-head", s.links), ul] : []), add];
  }
}
