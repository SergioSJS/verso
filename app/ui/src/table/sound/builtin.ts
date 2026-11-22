// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Verso's own sounds (ADR 0124 item 11, the built-in pack approved by the
// maintainer on 2026-11-21, four more on 2026-11-22): 58 CC0 recordings the game master picks as a
// scene's sound or a source's, beside the folder's own files. Ambiences
// loop, effects play once. They ship as the window's static files
// (`app/ui/sounds/`, copied to `dist/sounds/` by the build), fetched only
// when one plays — never inside the code, never kept offline by the
// service worker. Their authors, pages and licence:
// docs/reference/built-in-sounds.md and Settings › Credits.
//
// A record names one as `verso:sound/<id>` (no extension: never a file of
// the folder, which a track's name must end with); the server lets only
// the ids of this list through (`table_sound_builtin.rs`).

import { fromRoot } from "../../version";
import { isAudio, trackName } from "./scene";
import list from "./builtinSounds.json";

export type BuiltinKind = "ambience" | "effect";
export type BuiltinSound = { id: string; kind: BuiltinKind; loop: boolean; pt: string; en: string; by: string; page: string };

/** Every built-in sound: the ambiences first, then the effects. */
export const BUILTIN_SOUNDS: readonly BuiltinSound[] = list as BuiltinSound[];

/** What a record's `src` starts with when it names a built-in sound. */
export const BUILTIN_PREFIX = "verso:sound/";

const byId = new Map(BUILTIN_SOUNDS.map((s) => [s.id, s]));

/** What a picker offers (Fable 2026-11-21 sound-web M2): a scene's sound
 *  every one of them; a sound source, which loops whatever it plays, only
 *  the ambiences that loop — a single wave or thunderclap repeated is not
 *  one (the effects are left out for the same reason). */
export function builtinsFor(source: boolean): readonly BuiltinSound[] {
  return source ? BUILTIN_SOUNDS.filter((s) => s.kind === "ambience" && s.loop) : BUILTIN_SOUNDS;
}

/** The `src` that names the built-in sound `id`. */
export function builtinSrc(id: string): string {
  return `${BUILTIN_PREFIX}${id}`;
}

/** The built-in sound a `src` names, or null (a file, or no sound of the list). */
export function builtinOf(src: string): BuiltinSound | null {
  return src.startsWith(BUILTIN_PREFIX) ? (byId.get(src.slice(BUILTIN_PREFIX.length)) ?? null) : null;
}

/** Whether `src` names one of Verso's own sounds. */
export function isBuiltin(src: string): boolean {
  return builtinOf(src) !== null;
}

/** Where this window fetches a built-in sound from: its own files, by the
 *  site's root (the desktop app's and the web server's alike). */
export function builtinUrl(src: string): string | null {
  const s = builtinOf(src);
  return s ? fromRoot(`sounds/${s.id}.mp3`) : null;
}

/** A built-in sound's name in the interface's language (`pt…` or else English). */
export function builtinName(s: BuiltinSound, lang: string): string {
  return lang.toLowerCase().startsWith("pt") ? s.pt : s.en;
}

/** What a sound's `src` is called: a built-in sound's name, else the file's. */
export function soundLabel(src: string, lang: string): string {
  const s = builtinOf(src);
  return s ? builtinName(s, lang) : trackName(src);
}

/** Whether `src` names something that plays as one track: a sound file of
 *  the folder, or one of Verso's own (not a note, a playlist). */
export function isTrack(src: string): boolean {
  return isAudio(src) || isBuiltin(src);
}
