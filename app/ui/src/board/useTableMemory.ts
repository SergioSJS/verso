// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the table's canvas keeps, held for as long as its board is open
// (the Atlas bug hunt of 2026-12-03): the scenes' maps and the tokens' art
// let go when the last board closes; a file changed on disk read again; a
// picture that gave up tried again when the folder's files are listed; the
// table's canvases drawn again, and the pictures kept on canvases dropped,
// when the graphics process gave their contexts back blank. The holds are
// made once for the board's life: they hung on the window's phone layout,
// and a window crossing 760 px let every map and art go and read it again
// (the review of 2026-12-06); the limits are the device's (`smallDevice`).

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { watchCanvas } from "./canvasLoss";
import { onFilesChanged } from "./fileNews";
import { releaseFogScratch } from "./fogDraw";
import type { Holder } from "./pictureCache";
import { forgetPictureBlob } from "./pictureBlob";
import { forgetCopy } from "./pictureCopy";
import { holdMaps, mapChanged, mapsRetry } from "./sceneMaps";
import { holdTokenArt, tokenArtChanged, tokenArtRetry } from "./tokenDraw";

export type TableMemory = {
  maps: RefObject<Holder | null>;
  tokens: RefObject<Holder | null>;
  /** The scenes whose map could not be read (given up), as of the last frame. */
  unread: ReadonlySet<string>;
  /** The frame's scenes whose map gave up: told to the badges when they change. */
  saw: (ids: readonly string[]) => void;
};

export function useTableMemory(fileSrc: (path: string) => string, paint: () => void, ready: boolean, canvases: readonly RefObject<HTMLCanvasElement | null>[]): TableMemory {
  const maps = useRef<Holder | null>(null);
  const tokens = useRef<Holder | null>(null);
  const paintNow = useRef(paint);
  paintNow.current = paint;
  useEffect(() => {
    const again = (): void => paintNow.current();
    const m = holdMaps(again);
    const t = holdTokenArt(again);
    maps.current = m;
    tokens.current = t;
    again();
    return () => {
      m.release();
      t.release();
      maps.current = null;
      tokens.current = null;
    };
  }, []);
  useEffect(() => () => releaseFogScratch(), []);
  useEffect(() => {
    const off = onFilesChanged((paths) => {
      for (const p of paths) {
        const src = fileSrc(p);
        forgetPictureBlob(src);
        forgetCopy(src);
        mapChanged(src);
        tokenArtChanged(src);
      }
    });
    const listed = (): void => {
      mapsRetry();
      tokenArtRetry();
    };
    addEventListener("verso:files-listed", listed);
    return () => {
      off();
      removeEventListener("verso:files-listed", listed);
    };
  }, [fileSrc]);
  useEffect(() => {
    const stops = canvases.map((c) => watchCanvas(c.current, paint));
    return () => {
      for (const s of stops) s();
    };
  }, [paint, ready]);
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  const unreadKey = useRef("");
  const saw = useCallback((ids: readonly string[]): void => {
    const key = ids.join("|");
    if (key === unreadKey.current) return;
    unreadKey.current = key;
    setUnread(new Set(ids));
  }, []);
  return { maps, tokens, unread, saw };
}
