// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Bases, roughly (ADR 0053): the harness answers a base's filters by folder,
// tag and link, its columns and its groups; the core evaluates the rest.

import YAML from "yaml";
import type { BaseCell, BaseColumn, BaseGroup, BaseQuery, BaseResult, BaseRow } from "../bindings";
import { propertiesOf } from "./markdown";

const isNote = (p: string): boolean => /\.md$/i.test(p);
const dirOf = (p: string): string => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const nameOf = (p: string): string => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
const fold = (s: string): string => s.normalize("NFC").toLowerCase();

/** What a base asks of the harness's folder. */
export type BaseFiles = {
  notes(): string[];
  others(): string[];
  text(path: string): string;
  tags(path: string): string[];
  /** The files its links go to. */
  links(path: string): (string | null)[];
  resolve(target: string, from: string): string | null;
};

function passes(of: BaseFiles, filter: unknown, path: string): boolean {
  if (filter === null || filter === undefined) return true;
  if (Array.isArray(filter)) return filter.every((f) => passes(of, f, path));
  if (typeof filter === "object") {
    const f = filter as Record<string, unknown>;
    if (Array.isArray(f["and"])) return f["and"].every((x) => passes(of, x, path));
    if (Array.isArray(f["or"])) return f["or"].some((x) => passes(of, x, path));
    if (Array.isArray(f["not"])) return !f["not"].some((x) => passes(of, x, path));
    return true;
  }
  if (typeof filter !== "string") return true;
  // The calendar's own question (calendar/source.ts): a note with a date.
  if (filter.startsWith("note.values()")) return isNote(path) && Object.keys(propertiesOf(of.text(path))).some((k) => cell(of, path, k).kind === "date");
  const call = /^file\.(inFolder|hasTag|hasLink)\("([^"]*)"\)$/.exec(filter.trim());
  if (!call) return true;
  const arg = call[2] ?? "";
  if (call[1] === "inFolder") return arg === "" || path.startsWith(`${arg.replace(/\/+$/, "")}/`);
  if (call[1] === "hasTag") return isNote(path) && of.tags(path).some((t) => fold(t) === fold(arg) || fold(t).startsWith(`${fold(arg)}/`));
  return isNote(path) && of.links(path).includes(of.resolve(arg, path));
}

function cell(of: BaseFiles, path: string, id: string, formulas: Record<string, unknown> = {}): BaseCell {
  if (id === "file.name") return { kind: "text", value: nameOf(path) };
  // The one formula the harness evaluates: `html("…")`, a literal, as
  // the core gives it (ADR 0094 item 12); any other is left empty.
  if (id.startsWith("formula.")) {
    const f = formulas[id.slice(8)];
    if (f === "note") return { kind: "object", value: isNote(path) ? Object.keys(propertiesOf(of.text(path))).map((k): [string, BaseCell] => [k, cell(of, path, k)]) : [] };
    const m = typeof f === "string" ? /^html\((["'])([\s\S]*)\1\)$/.exec(f.trim()) : null;
    return m ? { kind: "html", value: m[2] ?? "" } : { kind: "empty" };
  }
  if (id === "file.path") return { kind: "text", value: path };
  if (id === "file.folder") return { kind: "text", value: dirOf(path) };
  if (!isNote(path)) return { kind: "empty" };
  const v = propertiesOf(of.text(path))[id.replace(/^note\./, "")];
  const one = (x: unknown): BaseCell => {
    if (x === null || x === undefined) return { kind: "empty" };
    if (typeof x === "number") return { kind: "number", value: x };
    if (typeof x === "boolean") return { kind: "bool", value: x };
    if (x instanceof Date) return { kind: "date", value: { ms: x.getTime(), time: false } };
    const s = String(x);
    const d = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?$/.exec(s);
    if (d) return { kind: "date", value: { ms: Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(d[4] ?? 0), Number(d[5] ?? 0)), time: d[4] !== undefined } };
    return { kind: "text", value: s };
  };
  return Array.isArray(v) ? { kind: "list", value: v.map(one) } : one(v);
}

export function queryBase(q: BaseQuery, of: BaseFiles): BaseResult {
  const text = q.text ?? (q.path ? of.text(q.path) : "");
  let base: Record<string, unknown> = {};
  try {
    const parsed: unknown = YAML.parse(text);
    if (parsed !== null && typeof parsed === "object") base = parsed as Record<string, unknown>;
  } catch {
    return { views: [], view: null, columns: [], groups: [], total: 0, problems: [{ kind: "notABase", detail: "", error: null }], properties: [] };
  }
  const views = (Array.isArray(base["views"]) ? base["views"] : []) as Record<string, unknown>[];
  const at = q.view === null ? 0 : Math.max(0, views.findIndex((v) => v["name"] === q.view));
  const view = views[at];
  const props = (base["properties"] ?? {}) as Record<string, { displayName?: string }>;
  const order = Array.isArray(view?.["order"]) ? (view["order"] as unknown[]).map(String) : ["file.name"];
  const ids = [...new Set([...order, ...q.extra])];
  const columns: BaseColumn[] = ids.map((id) => ({ id, name: props[id]?.displayName ?? null }));
  const paths = [...of.notes(), ...of.others()].filter((p) => passes(of, base["filters"], p) && passes(of, view?.["filters"], p));
  const formulas = (base["formulas"] ?? {}) as Record<string, unknown>;
  const rows: BaseRow[] = paths.map((p) => ({ path: p, note: isNote(p), cells: ids.map((id) => cell(of, p, id, formulas)) }));
  const by = view?.["groupBy"];
  const groupBy = typeof by === "string" ? by : by !== null && typeof by === "object" ? String((by as Record<string, unknown>)["property"] ?? "") : "";
  let groups: BaseGroup[] = [{ key: null, rows, summaries: ids.map(() => null) }];
  if (groupBy) {
    const keyed = new Map<string, { key: BaseCell; rows: BaseRow[] }>();
    for (const r of rows) {
      const key = cell(of, r.path, groupBy);
      const k = JSON.stringify(key);
      keyed.set(k, { key, rows: [...(keyed.get(k)?.rows ?? []), r] });
    }
    groups = [...keyed.values()].map((g) => ({ key: g.key, rows: g.rows, summaries: ids.map(() => null) }));
  }
  const properties = [...new Set(of.notes().flatMap((p) => Object.keys(propertiesOf(of.text(p)))))].sort();
  return {
    views: views.map((v) => ({ name: String(v["name"] ?? ""), kind: String(v["type"] ?? "table") })),
    view: view ? at : null,
    columns,
    groups,
    total: rows.length,
    problems: [],
    properties,
  };
}
