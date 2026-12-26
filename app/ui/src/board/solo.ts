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

/** How far a token sees in the dark when the quick switch gives it sight
 *  (its darkvision, decided 2026-11-21): 12 cells. */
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
  // Each element written once per version (a scene's frame holds its
  // walls, thousands of them: written again only when it changes, not at
  // every token's step).
  const parts = out.map((e) => {
    if (typeof e["version"] !== "number" || typeof e["versionNonce"] !== "number") return JSON.stringify(e);
    const key = `${e.id}\u0000${String(e["version"])}\u0000${String(e["versionNonce"])}`;
    let j = written.get(key);
    if (j === undefined) {
      j = JSON.stringify(e);
      if (written.size >= WRITTEN_MOST) written.clear();
      written.set(key, j);
    }
    return j;
  });
  return `[${parts.join(",")}]`;
}

const written = new Map<string, string>();
const WRITTEN_MOST = 4096;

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

/** The darkvision the quick switch gives, in the grid's units (12 cells;
 *  null with no grid: none, a token then sees only what is lit). */
export const quickRange = (grid: Grid | null): number | null => (grid ? Math.round(QUICK_CELLS * grid.distance * 100) / 100 : null);

/** What the quick switch writes to the scene's tokens: the party's tokens
 *  with no vision yet are given the quick darkvision (in light they see
 *  their whole line of sight, ADR 0121 item 11); the party is marked when
 *  it came from the fallback rule (so a later public name changes nothing).
 *  At a table the party is the players' own tokens, `players` naming them:
 *  their characters have a public name, so the fallback gave sight to the
 *  unnamed creatures and none to them (2026-12-22); they need no mark.
 *  Returns each token to change, by element id. */
export function quickVision(tokens: readonly { el: { id: string }; token: Token }[], grid: Grid | null, players: ReadonlySet<string> = new Set()): Map<string, Token> {
  const theirs = tokens.some((t) => players.has(t.el.id));
  const party = theirs ? new Set(tokens.filter((t) => players.has(t.el.id) || isParty(t.token)).map((t) => t.el.id)) : new Set(partyOf(tokens));
  const darkvision = quickRange(grid);
  const out = new Map<string, Token>();
  for (const t of tokens) {
    if (!party.has(t.el.id)) continue;
    let next = theirs || isParty(t.token) ? t.token : withParty(t.token, true);
    if (!("vision" in next.rest) && darkvision !== null) next = { ...next, rest: { ...next.rest, vision: { darkvision } } };
    if (next !== t.token) out.set(t.el.id, next);
  }
  return out;
}

/** A scene's squares as solo Explorar answers them: its raster and the
 *  squares covered to the party (neither in sight, nor explored, painted
 *  or never painted in a scene with vision). */
export type ExploreSquares = { x: number; y: number; step: number; cols: number; rows: number; covered: Uint8Array };

/** The teleport points solo Explorar draws (ADR 0121 item 21, gate B2; the
 *  core's `SceneFog::shows_point`, what a player is served): those of
 *  `scene` shown to the players and standing on a square that is not
 *  covered — in sight, or explored. A point off the raster is not drawn. */
export function explorePoints<P extends { x: number; y: number; scene: string; shown: boolean }>(points: readonly P[], scene: string, sq: ExploreSquares): P[] {
  return points.filter((p) => {
    if (p.scene !== scene || !p.shown) return false;
    const c = (p.x - sq.x) / sq.step;
    const r = (p.y - sq.y) / sq.step;
    if (!(Number.isFinite(c) && Number.isFinite(r)) || c < 0 || r < 0) return false;
    const q = Math.floor(c);
    const w = Math.floor(r);
    return q < sq.cols && w < sq.rows && sq.covered[w * sq.cols + q] !== 1;
  });
}
