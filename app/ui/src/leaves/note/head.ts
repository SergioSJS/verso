// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note's header in one line (the maintainer's decisions of 2026-11-20 on
// the space audit, items 5 and 10): the title, its tools, the modes and —
// with one tab in the pane — the pane's tools share one row at the top of
// the sheet (css/panes.css), the folder's path above it only for a note in
// a subfolder. The row stays at the top while the text scrolls under it,
// its title smaller then, so the modes and the tools are always a click
// away. On a wide pane the column of the note — the row, the properties and
// the text — is centred, at the width the text already had.

import { h } from "../../dom";
import { icon } from "../../icons";
import { st } from "../../screen/strings";
import { t } from "../../strings";
import { WeakList } from "./weakList";

/** What the header needs of its note. */
type Sheeted = { readonly sheet: HTMLElement; readonly preview: HTMLElement; readonly coverBox: HTMLElement };

/** The row follows the sheet's scroll and the column the sheet's width.
 *  Answers the gap that goes right after the row, for its lost height. */
export function followHead(note: Sheeted, head: HTMLElement): HTMLElement {
  const { sheet } = note;
  const gap = h("div", "note-head-gap");
  // Stuck under the top of the sheet: the title smaller. Apart by more than
  // the title's change of height, so the change does not undo itself.
  let stuck = false;
  const scrolled = (): void => {
    const top = note.coverBox.hidden ? 0 : note.coverBox.offsetHeight;
    const now = stuck ? sheet.scrollTop > top + 4 : sheet.scrollTop > top + 48;
    if (now === stuck) return;
    stuck = now;
    // The row is in the sheet's flow: its change of height would move the
    // text under it (a line put at the top by a change of mode went under
    // the row). Stuck, the gap under it takes the height it had, painting
    // nothing; the scroll is left alone, a smooth one too. A box, never a
    // margin: that one merged with the margin of what follows, and the text
    // jumped by it as the row got smaller (2026-12-10).
    const was = head.offsetHeight;
    head.classList.toggle("stuck", now);
    gap.style.height = now ? `${Math.max(0, was - head.offsetHeight)}px` : "";
  };
  sheet.addEventListener("scroll", scrolled, { passive: true });
  // On the next frame: a change of the sheet's sides inside the observer's
  // own call would be a resize loop.
  let frame = 0;
  const soon = (): void => {
    if (!frame) frame = requestAnimationFrame(() => ((frame = 0), centre(note)));
  };
  // (Seen again by the observer when it comes back to the page; one gone
  // from it leaves the list, sound-web I7.)
  new ResizeObserver(() => {
    if (!sheet.isConnected) return shown.delete(note);
    shown.add(note);
    soon();
  }).observe(sheet);
  shown.add(note);
  settingsWatch ??= watchSettings();
  return gap;
}

/** The notes whose column follows the settings: never kept alive by it
 *  (a closed tab's note, its sheet and editor, are collected). */
const shown = new WeakList<Sheeted>();
let settingsWatch: MutationObserver | undefined;
/** The text's width follows the settings (its measure, its size): each
 *  note's column is read again at once, before anything reads the text's
 *  width; a note gone from the page leaves the set. */
function watchSettings(): MutationObserver {
  const root = document.documentElement;
  // pdf.js writes the height of its reader on the same element, inside its
  // own size observer: no setting, and the column moved then was a resize
  // loop (WebKit, 2026-12-10: a note with a PDF embedded).
  const read = (): string => [root.dataset["measure"], root.dataset["lineWidth"], root.style.cssText.replace(/--viewer-container-height:[^;]*;?\s*/, "").trim()].join("|");
  let was = read();
  const watch = new MutationObserver(() => {
    const now = read();
    if (now === was) return;
    was = now;
    shown.each((n) => n.sheet.isConnected, centre);
  });
  watch.observe(root, { attributes: true, attributeFilter: ["data-measure", "data-line-width", "style"] });
  return watch;
}

/** The column centred in the sheet: half of the room the text's own
 *  width leaves, on each side. None when the text takes every width (the
 *  "full" measure) or an infobox stands at its right. */
export function centre(note: Sheeted): void {
  const { sheet, preview } = note;
  if (!sheet.isConnected || sheet.clientWidth === 0) return;
  const col = parseFloat(getComputedStyle(preview).maxWidth);
  const style = getComputedStyle(sheet);
  const was = parseFloat(style.getPropertyValue("--note-centre")) || 0;
  const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) - 2 * was;
  // The text hangs half a rem left of the column (css/reading.css).
  const room = sheet.clientWidth - pad - col;
  const extra = Number.isFinite(col) && !sheet.classList.contains("with-infobox") ? Math.max(0, Math.floor(room / 2)) : 0;
  if (Math.abs(extra - was) < 1) return;
  sheet.style.setProperty("--note-centre", `${extra}px`);
}

