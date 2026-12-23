// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision (ADR 0121 item 10, T12), played in the page: the commands
// of `crates/verso-server/src/table_sight_cmds.rs` and `table_fog.rs` with
// their rules — reset, forget, the scope and a ghost removed the game
// master's alone, his views (a token's sight, the players' sight) his, a
// player's live drag taken — so the window runs against what the server
// answers. Sight itself is the server's (`verso_core::board_vision`): here
// a token sees a disc of `reach` board units round its centre, covered
// beyond twice that, explored between; the players' sight is every token's
// disc. A test sets `ghosts` and reads `calls`.

import type { ContractError, FogCleared, SightDrag, SightGhost, SightRoute, TableSight } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";
import { harnessRoute } from "./route";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

const ID_MOST = 64;
/** The fine raster's square (the core's `board_fog::STEP`). */
const STEP = 8;
const SCOPES = ["player", "party", "token"];

type Box = { x: number; y: number; width: number; height: number };

async function packed(bits: Uint8Array): Promise<string> {
  const p = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) p[i >> 3]! |= 1 << (i & 7);
  const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  let bin = "";
  for (const b of z) bin += String.fromCharCode(b);
  return btoa(bin);
}

export class TableSightHarness {
  /** How far a token sees, in board units (the harness's own rule). */
  reach = 120;
  /** The ghosts of a scene, by `${board}\n${scene}`, for a test to set. */
  readonly ghosts = new Map<string, SightGhost[]>();
  /** What was asked, in order: `[command, args]`. */
  readonly calls: [string, Record<string, unknown>][] = [];

  constructor(
    private readonly core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    const cleared = (a: Record<string, unknown>, n: number): FogCleared => ({ table: String(a["table"] ?? ""), board: String(a["board"]), scene: String(a["scene"]), cleared: n });
    h["table_fog_reset"] = (a) => {
      this.place(a["table"], a["board"], a["scene"]);
      this.master();
      this.calls.push(["table_fog_reset", a]);
      const k = `${String(a["board"])}\n${String(a["scene"])}`;
      const n = this.ghosts.get(k)?.length ?? 0;
      this.ghosts.delete(k);
      return cleared(a, n + 1);
    };
    h["table_fog_forget"] = (a) => {
      this.place(a["table"], a["board"], a["scene"]);
      this.master();
      this.calls.push(["table_fog_forget", a]);
      return cleared(a, 1);
    };
    h["table_sight_scope"] = (a) => {
      this.place(a["table"], a["board"], a["scene"]);
      this.master();
      if (!SCOPES.includes(String(a["to"]))) refuse("not a scope of the fog");
      this.calls.push(["table_sight_scope", a]);
      return cleared(a, 0);
    };
    h["table_ghost_remove"] = (a) => {
      this.place(a["table"], a["board"], a["scene"]);
      this.master();
      const token = typeof a["token"] === "string" ? a["token"] : "";
      if (token === "" || token.length > ID_MOST) refuse("not a token of a scene");
      this.calls.push(["table_ghost_remove", a]);
      const k = `${String(a["board"])}\n${String(a["scene"])}`;
      const was = this.ghosts.get(k) ?? [];
      this.ghosts.set(k, was.filter((g) => g.id !== token));
      return cleared(a, was.length - (this.ghosts.get(k)?.length ?? 0));
    };
    h["table_sight_view"] = (a) => {
      const [root, board, scene] = this.place(a["table"], a["board"], a["scene"]);
      this.master();
      const token = typeof a["token"] === "string" ? a["token"] : null;
      this.calls.push(["table_sight_view", a]);
      return this.view(root, board, scene, token);
    };
    h["table_sight_drag"] = (a): SightDrag => {
      this.place(a["table"], a["board"], "drag");
      if (typeof a["token"] !== "string" || typeof a["x"] !== "number" || typeof a["y"] !== "number") refuse("not a place of a token");
      this.calls.push(["table_sight_drag", { ...a, end: a["end"] === true }]);
      return { taken: true };
    };
    h["table_sight_route"] = (a): SightRoute => {
      const [, board] = this.place(a["table"], a["board"], "route");
      if (typeof a["token"] !== "string" || typeof a["x"] !== "number" || typeof a["y"] !== "number") refuse("not a place of a token");
      this.calls.push(["table_sight_route", a]);
      const doc = JSON.parse(this.core.read(board) ?? "{}") as { nodes?: (Box & { id: string; verso?: { token?: unknown; scene?: unknown } })[] };
      const token = doc.nodes?.find((n) => n.id === a["token"] && n.verso?.token !== undefined);
      if (!token) refuse("not a token of a scene");
      return harnessRoute((doc.nodes ?? []).filter((n) => n.verso?.scene).map((n) => ({ ...n, scene: n.verso?.scene })), token, a["x"], a["y"]);
    };
  }

  private master(): void {
    if (this.campaign.viewer !== "owner") refuse("only the game master does this");
  }

  private place(table: unknown, board: unknown, scene: unknown): [string, string, string] {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof table === "string" ? table : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    const path = typeof board === "string" ? board : "";
    if (!/\.canvas$/i.test(path) || path.split("/").some((p) => p === ".." || p.startsWith("."))) refuse("not a board of this table");
    const s = typeof scene === "string" ? scene : "";
    if (s === "" || s.length > ID_MOST || /[\u0000-\u001f]/.test(s)) refuse("not a scene of a board");
    return [root, path, s];
  }

  private async view(root: string, board: string, scene: string, token: string | null): Promise<TableSight> {
    const doc = JSON.parse(this.core.read(board) ?? "{}") as { nodes?: (Box & { id: string; verso?: { token?: unknown } })[] };
    const nodes = doc.nodes ?? [];
    const s = nodes.find((n) => n.id === scene);
    if (!s) refuse("not a scene of a board");
    const cols = Math.max(1, Math.ceil(s.width / STEP));
    const rows = Math.max(1, Math.ceil(s.height / STEP));
    const eyes = nodes.filter((n) => n.verso?.token !== undefined && (token === null || n.id === token));
    if (token !== null && eyes.length === 0) refuse("not a token of a scene");
    const sight = new Uint8Array(cols * rows);
    const covered = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const [x, y] = [s.x + (c + 0.5) * STEP, s.y + (r + 0.5) * STEP];
        const d = Math.min(...eyes.map((e) => Math.hypot(x - (e.x + e.width / 2), y - (e.y + e.height / 2))));
        sight[r * cols + c] = d <= this.reach ? 1 : 0;
        covered[r * cols + c] = d > this.reach * 2 ? 1 : 0;
      }
    const ghosts = token === null ? [] : (this.ghosts.get(`${board}\n${scene}`) ?? []);
    return { table: root, board, scene, step: STEP, cols, rows, covered: token === null ? "" : await packed(covered), sight: await packed(sight), ghosts };
  }
}
