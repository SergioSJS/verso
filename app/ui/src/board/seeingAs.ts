// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the game master's token view ("Vendo como Bia", ADR 0121 item 10)
// draws of the tokens in Jogar: only those the token sees, by the rule the
// server serves its player (`board_solo::served`, `table_sight`): a token
// whose centre's square is in sight, and not hidden from the players; the
// token itself always. Pure.

import { type Box } from "./scene";

/** The sight a token view shows: its scene's squares (`bits`, row by row,
 *  `cols × rows` of side `step` from the scene's corner); null bits: it
 *  sees nothing. */
export type Sees = { token: string; scene: string; box: Box; cols: number; rows: number; step: number; bits: Uint8Array | null };

/** Whether the token view `s` draws a token whose box is `at`. */
export function seenBy(s: Sees, t: { id: string; hidden: boolean; at: { left: number; top: number; width: number; height: number } }): boolean {
  if (t.id === s.token) return true;
  if (t.hidden || !s.bits || s.step <= 0) return false;
  const c = Math.floor((t.at.left + t.at.width / 2 - s.box.x) / s.step);
  const r = Math.floor((t.at.top + t.at.height / 2 - s.box.y) / s.step);
  if (!(c >= 0 && r >= 0 && c < s.cols && r < s.rows)) return false;
  return s.bits[r * s.cols + c] === 1;
}
