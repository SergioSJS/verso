// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whether the person runs the table's play at `path` (ADR 0121 item 22, T9c):
// the game master, or a co-game-master the game master marked at the table
// that holds it. What the board shows of the tools — tokens, scenes, walls,
// doors, the initiative's controls — asks this one question; the server
// decides every action whatever the window showed (`Action::Run`).

import { seat } from "../access";
import { coMasterAt } from "../campaign";

export function runsAt(path: string): boolean {
  return seat() === "master" || coMasterAt(path);
}
