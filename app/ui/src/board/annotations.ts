// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players' annotations inside a scene, the window's half (ADR 0121 steps
// T10b and T10c, Status item 17). Inside a scene a table player — one who
// edits the board, and one who only sees it (T10c) — adds drawings, text
// and a note's card; the server stamps each with its author (`verso.by` of
// a card's node, `customData.verso.by` of a drawn element: the account id,
// from the session, never from a window) and judges every change: the
// players' annotations are free among the table's players (any of them
// changes or deletes any of them, T10c), the game master's items are his.
// A player is never told whose an annotation is, nor whether one is a
// player's (the projection leaves the author out): her window learns it by
// a refusal. The game master's window, served the board whole, reads it to
// count and clear the players' annotations of a scene. The game master's
// switch "Players may annotate here" is the scene's `annotate`: absent, on;
// `"off"`, off. Pure: no DOM, no IO.

import { type El, nodeData } from "./model";
import type { BoardRoomLink } from "./types";
import { type Box, type Scene, sceneOf } from "./scene";
import { isArea } from "./area";

/** The key the server stamps an annotation's author under. */
export const AUTHOR = "by";
/** The one value of the scene's `annotate` a window writes: the switch off. */
export const OFF = "off";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The author the server stamped on an element, or null: a card's under its
 *  node's `verso`, a drawn element's under its `customData.verso`. Only the
 *  game master's window is ever served one. */
export function authorOf(e: El): string | null {
  const node = nodeData(e);
  const verso = node ? node["verso"] : e.customData?.["verso"];
  const by = isRecord(verso) ? verso[AUTHOR] : undefined;
  return typeof by === "string" && by !== "" ? by : null;
}

/** Whether the scene lets players annotate inside it (on unless `"off"`;
 *  any other value the server takes as off, and the window says so too). */
export function annotates(scene: Scene): boolean {
  return !("annotate" in scene.rest);
}

/** The scene with its switch set: on takes the key away, off writes `"off"`. */
export function withAnnotate(scene: Scene, on: boolean): Scene {
  const rest = { ...scene.rest };
  if (on) delete rest["annotate"];
  else rest["annotate"] = OFF;
  return { ...scene, rest };
}

const meets = (a: Box, b: Box): boolean => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** The ids of the players' annotations in a scene (its frame `id`, its box
 *  `box`): every live element with an author whose frame is the scene or
 *  whose box meets it, and the text bound to one of them. */
export function annotationsIn(els: readonly El[], id: string, box: Box): string[] {
  const live = els.filter((e) => !e.isDeleted);
  const ids = new Set<string>();
  for (const e of live) {
    // An area is no annotation (ADR 0121 item 3): its own tool deletes it.
    if (authorOf(e) === null || isArea(e)) continue;
    if (e.frameId === id || meets({ x: e.x, y: e.y, width: e.width, height: e.height }, box)) ids.add(e.id);
  }
  for (const e of live) {
    const container = (e as { containerId?: unknown }).containerId;
    if (typeof container === "string" && ids.has(container)) ids.add(e.id);
  }
  return [...ids];
}

/** The drawn elements a player adds inside a scene (the server's
 *  `board_annotate::DRAWN`). */
const DRAWN = new Set(["freedraw", "rectangle", "ellipse", "diamond", "arrow", "line", "text"]);

/** Whether an element is of a kind players add inside a scene, as the
 *  server reads it (`board_annotate::is_annotation`): a drawn stroke, shape
 *  or text, a text card, a card of a note. */
export function isAnnotationKind(e: El): boolean {
  if (!isRecord(e.customData?.["canvas"])) return DRAWN.has(e.type);
  const n = nodeData(e);
  if (!n || e.type !== "embeddable" || "fromNode" in n) return false;
  const v = isRecord(n["verso"]) ? n["verso"] : {};
  if (["scene", "token", "pin", "map", "secret"].some((k) => k in v)) return false;
  if (n.type === "text") return true;
  return n.type === "file" && typeof n["file"] === "string" && n["file"].toLowerCase().endsWith(".md");
}

/** The scenes players may annotate in now (the switch on), from the
 *  board's elements: each one's frame id and box. */
export function openScenes(els: readonly El[]): { id: string; box: Box }[] {
  const out: { id: string; box: Box }[] = [];
  for (const e of els) {
    if (e.isDeleted || e.type !== "frame") continue;
    const s = sceneOf(nodeData(e));
    if (s && annotates(s)) out.push({ id: e.id, box: { x: e.x, y: e.y, width: e.width, height: e.height } });
  }
  return out;
}

const inOne = (e: El, open: readonly { id: string; box: Box }[]): boolean =>
  open.some((s) => e.frameId === s.id || meets({ x: e.x, y: e.y, width: e.width, height: e.height }, s.box));

/** Whether the window of one who only sees the board sends its change of
 *  `e` (T10c; `was`: the room's version, none for a new element): an
 *  annotation's kind lying in a scene players may annotate in, as the
 *  room's version lay. The room judges it all the same
 *  (`board_annotate::reader_annotates`, then the judge); what is not sent
 *  takes the room's version again. */
export function readerSends(e: El, was: El | undefined, open: readonly { id: string; box: Box }[]): boolean {
  return isAnnotationKind(e) && inOne(e, open) && (!was || inOne(was, open));
}

/** Whether the window of one who only sees the board sends its change of
 *  the area `e` (ADR 0121 item 3, answer 1: she places areas too, in any
 *  scene, whatever the annotation switch): an area lying in a scene, of an
 *  element new or an area already. The room judges whose it is. */
export function readerSendsArea(e: El, was: El | undefined, scenes: readonly { id: string; box: Box }[]): boolean {
  return isArea(e) && inOne(e, scenes) && (!was || isArea(was));
}

/** Whether one who only sees the board places areas now (some scene is on
 *  the board): the room is told the scenes, so that her window sends her
 *  areas there (`readerSendsArea`). Her board sends nothing else for it:
 *  the area's tool hands its own writes to the room (`areaLayer.tsx`). */
export function readerAreas(room: BoardRoomLink | null | undefined, reads: boolean, els: readonly El[]): boolean {
  const all: { id: string; box: Box }[] = [];
  if (reads && room?.reader === true) {
    for (const e of els) {
      if (e.isDeleted || e.type !== "frame" || !sceneOf(nodeData(e))) continue;
      all.push({ id: e.id, box: { x: e.x, y: e.y, width: e.width, height: e.height } });
    }
  }
  room?.areasIn?.(all);
  return all.length > 0;
}

/** Whether one who only sees the board (`room.reader`; `reads`: her board
 *  is read-only, and of this build) draws now (ADR 0121 T10c): some scene
 *  of `els` lets players annotate. The room is told those scenes, so that
 *  her window sends only her annotations there. */
export function readerAnnotating(room: BoardRoomLink | null | undefined, reads: boolean, els: readonly El[]): boolean {
  const open = reads && room?.reader === true ? openScenes(els) : [];
  room?.annotateIn?.(open);
  // And the scenes she places areas in (ADR 0121 item 3): every one.
  readerAreas(room, reads, els);
  return open.length > 0;
}
