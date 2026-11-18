// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Solo play's pure parts (ADR 0121 item 10, "solo and local play", decided
// 2026-11-18): no DOM. In a folder of this computer with no table the host
// works out sight (`verso_core::board_solo`) from the scene's elements as
// the window holds them; this says which elements those are, who the party
// is (the same rule as the core's, for the window's switch), and what the
// quick "Visão dos tokens" switch writes.
//
// The party (whose sight reveals in Explorar): the scene's tokens marked
// `verso.token.party: true`; when none is marked, every token with no
// public name (a game master gives a public name to what the players must
// not know by its note: the monsters). A server ignores the mark: at a
// table who sees through a token is its `vision.who` (decided 2026-11-18).

import { isFogItem, itemOf } from "./fog";
import { type El, nodeData } from "./model";
import { type Box, type Grid } from "./scene";
import { type Token, tokenOf } from "./token";

/** How far a token sees when the quick switch gives it sight: 12 cells. */
export const QUICK_CELLS = 12;

const centreIn = (e: { x: number; y: number; width: number; height: number }, b: Box): boolean => {
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return cx >= b.x && cy >= b.y && cx <= b.x + b.width && cy <= b.y + b.height;
};

/** The tokens of a scene, live, with their element. */
export function sceneTokens(els: readonly El[], box: Box): { el: El; token: Token }[] {
  return els.flatMap((e) => {
    if (e.isDeleted || !centreIn(e, box)) return [];
    const token = tokenOf(nodeData(e));
    return token ? [{ el: e, token }] : [];
  });
}

/** The scene's elements the host's sight reads, as JSON: its frame, its
 *  tokens and its fog strokes; nothing else of the board is sent. */
export function soloElements(els: readonly El[], scene: string, box: Box): string {
  const out = els.filter((e) => {
    if (e.isDeleted) return false;
    if (e.id === scene) return true;
    if (isFogItem(e)) return itemOf(e)?.of === scene;
    return centreIn(e, box) && tokenOf(nodeData(e)) !== null;
  });
  return JSON.stringify(out);
}

/** Whether a token is marked as the party's. */
export const isParty = (t: Token): boolean => t.rest["party"] === true;

/** The party's ids among a scene's tokens: the marked, else those with no
 *  public name. */
export function partyOf(tokens: readonly { el: { id: string }; token: Token }[]): string[] {
  const marked = tokens.filter((t) => isParty(t.token));
  const party = marked.length > 0 ? marked : tokens.filter((t) => !(t.token.name ?? "").trim());
  return party.map((t) => t.el.id);
}

/** The token marked as the party's, or not (the key left out when off). */
export function withParty(t: Token, on: boolean): Token {
  const rest = { ...t.rest };
  if (on) rest["party"] = true;
  else delete rest["party"];
  return { ...t, rest };
}

/** The range the quick switch gives, in the grid's units (12 cells; null
 *  with no grid: unlimited, as a token with no range sees). */
export const quickRange = (grid: Grid | null): number | null => (grid ? Math.round(QUICK_CELLS * grid.distance * 100) / 100 : null);

/** What the quick switch writes to the scene's tokens: the party's tokens
 *  with no vision yet are given the quick range; the party is marked when
 *  it came from the fallback rule (so a later public name changes nothing).
 *  Returns each token to change, by element id. */
export function quickVision(tokens: readonly { el: { id: string }; token: Token }[], grid: Grid | null): Map<string, Token> {
  const party = new Set(partyOf(tokens));
  const range = quickRange(grid);
  const out = new Map<string, Token>();
  for (const t of tokens) {
    if (!party.has(t.el.id)) continue;
    let next = isParty(t.token) ? t.token : withParty(t.token, true);
    if (!("vision" in next.rest) && range !== null) next = { ...next, rest: { ...next.rest, vision: { range } } };
    if (next !== t.token) out.set(t.el.id, next);
  }
  return out;
}
