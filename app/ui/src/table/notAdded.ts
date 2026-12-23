// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Why a character did not go into the table's initiative list, from the
// server's refusal (`table_initiative.rs`): each says another thing to do.

/** On the list already, the list full, or refused for another reason. */
export type NotAdded = "there" | "full" | "refused";

export function whyNotAdded(e: { message: string }): NotAdded {
  if (e.message === "already on the list") return "there";
  return e.message === "the list is full" ? "full" : "refused";
}
