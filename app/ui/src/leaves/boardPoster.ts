// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video map's poster written by the game master's window (ADR 0121 item
// 9, "As built (a video map)"): the still frame beside the video, a new
// file never written over another (one already there is the poster).

import { commands } from "../bindings";
import { afterFileChange } from "../changes";
import { fail } from "../errors";
import { allFiles } from "../folder";
import { posterOf } from "../board/videoMap";
import { toBase64 } from "../table/send";
import type { BoardHost } from "../board/types";

export function boardPoster(listed: (path: string) => string): NonNullable<BoardHost["videoPoster"]> {
  return async (video, bytes) => {
    const path = posterOf(listed(video));
    if (allFiles.includes(path)) return true;
    const r = await commands.createFile(path, toBase64(bytes));
    if (r.status === "ok") {
      allFiles.push(r.data);
      await afterFileChange();
      return true;
    }
    if (r.error.kind === "exists") return true;
    fail(r.error);
    return false;
  };
}
