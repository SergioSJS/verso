// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A finished action's line in the status bar (the maintainer's test of
// 2026-11-18: "Esqueleto virou um token." still there after "Desfeito:
// Esqueleto 2", and "Revelado." lingering on): a line the board says when an
// action is done is put away by the next press or key, and an undo's or a
// redo's notice takes its place. A line of anything else — a failure, a
// refusal, the sync's words — is never put away here. Pure: the listeners
// are `tokenGone.tsx`'s.

import { dropAskStrings } from "./dropAskStrings";
import { fogStrings } from "./fogStrings";
import { wallStrings } from "./wallsStrings";

/** The last finished action's line said through `sayDone`. */
let said = "";

/** Say a finished action's line: the next press or key, or an undo, puts it away. */
export function sayDone(status: (text: string) => void, text: string): void {
  said = text;
  status(text);
}

/** A test of whether a line is one of `words`'s, whatever it was given. */
const shaped = (words: (s: string) => string): ((text: string) => boolean) => {
  const mark = "\u0001";
  const [head = "", tail = ""] = words(mark).split(mark);
  return (text) => text.length > head.length + tail.length && text.startsWith(head) && text.endsWith(tail);
};

const LANGS = ["pt", "en"];
/** The fog's own finished lines (`useFog.tsx` says them). */
const FOG = LANGS.flatMap((l) => {
  const f = fogStrings(l);
  return [(t: string) => t === f.covered || t === f.revealed, shaped(f.allCovered), shaped(f.allRevealed)];
});
/** A door's lines (opened, shut, unlocked; `useWalls.tsx`, the walls'
 *  editor): put away by the next action too (the gate of 2026-11-18:
 *  "Porta fechada." stood while a note was being dropped). */
const DOORS = new Set(LANGS.flatMap((l) => [wallStrings(l).doorOpened, wallStrings(l).doorShut, wallStrings(l).doorUnlocked]));
/** The undo's and the redo's notices. */
const NOTICES = new Set(LANGS.flatMap((l) => [dropAskStrings(l).undoneAny, dropAskStrings(l).redone]));
const UNDONE = LANGS.map((l) => shaped((s) => dropAskStrings(l).undone([s])));

/** Whether `text` is a finished action's line, or an undo's notice. */
export function isDoneLine(text: string): boolean {
  if (text === "") return false;
  return text === said || NOTICES.has(text) || DOORS.has(text) || UNDONE.some((f) => f(text)) || FOG.some((f) => f(text));
}

/** The status bar's finished line put away (any other words stay). */
export function putAwayDone(status: { textContent: string | null } | null): void {
  if (status && isDoneLine(status.textContent ?? "")) status.textContent = "";
}

/** The line a table tool said last while open (a picked teleport point's
 *  description, "Esse ponto não está numa cena."): it belongs to the tool,
 *  so the tool's closing puts it away. Both stood in the status bar long
 *  after Concluir, into Jogar (the real-app round of 2026-11-19). */
let toolSaid = "";

/** Say a tool's own line: put away when the tool closes (`toolClosed`). */
export function sayTool(status: (text: string) => void, text: string): void {
  toolSaid = text;
  status(text);
}

/** A tool closed: its last line put away if the status bar still shows it
 *  (any later words stay). */
export function toolClosed(status: { textContent: string | null } | null): void {
  if (status && toolSaid !== "" && status.textContent === toolSaid) status.textContent = "";
  toolSaid = "";
}
