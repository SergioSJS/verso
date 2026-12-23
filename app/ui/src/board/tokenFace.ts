// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A new token's public face, read from its note (ADR 0121 Q12). A token of
// a note a player of the table edits (a player character's sheet) is made
// with the note's name as its public name (decided 2026-11-18) and, chosen
// in the code with it (the gate of 2026-11-18: Ana saw Bia's token as "B"
// though `Bia token.png` was in her own tree), the note's `token-image`
// picture as its public picture: a player who does not see the note is
// served only the public face, never the note's own picture, so without it
// she sees the initials. The picture file keeps its own access (`may()`).
// A note no player edits gets neither; the game master clears either in
// Ajustes do token, and nothing fills it again.

import { type Token, newToken, notePicture } from "./token";
import { type BoardHost } from "./types";

/** The token made of `note`, its public face filled as above. */
export async function newTokenFor(host: Pick<BoardHost, "fileText" | "exists" | "tokens">, note: string): Promise<Token> {
  const t = newToken(note, host.tokens?.playerEdits);
  if (t.name === undefined) return t;
  const path = await faceOf(host, note);
  return path ? { ...t, image: path } : t;
}

/** The picture `note` names for its token (`token-image`), a file of the folder. */
export async function faceOf(host: Pick<BoardHost, "fileText" | "exists" | "tokens">, note: string): Promise<string | null> {
  const text = await host.fileText(note).catch(() => null);
  const target = text ? notePicture(text) : null;
  if (!target) return null;
  const path = host.tokens?.resolve(target, note) ?? (host.exists(target) ? target : null);
  return path && host.exists(path) ? path : null;
}
