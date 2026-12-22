// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The server updated under an open page, said by the window: a toast that
// leaves by itself and a line in the list, each with the reload. When to
// reload is the person's to say, but for a piece that no longer exists
// (web/staleBuild.ts).

import { ui } from "../dom";
import { reloadWindow } from "../keys";
import { t } from "../strings";
import { flash, notify, onAct, settle, withdraw } from "./index";
import { notifyStrings } from "./strings";

const KEY = "server-build";

function reload(): void {
  void reloadWindow().then((ok) => {
    if (ok) return;
    // Something typed could not be saved: the window stays, and says so.
    flash("warning", notifyStrings().serverUpdated, t.reloadNotDone, action());
    ui.status.textContent = t.reloadNotDone;
  });
}

const action = () => [{ label: notifyStrings().reload, act: "reload-page" }];

export const serverUpdate = {
  say(commit: string): void {
    onAct("reload-page", reload);
    const s = notifyStrings();
    notify({ kind: "updates", key: KEY, state: commit, level: "info", title: s.serverUpdated, sentence: s.serverUpdatedWhy, actions: action() });
  },
  unsay(): void {
    settle(KEY, "served");
    withdraw([KEY]);
  },
  reload,
};
