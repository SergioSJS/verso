// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** What the game master does to several tokens selected at once (Shift +
 *  a click or a drag in Tokens mode), from the right click's menu on one of
 *  them: each act is one step of the board's history (2026-12-22). */
export type TokenGroup = {
  /** Shown to the players: the hidden sign off, and a face for one that has none. */
  show: (ids: readonly string[]) => void;
  hide: (ids: readonly string[]) => void;
  /** At the end of the table's initiative list, in the board's order. */
  initiative: (ids: readonly string[]) => void;
  /** Off this board; the notes stay in the folder. */
  remove: (ids: readonly string[]) => void;
};
