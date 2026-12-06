// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** The oracle in a room (ADR 0102 item 5, decided 2026-10-20): in a note
 *  open in a room, the server draws — its generator, not this window's — and
 *  the others hear the draw as they hear dice; at a server's table with no
 *  live room (the palette, a board), the table's server draws and its log
 *  keeps the draw as a room's (decided 2026-12-06); alone, offline, or when
 *  the server does not answer, the window draws as before (ADR 0088 item
 *  7). The question's text never leaves the window. */

import { commands, type CollabOracle, type ContractError, type OracleAsk, type OracleDraw } from "../bindings";
import { liveRoom } from "../collab";
import { flash } from "../notify";
import { name } from "../paths";
import { ANSWERS, askOracle, generateSpark, getOddsTable, getSparkWords, oddsRowFor, questionDrawn, sparkDrawn, type Likelihood, type OracleResult, type SparkResult } from "./engine";
import { os } from "./strings";
import { claimDraw, isServerTable } from "../table/model";
import { recordDraw, tableSource } from "../table/record";
import { rollOracleTable, tableDrawn, type OracleTable, type TableRollResult } from "./tables";

/** A draw: who made it. `shared`: the server's, heard by the room. `note`
 *  says why it is only this window's, when it was meant to be shared. */
export type Drawn<T> = { ok: true; value: T; shared: boolean; note: string | null } | { ok: false; why: string };

/** An oracle table's note (`source`, a table of the folder; none for a
 *  built-in) and name, which the table's server keeps with a draw made from
 *  no room and tells only to whoever sees that note. */
type From = { source?: string | null; name?: string | null };

/** Ask the server of the note's room for `ask`, else, at a server's table,
 *  the table's server; `here` when this window draws it (no server, or one
 *  that does not answer: said), else the answer or why it was refused. */
async function inRoom(path: string | undefined, ask: OracleAsk, from: From = {}): Promise<{ draw: OracleDraw } | { here: string | null } | { why: string }> {
  const table = tableSource();
  if (!path || !liveRoom(path)) {
    if (!isServerTable(table)) return { here: null };
    // No live room (the palette, a board): the table's server draws and its
    // log keeps it, in the Secret mode a roll from there takes (decided 2026-12-06).
    const r = await table.draw(ask, { source: from.source ?? null, name: from.name ?? null, path: path ?? null, secret: table.secret }).catch((e: unknown) => ({ error: String(e), unavailable: true }));
    if ("entry" in r && r.entry.draw) return { draw: r.entry.draw };
    if ("error" in r && !r.unavailable) return { why: os.drawRefused(r.error) };
    // Out of the server's reach: drawn here, on no log, and said.
    return { here: os.notAtTable };
  }
  const call = commands.collabOracle(path, ask).catch((e: unknown): { status: "error"; error: ContractError } => ({ status: "error", error: { kind: "unavailable", message: String(e) } as ContractError }));
  // The server also appends this draw to the table and tells this window, which is not news (ADR 0107).
  const r = isServerTable(table) ? await table.making(call, (a) => (a.status === "ok" ? claimDraw(path, a.data) : null)) : await call;
  if (r.status === "ok") return { draw: r.data };
  if (r.error.kind === "unavailable") return { here: os.drawnHere };
  return { why: os.drawRefused(r.error.message) };
}

/** A yes/no question at `likelihood`. */
export async function drawQuestion(path: string | undefined, likelihood: Likelihood, question: string): Promise<Drawn<OracleResult>> {
  const served = await inRoom(path, { kind: "question", odds: oddsRowFor(likelihood, getOddsTable()) });
  if ("why" in served) return { ok: false, why: served.why };
  if ("draw" in served) {
    const value = questionDrawn(likelihood, question, served.draw.roll, served.draw.answer ?? -1);
    if (value) {
      recordDraw(path ?? "", { kind: "question", by: served.draw.by, mine: true, at: served.draw.at, roll: value.roll, text: os.answer[value.answer] });
      return { ok: true, value, shared: true, note: null };
    }
    return { ok: false, why: os.drawRefused("?") };
  }
  const value = askOracle(likelihood, question);
  recordDraw(path ?? "", { kind: "question", by: "", mine: true, roll: value.roll, text: os.answer[value.answer] });
  return { ok: true, value, shared: false, note: served.here };
}

