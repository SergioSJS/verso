// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The one way into a scene (the polish round of 2026-11-19, ADR 0121): the
// maintainer looked for how to turn a dropped map into a scene in the
// right-click menu, then took "Usar como mapa" for it ("tá, é confuso
// agora"; "deveria ser uma solução só, VTTs fazem isso juntos"). One
// concept covers both uses — a region or city map is a scene with no grid
// drawn — so a picture, or a frame, offers one action: "Fazer uma cena".
// A picture already marked a map by an earlier version (ADR 0090) is left
// as the file has it (opening never rewrites, invariant 7) and offers
// "Transformar em cena", the user's own act. Pure: no DOM, no Excalidraw.

/** What the selection offers: a frame made a scene, a picture wrapped in a
 *  new scene, an earlier reference map turned into one; null: nothing. */
export type SceneEntry = "frame" | "picture" | "convert";

export type EntryBox = { x: number; y: number; width: number; height: number };

const within = (a: EntryBox, b: EntryBox): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

/** The entry the one element selected offers. `node` is its canvas node
 *  (`type` "group" for a frame); `picture`: a picture card whose file is
 *  here; `map`: marked a map (ADR 0090); `scene`: the frame is a scene
 *  already; `scenes`: the boxes of the board's scenes. */
export function sceneEntry(
  sel: EntryBox & { frameId?: string | null | undefined },
  node: { type?: unknown },
  is: { picture: boolean; map: boolean; scene: boolean },
  scenes: readonly EntryBox[],
): SceneEntry | null {
  if (node.type === "group") return is.scene ? null : "frame";
  if (!is.picture || sel.frameId) return null;
  // A picture inside a scene is its map, or a card on it: the scene's
  // settings are its way, not another scene.
  if (scenes.some((s) => within(sel, s))) return null;
  return is.map ? "convert" : "picture";
}
