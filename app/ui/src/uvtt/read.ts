// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Reading a Universal VTT file (ADR 0121 item 7, step T9): `.dd2vtt`,
// `.uvtt`, `.df2vtt`, the JSON that Dungeondraft, DungeonFog and Dungeon
// Alchemist export. Written from the format's public description
// (arkenforge.com/universal-vtt-files); no code of any other program is
// copied. Pure: no DOM, no IO.
//
//   resolution  { map_origin, map_size, pixels_per_grid }  (lengths in squares)
//   line_of_sight, objects_line_of_sight   lists of polylines of points
//   portals     [{ position, bounds: [a, b], rotation, closed, freestanding }]
//   lights      [{ position, range, intensity, color, shadows }]  (range in squares)
//   image       base64 of a PNG or a WebP
//
// A point is `{x, y}` (what the exporters write) or `[x, y]` (what the page
// shows). The picture stays the base64 string it came as: it is written as
// a file as it is, and never decoded or held twice (the lightest design,
// ADR 0121 item 7 "Measured (T9)").

import { MAX_CELL, MIN_CELL } from "../board/scene";

/** The most bytes of one file read. The picture is 3/4 of it, so under the
 *  32 MB a file of the folder may be (`MAX_IMAGE_BYTES`); measured in item 7. */
export const MAX_UVTT_BYTES = 40 * 1024 * 1024;

/** The longest side of a map, in squares, and of its card, in board units. */
export const MAX_SQUARES = 1000;
export const MAX_SIDE = 100000;

export type Pt = [number, number];
/** A wall, in squares from the picture's corner. */
export type Seg = [number, number, number, number];
export type Portal = { line: Seg; closed: boolean };
/** A light of the file (ADR 0121 item 11, DECIDED 2026-11-21: imported as
 *  the scene's lights): its place in squares from the picture's corner, its
 *  range in squares, its colour `#rrggbb` (none: warm) and its intensity
 *  when the file gives one. */
export type UvLight = { at: Pt; range: number; color: string | null; intensity: number | null };

export type Uvtt = {
  /** Squares the map is wide and tall; the picture's card is that times `cell`. */
  squares: [number, number];
  /** Pixels (board units) a square is. */
  cell: number;
  origin: Pt;
  segments: Seg[];
  portals: Portal[];
  /** The file's lights, brought in as the scene's lights. */
  lights: UvLight[];
  /** Lights this reading could not use (no place, no range). */
  lightsSkipped: number;
  /** Portals this reading could not use (no two ends). */
  skipped: number;
  /** The picture, base64, as the file had it. */
  image: string;
  imageKind: "png" | "webp";
};

export type Why = "notJson" | "notUvtt" | "noImage" | "badImage" | "badResolution" | "tooBig";
export type Read = ({ ok: true } & Uvtt) | { ok: false; why: Why };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A point of the file: `{x, y}` or `[x, y]`. */
export function pointOf(v: unknown): Pt | null {
  if (Array.isArray(v) && v.length >= 2 && finite(v[0]) && finite(v[1])) return [v[0], v[1]];
  if (isRecord(v) && finite(v["x"]) && finite(v["y"])) return [v["x"], v["y"]];
  return null;
}

/** The file's text split into the picture and the rest of it, so the rest
 *  is parsed alone: the 30 MB of base64 are never copied by the parser. Null
 *  when the picture is not found as a plain string (an escape in it, an
 *  unusual layout): the whole text is parsed instead. */
function split(text: string): { rest: unknown; image: string } | null {
  const m = /"image"\s*:\s*"/.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = text.indexOf('"', start);
  if (end < 0) return null;
  const image = text.slice(start, end);
  if (image.includes("\\")) return null;
  try {
    return { rest: JSON.parse(`${text.slice(0, m.index)}"image":""${text.slice(end + 1)}`), image };
  } catch {
    return null;
  }
}

/** What a base64 picture is, from its first bytes. */
export function kindOf(b64: string): "png" | "webp" | null {
  let head: string;
  try {
    head = atob(b64.slice(0, 16));
  } catch {
    return null;
  }
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
  return null;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** A polyline's segments: repeated points dropped, and the points that lie
 *  on the line between their neighbours (a straight wall written in many
 *  pieces is one segment). */
export function segmentsOf(poly: readonly Pt[]): Seg[] {
  const pts: Pt[] = [];
  for (const p of poly) {
    const last = pts[pts.length - 1];
    if (!last || !near(last[0], p[0]) || !near(last[1], p[1])) pts.push(p);
  }
  const keep: Pt[] = [];
  for (const p of pts) {
    for (;;) {
      const b = keep[keep.length - 1];
      const a = keep[keep.length - 2];
      if (!a || !b) break;
      const cross = (b[0] - a[0]) * (p[1] - b[1]) - (b[1] - a[1]) * (p[0] - b[0]);
      const dot = (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]);
      if (Math.abs(cross) < 1e-9 && dot > 0) keep.pop();
      else break;
    }
    keep.push(p);
  }
  const out: Seg[] = [];
  for (let i = 0; i + 1 < keep.length; i++) out.push([keep[i]![0], keep[i]![1], keep[i + 1]![0], keep[i + 1]![1]]);
  return out;
}

