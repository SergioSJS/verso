// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Playing at a table (ADR 0110 phase 2, roadmap V.43), installed once by
// the window: a player's window hears what the game master shows and what
// is revealed to it; a notice's *See on the dashboard* opens the table's
// folder page, where the dashboard is.

import { openFolder, openNote } from "../layout/spaces";
import { onAct } from "../notify";
import { hearNews } from "./news";
import { hearShown, setShownOpener } from "./show";
import { hearSummon, hearTeleport } from "./where";

let installed = false;

export function installPlay(): void {
  if (installed) return;
  installed = true;
  setShownOpener((path) => void openNote(path, false));
  hearShown();
  hearNews();
  // The game master's call to a scene (ADR 0121 item 13).
  hearSummon();
  hearTeleport();
  onAct("dashboard", (root) => openFolder(root ?? ""));
}
