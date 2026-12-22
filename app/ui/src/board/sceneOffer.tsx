// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The way into a scene, plain to see beside a picture just put on the board
// (the play test of 2026-12-22, "Picture to playing in two minutes has
// hidden steps"): *Fazer uma cena* was one icon among nine in the corner.
// Under the picture, with its name, until the next press elsewhere on the
// board, Esc, or the picture gone; it takes no focus. A picture put inside a
// scene, or a window that makes no scenes, is offered nothing.

import { type JSX, type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { Ico } from "./vttUi";

/** Where the chip stands on the view: under the picture's middle, inside the
 *  board whatever is out of view. */
export function offerPlace(box: Box, v: ViewNow, w: number, h: number): { x: number; y: number } {
  const x = (box.x + box.width / 2 + v.scrollX) * v.zoom - w / 2;
  const y = (box.y + box.height + v.scrollY) * v.zoom + 14;
  const held = (n: number, most: number): number => Math.round(Math.max(8, Math.min(n, Math.max(8, most))));
  return { x: held(x, v.width - w - 8), y: held(y, v.height - h - 76) };
}

type Props = {
  label: string;
  title: string;
  box: Box;
  live: RefObject<ViewNow>;
  watch: (cb: (v: ViewNow) => void) => () => void;
  onMake: () => void;
  onGone: () => void;
};

export function SceneOffer({ label, title, box, live, watch, onMake, onGone }: Props): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  const boxNow = useRef(box);
  boxNow.current = box;
  const place = useRef((v: ViewNow): void => {
    const b = ref.current;
    if (!b || !v || v.zoom <= 0) return;
    const p = offerPlace(boxNow.current, v, b.offsetWidth, b.offsetHeight);
    b.style.transform = `translate(${p.x}px, ${p.y}px)`;
  });
  useLayoutEffect(() => {
    if (live.current) place.current(live.current);
  });
  useEffect(() => watch(place.current), [watch]);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    const board = ref.current?.closest(".board-canvas");
    const press = (e: Event): void => {
      if (!(e.target instanceof Node) || !ref.current?.contains(e.target)) gone.current();
    };
    const key = (e: Event): void => {
      if ((e as KeyboardEvent).key === "Escape") gone.current();
    };
    board?.addEventListener("pointerdown", press, true);
    board?.addEventListener("keydown", key, true);
    return () => {
      board?.removeEventListener("pointerdown", press, true);
      board?.removeEventListener("keydown", key, true);
    };
  }, []);
  return (
    <button type="button" className="board-scene-offer" ref={ref} title={title} onClick={onMake} data-testid="board-scene-offer">
      <Ico name="grid" />
      {label}
    </button>
  );
}
