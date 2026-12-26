// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a token's auras say (ADR 0121 item 3's answer 8, built 2026-11-21),
// in both of the interface's languages (ADR 0035): the game master's
// "Auras" dialog, from the token's ⋯.

import { type AuraSeen } from "./auras";

const pt = {
  title: (name: string): string => `Auras de ${name}`,
  hint: "Um anel em volta do token, embaixo dele, que anda com ele; as paredes não o cortam. Até duas.",
  aura: (n: number): string => `Aura ${n}`,
  radius: "Raio (casas, a partir da borda)",
  radiusIs: (text: string): string => `= ${text}`,
  radiusBad: "Um número maior que zero, em casas (até 60).",
  color: "Cor",
  colorName: ["Verde", "Azul", "Laranja", "Roxo", "Dourado"],
  seen: "Quem vê",
  seenName: { all: "Todos", owner: "O dono do token e o mestre", gm: "Só o mestre" } as Record<AuraSeen, string>,
  seenHint: "Um jogador vê a aura só onde vê o próprio token.",
  add: "Adicionar aura",
  remove: "Remover esta aura",
  none: "Nenhuma aura.",
  cancel: "Cancelar",
  apply: "Aplicar",
  saved: (name: string): string => `Auras de ${name} salvas.`,
};

const en: typeof pt = {
  title: (name: string): string => `${name}'s auras`,
  hint: "A ring round the token, under it, moving with it; walls do not cut it. Two at most.",
  aura: (n: number): string => `Aura ${n}`,
  radius: "Radius (cells, from the edge)",
  radiusIs: (text: string): string => `= ${text}`,
  radiusBad: "A number above zero, in cells (up to 60).",
  color: "Colour",
  colorName: ["Green", "Blue", "Orange", "Purple", "Gold"],
  seen: "Who sees it",
  seenName: { all: "Everyone", owner: "The token's owner and the game master", gm: "Only the game master" } as Record<AuraSeen, string>,
  seenHint: "A player sees the aura only where she sees the token itself.",
  add: "Add an aura",
  remove: "Remove this aura",
  none: "No aura.",
  cancel: "Cancel",
  apply: "Apply",
  saved: (name: string): string => `${name}'s auras saved.`,
};

export type AuraStrings = typeof pt;
export const auraStrings = (lang: string): AuraStrings => (lang.startsWith("pt") ? pt : en);
