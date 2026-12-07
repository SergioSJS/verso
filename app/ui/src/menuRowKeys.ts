// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A menu row's keys, shown at its right end (menu.ts, css/chrome.css
// `.menu-keys`): the row carries them itself, as `menuDanger.ts` marks a
// row that destroys. No imports, so whoever builds rows marks them freely.

const KEYS = new WeakMap<readonly unknown[], string>();

/** `row`, shown with `combo` (as `Mod-Shift-m`) at its end; none, as it was. */
export function keyed<T extends readonly unknown[]>(row: T, combo: string): T {
  if (combo) KEYS.set(row, combo);
  return row;
}

/** The keys `row` was marked with by `keyed`, or "". */
export function keysOf(row: readonly unknown[]): string {
  return KEYS.get(row) ?? "";
}
