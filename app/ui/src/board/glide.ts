// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's move drawn gliding (the maintainer, 2026-11-18: "o movimento
// com WASD está seco, o token teleporta de um quadrado para outro"). Only
// how it is drawn: the token is where the room has it (the server judges
// every move, unchanged); what is drawn reaches it in `GLIDE_MS` from where
// it was drawn.
//
// - a step (a key's, another viewer's, a refused move's way back) glides
//   with a cubic ease that starts at the speed it was drawn moving: a key
//   held down steps on without a jolt, and a step that comes mid-glide goes
//   on from where the token is drawn, never back to where it was;
// - this viewer's own key step is judged by the room first: it only leans
//   `BUMP` units toward its cell until the room took it (`answered`, or the
//   next step of the same token, sent only once the room took this one),
//   then goes the rest; refused (`refused`), it comes back — so a step a
//   wall stops never seems to cross it. With no word from the room it goes
//   on after `HOLD_MS` (before that word is wired, see `answered`);
// - a jump longer than a few cells (a drop far away, an undo) is drawn at
//   once, as is any move while a pointer drags, and every move when the
//   viewer asked for less motion (`prefers-reduced-motion`).
//
// Drawn with the `translate` property (the element's own `transform` kept),
// once a frame while something glides; nothing runs at rest. Jogar's tokens
// only, with everything drawn round them (ring, plate, HUD:
// playTokens.tsx): the board draws its token cards where they are, in the
// frame its selection box and HUD are drawn (cards.tsx; 2026-11-19).

export const GLIDE_MS = 140;
/** The glide's length: `GLIDE_MS`, or a test's own (`__VERSO_TEST__.glideMs`,
 *  e2e/board-token-outline.spec.mjs: WebKit in Docker stalls about 150 ms
 *  after a key, longer than a whole glide, so its frames mid-glide are
 *  sampled on a longer one, the same code drawing them). */
export const glideMs = (): number => {
  const t = typeof window !== "undefined" ? (window as unknown as { __VERSO_TEST__?: { glideMs?: unknown } }).__VERSO_TEST__?.glideMs : undefined;
  return typeof t === "number" && t > 0 ? t : GLIDE_MS;
};
/** A lean toward the cell while the room judges, in board units. */
const BUMP = 6;
/** How long a lean waits for the room's word before it goes on: until the
 *  room's answers are told here, a short wait; once they are, a long one
 *  (a slow room's answer still comes first). */
const HOLD_MS = { told: 1500, untold: 90 } as const;
/** A refused step drawn back where it was: how long it waits for the room's
 *  state to bring the token back before it follows the token. */
const PIN_MS = 1500;
/** A move longer than this many token sides is drawn at once. */
const FAR = 2.5;

type P = { x: number; y: number };
type Seg = { t0: number; d: number; p0: P; v0: P; to: P };
type State = { at: P; seg: Seg | null; lean: { from: P; since: number } | null; pinned: number };
type Shown = { el: HTMLElement; scale: () => number };

const reduced = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Where a segment draws the token at `t`, and how fast (units per ms). */
export function segAt(s: Seg, t: number): { p: P; v: P; done: boolean } {
  const u = Math.min(1, Math.max(0, (t - s.t0) / s.d));
  if (u >= 1) return { p: s.to, v: { x: 0, y: 0 }, done: true };
  // Cubic Hermite from (p0, v0) to (to, 0).
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const d00 = 6 * u2 - 6 * u;
  const d10 = 3 * u2 - 4 * u + 1;
  const d01 = -6 * u2 + 6 * u;
  const at = (a: number, v: number, b: number): number => h00 * a + h10 * s.d * v + h01 * b;
  const sp = (a: number, v: number, b: number): number => (d00 * a + d10 * s.d * v + d01 * b) / s.d;
  return { p: { x: at(s.p0.x, s.v0.x, s.to.x), y: at(s.p0.y, s.v0.y, s.to.y) }, v: { x: sp(s.p0.x, s.v0.x, s.to.x), y: sp(s.p0.y, s.v0.y, s.to.y) }, done: false };
}

