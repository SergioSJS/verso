// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a press on a fog item means in Desenho (fogUnhit.ts). Pure: no DOM.

import { isFogItem } from "./fog";

/** What a press at `p` means where the topmost thing Excalidraw would find
 *  is a fog item: what lies under it, or "nothing"; null where no fog item
 *  is in the way. `hits`: whether an element is under the press. */
export function underFog<E extends { id: string; type: string; locked?: boolean; customData?: unknown; isDeleted?: boolean }>(els: readonly E[], hits: (e: E) => boolean): E | "nothing" | null {
  if (!els.some((e) => !e.isDeleted && isFogItem(e) && hits(e))) return null;
  const hit = els.filter((e) => !e.isDeleted && !isFogItem(e) && hits(e));
  const top = hit[hit.length - 1];
  if (!top) return "nothing";
  // A card is above whatever is drawn, and a locked thing of the person's own
  // answers as it always did; so does what is drawn over the item.
  if (top.locked || hit.some((e) => e.type === "embeddable")) return null;
  const at = els.indexOf(top);
  return els.some((e, i) => i > at && !e.isDeleted && isFogItem(e) && hits(e)) ? top : null;
}
