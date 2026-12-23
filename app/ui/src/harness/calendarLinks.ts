// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The harness's calendars of other services (ADR 0127 item 8). There is no
// service: an address answers as the host does by what it says — a page, one
// that was reset, no answer —, or with the calendar below. The real reading
// is the host's (src-tauri `calendar_links.rs`).

import type { CalendarAnswer, CalendarLink, CalendarProblem } from "../bindings";

/** What Google writes, with Outlook's zone in it: a meeting of every week in
 *  Lisbon with one off and one changed, a trip of whole days, a call. */
const FILE = `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Família
BEGIN:VTIMEZONE
TZID:GMT Standard Time
BEGIN:STANDARD
DTSTART:16010101T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010101T010000
TZOFFSETFROM:+0000
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:aula@x
SUMMARY:Aula de violão
LOCATION:Rua das Flores\\, 12
DESCRIPTION:Levar as <b>partituras</b><br>e o afinador
URL:https://escola.example/violao
DTSTART;TZID=GMT Standard Time:20261203T180000
DTEND;TZID=GMT Standard Time:20261203T190000
RRULE:FREQ=WEEKLY;BYDAY=TH
EXDATE;TZID=GMT Standard Time:20261231T180000
END:VEVENT
BEGIN:VEVENT
UID:aula@x
RECURRENCE-ID;TZID=GMT Standard Time:20261224T180000
SUMMARY:Aula de violão (véspera)
DTSTART;TZID=GMT Standard Time:20261223T160000
DTEND;TZID=GMT Standard Time:20261223T170000
END:VEVENT
BEGIN:VEVENT
UID:praia@x
SUMMARY:Praia
DTSTART;VALUE=DATE:20261226
DTEND;VALUE=DATE:20261229
END:VEVENT
END:VCALENDAR
`;

export class CalendarLinks {
  links: CalendarLink[] = [];
  /** What each answers when it is read again. */
  text = FILE;
  problem: CalendarProblem | null = null;

  private answer(link: CalendarLink | null): CalendarAnswer {
    return this.problem ? { link, text: null, problem: this.problem } : { link, text: this.text, problem: null };
  }
  handlers(): Record<string, (a: Record<string, unknown>) => unknown> {
    return {
      calendar_links: (): CalendarLink[] => this.links,
      calendar_link_add: (a): CalendarAnswer => {
        const address = String(a["address"]).trim(), no = (problem: CalendarProblem): CalendarAnswer => ({ link: null, text: null, problem });
        if (!/^(https|webcals?):\/\/\S+/i.test(address)) return no("not_an_address");
        if (address.includes("pagina")) return no("not_a_calendar");
        if (address.includes("trocado")) return no("gone");
        if (this.problem) return no(this.problem);
        const link: CalendarLink = { id: `c${this.links.length + 1}`, name: String(a["name"]).trim() || "Família", host: new URL(address.replace(/^webcals?/i, "https")).host };
        this.links = [...this.links, link];
        return this.answer(link);
      },
      calendar_link_read: (a): CalendarAnswer => this.answer(this.links.find((l) => l.id === a["id"]) ?? null),
      calendar_link_change: (a): null => {
        const name = a["name"] as string | null;
        this.links = name === null ? this.links.filter((l) => l.id !== a["id"]) : this.links.map((l) => (l.id === a["id"] ? { ...l, name } : l));
        return null;
      },
    };
  }
}
