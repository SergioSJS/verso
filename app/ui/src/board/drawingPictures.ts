// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a drawing copied in Excalidraw says of its pictures, read without a
// board (pastedDrawing.ts puts them on it).

import { type CanvasNode, type Crop, type El, toElements, withCrop } from "./model";
import { imageFileName } from "./imageRoute";

export type PastedPicture = { name: string; base64: string };

/** The pictures a clipboard's drawing carries, by the id its elements name
 *  them with; none for any other text. */
export function picturesOf(text: string): Map<string, PastedPicture> {
  const out = new Map<string, PastedPicture>();
  if (!text.includes('"excalidraw/clipboard"') || !text.includes('"files"')) return out;
  let files: unknown;
  try {
    files = (JSON.parse(text) as { files?: unknown }).files;
  } catch {
    return out;
  }
  if (typeof files !== "object" || files === null) return out;
  for (const [id, f] of Object.entries(files as Record<string, { dataURL?: unknown }>)) {
    const url = typeof f?.dataURL === "string" ? f.dataURL : "";
    const m = /^data:(image\/[a-z0-9.+-]+)[^,]*?(;base64)?,(.*)$/is.exec(url);
    if (!m) continue;
    const base64 = m[2] ? m[3]! : textBase64(m[3]!);
    if (base64) out.set(id, { name: imageFileName("", m[1]!), base64 });
  }
  return out;
}

/** An address's text part (an SVG written as it is) as base64. */
function textBase64(part: string): string {
  try {
    return btoa(String.fromCharCode(...new TextEncoder().encode(decodeURIComponent(part))));
  } catch {
    return "";
  }
}

/** The part of the picture an Excalidraw image shows, as a card keeps it. */
export function cropOf(e: El): Crop | null {
  const c = e["crop"] as { x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number } | null | undefined;
  if (!c || !(c.naturalWidth > 0) || !(c.naturalHeight > 0)) return null;
  return { x: c.x / c.naturalWidth, y: c.y / c.naturalHeight, w: c.width / c.naturalWidth, h: c.height / c.naturalHeight };
}

/** The card that takes the place of the image `e`, its picture at `path`. */
export function nodeInPlace(e: El, path: string): CanvasNode {
  const node: CanvasNode = { id: e.id, type: "file", file: path, x: Math.round(e.x), y: Math.round(e.y), width: Math.max(1, Math.round(e.width)), height: Math.max(1, Math.round(e.height)) };
  return withCrop(node, cropOf(e));
}

/** The clipboard's drawing with each picture as the card of its file
 *  (`paths`: picture → file of the folder): same id, turn, group, frame and
 *  arrows. One whose file could not be made is left out: it would be on the
 *  board until it is opened again, and then gone. */
export function withCards(text: string, paths: ReadonlyMap<string, string>): string {
  const clip = JSON.parse(text) as { elements?: El[]; files?: unknown };
  const elements = (clip.elements ?? []).flatMap((e) => {
    if (e.type !== "image") return [e];
    const path = paths.get(String(e["fileId"]));
    const [card] = path ? toElements({ nodes: [nodeInPlace(e, path)], edges: [] }) : [];
    if (!card) return [];
    const kept = Object.fromEntries(["angle", "groupIds", "frameId", "boundElements", "index", "locked"].flatMap((k) => (e[k] === undefined ? [] : [[k, e[k]]])));
    return [{ ...card, ...kept } as El];
  });
  const { files: _files, ...rest } = clip;
  return JSON.stringify({ ...rest, elements });
}
