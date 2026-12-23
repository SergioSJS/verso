// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the board does with things put on it from outside (ADR 0057 point 2,
// ADR 0063): a picture or PDF dropped or pasted is copied into the folder and
// shown by a file card, a note dropped on a map is pinned there (ADR 0090),
// and a text card is put where a roll block was dropped. Each is one change of
// the scene. The staircase counter is a ref the component holds (hook rules).
// Notes dropped on a scene are asked "Token ou cartão?" once for the drop
// (ADR 0121 P1-6): a token made at once (one change), a card, or a pin.

import { newTokenFor } from "./tokenFace";
import type { ClipboardEvent, DragEvent, RefObject } from "react";
import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import { sayDone } from "./doneLine";
import { type DropChoice } from "./dropAsk";
import { dropAskStrings } from "./dropAskStrings";
import { imageFileName } from "./imageRoute";
import { pinMapAt as mapAt } from "./maps";
import { picturesOf } from "./drawingPictures";
import { pasteDrawing } from "./pastedDrawing";
import { CLIPBOARD } from "./sceneCopy";
import { noteName, withToken } from "./token";
import { asNewToken, sceneAtPoint } from "./tokenPlace";
import { tokenStrings } from "./tokenStrings";
import { type CanvasNode, type El, newNode } from "./model";
import { ext, IMAGE } from "../paths";
import { isVideoFile } from "./videoMap";
import { videoSize } from "./videoPoster";
import { audioTarget } from "../audio/state";
import { BoardHost } from "./types";
import { randomId } from "./util";
import { Api } from "./view";

export type DropDeps = {
  api: RefObject<Api | null>;
  host: BoardHost;
  center: () => [number, number];
  /** Put cards on the board, one change of the scene for them all. */
  add: (node: CanvasNode | CanvasNode[]) => void;
  byId: (id: string) => El | undefined;
  /** Pin a note on a map (the map commands, built after these). */
  pin: (path: string, at: [number, number], target: never) => void;
  /** Where the staircase of several files stands (kept across renders). */
  stair: RefObject<{ busy: number; next: number; batch?: Dropped[] }>;
  /** The question for notes dropped on a scene (tokenLayer.tsx), when this
   *  window makes tokens; null otherwise (a card or a pin, as before). */
  ask: () => ((names: readonly string[], pinnable: boolean) => Promise<DropChoice | null>) | null;
  /** The user acted on the board: the view is theirs from now on. */
  touched: RefObject<boolean>;
  /** Whether nothing may be put on the board now (read only, or seen as a reader). */
  locked: () => boolean;
};

/** A note dropped on a scene, waiting for the drop's answer. */
type Dropped = { path: string; x: number; y: number };

