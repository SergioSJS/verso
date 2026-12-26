// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tokens drawn on the table's canvas (decided 2026-11-23: the table is
// one picture from one camera). A token's face — its picture cut round, or
// its initials; its ring; its name on a strip at its foot when the game
// master switched it on (tokenName.ts, the maintainer's decision of
// 2026-11-24: nothing of a token outside its square); the game master's
// eye-slash on a hidden one; the square box of a selected one — is drawn
// where the board has its element,
// in the same frame and from the same numbers as the map, the grid, the
// walls and the light. Its card stays on the board, unpainted, for what
// reads it (a screen reader, its name, the tests); what it shows is told
// here (`TokenFaces`), and the canvas draws it.

import { createContext } from "react";
import { type Held, type Holder, PictureCache, smallDevice } from "./pictureCache";
import { pictureBlob } from "./pictureBlob";
import { fitName, nameStrip, stripBox } from "./tokenName";
import { drawMarks } from "./tokenState";

/** What a token shows, as its card works it out (tokenCard.tsx): `name`
 *  the name written inside it, as this viewer reads it (null: none). */
export type TokenFace = { picture: string | null; initials: string; hidden: boolean; selected: boolean; name: string | null; /** The states marked on it (tokenState.ts). */ marks?: readonly string[] | undefined };

/** Where the cards tell their tokens' faces (the board's scene layer). */
export type TokenFaces = { set: (id: string, face: TokenFace | null) => void };
export const TokenFacesCtx = createContext<TokenFaces | null>(null);

/** The colours a face is drawn in, read once from the page's theme. */
export type TokenInk = { paper: string; ink2: string; ring: string; seal: string; ink: string; font: string };

type View = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };
type Box = { x: number; y: number; width: number; height: number };

/** The tokens' art (the Atlas bug hunt of 2026-12-03): one that failed to
 *  load is tried again (a token whose picture reaches the room before its
 *  file reaches this folder), art changed on disk is read again, every
 *  board waiting on it is drawn when it comes, and all of it is let go when
 *  the last board closes (`holdTokenArt`). Read from its bytes, so a change
 *  is never answered from the web view's copy of the address. */
const MB = 1024 * 1024;
let artBudget = 96 * MB;
const freeing = new WeakMap<HTMLImageElement, () => void>();
const art = new PictureCache<HTMLImageElement>({
  read: readArt,
  free: (img) => freeing.get(img)?.(),
  budget: () => artBudget,
});

async function readArt(src: string): Promise<Held<HTMLImageElement> | null> {
  const blob = await pictureBlob(src);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  const letGo = (): void => {
    img.removeAttribute("src");
    URL.revokeObjectURL(url);
  };
  try {
    img.src = url;
    await img.decode();
  } catch {
    letGo();
    return null;
  }
  if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) {
    letGo();
    return null;
  }
  freeing.set(img, letGo);
  return { value: img, bytes: img.naturalWidth * img.naturalHeight * 4 };
}

/** A board's hold on the tokens' art; `again` draws the board again. The
 *  budget is the device's (`smallDevice`), never the window's layout. */
export function holdTokenArt(again: () => void, small: boolean = smallDevice()): Holder {
  artBudget = (small ? 32 : 96) * MB;
  return art.hold(again);
}
/** A token's art file changed: read it again (the art before drawn meanwhile). */
export const tokenArtChanged = (src: string): void => art.refresh(src);
/** The folder's files were listed: art that gave up is tried again. */
export const tokenArtRetry = (): void => art.retryGaveUp();

/** A name cut to a strip's width, kept by its words, font and width: the
 *  table is drawn every frame of a pan, its names measured once. */
const fitted = new Map<string, string>();
const FITTED_MAX = 512;
function fitOnce(ctx: CanvasRenderingContext2D, name: string, width: number): string {
  const key = `${ctx.font}|${Math.round(width)}|${name}`;
  const was = fitted.get(key);
  if (was !== undefined) return was;
  const out = fitName(name, width, (t) => ctx.measureText(t).width);
  if (fitted.size >= FITTED_MAX) fitted.clear();
  fitted.set(key, out);
  return out;
}

/** The ring's width on the screen for a token `side` CSS pixels wide (as
 *  token.css drew it: 1 to 2.5 px). */
export function ringWidth(side: number): number {
  return Math.max(1, Math.min(2.5, (side - 6) * 0.25));
}

/** How much of the selected box's 2.5 px lies inside a token `side` CSS
 *  pixels wide (all of it, but on one under 16 px: token.css `--box-o`). */
export function boxWidth(side: number): number {
  return 2.5 - Math.max(0, Math.min(2.5, (16 - side) / 2));
}

/** Draw one token's face at its element's box `b` on `ctx` (the view's
 *  size at `dpr`). `src` gives a picture's address. */
