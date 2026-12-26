// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tokens' auras on the board (ADR 0121 item 3's answer 8, built
// 2026-11-21): a disc per aura on the cards' plane, after the maps and the
// cards and before the tokens, so that each lies under every token and over
// its scene's map, and under the fog's veil and the sight's shade, which are
// drawn over the plane (a player sees an aura only where she sees the
// floor). Walls never cut it (as an area). Placed for the view the cards
// are laid out for; a pan moves the plane, not the discs: nothing is
// computed per frame; the discs are worked out again only when the cards
// are laid out again (`auras.ts discsOf`).

import { type JSX } from "react";
import { type Disc, discsOf } from "./auras";
import { type CanvasNode, type El } from "./model";
import { tokenOf } from "./token";

/** `#rrggbb` at `alpha`, as `rgba()` (no `color-mix`, whatever the web view). */
export function rgba(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** The discs' styles for a view: in the plane's pixels. */
export function discStyles(discs: readonly Disc[], scrollX: number, scrollY: number, z: number): { key: string; left: number; top: number; side: number; fill: string; ring: string }[] {
  return discs.map((d) => ({ key: `${d.id}:${d.n}`, left: (d.cx - d.r + scrollX) * z, top: (d.cy - d.r + scrollY) * z, side: 2 * d.r * z, fill: rgba(d.color, 0.16), ring: rgba(d.color, 0.7) }));
}

type Tok = { e: El; node: CanvasNode };

export function TokenAuras({ tokens, scrollX, scrollY, z }: { tokens: readonly Tok[]; scrollX: number; scrollY: number; z: number }): JSX.Element | null {
  // A few distances per token (50 tokens with two auras each: a few
  // microseconds, `test/auras.test.mjs`), drawn again with the cards.
  const discs = discsOf(
    tokens.flatMap(({ e, node }) => {
      const token = tokenOf(node);
      return token ? [{ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height, token }] : [];
    }),
  );
  if (discs.length === 0) return null;
  return (
    <>
      {discStyles(discs, scrollX, scrollY, z).map((d) => (
        <span key={d.key} className="board-token-aura" aria-hidden="true" data-aura={d.key} style={{ left: d.left, top: d.top, width: d.side, height: d.side, background: d.fill, boxShadow: `inset 0 0 0 2px ${d.ring}` }} />
      ))}
    </>
  );
}

/** `list` with `el` put at `at` (the first token's place on the plane). */
export function before(at: number, el: JSX.Element, list: readonly (JSX.Element | null)[]): (JSX.Element | null)[] {
  return [...list.slice(0, at), el, ...list.slice(at)];
}
