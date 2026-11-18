// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of the line said after a move in the file tree, with its
// Desfazer (the maintainer's test of 2026-11-18: a note moved by a drag in
// the tree, and ⌘Z did nothing), in both languages (ADR 0035). No DOM:
// test/moveToast.test.mjs reads them.

const pt = {
  /** Where it went: `""` is the open folder's root. */
  where: (folder: string) => (folder === "" ? "a raiz" : folder),
  /** One entry, or `n`, moved into `where`. */
  moved: (where: string, n: number) => (n === 1 ? `Movido para ${where}` : `${n} itens movidos para ${where}`),
  /** What was not moved, each with why. */
  notMoved: (names: string) => `Não foi possível mover: ${names}`,
  undo: "Desfazer",
  undoTitle: "Volta para onde estava o que acabou de ser movido",
  undoFailed: "Não foi possível desfazer o movimento.",
};

const en: typeof pt = {
  where: (folder) => (folder === "" ? "the root" : folder),
  moved: (where, n) => (n === 1 ? `Moved to ${where}` : `${n} items moved to ${where}`),
  notMoved: (names) => `Could not move: ${names}`,
  undo: "Undo",
  undoTitle: "Puts what was just moved back where it was",
  undoFailed: "Could not undo the move.",
};

export type MoveToastStrings = typeof pt;

export function moveToastStrings(lang: string): MoveToastStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** The line's text for a move into `folder`: what moved, and what did not
 *  (`refused`, each name with its reason), in one sentence each, joined. */
export function moveLine(s: MoveToastStrings, folder: string, moved: number, refused: readonly string[]): string {
  const parts: string[] = [];
  if (moved > 0) parts.push(s.moved(s.where(folder), moved));
  if (refused.length > 0) parts.push(s.notMoved(refused.join(", ")));
  return parts.join(". ");
}