export function drawToken(ctx: CanvasRenderingContext2D, face: TokenFace, b: Box, v: View, dpr: number, ink: TokenInk, src: (path: string) => string, ready: () => void, by: Holder): void {
  const k = v.zoom * dpr;
  const x = (b.x + v.scrollX) * k;
  const y = (b.y + v.scrollY) * k;
  const w = b.width * k;
  const h = b.height * k;
  if (x + w < 0 || y + h < 0 || x > v.width * dpr || y > v.height * dpr) return;
  const side = Math.min(w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = side / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = ink.paper;
  ctx.fill();
  // The name's strip at the foot (below); initials stand in what is left over it.
  const strip = face.name ? nameStrip(side / dpr) : null;
  // Inside the selected one's box, which is drawn over the token's edge.
  const inset = strip && face.selected ? boxWidth(side / dpr) * dpr : 0;
  const img = face.picture ? art.get(src(face.picture), ready, by) : null;
  if (img) {
    // Covering the circle, centred, as `object-fit: cover`.
    ctx.save();
    ctx.clip();
    const s = Math.max(side / img.naturalWidth, side / img.naturalHeight);
    const iw = img.naturalWidth * s;
    const ih = img.naturalHeight * s;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
    ctx.restore();
  } else if (side >= 8 * dpr) {
    ctx.fillStyle = ink.ink2;
    ctx.font = `700 ${Math.round(side * 0.34)}px ${ink.font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const taken = strip ? strip.height * dpr + inset : 0;
    ctx.fillText(face.initials, cx, cy + side * 0.02 - taken / 2);
  }
  // The ring, inside the circle.
  const rw = ringWidth(side / dpr) * dpr;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(0, r - rw / 2), 0, Math.PI * 2);
  ctx.lineWidth = rw;
  ctx.strokeStyle = ink.ring;
  ctx.stroke();
  // The states marked on it, inside its square, its name over them.
  if (face.marks && face.marks.length > 0) drawMarks(ctx, face.marks, cx - side / 2, cy - side / 2, side, strip ? strip.height * dpr + inset : 0, dpr);
  // The name, inside the token's square, on a strip at its foot over a
  // scrim of the theme's paper (tokenName.ts); none on a token too small.
  if (face.name && strip) {
    const font = strip.font * dpr;
    const pad = strip.pad * dpr;
    ctx.font = `600 ${font}px ${ink.font}`;
    const text = fitOnce(ctx, face.name, w - 2 * inset - 2 * pad);
    if (text !== "") {
      const tw = ctx.measureText(text).width;
      const s = stripBox({ x: x + inset, y, w: w - 2 * inset, h: h - inset }, tw, { height: strip.height * dpr, pad });
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = ink.paper;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(s.x, s.y, s.w, s.h, Math.min(s.h / 2, 4 * dpr));
      else ctx.rect(s.x, s.y, s.w, s.h);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, s.x + s.w / 2, s.y + s.h / 2 + font * 0.04);
    }
  }
  if (face.hidden) {
    // The eye-slash badge at the top: a dark disc, a white slash — inside
    // the token's square on a small one too (a ¼ cell, 2026-11-26).
    const br = Math.min(side / 2, Math.max(6 * dpr, side * 0.14));
    const bx = cx;
    const by = y + Math.min(side * 0.06, side - 2 * br) + br;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = ink.ink;
    ctx.fill();
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = ink.paper;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(bx, by, br * 0.55, br * 0.32, 0, 0, Math.PI * 2);
    ctx.moveTo(bx - br * 0.55, by + br * 0.45);
    ctx.lineTo(bx + br * 0.55, by - br * 0.45);
    ctx.lineWidth = Math.max(1, br * 0.14);
    ctx.stroke();
  }
  if (face.selected) {
    // The square box round its cell, in the theme's accent, a hair of paper outside.
    const o = Math.max(0, Math.min(2.5, (16 - side / dpr) / 2)) * dpr;
    const bw = 2.5 * dpr;
    ctx.lineWidth = bw;
    ctx.strokeStyle = ink.seal;
    ctx.strokeRect(x - o + bw / 2, y - o + bw / 2, w + 2 * o - bw, h + 2 * o - bw);
    ctx.lineWidth = dpr;
    ctx.strokeStyle = ink.paper;
    ctx.strokeRect(x - o - dpr / 2, y - o - dpr / 2, w + 2 * o + dpr, h + 2 * o + dpr);
  }
  ctx.restore();
}

/** The page's colours for the faces, read from `el`'s style. */
export function tokenInk(el: Element): TokenInk {
  const cs = getComputedStyle(el);
  const v = (name: string, or: string): string => cs.getPropertyValue(name).trim() || or;
  const ink = v("--ink", "#1e1e1e");
  const paper = v("--paper-2", v("--paper", "#ffffff"));
  // A colour a canvas may not read (`color-mix`, a variable): as the page computes it.
  const probe = document.createElement("span");
  probe.style.display = "none";
  el.appendChild(probe);
  const resolve = (c: string): string => {
    probe.style.color = "";
    probe.style.color = c;
    return getComputedStyle(probe).color || c;
  };
  const ring = resolve(v("--token-ring", "") || `color-mix(in oklch, ${ink} 55%, ${v("--paper", "#ffffff")})`);
  const out = { paper: resolve(paper), ink: resolve(ink), ink2: resolve(v("--ink-2", ink)), ring, seal: resolve(v("--seal", "#c2410c")), font: v("--ui", "system-ui, sans-serif") };
  probe.remove();
  return out;
}
