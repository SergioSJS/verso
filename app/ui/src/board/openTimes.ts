// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// When each step of a board's opening happened, for the tests and the
// measures on a real server ("Verso must be light"): the board's file
// read, its module, Excalidraw mounted, the board fitted in view, the
// scenes' grid drawn, each map's picture drawn and its hash read. Kept only
// when the window is under test (`__VERSO_TEST__`): `boardOpen`, each
// step's first time (`performance.now()`), also a performance mark
// `verso:<step>`. The app itself never reads them.

type Test = { boardOpen?: Record<string, number> };

/** The time of `step` of the board being opened, once. `load` starts a new
 *  opening. */
export function openStep(step: string): void {
  const t = (window as unknown as { __VERSO_TEST__?: Test }).__VERSO_TEST__;
  if (!t) return;
  if (step === "load") t.boardOpen = {};
  const at = (t.boardOpen ??= {});
  if (at[step] !== undefined) return;
  at[step] = performance.now();
  performance.mark(`verso:${step}`);
}
