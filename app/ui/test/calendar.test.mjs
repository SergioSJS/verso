// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The calendar's arithmetic (src/calendar/): days as whole numbers, what a
// date written by hand means, the days a repeating note falls on, and how
// what a week holds is laid out. No window.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const load = async (name) => {
  const outfile = `test/.bundles/calendar-${name}.test-bundle.mjs`;
  await esbuild.build({ entryPoints: [`src/calendar/${name}.ts`], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error" });
  return import(`./.bundles/calendar-${name}.test-bundle.mjs`);
};
const D = await load("days");
const { calc } = await load("calc");
const { parseRule, writeRule, daysOf } = await load("repeat");

const iso = D.isoOf, day = D.parseIso;
/** A Tuesday. */
const TODAY = day("2026-12-22");
const ask = (text, lang = "pt-BR") => {
  const a = calc(text, { today: TODAY, lang });
  return a === null ? null : a.kind === "day" ? iso(a.day) : `${iso(a.from)}..${iso(a.to)}`;
};

test("days are counted exactly, over leap years and far centuries", () => {
  assert.equal(iso(0), "1970-01-01");
  assert.equal(D.weekdayOf(0), 4);
  assert.equal(D.weekdayOf(TODAY), 2);
  assert.equal(day("2028-03-01") - day("2028-02-28"), 2);
  assert.equal(day("2026-03-01") - day("2026-02-28"), 1);
  assert.equal(iso(D.dayOf(50, 0, 1)), "0050-01-01");
  for (const bad of ["2026-02-29", "2026-13-01", "2026-04-31", "2026-4-1"]) assert.equal(day(bad), null, bad);
  assert.equal(iso(D.addMonths(day("2027-01-31"), 1)), "2027-02-28");
  assert.equal(iso(D.addMonths(day("2027-01-31"), -2)), "2026-11-30");
  assert.deepEqual(D.monthsBetween(day("2026-12-22"), day("2027-02-05")), { months: 1, days: 14 });
  assert.deepEqual(D.monthsBetween(day("2026-01-31"), day("2026-02-28")), { months: 1, days: 0 });
  assert.equal(D.isoWeekOf(day("2027-01-01")), 53);
  assert.equal(D.isoWeekOf(day("2027-01-04")), 1);
});

test("workdays are Monday to Friday, there and back", () => {
  assert.equal(D.workdaysBetween(day("2026-12-22"), day("2026-12-29")), 5);
  assert.equal(D.workdaysBetween(day("2026-12-25"), day("2026-12-27")), 0);
  for (const from of ["2026-12-22", "2026-12-25", "2026-12-26", "2026-12-27"]) for (const n of [1, 4, 5, 12, 30, 261]) {
    const to = D.addWorkdays(day(from), n);
    assert.ok(D.isWorkday(to), `${from} + ${n}`);
    assert.equal(D.workdaysBetween(day(from), to), n, `${from} + ${n}`);
  }
  assert.equal(iso(D.addWorkdays(day("2026-12-28"), -1)), "2026-12-25");
  assert.equal(iso(D.addWorkdays(day("2026-12-22"), -10)), "2026-12-08");
});

test("a date in words, Portuguese", () => {
  for (const [text, want] of Object.entries({
    "hoje": "2026-12-22", "Amanhã": "2026-12-23", "depois de amanhã": "2026-12-24", "ontem": "2026-12-21", "anteontem": "2026-12-20",
    "25/12": "2026-12-25", "01/03": "2027-03-01", "1/3/27": "2027-03-01", "01/03/2025": "2025-03-01", "2027-03-01": "2027-03-01", "01-03-2027": "2027-03-01",
    "25 de dezembro": "2026-12-25", "25 dez": "2026-12-25", "1º de março de 2027": "2027-03-01", "março de 2027": "2027-03-01", "29/02": "2028-02-29",
    "sexta": "2026-12-25", "sexta-feira": "2026-12-25", "próxima sexta": "2026-12-25", "terça": "2026-12-22", "próxima terça": "2026-12-29", "terça que vem": "2026-12-29", "sexta passada": "2026-12-18", "último domingo": "2026-12-20",
    "dia 15": "2027-01-15", "dia 31": "2026-12-31", "fim do mês": "2026-12-31", "fim do ano": "2026-12-31",
    "+45": "2027-02-05", "hoje + 45": "2027-02-05", "hoje+45 dias": "2027-02-05", "daqui a 6 semanas": "2027-02-02", "daqui a duas semanas": "2027-01-05", "em 1 mês e 2 dias": "2027-01-24",
    "25/12 - 10 dias": "2026-12-15", "25/12-10": "2026-12-15", "25/12 + 1 mês - 1 dia": "2027-01-24", "2026-12-25 - 10": "2026-12-15",
    "+ 10 dias úteis": "2027-01-05", "hoje mais 3 anos": "2029-12-22",
    "há 90 dias": "2026-09-23", "90 dias atrás": "2026-09-23", "10 dias úteis antes de 25/12": "2026-12-11", "2 semanas depois de sexta": "2027-01-08",
  })) assert.equal(ask(text), want, text);
});

test("a stretch between two days", () => {
  for (const [text, want] of Object.entries({
    "10/01 a 25/01": "2027-01-10..2027-01-25", "10/01 - 25/01": "2027-01-10..2027-01-25", "de 28/12 até 03/01": "2026-12-28..2027-01-03", "entre 01/03/2026 e 15/04/2026": "2026-03-01..2026-04-15",
    "quantos dias até 01/03?": "2026-12-22..2027-03-01", "quanto falta para sexta": "2026-12-22..2026-12-25", "faltam quantos dias para o dia 31": "2026-12-22..2026-12-31", "até 25/12": "2026-12-22..2026-12-25",
    "desde 10/01": "2026-01-10..2026-12-22", "quantos dias entre 01/01/2026 e 31/12/2026": "2026-01-01..2026-12-31", "hoje até fim do ano": "2026-12-22..2026-12-31",
  })) assert.equal(ask(text), want, text);
});

test("the same in English, where 3/4 is March", () => {
  for (const [text, want] of Object.entries({
    "today": "2026-12-22", "day after tomorrow": "2026-12-24", "3/4": "2027-03-04", "25/12": "2026-12-25", "Dec 25": "2026-12-25", "March 1, 2027": "2027-03-01", "1st of March 2027": "2027-03-01",
    "next friday": "2026-12-25", "last monday": "2026-12-21", "in 45 days": "2027-02-05", "today + 6 weeks": "2027-02-02", "+10 business days": "2027-01-05", "3 months ago": "2026-09-22", "2 weeks before Dec 25": "2026-12-11", "end of month": "2026-12-31",
    "days until March 1": "2026-12-22..2027-03-01", "how many days between Jan 1 and Feb 1": "2027-01-01..2027-02-01", "from 1/10 to 1/25": "2027-01-10..2027-01-25",
  })) assert.equal(ask(text, "en"), want, text);
});

test("what is no date is said to be none, never guessed", () => {
  for (const text of ["", "  ", "Vila", "12", "31/02", "32/01/2027", "2026-02-30", "hoje +", "a", "e", "mês", "sexta + batata", "10/01 a", "amanhecer", "marcos", "hoje + 9999999 dias", "10 dias", "quantos dias", "entre 01/01", "de"]) assert.equal(ask(text), null, JSON.stringify(text));
});

test("a repeat reads as a person writes it, and is written one way", () => {
  for (const [text, want] of Object.entries({ "semanal": "weekly", "toda semana": "weekly", "Weekly": "weekly", "quinzenal": "every 2 weeks", "a cada 3 semanas": "every 3 weeks", "every 2 weeks": "every 2 weeks", "todo mês": "monthly", "Anual": "yearly", "every 10 days": "every 10 days" })) assert.equal(writeRule(parseRule(text)), want, text);
  for (const text of ["", "às vezes", "a cada 0 dias", "true"]) assert.equal(parseRule(text), null, text);
  for (const r of [{ n: 1, unit: "day" }, { n: 4, unit: "month" }]) assert.deepEqual(parseRule(writeRule(r)), r);
});

test("the days a repeat falls on", () => {
  const list = (start, rule, from, to, until = null, except = []) => daysOf(day(start), parseRule(rule), until && day(until), new Set(except.map(day)), day(from), day(to)).map(iso);
  assert.deepEqual(list("2026-12-04", "weekly", "2026-12-20", "2027-01-10"), ["2026-12-25", "2027-01-01", "2027-01-08"]);
  assert.deepEqual(list("2026-12-04", "every 2 weeks", "2026-12-20", "2027-01-20"), ["2027-01-01", "2027-01-15"]);
  assert.deepEqual(list("2026-12-04", "weekly", "2026-12-01", "2027-01-31", "2026-12-20", ["2026-12-11"]), ["2026-12-04", "2026-12-18"]);
  assert.deepEqual(list("2027-01-31", "monthly", "2027-01-01", "2027-04-30"), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
  assert.deepEqual(list("2024-02-29", "yearly", "2025-01-01", "2028-12-31"), ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  assert.deepEqual(list("2027-06-01", "weekly", "2026-01-01", "2026-12-31"), []);
  // A birthday written long ago costs no walk through the years.
  assert.deepEqual(list("0900-05-04", "daily", "2026-12-22", "2026-12-23"), ["2026-12-22", "2026-12-23"]);
});

const M = await load("model");
const date = (text) => ({ kind: "date", value: { ms: M.dateOf({ kind: "text", value: text }).ms, time: text.includes("T") } });
const thing = (title, props) => M.itemsOf(`${title}.md`, title, Object.entries(props).map(([k, v]) => [k, typeof v === "string" ? (/^\d{4}-/.test(v) ? date(v) : { kind: "text", value: v }) : v]), true);

test("a note's dates are its properties, each a thing; the end is of the one that starts", () => {
  const a = thing("Sessão", { status: "ativo", date: "2026-12-26T19:30", end: "2026-12-26T23:00", prazo: "2026-12-20", repeat: "semanal", until: "2027-02-01", except: { kind: "list", value: [{ kind: "text", value: "2027-01-02" }] } });
  assert.deepEqual(a.map((i) => i.key), ["date", "prazo"]);
  assert.equal(a[0].endKey, "end");
  assert.deepEqual([a[0].rule, a[1].rule], [{ n: 1, unit: "week" }, null]);
  assert.deepEqual(M.shownIn(a, day("2026-12-19"), day("2027-01-10")).map((s) => [s.item.key, iso(s.first)]), [["prazo", "2026-12-20"], ["date", "2026-12-26"], ["date", "2027-01-09"]]);
  // An end before the start is no end; an end alone is a day like another.
  assert.equal(thing("x", { date: "2026-12-26", end: "2026-12-01" })[0].endKey, null);
  assert.deepEqual(thing("x", { fim: "2026-12-26" }).map((i) => [i.key, i.endKey]), [["fim", null]]);
  // With no name of the kind, the one date there is starts it; of two, none.
  assert.deepEqual(thing("x", { criado: "2026-01-01", viagem: "2026-12-26", fim: "2026-12-28", repeat: "anual" }).map((i) => [i.key, i.own, i.endKey]), [["criado", false, null], ["viagem", true, "fim"]]);
  assert.deepEqual(thing("x", { prazo: "2026-01-01", entrega: "2026-12-26" }).map((i) => i.own), [false, false]);
  // Its own names are the ones written.
  assert.deepEqual(thing("x", { data: "2026-01-01", "repete": "semanal" })[0].names, { end: "fim", repeat: "repete", until: "until", except: "except" });
  assert.deepEqual(thing("x", { date: "amanhã", titulo: "2026" }), []);
  assert.ok(M.isKeptDate("Criado em") && M.isKeptDate("created_at") && !M.isKeptDate("prazo"));
});

test("an evening that ends after midnight is one day; a trip is all of its days", () => {
  const all = [...thing("Sessão", { date: "2026-12-26T20:00", end: "2026-12-27T01:00" }), ...thing("Viagem", { data: "2026-12-26", fim: "2026-12-29" })];
  const s = M.shownIn(all, day("2026-12-27"), day("2026-12-27"));
  assert.deepEqual(s.map((x) => x.item.title), ["Viagem"]);
  assert.deepEqual(M.onDay(M.shownIn(all, day("2026-12-26"), day("2026-12-26")), day("2026-12-26")).map((x) => x.item.title), ["Viagem", "Sessão"]);
  // Over the hours it is drawn on both days.
  const w = M.shownIn(all, day("2026-12-20"), day("2026-12-31"));
  assert.deepEqual(M.blocks(w, day("2026-12-26")).map((b) => [b.from, b.to]), [[1200, 1440]]);
  assert.deepEqual(M.blocks(w, day("2026-12-27")).map((b) => [b.from, b.to]), [[0, 60]]);
});

test("a week's things take lines of their own, and go on past its ends", () => {
  const first = day("2026-12-20");
  const all = [thing("a", { date: "2026-12-18", end: "2026-12-22" }), thing("b", { date: "2026-12-22", end: "2027-01-03" }), thing("c", { date: "2026-12-21" }), thing("d", { date: "2026-12-23T10:00" })].flat();
  const p = Object.fromEntries(M.lanes(M.shownIn(all, first, first + 6), first).map((x) => [x.shown.item.title, x]));
  assert.deepEqual([p.a.lane, p.a.from, p.a.to, p.a.before, p.a.after], [0, 0, 2, true, false]);
  assert.deepEqual([p.b.lane, p.b.from, p.b.to, p.b.after], [1, 2, 6, true]);
  assert.deepEqual([p.c.lane, p.d.lane], [1, 0]);
  const cells = new Set();
  for (const x of Object.values(p)) for (let d = x.from; d <= x.to; d++) { assert.ok(!cells.has(`${x.lane} ${d}`)); cells.add(`${x.lane} ${d}`); }
});

test("things that meet share the width of the day; one that stands alone has all of it", () => {
  const at = "2026-12-23";
  const all = [thing("a", { date: `${at}T09:00`, end: `${at}T11:00` }), thing("b", { date: `${at}T10:00`, end: `${at}T12:00` }), thing("c", { date: `${at}T11:00` }), thing("d", { date: `${at}T15:00` })].flat();
  const b = Object.fromEntries(M.blocks(M.shownIn(all, day(at), day(at)), day(at)).map((x) => [x.shown.item.title, [x.col, x.cols]]));
  assert.deepEqual(b, { a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
});

test("a moment is written as a property and read back", () => {
  for (const text of ["2026-12-26", "2026-12-26T19:30:00", "0999-01-01"]) assert.equal(M.writeDate(M.dateOf({ kind: "text", value: text }).ms, text.includes("T")), text);
  for (const bad of ["2026-02-30", "2026-12-26T25:00", "26/12/2026", ""]) assert.equal(M.dateOf({ kind: "text", value: bad }), null, bad);
});

// What the calendar writes, read over a note's text (src/calendar/write.ts,
// src/organize/noteEdits.ts).
const W = await load("write");
const { withEdits } = await load("../organize/noteEdits");
const props = (text) => text.split("\n---\n")[0].replace("---\n", "");
const over = (text, edits) => {
  const r = withEdits(text, edits);
  assert.ok("text" in r, JSON.stringify(r));
  assert.ok(r.text.endsWith("\n---\n# T\n"), "the note's own text is as it was");
  return props(r.text);
};
const HOUR = 3_600_000;

test("a thing moved takes its end and the days it skips along, and goes back to where it was", () => {
  const text = "---\ntitle: Sessão # à noite\ndate: 2026-12-26T19:30:00\nend: 2026-12-27T01:00:00\nrepeat: semanal\nexcept:\n  - 2027-01-02\n---\n# T\n";
  const [s] = thing("Sessão", { date: "2026-12-26T19:30", end: "2026-12-27T01:00", repeat: "semanal", except: { kind: "list", value: [{ kind: "text", value: "2027-01-02" }] } });
  const moved = over(text, W.movedBy(s, D.DAY + HOUR));
  assert.equal(moved, "title: Sessão # à noite\ndate: 2026-12-27T20:30:00\nend: 2026-12-28T02:00:00\nrepeat: semanal\nexcept:\n  - 2027-01-03");
  // Another hour of the same day skips the same days.
  assert.match(over(text, W.movedBy(s, HOUR)), /except:\n {2}- 2027-01-02$/);
  assert.equal(over(`---\n${moved}\n---\n# T\n`, W.asItWas(s)), props(text));
});

test("a thing drawn longer has an end; as short as its hour, none; put back, none it had not", () => {
  const text = "---\ndate: 2026-12-26T19:30:00\n---\n# T\n";
  const [s] = thing("x", { date: "2026-12-26T19:30" });
  const [at] = M.shownIn([s], day("2026-12-26"), day("2026-12-26"));
  const longer = over(text, W.resized(s, at, s.start + 2 * HOUR));
  assert.equal(longer, "date: 2026-12-26T19:30:00\nend: 2026-12-26T21:30:00");
  assert.equal(over(`---\n${longer}\n---\n# T\n`, W.asItWas(s)), props(text));
  const [e] = thing("x", { date: "2026-12-26T19:30", end: "2026-12-26T21:30" });
  assert.equal(over(`---\n${longer}\n---\n# T\n`, W.resized(e, M.shownIn([e], day("2026-12-26"), day("2026-12-26"))[0], e.start)), props(text));
});

test("the form says of a thing what it says of itself, and written unchanged changes nothing", () => {
  const cases = [
    { date: "2026-12-26T19:30:00", end: "2026-12-27T01:00:00", repeat: "semanal", until: "2027-02-01" },
    { date: "2026-12-26", end: "2026-12-29" },
    { date: "2026-12-26T09:00:00" },
    { date: "2026-12-26T09:00:00", end: "2026-12-28T09:00:00" },
  ];
  for (const c of cases) {
    const text = `---\n${Object.entries(c).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n# T\n`;
    const [i] = thing("T", c);
    assert.equal(over(text, W.written(W.draftOf(i, "T", ""), i, "date")), props(text));
  }
  // An evening that ends past midnight says its hour alone.
  assert.equal(W.draftOf(thing("T", cases[0])[0], "T", "").endDay, null);
});

test("the form written: a new event, a rule taken away with what hangs from it, an end before the start", () => {
  const draft = { name: "T", folder: "", day: day("2026-12-26"), at: 1170, endDay: null, endAt: 60, rule: { n: 2, unit: "week" }, until: day("2027-02-01") };
  const none = "---\ntags: a\n---\n# T\n";
  assert.equal(over(none, W.written(draft, null, "data")), `tags: a\ndata: 2026-12-26T19:30:00\nfim: 2026-12-27T01:00:00\nrepeat: ${writeRule(draft.rule)}\nuntil: 2027-02-01`);
  const [r] = thing("T", { date: "2026-12-26", repeat: "semanal", until: "2027-02-01", except: { kind: "list", value: [{ kind: "text", value: "2027-01-02" }] } });
  assert.equal(over("---\ndate: 2026-12-26\nrepeat: semanal\nuntil: 2027-02-01\nexcept: [2027-01-02]\n---\n# T\n", W.written({ ...W.draftOf(r, "T", ""), rule: null }, r, "date")), "date: 2026-12-26");
  assert.equal(W.endsFirst({ ...draft, endDay: day("2026-12-25") }), true);
  assert.equal(W.endsFirst({ ...draft, endDay: day("2026-12-26"), endAt: 600 }), true);
  assert.equal(W.endsFirst(draft), false);
  assert.deepEqual([W.minutesOf("19:30"), W.minutesOf("24:00"), W.minutesOf(""), W.hourText(570), W.hourText(null)], [1170, null, null, "09:30", ""]);
});
