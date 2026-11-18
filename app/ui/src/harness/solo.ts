// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Solo play's sight (ADR 0121 item 10, "solo and local play", 2026-11-18),
// played in the page: the host's `board_solo_sight` and `board_solo_clear`
// (app/src-tauri/src/solo.rs) with their shape and rules — the party (the
// marked tokens, else those with no public name), explored kept per board
// and scene and grown only by an explore, a token's view writing nothing,
// refused at a table. Sight itself is the core's (`verso_core::board_solo`):
// here a token sees a disc of `reach` board units round its centre. A test
// reads `calls` and `explored`.

import type { ContractError, SoloSight } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

const STEP = 8;

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

async function packed(bits: Uint8Array): Promise<string> {
  const p = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) p[i >> 3]! |= 1 << (i & 7);
  const z = new Uint8Array(await new Response(new Blob([p]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  let bin = "";
  for (const b of z) bin += String.fromCharCode(b);
  return btoa(bin);
}

type El = { id: string; x: number; y: number; width: number; height: number; isDeleted?: boolean; customData?: { canvas?: { file?: string; verso?: { scene?: { vision?: unknown }; token?: Record<string, unknown> } } } };

export class SoloHarness {
  reach = 120;
  readonly explored = new Map<string, Uint8Array>();
  readonly calls: [string, Record<string, unknown>][] = [];

  constructor(core: Core, campaign: Campaign) {
    const atTable = (path: string): boolean => campaign.tables.some((t) => path === t.root || path.startsWith(`${t.root}/`));
    core.handlers["board_solo_sight"] = async (a): Promise<SoloSight> => {
      this.calls.push(["board_solo_sight", a]);
      const path = String(a["path"]);
      if (atTable(path)) refuse("a table's sight is the server's");
      const els = JSON.parse(String(a["elements"])) as El[];
      const frame = els.find((e) => e.id === a["scene"]);
      if (!frame?.customData?.canvas?.verso?.scene || !("vision" in frame.customData.canvas.verso.scene)) refuse("no scene with vision");
      const cols = Math.max(1, Math.ceil(frame.width / STEP));
      const rows = Math.max(1, Math.ceil(frame.height / STEP));
      const tokens = els.filter((e) => e.id !== frame.id && !e.isDeleted && e.customData?.canvas?.verso?.token);
      const marked = tokens.filter((t) => t.customData?.canvas?.verso?.token?.["party"] === true);
      const party = marked.length ? marked : tokens.filter((t) => !String(t.customData?.canvas?.verso?.token?.["name"] ?? "").trim());
      const token = a["token"] === null || a["token"] === undefined ? null : String(a["token"]);
      const eyes = token ? tokens.filter((t) => t.id === token) : party;
      if (token && eyes.length === 0) refuse("no such token");
      const insight = new Uint8Array(cols * rows);
      const centre = (t: El): [number, number] => [t.x + t.width / 2, t.y + t.height / 2];
      for (const t of eyes) {
        const [cx, cy] = centre(t);
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const x = frame.x + (c + 0.5) * STEP;
            const y = frame.y + (r + 0.5) * STEP;
            if (Math.hypot(x - cx, y - cy) <= this.reach) insight[r * cols + c] = 1;
          }
      }
      const key = `${path}\n${frame.id}`;
      const partyEye = !token || party.some((t) => t.id === token);
      const was = partyEye ? this.explored.get(key) : undefined;
      const explored = new Uint8Array(cols * rows);
      for (let i = 0; i < explored.length; i++) explored[i] = (was?.[i] ?? 0) | insight[i]!;
      if (a["explore"] === true && !token) this.explored.set(key, explored);
      const covered = explored.map((b) => (b ? 0 : 1));
      const sq = (t: El): number => {
        const [cx, cy] = centre(t);
        return Math.floor((cy - frame.y) / STEP) * cols + Math.floor((cx - frame.x) / STEP);
      };
      const seen = tokens.filter((t) => party.includes(t) || insight[sq(t)] === 1).map((t) => t.id);
      return { scene: frame.id, step: STEP, cols, rows, covered: await packed(covered), sight: await packed(insight), ghosts: [], seen };
    };
    core.handlers["board_solo_clear"] = (a): number => {
      this.calls.push(["board_solo_clear", a]);
      const path = String(a["path"]);
      if (atTable(path)) refuse("a table's sight is the server's");
      const key = `${path}\n${String(a["scene"])}`;
      const kind = (a["clear"] as { kind?: string } | undefined)?.kind;
      if (kind === "reset" || kind === "forget") return this.explored.delete(key) ? 1 : 0;
      return 0;
    };
  }
}
