// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's name plate on the board, as Jogar's (playTokens.tsx `Plate`):
// the name and the bar under the token, at one size on the screen at any
// zoom, never over the portrait (the maintainer's shot of 2026-11-19: a
// giant "A.." over Ana's face and a giant "3/2" in a band of it). The
// face shows the picture, or the initials when there is none, and the
// eye-slash badge; nothing else is written on it.

import { type JSX, memo, type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { type Box, type Disc, GAP_TOKEN, type PlateIn, placePlates } from "./plateStack";
import { isHidden } from "./hidden";
import { type CanvasNode, type El } from "./model";
import { tokenNote } from "./token";
import { barShown, plateShown } from "./playHit";
import { type Sees, seenBy } from "./seeingAs";
import { useTokenFace } from "./tokenCard";
import { TargetMarks } from "./targetMarks";
import { type BoardHost } from "./types";

type One = { id: string; node: CanvasNode; label: string; shared: boolean; selected: boolean; x: number; y: number; side: number };

const Plate = memo(function Plate({ t, host, tick }: { t: One; host: BoardHost; tick: number }): JSX.Element | null {
  const face = useTokenFace(t.id, t.node, host, tick, t.label, null, t.shared);
  const bar = barShown(t.side, 1, t.selected);
  // Who is placed first where plates would meet (plateStack.ts): the
  // selected tokens, then a player's own (she moves them), then the rest.
  const note = tokenNote(t.node);
  const own = !(host.tokens?.master() ?? true) && note !== null && (host.tokens?.movable?.(note) ?? false);
  return (
    <span className={`board-play-plate board-token-plate${t.selected ? " is-selected" : ""}`} style={{ left: t.x, top: t.y }} aria-hidden="true" data-testid="board-token-plate" data-token-plate={t.id} data-rank={t.selected ? 0 : own ? 1 : 2}>
      {face.name && <span className="board-play-plate-name">{face.name}</span>}
      {bar && face.fill !== null && (
        <span className={`board-play-plate-bar${face.state ? ` is-${face.state}` : ""}`} data-testid="board-token-plate-bar" data-bar={face.bar?.key}>
          <span className="board-play-plate-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, face.fill)) * 100)}%` }} />
          <span className="board-play-plate-value">{face.bar ? `${face.bar.label} ${face.bar.current}/${face.bar.max}` : face.state ? face.ts.state[face.state] : ""}</span>
        </span>
      )}
      {bar && face.bar2 && face.fill2 !== null && (
        <span className="board-play-plate-bar is-second" data-testid="board-token-plate-bar2" data-bar={face.bar2.key}>
          <span className="board-play-plate-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, face.fill2)) * 100)}%` }} />
          <span className="board-play-plate-value">{`${face.bar2.label} ${face.bar2.current}/${face.bar2.max}`}</span>
        </span>
      )}
    </span>
  );
});

type Tok = { e: El; node: CanvasNode; label: string; shared: boolean; selected: boolean };

/** Whether the viewer may see the token `e`: always, but in the game
 *  master's token view (`sees`, fog mode on and a token picked), where only
 *  what that token's player is served is (seeingAs.ts, the server's rule).
 *  A player's window holds only the tokens she was served. */
export function mayLift(e: El, sees: Sees | null | undefined): boolean {
  return !sees || seenBy(sees, { id: e.id, hidden: isHidden(e), at: { left: e.x, top: e.y, width: e.width, height: e.height } });
}

/** The plates of the board's tokens, on the cards' plane, placed for the
 *  view the cards are laid out for (`scrollX`, `scrollY`, zoom `z`): under
 *  each token wide enough on the screen to carry one (`plateShown`). */
export function BoardPlates({ tokens, scrollX, scrollY, z, host, tick }: { tokens: readonly Tok[]; scrollX: number; scrollY: number; z: number; host: BoardHost; tick: number }): JSX.Element {
  return (
    <>
      {tokens.map(({ e, node, label, shared, selected }) => {
        const side = Math.min(e.width, e.height) * z;
        if (!plateShown(Math.min(e.width, e.height), z) && !selected) return null;
        // Under the token's face, its cell (cards.tsx `inset`).
        const t: One = { id: e.id, node, label, shared, selected, x: (e.x + e.width / 2 + scrollX) * z, y: (e.y + e.height + scrollY) * z + GAP_TOKEN, side };
        return <Plate key={e.id} t={t} host={host} tick={tick} />;
      })}
    </>
  );
}

/** The marks of the tokens the viewer may see (`mayLift`) — their plates,
 *  the selected ones' square boxes and who targets them — in a layer of their own over the
 *  scene's canvas: the fog's veil and the game master's shade outside a
 *  token's sight are drawn there, over the cards, and cut a plate at the
 *  fog's edge in two ("na 1", "uais 28/28") and dimmed the selected one's
 *  (the real-server round of 2026-11-20, F4). A token she may not see has
 *  none here: its plate stays on the cards' plane, under the fog, and a
 *  token she was not served is in no layer at all. The layer's plane
 *  follows the cards' plane (`plane`) while the view moves. */
export function TokenMarks({ tokens, around, scrollX, scrollY, z, host, tick, plane }: { tokens: readonly Tok[]; /** Every token of the board, whose discs the plates keep off (absent: `tokens`). */ around?: readonly Tok[]; scrollX: number; scrollY: number; z: number; host: BoardHost; tick: number; plane: RefObject<HTMLDivElement | null> }): JSX.Element | null {
  const own = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const from = plane.current;
    const to = own.current;
    if (!from || !to) return;
    const copy = (): void => {
      if (to.style.transform !== from.style.transform) to.style.transform = from.style.transform;
    };
    copy();
    const watch = new MutationObserver(copy);
    watch.observe(from, { attributes: true, attributeFilter: ["style"] });
    return () => watch.disconnect();
  }, [plane, tokens.length > 0]);
  // Every token's disc in the view, which no plate covers (plateStack.ts):
  // the tokens of `around`, the board's, those under the fog too.
  const discs = useRef<Disc[]>([]);
  discs.current = (around ?? tokens).map(({ e }) => ({ cx: (e.x + e.width / 2 + scrollX) * z, cy: (e.y + e.height / 2 + scrollY) * z, r: (Math.min(e.width, e.height) * z) / 2 }));
  // The plates placed off the tokens, off one another and off the pins
  // (plateStack.ts; F9, and the phone at the table of 2026-11-22): after
  // each layout, and when a plate's size changes (its name or bar come
  // once its note is read).
  const stack = useCallback(() => {
    const at = own.current;
    if (!at) return;
    const els = Array.from(at.querySelectorAll<HTMLElement>(":scope > .board-token-plate"));
    // Measured whole, as drawn with its bars (one layout for all of them).
    for (const el of els) delete el.dataset["fit"];
    const plates: PlateIn[] = els.map((el) => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const name = el.querySelector<HTMLElement>(":scope > .board-play-plate-name");
      // Its token's cell: the plate's usual place is centred GAP_TOKEN under it.
      const x = parseFloat(el.style.left);
      const y = parseFloat(el.style.top) - GAP_TOKEN;
      const id = el.dataset["tokenPlate"] ?? "";
      const t = tokens.find((k) => k.e.id === id)?.e;
      const side = t ? t.width * z : 0;
      const tall = t ? t.height * z : 0;
      return { id, tok: { x: x - side / 2, y: y - tall, w: side, h: tall }, w, h, nw: name?.offsetWidth ?? 0, nh: name?.offsetHeight ?? 0, rank: Number(el.dataset["rank"] ?? 2) };
    });
    const r0 = at.getBoundingClientRect();
    const pins: Box[] = Array.from(at.closest(".excalidraw")?.querySelectorAll<HTMLElement>(".board-pins .board-pin:not(.is-far) .board-pin-mark") ?? []).map((m) => {
      const r = m.getBoundingClientRect();
      return { x: r.left - r0.left, y: r.top - r0.top, w: r.width, h: r.height };
    });
    const where = placePlates(plates, discs.current, pins);
    for (const el of els) {
      const p = where.get(el.dataset["tokenPlate"] ?? "");
      if (p && p.fit !== "none" && (p.dx !== 0 || p.dy !== 0)) {
        el.style.setProperty("--plate-dx", `${Math.round(p.dx)}px`);
        el.style.setProperty("--plate-dy", `${Math.round(p.dy)}px`);
      } else {
        el.style.removeProperty("--plate-dx");
        el.style.removeProperty("--plate-dy");
      }
      if (p && p.fit !== "full") el.dataset["fit"] = p.fit;
    }
  }, [tokens, z]);
  useLayoutEffect(stack);
  useEffect(() => {
    const at = own.current;
    if (!at || typeof ResizeObserver !== "function") return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(stack);
    });
    for (const el of Array.from(at.querySelectorAll(":scope > .board-token-plate"))) ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [tokens, stack]);
  if (tokens.length === 0) return null;
  return (
    <div className="board-cards board-token-marks" data-testid="board-token-marks">
      <div className="board-cards-plane" ref={own}>
        {tokens.flatMap(({ e, selected }) => {
          if (!selected) return [];
          const w = e.width * z;
          const h = e.height * z;
          // Outside the cell when the token is small on the screen (token.css `--box-o`).
          const o = Math.max(0, Math.min(2.5, (16 - Math.min(w, h)) / 2));
          return [<span key={`box:${e.id}`} className="board-token-box" aria-hidden="true" data-token-box={e.id} style={{ left: (e.x + scrollX) * z - o, top: (e.y + scrollY) * z - o, width: w + 2 * o, height: h + 2 * o }} />];
        })}
        <BoardPlates tokens={tokens} scrollX={scrollX} scrollY={scrollY} z={z} host={host} tick={tick} />
        {/* Who targets them (ADR 0124's T): each mark named for a screen reader. */}
        <TargetMarks tokens={tokens} scrollX={scrollX} scrollY={scrollY} z={z} host={host} />
      </div>
    </div>
  );
}
