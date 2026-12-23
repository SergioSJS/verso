# ADR 0127 — The calendar: every dated note, events as notes, and sums between dates

- Date: 2026-12-23
- Source: the maintainer, 2026-12-22, during the review round of that day
  (*"dê uma avaliada no calendário, tenho certeza que hoje é uma feature mal
  usada […] às vezes eu quero calcular eventos, ter algo certo no calendário e
  ele é ruim demais […] acho que você consegue trazer mais funcionalidades pra
  ele"*). He asked for the evaluation and for more functions; which ones, and
  how, was the author's, and he accepted it on 2026-12-23 over pictures of the
  month, the week, the agenda, the form and a phone (*"por mim tá aprovado"*).
  Written by Opus 5.6; to be read
  by the other model ([0032](0032-author-and-reviewer-roles.md)).
- Builds on: [0012](0012-files-are-source-of-truth.md),
  [0013](0013-degrades-to-markdown.md),
  [0014](0014-primitives-catalog.md) (the time row),
  [0053](0053-views-bases.md) (the `calendar` layout, the side panel's month),
  [0093](0093-periodic-notes.md) (the periods' notes),
  [0113](0113-one-access-model-for-a-table.md) (who may what),
  [0126](0126-one-look-for-menus-and-floating-boxes.md) (menus and fields).
- Changes: [0053](0053-views-bases.md) item 3 and
  [0093](0093-periodic-notes.md) item 9 — see item 6 below.
- Status in the briefing: `PROPOSED` ("Time as first class: journal and
  periodic notes").

## Context

The calendar was two things that did not know each other. The side panel's
month showed the daily notes alone: a dot on a day that had one, and a click
that made the note of the day clicked, which filled the folder with empty
notes of days somebody had only looked at. The `calendar` layout of a base
showed notes by one date property, inside a `.base` file that had to be made
and set up first. Neither showed an hour, a repeated thing, a week or what
comes next, and neither answered how many days there are between two dates.

What a calendar is asked for, in the maintainer's words, is to *work out*
events and to have something *right* in it.

## Decision

### 1. Every dated note is on the calendar `[DECIDED 2026-12-23]`

A note with a date among its properties is on that day, with nothing to set
up. Each date property is a thing of its own (a session's `date`, a report's
`prazo`), with its colour, and a list of the properties there are turns each
one on or off, on this machine. The ones a tool keeps of the file (`created`,
`modified`, `criado em` …) start off. Periodic notes and templates are left
out: the first are already on their day, the second are of no day.

The notes are asked of the core with the same query a base makes
(`query_base`), so a person on a server sees the notes she may read and no
others, and the window reads no file for it. Dates written in a note's **text**
are never shown: a date in prose is not a promise that something happens then.

### 2. An event is a note `[DECIDED 2026-12-23]`

No store of its own, and no format of its own: the frontmatter says it, any
editor writes it, and deleting Verso loses nothing.

```yaml
date: 2026-12-26T19:30:00
end: 2026-12-26T23:00:00
repeat: weekly
until: 2027-06-30
except:
  - 2027-01-02
```

| Key | Also read as | What it says |
|---|---|---|
| `date` | `start`, `when`, `data`, `início`, `começo`, `quando`; or the one date the note has | when it starts; with no hour, the whole day |
| `end` | `endDate`, `fim`, `término` | when it ends; before the start, it is no end |
| `repeat` | `repete`, `recurrence`, `recorrência` | `daily`, `weekly`, `monthly`, `yearly`, `every 2 weeks`; read in Portuguese too (`semanal`, `a cada 2 semanas`) |
| `until` | `até` | the last day it may come back |
| `except` | `exceto` | the days it does not happen |

A note that has none of the names in the second column keeps its own: what is
written goes under the name the note already uses, and a new one takes the
folder's most used. A note starts once: with a `start` (or `início`) in it, its
`date` is a day like another, and so is every other date. A month's 31st falls on the last day of a shorter month,
and comes back to the 31st in the next one that has it.

These are ordinary properties: Obsidian shows them, and gives them no
meaning, so nothing of its dialect is contradicted (invariant 12).

### 3. Where it is `[DECIDED 2026-12-23]`

- **A tab**, from the ribbon and the palette (*Open the calendar*): the month,
  the week by its hours, or the agenda of what comes; the days picked beside
  it, with what they have and what comes next.
- **The side panel**, the small month over the same lists.
- **A base's `calendar` layout**, the same view over that base's rows, under
  the keys it already had (`startDate`, `endDate`, `weekStartDay`).

Under 620 px of width the days become the small month with the picked day's
list under it, and the week becomes seven days one under another. The order of
the controls is the same at every size.

### 4. What is done in it `[DECIDED 2026-12-23]`

Dragging a thing writes its date (its end goes along, and of a series its last
day and the days it is off, each at its place in it); dragging its lower edge
in the week writes its end; dragging over empty days
or hours picks them, and in the week makes an event with them. A form makes
and edits an event. A repeated one can be called off for one day. Each change
to a note writes the lines of those keys alone, over what is on the disk
([0012](0012-files-are-source-of-truth.md), invariants 8 and 11), and a date
stays written as it was: its quotes, a space or a `T`, its seconds or none, its
zone, the comment after it. The form writes only the fields that were changed
in it. Each change is said with *Undo*, which puts the properties back to the
letter; when something of them was written since, only what the change wrote is
taken back, and only while it still says so — nothing is undone over somebody
else's edit, and that is said. Moving one day of a repeated thing moves them all, and says so.

While something is held by the pointer nothing is drawn anew: a change that
arrives meanwhile (somebody else's, on a server) waits until it is let go.
This holds for a base's cards too, which used to lose the drag.

### 5. Sums between dates `[DECIDED 2026-12-23]`

One field goes to a date and does the sum: `25/12`, `sexta`, `hoje + 45 dias`,
`10 dias úteis antes de 25/12`, `10/01 a 25/01`; in English, `3/4` is the 4th
of March. A day without its year is the next one there is, and after *since*
the last one there was. Picking several days says the same sum. The answer gives the days,
the count with both ends, the weeks, the months and the working days. Working
days are Monday to Friday, **and the field says holidays are not taken away**:
Verso keeps no list of holidays, and does not pretend to. What is not
understood is said, never guessed.

### 6. A click picks the day; it no longer makes a file `[DECIDED 2026-12-23]`

In the side panel a click on a day opened its note **or made it**
([0053](0053-views-bases.md) item 3). It now picks the day, and the list under
the month has *Daily note* or *Create the daily note* as its first line; a
double click, or Enter, opens it at once as before. The week's number, the
month's title and the year keep what [0093](0093-periodic-notes.md) gave them,
and so do ⌘⇧D and its commands.

### 7. Reached by keys and by a reader `[DECIDED 2026-12-23]`

The grid is one stop of Tab: the arrows walk the days, Shift picks several,
Page Up and Page Down turn the month, Enter makes an event. A thing in a list
goes to another day with Alt and the arrows, and the list and the focus go with
it: the keys never pass to the thing that took its place. A day's name says its date and
how many things it has; the grid's drawing itself is hidden from a screen
reader, since the list says the same in order
([0035](0035-cross-cutting-requirements.md)).

### 8. Another service's calendar, read by its secret link `[DECIDED 2026-12-23]`

That it is read, and by a link, is the maintainer's (*"rola de ter algum modo
de syncar o calendário google e outlook?"*, and *"pode ser"* to reading
first). How, below, is the author's, built the same night and not yet seen by
him.

Google, Outlook, iCloud and most others give a calendar an address that
answers it as an iCalendar file (`.ics`, RFC 5545). *What shows › Subscribe to
a calendar…* takes one, and its events stand among the notes'.

- **Only read.** Nothing is sent to the service, and an event of it is not
  dragged, edited or written in the folder. A click says what it has (its
  hours, its place, its text, its link), and from there a note can be made of
  it: an ordinary event of item 2, of that one day, with no tie left to where
  it came from.
- **The address is a password**: whoever has it reads the calendar. It goes to
  the system's keychain ([0019](0019-generative-opt-in-and-keychain.md) item 2,
  [0104](0104-external-cloud-storage-transports-and-quotas.md) item 14) and
  comes out only to be asked: never to the window, the folder, the app's own
  files or the log, which names the service's host alone. Only `https` is
  asked (`webcal` is that), and an answer that sends it to an address in the
  clear is not followed. With no keychain it is kept nowhere, and that is said.
- **The app reads it, never a page or a server** (`Can::CalendarLinks`, which
  the desktop and the phones list). A page of a UniVerso may not ask another
  site for a file, and a server that fetched any address it is given would
  reach its own network's; so in a browser the calendar offers none. A window
  of the app on a server's folder reads them as any other: they are the
  person's, and nobody else at the folder sees them.
- **Of this device, shown by folder.** The list of calendars is the device's;
  each folder shows the ones turned on in it, and one is on where it was added.
  A meeting of work does not turn up in the campaign.
- **Read while it is looked at**: when a calendar comes on screen and what is
  there is older than fifteen minutes, and when the person says *Read again*.
  With none on screen nothing is asked. What was read stays when it cannot be
  read again, and is said to be old; it is not kept past the app's closing.
- **At the hour it is here.** Each moment is worked out in the event's own zone
  (by its name, or by the rules the file carries, which is how Outlook writes
  them) and said in this window's, so a weekly meeting in another country
  changes hour here when that country's clocks change. A series ends, skips and
  moves the days the file says. A rule with a part Verso does not read
  (`BYWEEKNO`, `BYHOUR`…) shows its first time alone, and says so.
- The reading of the file is Verso's own code (`ics.ts`, `rrule.ts`), tested
  against the examples of the RFC and against Google's calendar of Brazilian
  holidays; no dependency was added.

## Discarded alternatives

- **A store of events of its own** (a table in the index, or an `.ics` in the
  folder). It would be a second source of truth beside the notes
  ([0012](0012-files-are-source-of-truth.md)), and an event could then hold no
  text, no link and no access rule without copying what a note already has.
- **Dates found in the text of notes.** Read and left out: a diary full of
  past dates would fill the calendar with things nobody planned.

## Open

1. `[OPEN]` A reminder before an event. Notifications exist
   ([0084](0084-notifications-in-the-window.md)); when one is due, and on which of a
   person's devices, has not been decided.
2. Google Calendar and Outlook (the maintainer, 2026-12-23: *"rola de ter algum
   modo de syncar o calendário google e outlook?"*). Three ways were put to
   him. **Reading by link came first**, and is item 8. The other two stay
   `[OPEN]`:
   - **Published by a UniVerso:** an `.ics` address of the folder's events,
     that Google and Outlook subscribe to. The server has to be reachable from
     the internet, and they read it again when they choose.
   - **Both ways**, by each one's API: a sign-in with each, an application
     registered with each, conflicts, and the repeats translated.
   Bringing in and sending out a single `.ics` file belongs here too.
3. `[OPEN]` A calendar of an invented world, with its own months and weeks.
4. `[OPEN]` Dates of tasks (`- [ ]`), which [0093](0093-periodic-notes.md) and
   this ADR both leave alone.

## Consequences

- New code in `app/ui/src/calendar/`: `days`, `calc`, `repeat`, `model` and
  `write` are pure and tested by themselves
  (`app/ui/test/calendar.test.mjs`); the drawing is tested in
  `app/ui/e2e/calendar.spec.mjs`. No new dependency. Items 1 to 7 need no
  command of their own; item 8 has four (`calendar_links`,
  `calendar_link_add`, `calendar_link_read`, `calendar_link_change`), the
  app's alone and refused to a paired phone.
- What a base's calendar and the window's calendar can do comes from the same
  view: a function given to one is the other's too.
- The rule of repetition is Verso's own words, not an `RRULE`: exporting to
  `.ics` (item 2 above) has to translate it, which these few rules allow.
