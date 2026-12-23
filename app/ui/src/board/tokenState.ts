// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The states the game master marks on a token (`verso.token.marks`, ADR
// 0121 item 4, built 2026-12-22 after the play test: a creature at 0 hit
// points looked like every other). A short list of its own, no system's:
// each an icon in a disc inside the token's square, at its sides, where the
// round face leaves the square empty (a token draws nothing outside it, the
// decision of 2026-11-24); *Morto* greys the whole face under a skull. Put
// by hand, never by the hit points: whoever sees the token sees them, so a
// number is never told by one. The core serves only the ids it knows
// (`canvas_token::MARKS`, the same list).

export const MARKS = ["dead", "prone", "asleep", "stunned", "bound", "afraid", "poisoned", "focus", "marked"] as const;
export type Mark = (typeof MARKS)[number];

/** Each mark's drawing (16 × 16, stroked) and its disc's colour, dark
 *  enough for the white drawing over it. */
export const MARK_LOOK: Record<Mark, { d: string; color: string }> = {
  dead: { d: "M8 2.2a5 5 0 0 0-3.2 8.9V13h6.4v-1.9A5 5 0 0 0 8 2.2zM6 7.6h.01M10 7.6h.01M7 13v-1.6M9 13v-1.6", color: "#26262b" },
  prone: { d: "M8 2.5V9M5 6.2 8 9.2l3-3M3 13h10", color: "#7a4a17" },
  asleep: { d: "M4.5 4h7l-7 8h7", color: "#3b4a8f" },
  stunned: { d: "M8 8.4a.9.9 0 1 1 .9-1 2.4 2.4 0 1 1-2.6-2.2 4 4 0 1 1-2.5 5.6", color: "#8a5a00" },
  bound: { d: "M5.5 3v10M10.5 3v10M3 5.5h10M3 10.5h10", color: "#5b5f66" },
  afraid: { d: "M8 3v6.2M8 12.6h.01", color: "#8a2f63" },
  poisoned: { d: "M8 2.5s4 4.2 4 7a4 4 0 0 1-8 0c0-2.8 4-7 4-7z", color: "#2f7a32" },
  focus: { d: "M8 3a5 5 0 1 0 0 10A5 5 0 1 0 8 3M8 8h.01", color: "#1f6f86" },
  marked: { d: "M8 2.6l1.7 3.4 3.8.6-2.8 2.7.7 3.8L8 11.3l-3.4 1.8.7-3.8-2.8-2.7 3.8-.6z", color: "#a02c22" },
};

export const isMark = (v: string): v is Mark => (MARKS as readonly string[]).includes(v);

/** The marks of a token's `marks` as written, in the list's order, each
 *  once; an id this version does not know is kept after them, never drawn
 *  (a file of a newer one loses nothing by a write here). */
export function marksOf(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const said = [...new Set(v.filter((x): x is string => typeof x === "string" && x !== "" && x.length <= 32))].slice(0, 16);
  return [...MARKS.filter((m) => said.includes(m)), ...said.filter((m) => !isMark(m))];
}

/** The marks with `m` put on, or taken off. */
export const withMark = (marks: readonly string[], m: Mark): string[] => marksOf(marks.includes(m) ? marks.filter((x) => x !== m) : [...marks, m]);

/** Where the discs stand in a token `side` px wide whose name's strip takes
 *  `foot` px: their middles from its corner and their radius, down the right
 *  side and then the left, three each; on a token too small for a drawing
 *  one dot says there is something to read. */
export function markSpots(count: number, side: number, foot: number): { r: number; at: [number, number][]; dot: boolean } {
  if (count === 0 || side < 10) return { r: 0, at: [], dot: false };
  if (side < 26) return { r: Math.max(2, side * 0.14), at: [[side - Math.max(2, side * 0.14), Math.max(2, side * 0.14)]], dot: true };
  const r = Math.min(13, Math.max(5.5, side * 0.14));
  const room = side - foot - 2 * r;
  // As many a side as stand apart, three at most.
  const rows = room / 2 >= 1.8 * r ? 3 : 2;
  const at: [number, number][] = [];
  for (let i = 0; i < Math.min(count, 2 * rows); i++) at.push([i < rows ? side - r : r, r + (room * (i % rows)) / (rows - 1)]);
  return { r, at, dot: false };
}

const paths = new Map<string, Path2D>();
const pathOf = (d: string): Path2D => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};

function glyph(ctx: CanvasRenderingContext2D, m: Mark, cx: number, cy: number, size: number): void {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 16, size / 16);
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.stroke(pathOf(MARK_LOOK[m].d));
  ctx.restore();
}

/** The marks drawn over a token's face: its box at (`x`, `y`), `side`
 *  device pixels wide, `foot` of them its name's strip. */
export function drawMarks(ctx: CanvasRenderingContext2D, marks: readonly string[], x: number, y: number, side: number, foot: number, dpr: number): void {
  const known = marks.filter(isMark);
  if (known.length === 0) return;
  if (known.includes("dead")) {
    // The face without its colours, dark, a skull over it.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + side / 2, y + side / 2, side / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "#808080";
    ctx.fillRect(x, y, side, side);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(20, 20, 24, 0.55)";
    ctx.fillRect(x, y, side, side);
    ctx.restore();
    if (side >= 10 * dpr) glyph(ctx, "dead", x + side / 2, y + (side - foot) / 2, side * 0.62);
  }
  const rest = known.filter((m) => m !== "dead");
  const spots = markSpots(rest.length, side / dpr, foot / dpr);
  spots.at.forEach(([sx, sy], i) => {
    const m = rest[i]!;
    const [cx, cy, r] = [x + sx * dpr, y + sy * dpr, spots.r * dpr];
    ctx.beginPath();
    ctx.arc(cx, cy, r - dpr / 2, 0, Math.PI * 2);
    ctx.fillStyle = MARK_LOOK[m].color;
    ctx.fill();
    ctx.lineWidth = dpr;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.stroke();
    if (!spots.dot) glyph(ctx, m, cx, cy, r * 1.5);
  });
}

/** What a bar's field says: `-9` and `+3` take and give, `12` sets, and
 *  what is taken or given may be a part or a multiple of what was rolled:
 *  `-9/2` takes 4 (rounded down), `-9*2` takes 18. Null when it says none
 *  of them; `12/20` with no sign is no sum: it reads as 12 of 20. */
export function amountOf(text: string): { by: number } | { to: number } | null {
  const m = /^\s*([-−–+]?)\s*(\d{1,6})\s*(?:([/÷*×x])\s*(\d{1,3})\s*)?$/i.exec(text);
  if (!m) return null;
  let n = Number(m[2]);
  if (m[3]) {
    const by = Number(m[4]);
    if (m[1] === "" || by === 0) return null;
    n = m[3] === "/" || m[3] === "÷" ? Math.floor(n / by) : n * by;
    if (n > 999_999) return null;
  }
  return m[1] === "" ? { to: n } : { by: m[1] === "+" ? n : -n };
}

/** What the − and + beside the field take and give: 1 with nothing typed,
 *  else the number or the sum typed, whatever its sign (`-9/2` and − is 4);
 *  null when what is typed gives none. */
export function stepOf(draft: string | null): number | null {
  const bare = (draft ?? "").replace(/^\s*[-−–+]/, "").trim();
  if (bare === "") return 1;
  const a = amountOf(`+${bare}`);
  return a && "by" in a ? a.by : null;
}
