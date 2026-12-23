// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* The still frame of a video map (board/videoMap.ts `posterOf`): a file
 * beside the video, made by the game master's window for the players it
 * hides something from. Nobody made it by hand nor has a use for it, so no
 * list shows it (the maintainer, 2026-12-23), and it goes where its video
 * goes. One whose video is gone is a file like any other. */

import { isPoster, isVideoFile, POSTER_SUFFIX } from "./board/videoMap";

/** A path with no extension. */
const stem = (path: string): string => path.replace(/\.[^./]+$/, "");

/** The files a person is shown: all but the stills of the videos there. */
export function withoutStills(files: readonly string[]): string[] {
  if (!files.some(isPoster)) return files as string[];
  const videos = files.filter(isVideoFile), own = new Set([...videos, ...videos.map(stem)]);
  return files.filter((f) => !isPoster(f) || !own.has(f.slice(0, -POSTER_SUFFIX.length)));
}

/** The stills of `video` among `files`, as what follows its name or, made
 *  before 2026-11, its stem — then only when no other video has the same. */
export function stillsOf(video: string, files: readonly string[]): ((path: string) => string)[] {
  if (!isVideoFile(video)) return [];
  const names = [(v: string) => `${v}${POSTER_SUFFIX}`];
  if (!files.some((f) => f !== video && isVideoFile(f) && stem(f) === stem(video))) names.push((v) => `${stem(v)}${POSTER_SUFFIX}`);
  return names.filter((n) => files.includes(n(video)));
}