/** A segment from `p` (moving at `v`) to `to`: of `v` only what goes toward
 *  `to`, and no more than reaches it without passing it (a cubic with a
 *  start speed under three times the distance over the time never
 *  overshoots) — a token never seems to go past its cell, nor into a wall. */
export function segFrom(t0: number, p: P, v: P, to: P, d = glideMs()): Seg {
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  const len = Math.hypot(dx, dy);
  let v0 = { x: 0, y: 0 };
  if (len > 1e-6) {
    const along = (v.x * dx + v.y * dy) / len;
    const s = Math.min(Math.max(0, along), (3 * len) / d);
    v0 = { x: (dx / len) * s, y: (dy / len) * s };
  }
  return { t0, d, p0: p, v0, to };
}

const all = new Set<Glides>();
let told = false;

/** The room's answer to this window's move of `id` (`useMoves`): the lean
 *  goes on to its cell, or comes back. */
export function answered(id: string, ok: boolean): void {
  told = true;
  for (const g of all) g.answer(id, ok);
}

/** Until when some token is drawn on its way (`performance.now()` time),
 *  in every view: what changes with a token's place (its sight) lands with
 *  it, never ahead (the maintainer, 2026-11-18: "o contorno vai na frente,
 *  depois o token"). A lean waiting for the room counts to the end of its
 *  wait and the glide after it. */
export function glidingUntil(): number {
  let end = 0;
  for (const g of all) end = Math.max(end, g.until());
  return end;
}

/** Since when the tokens on their way now set out (`performance.now()`
 *  time; Infinity when none is): a fade beside them starts with them. */
export function glidingSince(t: number): number {
  let since = Infinity;
  for (const g of all) since = Math.min(since, g.since(t));
  return since;
}

/** The ease a token glides with from rest to rest (`segAt`'s cubic with no
 *  speed at either end): what a fade beside it follows. */
export const ease = (u: number): number => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

/** The tokens of one view, drawn gliding. */
export class Glides {
  private states = new Map<string, State>();
  private shown = new Map<string, Set<Shown>>();
  private expecting = new Map<string, number>();
  private frame = 0;
  private dragging = false;

  constructor(private readonly hold: number = HOLD_MS.untold) {
    all.add(this);
  }

  /** No longer drawn (its view gone). */
  close(): void {
    all.delete(this);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** A pointer drags: what moves now is drawn where it is. */
  setDragging(on: boolean): void {
    this.dragging = on;
  }

  /** This viewer pressed a step key on `id` (`*`: on the token selected,
   *  whichever moves next): its next move is a lean until the room's word. */
  expect(id: string): void {
    this.expecting.set(id, now());
  }

  /** The key moved nothing after all. */
  unexpect(id: string): void {
    this.expecting.delete(id);
  }

  /** Where the token `id` is now (board units; `side`: its size). A change
   *  since the last is drawn gliding. */
  place(id: string, x: number, y: number, side: number, still = false): void {
    const st = this.states.get(id);
    if (!st) {
      this.states.set(id, { at: { x, y }, seg: null, lean: null, pinned: 0 });
      return;
    }
    if (st.at.x === x && st.at.y === y) return;
    const from = st.at;
    const to = { x, y };
    const t = now();
    const asked = this.expecting.get(id) ?? this.expecting.get("*");
    this.expecting.delete(id);
    this.expecting.delete("*");
    if (still || this.dragging || reduced() || Math.hypot(x - from.x, y - from.y) > FAR * Math.max(side, 1)) {
      this.states.set(id, { at: to, seg: null, lean: null, pinned: 0 });
      this.apply(id, t);
      return;
    }
    const { p, v } = this.drawn(st, t);
    st.at = to;
    st.pinned = 0;
    if (asked !== undefined && t - asked < 1000) {
      // Own key step: lean toward the cell; the step before is taken (the
      // next goes only once the room took it).
      const len = Math.hypot(to.x - from.x, to.y - from.y);
      const k = Math.min(BUMP, len * 0.2) / Math.max(len, 1e-6);
      st.lean = { from, since: t };
      st.seg = segFrom(t, p, v, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }, glideMs() * 0.6);
    } else {
      st.lean = null;
      st.seg = segFrom(t, p, v, to);
    }
    // Drawn where it was at once, before the page is painted.
    this.apply(id, t);
    this.run();
  }

