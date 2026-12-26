// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's switch *Mostrar meu cursor aos jogadores* (ADR 0124 I6, DECIDED
// 2026-11-21 by the maintainer: his live cursor, with his name, was shown
// to a player right over a hidden goblin). `verso.scene.cursor: true`; off
// (the key absent) is the default. Off, the server never tells a player the
// cursor of who runs the board inside the scene (`board_sight::CURSOR`,
// `collab_players::presence`); the players still see each other's, and the
// game master sees everyone's. On, today's rule: told only where she sees
// (F2). The ping (hold the click or K, `ping.ts`) is the way to point on
// purpose, either way. The switch is his alone (not a public key).
//
// Pure: the model and the words, no DOM.

import { type Scene } from "./scene";

/** The key of the switch in a scene's record. */
export const CURSOR_KEY = "cursor";

/** Whether a scene shows its game master's cursor to the players. */
export const cursorShown = (rest: Record<string, unknown>): boolean => rest[CURSOR_KEY] === true;

/** The scene with its switch set: off leaves the key out. */
export function withCursorShown(scene: Scene, on: boolean): Scene {
  const rest = { ...scene.rest };
  if (on) rest[CURSOR_KEY] = true;
  else delete rest[CURSOR_KEY];
  return { ...scene, rest };
}

const pt = {
  label: "Mostrar meu cursor aos jogadores",
  hint: "Desligado (o padrão), o servidor nunca envia o seu cursor aos jogadores nesta cena; eles continuam vendo o cursor uns dos outros, e você vê o de todos. Para apontar algo de propósito, segure o clique ou aperte K: um ping que todos veem. Ligado, eles veem o seu cursor só onde enxergam.",
  /** The same on a touch screen: no key, no click. */
  hintTouch: "Desligado (o padrão), o servidor nunca envia o seu cursor aos jogadores nesta cena; eles continuam vendo o cursor uns dos outros, e você vê o de todos. Para apontar algo de propósito, segure o dedo parado no mapa: um ping que todos veem. Ligado, eles veem o seu cursor só onde enxergam.",
};

const en: typeof pt = {
  label: "Show my cursor to players",
  hint: "Off (the default), the server never sends your cursor to the players in this scene; they still see each other's, and you see everyone's. To point at something on purpose, hold the click or press K: a ping everyone sees. On, they see your cursor only where they can see.",
  hintTouch: "Off (the default), the server never sends your cursor to the players in this scene; they still see each other's, and you see everyone's. To point at something on purpose, hold a finger still on the map: a ping everyone sees. On, they see your cursor only where they can see.",
};

export type CursorStrings = typeof pt;

export function cursorStrings(lang: string, touch = false): CursorStrings {
  const s = lang.toLowerCase().startsWith("pt") ? pt : en;
  return touch ? { ...s, hint: s.hintTouch } : s;
}
