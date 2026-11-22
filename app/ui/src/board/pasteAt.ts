// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Colar" in the empty board's right-click menu in Tokens mode (UX 6 of the
// real-app test of 2026-11-21): Excalidraw's own paste, at the point the
// menu was opened. Tokens mode's layer takes the pointer, so Excalidraw is
// first told where the pointer is (a move over its canvas: it pastes where
// it last saw the pointer), then handed the clipboard's text as a paste.
// What it pastes arrives selected; outside Desenho nothing but tokens is
// (ADR 0124, "What is put on the board outside Desenho"; Fable 2026-11-22
// ui M8), so the selection is narrowed once the paste lands. The browser
// may refuse to read the clipboard without a key ("refused": the caller
// says to use the keys), or the clipboard may hold no text, a picture for
// one ("empty": said so).

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type El } from "./model";
import { newSelection } from "./tokenSelection";

export type Pasted = "pasted" | "empty" | "refused";

/** The longest a paste is waited for before its selection is left alone. */
const PASTE_WAIT_MS = 2000;

export async function pasteAt(container: HTMLElement | null, client: { x: number; y: number }, api?: ExcalidrawImperativeAPI | null): Promise<Pasted> {
  const canvas = container?.querySelector<HTMLCanvasElement>(".excalidraw canvas.interactive") ?? container?.querySelector<HTMLCanvasElement>(".excalidraw canvas");
  if (!canvas || typeof DataTransfer !== "function" || typeof ClipboardEvent !== "function") return "refused";
  canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: client.x, clientY: client.y, bubbles: true, pointerType: "mouse", isPrimary: true }));
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    return "refused";
  }
  if (!text) return "empty";
  if (api) tokensOnlyAfterPaste(api);
  const data = new DataTransfer();
  data.setData("text/plain", text);
  document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  return "pasted";
}

/** Once the elements of a paste land, of them only the tokens stay
 *  selected. */
function tokensOnlyAfterPaste(api: ExcalidrawImperativeAPI): void {
  const before = new Set(api.getSceneElementsIncludingDeleted().map((e) => e.id));
  let stop: (() => void) | null = null;
  const done = (): void => {
    stop?.();
    stop = null;
    window.clearTimeout(timer);
  };
  const timer = window.setTimeout(done, PASTE_WAIT_MS);
  stop = api.onChange((elements) => {
    const added = (elements as unknown as readonly El[]).filter((e) => !before.has(e.id));
    if (added.length === 0) return;
    done();
    // After Excalidraw's own update, which selected them, has settled.
    window.requestAnimationFrame(() => api.updateScene({ appState: { selectedElementIds: newSelection(added, true) } as never, captureUpdate: CaptureUpdateAction.NEVER }));
  });
}
