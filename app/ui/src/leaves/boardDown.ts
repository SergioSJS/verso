// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board in a server window while its room is out of reach (decided by the
// maintainer on 2026-12-06). A server window's board — a browser, a phone,
// the app on a server's folder, a folder kept in the browser too — sends its
// edits to the server's room and writes nothing itself; a room come back
// another (the server restarted, or the drop outlasted the room's grace) is
// made from the file, and what the window changed meanwhile is gone, and a
// copy beside the file cannot hold it (a player's window holds only her part
// of the board). So while the window's link is down the board reads only:
// the reader's way (Excalidraw's view mode, the layers' `writable` off,
// `host.readOnly`), a banner that says so, and an edit tried meanwhile met
// with words, never silence. Back in the room, it is editable again by
// itself. A synced folder's board goes local instead and keeps every version
// (ADR 0082 items 8 and 9): never down. A board with no room (this
// computer's folder) is not touched.

import { EditorState, type Extension } from "@codemirror/state";
import { commands } from "../bindings";
import { h, ui } from "../dom";
import { opening } from "../opening";
import { name } from "../paths";
import { MAC } from "../platform";
import { t } from "../strings";
import { undoCommandOf } from "../undoKey";
import { fileMade, typedCopy } from "./conflict";
import { fromDisk } from "./text";

/** What the board's read-only rule reads of its room. */
export type DownRoom = { writable: boolean; down: boolean };

/** Whether the board is shown and never changed: the person only reads the
 *  folder, only sees the board, or its room is out of reach now. */
export function boardReadsOnly(mayEdit: boolean, room: DownRoom | null): boolean {
  return !mayEdit || (room !== null && (!room.writable || room.down));
}

/** Whether a key on the board asks for a change of it: an undo or a redo,
 *  a deletion, a duplicate. Moves by the arrows are judged where they are
 *  made (`useMoves`). No DOM: the key's fields. */
export function editKey(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">, mac = MAC): boolean {
  if (undoCommandOf(e, mac)) return true;
  if (e.key === "Delete" || e.key === "Backspace") return true;
  const mod = mac ? e.metaKey : e.ctrlKey;
  return mod && !e.altKey && e.key.toLowerCase() === "d";
}

/** A field that types, or a note card's own editor (its note keeps what is
 *  typed in a copy if its room comes back another, board.ts `cardEditor`). */
function typedIn(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(".board-card-slot.is-active, .cm-editor")) return true;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target as HTMLElement).isContentEditable === true;
}

/** The banner over the board, shown while its room is out of reach. */
export class DownBanner {
  readonly el = h("div", "board-down");
  private pulseTimer: number | undefined;
  constructor() {
    this.el.setAttribute("role", "status");
    this.el.hidden = true;
  }
  show(on: boolean): void {
    window.clearTimeout(this.pulseTimer);
    this.el.classList.remove("pulse");
    this.el.hidden = !on;
    this.el.textContent = on ? t.boardDown : "";
  }
  /** An edit tried meanwhile: the banner says it was not made, and pulses.
   *  A save asked for only pulses it: what was changed before the drop is
   *  in the board still, and goes to the room when it is back. */
  pulse(tried = true): void {
    if (this.el.hidden) return;
    if (tried) this.el.textContent = t.boardDownTried;
    this.el.classList.remove("pulse");
    // Read again, so that the class added anew runs its animation again.
    void this.el.offsetWidth;
    this.el.classList.add("pulse");
    window.clearTimeout(this.pulseTimer);
    this.pulseTimer = window.setTimeout(() => this.el.classList.remove("pulse"), 900);
  }
}

/** The board's own gestures of change that reach it past the reader's way —
 *  a paste, a cut, a drop of files, ⌘Z, Delete — refused while `down()`,
 *  before the board hears them (capture, on an element around it), and
 *  `tried` told. The way to stop. */
export function guardDown(around: HTMLElement, down: () => boolean, tried: () => void): () => void {
  const refuse = (e: Event): void => {
    if (!down() || typedIn(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    tried();
  };
  const key = (e: KeyboardEvent): void => {
    if (editKey(e)) refuse(e);
  };
  const kinds = ["paste", "cut", "drop"] as const;
  for (const k of kinds) around.addEventListener(k, refuse, true);
  around.addEventListener("keydown", key, true);
  return () => {
    for (const k of kinds) around.removeEventListener(k, refuse, true);
    around.removeEventListener("keydown", key, true);
  };
}

/** The board's text face while its room is out of reach: nothing typed or
 *  pasted gets in (the file's own text read anew does, `fromDisk`), and
 *  `tried` is told of each change refused. */
export function downText(down: () => boolean, tried: () => void): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || !down() || tr.annotation(fromDisk) === true) return tr;
    tried();
    return [];
  });
}

/** A note's card on a board, its room come back another with text it never
 *  took ("lost", review of 2026-12-06): that text beside the note in a
 *  conflict's copy before the card reads the note again, as the note's tab
 *  keeps it (note/live.ts `keepTyped`, ADR 0073 item 7); said in the status.
 *  "same" when the disk holds it already; null when no copy could be made
 *  (said): the card keeps the text, unsaved, and the note is not read over it. */
export async function cardTypedCopy(path: string, mine: string): Promise<string | null | "same"> {
  const disk = await opening.readNote(path);
  const copy = await typedCopy(path, mine, disk.status === "ok" ? disk.data.text : null, async (at) => {
    const r = await commands.createNote(at, mine);
    return r.status === "ok" ? { status: "ok", data: r.data.path } : r;
  });
  if (copy === null) ui.status.textContent = t.lostHeld;
  else if (copy !== "same") {
    await fileMade();
    ui.status.textContent = t.lostKept(name(copy));
  }
  return copy;
}
