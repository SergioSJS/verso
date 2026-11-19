// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's name plate on the board, as Jogar's (playTokens.tsx `Plate`):
// the name and the bar under the token, at one size on the screen at any
// zoom, never over the portrait (the maintainer's shot of 2026-11-19: a
// giant "A.." over Ana's face and a giant "3/2" in a band of it). The
// face shows the picture, or the initials when there is none, and the
// eye-slash badge; nothing else is written on it.

import { type JSX, memo } from "react";
import { type CanvasNode, type El } from "./model";
import { barShown, plateShown } from "./playHit";
import { useTokenFace } from "./tokenCard";
import { type BoardHost } from "./types";

type One = { id: string; node: CanvasNode; label: string; shared: boolean; selected: boolean; x: number; y: number; side: number };

const Plate = memo(function Plate({ t, host, tick }: { t: One; host: BoardHost; tick: number }): JSX.Element | null {
  const face = useTokenFace(t.id, t.node, host, tick, t.label, null, t.shared);
  const bar = barShown(t.side, 1, t.selected);
  return (
    <span className={`board-play-plate board-token-plate${t.selected ? " is-selected" : ""}`} style={{ left: t.x, top: t.y }} aria-hidden="true" data-testid="board-token-plate" data-token-plate={t.id}>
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

/** The plates of the board's tokens, on the cards' plane, placed for the
 *  view the cards are laid out for (`scrollX`, `scrollY`, zoom `z`): under
 *  each token wide enough on the screen to carry one (`plateShown`). */
export function BoardPlates({ tokens, scrollX, scrollY, z, host, tick }: { tokens: readonly { e: El; node: CanvasNode; label: string; shared: boolean; selected: boolean }[]; scrollX: number; scrollY: number; z: number; host: BoardHost; tick: number }): JSX.Element {
  return (
    <>
      {tokens.map(({ e, node, label, shared, selected }) => {
        const side = Math.min(e.width, e.height) * z;
        if (!plateShown(Math.min(e.width, e.height), z) && !selected) return null;
        // Under the token's face, which covers its stroke and a unit more (cards.tsx `inset`).
        const out = (typeof e["strokeWidth"] === "number" ? (e["strokeWidth"] as number) : 1) / 2 + 1;
        const t: One = { id: e.id, node, label, shared, selected, x: (e.x + e.width / 2 + scrollX) * z, y: (e.y + e.height + out + scrollY) * z + 3, side };
        return <Plate key={e.id} t={t} host={host} tick={tick} />;
      })}
    </>
  );
}
