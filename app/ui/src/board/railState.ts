// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The rail's state for one board (ADR 0124): whether this browser shows it
// (the switch it grows behind until step R7), the mode, and the token whose
// floating buttons a right click opened. Made by the board (`view.tsx`)
// before the parts that read it: the scenes' editors (their bars become
// the mode's sub-column, their Esc no longer closes them), the tokens (in
// Tokens mode a left click selects, only the right one opens the HUD), the
// guard (outside Tokens mode a token is never dragged on the board) and the
// table's layer, which draws the rail and its modes.

import { createContext, useCallback, useEffect, useState } from "react";
import { type ModeId, railOn, setRailOn } from "./railModel";

export type RailState = {
  on: boolean;
  setOn: (on: boolean) => void;
  mode: ModeId;
  setMode: (m: ModeId) => void;
  /** The token whose floating buttons are open (Tokens mode). */
  hud: string | null;
  setHud: (id: string | null) => void;
};

/** Every board's rail hears the switch at once. */
const hear = new Set<(on: boolean) => void>();

export function useRailState(): RailState {
  const [on, setOnState] = useState(railOn);
  const [mode, setMode] = useState<ModeId>("tokens");
  const [hud, setHud] = useState<string | null>(null);
  useEffect(() => {
    hear.add(setOnState);
    return () => void hear.delete(setOnState);
  }, []);
  const setOn = useCallback((v: boolean): void => {
    setRailOn(v);
    for (const h of hear) h(v);
  }, []);
  useEffect(() => {
    if (mode !== "tokens") setHud(null);
  }, [mode]);
  return { on, setOn, mode, setMode, hud, setHud };
}

/** Whether the scene editors' bars are a mode's sub-rail (no Concluir), and
 *  the language its words are said in; `null` off the rail. */
export const Railed = createContext<{ lang: string } | null>(null);

/** The same, read when a key comes (an editor's Esc no longer closes it). */
export const railedNow = { on: false };
