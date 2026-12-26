// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What targets say (ADR 0124's T, built 2026-11-21), in both of the
// interface's languages (ADR 0035): the token's button, the marks' names
// for a screen reader, and what is said politely when they change.

/** A token whose name this person is not served (2026-12-22: "Alvo: ."). */
const NAMELESS = { pt: "um token sem nome", en: "a token with no name" } as const;

const pt = {
  target: "Alvo",
  targetOn: "Marcar como alvo",
  targetOff: "Desmarcar alvo",
  targetTitle: "Marcar este token como seu alvo (T com o ponteiro sobre ele; Shift+T soma aos outros alvos; T fora dos tokens ou Esc desmarca todos)",
  mark: (who: string, token: string): string => `Alvo de ${who}: ${token || NAMELESS.pt}`,
  markMine: (token: string): string => `Seu alvo: ${token || NAMELESS.pt}`,
  more: (n: number): string => `mais ${n}`,
  said: (token: string): string => `Alvo: ${token || NAMELESS.pt}.`,
  saidOff: (token: string): string => `${token || "Esse token"} não é mais seu alvo.`,
  cleared: "Seus alvos foram desmarcados.",
};

const en: typeof pt = {
  target: "Target",
  targetOn: "Target",
  targetOff: "Untarget",
  targetTitle: "Mark this token as your target (T with the pointer over it; Shift+T adds it to your other targets; T off the tokens or Esc lets go of them all)",
  mark: (who: string, token: string): string => `${who}'s target: ${token || NAMELESS.en}`,
  markMine: (token: string): string => `Your target: ${token || NAMELESS.en}`,
  more: (n: number): string => `${n} more`,
  said: (token: string): string => `Target: ${token || NAMELESS.en}.`,
  saidOff: (token: string): string => `${token || "That token"} is no longer your target.`,
  cleared: "Your targets were let go.",
};

export type TargetStrings = typeof pt;
export const targetStrings = (lang: string): TargetStrings => (lang.startsWith("pt") ? pt : en);
