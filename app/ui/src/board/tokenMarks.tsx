// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The marks of the board's tokens over the scene's canvas: the selected
// ones' square boxes and who targets them. A token is pure at rest (the
// maintainer's decision of 2026-11-24, ADR 0121's revision of that day):
// no plate of a name and bars under it any more; its name, when shown, is
// written inside it (tokenName.ts), its bars are in its HUD.

import { type JSX, type RefObject, useLayoutEffect, useRef } from "react";
import { isHidden } from "./hidden";
import { type CanvasNode, type El } from "./model";
import { type Sees, seenBy } from "./seeingAs";
import { TargetMarks } from "./targetMarks";
import { type BoardHost } from "./types";

type Tok = { e: El; node: CanvasNode; label: string; shared: boolean; selected: boolean };

/** Whether the viewer may see the token `e`: always, but in the game
 *  master's token view (`sees`, fog mode on and a token picked), where only
 *  what that token's player is served is (seeingAs.ts, the server's rule).
 *  A player's window holds only the tokens she was served. */
export function mayLift(e: El, sees: Sees | null | undefined): boolean {
  return !sees || seenBy(sees, { id: e.id, hidden: isHidden(e), at: { left: e.x, top: e.y, width: e.width, height: e.height } });
}

/** The marks of the tokens the viewer may see (`mayLift`) — the selected
 *  ones' square boxes and who targets them — in a layer of their own over
 *  the scene's canvas: the fog's veil and the game master's shade outside a
 *  token's sight are drawn there, over the cards, and would dim them (the
 *  real-server round of 2026-11-20, F4). A token she may not see has none
 *  here, and a token she was not served is in no layer at all. The layer's
 *  plane follows the cards' plane (`plane`) while the view moves. */
export function TokenMarks({ tokens, scrollX, scrollY, z, host, plane }: { tokens: readonly Tok[]; scrollX: number; scrollY: number; z: number; host: BoardHost; plane: RefObject<HTMLDivElement | null> }): JSX.Element | null {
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
        {/* Who targets them (ADR 0124's T): each mark named for a screen reader. */}
        <TargetMarks tokens={tokens} scrollX={scrollX} scrollY={scrollY} z={z} host={host} />
      </div>
    </div>
  );
}
