// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where everyone is and the game master's call (ADR 0121 item 13), played in
// the page: the commands of `crates/verso-server/src/table_where.rs` with the
// same rules — anyone at the table says where it plays, only who runs the
// play (the game master, a co-game-master) reads the list and calls; a scene
// that is no id, a rectangle that is no place, refused. What the server
// would tell this window — the list changed, a call — a test plays with
// `told` and `summoned`.

import { emit } from "@tauri-apps/api/event";
import type { ContractError, TablePlace, TableSummoned, TableWhere } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

const ID_MOST = 64;
const sceneOk = (s: unknown): s is string => typeof s === "string" && s !== "" && s.length <= ID_MOST && !/[\u0000-\u001f]/.test(s);

export class TableWhereHarness {
  /** What this window said with `table_here`, in order. */
  readonly said: { table: string; board: string | null; scene: string | null }[] = [];
  /** The calls this window sent. */
  readonly calls: { table: string; board: string; scene: string; who: string | null; rect: number[] | null }[] = [];
  /** The players and where each is, per table, as the server would list them. */
  readonly people = new Map<string, TablePlace[]>();
  /** The names a call answers as not seeing the board. */
  unseen: string[] = [];
  /** The names a call answers as not shown the scene (a secret one). */
  sceneHidden: string[] = [];
  private n = 0;

  constructor(
    core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    h["table_here"] = (a) => {
      const root = this.at(a["table"]);
      const board = typeof a["board"] === "string" ? this.board(a["board"]) : null;
      const scene = a["scene"] === null || a["scene"] === undefined ? null : a["scene"];
      if (scene !== null && (!sceneOk(scene) || board === null)) refuse("not a scene of a board");
      this.said.push({ table: root, board, scene });
      return null;
    };
    h["table_where"] = (a) => {
      const root = this.at(a["table"]);
      this.runs(root);
      const out: TableWhere = { table: root, people: this.people.get(root) ?? [] };
      return out;
    };
    h["table_summon"] = (a) => {
      const root = this.at(a["table"]);
      this.runs(root);
      const board = this.board(a["board"]);
      if (!sceneOk(a["scene"])) refuse("not a scene of a board");
      const rect = a["rect"];
      if (rect !== null && rect !== undefined && !(Array.isArray(rect) && rect.length === 4 && rect.every((n) => typeof n === "number" && Number.isFinite(n)) && (rect[2] as number) > 0 && (rect[3] as number) > 0)) refuse("not a place of a board");
      const who = typeof a["who"] === "string" ? a["who"] : null;
      this.calls.push({ table: root, board, scene: a["scene"], who, rect: (rect as number[] | null | undefined) ?? null });
      const players = this.campaign.players.filter((p) => p.id !== this.campaign.account && (who === null || p.id === who));
      const unseen = this.unseen.filter((n) => players.some((p) => p.name === n));
      const sceneHidden = this.sceneHidden.filter((n) => players.some((p) => p.name === n) && !unseen.includes(n));
      const out: TableSummoned = { reached: players.length - unseen.length - sceneHidden.length, unseen, scene_hidden: sceneHidden };
      return out;
    };
  }

  private at(table: unknown): string {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof table === "string" ? table : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    return root;
  }

  private runs(root: string): void {
    if (this.campaign.viewer !== "owner" && !this.campaign.coMasterFor(root)) refuse("only the game master or a co-game-master runs the table's play");
  }

  private board(b: unknown): string {
    const path = typeof b === "string" ? b : "";
    if (!/\.canvas$/i.test(path) || path.split("/").some((p) => p === ".." || p.startsWith("."))) refuse("not a board of this table");
    return path;
  }

  /** The server tells this window where everyone is now, played by a test. */
  told(people: TablePlace[], table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    this.people.set(table, people);
    return emit("table-where", { table, people });
  }

  /** The game master calls this window to `scene` of `board`, played by a test. */
  summoned(board: string, scene: string, rect: number[] | null = null, table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    this.n += 1;
    return emit("table-summon", { table, board, scene, rect, n: this.n });
  }
}
