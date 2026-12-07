// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A fogged map's tiles (ADR 0121 item 9, T11b), played in the page: the
// commands of `crates/verso-server/src/table_fog_tiles.rs` with their
// rules — the upload and its state the game master's alone, a board that is
// no board or a scene with no name refused — answering as a server that
// holds no picture's tiles: every map "none" (the board draws its map node
// as it is served), every tile not served. The masking itself is the
// server's (`tests_board_fog_tiles.rs`).

import type { ContractError, FogMap, FogTile, FogTilesState } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

const ID_MOST = 64;

export class FogTilesHarness {
  constructor(
    core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    const none: FogTilesState = { picture: "", hash: "", needed: false, ready: false, have: 0, total: 0, crop: null };
    h["table_fog_map"] = (a): FogMap => {
      this.at(a["table"], a["board"], a["scene"]);
      return { state: "none", width: 0, height: 0, levels: 0, tile: 256, x: 0, y: 0, w: 0, h: 0, picture: "", video: "" };
    };
    h["table_fog_tiles_get"] = (a): FogTile[] => {
      this.at(a["table"], a["board"], a["scene"]);
      const asked = Array.isArray(a["tiles"]) ? (a["tiles"] as { level: number; x: number; y: number }[]) : [];
      if (asked.length > 32) refuse("too many tiles asked at once");
      return asked.map((t) => ({ level: t.level, x: t.x, y: t.y, data: null, later: false }));
    };
    h["table_fog_tiles"] = (a): FogTilesState => {
      this.at(a["table"], a["board"], a["scene"]);
      this.master();
      return none;
    };
    h["table_fog_tiles_put"] = (a): FogTilesState => {
      this.at(a["table"], a["board"], a["scene"]);
      this.master();
      if (typeof a["upload"] !== "object" || a["upload"] === null) refuse("no tiles given");
      refuse("this scene has no picture map");
    };
  }

  private master(): void {
    if (this.campaign.viewer !== "owner") refuse("only the game master prepares a map's tiles, from a computer");
  }

  /** The table, board and scene asked, each named in the handler that reads
   *  it (`e2e/harness.spec.mjs` checks every argument is read). */
  private at(table: unknown, board: unknown, sceneArg: unknown): void {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof table === "string" ? table : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    const path = typeof board === "string" ? board : "";
    if (!/\.canvas$/i.test(path) || path.split("/").some((p) => p === ".." || p.startsWith("."))) refuse("not a board of this table");
    const scene = typeof sceneArg === "string" ? sceneArg : "";
    if (scene === "" || scene.length > ID_MOST || /[\u0000-\u001f]/.test(scene)) refuse("not a scene of a board");
  }
}