  /** Until when a token of this view is drawn on its way. */
  until(): number {
    let end = 0;
    for (const st of this.states.values()) {
      if (st.seg) end = Math.max(end, st.seg.t0 + st.seg.d);
      if (st.lean) end = Math.max(end, st.lean.since + (told ? HOLD_MS.told : this.hold) + glideMs());
    }
    return end;
  }

  /** Since when a token of this view still on its way at `t` set out. */
  since(t: number): number {
    let since = Infinity;
    for (const st of this.states.values()) {
      if (st.lean) since = Math.min(since, st.lean.since);
      else if (st.seg && st.seg.t0 + st.seg.d > t) since = Math.min(since, st.seg.t0);
    }
    return since;
  }

  /** The tokens no longer shown are forgotten. */
  keep(ids: ReadonlySet<string>): void {
    for (const id of this.states.keys()) if (!ids.has(id)) this.states.delete(id);
  }

  /** The room's word on `id`'s lean. */
  answer(id: string, ok: boolean): void {
    const st = this.states.get(id);
    if (!st?.lean) return;
    this.settle(st, ok, now());
  }

  /** A refusal was said: every lean comes back. */
  refused(): void {
    const t = now();
    for (const st of this.states.values()) if (st.lean) this.settle(st, false, t);
  }

  private settle(st: State, ok: boolean, t: number): void {
    const { p, v } = this.drawn(st, t);
    const back = st.lean!.from;
    st.lean = null;
    st.seg = segFrom(t, p, v, ok ? st.at : back);
    if (!ok) st.pinned = t + glideMs() + PIN_MS;
    this.run();
  }

  /** An element showing `id`, moved by the glide: `scale` turns board units
   *  into its own pixels. */
  show(id: string, el: HTMLElement, scale: () => number = () => 1): () => void {
    let set = this.shown.get(id);
    if (!set) this.shown.set(id, (set = new Set()));
    const s = { el, scale };
    set.add(s);
    this.apply(id, now());
    return () => {
      set.delete(s);
      el.style.translate = "";
    };
  }

  /** Where `id` is drawn, less where it is (board units). */
  offset(id: string, t = now()): P {
    const st = this.states.get(id);
    if (!st) return { x: 0, y: 0 };
    const { p } = this.drawn(st, t);
    return { x: p.x - st.at.x, y: p.y - st.at.y };
  }

  private drawn(st: State, t: number): { p: P; v: P } {
    if (!st.seg) return { p: st.at, v: { x: 0, y: 0 } };
    const { p, v } = segAt(st.seg, t);
    return { p, v };
  }

  private apply(id: string, t: number): void {
    const set = this.shown.get(id);
    if (!set || set.size === 0) return;
    const o = this.offset(id, t);
    for (const s of set) {
      const k = s.scale();
      const x = Math.round(o.x * k * 100) / 100;
      const y = Math.round(o.y * k * 100) / 100;
      s.el.style.translate = x === 0 && y === 0 ? "" : `${x}px ${y}px`;
    }
  }

  private run(): void {
    if (this.frame || typeof requestAnimationFrame !== "function") return;
    const tick = (): void => {
      this.frame = 0;
      const t = now();
      let busy = false;
      for (const [id, st] of this.states) {
        if (st.lean && t - st.lean.since > (told ? HOLD_MS.told : this.hold)) this.settle(st, true, t);
        if (st.seg && !st.lean && segAt(st.seg, t).done) {
          if (st.seg.to.x === st.at.x && st.seg.to.y === st.at.y) st.seg = null;
          else if (t > st.pinned) {
            // Refused, and the room's state never brought it back: it
            // follows the token.
            st.pinned = 0;
            st.seg = segFrom(t, st.seg.to, { x: 0, y: 0 }, st.at);
          }
        }
        busy ||= st.seg !== null;
        busy ||= st.lean !== null;
        this.apply(id, t);
      }
      if (busy) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
}
