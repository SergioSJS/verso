// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a player's window with no tab lands (ADR 0124: "a player of the
// table arrives at the board"; the VTT review of 2026-12-22: a player who
// had just joined got an empty page and four icons). Pure: arrive.ts and the
// unit tests use the same answer.

import type { CampaignStatus, TableNow } from "../bindings";

const under = (root: string, path: string): boolean => root === "" || path.startsWith(`${root}/`);
const order = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** The tables a player may land at: the open ones, in the tree's order; none
 *  for anyone else (a game master's window opens as it was left). */
export function tablesToLand(c: Pick<CampaignStatus, "viewer" | "tables">): string[] {
  if (c.viewer !== "player") return [];
  return c.tables.filter((t) => t.open).map((t) => t.root).sort(order);
}

export type Landing = { kind: "board"; board: string; scene: string | null } | { kind: "page"; root: string };

/** Where to land: the board a table plays on now (`now`, by table, as the
 *  server answered her), else the first board she sees of the tables in
 *  order, else the first table's page, where *Entrar na Mesa* is. `files`:
 *  what the window lists — for a player, only what she may see. */
export function landing(roots: readonly string[], now: ReadonlyMap<string, TableNow | null | undefined>, files: readonly string[]): Landing | null {
  for (const r of roots) {
    const n = now.get(r);
    if (n && files.includes(n.board)) return { kind: "board", board: n.board, scene: n.scene };
  }
  for (const r of roots) {
    const first = files.filter((p) => /\.canvas$/i.test(p) && under(r, p)).sort(order)[0];
    if (first !== undefined) return { kind: "board", board: first, scene: null };
  }
  const root = roots[0];
  return root === undefined ? null : { kind: "page", root };
}
