// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note of a folder of this computer that syncs, live in the server's
// room while the sync's link is up (ADR 0082). Out of the room — the link
// dropped, sync paused or off, the person's setting — the tab keeps its
// text and goes local: it reads the local file's revision and saves there
// (item 8). Back in the same room, what was typed meanwhile merges; in
// another one, the tab reads the note anew once sync compared its text
// from the base — the text kept in the file, or beside it in a copy
// (item 9). The state is said in words in the tab and the status bar, and
// to a screen reader (item 14).

import { Transaction } from "@codemirror/state";
import { commands } from "../../bindings";
import { type ClosedWhy, closedLine, joinCollab, type LocalWhy } from "../../collab";
import { type LiveState, liveLine, liveWords, localSaid } from "../../coeditWords";
import { h, ui } from "../../dom";
import { paintMark, paintWho } from "../liveWho";
import { peopleChanged, sayOf } from "../livePeople";
import { layout, spaces } from "../../layout/spaces";
import { baseOf, edited, placed, type Held, heldBase } from "../../roomHandover";
import type { LiveHolder } from "../../roomWrites";
import type { NoteLeaf } from "../note";
import { fileMade, typedCopy } from "../conflict";
import { tellOutcomes } from "../../changes";
import { movingNow } from "../../files";
import { name } from "../../paths";
import { t } from "../../strings";

function lang(): string {
  return document.documentElement.lang;
}

/** Said to a screen reader: the status line is a live region. */
export function say(text: string): void {
  ui.status.textContent = text;
}

/** The status bar's line for the active note, beside the sync's state. */
export function bar(): HTMLElement {
  let b = document.getElementById("live-state");
  if (b) return b;
  b = h("span", "status-live");
  b.id = "live-state";
  b.hidden = true;
  (document.getElementById("sync-state") ?? ui.status).after(b);
  return b;
}

/** The note's state now; null when it is in no room, or alone in one on a
 *  server within reach. On a server the words are the same a board and a text
 *  file say (`textLive.ts`): the marks of who is in the note are for the eyes
 *  only, and a screen reader had nothing here (2026-12-22). */
export function liveState(this: NoteLeaf): LiveState | null {
  if (this.catching) return { kind: "catching" };
  const c = this.collab;
  if (!c) return null;
  if (!c.synced) {
    if (c.down) return { kind: "down" };
    const others = c.others();
    const mine = c.elsewhere();
    return others.length > 0 || mine ? { kind: "live", others, reader: c.reader, mine } : null;
  }
  if (!c.live) return { kind: "local", why: c.why ?? "offline" };
  return { kind: "live", others: c.others(), reader: c.reader, mine: c.elsewhere() };
}

/** The way into the note's room for a write that is not a keystroke —
 *  the properties panel, a PDF's quote (roomWrites.ts): an edit of this
 *  tab's editor, which the room's binding sends on as typing goes, and
 *  which ⌘Z here undoes. Null when the note is not live: out of its
 *  room, read-only for this person, or stopped on a conflict waiting
 *  for a choice — then the write goes to the file as before, and stops
 *  there on the conflict. */
export function roomHolder(this: NoteLeaf): LiveHolder | null {
  if (!this.collab?.live || this.readOnly || this.conflict.up || this.destroyed) return null;
  return {
    text: () => this.editor.state.doc.toString(),
    edit: (change) => this.editor.dispatch({ changes: change, annotations: Transaction.userEvent.of("input") }),
  };
}

/** The state said in the tab and, for the active note, in the status bar. */
export function paintLive(this: NoteLeaf): void {
  const st = this.liveState();
  const line = st ? liveLine(st, lang()) : "";
  this.liveMark.hidden = !st;
  paintMark(this.liveMark, line, st?.kind ?? "");
  paintWho(this, this.liveMark, st?.kind === "live" ? st.others : []);
  if (this.pane.active !== this || layout().focused !== this.pane) return;
  const b = bar();
  b.hidden = !st;
  b.textContent = line;
  b.dataset["live"] = st?.kind ?? "";
}

/** The people in the note changed: said, and shown. */
export function presenceChanged(this: NoteLeaf): void {
  const now = this.collab?.others() ?? [];
  const fresh = this.collab?.synced ? peopleChanged(this, this.liveOthers, now, lang(), "note") : [];
  this.liveOthers = now;
  this.paintLive();
  paintWho(this, this.liveMark, now, fresh);
}

