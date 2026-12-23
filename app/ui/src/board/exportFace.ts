// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What of a scene goes into an exported picture as the board shows it (the
// play test of 2026-12-22: every token was a white card with a file's name,
// and a video map an empty box): a token's round face, and a video's still.

import { type CanvasNode, type El, nodeData } from "./model";
import { pictureBlob } from "./pictureBlob";
import { sceneOf } from "./scene";
import { initials, notePicture, pictureOf, tokenNote, tokenOf } from "./token";
import { type BoardHost } from "./types";
import { posterBytes } from "./videoPoster";
import { visionOf } from "./vision";

export const FACE = { paper: "#f7f1e8", ink: "#5b524a", ring: "#8d8379" };
/** The most pixels a face is drawn across: three times a large token. */
const MOST = 768;

/** The part of a picture `w` × `h` that covers a square, centred, as
 *  `object-fit: cover`: `[x, y, side]` in its own pixels. */
export function cover(w: number, h: number): [number, number, number] {
  const side = Math.min(w, h);
  return [(w - side) / 2, (h - side) / 2, side];
}

/** The picture a token shows this window: its own, else its note's. */
async function pictureFile(host: BoardHost, node: CanvasNode): Promise<string | null> {
  const token = tokenOf(node);
  if (!token) return null;
  const note = tokenNote(node);
  let theirs: string | null = null;
  if (!token.image && note !== null && host.exists(note)) {
    const target = notePicture(await host.noteText(note).catch(() => ""));
    theirs = target ? (host.tokens?.resolve(target, note) ?? target) : null;
  }
  const file = pictureOf(token, theirs);
  return file && host.exists(file) ? file : null;
}

async function loaded(src: string): Promise<HTMLImageElement | null> {
  const blob = await pictureBlob(src).catch(() => null);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null;
  } catch {
    return null;
  } finally {
    // Decoded: the address is needed no more, drawn at once below.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** A token's face as a PNG, `size` board units across: its picture in a
 *  circle, or the initials of `name`, and the ring. */
export async function facePicture(host: BoardHost, node: CanvasNode, name: string, size: number): Promise<string | null> {
  const side = Math.round(Math.min(MOST, Math.max(96, size * 3)));
  const c = document.createElement("canvas");
  c.width = side;
  c.height = side;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const r = side / 2;
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.fillStyle = FACE.paper;
  ctx.fill();
  const file = await pictureFile(host, node);
  const img = file ? await loaded(host.fileSrc(file)) : null;
  if (img) {
    const [x, y, s] = cover(img.naturalWidth, img.naturalHeight);
    ctx.save();
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x, y, s, s, 0, 0, side, side);
    ctx.restore();
  } else {
    ctx.fillStyle = FACE.ink;
    ctx.font = `700 ${Math.round(side * 0.34)}px Nunito, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(name || "?"), r, r + side * 0.02);
  }
  const ring = Math.max(2, side * 0.03);
  ctx.beginPath();
  ctx.arc(r, r, r - ring / 2, 0, Math.PI * 2);
  ctx.lineWidth = ring;
  ctx.strokeStyle = FACE.ring;
  ctx.stroke();
  return c.toDataURL("image/png");
}

/** A video's still, as the players' poster is made; null when it cannot be read. */
export async function stillOf(host: BoardHost, file: string): Promise<Blob | null> {
  const bytes = await posterBytes(host.fileSrc(file)).catch(() => null);
  return bytes ? new Blob([bytes as BlobPart], { type: "image/jpeg" }) : null;
}

/** Whether a scene of this board shows its map to this player in pieces, as
 *  her token sees it: with vision on, or a map she is not served. */
export function mapInPieces(els: readonly El[], exists: (file: string) => boolean): boolean {
  return els.some((e) => {
    const scene = e.isDeleted ? null : sceneOf(nodeData(e));
    if (!scene) return false;
    if (visionOf(scene.rest)) return true;
    if (!scene.map) return false;
    const map = els.find((m) => m.id === scene.map && !m.isDeleted);
    const file = map ? nodeData(map)?.file : undefined;
    return typeof file !== "string" || !exists(file);
  });
}
