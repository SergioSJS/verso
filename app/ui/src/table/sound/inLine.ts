// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// This window's own changes of what plays, one after the other. The server
// takes a change only over the state it was made on, so that two of the game
// master's windows never undo each other unseen; five quick steps of the
// volume's slider were five changes of one state, four of them refused
// (2026-12-23). Pure.

/** Sends changes in turn, each over the answer to the one before. */
export class InLine {
  private last: Promise<unknown> = Promise.resolve();
  private newest = 0;

  /** `send` when its turn comes. With `latest` (a volume) one still waiting
   *  when a newer comes is let go of: null, as nothing was refused. */
  run<T>(latest: boolean, send: () => Promise<T | null>): Promise<T | null> {
    const turn = latest ? ++this.newest : 0;
    const mine = this.last.then(() => (latest && turn !== this.newest ? null : send()));
    this.last = mine.catch(() => undefined);
    return mine;
  }
}
