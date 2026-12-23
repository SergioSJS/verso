// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { historyField, isolateHistory, redo, undo } from "@codemirror/commands";
import { markdown, markdownKeymap } from "@codemirror/lang-markdown";
import { syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { EditorState, type Extension, Prec } from "@codemirror/state";
import { type KeyBinding, keymap } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";
import { Strikethrough, Table, TaskList } from "@lezer/markdown";
import { EditorView } from "codemirror";
import { commands, type ContractError, type NoteText, type Written } from "../bindings";
import { lineOfPart } from "../blockEmbed";
import { type CardEditing } from "../board/types";
import { h, ui } from "../dom";
import { minimalEdit } from "../edit";
import { completeMarkdown } from "../editor/complete";
import { posAt } from "../editor/posAt";
import { baseEditorExtensions } from "../editor/extensions";
import { fail } from "../errors";
import { imageUrl } from "../images";
import { openNote } from "../layout/spaces";
import { listKeymap } from "../listKeymap";
import { livePreview, redraw } from "../live";
import { opening } from "../opening";
import { name } from "../paths";
import { resolveNoteByName } from "../resolve";
import { settings } from "../settings";
import { t } from "../strings";
import { flashSaved } from "../quietStatus";
import { tableKeymap } from "../table";
import { ConflictBanner, fileMade, keepCopy } from "./conflict";
import { fromDisk, lineSeparator } from "./text";
import { readOnlyText } from "./readOnlyText";
import { may } from "../access";
import { type ClosedWhy, type CollabHandlers, type CollabSession, joinCollab, ySyncAnnotation } from "../collab";
import { applyToRoom, type Held, heldBase, keeping } from "../roomHandover";
import { cardTypedCopy } from "./boardDown";

/* A note edited inside its card on a board (ADR 0057): the note editor
 * in Live Preview, saved as a note's tab saves it — after a pause, over
 * the revision read, atomically — and a refused write shows both versions
 * in the card until the user decides (invariant 11). Keys, and the
 * clipboard, stay in the card: Excalidraw takes a text box that is not an
 * <input> for the board, and would read Delete or a letter as its own.
 * Where the side keeps rooms, the card is in the note's room as a tab is
 * (ADR 0082 item 12): the others' edits come in, the room writes the
 * file; a tab of this window on the same note shares the window's place
 * in the room. */
/** A card's editor as it was left: its text, selection and undo history,
 *  and the revision and line separator that text stands on. */
export type KeptCard = { json: unknown; revision: string; eol: string };
export function cardEditor(host: HTMLElement, path: string, onExit: () => void, kept: Map<string, KeptCard>, onEdit?: () => void, autoFocus = false): CardEditing {
  const editorHost = h("div", "editor card-editor");
  const conflict = new ConflictBanner(
    () => void reload(),
    () => void overwrite(),
    () => void keepBoth(),
  );
  host.replaceChildren(conflict.el, editorHost);
  for (const type of ["keyup", "keypress", "paste", "copy", "cut"]) host.addEventListener(type, (e) => e.stopPropagation());
  host.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onExit();
    }
  });
  let view: EditorView | null = null;
  let revision = "";
  let eol = "\n";
  let dirty = false;
  let timer: number | undefined;
  let saving: Promise<void> = Promise.resolve();
  let gone = false;
  /** The note's room, while the card is in it. */
  let room: CollabSession | null = null;
  const inRoom = (): boolean => room !== null && room.live;
  const text = (): string => view?.state.doc.sliceString(0, undefined, eol) ?? "";
  let readOnly = false;
  const extensions = (): Extension[] => {
    const md = markdown({ codeLanguages: languages, extensions: [Table, TaskList, Strikethrough] });
    const live = livePreview({
      imageUrl: (target) => imageUrl(path, target, () => view?.dispatch({ effects: redraw.of(null) })),
      navigate: (target) => {
        const to = resolveNoteByName(target.split(/[#^]/)[0] ?? "", path);
        if (to) openNote(to, false);
        else ui.status.textContent = t.unresolved(target);
      },
      copyLabels: { copy: t.copyCode, copied: t.codeCopied },
      notePath: () => path,
    });
    const keys: KeyBinding[] = [
      { key: "Mod-s", run: () => (void save(), true) },
      { key: "Escape", run: () => (onExit(), true) },
    ];
    return [
        baseEditorExtensions,
        md.language.data.of({ autocomplete: completeMarkdown }),
        md,
        syntaxHighlighting(classHighlighter),
        EditorView.contentAttributes.of({ spellcheck: String(settings.spellcheck), autocorrect: settings.spellcheck ? "on" : "off", autocapitalize: "off", "aria-label": name(path) }),
        tableKeymap,
        listKeymap,
        keymap.of(markdownKeymap),
        EditorView.lineWrapping,
        live,
        readOnly ? readOnlyText : [],
        Prec.high(keymap.of(keys)),
        EditorView.updateListener.of((u) => {
          if (!u.docChanged || u.transactions.some((tr) => tr.annotation(fromDisk))) return;
          // The others' edits, brought in by the room: nothing of the card's.
          if (room && u.transactions.every((tr) => !tr.docChanged || tr.annotation(ySyncAnnotation) !== undefined)) return;
          dirty = true;
          // An edit keeps the board's tab, as an edit keeps a note's (ADR 0059).
          onEdit?.();
          // In the room, the room writes the note once the edits settle.
          if (inRoom()) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (dirty && !conflict.up) void save();
          }, Math.max(0.3, settings.autosave) * 1000);
        }),
      ];
  };
  const show = (note: Pick<NoteText, "path" | "text"> & { revision?: string }): void => {
    revision = room?.revision ?? note.revision ?? revision;
    const sep = lineSeparator(note.text);
    eol = room ? (room.crlf ? "\r\n" : "\n") : (sep ?? "\n");
    // Mixed line endings, or a reader on a server (ADR 0076 item 11).
    readOnly = sep === null || !may(note.path, "edit") || (room?.reader ?? false);
    const st = room ? EditorState.create({ doc: room.initial(), extensions: [extensions(), room.extension()] }) : EditorState.create({ doc: note.text, extensions: extensions() });
    if (view) view.setState(st);
    else view = new EditorView({ parent: editorHost, state: st });
    dirty = false;
    conflict.hide();
  };
  // The card entered again takes up where it was left, ⌘Z included: the
  // disk's text, if it moved on meanwhile, comes in as one edit of its own.
  const resume = (note: NoteText, k: KeptCard): boolean => {
    const sep = lineSeparator(note.text);
    if (sep === null || sep !== k.eol) return false;
    let st: EditorState;
    try {
      st = EditorState.fromJSON(k.json, { extensions: extensions() }, { history: historyField });
    } catch {
      return false;
    }
    eol = sep;
    revision = k.revision;
    view = new EditorView({ parent: editorHost, state: st });
    if (note.revision !== k.revision) {
      const now = sep === "\n" ? note.text : note.text.split(sep).join("\n");
      const edit = minimalEdit(st.doc.toString(), now);
      if (edit) view.dispatch({ changes: edit, annotations: [fromDisk.of(true), isolateHistory.of("full")] });
      revision = note.revision;
    }
    dirty = false;
    return true;
  };
  // What the card does when the note's room speaks.
  const handlers: CollabHandlers = {
    saved: (rev) => {
      revision = rev;
      dirty = false;
    },
    conflict: () => void roomConflict(),
    closed: (why, held) => {
      room = null;
      void roomClosed(why, held);
    },
    remote: () => {},
    local: () => {
      // Out of the room on a synced folder: the card saves here, over the
      // local file's revision (ADR 0082 item 8).
      void opening.readNote(path).then((r) => {
        if (r.status !== "ok" || inRoom()) return;
        revision = r.data.revision;
        if (r.data.text !== text()) {
          dirty = true;
          void save();
        }
      });
    },
    live: () => {
      if (room) revision = room.revision;
    },
    anew: () => {
      room?.release(handlers);
      room = null;
      void reload();
    },
    settle: () => save(),
  };
  const ready = opening.readNote(path).then(async (r) => {
    if (gone) return;
    if (r.status !== "ok") return fail(r.error);
    room = lineSeparator(r.data.text) === null ? null : await joinCollab(path, handlers);
    if (gone) {
      room?.release(handlers);
      room = null;
      return;
    }
    const k = room ? undefined : kept.get(path);
    if (!k || !resume(r.data, k)) show(r.data);
    if (autoFocus && view) view.focus();
  });
  /** The room closed: the note read again. Text it never took goes first, as
   *  a tab's does (note/live.ts `roomClosed`): over the room there is now
   *  ("typed", the server restarted), or beside the note in a copy
   *  ("lost"); no copy made, over the new room after all, and in none of
   *  them the card keeps it, unsaved, the note not read over it. */
  const roomClosed = async (why: ClosedWhy | undefined, held: Held | undefined): Promise<void> => {
    if (why === "typed" && (await typedAgain(held))) return;
    const had = view?.state.doc.toString();
    const copy = (why === "typed" || why === "lost") && view ? await cardTypedCopy(path, text()) : "same";
    if (copy !== null) return reload(had);
    if (!(await typedAgain(held))) dirty = true;
  };
  /** Into the room there is now with what was typed in the card, as a tab's
   *  `typedAgain`; false in no room, or one this person only reads. In the
   *  chain of saves: what is typed meanwhile is the room's to take, never
   *  the file's. */
  const typedAgain = (held: Held | undefined): Promise<boolean> => {
    const run = saving.then(async (): Promise<boolean> => {
      if (!held || !view || gone) return gone;
      const next = await joinCollab(path, handlers).catch(() => null);
      if (!next) return false;
      if (gone || next.reader || !may(path, "edit")) {
        next.release(handlers);
        return gone;
      }
      const typed = view.state.doc.toString();
      const { anchor, head } = view.state.selection.main;
      const base = heldBase(held);
      room = next;
      show({ path, text: next.initial() });
      const { edits, at } = applyToRoom(next.text, base, typed);
      held.put = true;
      dirty = edits.length > 0;
      const end = view.state.doc.length;
      view.dispatch({ selection: { anchor: Math.min(at(anchor), end), head: Math.min(at(head), end) } });
      if (dirty) ui.status.textContent = t.typedBack;
      return true;
    });
    saving = run.then(() => undefined, () => undefined);
    return run;
  };
  /** The note changed on disk while the room's edits waited. */
  const roomConflict = async (): Promise<void> => {
    const fresh = await opening.readNote(path);
    if (fresh.status !== "ok") return fail(fresh.error);
    conflict.show({ text: fresh.data.text, revision: fresh.data.revision }, text());
  };
  const written = (w: Written, mine: string): void => {
    revision = w.note.revision;
    if (text() === mine) dirty = false;
    if (w.warnings.length === 0) flashSaved(ui.status, t.saved);
    else ui.status.textContent = `${t.saved} ${w.warnings.join("; ")}`;
  };
  const refused = async (e: ContractError): Promise<void> => {
    if (e.kind !== "changed") return fail(e);
    const fresh = await opening.readNote(path);
    if (fresh.status !== "ok") return fail(fresh.error);
    conflict.show({ text: fresh.data.text, revision: fresh.data.revision }, text());
  };
  const save = (): Promise<void> => {
    const run = saving.then(async () => {
      if (!view || !dirty) return;
      if (conflict.up) {
        ui.status.textContent = t.conflictPendingBoth;
        return;
      }
      if (room && inRoom()) {
        const r = await commands.collabSave(path);
        if (r.status === "ok") {
          revision = r.data;
          dirty = false;
          flashSaved(ui.status, t.saved);
        } else if (r.error.kind === "changed") await roomConflict();
        else fail(r.error);
        return;
      }
      const mine = text();
      const r = await commands.writeNote(path, mine, revision);
      if (r.status === "ok") written(r.data, mine);
      else await refused(r.error);
    });
    saving = run.catch(() => undefined);
    return run;
  };
  const overwrite = (): Promise<void> => {
    const run = saving.then(async () => {
      const disk = conflict.disk;
      if (!view || !disk) return;
      if (room && inRoom()) {
        const r = await commands.collabResolve(path, "mine");
        if (r.status !== "ok") return fail(r.error);
        conflict.hide();
        revision = r.data;
        dirty = false;
        return;
      }
      const mine = text();
      const r = await commands.writeNote(path, mine, disk.revision);
      if (r.status !== "ok") return refused(r.error);
      conflict.hide();
      written(r.data, mine);
    });
    saving = run.catch(() => undefined);
    return run;
  };
  /** `had`: the text already kept or refused; what is typed after it goes
   *  over the note read again, the caret with it. */
  const reload = async (had?: string): Promise<void> => {
    await saving;
    // In the room, the disk's text for everyone in it.
    if (room && inRoom() && conflict.up) {
      const back = await commands.collabResolve(path, "disk");
      if (back.status !== "ok") return fail(back.error);
      conflict.hide();
      dirty = false;
      return;
    }
    const r = await opening.readNote(path);
    if (r.status !== "ok") return fail(r.error);
    if (!room && !gone && lineSeparator(r.data.text) !== null) room = await joinCollab(path, handlers);
    if (gone) return;
    const back = had !== undefined && view ? keeping(view, () => had, () => may(path, "edit")) : null;
    show(r.data);
    back?.();
  };
  // "Keep both", as a note's tab offers it: the card's text goes beside
  // the note in a copy named as sync names one (ADR 0079 item 8), and the
  // card takes the disk's version — the card stays on its note. The lists
  // are read again after the chain of saves, not in it: that reading
  // rechecks this card, which waits for the chain (an embed's keep both
  // hung there, its banner left up).
  const keepBoth = async (): Promise<void> => {
    const run = saving.then(async (): Promise<string | null> => {
      if (!view || !conflict.up) return null;
      const mine = text();
      const copy = await keepCopy(path, async (at) => {
        const r = await commands.createNote(at, mine);
        return r.status === "ok" ? { status: "ok", data: r.data.path } : r;
      });
      if (!copy) return null;
      // In the room, it goes back to the disk's text for everyone in it.
      if (room && inRoom()) {
        const back = await commands.collabResolve(path, "disk");
        if (back.status !== "ok") fail(back.error);
        conflict.hide();
        dirty = false;
        return copy;
      }
      const r = await opening.readNote(path);
      if (r.status !== "ok") fail(r.error);
      else show(r.data);
      return copy;
    });
    saving = run.then(() => undefined, () => undefined);
    const copy = await run;
    if (!copy) return;
    await fileMade();
    ui.status.textContent = t.keptBoth(name(path), name(copy));
  };
  return {
    isDirty: () => dirty,
    isConflicted: () => conflict.up,
    targetPath: () => path,
    async flush() {
      await ready;
      window.clearTimeout(timer);
      if (conflict.up) return false;
      if (dirty) await save();
      return !dirty && !conflict.up;
    },
    // The folder changed: text typed here is saved, which meets any
    // difference; with nothing typed, the disk's text comes in as one edit.
    async recheck() {
      await ready;
      await saving;
      // In the room, the room brings every change in.
      if (!view || gone || conflict.up || inRoom()) return;
      if (dirty) return void (await save());
      const r = await opening.readNote(path);
      if (gone || r.status !== "ok" || r.data.revision === revision || !view) return;
      const sep = lineSeparator(r.data.text);
      if (sep === null || sep !== eol) return show(r.data);
      const now = sep === "\n" ? r.data.text : r.data.text.split(sep).join("\n");
      const edit = minimalEdit(view.state.doc.toString(), now);
      if (edit) view.dispatch({ changes: edit, annotations: [fromDisk.of(true), isolateHistory.of("full")] });
      revision = r.data.revision;
    },
    run(command) {
      void ready.then(() => {
        if (!view || gone) return;
        view.focus();
        (command === "undo" ? undo : redo)(view);
      });
    },
    focusAt(x, y) {
      void ready.then(() => {
        if (!view || gone) return;
        view.focus();
        const at = posAt(view, { x, y });
        view.dispatch({ selection: { anchor: at ?? view.state.doc.length } });
      });
    },
    focusPart(part) {
      void ready.then(() => {
        if (!view || gone) return;
        view.focus();
        const doc = view.state.doc;
        const line = lineOfPart(doc.toString(), part);
        if (line === null) return view.dispatch({ selection: { anchor: 0 } });
        const from = doc.line(line).from;
        view.dispatch({ selection: { anchor: doc.line(line).to }, effects: EditorView.scrollIntoView(from, { y: "start" }) });
      });
    },
    destroy() {
      gone = true;
      window.clearTimeout(timer);
      // Kept only when all of it is on disk: a text not saved (a conflict
      // left open) would come back over the file. In a room the room's
      // text comes back, never a history of it.
      if (view && !dirty && !conflict.up && !readOnly && !room) kept.set(path, { json: view.state.toJSON({ history: historyField }), revision, eol });
      else kept.delete(path);
      room?.release(handlers);
      room = null;
      view?.destroy();
      host.replaceChildren();
    },
  };
}
