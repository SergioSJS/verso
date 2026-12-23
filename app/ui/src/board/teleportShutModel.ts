// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a teleport that did not take a player's token leads, with no DOM
// (teleportShut.tsx): a hidden scene of this board, or of another.

import { type Rect, sceneAt } from "./moveJudge";
import { isSecret } from "./model";
import { landingThere, scenesOfCanvas } from "./teleportFar";
import { type TpScene, landingAfter } from "./teleports";

/** The hidden scene of this board that the point stepped on by the move
 *  from `from` to `to` leads to, or null. A token that went from one scene
 *  to another was taken by a point, and stands on its far end: that is no
 *  step onto one. */
export function shutScene(scenes: readonly TpScene[], hidden: (scene: string) => boolean, from: Rect, to: Rect): string | null {
  const here = sceneAt(scenes, to);
  if (!here || sceneAt(scenes, from)?.id !== here.id) return null;
  const l = landingAfter(scenes, from, to);
  return l && l.scene !== here.id && hidden(l.scene) ? l.scene : null;
}

/** The name of the hidden scene of another board (`text`, its file) that
 *  holds the point `to`; null for a scene shown, or none. */
export function farSceneHidden(text: string, to: string): string | null {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  const scenes = scenesOfCanvas(doc);
  const land = landingThere(scenes, to, 1);
  if (!land) return null;
  const nodes = (doc as { nodes?: unknown }).nodes;
  const card = Array.isArray(nodes) ? nodes.find((n: unknown) => typeof n === "object" && n !== null && (n as { id?: unknown }).id === land.scene) : undefined;
  return card && isSecret(card) ? (scenes.find((s) => s.id === land.scene)?.name ?? "") : null;
}
