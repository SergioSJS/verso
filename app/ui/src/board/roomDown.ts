// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board while its room is out of reach (leaves/boardDown.ts, decided
// 2026-12-06): drawn again when the link drops or comes back, so that the
// reader's way (`host.readOnly`, Excalidraw's view mode, the layers'
// `writable`) follows it; and the gestures that reach the room past it — a
// token's move, an undo — refused, the window told.

import { useEffect, useState } from "react";
import type { BoardRoomLink } from "./types";

/** Whether the board's room is out of reach now, followed as it changes. */
export function useRoomDown(room: BoardRoomLink | undefined): boolean {
  const [down, setDown] = useState(room?.down === true);
  useEffect(() => {
    setDown(room?.down === true);
    return room?.watchDown?.((news) => {
      if (news !== "tried") setDown(room.down === true);
    });
  }, [room]);
  return down;
}

/** Whether a change asked now is refused because the room is out of reach;
 *  then the window is told (`downTried`). */
export function downNow(room: BoardRoomLink | undefined): boolean {
  if (room?.down !== true) return false;
  room.downTried?.();
  return true;
}
