// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- The phone's one top bar (2026-11-14) ----------
 * On a phone the row of tabs, the row of the note's folder and modes and
 * the bar of verbs at the bottom took a third of the screen from the text
 * (the maintainer: "a área útil muito pequena"). One row stays at the top:
 * the note's name over its folder, one button that turns Reading into Edit
 * and back, and the open tabs behind their count at the right end, where a
 * thumb reaches. Both the count and the
 * name open the sheet (phoneSheet.ts) with the tabs, the folder, the three
 * modes and the verbs. Drawn only on a phone (`css/phonehead.css`). */

import { h } from "../dom";
import { tableFor } from "../campaign";
import { folderName } from "../folder";
import { icon } from "../icons";
import type { Pane } from "../layout/pane";
import { Leaf } from "../leaves/leaf";
import { NoteLeaf } from "../leaves/note";
import { name as nameOf } from "../paths";
import { folderLine, openSheet } from "./phoneSheet";
import { st } from "./strings";

export class PhoneHead {
  readonly el = h("div", "phone-head");
  /** The tabs' count: at the row's right end, under the thumb (the
   *  maintainer, 2026-11-15) — the pane puts it after its ⋯. */
  readonly count = h("button", "phone-tabs");
  private readonly countN = h("span", "phone-tabs-n");
  private readonly title = h("button", "phone-title");
  private readonly name = h("span", "phone-title-name");
  private readonly where = h("span", "phone-title-path");
  /** Who else is here, live: the tab's own mark (liveWho.ts) said again
   *  under its name, since a phone hides the row it stands in. */
  private readonly live = h("span", "live-mark phone-live");
  private readonly line = h("span", "phone-title-line");
  /** The tab whose live mark is watched. */
  private liveOf: HTMLElement | null = null;
  private readonly liveWatch = new MutationObserver(() => this.paintLive());
  private readonly mode = h("button", "phone-mode");
  /** The way back to the board she came from: a sheet opened from her token
   *  covers the map, and only the tabs' count led back (the VTT review of
   *  2026-12-22). In words: a mark alone was not found. */
  private readonly back = h("button", "phone-back");
  private readonly backWord = h("span", "phone-back-word");
  /** A board's undo and redo (2026-11-15): pressing Excalidraw's own,
   *  which the phone's board keeps out of sight (css/boardphone.css). */
  private readonly undo = h("button", "phone-hist phone-undo");
  private readonly redo = h("button", "phone-hist phone-redo");
  /** The tab whose undo and redo are watched (Leaf.phoneHistory). */
  private history: Leaf | null = null;
  private historyFrame = 0;
  private readonly historyWatch = new MutationObserver(() => {
    if (this.historyFrame) return;
    this.historyFrame = requestAnimationFrame(() => {
      this.historyFrame = 0;
      this.paintHistory();
    });
  });
  /** The note whose mode buttons are watched, and the mode drawn. */
  private watched: NoteLeaf | null = null;
  private drawn = "";
  private readonly modeWatch = new MutationObserver(() => this.paint());

