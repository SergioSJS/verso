// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board written by another tool, in a layout that is not Obsidian's, stays
// out of its room until it is written in that one (ADR 0057 point 13: the
// room writes in it, and a file is rewritten only by the person, a diff
// shown). Nothing said so: a game master played on it alone, saw nobody's
// moves, and his save was refused over theirs (the play test of 2026-12-22).
// While it is so, a line over the board says it, with the way out: the same
// question a first save asks, and into the room right after it.

import { roomsHere } from "../collab";
import { h } from "../dom";
import { icon } from "../icons";
import { boardText } from "../strings";

/** What the line reads of the tab, and asks of it. */
export type RelayoutTab = {
  /** Kept out of its room by its layout alone, for one who may write it. */
  byLayout: boolean;
  room: unknown;
  /** The question with its diff, the rewrite, and into the room: whether it
   *  was done. */
  relayoutNow(): Promise<boolean>;
};

export class RelayoutBar {
  readonly el = h("div", "board-down board-relayout");
  private readonly go = h("button", "board-relayout-go");
  constructor(private readonly tab: RelayoutTab) {
    this.el.setAttribute("role", "status");
    this.el.hidden = true;
    this.go.type = "button";
    this.go.append(icon("users"), h("span", "", boardText.relayoutLive));
    this.go.addEventListener("click", () => void this.run());
    this.el.append(h("span", "board-relayout-say", boardText.relayoutAlone), this.go);
  }
  paint(): void {
    const out = (): boolean => this.tab.byLayout && this.tab.room === null;
    if (!out()) this.el.hidden = true;
    else void roomsHere().then((rooms) => (this.el.hidden = !(rooms && out())));
  }
  private async run(): Promise<void> {
    this.go.disabled = true;
    try {
      await this.tab.relayoutNow();
    } finally {
      this.go.disabled = false;
      this.paint();
    }
  }
}
