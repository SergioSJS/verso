// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** Whether this page is *See as player* (or the player window), as
 *  `play/lensPage.ts` marks it: only for looking. The server refuses
 *  whatever it would write or say (`crates/verso-server/src/lens.rs`); asked
 *  here so that the window does not offer, nor send, what is refused. */
export const lensOn = (): boolean => typeof document !== "undefined" && document.documentElement?.dataset?.["visitor"] === "lens";

let account = "";

/** The page's word of whose eyes these are (`play/lensPage.ts`): only noted
 *  here, as the page comes before the window — whose modules it must not
 *  load, nor the bridge they speak through — is there. */
export function looksAs(id: string): void {
  account = id;
}

/** The account this page looks as; empty in any other window. */
export const lensAccount = (): string => account;
