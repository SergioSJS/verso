// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Colar" in the empty board's right-click menu in Tokens mode (UX 6 of the
// real-app test of 2026-11-21): Excalidraw's own paste, at the point the
// menu was opened. Tokens mode's layer takes the pointer, so Excalidraw is
// first told where the pointer is (a move over its canvas: it pastes where
// it last saw the pointer), then handed the clipboard's text as a paste.
// The browser may refuse to read the clipboard without a key: false then,
// and the caller says to use the keys.

export async function pasteAt(container: HTMLElement | null, client: { x: number; y: number }): Promise<boolean> {
  const canvas = container?.querySelector<HTMLCanvasElement>(".excalidraw canvas.interactive") ?? container?.querySelector<HTMLCanvasElement>(".excalidraw canvas");
  if (!canvas || typeof DataTransfer !== "function" || typeof ClipboardEvent !== "function") return false;
  canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: client.x, clientY: client.y, bubbles: true, pointerType: "mouse", isPrimary: true }));
  let text = "";
  try {
    text = await navigator.clipboard.readText();
  } catch {
    return false;
  }
  if (!text) return false;
  const data = new DataTransfer();
  data.setData("text/plain", text);
  document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  return true;
}
