// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's tools one at a time (the maintainer's report of 2026-11-18:
// Régua and Paredes on at once laid the ruler's panel over the walls'
// bar). Whichever way a tool was opened — the table bar, a phone's ⋯
// sheet, Play — opening it closes the one that was open. A tool opened
// from Play comes back to Play when it is closed (Concluir, Pronto, Esc),
// unless it was closed because another tool was opened.

import { useEffect, useRef } from "react";
import { toClose } from "./barModel";

export type ToolSwitch = { id: string; on: boolean; close: () => void };

export function useOneTool(tools: readonly ToolSwitch[]): { back: (id: string, then: () => void) => void; busy: () => boolean } {
  const list = useRef(tools);
  list.current = tools;
  const was = useRef<Record<string, boolean>>({});
  const returns = useRef(new Map<string, () => void>());
  const key = tools.map((t) => `${t.id}:${t.on ? 1 : 0}`).join(",");
  useEffect(() => {
    const now: Record<string, boolean> = {};
    for (const t of list.current) now[t.id] = t.on;
    const shut = toClose(was.current, now);
    const before = was.current;
    was.current = now;
    // Closed because another was opened: no way back to Play for it.
    for (const id of shut) {
      returns.current.delete(id);
      list.current.find((t) => t.id === id)?.close();
    }
    // Closed by its own Done: back to Play, if it came from there.
    const anyOn = Object.entries(now).some(([id, on]) => on && !shut.includes(id));
    for (const [id, on] of Object.entries(before)) {
      if (!on || now[id]) continue;
      const then = returns.current.get(id);
      returns.current.delete(id);
      if (then && !anyOn) then();
    }
  }, [key]);
  return {
    back: (id, then) => void returns.current.set(id, then),
    busy: () => list.current.some((t) => t.on),
  };
}
