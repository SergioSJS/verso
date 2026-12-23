// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What two sequences share, in order (Myers' diff): the lines or the blocks of
// two versions of a text, each as a number. The engine's own
// (`crates/verso-core/src/sync/blocks.rs`), step for step, held to its answers
// by test/sync-vectors.json. Pure.

export const MAX_EDITS = 10_000;

/** Matched pairs of a diff of `a` and `b`, or null past `MAX_EDITS` (the
 *  engine's `matches`: the middle-snake bisection, step for step). */
export function matches(a: number[], b: number[]): [number, number][] | null {
  const out: [number, number][] = [];
  return diff(a, 0, b, 0, out) ? out : null;
}

function diff(a: number[], ao: number, b: number[], bo: number, out: [number, number][]): boolean {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  for (let k = 0; k < p; k++) out.push([ao + k, bo + k]);
  a = a.slice(p);
  b = b.slice(p);
  let s = 0;
  while (s < a.length && s < b.length && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  a = a.slice(0, a.length - s);
  b = b.slice(0, b.length - s);
  ao += p;
  bo += p;
  if (a.length > 0 && b.length > 0) {
    const cut = bisect(a, b);
    if (cut === undefined) return false;
    if (cut !== null) {
      const [x, y] = cut;
      if (!diff(a.slice(0, x), ao, b.slice(0, y), bo, out)) return false;
      if (!diff(a.slice(x), ao + x, b.slice(y), bo + y, out)) return false;
    }
  }
  for (let k = 0; k < s; k++) out.push([ao + a.length + k, bo + b.length + k]);
  return true;
}

/** Where the middle snake ends: null when nothing is shared, undefined
 *  past the bound. */
function bisect(a: number[], b: number[]): [number, number] | null | undefined {
  const n = a.length;
  const m = b.length;
  const maxD = Math.floor((n + m + 1) / 2);
  const offset = maxD;
  const length = 2 * maxD + 2;
  const v1 = new Array<number>(length).fill(-1);
  const v2 = new Array<number>(length).fill(-1);
  v1[offset + 1] = 0;
  v2[offset + 1] = 0;
  const delta = n - m;
  const front = delta % 2 !== 0;
  let k1start = 0;
  let k1end = 0;
  let k2start = 0;
  let k2end = 0;
  const limit = Math.floor(MAX_EDITS / 2) + 1;
  const at = (v: number[], i: number): number => (v[i] ?? -1);
  for (let d = 0; d < maxD; d++) {
    if (d > limit) return undefined;
    for (let k1 = -d + k1start; k1 <= d - k1end; k1 += 2) {
      const k1o = offset + k1;
      let x1 = k1 === -d || (k1 !== d && at(v1, k1o - 1) < at(v1, k1o + 1)) ? at(v1, k1o + 1) : at(v1, k1o - 1) + 1;
      let y1 = x1 - k1;
      while (x1 < n && y1 < m && a[x1] === b[y1]) {
        x1++;
        y1++;
      }
      v1[k1o] = x1;
      if (x1 > n) k1end += 2;
      else if (y1 > m) k1start += 2;
      else if (front) {
        const x2 = at(v2, offset + delta - k1);
        if (x2 !== -1 && x1 >= n - x2) return [x1, y1];
      }
    }
    for (let k2 = -d + k2start; k2 <= d - k2end; k2 += 2) {
      const k2o = offset + k2;
      let x2 = k2 === -d || (k2 !== d && at(v2, k2o - 1) < at(v2, k2o + 1)) ? at(v2, k2o + 1) : at(v2, k2o - 1) + 1;
      let y2 = x2 - k2;
      while (x2 < n && y2 < m && a[n - x2 - 1] === b[m - y2 - 1]) {
        x2++;
        y2++;
      }
      v2[k2o] = x2;
      if (x2 > n) k2end += 2;
      else if (y2 > m) k2start += 2;
      else if (!front) {
        const k1o = offset + delta - k2;
        const x1 = at(v1, k1o);
        if (x1 !== -1) {
          const y1 = offset + x1 - k1o;
          if (x1 >= n - x2) return [x1, y1];
        }
      }
    }
  }
  return null;
}
