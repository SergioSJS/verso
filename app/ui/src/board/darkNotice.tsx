// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's token in the dark (the review of 2026-12-22): in a Dark scene
// with token vision, a token with no light by it and no darkvision sees
// nothing, and its player's board was a black screen that said nothing, as
// a map that failed to load looks. A short line says so as she walks into
// it, once each time; the game master's window has its own words for the
// token he looks through (`visionStrings.ts`, `blind`).

import { type JSX, useEffect, useRef, useState } from "react";
import { bitsOf, fogOf } from "./fog";

type Rect = readonly [number, number, number, number];
type Place = { x: number; y: number };

/** How long the line stays, in ms: longer than a refusal's, as it explains. */
const SHOWN_MS = 7000;

/** Whether nothing is in sight but what lies under the tokens themselves
 *  (`rects`, in board units; each is always shown its own squares), and one
 *  square round them. `sight`: the served squares, null for none at all. */
export function inTheDark(sight: Uint8Array | null, cols: number, rows: number, step: number, at: Place, rects: readonly Rect[]): boolean {
  if (rects.length === 0) return false;
  if (!sight) return true;
  for (let i = 0; i < cols * rows; i++) {
    if (!sight[i]) continue;
    const x = at.x + ((i % cols) + 0.5) * step;
    const y = at.y + (Math.floor(i / cols) + 0.5) * step;
    if (!rects.some(([x1, y1, x2, y2]) => x >= x1 - step && y >= y1 - step && x <= x2 + step && y <= y2 + step)) return false;
  }
  return true;
}

export type DarkScene = {
  id: string;
  at: Place;
  /** The scene's `verso.scene.fog` as this player is served it. */
  fog: unknown;
  /** Her own tokens in it: their boxes and names. */
  tokens: readonly { rect: Rect; name: string }[];
};

/** The line, over the board, when all her tokens of a scene come to see
 *  nothing; `scenes` are the Dark ones with token vision. */
export function DarkNotice({ scenes, words }: { scenes: readonly DarkScene[]; words: (names: readonly string[]) => string }): JSX.Element {
  const [said, setSaid] = useState({ text: "", n: 0 });
  const [shown, setShown] = useState(false);
  const dark = useRef(new Set<string>());
  const key = JSON.stringify(scenes.map((s) => [s.id, (s.fog as { sight?: unknown } | null)?.sight ?? null, s.tokens]));
  useEffect(() => {
    let gone = false;
    void (async () => {
      const now = new Set<string>();
      for (const s of scenes) {
        const f = fogOf(s.fog);
        if (f?.kind !== "served") continue;
        const text = (s.fog as { sight?: unknown }).sight;
        const bits = typeof text === "string" ? await bitsOf(text, f.cols * f.rows) : null;
        if (gone) return;
        if (typeof text === "string" && !bits) continue;
        if (!inTheDark(bits, f.cols, f.rows, f.step, s.at, s.tokens.map((t) => t.rect))) continue;
        now.add(s.id);
        if (!dark.current.has(s.id)) setSaid((o) => ({ text: words(s.tokens.map((t) => t.name)), n: o.n + 1 }));
      }
      dark.current = now;
      if (now.size === 0) setShown(false);
    })();
    return () => {
      gone = true;
    };
  }, [key]);
  useEffect(() => {
    if (said.n === 0) return;
    setShown(true);
    const t = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [said.n]);
  return (
    <p className={`board-move-notice board-dark-notice${shown ? " is-shown" : ""}`} role="status" aria-live="polite" data-testid="board-dark-said" data-n={said.n} data-shown={shown ? "1" : "0"}>
      {said.text}
    </p>
  );
}
