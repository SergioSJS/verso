// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's tools one at a time (the maintainer's report of 2026-11-18:
// Régua and Paredes on at once laid the ruler's panel over the walls'
// bar). Whichever way a tool was opened — a mode of the rail, a phone's ⋯
// sheet — opening it closes the one that was open.

import { useEffect, useRef } from "react";
import { toClose } from "./barModel";

export type ToolSwitch = { id: string; on: boolean; close: () => void };

export function useOneTool(tools: readonly ToolSwitch[]): { busy: () => boolean } {
  const list = useRef(tools);
  list.current = tools;
  const was = useRef<Record<string, boolean>>({});
  const key = tools.map((t) => `${t.id}:${t.on ? 1 : 0}`).join(",");
  useEffect(() => {
    const now: Record<string, boolean> = {};
    for (const t of list.current) now[t.id] = t.on;
    const shut = toClose(was.current, now);
    was.current = now;
    // Closed because another was opened.
    for (const id of shut) list.current.find((t) => t.id === id)?.close();
  }, [key]);
  return {
    busy: () => list.current.some((t) => t.on),
  };
}