function polylines(v: unknown, out: Seg[]): void {
  if (!Array.isArray(v)) return;
  for (const poly of v) {
    if (!Array.isArray(poly)) continue;
    const pts: Pt[] = [];
    for (const p of poly) {
      const q = pointOf(p);
      if (q) pts.push(q);
    }
    out.push(...segmentsOf(pts));
  }
}

/** A light's colour as the exporters write it — `AARRGGBB` (Dungeondraft:
 *  `ffeccd8b`) or `RRGGBB`, with or without `#` — as `#rrggbb`; null for
 *  anything else. */
export function colourOf(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/^#/, "");
  if (!/^[0-9a-fA-F]+$/.test(s)) return null;
  if (s.length === 8) return `#${s.slice(2).toLowerCase()}`;
  if (s.length === 6) return `#${s.toLowerCase()}`;
  return null;
}

/** The file's lights: those with a place and a range above 0. */
function lightsOf(v: unknown): { lights: UvLight[]; skipped: number } {
  const lights: UvLight[] = [];
  let skipped = 0;
  for (const l of Array.isArray(v) ? v : []) {
    const at = isRecord(l) ? pointOf(l["position"]) : null;
    const range = isRecord(l) ? l["range"] : null;
    if (!at || !isRecord(l) || !finite(range) || range <= 0) {
      skipped++;
      continue;
    }
    const i = l["intensity"];
    lights.push({ at, range, color: colourOf(l["color"]), intensity: finite(i) && i >= 0 ? i : null });
  }
  return { lights, skipped };
}

/** Read the text of a file. `size` is the file's size in bytes (the bound is
 *  checked before anything is parsed). */
export function readUvtt(text: string, size: number = text.length): Read {
  if (size > MAX_UVTT_BYTES) return { ok: false, why: "tooBig" };
  const parts = /^\s*\{/.test(text) ? split(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) : null;
  let root: unknown;
  let image: string | null = null;
  if (parts) {
    root = parts.rest;
    image = parts.image;
  } else {
    try {
      root = JSON.parse(text.replace(/^﻿/, ""));
    } catch {
      return { ok: false, why: "notJson" };
    }
  }
  if (!isRecord(root)) return { ok: false, why: "notUvtt" };
  const res = root["resolution"];
  if (!isRecord(res) || (root["line_of_sight"] === undefined && root["portals"] === undefined && root["image"] === undefined)) return { ok: false, why: "notUvtt" };
  const size2 = pointOf(res["map_size"]);
  const cell = res["pixels_per_grid"];
  if (!size2 || !finite(cell) || size2[0] <= 0 || size2[1] <= 0 || size2[0] > MAX_SQUARES || size2[1] > MAX_SQUARES || cell < MIN_CELL || cell > MAX_CELL) return { ok: false, why: "badResolution" };
  if (size2[0] * cell > MAX_SIDE || size2[1] * cell > MAX_SIDE) return { ok: false, why: "badResolution" };
  if (image === null) image = typeof root["image"] === "string" ? root["image"] : null;
  if (image === null || image === "") return { ok: false, why: "noImage" };
  if (image.startsWith("data:")) image = image.slice(image.indexOf(",") + 1);
  const imageKind = kindOf(image);
  if (!imageKind) return { ok: false, why: "badImage" };
  const segments: Seg[] = [];
  polylines(root["line_of_sight"], segments);
  polylines(root["objects_line_of_sight"], segments);
  const portals: Portal[] = [];
  let skipped = 0;
  for (const p of Array.isArray(root["portals"]) ? root["portals"] : []) {
    const b = isRecord(p) && Array.isArray(p["bounds"]) ? p["bounds"] : [];
    const a = pointOf(b[0]);
    const c = pointOf(b[1]);
    if (!a || !c || (near(a[0], c[0]) && near(a[1], c[1]))) {
      skipped++;
      continue;
    }
    portals.push({ line: [a[0], a[1], c[0], c[1]], closed: !isRecord(p) || p["closed"] !== false });
  }
  const lit = lightsOf(root["lights"]);
  return {
    ok: true,
    squares: size2,
    cell,
    origin: pointOf(res["map_origin"]) ?? [0, 0],
    segments,
    portals,
    lights: lit.lights,
    lightsSkipped: lit.skipped,
    skipped,
    image,
    imageKind,
  };
}
