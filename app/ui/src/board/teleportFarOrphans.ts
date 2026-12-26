// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The points that lead to another board that is no longer there, or no
// longer holds their point (ADR 0121 item 21, teleportFar.ts): the other
// board deleted, renamed or moved outside Verso, its point removed (a
// rename or a move in Verso points the link anew, as every link: the
// core's rename, DECIDED 2026-11-21). Such a point is
// unlinked — the server and the window take a move onto it as a plain move
// — and the game master is told in his editor (as a pair left behind by a
// copy is, the copy's B5), never by a write: opening a board rewrites
// nothing (invariant 7). Read once each time the editor opens or the points
// change, one read per board named.

import { useEffect, useState } from "react";
import { commands } from "../bindings";
import { type BoardPoint } from "./teleportEdit";
import { orphansOf, scenesOfCanvas } from "./teleportFar";

/** The point ids a board's file holds; null when it cannot be read. */
async function idsOf(board: string): Promise<Set<string> | null> {
  const r = await commands.readText(board);
  if (r.status !== "ok") return null;
  try {
    return new Set(scenesOfCanvas(JSON.parse(r.data.text)).flatMap((s) => s.points.map((p) => p.id)));
  } catch {
    return null;
  }
}

const NONE: ReadonlySet<string> = new Set();

export function useFarOrphans(points: readonly BoardPoint[], on: boolean): ReadonlySet<string> {
  const [orphans, setOrphans] = useState<ReadonlySet<string>>(NONE);
  const key = points
    .filter((p) => p.board !== undefined)
    .map((p) => `${p.id}\u0000${p.board ?? ""}\u0000${p.to ?? ""}`)
    .join("\u0001");
  useEffect(() => {
    if (!on || key === "") {
      setOrphans(NONE);
      return;
    }
    let live = true;
    void orphansOf(points, idsOf).then((o) => live && setOrphans(o));
    return () => {
      live = false;
    };
  }, [on, key]);
  return orphans;
}
