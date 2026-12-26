// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video file's card (ADR 0121 item 9, "As built (a video map)"): drawn
// as the video alone, as a picture card is, muted, looping, inline. It
// plays only while the window is shown, the card is on the screen and
// motion is not reduced (videoPlay.ts); the frame it shows last is kept on
// a canvas under it, so the map stays drawn when WebKit lets the video's
// layer go (the window behind another app). A player whose scene hides
// anything is never served this card: her map is the poster's tiles.

import { type JSX, useEffect, useRef, useState } from "react";
import { type BoardHost } from "./types";
import { playable, watchVideo } from "./videoPlay";

export function VideoCard({ file, host, name, unreadable }: { file: string; host: BoardHost; name: string; unreadable: string }): JSX.Element {
  const el = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    let done = (): void => undefined;
    setFailed(false);
    void playable(host.fileSrc(file)).then((got) => {
      if (gone) {
        got?.done();
        return;
      }
      if (!got) {
        setFailed(true);
        return;
      }
      done = got.done;
      setSrc(got.url);
    });
    return () => {
      gone = true;
      done();
      setSrc(null);
    };
  }, [file, host]);
  useEffect(() => {
    const v = el.current;
    if (!v || !src) return;
    return watchVideo(v, still.current);
  }, [src]);
  return (
    <div className="board-card-image board-card-video" data-path={file} data-testid="board-video-map">
      {src && <canvas ref={still} className="board-video-still" aria-hidden="true" />}
      {src && (
        <video
          ref={el}
          src={src}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-label={name}
          onError={() => setFailed(true)}
        />
      )}
      {failed && (
        <p className="board-map-note" role="status">
          {unreadable}
        </p>
      )}
    </div>
  );
}
