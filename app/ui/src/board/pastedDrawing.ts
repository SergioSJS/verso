// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pictures of a drawing copied in Excalidraw (excalidraw.com, a drawing
// of the Obsidian plugin) and pasted on a board. Excalidraw keeps a
// picture's bytes beside the drawing, in memory; the board's file has no
// place for them, so the pictures were gone when the board was opened again
// (2026-12-23). A picture put on a board is a file of the folder shown by a
// card (ADR 0057 point 2): the pasted ones are written as a pasted picture
// is, and the drawing is then handed to Excalidraw with their cards in it,
// so that it is one paste, and one undo.

import { type PastedPicture, withCards } from "./drawingPictures";
import { CLIPBOARD } from "./sceneCopy";

/** `text`, a clipboard's drawing with `pictures`, pasted at `target` once
 *  its pictures are files of the folder. */
export async function pasteDrawing(text: string, pictures: ReadonlyMap<string, PastedPicture>, target: EventTarget | null, saveImage: (name: string, base64: string) => Promise<string | null>): Promise<void> {
  const paths = new Map<string, string>();
  for (const [id, p] of pictures) {
    const path = await saveImage(p.name, p.base64);
    if (path) paths.set(id, path);
  }
  const clip = withCards(text, paths);
  const data = new DataTransfer();
  data.setData("text/plain", clip);
  data.setData(CLIPBOARD, clip);
  const at = target instanceof Element && target.isConnected ? target : document;
  at.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
}