  constructor(private readonly pane: Pane) {
    for (const b of [this.count, this.title, this.mode, this.undo, this.redo, this.back]) b.type = "button";
    this.back.hidden = true;
    this.back.append(icon("chevronLeft"), this.backWord);
    this.back.addEventListener("click", () => {
      const to = this.pane.boardBehind();
      if (to) this.pane.goTo(to.at);
    });
    for (const [b, label, mark, which] of [[this.undo, st.undo, "undo", "undo"], [this.redo, st.redo, "redo", "redo"]] as const) {
      b.setAttribute("aria-label", label);
      b.title = label;
      b.append(icon(mark));
      b.hidden = true;
      b.addEventListener("click", () => this.pane.active?.phoneHistory()?.[which].click());
    }
    this.count.setAttribute("aria-haspopup", "dialog");
    this.title.setAttribute("aria-haspopup", "dialog");
    this.count.append(this.countN);
    this.line.append(this.where, this.live);
    this.live.hidden = true;
    this.title.append(this.name, this.line);
    this.count.addEventListener("click", () => openSheet(pane, this.count));
    this.title.addEventListener("click", () => openSheet(pane, this.title));
    this.mode.addEventListener("click", () => this.toggleMode());
    this.el.append(this.back, this.title, this.mode, this.undo, this.redo);
    // A tab opened, closed, renamed or brought to the front.
    new MutationObserver(() => this.paint()).observe(pane.tabList, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-selected", "title"] });
    // A folder opened: its name, while no tab is open.
    addEventListener("verso:folder-shown", this.repaint);
    // The pane moved along its trail: the board behind may be another.
    document.addEventListener("verso:nav", this.repaintBack);
    this.paint();
  }
  private readonly repaint = (): void => this.paint();
  private readonly repaintBack = (): void => this.paintBack();
  /** The pane left the layout. */
  dispose(): void {
    removeEventListener("verso:folder-shown", this.repaint);
    document.removeEventListener("verso:nav", this.repaintBack);
    this.modeWatch.disconnect();
    this.historyWatch.disconnect();
    this.liveWatch.disconnect();
    cancelAnimationFrame(this.historyFrame);
  }

  /** What the bar says now. A text is replaced only when it changes:
   *  WebKit drops the click whose text was replaced under the finger. */
  paint(): void {
    const n = String(this.pane.leaves.length);
    if (this.countN.textContent !== n) this.countN.textContent = n;
    const tabs = st.openTabs(this.pane.leaves.length);
    this.count.setAttribute("aria-label", tabs);
    this.count.title = tabs;
    const leaf = this.pane.active;
    // No tab: the folder's name, over nothing.
    const name = leaf ? leaf.tabName.textContent ?? "" : folderName;
    if (this.name.textContent !== name) this.name.textContent = name;
    const where = folderLine(leaf?.path ?? "");
    if (this.where.textContent !== where) this.where.textContent = where;
    this.where.hidden = where === "";
    this.title.setAttribute("aria-label", st.headTitle(name));
    this.paintBack();
    const note = leaf instanceof NoteLeaf ? leaf : null;
    if (note !== this.watched) {
      this.modeWatch.disconnect();
      if (note) this.modeWatch.observe(note.modes, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
      this.watched = note;
    }
    // A board: its undo and redo, watched while it is in front (its face
    // turned, Excalidraw's buttons drawn or turned off).
    if (leaf !== this.history) {
      this.historyWatch.disconnect();
      this.history = leaf && leaf.phoneHistory !== Leaf.prototype.phoneHistory ? leaf : null;
      if (this.history) this.historyWatch.observe(this.history.el, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "class"] });
    }
    this.paintHistory();
    // A note's, a text file's or a board's live mark, followed while it is in front.
    const liveMark = leaf?.el.querySelector<HTMLElement>(".live-mark:not(.phone-live)") ?? null;
    if (liveMark !== this.liveOf) {
      this.liveWatch.disconnect();
      if (liveMark) this.liveWatch.observe(liveMark, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "title", "data-live"] });
      this.liveOf = liveMark;
    }
    this.paintLive();
    this.mode.hidden = note === null;
    if (!note) return;
    const reading = note.mode === "preview";
    const label = reading ? st.modeToEdit : st.modeToRead;
    this.mode.setAttribute("aria-label", label);
    this.mode.title = label;
    // The mark of the mode the note is in: the book while reading.
    const mark = note.mode === "preview" ? "reading" : note.mode === "live" ? "edit" : "source";
    if (this.drawn !== mark) {
      this.drawn = mark;
      this.mode.replaceChildren(icon(mark));
    }
  }

  /** The board behind what is in front: a table's is its map. */
  private paintBack(): void {
    const to = this.pane.boardBehind();
    this.back.hidden = to === null;
    if (!to) {
      // Nor in the page: the board behind may be one its reader lost.
      this.back.removeAttribute("title");
      this.back.removeAttribute("aria-label");
      return;
    }
    const word = tableFor(to.path) ? st.backMap : st.backBoard;
    if (this.backWord.textContent !== word) this.backWord.textContent = word;
    const label = st.backTo(word, nameOf(to.path));
    if (this.back.title === label) return;
    this.back.title = label;
    this.back.setAttribute("aria-label", label);
  }

  /** The live mark under the name: the same words and state as the tab's
   *  own (its title holds the whole line). */
  private paintLive(): void {
    const mark = this.liveOf;
    const line = mark && !mark.hidden ? mark.title || mark.textContent || "" : "";
    this.live.hidden = line === "";
    if (this.live.textContent !== line) this.live.textContent = line;
    const kind = mark?.dataset["live"] ?? "";
    if (this.live.dataset["live"] !== kind) this.live.dataset["live"] = kind;
  }

  /** The board's undo and redo shown, and off as Excalidraw's are. */
  private paintHistory(): void {
    const hist = this.history?.phoneHistory() ?? null;
    for (const [b, own] of [[this.undo, hist?.undo], [this.redo, hist?.redo]] as const) {
      b.hidden = !own;
      if (own && b.disabled !== own.disabled) b.disabled = own.disabled;
    }
  }

  /** Reading to Edit, and any editing mode back to Reading: through the
   *  note's own mode buttons, so a reader's guard and an open card's save
   *  hold here as they do there. */
  private toggleMode(): void {
    const note = this.pane.active;
    if (!(note instanceof NoteLeaf)) return;
    note.modeButtons[note.mode === "preview" ? "live" : "preview"].click();
    this.paint();
  }
}
