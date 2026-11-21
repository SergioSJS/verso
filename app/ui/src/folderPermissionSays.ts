// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a window says while the folder it opens waits on macOS's permission,
// or after macOS refused it (ADR 0051, as built 2026-11-20; the
// maintainer's D1 of 2026-11-19): the window showed nothing while the
// system's prompt was up. Words only, so a test reads them.

import type { FolderPermission } from "./bindings";
import { t } from "./strings";

export type PermissionSaid = {
  /** The status bar's line. */
  status: string;
  title: string;
  body: string;
  /** Said where the folder would be: the window has none yet. */
  inPlace: boolean;
  /** A refusal: said as a toast too, which stays seen when a folder opens
   *  empty and takes the window's place. */
  refused: boolean;
};

/** What the window `me` says of the host's word; null when it is about
 *  another window (every window hears it). */
export function permissionSays(e: FolderPermission, me: string, haveFolder: boolean): PermissionSaid | null {
  if (e.window !== me) return null;
  if (e.state === "waiting") {
    return { status: t.folderWaitTitle, title: t.folderWaitTitle, body: t.folderWaitBody, inPlace: !haveFolder, refused: false };
  }
  return { status: t.folderRefusedTitle, title: t.folderRefusedTitle, body: t.folderRefusedBody, inPlace: !haveFolder, refused: true };
}

/** How long after a refusal the failed opening it ended is taken as that
 *  refusal, said already, not a fault of its own. */
export const REFUSAL_HOLDS_MS = 10_000;
export function refusalHolds(refusedAt: number | null, now: number): boolean {
  return refusedAt !== null && now - refusedAt >= 0 && now - refusedAt < REFUSAL_HOLDS_MS;
}

/** A refusal said, taken by the one failed opening it ended and by no other
 *  (Fable 2026-11-21 sound-web M5): any other failure in the next ten
 *  seconds says its own words; a folder shown forgets it. */
export class Refusal {
  private at: number | null = null;
  said(now: number): void {
    this.at = now;
  }
  /** Whether a failed opening now is the refusal said (once). */
  take(now: number): boolean {
    const holds = refusalHolds(this.at, now);
    this.at = null;
    return holds;
  }
  clear(): void {
    this.at = null;
  }
}
