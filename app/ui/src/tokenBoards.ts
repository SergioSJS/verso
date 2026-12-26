// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The boards where what goes to the bin is a token, named in the question
// (the play test of 2026-12-22): a character's note sent to the bin left her
// token a bare letter on three boards and her moves refused, and nothing had
// said so. Asked of the index, then read in the boards it names, few and for
// a moment only: a question is never held back by it.

import { commands } from "./bindings";
import { allEntries } from "./folder";
import { name } from "./paths";
import { LANG } from "./strings";
import { holdsToken, tokenBoardsLine } from "./tokenBoardsLine";

/** The most notes asked about, boards read, and how long that may take. */
const NOTES = 40;
const BOARDS = 12;
const WAIT_MS = 1500;

/** Whether the boards are being asked now: a second Delete meanwhile asks no
 *  second question. */
let looking = false;
export const lookingAtBoards = (): boolean => looking;

/** The same for `paths` (notes, folders) about to go to the bin. */
export async function tokenBoards(paths: readonly string[]): Promise<string> {
  const going = (p: string): boolean => paths.some((q) => p === q || p.startsWith(`${q}/`));
  const notes = [...allEntries.keys()].filter((p) => /\.md$/i.test(p) && going(p)).slice(0, NOTES);
  if (notes.length === 0) return "";
  const look = async (): Promise<string> => {
    const back = await Promise.all(notes.map((n) => commands.backlinks(n)));
    const boards = [...new Set(back.flatMap((r) => (r.status === "ok" ? r.data.map((b) => b.from) : [])))].filter((p) => /\.canvas$/i.test(p) && !going(p)).slice(0, BOARDS);
    const set = new Set(notes);
    const held = await Promise.all(boards.map((b) => commands.readText(b).then((r) => r.status === "ok" && holdsToken(r.data.text, set))));
    return tokenBoardsLine(boards.filter((_, i) => held[i]).map((p) => name(p).replace(/\.canvas$/i, "")), paths.length > 1 || notes.length > 1, LANG);
  };
  let t: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((ok) => (t = setTimeout(() => ok(""), WAIT_MS)));
  looking = true;
  return Promise.race([look().catch(() => ""), late]).finally(() => {
    looking = false;
    clearTimeout(t);
  });
}
