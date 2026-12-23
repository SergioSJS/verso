// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A sound heard before it is chosen (2026-12-22): the game master picked
// among more than fifty sounds by their names alone, and heard which one it
// was together with the whole table. This window's own element plays it, at
// the person's own volume of the scenes' sound; nothing is sent, and nothing
// of what the table plays is touched.

import { convertFileSrc } from "@tauri-apps/api/core";
import type { Hear } from "./ask";
import { builtinUrl } from "./builtin";
import { ownSound } from "./run";
import { gain } from "./sync";

/** A new one for each dialog: it plays one sound at a time. */
export function tryout(): Hear {
  let el: HTMLAudioElement | null = null;
  let ended: ((why: "ended" | "failed") => void) | null = null;
  const stop = (): void => {
    ended = null;
    if (!el) return;
    el.pause();
    // The file is let go, not only silent.
    el.removeAttribute("src");
    el.load();
    el = null;
  };
  return {
    stop,
    play(path, over) {
      stop();
      const mine = new Audio(builtinUrl(path) ?? convertFileSrc(path, "verso"));
      el = mine;
      ended = over;
      const own = ownSound();
      mine.volume = gain(100, own.ambience, false);
      const done = (why: "ended" | "failed") => (): void => {
        if (el !== mine) return;
        const tell = ended;
        stop();
        tell?.(why);
      };
      mine.addEventListener("ended", done("ended"));
      mine.addEventListener("error", done("failed"));
      mine.play().catch(done("failed"));
    },
  };
}
