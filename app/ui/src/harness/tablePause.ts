// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pausing a scene (ADR 0121 item 20, T10), played in the page: the commands
// of `crates/verso-server/src/table_pause.rs` with the same rules — anyone
// at the table reads a board's paused scenes, only the game master pauses or
// goes on, a board that is no board or a scene with no name is refused — so
// the window runs against what the server answers. The server tells every
// other window that sees the board; a test plays that with `told`.

import { emit } from "@tauri-apps/api/event";
import type { ContractError, TablePauses } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

const ID_MOST = 64;

export class TablePauseHarness {
  /** Per table, then board: the paused scenes. */
  private readonly rows = new Map<string, Map<string, Set<string>>>();

  constructor(
    core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    h["table_pauses"] = (a) => {
      const [root, board] = this.at(a["table"], a["board"]);
      return this.answer(root, board);
    };
    h["table_pause_set"] = (a) => {
      const [root, board] = this.at(a["table"], a["board"]);
      if (this.campaign.viewer !== "owner") refuse("only the game master pauses a scene");
      const scene = typeof a["scene"] === "string" ? a["scene"] : "";
      if (scene === "" || scene.length > ID_MOST || /[\u0000-\u001f]/.test(scene)) refuse("not a scene of a board");
      const set = this.of(root, board);
      if (a["paused"] === true) set.add(scene);
      else set.delete(scene);
      return this.answer(root, board);
    };
  }

  private at(table: unknown, board: unknown): [string, string] {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof table === "string" ? table : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    const path = typeof board === "string" ? board : "";
    if (!/\.canvas$/i.test(path) || path.split("/").some((p) => p === ".." || p.startsWith("."))) refuse("not a board of this table");
    return [root, path];
  }

  private of(root: string, board: string): Set<string> {
    let t = this.rows.get(root);
    if (!t) this.rows.set(root, (t = new Map()));
    let b = t.get(board);
    if (!b) t.set(board, (b = new Set()));
    return b;
  }

  private answer(root: string, board: string): TablePauses {
    return { table: root, board, scenes: [...this.of(root, board)].sort() };
  }

  /** The server tells this window the board's paused scenes changed (the game
   *  master's other window paused one), played by a test. */
  told(board: string, scenes: string[], table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    for (const s of this.of(table, board)) if (!scenes.includes(s)) this.of(table, board).delete(s);
    for (const s of scenes) this.of(table, board).add(s);
    return emit("table-pause", { table, board, scenes });
  }
}
