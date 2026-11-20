// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a scene following its map card says (useMapFollow.ts), in both of
// the interface's languages (ADR 0035).

const pt = {
  moveMap: "Mover ou redimensionar o mapa",
  moveMapTitle: "Destrava o mapa da cena para arrastá-lo ou puxar uma alça; a grade, os tokens, as paredes, as portas, a névoa e os desenhos da cena o acompanham, e ele trava de novo ao soltar. Desfazer volta tudo num passo só",
  unlocked: (name: string) => `Mapa de “${name}” destravado: arraste-o ou puxe uma alça.`,
  followed: (name: string) => `“${name}” acompanhou o mapa: a grade, os tokens, as paredes e a névoa foram junto.`,
};

const en: typeof pt = {
  moveMap: "Move or resize the map",
  moveMapTitle: "Unlocks the scene's map to drag it or pull a handle; the scene's grid, tokens, walls, doors, fog and drawings follow it, and it locks again when let go. Undo takes it all back in one step",
  unlocked: (name) => `“${name}” map unlocked: drag it or pull a handle.`,
  followed: (name) => `“${name}” followed its map: the grid, tokens, walls and fog went with it.`,
};

export type MapFollowStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function mapFollowStrings(lang: string): MapFollowStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** Both languages, for the tests. */
export const MAP_FOLLOW_STRINGS = { pt, en };