/** Out of the room, the text kept (item 8): the revision is the local
 *  file's now, and the autosave writes the text there when the two
 *  differ — over that revision, so invariant 11 holds and nothing typed
 *  is lost. */
export async function wentLocal(this: NoteLeaf, why: LocalWhy): Promise<void> {
  this.liveOthers = [];
  this.paintLive();
  sayOf(this, localSaid(why, lang()));
  const path = this.path;
  const r = await commands.readNote(path);
  if (this.destroyed || path !== this.path || !this.collab || this.collab.live) return;
  if (r.status !== "ok") {
    if (r.error.kind === "not_found" && !this.gone) this.markGone();
    return;
  }
  const differs = r.data.text !== this.editorText();
  // A file that is not the one the tab holds (sync wrote it meanwhile) and
  // differs from the text keeps the tab's old revision: the save meets the
  // difference and shows both, never writes over it (invariant 11).
  const unchanged = this.seen !== null && this.seen.revision === this.revision && this.seen.text === r.data.text;
  if (!differs || unchanged || r.data.revision === this.revision || this.collab.revision === r.data.revision) this.revision = r.data.revision;
  this.setDirty(differs);
  if (differs) this.scheduleSave();
}

/** Back in the same room (item 9): what was typed meanwhile went with it;
 *  the room's revision is the tab's again. */
export function cameBack(this: NoteLeaf): void {
  if (this.collab) this.revision = this.collab.revision;
  this.liveOthers = this.collab?.others() ?? [];
  this.paintLive();
  sayOf(this, liveWords(lang()).back);
}

/** Back, in another room (item 9): the tab's text saved here first, out
 *  of the room; then read anew — sync compares it from the base before
 *  the join, so it is in the note or beside it in a copy, never lost. */
export async function readAnew(this: NoteLeaf): Promise<void> {
  await this.flush();
  const before = this.editorText();
  this.collab?.release(this.roomHandlers);
  this.collab = null;
  await this.load(this.path, true);
  if (this.destroyed) return;
  this.paintLive();
  if (this.editorText() !== before) sayOf(this, liveWords(lang()).anew);
}

const noBar = (): void => {
  const b = document.getElementById("live-state");
  if (b) b.hidden = true;
};
// The status bar follows the note that is active; a tab whose file is no
// longer shared says nothing of a room.
addEventListener("verso:leaf-active", (e) => {
  const leaf = (e as CustomEvent<{ paintLive?: () => void; unshared?: boolean } | null>).detail;
  if (leaf?.paintLive && !leaf.unshared) return leaf.paintLive();
  noBar();
});
addEventListener("verso:leaf-unshared", (e) => {
  if ((e as CustomEvent).detail === layout().focused) noBar();
});

// Editing together turned on again for the folder (item 15): a note open
// with nothing unsaved is read again, and joins its room.
addEventListener("verso:live-together", () => {
  for (const sp of spaces)
    for (const pane of sp.layout.panes())
      for (const l of pane.leaves) {
        const n = l as unknown as NoteLeaf;
        if (typeof n.paintLive === "function" && n.collab === null && !n.dirty && n.path && !n.readOnly) void n.load(n.path, true);
      }
});

/** The room came back another with text this tab typed while the link was
 *  down (`roomClosed`, "lost"): that text beside the note in a conflict's
 *  copy before the note is read again (ADR 0073 item 7, Revisions
 *  2026-10-12; conflict.ts `typedCopy`), the lists told of it. */
export async function keepTyped(this: NoteLeaf, path: string, disk: string | null): Promise<string | null | "same"> {
  const mine = this.editorText();
  const copy = await typedCopy(path, mine, disk, async (at) => {
    const r = await commands.createNote(at, mine);
    return r.status === "ok" ? { status: "ok", data: r.data.path } : r;
  });
  if (copy !== null && copy !== "same") await fileMade();
  return copy;
}

/** The room closed: the note read again from the disk, on its own (at a
 *  device's rename's new name, ADR 0079). Text the room never took goes
 *  first: over the room there is now, when the file is as the old one left
 *  it ("typed", the server restarted), or beside the note in a copy
 *  ("lost", `keepTyped`); where no copy may be made — a player's rights —
 *  over the new room after all, the words typed never dropped. Gone from
 *  the disk, or out of every room, the tab keeps its text, said in words —
 *  never the system's text of a failed read. `held`: `CollabHandlers.closed`. */
