// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's auras (ADR 0121 item 3's answer 8, built 2026-11-21), with no
// DOM: zero, one or two rings round a token, under it, moving with it,
// never cut by a wall (as an area). Stored with the token on the board,
// `verso.token.auras`: `{radius, color, seen}` — the radius in cells of the
// scene's grid from the token's edge (said in the scene's units), a
// `#rrggbb`, and who sees it (`all`, `owner`: the token's owner and the
// game master, `gm`). Read as the core reads them
// (`crates/verso-core/src/token_aura.rs`): the server serves each viewer
// only the auras she sees, of the tokens she sees; the window draws what it
// holds. Only the game master's window writes them.

import { type Token } from "./token";

export type AuraSeen = "all" | "owner" | "gm";
export type Aura = { radius: number; color: string; seen: AuraSeen };

/** The key under `verso.token` (the core's `token_aura::KEY`). */
export const AURA_KEY = "auras";
/** The most auras a token has (the core's `MOST`). */
export const AURAS_MOST = 2;
/** The largest radius, in cells (the core's `RADIUS_MOST`). */
export const RADIUS_MOST = 60;

/** A radius as typed in the auras' dialog: a number above 0 (a comma for
 *  the point too), at most `RADIUS_MOST`; null when it does not read — the
 *  field says so and Aplicar waits (Fable 2026-11-21 board-ui M8). */
export function radiusOf(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(n) && n > 0 ? Math.min(RADIUS_MOST, n) : null;
}
export const SEENS: readonly AuraSeen[] = ["all", "owner", "gm"];
/** The colours offered (the areas' first, a light blue, a gold). */
export const AURA_COLORS = ["#2f9e44", "#1971c2", "#e8590c", "#9c36b5", "#f2c94c"] as const;
/** A new aura: one cell, green, seen by everyone. */
export const NEW_AURA: Aura = { radius: 1, color: AURA_COLORS[0], seen: "all" };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const COLOUR = /^#[0-9a-fA-F]{6}$/;
const KEYS = new Set(["radius", "color", "seen"]);

/** One aura as the core reads it, or null (never drawn: not served). */
export function auraOf(v: unknown): Aura | null {
  if (!isRecord(v) || Object.keys(v).some((k) => !KEYS.has(k))) return null;
  const r = v["radius"];
  const c = v["color"];
  const s = v["seen"];
  if (typeof r !== "number" || !Number.isFinite(r) || r <= 0 || r > RADIUS_MOST) return null;
  if (typeof c !== "string" || !COLOUR.test(c)) return null;
  if (s !== "all" && s !== "owner" && s !== "gm") return null;
  return { radius: r, color: c, seen: s };
}

/** A token's auras, at most two, those the core would read. */
export function aurasOf(t: Token): Aura[] {
  const v = t.rest[AURA_KEY];
  if (!Array.isArray(v)) return [];
  return v.map(auraOf).filter((a): a is Aura => a !== null).slice(0, AURAS_MOST);
}

/** The token with `list` as its auras (none: the key goes); each radius
 *  rounded to quarters of a cell and held to the bounds. */
export function withAuras(t: Token, list: readonly Aura[]): Token {
  const rest = { ...t.rest };
  const kept = list.slice(0, AURAS_MOST).map((a) => ({ radius: Math.max(0.25, Math.min(RADIUS_MOST, Math.round(a.radius * 4) / 4)), color: COLOUR.test(a.color) ? a.color.toLowerCase() : NEW_AURA.color, seen: a.seen }));
  if (kept.length > 0) rest[AURA_KEY] = kept;
  else delete rest[AURA_KEY];
  return { ...t, rest };
}

/** A disc to draw: its centre and radius in board units. */
export type Disc = { id: string; n: number; cx: number; cy: number; r: number; color: string; seen: AuraSeen };

/** The discs of the tokens' auras, largest first (a small one is never
 *  hidden under a large one of the same token): the radius from the
 *  token's edge, a cell being its box's width over its size in cells. */
export function discsOf(tokens: readonly { id: string; x: number; y: number; width: number; height: number; token: Token }[]): Disc[] {
  const out: Disc[] = [];
  for (const t of tokens) {
    const list = aurasOf(t.token);
    if (list.length === 0) continue;
    const cell = t.width / (t.token.size > 0 ? t.token.size : 1);
    const edge = Math.min(t.width, t.height) / 2;
    list.forEach((a, n) => out.push({ id: t.id, n, cx: t.x + t.width / 2, cy: t.y + t.height / 2, r: edge + a.radius * cell, color: a.color, seen: a.seen }));
  }
  return out.sort((a, b) => b.r - a.r);
}
