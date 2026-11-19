// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's face laid out at one size, whatever its units (the triage of
// 2026-11-19, item 2). Laid out at its box, a token of a scene whose grid
// is 10 units was 13 px wide: its name (13 % of that, 1.7 px) was raised
// by the web view's smallest font to about 9 px before the zoom, its bar's
// 6 px floor took half of it, and at 1600 % the name's letter and the
// value's figures covered the portrait. Laid out at `TOKEN_FACE` pixels
// and scaled to its box with a transform, the face keeps its proportions
// at any grid and zoom; a transform is drawn at the size it is seen (the
// text stays sharp), where CSS `zoom` would raise its fonts again.

import { type CSSProperties, type JSX, type ReactNode } from "react";

/** The width a token's face is laid out at, in CSS pixels. */
export const TOKEN_FACE = 96;

/** The style of the box a token's face is laid out in: `TOKEN_FACE` wide
 *  (as tall as the box's proportions say), scaled to `w` × `h` of the
 *  token's units, seen at `zoom`. */
export function faceStyle(w: number, h: number, zoom: number): CSSProperties {
  const ww = Math.max(1e-3, w);
  return {
    width: `${TOKEN_FACE}px`,
    height: `${(TOKEN_FACE * Math.max(1e-3, h)) / ww}px`,
    transform: `scale(${(zoom * ww) / TOKEN_FACE})`,
    transformOrigin: "0 0",
    // The face's pixel on the screen (times the world's zoom where a
    // parent scales it, `--world-zoom`): the token's ring is drawn a fixed
    // width on the screen, never scaled with the map (token.css).
    "--face-k": (zoom * ww) / TOKEN_FACE,
  } as CSSProperties;
}

/** A token's face in a box of `w` × `h` (its parent's own units). */
export function TokenFace({ w, h, children }: { w: number; h: number; children: ReactNode }): JSX.Element {
  return (
    <div className="board-token-face" style={faceStyle(w, h, 1)}>
      {children}
    </div>
  );
}
