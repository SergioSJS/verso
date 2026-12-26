// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The open files after an access changed (ADR 0113). The word that comes says
// that *some* file's access changed, to everyone in the folder: a note
// revealed, a person who joined the table. Every open file was read again for
// it, so each note the game master revealed took everyone's board off the
// screen for up to a second, with the token they had picked, what could be
// undone and the seat in its room (the play test of 2026-12-22). A file is
// read again only when what the person may do with it changed; the others go
// on as they are, their links and embeds looked up again. No DOM here, so
// that a test can ask every case.

/** An open tab, as this module sees it. */
export type OpenFile = {
  /** Empty for a tab that holds no file (or one no longer shared). */
  path: string;
  /** Typed in and not saved: left alone, as its save is what meets the change. */
  dirty: boolean;
  /** Its last read failed: the new access may be what it lacked. */
  failed: boolean;
  /** Drawn as a file the person only reads. */
  reads(): boolean;
  /** Read again, whole. */
  load(): void;
  /** What its links and embeds point at, looked up again. */
  relink(): void;
};

export type Answers = {
  /** Who the person is at the folder (the seat and the role). */
  who(): string;
  /** Resolves when the server's new word on `path` is in: false when none came. */
  told(path: string): Promise<boolean>;
  mayEdit(path: string): boolean;
};

export class AccessFollow {
  private who: string | null = null;
  constructor(private readonly answers: Answers) {}

  /** An access changed somewhere in the folder. */
  changed(files: readonly OpenFile[]): void {
    const who = this.answers.who();
    // Another person to the folder (a player made co-GM, the first answer of
    // all): the text itself may be another, as the parts kept from a player
    // are not in what they are sent.
    const other = who !== this.who;
    this.who = who;
    for (const f of files) {
      if (f.path === "" || f.dirty) continue;
      if (other || f.failed) f.load();
      else void this.follow(f, f.path);
    }
  }

  private async follow(f: OpenFile, path: string): Promise<void> {
    const heard = await this.answers.told(path);
    if (f.path !== path || f.dirty) return;
    // No word of it: it may be gone for them, and its own read says so.
    if (!heard || f.reads() === this.answers.mayEdit(path)) return f.load();
    f.relink();
  }
}
