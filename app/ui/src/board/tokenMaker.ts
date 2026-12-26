// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The token maker (ADR 0121 item 19; step T4b): the pure parts. A picture,
// a round crop of it (a point of the picture and a zoom, moved inside a
// circle) and a ring around the edge (a width and a colour) make a new
// square picture with transparent corners, which the window writes beside
// the note and names in the note's `token-image` property. Nothing here
// reads or writes a file or touches the page: the crop's geometry, the
// drawing on a canvas context, the file's name, the link written.

export type Size = { w: number; h: number };

/** The crop: the picture's point at the circle's centre (in the picture's
 *  own pixels) and a zoom, 1 being the picture's shorter side across the
 *  circle's diameter. */
export type Crop = { zoom: number; cx: number; cy: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
/** One press of + or −: a tenth more or less. */
export const ZOOM_STEP = 1.1;
/** One press of an arrow moves the picture by this share of what the circle shows; Shift, the larger one. */
export const PAN_STEP = 0.05;
export const PAN_STEP_BIG = 0.25;

/** The ring's width as a share of the diameter, in percent. */
export const RING_MAX = 20;
export const RING_DEFAULT = 6;

export type Ring = { width: number; color: string };

/** The output's side in pixels: what the crop shows of the picture, kept
 *  between a legible token and one that stays a small file. */
export const OUT_MIN = 128;
export const OUT_MAX = 512;

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

/** The side of the picture's square the circle shows, in picture pixels. */
export function span(crop: Crop, img: Size): number {
  return Math.min(img.w, img.h) / clamp(crop.zoom, MIN_ZOOM, MAX_ZOOM);
}

/** The crop held to the picture: its zoom in range and the circle's square inside the picture. */
export function clampCrop(crop: Crop, img: Size): Crop {
  const zoom = clamp(Number.isFinite(crop.zoom) ? crop.zoom : 1, MIN_ZOOM, MAX_ZOOM);
  const half = span({ ...crop, zoom }, img) / 2;
  return {
    zoom,
    cx: clamp(Number.isFinite(crop.cx) ? crop.cx : img.w / 2, half, img.w - half),
    cy: clamp(Number.isFinite(crop.cy) ? crop.cy : img.h / 2, half, img.h - half),
  };
}

/** The first crop: the picture's centre, its shorter side across the circle. */
export const startCrop = (img: Size): Crop => clampCrop({ zoom: 1, cx: img.w / 2, cy: img.h / 2 }, img);

/** The picture moved by a share of what the circle shows (a key's step):
 *  `dx` > 0 shows more of what lies to the right. */
export function panBy(crop: Crop, img: Size, dx: number, dy: number): Crop {
  const s = span(crop, img);
  return clampCrop({ ...crop, cx: crop.cx + dx * s, cy: crop.cy + dy * s }, img);
}

/** The picture dragged by `dx`, `dy` pixels of a circle `diameter` wide: it follows the pointer. */
export function dragBy(crop: Crop, img: Size, dx: number, dy: number, diameter: number): Crop {
  const per = span(crop, img) / Math.max(1, diameter);
  return clampCrop({ ...crop, cx: crop.cx - dx * per, cy: crop.cy - dy * per }, img);
}

/** The zoom multiplied by `factor`, about the same centre. */
export const zoomBy = (crop: Crop, img: Size, factor: number): Crop => clampCrop({ ...crop, zoom: crop.zoom * factor }, img);

/** The zoom set (a slider's value), about the same centre. */
export const zoomTo = (crop: Crop, img: Size, zoom: number): Crop => clampCrop({ ...crop, zoom }, img);

/** The square of the picture the circle shows. */
export function sourceSquare(crop: Crop, img: Size): { sx: number; sy: number; side: number } {
  const c = clampCrop(crop, img);
  const side = span(c, img);
  return { sx: c.cx - side / 2, sy: c.cy - side / 2, side };
}

/** The output's side for a crop: its source's own pixels, within bounds. */
export function outputSize(crop: Crop, img: Size): number {
  return Math.round(clamp(sourceSquare(crop, img).side, OUT_MIN, OUT_MAX));
}

/** The ring's width in pixels of a picture `diameter` wide. */
export function ringPixels(diameter: number, ring: Ring): number {
  return Math.round((diameter * clamp(ring.width, 0, RING_MAX)) / 100);
}

/** The part of a 2D context the drawing uses (a canvas's, or a test's). */
export type Pen = {
  clearRect: (x: number, y: number, w: number, h: number) => void;
  save: () => void;
  restore: () => void;
  beginPath: () => void;
  arc: (x: number, y: number, r: number, a: number, b: number) => void;
  clip: () => void;
  stroke: () => void;
  drawImage: (img: never, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) => void;
  lineWidth: number;
  strokeStyle: string | CanvasGradient | CanvasPattern;
};

/** The token drawn on a `diameter` square: the crop's square of the
 *  picture, clipped to the circle, the ring on its edge inside it; the
 *  corners left transparent. */
export function drawToken(pen: Pen, image: unknown, img: Size, crop: Crop, ring: Ring, diameter: number): void {
  const r = diameter / 2;
  const { sx, sy, side } = sourceSquare(crop, img);
  pen.clearRect(0, 0, diameter, diameter);
  pen.save();
  pen.beginPath();
  pen.arc(r, r, r, 0, Math.PI * 2);
  pen.clip();
  pen.drawImage(image as never, sx, sy, side, side, 0, 0, diameter, diameter);
  pen.restore();
  const w = ringPixels(diameter, ring);
  if (w > 0) {
    pen.save();
    pen.beginPath();
    pen.arc(r, r, r - w / 2, 0, Math.PI * 2);
    pen.lineWidth = w;
    pen.strokeStyle = ring.color;
    pen.stroke();
    pen.restore();
  }
}

/** A path with a free file name in `folder` for the token made of `note`:
 *  `Goblin token.webp`, then `Goblin token 2.webp` … — a name taken (any
 *  letter case) is never reused, so a source picture is never written over. */
export function tokenFileName(folder: string, note: string, ext: "webp" | "png", taken: Iterable<string>): string {
  const used = new Set<string>();
  for (const p of taken) used.add(p.toLowerCase());
  const base = `${note.trim() || "token"} token`;
  const at = (c: string): string => `${folder ? folder + "/" : ""}${c}.${ext}`;
  let candidate = base;
  for (let n = 2; used.has(at(candidate).toLowerCase()); n++) candidate = `${base} ${n}`;
  return at(candidate);
}

/** The value of the note's `token-image` for a file: a wikilink by its name. */
export function tokenLink(path: string): string {
  return `[[${path.split("/").pop() ?? path}]]`;
}

/** The note's name, from its path, for the new file's name. */
export const baseOf = (path: string): string => (path.split("/").pop() ?? path).replace(/\.[^.]*$/, "");

/** An image a person may choose or drop. */
export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;

/** The theme's tokens offered as ring colours: the id of each, its CSS variable. */
export const RING_TOKENS = [
  { id: "seal", variable: "--seal" },
  { id: "ink", variable: "--ink" },
  { id: "paper", variable: "--paper" },
] as const;
export type RingToken = (typeof RING_TOKENS)[number]["id"];
