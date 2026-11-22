// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Import Universal VTT map…" (ADR 0121 item 7, T9): the person chooses or
// drops one `.dd2vtt`, `.uvtt` or `.df2vtt`; the dialog says what the file
// is and what the import will make, in which folder, before anything is
// written. The file is read here, in the page (no path crosses, ADR 0026
// rule 4) and written through the contract (importUvtt.ts). At a table the
// game master is offered "players do not see this picture yet", on.

import { may, tableViewer } from "../access";
import { afterFileChange } from "../changes";
import { tableFor } from "../campaign";
import { asDialog, closed, opened } from "../dialogs/a11y";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { allFiles, allNotes } from "../folder";
import { openNote } from "../layout/spaces";
import { focusOnOpen } from "../screen/openFocus";
import { allFolders, openFolders, revealInTree } from "../tree/tree";
import { rememberImportParent } from "../watabou/dialog";
import { WALLS_WARN } from "../board/walls";
import { type Uvtt, MAX_UVTT_BYTES, readUvtt } from "./read";
import { folderName, importUvtt } from "./importUvtt";
import { realOps } from "./realOps";
import { LANG, t } from "../strings";
import { uw } from "./words";

const MB = 1024 * 1024;

/** Open the dialog; `folder` is where the map's folder goes by default
 *  (`""`: the root). `files`, when given, are taken as if chosen. */
