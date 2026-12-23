// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another service's calendar read (src/calendar/ics.ts, rrule.ts; ADR 0127
// item 8): lines and signs, zones, whole days, and what comes back. The
// rules are the examples of RFC 5545 (3.8.5.3), where there is one.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

process.env.TZ = "America/Sao_Paulo";
const load = async (name) => {
  const outfile = `test/.bundles/calendar-ics-${name}.test-bundle.mjs`;
  await esbuild.build({ entryPoints: [`src/calendar/${name}.ts`], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
  return import(`./.bundles/calendar-ics-${name}.test-bundle.mjs`);
};
const { parseIso, isoOf, DAY } = await load("days");
const { readIcs, wordsOf } = await load("ics");
const { parseRecur, recurDays } = await load("rrule");

const file = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR", ""].join("\r\n");
const event = (...lines) => ["BEGIN:VEVENT", "UID:a@x", "SUMMARY:Reunião", ...lines, "END:VEVENT"].join("\r\n");
/** "2026-12-22 09:30", as the wall says it. */
const at = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
const times = (e, from, to, most = Infinity) => e.times(parseIso(from), parseIso(to), most).map((t) => at(t.start));

test("an event: its words with their signs, a long line put together, an alarm's own words left out", () => {
  const [e, ...rest] = readIcs(file(["BEGIN:VEVENT", "UID:1", "DTSTART;TZID=\"America/Sao_Paulo\":20261222T093000", "DTEND;TZID=America/Sao_Paulo:20261222T103000",
    "SUMMARY:Dentista\\, com a Dra. Li", " ma", "LOCATION:Rua A\\; 10", "DESCRIPTION:Levar:\\n- exame\\\\novo", "URL;VALUE=URI:https://x.example/a?b=1:2",
    "BEGIN:VALARM", "DESCRIPTION:Lembrete", "TRIGGER:-PT10M", "END:VALARM", "STATUS:CONFIRMED", "END:VEVENT"].join("\r\n")));
  assert.equal(rest.length, 0);
  assert.equal(e.title, "Dentista, com a Dra. Lima");
  assert.equal(e.place, "Rua A; 10");
  assert.equal(e.text, "Levar:\n- exame\\novo");
  assert.equal(e.url, "https://x.example/a?b=1:2");
  assert.deepEqual([at(e.start), at(e.end), e.time, e.endTime], ["2026-12-22 09:30", "2026-12-22 10:30", true, true]);
  assert.equal(e.times, null);
});

test("a moment is said on this window's wall: from the world's clock, from a zone, and one of no zone as it is", () => {
  const when = (line, ...more) => at(readIcs(file(event(line, ...more)))[0].start);
  assert.equal(when("DTSTART:20261222T123000Z"), "2026-12-22 09:30");
  assert.equal(when("DTSTART;TZID=Europe/Lisbon:20260701T100000"), "2026-07-01 06:00", "Lisbon in summer is an hour ahead");
  assert.equal(when("DTSTART;TZID=Europe/Lisbon:20261222T100000"), "2026-12-22 07:00");
  assert.equal(when("DTSTART;TZID=/citadel.org/20210210_1/Asia/Tokyo:20261223T080000"), "2026-12-22 20:00", "another day here");
  assert.equal(when("DTSTART:20261222T093000"), "2026-12-22 09:30");
  assert.equal(when("DTSTART;TZID=Nowhere/Known:20261222T093000"), "2026-12-22 09:30", "a zone nobody tells is this one");
});

test("Outlook's zones are read from the file, each side of a clock's change", () => {
  const zone = ["BEGIN:VTIMEZONE", "TZID:W. Europe Standard Time",
    "BEGIN:STANDARD", "DTSTART:16010101T030000", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10", "END:STANDARD",
    "BEGIN:DAYLIGHT", "DTSTART:16010101T020000", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3", "END:DAYLIGHT",
    "END:VTIMEZONE"].join("\r\n");
  const [e] = readIcs(file(zone, event("DTSTART;TZID=W. Europe Standard Time:20260323T100000", "DTEND;TZID=W. Europe Standard Time:20260323T110000", "RRULE:FREQ=WEEKLY;COUNT=2")));
  assert.deepEqual(times(e, "2026-03-01", "2026-04-30"), ["2026-03-23 06:00", "2026-03-30 05:00"], "Berlin's summer begins on the 29th");
});

test("whole days: the end written is the day after the last, and Outlook's from midnight to midnight are whole days too", () => {
  const span = (...lines) => { const [e] = readIcs(file(event(...lines))); return [at(e.start), at(e.end), e.time]; };
  assert.deepEqual(span("DTSTART;VALUE=DATE:20261228", "DTEND;VALUE=DATE:20270104"), ["2026-12-28 00:00", "2027-01-03 00:00", false]);
  assert.deepEqual(span("DTSTART;VALUE=DATE:20261228"), ["2026-12-28 00:00", "2026-12-28 00:00", false]);
  assert.deepEqual(span("DTSTART;VALUE=DATE:20261228", "DURATION:P3D"), ["2026-12-28 00:00", "2026-12-30 00:00", false]);
  assert.deepEqual(span("DTSTART;TZID=America/Sao_Paulo:20261225T000000", "DTEND;TZID=America/Sao_Paulo:20261226T000000", "X-MICROSOFT-CDO-ALLDAYEVENT:TRUE"), ["2026-12-25 00:00", "2026-12-25 00:00", false]);
  assert.deepEqual(span("DTSTART:20261222T120000Z", "DURATION:PT1H30M"), ["2026-12-22 09:00", "2026-12-22 10:30", true]);
  // An end before its start is no end.
  const [e] = readIcs(file(event("DTSTART:20261222T120000Z", "DTEND:20261222T110000Z")));
  assert.deepEqual([at(e.end), e.endTime], ["2026-12-22 09:00", false]);
});

test("the days a rule falls on, by the standard's own examples", () => {
  const days = (start, rule, from, to) => [...recurDays(parseIso(start), parseRecur(rule), parseIso(from), parseIso(to))].map(isoOf);
  // Tuesday, 2 September 1997.
  assert.deepEqual(days("1997-09-02", "FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=TU,TH", "1997-09-01", "1997-10-15"), ["1997-09-02", "1997-09-04", "1997-09-16", "1997-09-18", "1997-09-30", "1997-10-02", "1997-10-14"]);
  assert.deepEqual(days("1997-08-05", "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=MO", "1997-08-01", "1997-08-26"), ["1997-08-05", "1997-08-10", "1997-08-19", "1997-08-24"]);
  assert.deepEqual(days("1997-08-05", "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=SU", "1997-08-01", "1997-08-31"), ["1997-08-05", "1997-08-17", "1997-08-19", "1997-08-31"]);
  assert.deepEqual(days("1997-09-05", "FREQ=MONTHLY;BYDAY=1FR", "1997-09-01", "1997-11-30"), ["1997-09-05", "1997-10-03", "1997-11-07"]);
  assert.deepEqual(days("1997-09-22", "FREQ=MONTHLY;BYDAY=-2MO", "1997-09-01", "1997-11-30"), ["1997-09-22", "1997-10-20", "1997-11-17"]);
  assert.deepEqual(days("1997-09-28", "FREQ=MONTHLY;BYMONTHDAY=-3", "1997-09-01", "1997-12-31"), ["1997-09-28", "1997-10-29", "1997-11-28", "1997-12-29"]);
  assert.deepEqual(days("1997-09-30", "FREQ=MONTHLY;BYMONTHDAY=1,-1", "1997-09-01", "1997-11-30"), ["1997-09-30", "1997-10-01", "1997-10-31", "1997-11-01", "1997-11-30"]);
  assert.deepEqual(days("1997-09-02", "FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13", "1997-09-01", "1998-12-31"), ["1998-02-13", "1998-03-13", "1998-11-13"]);
  assert.deepEqual(days("1997-09-29", "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2", "1997-09-01", "1997-12-31"), ["1997-09-29", "1997-10-30", "1997-11-27", "1997-12-30"]);
  assert.deepEqual(days("1997-05-19", "FREQ=YEARLY;BYDAY=20MO", "1997-01-01", "1999-12-31"), ["1997-05-19", "1998-05-18", "1999-05-17"]);
  assert.deepEqual(days("1997-03-13", "FREQ=YEARLY;BYMONTH=3;BYDAY=TH", "1997-01-01", "1998-03-06"), ["1997-03-13", "1997-03-20", "1997-03-27", "1998-03-05"]);
  assert.deepEqual(days("1996-11-05", "FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8", "1996-01-01", "2004-12-31"), ["1996-11-05", "2000-11-07", "2004-11-02"]);
  assert.deepEqual(days("1998-01-01", "FREQ=DAILY;BYMONTH=1;INTERVAL=10", "1999-01-01", "1999-02-10").length, 3);
  // The 31st, and 29 February, are not on a day that is not theirs.
  assert.deepEqual(days("2026-10-31", "FREQ=MONTHLY", "2026-10-01", "2027-02-01"), ["2026-10-31", "2026-12-31", "2027-01-31"]);
  assert.deepEqual(days("2024-02-29", "FREQ=YEARLY", "2024-01-01", "2032-12-31"), ["2024-02-29", "2028-02-29", "2032-02-29"]);
  // A day no month has ends all the same.
  assert.deepEqual(days("2026-01-01", "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30", "2026-01-01", "2060-01-01"), []);
  // Asked far ahead, the same as walked from the start.
  for (const rule of ["FREQ=DAILY;INTERVAL=3", "FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,SA", "FREQ=MONTHLY;INTERVAL=5;BYMONTHDAY=31,2", "FREQ=YEARLY;INTERVAL=3;BYDAY=1MO;BYMONTH=9"]) {
    const [from, to] = ["2040-02-10", "2043-02-10"];
    assert.deepEqual(days("2001-09-03", rule, from, to).filter((d) => d >= from), days("2001-09-03", rule, "2001-01-01", to).filter((d) => d >= from), rule);
  }
  for (const no of ["FREQ=HOURLY", "FREQ=DAILY;BYHOUR=9,10", "FREQ=YEARLY;BYWEEKNO=20", "FREQ=WEEKLY;BYDAY=1MO", "INTERVAL=2", "FREQ=DAILY;INTERVAL=0", "FREQ=MONTHLY;BYDAY=XX"]) assert.equal(parseRecur(no), null, no);
});

test("a series ends where it says, at its count or its last moment, and leaves out what was called off", () => {
  const one = (...lines) => readIcs(file(event("DTSTART;TZID=America/Sao_Paulo:20261201T220000", "DTEND;TZID=America/Sao_Paulo:20261201T230000", ...lines)))[0];
  const all = (e) => times(e, "2026-11-01", "2027-03-01").map((t) => t.slice(5));
  // 22:00 here is the next day in the world: the last one still counts.
  assert.deepEqual(all(one("RRULE:FREQ=WEEKLY;UNTIL=20261216T010000Z")), ["12-01 22:00", "12-08 22:00", "12-15 22:00"]);
  assert.deepEqual(all(one("RRULE:FREQ=WEEKLY;UNTIL=20261216T005959Z")), ["12-01 22:00", "12-08 22:00"]);
  assert.deepEqual(all(one("RRULE:FREQ=WEEKLY;UNTIL=20261215")), ["12-01 22:00", "12-08 22:00", "12-15 22:00"]);
  // One called off is one of those counted.
  assert.deepEqual(all(one("RRULE:FREQ=DAILY;COUNT=4", "EXDATE;TZID=America/Sao_Paulo:20261202T220000", "EXDATE:20261204T010000Z")), ["12-01 22:00", "12-04 22:00"]);
  assert.deepEqual(all(one("RRULE:FREQ=DAILY;COUNT=3", "EXDATE;VALUE=DATE:20261202")), ["12-01 22:00", "12-03 22:00"]);
  assert.deepEqual(all(one("RDATE;TZID=America/Sao_Paulo:20261210T200000,20261211T210000")), ["12-01 22:00", "12-10 20:00", "12-11 21:00"]);
  // Counted from the first, also when the stretch asked for is later.
  assert.deepEqual(times(one("RRULE:FREQ=WEEKLY;COUNT=5"), "2026-12-20", "2027-12-31"), ["2026-12-22 22:00", "2026-12-29 22:00"]);
  assert.equal(one("RRULE:FREQ=DAILY").times(0, 99_999, 3).length, 3);
  // Whole days.
  const [days] = readIcs(file(event("DTSTART;VALUE=DATE:20261201", "DTEND;VALUE=DATE:20261203", "RRULE:FREQ=WEEKLY;COUNT=3", "EXDATE;VALUE=DATE:20261208")));
  assert.deepEqual(times(days, "2026-12-02", "2026-12-16"), ["2026-12-01 00:00", "2026-12-15 00:00"], "one that began before is there still");
});

test("one of a series changed by itself is where it was put, once; one called off is nowhere", () => {
  const series = event("DTSTART;TZID=Europe/Lisbon:20261207T100000", "DTEND;TZID=Europe/Lisbon:20261207T110000", "RRULE:FREQ=WEEKLY;COUNT=4");
  const moved = event("RECURRENCE-ID;TZID=Europe/Lisbon:20261214T100000", "DTSTART;TZID=Europe/Lisbon:20261215T150000", "SUMMARY:x");
  const off = event("RECURRENCE-ID:20261221T100000Z", "DTSTART:20261221T100000Z", "STATUS:CANCELLED");
  const read = readIcs(file(moved, series, off));
  assert.equal(read.length, 2);
  assert.deepEqual(times(read.find((e) => e.times), "2026-12-01", "2026-12-31"), ["2026-12-07 07:00", "2026-12-28 07:00"]);
  assert.equal(at(read.find((e) => !e.times).start), "2026-12-15 12:00");
  assert.equal(new Set(read.map((e) => e.uid)).size, 2);
});

test("a rule not read here shows its first time and says so; a file that is cut, or odd, gives what it has", () => {
  const [e] = readIcs(file(event("DTSTART:20261222T120000Z", "RRULE:FREQ=YEARLY;BYWEEKNO=20")));
  assert.deepEqual([e.odd, e.times, at(e.start)], [true, null, "2026-12-22 09:00"]);
  assert.deepEqual(readIcs(""), []);
  assert.deepEqual(readIcs("<html>nada</html>"), []);
  assert.deepEqual(readIcs(file(event("SUMMARY:sem data"), event("DTSTART:amanhã"), event("DTSTART:20261345T000000"))), []);
  assert.equal(readIcs(`${file(event("DTSTART:20261222T120000Z")).replace("END:VCALENDAR", "")}BEGIN:VEVENT\nDTSTART:20261223`).length, 1);
  assert.equal(readIcs(file(event("DTSTART:20261222T120000Z", "URL:javascript:alert(1)")))[0].url, "");
});

test("a description written as a page is its words", () => {
  assert.equal(wordsOf("<p>Oi, <b>Ana</b></p><ul><li>um</li><li>dois &amp; tr&ecirc;s</li></ul>&#233;"), "Oi, Ana\num\ndois & tr&ecirc;s\né");
  assert.equal(wordsOf("a < b e c > d &amp;"), "a < b e c > d &amp;");
});

test("a link's address and an e-mail's are words, not tags, and a page's links keep where they go", () => {
  assert.equal(wordsOf("Clique aqui para entrar<https://teams.example/l/1?a=b>\nFale com <ana@x.com>"), "Clique aqui para entrar <https://teams.example/l/1?a=b>\nFale com <ana@x.com>");
  assert.equal(wordsOf('<p>Sala: <a class="x" href="https://zoom.example/j/1">Entrar</a></p><a href="https://b.example">https://b.example</a>'), "Sala: Entrar <https://zoom.example/j/1>\nhttps://b.example");
  assert.equal(wordsOf("<style>p { color: red }</style><p>Oi</p>"), "Oi");
  assert.equal(wordsOf("<b>&constructor; &__proto__; &#55296; &#x1F600;</b>"), "&constructor; &__proto__; &#55296; 😀");
});

test("the place to join is the event's link, wherever it is written", () => {
  const link = (...lines) => { const [e] = readIcs(file(event("DTSTART:20261222T120000Z", ...lines))); return [e.url, e.place]; };
  assert.deepEqual(link("LOCATION:https://zoom.example/j/1"), ["https://zoom.example/j/1", ""]);
  assert.deepEqual(link("LOCATION:Sala 3", "X-MICROSOFT-SKYPETEAMSMEETINGURL:https://teams.example/l"), ["https://teams.example/l", "Sala 3"]);
  assert.deepEqual(link("LOCATION:Sala 3"), ["", "Sala 3"]);
});

test("whole days Outlook writes by a zone's midnight, or the world's: the last one and the one called off", () => {
  const zone = "TZID=Asia/Tokyo";
  const [e] = readIcs(file(event("X-MICROSOFT-CDO-ALLDAYEVENT:TRUE", `DTSTART;${zone}:20260105T000000`, `DTEND;${zone}:20260106T000000`,
    "RRULE:FREQ=WEEKLY;UNTIL=20260125T150000Z", "EXDATE:20260111T150000Z")));
  assert.equal(e.time, false);
  assert.deepEqual(times(e, "2026-01-01", "2026-02-28"), ["2026-01-05 00:00", "2026-01-19 00:00", "2026-01-26 00:00"]);
  // By the world's clock: midnight here.
  const [u] = readIcs(file(event("X-MICROSOFT-CDO-ALLDAYEVENT:TRUE", "DTSTART:20260105T030000Z", "DTEND:20260107T030000Z")));
  assert.deepEqual([u.time, at(u.start), at(u.end)], [false, "2026-01-05 00:00", "2026-01-06 00:00"]);
});

test("a series changed from one day on ends there, and what comes after says it is not known; a date with a length of its own", () => {
  const series = event("DTSTART:20261201T120000Z", "DTEND:20261201T130000Z", "RRULE:FREQ=DAILY;COUNT=9");
  const after = event("RECURRENCE-ID;RANGE=THISANDFUTURE:20261204T120000Z", "DTSTART:20261204T150000Z");
  const read = readIcs(file(series, after));
  assert.deepEqual(times(read.find((e) => e.times), "2026-12-01", "2026-12-31"), ["2026-12-01 09:00", "2026-12-02 09:00", "2026-12-03 09:00"]);
  assert.equal(read.find((e) => !e.times).odd, true);
  const [d] = readIcs(file(event("DTSTART:20261201T120000Z", "DTEND:20261201T130000Z", "RDATE;VALUE=PERIOD:20261202T120000Z/PT3H,20261203T120000Z/20261203T140000Z")));
  assert.deepEqual(d.times(parseIso("2026-12-01"), parseIso("2026-12-31"), 9).map((t) => (t.end - t.start) / 3_600_000), [1, 3, 2]);
});

test("what no calendar means does not stop the window", () => {
  const t0 = performance.now();
  wordsOf("<a".repeat(80_000));
  wordsOf(`<b>${" ".repeat(80_000)}x`);
  wordsOf(`<b>${"&a".repeat(80_000)}`);
  const dates = Array.from({ length: 40_000 }, () => "EXDATE:20261201T120000Z").join("\r\n");
  assert.equal(readIcs(file(event("DTSTART:20261201T120000Z", dates, "RRULE:FREQ=DAILY;COUNT=2")))[0].times(parseIso("2026-12-01"), parseIso("2026-12-31"), 99).length, 1);
  const zone = ["BEGIN:VTIMEZONE", "TZID:X", "BEGIN:STANDARD", "DTSTART:20000101T000000", "TZOFFSETFROM:+0000", "TZOFFSETTO:+0100",
    ...Array.from({ length: 300_000 / 1000 }, () => `RDATE:${Array(1000).fill("20000101T000000").join(",")}`), "END:STANDARD", "END:VTIMEZONE"].join("\r\n");
  assert.equal(at(readIcs(file(zone, event("DTSTART;TZID=X:20261222T100000")))[0].start), "2026-12-22 06:00");
  const [old] = readIcs(file(event("DTSTART;TZID=Europe/Lisbon:00010101T100000", "RRULE:FREQ=DAILY;COUNT=1000000")));
  assert.equal(times(old, "2026-12-01", "2026-12-31").length, 31);
  const [long] = readIcs(file(event("DTSTART:20200101T120000Z", "DURATION:P999999999W", "RRULE:FREQ=DAILY")));
  assert.ok(times(long, "2026-12-01", "2026-12-31").length < 400);
  const took = performance.now() - t0;
  console.log(`odd calendars: ${took.toFixed(0)} ms`);
  assert.ok(took < 5000, `${took} ms`);
});

test("a full calendar is read in the time of a blink", () => {
  const many = Array.from({ length: 12_000 }, (_, i) => event(`UID:${i}`, `DTSTART;TZID=Europe/Lisbon:2026${String((i % 12) + 1).padStart(2, "0")}${String((i % 28) + 1).padStart(2, "0")}T100000`, "DTEND;TZID=Europe/Lisbon:20261231T110000", i % 10 === 0 ? "RRULE:FREQ=WEEKLY" : "TRANSP:OPAQUE", "DESCRIPTION:um dois tres quatro\\n".padEnd(300, "x")));
  const text = file(...many);
  const t0 = performance.now();
  const read = readIcs(text);
  const t1 = performance.now();
  let n = 0;
  for (const e of read) n += e.times ? e.times(parseIso("2026-12-01"), parseIso("2027-01-11"), Infinity).length : 1;
  const t2 = performance.now();
  console.log(`read ${(t1 - t0).toFixed(0)} ms, a month ${(t2 - t1).toFixed(0)} ms, ${(text.length / 1e6).toFixed(1)} MB, ${n}`);
  assert.equal(read.length, 12_000);
  assert.ok(t2 - t0 < 4000);
  assert.ok(DAY > 0);
});
