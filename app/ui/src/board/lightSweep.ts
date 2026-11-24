// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A light's polygon for who runs the scene (ADR 0121 item 11, C of
// 2026-11-20: the glow clipped by the walls that stop light). His window
// holds the walls and the lights already (a player's never does: she is
// drawn her glow from the squares the server serves her, `lightGlow.ts`),
// so his glow is drawn from a polygon made here: rays from the light to
// every wall end near it (and just either side of it) and at a few
// fixed angles for the round edge, each stopped at the nearest wall —
// the core's sweep family (`board_vision_sweep.rs`), drawn only, never
// judged. The core's lit squares are the judge; this is a picture of them.
//
// Light: walls far from the light are dropped by their box first; a
// polygon is made again only when its light, its walls or a door change
// (`lightGlow.ts` keeps it by a key).

/** A wall that stops light, on the board: x1, y1, x2, y2. */
export type Seg = readonly [number, number, number, number];

/** How many fixed rays round the edge: the arc between two is a chord,
 *  under the glow's soft fade. */
export const ARC_RAYS = 64;
/** Either side of a wall's end, in radians: the ray that grazes it and
 *  the one that passes. */
const EPS = 1e-4;

const TAU = Math.PI * 2;
const norm = (a: number): number => ((a % TAU) + TAU) % TAU;

/** How far along the ray from (ox, oy) of direction (dx, dy) it meets the
 *  segment, or Infinity. */
function hit(ox: number, oy: number, dx: number, dy: number, s: Seg): number {
  const ex = s[2] - s[0];
  const ey = s[3] - s[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const ax = s[0] - ox;
  const ay = s[1] - oy;
  const t = (ax * ey - ay * ex) / den;
  const u = (ax * dy - ay * dx) / den;
  return t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
}

/** The segments that may stop a light of radius `r` at (ox, oy): those
 *  whose box meets the light's and that pass within `r` of it. */
export function near(ox: number, oy: number, r: number, segs: readonly Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of segs) {
    if (Math.max(s[0], s[2]) < ox - r || Math.min(s[0], s[2]) > ox + r || Math.max(s[1], s[3]) < oy - r || Math.min(s[1], s[3]) > oy + r) continue;
    const ex = s[2] - s[0];
    const ey = s[3] - s[1];
    const len = ex * ex + ey * ey;
    const t = len > 0 ? Math.max(0, Math.min(1, ((ox - s[0]) * ex + (oy - s[1]) * ey) / len)) : 0;
    if (Math.hypot(s[0] + t * ex - ox, s[1] + t * ey - oy) <= r) out.push(s);
  }
  return out;
}

/** A light's polygon on the board, as x, y pairs: what it reaches within
 *  `r` among `segs`, in its cone (`angle` degrees wide round `facing`, 0
 *  east, 90 south; 360 all round). A cone's polygon starts at the light. */
export function lightPolygon(ox: number, oy: number, r: number, segs: readonly Seg[], angle = 360, facing = 0): number[] {
  if (!(r > 0)) return [];
  const walls = near(ox, oy, r, segs);
  const whole = !(angle < 360);
  const mid = norm((facing * Math.PI) / 180);
  const half = whole ? Math.PI : (Math.max(0, angle) * Math.PI) / 360;
  // Angles kept as offsets from the cone's start, so a cone that crosses
  // east sorts as one run.
  const start = norm(mid - half);
  const width = whole ? TAU : 2 * half;
  const offs: number[] = [];
  const keep = (a: number): void => {
    const o = norm(a - start);
    if (whole ? o < TAU : o <= width + 1e-12) offs.push(o);
  };
  for (let i = 0; i < ARC_RAYS; i++) keep(start + (i * TAU) / ARC_RAYS);
  for (const s of walls) {
    for (const [x, y] of [
      [s[0], s[1]],
      [s[2], s[3]],
    ] as const) {
      const a = Math.atan2(y - oy, x - ox);
      keep(a - EPS);
      keep(a);
      keep(a + EPS);
    }
  }
  // Where the light's circle meets a wall: the polygon's corner there (the
  // ray to one side ends on the wall, the next on the circle, and the line
  // between them cut the corner off).
  for (const s of walls) {
    const ex = s[2] - s[0];
    const ey = s[3] - s[1];
    const len = ex * ex + ey * ey;
    if (len < 1e-12) continue;
    const mx = s[0] - ox;
    const my = s[1] - oy;
    const b = mx * ex + my * ey;
    const disc = b * b - len * (mx * mx + my * my - r * r);
    if (disc <= 0) continue;
    for (const t of [(-b - Math.sqrt(disc)) / len, (-b + Math.sqrt(disc)) / len]) if (t > 0 && t < 1) keep(Math.atan2(my + t * ey, mx + t * ex));
  }
  if (!whole) offs.push(0, width);
  offs.sort((a, b) => a - b);
  const out: number[] = whole ? [] : [ox, oy];
  let last = -1;
  for (const o of offs) {
    if (o - last < 1e-9) continue;
    last = o;
    const a = start + o;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let t = r;
    for (const s of walls) {
      const h = hit(ox, oy, dx, dy, s);
      if (h < t) t = h;
    }
    out.push(ox + dx * t, oy + dy * t);
  }
  return out;
}

/** Whether the board point (x, y) lies inside a polygon of x, y pairs
 *  (even-odd). For the tests and the harness. */
export function inside(poly: readonly number[], x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i]!, poly[i + 1]!, poly[j]!, poly[j + 1]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}