export function showUvttImport(folder: string, files: File[] = []): void {
  const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const shade = h("div", "quick wb-import");
  const box = h("div", "quick-box wb-import-box");
  const title = h("h2", "wb-import-title", uw.title);
  title.id = `uvtt-import-${Date.now()}`;
  const intro = h("p", "wb-import-intro", uw.intro);
  const drop = h("div", "wb-import-drop");
  const pick = h("input");
  pick.type = "file";
  pick.accept = ".dd2vtt,.uvtt,.df2vtt,.json";
  pick.hidden = true;
  const choose = h("button", "", uw.choose);
  choose.type = "button";
  drop.append(choose, h("span", "wb-import-hint", uw.dropHere), pick);
  const seen = h("ul", "wb-import-seen");
  seen.setAttribute("aria-live", "polite");
  const where = h("select");
  const folders = ["", ...allFolders.filter((f) => f !== "" && may(f, "createNote") && may(f, "createBoard"))];
  for (const f of folders) {
    const o = h("option", "", f === "" ? "/" : f);
    o.value = f;
    where.append(o);
  }
  where.value = folders.includes(folder) ? folder : "";
  const whereLabel = h("label", "wb-import-field");
  whereLabel.append(h("span", "", uw.where), where);
  // The game master at a table: the picture is hidden from the players first.
  const hide = h("input");
  hide.type = "checkbox";
  hide.checked = true;
  hide.id = `uvtt-hide-${Date.now()}`;
  const hideRow = h("div", "wb-import-check");
  const hideLabel = h("label", "", uw.hideLabel);
  hideLabel.htmlFor = hide.id;
  const hideNote = h("p", "wb-import-hint", uw.hideNote);
  hideNote.id = `${hide.id}-note`;
  hide.setAttribute("aria-describedby", hideNote.id);
  hideRow.append(hide, hideLabel, hideNote);
  const makes = h("p", "wb-import-makes");
  // While the map is written (a 6 MB file took ten seconds and the dialog
  // said nothing, the real-app retest of 2026-11-22).
  const working = h("p", "wb-import-working");
  working.setAttribute("role", "status");
  working.hidden = true;
  const problem = h("p", "wb-import-problem");
  problem.setAttribute("role", "alert");
  const actions = h("div", "confirm-actions");
  const cancel = h("button", "ghost", uw.cancel);
  cancel.type = "button";
  const create = h("button", "save", uw.create);
  create.type = "button";
  create.disabled = true;
  actions.append(cancel, create);
  box.append(title, intro, drop, seen, whereLabel, hideRow, makes, working, problem, actions);
  shade.append(box);
  asDialog(shade, uw.title, () => close(), title.id);
  document.body.append(shade);
  opened(shade);
  focusOnOpen(choose);

  let chosen: { name: string; map: Uvtt } | null = null;
  let lines: string[] = [uw.empty];
  const close = (): void => {
    // The picture's base64 (tens of megabytes) is let go with the dialog.
    chosen = null;
    shade.remove();
    closed(shade);
    if (back?.isConnected) back.focus();
  };
  /** Whether the import hides the picture first: the game master's, at a table. */
  const hiding = (): boolean => hide.checked && tableViewer() === "owner" && tableFor(where.value) !== undefined;
  const say = (): void => {
    seen.replaceChildren(...lines.map((l) => h("li", "", l)));
    hideRow.hidden = !(tableViewer() === "owner" && tableFor(where.value) !== undefined);
    create.disabled = chosen === null;
    makes.textContent = chosen ? uw.makes(folderName(chosen.name, uw.untitled, where.value, takenNow()), hiding()) : "";
    problem.textContent = "";
  };
  const take = async (list: FileList | File[] | null): Promise<void> => {
    const f = list?.[0];
    if (!f) return;
    chosen = null;
    if (f.size > MAX_UVTT_BYTES) {
      lines = [uw.tooBig(f.name, Math.ceil(f.size / MB), MAX_UVTT_BYTES / MB)];
      return say();
    }
    const r = readUvtt(await f.text(), f.size);
    if (!r.ok) {
      lines = [r.why === "tooBig" ? uw.tooBig(f.name, Math.ceil(f.size / MB), MAX_UVTT_BYTES / MB) : uw.why[r.why]];
      return say();
    }
    chosen = { name: f.name, map: r };
    lines = [uw.summary(r.squares[0], r.squares[1], r.cell, r.segments.length, r.portals.length)];
    if (r.segments.length + r.portals.length > WALLS_WARN) lines.push(uw.manyWalls(r.segments.length + r.portals.length));
    if (r.lights.length > 0) lines.push(uw.lights(r.lights.length));
    if (r.lightsSkipped > 0) lines.push(uw.lightsSkipped(r.lightsSkipped));
    if (r.skipped > 0) lines.push(uw.skipped(r.skipped));
    if (r.origin[0] !== 0 || r.origin[1] !== 0) lines.push(uw.origin);
    say();
  };
  choose.addEventListener("click", () => pick.click());
  pick.addEventListener("change", () => void take(pick.files).then(() => (pick.value = "")));
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  // The whole dialog takes a drop: the window's own handler (which would
  // attach the file to the note under it) sees it taken.
  box.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    drop.classList.remove("over");
    void take(e.dataTransfer?.files ?? null);
  });
  box.addEventListener("dragover", (e) => e.preventDefault());
  where.addEventListener("change", say);
  hide.addEventListener("change", say);
  cancel.addEventListener("click", close);
  create.addEventListener("click", () => void go());
  const go = async (): Promise<void> => {
    if (!chosen) return;
    const parent = where.value;
    if (!may(parent, "createNote") || !may(parent, "createBoard")) return void (problem.textContent = t.errNoCreate);
    create.disabled = true;
    const taken = takenNow();
    const name = folderName(chosen.name, uw.untitled, parent, taken);
    const hidden = hiding();
    const busy = (on: boolean): void => {
      working.hidden = !on;
      working.textContent = on ? uw.working : "";
      if (on) box.setAttribute("aria-busy", "true");
      else box.removeAttribute("aria-busy");
    };
    busy(true);
    const r = await importUvtt(chosen.map, parent, name, taken, hidden, realOps, LANG).finally(() => busy(false));
    if ("exists" in r) {
      problem.textContent = uw.exists;
      create.disabled = false;
      return;
    }
    if ("failed" in r) {
      create.disabled = false;
      if (r.hiding) problem.textContent = uw.hideFailed;
      if (r.failed) fail(r.failed);
      return;
    }
    rememberImportParent(parent);
    close();
    openFolders.add(parent);
    openFolders.add(r.folder);
    await afterFileChange();
    void revealInTree(r.board);
    ui.status.textContent = uw.made(r.folder) + (r.hidden ? uw.madeHidden : "");
    openNote(r.board, true);
  };
  if (files.length > 0) void take(files);
  else say();
}

/** Every path of the folder, lowercased. */
const takenNow = (): Set<string> => new Set([...allNotes, ...allFiles, ...allFolders].map((p) => p.toLowerCase()));
