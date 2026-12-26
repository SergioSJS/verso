// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's window with no tab to bring back lands at the table: on the
// board it is playing, her token in view, else on the table's page (the VTT
// review of 2026-12-22: who had just joined got an empty page, and had to
// know that the first of four icons lists files). Only a window with no tab
// at all, and only until she opens something herself: nobody is moved from
// where she is. What may be opened is the server's answer to her
// (`table_dashboard`'s `now`) and her own list of files (arriveRule.ts).

import { listen } from "@tauri-apps/api/event";
import { campaign, loadCampaign } from "../campaign";
import { commands, type TableNow } from "../bindings";
import { allFiles, currentFolder, popout, secondary } from "../folder";
import { openFolder, paneToOpenIn, spaces } from "../layout/spaces";
import { landing, tablesToLand } from "./arriveRule";
import { askPlay } from "./where";

/** The most tables asked where they play: a folder has one, seldom more. */
const ASKED = 4;
/** How long a window waits for its folder's table to be known: a synced
 *  folder learns it from its first pass over the link. */
const WAIT_MS = 20_000;

/** The landing waited for: the folder it is for; null once done. */
let waiting: { folder: string; until: number } | null = null;
let hearing = false;

const empty = (): boolean => spaces.every((s) => s.layout.panes().every((p) => p.leaves.length === 0));
const mine = (w: typeof waiting): boolean => w !== null && w === waiting && w.folder === currentFolder && Date.now() < w.until && empty();

async function land(): Promise<void> {
  const w = waiting;
  if (!mine(w)) return void (waiting = null);
  const roots = tablesToLand(campaign());
  if (roots.length === 0) return;
  const now = new Map<string, TableNow | null>();
  for (const r of roots.slice(0, ASKED)) {
    const d = await commands.tableDashboard(r).catch(() => null);
    if (d?.status === "ok") now.set(r, d.data.now ?? null);
  }
  // Something was opened while the server answered: hers wins.
  if (!mine(w)) return;
  waiting = null;
  const to = landing(roots, now, allFiles);
  if (!to) return;
  if (to.kind === "page") return openFolder(to.root);
  // The list of files she may have pulled out meanwhile stays out: the
  // board comes behind it.
  // Where the table plays is where the game master looks: with the party in
  // another scene of the board, she comes in at her token, not there.
  if (to.scene !== null) askPlay({ board: to.board, scene: to.scene, focus: "mine", rect: null, called: false, back: null, arriving: true });
  paneToOpenIn().open(to.board);
}

/** The folder is shown, its tabs brought back: with none, a player lands.
 *  `known`: the folder's tables have been asked. */
export function arriveAtTable(known: Promise<unknown>): void {
  waiting = null;
  if (popout || secondary || !empty()) return;
  const w = (waiting = { folder: currentFolder, until: Date.now() + WAIT_MS });
  if (!hearing) {
    hearing = true;
    // Who she is at a synced folder comes with its first pass (campaign.ts).
    void listen("seat-changed", () => {
      if (waiting) void loadCampaign().then(land);
    });
  }
  void known.then(() => (w === waiting ? land() : undefined));
}