/** *Add property* among the title's tools, for a note that has none: its
 *  panel takes no room until then (css/panes.css shows the button while the
 *  panel is empty and may be written). */
export function addPropertyTool(run: () => void): HTMLButtonElement {
  const b = h("button", "note-add-prop-btn");
  b.type = "button";
  b.append(icon("tag"));
  b.title = t.addProperty;
  b.setAttribute("aria-label", t.addProperty);
  b.addEventListener("click", run);
  return b;
}

/** What a note's section of the phone's ⋯ sheet needs of it. */
type Tooled = {
  readonly stickerBtn: HTMLButtonElement;
  readonly addCoverBtn: HTMLButtonElement;
  readonly star: HTMLButtonElement;
  readonly access: { readonly el: HTMLElement };
  readonly readOnly: boolean;
  renameHere(): void;
  addProperty(): void;
};

/** On a phone the title is the top bar's alone (item 6 of 2026-11-20): the
 *  title row's tools leave the page for this section of the ⋯ sheet, in
 *  the row's order — the sticker, the name, the cover, the bookmark, who
 *  sees it — and the properties' Add after them. Each does what the row's
 *  own button does, once the sheet has closed. */
export function sheetSection(this: Tooled, done: () => void): HTMLElement | null {
  const box = h("div", "phone-sheet-note");
  const grid = h("div", "phone-sheet-verbs");
  const verb = (id: string, mark: string, label: string, run: () => void): void => {
    const b = h("button", "phone-sheet-verb");
    b.type = "button";
    b.dataset["verb"] = id;
    b.append(icon(mark), h("span", "", label));
    b.addEventListener("click", () => {
      done();
      // The keyboard back on the top bar the sheet came from: a dialog the
      // verb opens gives it back there when it closes.
      document.querySelector<HTMLElement>(".pane.focused .phone-title")?.focus({ preventScroll: true });
      run();
    });
    grid.append(b);
  };
  const shown = (b: HTMLElement): boolean => !b.hidden && getComputedStyle(b).display !== "none";
  if (shown(this.stickerBtn)) verb("sticker", "sparkles", this.stickerBtn.title || t.changeSticker, () => this.stickerBtn.click());
  if (!this.readOnly) verb("rename", "edit", t.rename, () => this.renameHere());
  if (shown(this.addCoverBtn)) verb("cover", "image", t.addCover, () => this.addCoverBtn.click());
  verb("bookmark", "star", this.star.title, () => this.star.click());
  const who = this.access.el.querySelector<HTMLButtonElement>("button");
  if (who && shown(this.access.el)) verb("access", "users", who.getAttribute("aria-label") ?? who.title, () => who.click());
  if (!this.readOnly) verb("property", "plus", t.addProperty, () => this.addProperty());
  if (grid.childElementCount === 0) return null;
  box.append(h("h2", "phone-sheet-heading", st.sheetNote), grid);
  return box;
}

/** The header row stays on screen when the sheet does not: a drawing or a
 *  web page shown in the sheet's place takes the row above it, the modes
 *  and the pane's tools still in reach; back in the sheet with the text. */
export function headFollowsSheet(note: { readonly el: HTMLElement; readonly sheet: HTMLElement; readonly coverBox: HTMLElement }): void {
  const head = note.sheet.querySelector<HTMLElement>(":scope > .note-head") ?? note.el.querySelector<HTMLElement>(":scope > .note-head");
  if (!head) return;
  if (note.sheet.hidden && head.parentElement !== note.el) note.el.prepend(head);
  else if (!note.sheet.hidden && head.parentElement !== note.sheet) note.coverBox.after(head);
}

/** `change` to the header row — its Save button coming or going — with the
 *  text under the row left where it is on the screen. On a phone the row
 *  shows only while a Save waits (css/phonehead.css): at each save its
 *  height moved the text and the caret, and the browser's own scroll
 *  anchoring made up for it only some of the time (2026-12-01). */
export function keepTextPlace(note: { readonly sheet: HTMLElement; readonly preview: HTMLElement; readonly editorHost: HTMLElement }, change: () => void): void {
  const text = note.editorHost.hidden ? note.preview : note.editorHost;
  if (note.sheet.hidden || !note.sheet.isConnected) return change();
  const before = text.getBoundingClientRect().top;
  change();
  const moved = text.getBoundingClientRect().top - before;
  if (Math.abs(moved) >= 1) note.sheet.scrollTop += moved;
}
