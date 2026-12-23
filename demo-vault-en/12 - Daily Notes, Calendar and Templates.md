---
title: Daily Notes, Calendar and Templates
date: 2026-10-14
tags:
  - daily
  - calendar
  - templates
  - productivity
status: active
---

# Daily Notes, Calendar and Templates

One note per day — and per week, per month, per quarter and per year —, a calendar with everything that has a date, and templates that fill in new notes.

---

## 📅 Today's Note

- **`⌘⇧D`**, the **Today's note** button in the left ribbon, or **Today's note** in the command palette (`⌘⇧P`).
- The note is named `YYYY-MM-DD.md` and lives in the **Daily** folder — the default in **Settings › Periodic notes**.
- If the day's note does not exist yet, Verso creates it from the template with the same name as the folder, or the one called **Daily** — here, [[Templates/Daily|Templates/Daily]] — and puts the cursor at the end. Another template is chosen in **Settings › Periodic notes**.

Notes in this vault: [[Daily/2026-09-24|September 24]] and [[Daily/2026-09-25|September 25]].

---

## 📆 The Week, the Month, the Quarter and the Year

Besides the day, each period has its own note, in the same **Daily** folder:

| Period | Command in the palette (`⌘⇧P`) | Note name on 10/14/2026 |
|---|---|---|
| Week | **This week's note** | `2026-W42.md` |
| Month | **This month's note** | `2026-10.md` |
| Quarter | **This quarter's note** | `2026-Q4.md` |
| Year | **This year's note** | `2026.md` |

