// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pure half of tokenBoards.ts: whether a board holds a token of a note,
// and the words that name the boards.

/** Whether the board written in `text` holds a token of one of `notes`. */
export function holdsToken(text: string, notes: ReadonlySet<string>): boolean {
  try {
    const nodes = (JSON.parse(text) as { nodes?: unknown }).nodes;
    return Array.isArray(nodes) && nodes.some((n: { file?: unknown; verso?: { token?: unknown } } | null) => typeof n?.file === "string" && notes.has(n.file) && typeof n.verso?.token === "object" && n.verso.token !== null);
  } catch {
    return false;
  }
}

/** What the question says of the boards named `boards` (none: nothing). */
export function tokenBoardsLine(boards: readonly string[], many: boolean, lang: string): string {
  if (boards.length === 0) return "";
  const pt = lang.toLowerCase().startsWith("pt");
  const and = pt ? "e" : "and";
  const shown = boards.slice(0, 3);
  const rest = boards.length - shown.length;
  const parts = rest > 0 ? [...shown, pt ? `mais ${rest}` : `${rest} more`] : shown;
  const names = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} ${and} ${parts[parts.length - 1]!}`;
  const n = boards.length;
  if (pt) {
    const where = `${n} ${n === 1 ? "quadro" : "quadros"} (${names})`;
    return many ? `Há tokens destas notas em ${where}: sem elas, eles perdem a figura e os jogadores não os movem, até elas voltarem da lixeira.` : `É um token em ${where}: sem a nota, ele perde a figura e os jogadores não o movem, até ela voltar da lixeira.`;
  }
  const where = `${n} ${n === 1 ? "board" : "boards"} (${names})`;
  return many ? `There are tokens of these notes on ${where}: without them they lose their pictures and the players cannot move them, until the notes come back from the bin.` : `It is a token on ${where}: without the note it loses its picture and the players cannot move it, until the note comes back from the bin.`;
}
