// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What is asked and said of another service's calendar (linked.ts): the box
// that takes its address, and the one an event of it opens, since it has no
// note. From there it can be given one.

import type { CalendarProblem } from "../bindings";
import { h } from "../dom";
import { boxAnswers, boxLine, openBox } from "./box";
import { addLink } from "./linked";
import type { Shown } from "./model";
import { hoursOf } from "./parts";
import type { Words } from "./words";

export const problemText = (w: Words, p: CalendarProblem): string => w.s.linkWrong[p];

/** Asks for an address until it is one that reads, or no. The name it got. */
export function askLink(w: Words): Promise<string | null> {
  const { s } = w;
  return openBox<string>(s.linkAdd, ({ el, refuse, finish }) => {
    const field = (type: string, label: string, hint: string): HTMLInputElement => {
      const i = h("input");
      i.type = type;
      i.placeholder = hint;
      i.setAttribute("aria-label", label);
      i.autocomplete = "off";
      i.spellcheck = false;
      return i;
    };
    // Not `url`: a page of its own keyboard, and `webcal:` is refused.
    const address = field("text", s.linkAddress, "https://…/basic.ics");
    address.inputMode = "url";
    address.autocapitalize = "off";
    const name = field("text", s.name, s.linkNameHint);
    const where = h("details", "cal-link-where");
    where.append(h("summary", "", s.linkWhere));
    const steps = h("dl");
    for (const [who, how] of s.linkSteps) steps.append(h("dt", "", who), h("dd", "", how));
    where.append(steps);
    const answers = boxAnswers(s.cancel, s.linkYes, () => finish(null));
    el.append(h("p", "cal-form-hint", s.linkHint), boxLine(s.linkAddress, address), boxLine(s.name, name), where, answers.row);
    let asking = false;
    return {
      first: address,
      yes: () => {
        if (asking) return;
        if (address.value.trim() === "") return refuse(s.linkWrong.not_an_address, address);
        asking = true;
        const yes = answers.yes!;
        yes.disabled = true;
        yes.textContent = s.linkReading;
        void addLink(address.value, name.value).then((got) => {
          asking = false;
          yes.disabled = false;
          yes.textContent = s.linkYes;
          if (typeof got === "string") refuse(s.linkWrong[got], address);
          else finish(got.name);
        });
      },
    };
  });
}

/** When it is, as it is said over a list: the day, or its first and last. */
function whenOf(x: Shown, w: Words): string {
  const hours = hoursOf(x, w);
  return x.last > x.first ? `${w.s.fromTo(w.long(x.first), w.long(x.last))}${hours ? ` · ${hours}` : ""}` : `${w.full(x.first)}${hours ? ` · ${hours}` : ""}`;
}

/** What an event of another calendar says. True when a note of it is asked
 *  for. */
export function showLinked(x: Shown, w: Words, mayNote: boolean): Promise<boolean | null> {
  const { s } = w, of = x.item.linked!;
  return openBox<boolean>(x.item.title || s.untitled, ({ el, finish }) => {
    const answers = boxAnswers(s.close, mayNote ? s.linkNote : null, () => finish(null));
    const said = (label: string, text: string): HTMLElement => boxLine(label, h("p", "cal-link-said", text));
    el.classList.add("cal-link-box");
    el.append(h("p", "cal-link-when", whenOf(x, w)));
    if (x.item.rule) el.append(said(s.repeats, w.rule(x.item.rule)));
    if (of.odd) el.append(h("p", "cal-form-hint", s.linkOdd));
    if (of.place) el.append(said(s.linkPlace, of.place));
    if (of.url) {
      const a = h("a", "cal-link-said", of.url);
      // The window sends a page's address to the browser (main.ts).
      a.href = of.url;
      el.append(boxLine(s.linkUrl, a));
    }
    if (of.text) el.append(h("p", "cal-link-text", of.text));
    el.append(said(s.linkOf, of.calendar), answers.row);
    return { first: answers.no, yes: () => finish(true) };
  });
}