export async function roomClosed(this: NoteLeaf, why?: ClosedWhy, held?: Held): Promise<void> {
  const path = this.path;
  await this.loading;
  if (this.destroyed || path !== this.path) return;
  const load = this.loads;
  const moved = (): boolean => this.destroyed || load !== this.loads || path !== this.path || movingNow(path);
  if (why === "typed" && (await this.typedAgain(path, held))) return;
  if (moved()) return;
  const note = await commands.readNote(path);
  if (moved()) return;
  const gone = note.status !== "ok" && note.error.kind === "not_found";
  const copy = (why === "lost" || why === "typed") && !gone ? await this.keepTyped(path, note.status === "ok" ? note.data.text : null) : "same";
  if (moved()) return;
  if (gone) return this.keptOut(true);
  if (copy === null) {
    if (await this.typedAgain(path, held)) return;
    return moved() ? undefined : this.keptOut(false);
  }
  await this.load(path, true, false, why === undefined ? this.textsSeen() : null);
  ui.status.textContent = copy !== "same" ? t.lostKept(name(copy)) : (closedLine(why) ?? ui.status.textContent);
}

/** What the text on screen was typed over, for a note read again under the
 *  person writing it — renamed by another, its room closed: the texts its
 *  room last had, or the text itself where nothing waits to be saved. Null:
 *  nothing to keep, or text typed out of any room, which the file has yet
 *  to take. */
export function textsSeen(this: NoteLeaf): readonly string[] | null {
  if (!this.note || this.failed !== null || this.conflict.up) return null;
  const room = this.collab?.live ? this.collab.hadTexts() : this.roomSeen;
  return room ?? (this.dirty ? null : [this.editor.state.doc.toString()]);
}

/** Before the note read again takes the editor: what puts back, over it,
 *  what was typed since the texts `seen`, and the caret (the review of
 *  2026-12-22: the game master renamed a sheet being written, the words of
 *  those moments were dropped and the next ones went to the note's top).
 *  Into the room or the file as typing goes; ⌘Z undoes it. */
export function typedKept(this: NoteLeaf, seen: readonly string[]): () => void {
  const { doc, selection } = this.editor.state;
  const typed = doc.toString();
  const { anchor, head } = selection.main;
  return () => {
    const now = this.editor.state.doc.toString();
    const base = baseOf(now, typed, seen);
    const edit = this.readOnly ? null : edited(base, typed);
    if (edit) this.editor.dispatch({ changes: placed(now, base, edit), annotations: Transaction.userEvent.of("input") });
    const end = this.editor.state.doc.length;
    this.editor.dispatch({ selection: { anchor: Math.min(anchor, end), head: Math.min(head, end) } });
  };
}

/** Into the room there is now with the tab's text as it is: what was typed
 *  over what the old room had (`held`) goes into it as one edit
 *  (`takeRoom`), the cursor kept; what another holder of the old room put
 *  there already, not again. False: in no room, or one this person only
 *  reads. */
export async function typedAgain(this: NoteLeaf, path: string, held: Held | undefined): Promise<boolean> {
  if (!held) return false;
  const load = this.loads;
  // What is typed meanwhile is the room's to take, not the file's.
  this.joiningRoom = true;
  try {
    const room = await joinCollab(path, this.roomHandlers).catch(() => null);
    if (!room) return false;
    const note = await commands.readNote(path);
    if (note.status !== "ok" || room.reader || this.destroyed || load !== this.loads || path !== this.path) {
      room.release(this.roomHandlers);
      return false;
    }
    this.takeRoom(room, note.data, heldBase(held));
    held.put = true;
    this.revision = room.revision;
    this.previewStale = true;
  } finally {
    this.joiningRoom = false;
  }
  this.paintLive();
  say(t.typedBack);
  return true;
}

/** The room closed and the note is not read again (`roomClosed`): gone
 *  from the disk — deleted or moved on another device — or holding text
 *  the room never took, of which no copy could be made. The tab keeps its
 *  text, out of the room, and says so in words; unsaved text then goes
 *  over the revision read, or shows both (invariant 11). */
export function keptOut(this: NoteLeaf, gone: boolean): void {
  // The caret stays where it is: the next word typed went to the note's top.
  const { doc, selection } = this.editor.state;
  this.editor.setState(this.editorState(doc.toString()));
  this.editor.dispatch({ selection: { anchor: selection.main.anchor, head: selection.main.head } });
  this.applyMode();
  if (!gone) {
    this.setDirty(true);
    say(t.lostHeld);
  } else if (!this.gone) {
    this.markGone();
    tellOutcomes([{ leaf: this, outcome: "gone" }]);
  }
}
