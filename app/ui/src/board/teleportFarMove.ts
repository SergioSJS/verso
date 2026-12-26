// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's judged move, or solo play's, onto a point of another
// board (ADR 0121 item 21, teleportFar.ts): the window makes the teleport
// the server makes for a player (board_far.rs), in the same order, so that
// no token is ever lost — the far board's file is given the token first,
// read and written over the revision read through the contract (the core
// lays it over the file in Obsidian's layout, atomically: invariants 9 and
// 11), and only then does the board it leaves let it go. A write refused
// (the far board changed meanwhile, its room busy with edits) gives
// nothing: the token stays on this board. Then the far board opens on its
// scene in Tokens mode, the camera centred on the token, as a call lands a
// player (ADR 0124 R4; on the board since Jogar went, R7).

import { commands } from "../bindings";
import { requestPlay, summon } from "../play/where";
import { type CanvasNode, type El, nodeData } from "./model";
import { rememberMode } from "./railModel";
import type { Rect } from "./moveJudge";
import { takenBy } from "./landing";
import { type Far, landingThere, scenesOfCanvas, withCard } from "./teleportFar";
import { boardDoors } from "../play/doors";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The token `el` (of `cells` cells) given to the far board's file, at its
 *  box there: where it landed, `full` when there is no room for it, or null
 *  when nothing was given. `here` is the board it leaves (a point to itself
 *  gives nothing). */
export async function giveFar(el: El, far: Far, cells: number, here: string | null): Promise<{ scene: string; rect: Rect } | "full" | null> {
  if (here !== null && far.board === here) return null;
  const node = nodeData(el);
  if (!node) return null;
  const r = await commands.readText(far.board);
  if (r.status !== "ok") return null;
  let doc: unknown;
  try {
    doc = JSON.parse(r.data.text);
  } catch {
    return null;
  }
  if (!isRecord(doc)) return null;
  // The far board's tokens and its doors, as the table keeps them.
  const doors = boardDoors(far.board);
  const kept = doors.can() ? await doors.list() : null;
  const cards = (Array.isArray(doc["nodes"]) ? doc["nodes"] : []).filter((n) => isRecord(n) && ["x", "y", "width", "height"].every((k) => typeof n[k] === "number")) as CanvasNode[];
  const ground = { taken: takenBy(cards, { ...node, id: el.id }), door: (s: string, w: string) => kept?.find((d) => d.scene === s && d.wall === w)?.open };
  const land = landingThere(scenesOfCanvas(doc), far.to, cells, ground);
  if (!land) return null;
  if (!land.rect) return "full";
  const [x, y, x2, y2] = land.rect;
  const card = { ...node, id: el.id, x, y, width: x2 - x, height: y2 - y };
  const w = await commands.writeBoard(far.board, JSON.stringify(withCard(doc, card)), r.data.revision);
  return w.status === "ok" ? { scene: land.scene, rect: land.rect } : null;
}

/** The far board opened on the scene the token landed in, the camera on
 *  it; at a table, the players who move the token (`who`) called there too,
 *  so that their windows — and a TV showing one of them — follow it, as
 *  the server's own teleport tells a player's (the call: they are served
 *  that board or are told nothing). */
export function followFar(board: string, land: { scene: string; rect: Rect }, who: readonly string[] | null = null): void {
  // A request's place is `[x, y, width, height]` (TableSummon's), the
  // landing's box its corners.
  const [x, y, x2, y2] = land.rect;
  const box: [number, number, number, number] = [x, y, x2 - x, y2 - y];
  // In Tokens mode, whatever mode he last left that board in (the rail
  // remembers it by the board's path, `BoardHost.path`): the token is moved
  // on (only Tokens moves it).
  rememberMode(board, "tokens");
  requestPlay({ board, scene: land.scene, focus: null, rect: box, called: false, back: null });
  if (who && who.length > 0) void summon(board, land.scene, who, box);
}
