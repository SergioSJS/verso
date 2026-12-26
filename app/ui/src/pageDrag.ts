// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drag of the page's own — a selection of the editor, a link — in the
// desktop app. The host takes every drag over the window to know the paths of
// the files dropped (dropHost.ts), so the page hears where its own drag
// began and never where it was let go: the host says that, with no file's
// name. The page keeps what it was dragging and does the drop itself.

import { EditorView } from "@codemirror/view";

interface PageDrag {
  text: string;
  /** The editor the text was selected in, and where; none for a link. */
  from: { view: EditorView; at: number; to: number } | null;
  /** Alt (Option) held: the text is copied, not moved. */
  copy: boolean;
  /** When the page was told it ended; the host's word may come after. */
  ended: number | null;
}

/** How long after its end a drag still waits for the host's word, in ms. */
const WAIT = 1000;

let drag: PageDrag | null = null;

const editorAt = (el: Element | null): EditorView | null => {
  const dom = el?.closest<HTMLElement>(".cm-editor");
  return dom ? EditorView.findFromDOM(dom) : null;
};

export function pageDragging(): boolean {
  if (drag && drag.ended !== null && performance.now() - drag.ended > WAIT) drag = null;
  return drag !== null;
}

export function installPageDrag(): void {
  document.addEventListener("dragstart", (e) => {
    const text = e.dataTransfer?.getData("text/plain") ?? "";
    drag = null;
    if (e.defaultPrevented || text === "") return;
    const view = editorAt(e.target instanceof Element ? e.target : ((e.target as Node | null)?.parentElement ?? null));
    const range = view?.state.selection.main;
    const own = view && range && view.state.sliceDoc(range.from, range.to) === text;
    drag = { text, from: own ? { view, at: range.from, to: range.to } : null, copy: e.altKey, ended: null };
  });
  document.addEventListener("drag", (e) => void (drag && (drag.copy = e.altKey)));
  document.addEventListener("dragend", () => void (drag && (drag.ended = performance.now())), true);
}

/** Let go at a point of the window; false when no drag of the page was on. */
export function dropPageDrag(at: Element | null, x: number, y: number): boolean {
  if (!pageDragging()) return false;
  const d = drag as PageDrag;
  drag = null;
  const view = editorAt(at);
  const src = d.from;
  if (view && src?.view === view && !d.copy && !view.state.readOnly && view.state.sliceDoc(src.at, src.to) === d.text) {
    const pos = view.posAtCoords({ x, y }, false);
    const changes = view.state.changes([{ from: src.at, to: src.to }, { from: pos, insert: d.text }]);
    view.focus();
    view.dispatch({ changes, selection: { anchor: changes.mapPos(pos, -1), head: changes.mapPos(pos, 1) }, userEvent: "move.drop" });
    return true;
  }
  const data = new DataTransfer();
  data.setData("text/plain", d.text);
  (at ?? document.body).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: y }));
  return true;
}
