// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The letter and the digit a key says, on any keyboard (2026-12-23): the
// board's letters were read by the key's place, so on Dvorak the key marked
// T pinged; its digits by the character, which on AZERTY needs Shift. Pure.

type KeyLike = { key: string; code?: string; shiftKey?: boolean };

/** The letter: the one typed; by the key's place when it types none (Alt + T
 *  on a Mac is "†", a Cyrillic keyboard has no T). */
export function letterOf(e: KeyLike): string {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  return m ? m[1]!.toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : "";
}

/** The digit: the one typed, or, with no Shift, the one its key is marked
 *  with ("&" is AZERTY's 1). Null for any other key. */
export function digitOf(e: KeyLike): number | null {
  if (/^[0-9]$/.test(e.key)) return Number(e.key);
  const m = e.shiftKey ? null : /^(?:Digit|Numpad)([0-9])$/.exec(e.code ?? "");
  return m && e.key.length === 1 ? Number(m[1]) : null;
}
