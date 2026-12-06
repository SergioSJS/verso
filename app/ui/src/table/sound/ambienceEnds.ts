// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What becomes of a scene's ambience when its track ends (ambience.ts's
// `watchEnds`), with no DOM: a playlist goes on to its next track (or wraps
// when it loops); a track that does not loop and has ended — an effect, a
// door opening — is stopped, so the scene's button says Tocar again, *Tocar
// ao chamar* plays it again and a player who comes later is not told it is
// playing (Fable 2026-11-21 sound-web I1).

import type { Music } from "./source";
import { ended } from "./sync";

export type Playlist = { tracks: readonly string[]; loop: boolean };
export type EndStep = { key: string; to: string | null };

/** Each scene whose track ended now: its next track, or null (stop it).
 *  Only the scenes whose track this window asked for (`mine`, scene to
 *  path): another window of the game master knows none of their playlists
 *  and leaves them alone (Atlas bug hunt 2026-12-03: it stopped them). */
export function endSteps(states: ReadonlyMap<string, Music>, lists: ReadonlyMap<string, Playlist>, now: number, mine: ReadonlyMap<string, string>): EndStep[] {
  const out: EndStep[] = [];
  for (const [key, m] of states) {
    if (!m.path || mine.get(key) !== m.path || !ended(m, now)) continue;
    const list = lists.get(key);
    if (!list) {
      out.push({ key, to: null });
      continue;
    }
    const i = list.tracks.indexOf(m.path);
    out.push({ key, to: list.tracks[i + 1] ?? (list.loop ? (list.tracks[0] ?? null) : null) });
  }
  return out;
}

/** The scenes whose track ended by `then` (a few seconds ago) and that
 *  this window did not ask for (`mine`): the window that did may be gone,
 *  and nobody moves them on (review 2026-12-06). */
export function unownedEnds(states: ReadonlyMap<string, Music>, then: number, mine: ReadonlyMap<string, string>): string[] {
  const out: string[] = [];
  for (const [key, m] of states) if (m.path && mine.get(key) !== m.path && ended(m, then)) out.push(key);
  return out;
}

/** Whether a scene's ambience sounds now: played and not past its end. */
export const sounding = (m: Music | null | undefined, now: number): boolean => !!m && m.state !== "stopped" && !ended(m, now);

/** The scenes whose track this window asked for (`mine`) and whose length
 *  the table does not know: playing, not looping, no length yet. `played`
 *  is the scene this window's own player plays, which reads its length
 *  itself. Without it a playlist's next track, or an effect, played while
 *  the game master looked at another scene never ended (review 2026-12-06). */
export function lengthsWanted(states: ReadonlyMap<string, Music>, mine: ReadonlyMap<string, string>, played: string | null): { key: string; path: string }[] {
  const out: { key: string; path: string }[] = [];
  for (const [key, m] of states) {
    if (key === played || !m.path || mine.get(key) !== m.path) continue;
    if (m.state !== "playing" || m.looping || m.durationMs !== null) continue;
    out.push({ key, path: m.path });
  }
  return out;
}
