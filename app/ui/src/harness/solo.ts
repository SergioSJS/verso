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

import type { ContractError, SightRoute, SoloSight } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";
import { harnessRoute } from "./route";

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

type El = { id: string; x: number; y: number; width: number; height: number; isDeleted?: boolean; customData?: { canvas?: { file?: string; verso?: { scene?: { vision?: unknown; [k: string]: unknown }; token?: Record<string, unknown> } } } };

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
      // A dark scene (T13): only what a light's disc holds, or the eye's
      // darkvision (the harness's rule: discs, no walls; the core's is
      // `board_light`).
      const sc = frame.customData.canvas.verso.scene as Record<string, unknown>;
      const dark = "light" in sc && sc["light"] !== "daylight" && sc["light"] !== "dim";
      const grid = sc["grid"] as { size?: number; distance?: number } | undefined;
      const scale = grid?.size && grid.distance ? grid.size / grid.distance : 1;
      const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
      const discs: [number, number, number, number][] = [];
      for (const l of Array.isArray(sc["lights"]) ? (sc["lights"] as Record<string, unknown>[]) : []) discs.push([frame.x + num(l["x"]), frame.y + num(l["y"]), Math.max(num(l["bright"]), num(l["dim"])) * scale, num(l["bright"]) * scale]);
      for (const t of tokens) {
        const l = t.customData?.canvas?.verso?.token?.["light"] as Record<string, unknown> | undefined;
        if (l) discs.push([...centre(t), Math.max(num(l["bright"]), num(l["dim"])) * scale, num(l["bright"]) * scale]);
      }
      const lit = (x: number, y: number, t: El): boolean => {
        if (!dark) return true;
        const v = t.customData?.canvas?.verso?.token?.["vision"] as Record<string, unknown> | undefined;
        const [cx, cy] = centre(t);
        if (Math.hypot(x - cx, y - cy) <= num(v?.["darkvision"]) * scale) return true;
        return discs.some(([lx, ly, r]) => Math.hypot(x - lx, y - ly) <= r);
      };
      for (const t of eyes) {
        const [cx, cy] = centre(t);
        for (let r = 0; r < rows; r++)
          for (let c = 0; c < cols; c++) {
            const x = frame.x + (c + 0.5) * STEP;
            const y = frame.y + (r + 0.5) * STEP;
            if (Math.hypot(x - cx, y - cy) <= this.reach && lit(x, y, t)) insight[r * cols + c] = 1;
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
      // The light over her sight, as the core answers it (`glow`: the lit
      // squares in sight, the reach of each disc that lights one), dark only.
      const litIn = new Uint8Array(cols * rows);
      const rings: [number, number, number, number, number, number][] = [];
      for (const [lx, ly, r, bright] of dark ? discs : []) {
        let any = false;
        for (let i = 0; i < insight.length; i++) {
          const [x, y] = [frame.x + ((i % cols) + 0.5) * STEP, frame.y + (Math.floor(i / cols) + 0.5) * STEP];
          if (!insight[i] || Math.hypot(x - lx, y - ly) > r) continue;
          litIn[i] = 1;
          any = true;
        }
        if (any) rings.push([(lx - frame.x) / STEP, (ly - frame.y) / STEP, bright / STEP, r / STEP, 360, 0]);
      }
      const glow = rings.length > 0 ? { lit: await packed(litIn), rings } : undefined;
      return { scene: frame.id, step: STEP, cols, rows, covered: await packed(covered), sight: await packed(insight), ghosts: [], seen, ...(glow ? { glow } : {}) };
    };
    core.handlers["board_solo_route"] = (a): SightRoute => {
      this.calls.push(["board_solo_route", a]);
      if (typeof a["x"] !== "number" || typeof a["y"] !== "number") refuse("not a place of a token");
      const els = (JSON.parse(String(a["elements"])) as El[]).filter((e) => !e.isDeleted);
      const token = els.find((e) => e.id === a["token"] && e.customData?.canvas?.verso?.token);
      if (!token) refuse("no such token");
      const frames = els.filter((e) => e.customData?.canvas?.verso?.scene).map((e) => ({ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height, scene: e.customData?.canvas?.verso?.scene }));
      return harnessRoute(frames, token, a["x"], a["y"]);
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
