// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board made by an import, its ids its own (ADR 0121, the copy and paste
// of a scene, 2026-11-19). The importers (Watabou's dungeon, house and
// village; Universal VTT) build every board with the same ids
// (`wb-scene`, `wb-map`, `uv-scene`…): two imported boards then shared
// them, and a scene pasted from one into the other named the other's map.
// Each import now ends its ids with a tag of its own, every reference to
// them changed with them (a scene's map, an edge's ends, a drawn element's
// frame, a house's floors). The builders stay as they are (the same file
// gives the same board in their tests). Pure.

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Words a board writes that are never an id. */
const WORDS = new Set(["text", "originalText", "label", "file", "url", "name", "key", "type"]);

/** A tag of six letters and digits. */
export function importTag(random: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < 6; i++) out += Math.floor(random() * 36).toString(36);
  return out;
}

/** `doc` (a board: `nodes`, `edges`, `verso.drawing`) with every id of a
 *  node, an edge or a drawn element ending in `-<tag>`, and every value
 *  anywhere in it that names one of them changed alike. */
export function freshIds<T>(doc: T, tag: string): T {
  if (!isRecord(doc)) return doc;
  const ids = new Map<string, string>();
  const take = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const e of list) if (isRecord(e) && typeof e["id"] === "string") ids.set(e["id"], `${e["id"]}-${tag}`);
  };
  take(doc["nodes"]);
  take(doc["edges"]);
  if (isRecord(doc["verso"])) take(doc["verso"]["drawing"]);
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return ids.get(v) ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (!isRecord(v)) return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = WORDS.has(k) ? x : walk(x);
    return out;
  };
  return walk(doc) as T;
}
