// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pure parts of playing at a table (ADR 0110 phase 2): what a notice,
// the session line, a session's note and a revealed pin are made of. No
// DOM, no contract call: for the unit test (`test/tablePlay.test.mjs`).

import type { TableDashboard, TablePin } from "../bindings";
import type { CanvasNode } from "../board/model";
import { name } from "../paths";
import { LOCALE } from "../strings";
import { ps } from "./strings";

/** The notice for notes `paths` revealed at once (A1 = b): one note says its
 *  name and opens it; several are one notice that opens the dashboard. */
export function newsNotice(paths: readonly string[], table: string): { sentence: string; act: "note" | "dashboard"; arg: string } | null {
  if (paths.length === 0) return null;
  if (paths.length === 1) return { sentence: ps.newOne(name(paths[0]!)), act: "note", arg: paths[0]! };
  return { sentence: ps.newMany(paths.length), act: "dashboard", arg: table };
}

/** A notice said a moment ago: the notes it is about. */
export type RecentNews = { table: string; at: number; key: string; paths: string[] };

/** How long after a notice of a table's another release joins it, ms: a game
 *  master who shows a scene's creatures one by one said a notice for each,
 *  stacked over the board (2026-12-22). */
export const NEWS_JOIN = 20_000;

/** The notes one notice says: those just revealed, with the last notice's
 *  when it is of the same table and still fresh. */
export function newsJoined(last: RecentNews | null, table: string, paths: readonly string[], now: number): string[] {
  const with_ = last && last.table === table && now - last.at < NEWS_JOIN ? last.paths : [];
  return [...new Set([...with_, ...paths])];
}

/** When, as the dashboard says it: the day and the time, in the person's locale. */
export function whenOf(rfc: string): string {
  const t = Date.parse(rfc);
  if (!Number.isFinite(t)) return rfc;
  return new Date(t).toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** The session line of the dashboard. */
export function sessionLine(d: Pick<TableDashboard, "last" | "in_session">): string {
  if (!d.last) return ps.sessionNone;
  return d.in_session ? ps.sessionNow(d.last.n, whenOf(d.last.opened)) : ps.sessionLast(d.last.n, whenOf(d.last.closed ?? d.last.opened));
}

/** Today as a session's name says it: `YYYY-MM-DD`, in local time. */
export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** The note of session `n` at the table at `root`, without `.md`. */
export function sessionName(root: string, n: number, date: string): string {
  return `${root ? `${root}/` : ""}${ps.sessionsFolder}/${ps.sessionName(n, date)}`;
}

/** Where a campaign bundle keeps its session template (ADR 0098), at the
 *  table's folder first, then the open folder's root. */
export function templatePlaces(root: string): string[] {
  const places = ["Modelos/Registro de Sessão.md", "Templates/Session Log.md"];
  const at = root ? places.map((p) => `${root}/${p}`) : [];
  return [...at, ...places];
}

/** A revealed pin as a canvas node, as the board reads a pin: with the note
 *  it opens only when the server said the player sees it, and a locked pin
 *  (`isLockedPin`) when not. */
export function nodeOfPin(p: TablePin): CanvasNode {
  const verso: Record<string, unknown> = { pin: true };
  if (p.key) verso["key"] = p.key;
  const box = { x: p.x ?? 0, y: p.y ?? 0, width: p.width ?? 32, height: p.height ?? 32 };
  const node: CanvasNode = p.file ? { id: p.id, type: "file", file: p.file, ...box, verso } : { id: p.id, type: "text", text: "", ...box, verso };
  if (p.color) node["color"] = p.color;
  return node;
}

/** What the lens's page says of `/v/<token>/state`: its player's name, or
 *  null for any refusal (they are all alike). */
export function lensVerdict(status: number, body: { name?: unknown } | null): { name: string } | null {
  if (status < 200 || status >= 300 || typeof body?.name !== "string") return null;
  return { name: body.name };
}

/** The player window's address after the lens's own (ADR 0121 T7b'): the
 *  fragment `#play=<board path>&scene=<id>`. It stays in the browser (a
 *  fragment is never sent), so the server's logs never name the board. */
export function playWindowHash(board: string, scene: string | null): string {
  const q = new URLSearchParams({ play: board });
  if (scene) q.set("scene", scene);
  return `#${q.toString()}`;
}

/** What a lens page's fragment asks of the player window: the board it
 *  follows and, if it named one, the scene; null for a plain lens. */
export function playWindowOf(hash: string): { board: string; scene: string | null } | null {
  const q = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const board = q.get("play");
  if (!board || !/\.canvas$/i.test(board) || board.startsWith("/") || board.split(/[\\/]/).includes("..")) return null;
  return { board, scene: q.get("scene") || null };
}

/** The notes of `d` the player `account` edits, as the window names them. */
export function sheetsOf(d: Pick<TableDashboard, "sheets" | "group">, account: string): string[] {
  return [...d.sheets.filter((s) => s.account === account).map((s) => s.path), ...d.group];
}
