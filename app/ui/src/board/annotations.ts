// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Players' annotations inside a scene, the window's half (ADR 0121 step
// T10b, Status item 17). Inside a scene a table player who edits the board
// adds drawings, text and a note's card; the server stamps each with its
// author (`verso.by` of a card's node, `customData.verso.by` of a drawn
// element: the account id, from the session, never from a window) and
// judges every change: only the author changes or deletes it, the game
// master and a co-game-master anything. A player is never told whose an
// annotation is (the projection leaves the author out); the game master's
// window, served the board whole, reads it to count and clear the players'
// annotations of a scene. The game master's switch "Players may annotate
// here" is the scene's `annotate`: absent, on; `"off"`, off. Pure: no DOM,
// no IO.

import { type El, nodeData } from "./model";
import { type Box, type Scene } from "./scene";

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
    if (authorOf(e) === null) continue;
    if (e.frameId === id || meets({ x: e.x, y: e.y, width: e.width, height: e.height }, box)) ids.add(e.id);
  }
  for (const e of live) {
    const container = (e as { containerId?: unknown }).containerId;
    if (typeof container === "string" && ids.has(container)) ids.add(e.id);
  }
  return [...ids];
}
