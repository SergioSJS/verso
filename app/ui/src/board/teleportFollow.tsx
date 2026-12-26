// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The view follows a teleported token (ADR 0121 item 21: "the player's play
// view follows it to the other scene"; on the one board since ADR 0124 R7).
// When a token of this viewer's — one she moves, selected or leaving the
// scene she looks at, or the one this window just moved (the game master
// moves every token: only the one he moved, or the one his view is "Seeing
// as", takes his view) — reaches another scene, the board's view goes to
// the token, centred on it at the same zoom (the maintainer, 2026-11-18:
// "no teleporte o token deve mover e a tela tb centralizada no token"), and
// a polite line says "Ana chegou à cena Torre", the scene's name as the
// viewer is served it. The player window follows nothing of its own. A
// token is watched by the scene its centre lies in (the smallest), each
// time the board's elements change: a few tokens and scenes, no more.

import { type JSX, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type El, nodeData } from "./model";
import { type PlayScene, boxOf } from "./play";
import { type Box } from "./scene";
import { shownName, tokenOf } from "./token";
import { teleportStrings } from "./teleportStrings";

/** How long the line stays in sight, in ms (it stays in the live region). */
const SHOWN_MS = 4000;

type Deps = {
  elements: readonly El[];
  scenes: readonly PlayScene[];
  /** The scene in view (the one nearest the view's middle). */
  looking: string | null;
  /** This window runs the table: it follows only the token it moved. */
  master: boolean;
  /** The player window follows nothing of its own (it moves nothing). */
  windowed: boolean;
  movable: (el: El) => boolean;
  lastMoved: () => string | null;
  /** The element selected on the board (a drag of hers there). */
  selected: string | null;
  /** The token the game master's view is "Seeing as" (its view follows it
   *  as it would hers, decided 2026-11-18). */
  seeingAs?: string | null | undefined;
  lang: string;
  /** The board's view goes to the token's box. */
  toBox: (box: Box) => void;
};

/** The scene a box stands in: the smallest holding its centre. */
export function sceneOfBox(scenes: readonly PlayScene[], b: Box): PlayScene | null {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  let best: PlayScene | null = null;
  for (const s of scenes) {
    const r = s.box;
    if (cx < r.x || cy < r.y || cx > r.x + r.width || cy > r.y + r.height) continue;
    if (!best || r.width * r.height < best.box.width * best.box.height) best = s;
  }
  return best;
}

export function useTeleportFollow(d: Deps): JSX.Element {
  const ts = useMemo(() => teleportStrings(d.lang), [d.lang]);
  const where = useRef(new Map<string, string | null>());
  const dref = useRef(d);
  dref.current = d;
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const [shown, setShown] = useState(false);
  // Before the page is painted (the UX review of 2026-11-19, I5): the
  // frame that holds the token in its new scene holds the new scene and
  // its camera too, never the old scene without the token.
  useLayoutEffect(() => {
    const { elements, scenes, looking, master, windowed, movable, lastMoved, selected, seeingAs, toBox } = dref.current;
    const seen = new Set<string>();
    for (const e of elements) {
      const node = e.isDeleted ? null : nodeData(e);
      if (!node || !tokenOf(node)) continue;
      seen.add(e.id);
      const now = sceneOfBox(scenes, boxOf(e))?.id ?? null;
      const was = where.current.get(e.id);
      where.current.set(e.id, now);
      if (was === undefined || now === null || now === was || windowed) continue;
      const moved = lastMoved() === e.id || (seeingAs !== undefined && seeingAs !== null && seeingAs === e.id);
      // The token this window moved or sees as; a player's own, selected or
      // leaving the scene she looks at (as Jogar's open scene was).
      const mine = moved || (!master && movable(e) && (selected === e.id || was === looking));
      if (!mine) continue;
      const scene = scenes.find((s) => s.id === now);
      if (!scene) continue;
      toBox(boxOf(e));
      setSaid((s) => ({ text: ts.arrived(shownName(node), scene.name), n: s.n + 1 }));
    }
    for (const id of [...where.current.keys()]) if (!seen.has(id)) where.current.delete(id);
  }, [d.elements, d.scenes, ts]);
  useEffect(() => {
    if (said.n === 0) return;
    setShown(true);
    const t = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [said.n]);
  return (
    <p className={`board-move-notice board-teleport-notice${shown ? " is-shown" : ""}`} role="status" aria-live="polite" data-testid="board-teleport-said" data-n={said.n}>
      {said.text}
    </p>
  );
}
