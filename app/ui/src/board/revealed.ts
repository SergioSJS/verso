// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The secret pins revealed to this player alone (ADR 0110 item 14, R2):
// the board the server serves a player has no secret pin (ADR 0090 item
// 5), and the pins the game master revealed to chosen players come beside
// it (`table_pins`, the server's answer for this player). They are drawn by
// the pin layer as the board's own pins are, over a board they are not in;
// nothing of them is in the scene, so nothing of them is ever written. Asked
// when the board opens and again when the server says this player's pins
// changed (`table-pins`).

import { useEffect, useState } from "react";
import { type CanvasNode, type El } from "./model";
import { type BoardHost } from "./types";

/** A pin the server revealed, as the pin layer reads a pin: an element
 *  that carries its canvas node. Pure. */
export function revealedEl(node: CanvasNode): El {
  return {
    id: String(node["id"] ?? ""),
    type: "embeddable",
    x: Number(node["x"] ?? 0),
    y: Number(node["y"] ?? 0),
    width: Number(node["width"] ?? 32),
    height: Number(node["height"] ?? 32),
    isDeleted: false,
    customData: { canvas: node, revealed: true },
  } as unknown as El;
}

/** The pins revealed to this player, kept fresh. */
export function useRevealed(host: BoardHost): El[] {
  const [pins, setPins] = useState<El[]>([]);
  const [asked, setAsked] = useState(0);
  const pinsHost = host.pins;
  useEffect(() => {
    if (!pinsHost) return;
    return pinsHost.heard(() => setAsked((n) => n + 1));
  }, [pinsHost]);
  useEffect(() => {
    if (!pinsHost) return;
    let live = true;
    void pinsHost.revealed().then((nodes) => {
      if (live) setPins(nodes.map(revealedEl));
    });
    return () => {
      live = false;
    };
  }, [pinsHost, asked]);
  return pins;
}