/** An idea spark, from the words now in use. */
export async function drawSpark(path: string | undefined, lang: "pt" | "en"): Promise<Drawn<SparkResult>> {
  const served = await inRoom(path, { kind: "spark", lists: getSparkWords(lang) });
  if ("why" in served) return { ok: false, why: served.why };
  if ("draw" in served) {
    const value = sparkDrawn(served.draw.words);
    if (value) {
      recordDraw(path ?? "", { kind: "spark", by: served.draw.by, mine: true, at: served.draw.at, roll: null, text: sparkText(served.draw.words) });
      return { ok: true, value, shared: true, note: null };
    }
    return { ok: false, why: os.drawRefused("?") };
  }
  const value = generateSpark(lang);
  recordDraw(path ?? "", { kind: "spark", by: "", mine: true, roll: null, text: sparkText([value.action, value.theme, value.descriptor, value.focus]) });
  return { ok: true, value, shared: false, note: served.here };
}

/** An entry of `table`. */
export async function drawTable(path: string | undefined, table: OracleTable): Promise<Drawn<TableRollResult | null>> {
  if (table.entries.length < 1) return { ok: true, value: null, shared: false, note: null };
  const served = await inRoom(path, { kind: "table", entries: [...table.entries] }, { source: table.note ?? null, name: table.name });
  if ("why" in served) return { ok: false, why: served.why };
  if ("draw" in served) {
    const value = tableDrawn(table, served.draw.roll, served.draw.words[0] ?? "");
    if (value) {
      recordDraw(path ?? "", { kind: "table", by: served.draw.by, mine: true, at: served.draw.at, roll: value.roll, text: value.entry, table: table.name });
      return { ok: true, value, shared: true, note: null };
    }
    return { ok: false, why: os.drawRefused("?") };
  }
  const value = rollOracleTable(table);
  if (value) recordDraw(path ?? "", { kind: "table", by: "", mine: true, roll: value.roll, text: value.entry, table: table.name });
  return { ok: true, value, shared: false, note: served.here };
}

/** A spark's four words as the log writes them: action theme / descriptor focus. */
function sparkText(w: readonly string[]): string {
  return `${w[0] ?? ""} ${w[1] ?? ""} / ${w[2] ?? ""} ${w[3] ?? ""}`;
}

/** What a draw says as the table's log writes it: the answer, the four words, or the entry. */
export function drawWords(d: OracleDraw): string {
  if (d.kind === "question") {
    const answer = ANSWERS[d.answer ?? -1];
    return answer ? os.answer[answer] : "";
  }
  return d.kind === "spark" ? sparkText(d.words) : (d.words[0] ?? "");
}

/** What a draw heard from the room says, in a sentence. */
export function heardSaid(d: OracleDraw): string {
  if (d.kind === "question") {
    const answer = ANSWERS[d.answer ?? -1];
    return answer ? os.heardQuestion(d.by, os.answer[answer], d.roll) : "";
  }
  if (d.kind === "spark") return d.words.length === 4 ? os.heardSpark(d.by, `${d.words[0]} ${d.words[1]} / ${d.words[2]} ${d.words[3]}`) : "";
  return d.words[0] ? os.heardTable(d.by, d.words[0], d.roll) : "";
}

/** Another member's draw, heard from the room: a toast titled with the note,
 *  as a roll of dice not on screen is. */
function heard(e: CollabOracle): void {
  const said = heardSaid(e.draw);
  const d = e.draw;
  if (said) {
    const kind = d.kind === "question" ? "question" : d.kind === "spark" ? "spark" : "table";
    const answer = d.kind === "question" ? ANSWERS[d.answer ?? -1] : undefined;
    const text = d.kind === "question" ? (answer ? os.answer[answer] : "") : d.kind === "spark" ? sparkText(d.words) : (d.words[0] ?? "");
    recordDraw(e.path, { kind, by: d.by, mine: false, at: d.at, roll: d.kind === "spark" ? null : d.roll, text });
  }
  if (said) flash("info", name(e.path), said);
}

addEventListener("verso:collab-oracle", (e) => heard((e as CustomEvent<CollabOracle>).detail));
