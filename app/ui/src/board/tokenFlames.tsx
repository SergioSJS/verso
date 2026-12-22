// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's light, shown and put out in one click (the real-Mac review of
// 2026-11-23: "não tinha nada indicando que ele estava segurando uma tocha"
// — a goblin's torch lit a room and nothing on the board said so). The
// game master sees a flame at the corner of every token that carries a
// light: lit, a filled flame; put out, an outline. A click lights it or puts
// it out (`verso.token.light.off`, its radii kept). The token selected shows
// its light's reach as the placed lights do: a dashed circle, the bright
// one inside. The players are never shown either.

import { type JSX, useEffect, useLayoutEffect, useRef } from "react";
import { carriedOf, scaleOf, tokenLightOf, tokenLightOn } from "./lights";
import type { LightStrings } from "./lightStrings";
import { type El, nodeData } from "./model";
import type { ViewNow } from "./sceneDraw";
import type { Grid } from "./scene";
import { type Token, tokenOf } from "./token";

/** A flame in a 16-unit box. */
const FLAME = "M8 1.8c.4 2.2 3.6 3.6 3.6 7.1A3.6 3.6 0 0 1 8 12.6a3.6 3.6 0 0 1-3.6-3.7c0-1.9 1.2-2.9 1.9-3.9.2 1 .7 1.6 1.3 1.9C7.4 5.3 7.4 3.4 8 1.8z";

export type Flame = { id: string; token: Token; box: { x: number; y: number; width: number; height: number }; lit: boolean; name: string };

/** The tokens on the board that carry a light. */
export function flamesOf(elements: readonly El[], name: (id: string) => string): Flame[] {
  const out: Flame[] = [];
  for (const e of elements) {
    if (e.isDeleted) continue;
    const token = tokenOf(nodeData(e));
    if (!token || !tokenLightOf(token)) continue;
    out.push({ id: e.id, token, box: { x: e.x, y: e.y, width: e.width, height: e.height }, lit: tokenLightOn(token), name: token.name || name(e.id) });
  }
  return out;
}

/** The smallest token, in the screen's pixels, whose flame is clicked: its
 *  16 px leave the token's middle free. On a smaller one they stood over it and
 *  took its drag (the play test of 2026-12-22: at 24 % a goblin with a torch
 *  could not be moved), so there the flame is a sign, and the token's. */
const CLICKED_FROM = 30;
export const flameClicked = (tokenWidth: number, zoom: number): boolean => tokenWidth * zoom >= CLICKED_FROM;

/** A flame's side on the screen: a third of its token, with a floor to click
 *  or, where it is only a sign, one to be seen. */
export const flameSide = (tokenWidth: number, zoom: number): number => Math.round(Math.max(flameClicked(tokenWidth, zoom) ? 16 : 8, 0.32 * tokenWidth * zoom));

export function TokenFlames({ flames, selected, gridOf, watch, ls, onToggle }: {
  flames: readonly Flame[];
  /** The token selected: its light's reach is drawn. */
  selected: string | null;
  /** The grid of the scene a board point lies in (its units give the radii). */
  gridOf: (x: number, y: number) => Grid | null;
  watch: (cb: (v: ViewNow) => void) => () => void;
  ls: LightStrings;
  onToggle: (id: string, lit: boolean) => void;
}): JSX.Element | null {
  const root = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGSVGElement>(null);
  const at = useRef(flames);
  at.current = flames;
  const sel = flames.find((f) => f.id === selected && f.lit) ?? null;
  const reach = sel ? carriedOf(sel.token) : null;
  const scale = sel ? scaleOf(gridOf(sel.box.x + sel.box.width / 2, sel.box.y + sel.box.height / 2)) : 1;
  const radii = useRef<{ dim: number; bright: number } | null>(null);
  radii.current = reach ? { dim: Math.max(reach.dim, reach.bright) * scale, bright: reach.bright * scale } : null;
  const lastView = useRef<ViewNow | null>(null);
  const place = (v: ViewNow): void => {
    lastView.current = v;
    const kids = Array.from(root.current?.querySelectorAll<HTMLElement>(".board-token-flame") ?? []);
    at.current.forEach((f, i) => {
      const b = kids[i];
      if (!b) return;
      const side = flameSide(f.box.width, v.zoom);
      const px = `${side}px`;
      if (b.style.width !== px) {
        b.style.width = px;
        b.style.height = px;
      }
      b.classList.toggle("is-sign", !flameClicked(f.box.width, v.zoom));
      // At the token's top right, a little inside its box.
      const sx = (f.box.x + f.box.width + v.scrollX) * v.zoom - side * 0.75;
      const sy = (f.box.y + v.scrollY) * v.zoom - side * 0.25;
      b.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px)`;
    });
    const svg = ring.current;
    const s = at.current.find((f) => f.id === selected && f.lit);
    const r = radii.current;
    if (svg) {
      if (!s || !r) svg.style.display = "none";
      else {
        svg.style.display = "";
        const cx = (s.box.x + s.box.width / 2 + v.scrollX) * v.zoom;
        const cy = (s.box.y + s.box.height / 2 + v.scrollY) * v.zoom;
        const outer = svg.querySelector<SVGCircleElement>("[data-ring='dim']");
        const inner = svg.querySelector<SVGCircleElement>("[data-ring='bright']");
        for (const [c, rad] of [[outer, r.dim], [inner, r.bright]] as const) {
          if (!c) continue;
          c.setAttribute("cx", String(cx));
          c.setAttribute("cy", String(cy));
          c.setAttribute("r", String(Math.max(0, rad * v.zoom)));
        }
      }
    }
  };
  useLayoutEffect(() => {
    if (lastView.current) place(lastView.current);
  });
  useEffect(() => watch(place), [watch]);
  if (flames.length === 0) return null;
  return (
    <div className="board-token-flames" ref={root} data-testid="board-token-flames">
      <svg className="board-token-reach" ref={ring} aria-hidden="true" data-testid="board-token-reach">
        <circle data-ring="dim" />
        <circle data-ring="bright" />
      </svg>
      {flames.map((f) => {
        const label = f.lit ? ls.torchOut(f.name) : ls.torchLight(f.name);
        return (
          <button
            key={f.id}
            type="button"
            className={`board-token-flame${f.lit ? " is-lit" : ""}${lastView.current && !flameClicked(f.box.width, lastView.current.zoom) ? " is-sign" : ""}`}
            aria-pressed={f.lit}
            aria-label={label}
            title={label}
            data-token={f.id}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(f.id, !f.lit);
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={FLAME} />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
