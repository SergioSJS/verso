// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { hasCapability } from "../capabilities";
import { type DiceHost, diceBox } from "../dice/card";
import { isStatblockCode } from "./fence";
import type { DieLook } from "./inline";
import { renderStatblockHost } from "./render";

/** The statblocks of a note's card on a board, drawn as in the note's own
 *  tab (ADR 0099): a card of a creature showed its YAML. Their dice are the
 *  board's; their trackers are read-only, as a card writes to no note. A
 *  note embedded in the card names its own pictures and bases
 *  (`data-source`, readingClicks). */
export function drawStatblocks(root: HTMLElement, source: string, host: DiceHost): void {
  if (!hasCapability("statblocks")) return;
  const rolls = hasCapability("diceRolling");
  for (const code of root.querySelectorAll<HTMLElement>("pre > code")) {
    if (!isStatblockCode(code)) continue;
    const from = code.closest<HTMLElement>("[data-source]")?.dataset["source"] ?? source;
    const die = (notation: string, look?: DieLook): HTMLElement => diceBox({ kind: "roll", notation }, host, { ...look, popover: true });
    code.parentElement?.replaceWith(renderStatblockHost(code.textContent ?? "", { source: from, key: from, rolls, ...(rolls ? { dice: die } : {}) }));
  }
}