export function dropActions({ api, host, center, add, byId, pin, stair, touched, ask, locked }: DropDeps) {
  const s = host.strings;
  // A picture or PDF dropped or pasted from outside is copied into the
  // folder (beside the board, in the attachments folder) and shown by a
  // file card, never kept inside the drawing (ADR 0057 point 2, ADR 0063).
  const sceneAt = (clientX?: number, clientY?: number): [number, number] => {
    const a = api.current;
    if (!a || clientX === undefined || clientY === undefined) return center();
    const p = viewportCoordsToSceneCoords({ clientX, clientY }, a.getAppState());
    return [p.x, p.y];
  };
  // A picture comes in at its own proportions, its longer side as long as
  // a new card's: a box of another shape would show the paper round it.
  const pictureSize = async (path: string): Promise<[number, number] | null> => {
    const boxed = (w: number, h: number): [number, number] => {
      const k = 400 / Math.max(w, h);
      return [Math.max(40, Math.round(w * k)), Math.max(40, Math.round(h * k))];
    };
    // A video too, at its own proportions (M6 of the real-app test of
    // 2026-11-21: a 1400 × 980 video came in a square card).
    if (isVideoFile(path)) {
      const v = await videoSize(host.fileSrc(path));
      return v ? boxed(v.w, v.h) : null;
    }
    if (!IMAGE.test(ext(path))) return null;
    // A large picture is never loaded whole to be measured: the core reads
    // its size from the file (ADR 0090 item 4).
    const told = host.maps ? await host.maps.open(path).catch(() => null) : null;
    if (told && told.width > 0 && told.height > 0) return boxed(told.width, told.height);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => (img.naturalWidth && img.naturalHeight ? resolve(boxed(img.naturalWidth, img.naturalHeight)) : resolve(null));
      img.onerror = () => resolve(null);
      img.src = host.fileSrc(path);
    });
  };
  const sceneEls = (): El[] => (api.current?.getSceneElements() ?? []) as unknown as El[];
  // The notes of one drop (the file list hands them one by one, in one
  // task) asked once, then put where they fell, a step apart: a cell of
  // the scene's grid for tokens, so that they do not snap onto one cell.
  const answer = async (items: Dropped[]): Promise<void> => {
    const q = ask();
    const first = items[0];
    if (!q || !first) return;
    const els = sceneEls();
    const onMap = mapAt(els, first.x, first.y);
    const choice = await q(items.map((d) => noteName(d.path)), onMap !== undefined);
    if (!choice) return;
    touched.current = true;
    const now = sceneEls();
    if (choice === "pin") {
      items.forEach((d, i) => {
        const m = mapAt(now, d.x, d.y);
        const target = m ? byId(m.id) : undefined;
        if (target) pin(d.path, [d.x + i * 32, d.y + i * 32], target as never);
        else add(newNode("file", d.path, [d.x + i * 32, d.y + i * 32], randomId()));
      });
      return;
    }
    const step = (d: Dropped): number => (choice === "token" ? (sceneAtPoint(now, d, host.lang)?.grid?.size ?? 70) : 32);
    // Each token's public face, read from its note first (tokenFace.ts).
    const faces = choice === "token" ? await Promise.all(items.map((d) => newTokenFor(host, d.path))) : [];
    const nodes = items.map((d, i) => {
      const node = newNode("file", d.path, [d.x + i * step(d), d.y], randomId());
      const face = faces[i];
      return face ? withToken(asNewToken(node, now, host.lang), face) : node;
    });
    add(nodes);
    if (choice === "token") {
      sayDone(host.status, nodes.length === 1 ? tokenStrings(host.lang).tokenMade(noteName(first.path)) : dropAskStrings(host.lang).madeMany(nodes.length));
    }
  };
  // A note put on a scene: its question, once for the drop (P1-6).
  // Answers whether it was asked (the note waits for the answer).
  const asked = (path: string, x: number, y: number): boolean => {
    if (ext(path) !== "md" || !ask() || !sceneAtPoint(sceneEls(), { x, y }, host.lang)) return false;
    const st = stair.current!;
    if (!st.batch) {
      const batch: Dropped[] = [];
      st.batch = batch;
      window.setTimeout(() => {
        if (stair.current?.batch === batch) stair.current.batch = undefined;
        void answer(batch);
      }, 0);
    }
    st.batch.push({ path, x, y });
    return true;
  };
  const addPath = async (path: string, clientX?: number, clientY?: number, nth = 0): Promise<void> => {
    const [x, y] = sceneAt(clientX, clientY);
    if (asked(path, x, y)) return;
    // A note dropped on a map is pinned there (ADR 0090 item 3).
    const onMap = ext(path) === "md" ? mapAt((api.current?.getSceneElements() ?? []) as unknown as El[], x, y) : undefined;
    const target = onMap ? byId(onMap.id) : undefined;
    if (target) {
      pin(path, [x + nth * 32, y + nth * 32], target as never);
      return;
    }
    // A sound file's card is its player: wide and low (ADR 0116, amendment of 2026-11-01).
    const size = audioTarget(path) ? ([380, 132] as [number, number]) : await pictureSize(path);
    const node = newNode("file", path, [x + nth * 32, y + nth * 32], randomId());
    if (size) {
      node.x = Math.round(x + nth * 32 - size[0] / 2);
      node.y = Math.round(y + nth * 32 - size[1] / 2);
      [node.width, node.height] = size;
    }
    add(node);
  };
  // A file chosen in Insert's picker (the desktop's Insert › Nota ou
  // arquivo, the phone's Arquivo): at the view's middle, a card — or, a
  // note whose middle lies on a scene, asked as a drop is.
  const addPicked = (path: string): void => {
    const [x, y] = center();
    if (!asked(path, x, y)) add(newNode("file", path, [x, y], randomId()));
  };
  // A text card put where something was dropped (a roll block from the table).
  const addTextAt = (text: string, clientX?: number, clientY?: number): void => {
    const [x, y] = sceneAt(clientX, clientY);
    const node = newNode("text", text, [x, y], randomId());
    node.width = 340;
    node.height = 110;
    node.x = Math.round(x - node.width / 2);
    node.y = Math.round(y - node.height / 2);
    add(node);
  };
  // Several files go in a staircase, also when two drops overlap: the step
  // counts on until the last of them is in.
  const takeFiles = async (files: File[], clientX?: number, clientY?: number): Promise<void> => {
    const st = stair.current!;
    st.busy++;
    try {
      for (const f of files) {
        // A video too, a scene's map (M5 of the real-app test of 2026-11-21).
        if (!IMAGE.test(ext(f.name)) && ext(f.name) !== "pdf" && !audioTarget(f.name) && !isVideoFile(f.name)) {
          host.status(s.imagesAsFiles);
          continue;
        }
        const base64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
          r.onerror = () => reject(r.error);
          r.readAsDataURL(f);
        });
        const path = await host.saveImage(imageFileName(f.name, f.type), base64);
        if (path) await addPath(path, clientX, clientY, st.next++);
      }
    } finally {
      if (--st.busy === 0) st.next = 0;
    }
  };
  const onFiles = (ev: DragEvent | ClipboardEvent): void => {
    touched.current = true;
    const list = "dataTransfer" in ev ? ev.dataTransfer?.files : ev.clipboardData?.files;
    // A card being edited takes a file as its note's text does.
    if ((ev.target as Element | null)?.closest?.(".board-card-slot.is-active")) return;
    if (!list || list.length === 0) {
      // A drawing from Excalidraw that brings pictures.
      const text = "clipboardData" in ev ? ev.clipboardData?.getData(CLIPBOARD) || ev.clipboardData?.getData("text/plain") || "" : "";
      const pictures = picturesOf(text);
      if (pictures.size === 0 || locked()) return;
      ev.stopPropagation();
      ev.preventDefault();
      void pasteDrawing(text, pictures, ev.target, host.saveImage);
      return;
    }
    ev.stopPropagation();
    ev.preventDefault();
    const at = "dataTransfer" in ev ? ev : null;
    void takeFiles(Array.from(list), at?.clientX, at?.clientY);
  };
  return { sceneAt, addPath, addPicked, addTextAt, takeFiles, onFiles };
}
