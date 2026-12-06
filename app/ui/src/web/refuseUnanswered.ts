// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The browser window's connection closed (web/bridge.ts): what was asked
// and not answered may or may not have happened, so it is refused as
// unavailable and never sent again (a write twice is worse). A request
// still waiting to be sent goes with its refusal: told "offline", the
// person asks again, and the first one must not land as well once the
// connection is back (a chat line or a roll twice, a note made after
// "failed"). A request for a folder kept on this device waits on, to be
// answered from the copy: it has not happened anywhere.

type Rejecting = { reject: (e: unknown) => void };

/** Refuses with `error` what is pending, except what waits for the kept
 *  copy (`keptHere`), and takes the refused out of `waiting`. */
export function refuseUnanswered<P extends Rejecting>(
  pending: Map<number, P>,
  waiting: { id: number }[],
  keptHere: boolean,
  error: unknown,
): void {
  const unsent = new Set(keptHere ? waiting.map((q) => q.id) : []);
  for (const [id, p] of pending) {
    if (unsent.has(id)) continue;
    pending.delete(id);
    p.reject(error);
  }
  for (let i = waiting.length - 1; i >= 0; i--) {
    const q = waiting[i];
    if (q && !unsent.has(q.id)) waiting.splice(i, 1);
  }
}
