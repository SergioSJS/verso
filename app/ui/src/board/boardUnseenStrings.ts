// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a board no player sees says to who runs it (boardUnseen.tsx), in
// both of the interface's languages (ADR 0035).

const pt = {
  unseen: "Os jogadores ainda não veem este board.",
  show: "Mostrar…",
  showTitle: "Abre o acesso deste board, para escolher quem o vê",
  away: "Deixar escondido",
};

const en: typeof pt = {
  unseen: "The players do not see this board yet.",
  show: "Show…",
  showTitle: "Opens this board's access, to choose who sees it",
  away: "Keep it hidden",
};

export type BoardUnseenStrings = typeof pt;

export function boardUnseenStrings(lang: string): BoardUnseenStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
