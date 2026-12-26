// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A server updated under an open page, the contract as it was (the play
// test of 2026-12-22): the page goes on, but the pieces it has not loaded
// yet are the old build's, and the server no longer has them. A board opened
// for the first time then said "Opening the board…" for good. Now the window
// says the server was updated, with a button that reloads it when it suits
// the person; and a piece that is missing reloads it by itself, once what is
// open is saved: what was asked for can come no other way. A contract that
// changed is said the same way to a page in use (`bridge.ts`): it holds what
// was typed while the server was away.

/** What the window does of it, once it is up (web.ts). */
export type Teller = {
  /** The server is on another build than the page. */
  say: (commit: string) => void;
  /** It is on the page's own again. */
  unsay: () => void;
  /** Save what is open and reload; said when it cannot. */
  reload: () => void;
};

/** The commit of the server that served this page: its first hello's. */
let served: string | null = null;
/** The build the server is on now, when it is another. */
let other: string | null = null;
/** A piece did not come before the new server said hello. */
let missed = false;
let teller: Teller | null = null;

/** The server's hello named its commit; `another`, that it is not the build
 *  this page came from, even at its first hello (a page opened from the
 *  device's copy, with the server away). */
export function helloOf(commit: unknown, another = false): void {
  if (typeof commit !== "string" || commit === "") return;
  served ??= another ? "" : commit;
  const now = commit === served ? null : commit;
  // The same server back: what did not come was the network's.
  const reload = missed && now !== null;
  missed = false;
  if (now !== other) {
    other = now;
    if (now === null) teller?.unsay();
    else if (!reload) teller?.say(now);
  }
  if (reload) teller?.reload();
}

/** Whether `e` is a piece of the page that could not be loaded, in the
 *  words of the three engines. */
export function isMissingPiece(e: unknown): boolean {
  const said = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return /dynamically imported module|importing a module script failed/i.test(said);
}

/** A piece of the page did not come. */
export function pieceMissing(): void {
  if (other !== null) teller?.reload();
  else missed = true;
}

/** The window is up: told from here on, and every piece that fails heard —
 *  one nobody waited for, and one its pane says itself
 *  (`verso:piece-missing`, leaves/boardMissing.ts). */
export function tellStale(t: Teller): void {
  teller = t;
  // What a page before this one said is done: this one is the server's own.
  if (other === null) t.unsay();
  else t.say(other);
  addEventListener("unhandledrejection", (e) => {
    if (isMissingPiece((e as PromiseRejectionEvent).reason)) pieceMissing();
  });
  addEventListener("verso:piece-missing", pieceMissing);
}
