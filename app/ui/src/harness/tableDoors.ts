// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The doors of a table's scenes as they are played (ADR 0121 item 7, T8),
// played in the page: the commands of `crates/verso-server/src/table_doors.rs`
// with the same rules — only the game master reads or changes them, they are
// kept per table and never written to the board's file, a board that is no
// board or a door with no name is refused — so the editor runs against what
// the server answers. The server tells the game master's *other* windows
// (never the asker, never a player); a test plays that with `told`.

import { emit } from "@tauri-apps/api/event";
import type { ContractError, DoorPlay, DoorSeen, DoorsChange, TableDoors } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

const MOST = 20_000;
const ID_MOST = 64;

export class TableDoorsHarness {
  /** Per table, then board: the doors kept, `scene\nwall` to their state. */
  private readonly rows = new Map<string, Map<string, Map<string, DoorPlay>>>();
  /** The doors a player's window is told she sees, by board (a test sets
   *  them as the server would answer; decided 2026-11-22). */
  readonly seen = new Map<string, DoorSeen[]>();
  /** Every change that was asked, in order (a test reads what went out). */
  readonly sent: { board: string; change: DoorsChange }[] = [];

  constructor(
    private readonly core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    h["table_doors"] = (a) => {
      const [root, board] = this.at(a["table"], a["board"]);
      return this.answer(root, board);
    };
    // A player's doors: what the test set, a turn refused when locked.
    h["table_doors_seen"] = (a) => {
      const board = String(a["board"] ?? "");
      return { table: String(a["table"] ?? ""), board, doors: this.seen.get(board) ?? [] };
    };
    h["table_door_turn"] = (a) => {
      const board = String(a["board"] ?? "");
      const list = this.seen.get(board) ?? [];
      const d = list.find((x) => x.scene === a["scene"] && x.wall === a["wall"]);
      if (!d) refuse("no door you see there");
      if (d.locked) refuse("this door is locked");
      this.seen.set(board, list.map((x) => (x === d ? { ...x, open: !x.open } : x)));
      return { table: String(a["table"] ?? ""), board, doors: this.seen.get(board) ?? [] };
    };
    h["table_doors_edit"] = (a) => {
      const [root, board] = this.at(a["table"], a["board"]);
      const change = a["change"] as DoorsChange;
      this.change(root, board, change);
      this.sent.push({ board, change });
      return change.kind === "reset" ? this.answer(root, board) : { table: root, board, doors: [] };
    };
  }

  private at(table: unknown, board: unknown): [string, string] {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof table === "string" ? table : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    if (this.campaign.viewer !== "owner") refuse("only the folder's owner runs its table");
    const path = typeof board === "string" ? board : "";
    if (!/\.canvas$/i.test(path) || path.split("/").some((p) => p === ".." || p.startsWith("."))) refuse("not a board of this table");
    return [root, path];
  }

  private of(root: string, board: string): Map<string, DoorPlay> {
    let t = this.rows.get(root);
    if (!t) this.rows.set(root, (t = new Map()));
    let b = t.get(board);
    if (!b) t.set(board, (b = new Map()));
    return b;
  }

  private answer(root: string, board: string): TableDoors {
    return { table: root, board, doors: [...this.of(root, board).values()].sort((a, b) => (a.scene + "\n" + a.wall).localeCompare(b.scene + "\n" + b.wall)) };
  }

  private change(root: string, board: string, c: DoorsChange): void {
    const b = this.of(root, board);
    const ok = (id: string): void => {
      if (id === "" || id.length > ID_MOST || /[\u0000-\u001f]/.test(id)) refuse("not a scene or a wall of a board");
    };
    if (c.kind === "reset") return b.clear();
    ok(c.scene);
    ok(c.wall);
    const key = `${c.scene}\n${c.wall}`;
    if (c.kind === "forget") return void b.delete(key);
    let count = 0;
    for (const t of this.rows.get(root)?.values() ?? []) count += t.size;
    if (!b.has(key) && count >= MOST) refuse("this table keeps the state of as many doors as it can");
    b.set(key, { scene: c.scene, wall: c.wall, open: c.open, locked: c.locked });
  }

  /** The state kept for a door of a board, for a test. */
  kept(board: string, scene: string, wall: string, root = this.campaign.tables[0]?.root ?? ""): DoorPlay | undefined {
    return this.of(root, board).get(`${scene}\n${wall}`);
  }

  /** The server tells a player's window the doors changed, played by a test. */
  toldSeen(board: string, table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    return emit("table-doors-seen", { table, board });
  }

  /** The server tells the game master's other window a door changed, played by a test. */
  told(board: string, change: DoorsChange, table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    return emit("table-doors", { table, board, change });
  }
}
