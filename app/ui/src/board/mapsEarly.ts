// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board's maps asked for as soon as its file is read, while the board's
// module loads and Excalidraw mounts: a map card waited for the board to
// be drawn before asking the core how to draw its picture, and only then
// downloaded and decoded it (measured 2026-11-18 on a server: 2.7 s of a
// first open before the first byte of a map was asked for). The core's
// answer is kept for the card's first ask (`takeEarlyMap`), and a map
// drawn whole has its picture's copy started (`pictureCopy`), which the
// card then finds made or under way.
//
// The pictures are downloaded once the board's module has come (`after`):
// downloaded beside it they shared the line with it and the board itself
// came 0.6 s later (two maps of 7.6 MB against a module of 4.6 MB). Asked
// for the smallest first; the copy's worker downloads them one after
// another (`pictureCopy.ts`): a map is whole sooner than two halves.
//
// Only what this window may read: a file the folder does not list here
// (a player's map she does not see, served as tiles) is not asked for. A
// map the core cuts into tiles is never downloaded whole.

import type { MapInfo } from "../bindings";
import { type CanvasNode, isMap, parseCanvas } from "./model";
import { pictureCopy } from "./pictureCopy";

/** How long an answer asked early waits for its card. */
const KEEP_MS = 10_000;

const early = new Map<string, { info: Promise<MapInfo>; timer: ReturnType<typeof setTimeout> }>();

type Deps = {
  /** The core's answer for the map's picture (`maps.open`). */
  open: (path: string) => Promise<MapInfo>;
  /** The folder lists it for this window. */
  exists: (path: string) => boolean;
  /** The address the picture is read at (`fileSrc`). */
  src: (path: string) => string;
  /** The file's size in bytes, as the folder lists it (null: unknown). */
  size: (path: string) => number | null;
  /** What the downloads wait for: the board's module. */
  after: Promise<unknown>;
};

/** The pictures the board's text marks as maps, once each. */
export function mapFiles(text: string): string[] {
  const doc = parseCanvas(text);
  const nodes = Array.isArray(doc?.nodes) ? (doc.nodes as CanvasNode[]) : [];
  const out = new Set<string>();
  for (const n of nodes) if (n && n.type === "file" && typeof n.file === "string" && isMap(n)) out.add(n.file);
  return [...out];
}

/** Ask for the maps of the board whose text is `text`, ahead of its cards. */
export function askMapsEarly(text: string, deps: Deps): void {
  let line: Promise<unknown> = deps.after.catch(() => undefined);
  const files = mapFiles(text).filter((f) => deps.exists(f) && !early.has(f));
  const bytes = (f: string): number => deps.size(f) ?? Number.MAX_SAFE_INTEGER;
  files.sort((a, b) => bytes(a) - bytes(b));
  for (const file of files) {
    const info = deps.open(file);
    const timer = setTimeout(() => early.delete(file), KEEP_MS);
    early.set(file, { info, timer });
    info.catch(() => early.delete(file));
    // Drawn whole (not cut, nor being cut): its copy begins in its turn.
    const whole = info.then(
      (i) => i.state !== "ready" && i.state !== "cutting",
      () => false,
    );
    line = line.then(async () => {
      if (await whole) void pictureCopy(deps.src(file));
    });
  }
}

/** The answer asked early for the map at `path`, once: the card's first
 *  ask takes it, every later one asks the core. */
export function takeEarlyMap(path: string): Promise<MapInfo> | undefined {
  const e = early.get(path);
  if (!e) return undefined;
  clearTimeout(e.timer);
  early.delete(path);
  return e.info;
}
