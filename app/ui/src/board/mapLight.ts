// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A map picture's mean brightness, for its grid's automatic ink
// (gridInk.ts): the picture read once from its bytes (a bitmap, never a
// page's tainted canvas) at 24 × 24 pixels. Kept per address for the
// window's life; the bytes are the ones the card's copy and the anchor's
// hash read too (`pictureBlob`): one download. A picture the card's copy
// is made of is not decoded again: the copy's worker kept the 24 × 24
// sample (`pictureSample`).

import { meanLuminance } from "./gridInk";
import { pictureBlob } from "./pictureBlob";
import { pictureSample } from "./pictureCopy";

const asked = new Map<string, Promise<number | null>>();

/** The mean luminance of the picture at `src`; null when it cannot be read. */
export function lightOf(src: string): Promise<number | null> {
  const was = asked.get(src);
  if (was) return was;
  const p = read(src);
  asked.set(src, p);
  return p;
}

async function read(src: string): Promise<number | null> {
  try {
    const kept = await pictureSample(src);
    if (kept) return meanLuminance(kept);
    const blob = await pictureBlob(src);
    if (!blob) return null;
    const bmp = await createImageBitmap(blob, { resizeWidth: 24, resizeHeight: 24, resizeQuality: "low" });
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    return meanLuminance(ctx.getImageData(0, 0, 24, 24).data);
  } catch {
    return null;
  }
}