- The week and the month come turned on; the quarter and the year are turned on in **Settings › Periodic notes**.
- The week's note is born from the [[Templates/Weekly|Weekly]] template: `{{date}}` becomes the first day of the week, `{{date+6d:DD/MM}}` the last, and `{{sunday:DD/MM}}` … `{{saturday:DD/MM}}` each day of it by name. See [[Daily/2026-W39|week 39]] of this vault.
- In a periodic note, **Previous periodic note** and **Next periodic note** (in the palette and in the tab's menu) jump to the neighbour that exists, skipping the weeks without a note.
- None of these commands has a shortcut: give one in **Settings › Hotkeys**. `⌘⇧D` is still the one for the day.
- The formats are Moment.js's, as in Obsidian: `gggg-[W]ww` counts the week starting on Sunday (the day the week starts on is a setting of the folder), `GGGG-[W]WW` is the ISO week. A `/` in the format creates folders.
- These settings live in the folder itself (`.verso/settings.json`): whoever opens the folder, on another computer or on the server, finds the same notes. If the folder has Obsidian's daily-note settings, Settings offers **Use Obsidian's settings**.

---

## 🗓️ The Calendar

Every note with a **date among its properties** is on the calendar, on its day, with nothing to set up. Dates written in the middle of the text are left out.

There are two ways to open it:

- **In a tab**: the **Open the calendar** button in the left ribbon, or the same name in the palette (`⌘⇧P`). At the top you choose **Month**, **Week** (by the hours) or **Agenda** (what comes next).
- **In the right panel** (`⌘⌥→`), in the **Calendar** tab: the small month, with the day's list under it. The button at the top opens the big one in a tab.

Go back to **September 2026** with the **‹** arrow: this vault's three projects are on their days.

### Picking a day

- A click **picks** the day and shows what it has. The daily note is only made when you ask: **Create the day's note**, in the list, or a double click on the day in the right panel.
- Drag over several days to pick them all: the list shows what is in them and how many days they are.
- **Coming up** shows what is next, with how many days are left.
- **What shows** turns each date property (`deadline`, `date`…) on and off. The ones a tool keeps, such as `created` and `modified`, start off.

### Making an event

1. Click **New event**, the **+** of a day, or, in the **Week**, drag over the hours.
2. Give it a name. The hour is optional: without one, the event takes the whole day.
3. Under **Repeats**, choose every week, every 2 weeks, every month, every year… and, if you want, **Until** when.

An event **is a note**: open it and write whatever you need in it. What the calendar reads are the properties, which you can also write by hand:

```yaml
date: 2026-12-26T19:30:00
end: 2026-12-26T23:00:00
repeat: weekly
until: 2027-06-30
except:
  - 2027-01-02
```

- `start` works too, and `repeat` takes `daily`, `monthly`, `yearly` or `every 2 weeks`.
- `except` holds the days it does not happen.

### Changing an event

- **Drag** it to another day or, in the **Week**, to another hour: the date changes in the note. **Undo** shows at the bottom for a few seconds.
- In the **Week**, pull its lower edge to make it end later.
- The **⋯** (or a right click) opens the note, edits the event and, on one that repeats, **Not on…** takes that day alone away. Dragging one that repeats moves them all, and Verso says so.

### Sums with dates

In the field **Go to a date, or work one out**, write and press `Enter`:

| You write | Verso answers |
|---|---|
| `12/25` or `friday` | which day it is, and how long until then |
| `today + 45 days` | the date |
| `10 business days before 12/25` | the date, counting Monday to Friday |
| `1/10 to 1/25` | how many days, weeks and weekdays there are between them |

Holidays are **not** taken out of the weekdays.

### The periods' notes

- A line under the number marks the days that have a note in the **Daily** folder; in the right panel, the dots are the events.
- The **Wk** column numbers the weeks: a click opens that week's note, or creates it. Go back to September 2026 and see week 39 marked.
- The month's name, at the top, opens the month's note; the year, the year's (when turned on).
- **Today** goes back to today.

### Subscribing to a Google, Outlook or other calendar

Verso shows another calendar's events beside your notes. It **only reads**: nothing you do here changes the calendar over there.

1. In the calendar's side column, under **From other calendars**, click **Subscribe to a calendar…**.
2. Paste its **secret address**, which ends in `.ics`. **Where is that address?** shows the way in Google, Outlook and iCloud.
3. Give it a name, if you want another one, and click **Subscribe**.

Events from outside have their calendar's **colour** and cannot be dragged. A click on one shows its time, its place and its link; **Make a note of it…** makes a note with the same date, which is yours from then on. The calendar is read again by itself while it is open; its **⋯** has **Read again**, **Rename…** and **Stop reading…**.

- The address is a **password**: whoever has it reads the whole calendar. Verso keeps it in this device's keychain, never in the folder; so subscribe again on each device.
- The box beside its name says whether it shows **in this folder**: the work one can stay out of the RPG vault.
- A public **holidays** calendar is subscribed to in the same way.
- It works in the app, on a computer and on a phone; not in a folder opened in the browser.

### By keyboard

The arrows walk the days, with `Shift` they pick several, `Page Up` and `Page Down` change the month and `Enter` makes an event (in the right panel, it opens the day's note). On an event in the list, `Alt` with the arrows takes it to another day. In the panel, `←` on the first day of a week reaches its number.

---

## 📋 Templates

A template is any note in the **Templates** folder (**Settings › Files and links › Templates folder**). The ones in this vault:

- [[Templates/Daily|Daily]]: the model for daily notes — focus, tasks, ideas and reflection.
- [[Templates/Weekly|Weekly]]: the model for the week's notes — goals, the seven days and the review.
- [[Templates/Meeting Note|Meeting Note]]: agenda, attendees, decisions and next steps.
- [[Templates/New Project|New Project]]: project properties, scope and schedule.

When used, a template swaps `{{date}}` for today's date (`YYYY-MM-DD`), `{{time}}` for the time (`HH:mm`) and `{{title}}` for the note's name; `{{date:DD/MM/YYYY}}` and `{{time:HH[h]mm}}` write the date and the time in a Moment.js format, as in Obsidian.

### Start a new note from a template

A new note (`⌘N`, or **New note** in the tree) shows **Start with** right below the title: **Blank** and each template in the folder. Click one — or get there with `Tab`, move with the arrows and press `Enter` — and the template's text becomes the note's. **Blank**, `Esc` or starting to type puts the list away. In a folder whose note defines `items_template`, the new note is born from that template.

### Insert a template into a note

1. On an empty line, type `/` and choose **Insert template…** (or use **Insert template…** in the palette, or the button in the left ribbon).
2. Choose the template: the text goes in where the cursor is.

### Turn a note into a template

In the palette (`⌘⇧P`), **Save this note as a template** copies the open note to the **Templates** folder.

---

Previous: [[11 - Organizing with Stickers, Covers and Pages]] · Next: [[13 - Typed Notes]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
