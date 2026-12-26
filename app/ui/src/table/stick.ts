// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whether the table's log follows its end (ADR 0107). Pure: the panel measures, this decides.

/** Distance from the end (px) still counted as "at the bottom". */
export const NEAR_END = 24;

/** The scroll position is at (or within a small threshold of) the end of the log. */
export function atEnd(m: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return m.scrollHeight - m.scrollTop - m.clientHeight < NEAR_END;
}

/** Whether the log still follows its end after a scroll event. Only the person going up lets go of it: the event
 *  comes a frame after the log was put at its end, and what was drawn above it meanwhile (the initiative, the
 *  composer growing) had left the end lower: the log stopped following by itself, and a table that came back after
 *  a dropped connection stood at its old messages, all "new" (the iPad at a table, 2026-12-23). */
export function stillStuck(was: boolean, lastTop: number, m: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
  return atEnd(m) || (was && m.scrollTop >= lastTop - 1);
}

/** Whether the log goes back to its end after a scroll event: it followed the end, and what was drawn above it left
 *  it short of there. Never where the person went up, however little: a slow drag was undone at each frame. */
export function putBack(was: boolean, lastTop: number, m: { scrollTop: number }): boolean {
  return was && m.scrollTop >= lastTop;
}

/** After the log was drawn again: follow the end, or leave the person where they are and count what is new.
 *  `mine`: an entry of this window was added (the person just sent it, so they see it whatever they scrolled to).
 *  `empty`: the log had nothing until now: no one was reading above, and nothing of it is news. */
export function afterDraw(s: { stuck: boolean; mine: boolean; empty?: boolean; fresh: number; unseen: number }): { follow: boolean; unseen: number } {
  if (s.stuck || s.mine || s.empty) return { follow: true, unseen: 0 };
  return { follow: false, unseen: s.unseen + s.fresh };
}

/** Split the entries not seen before into those newer than the newest already known (news) and older ones
 *  (history loaded above: neither followed nor counted). With nothing known yet, all are news. */
export function splitFresh<T extends { id: string; at: number }>(entries: readonly T[], known: Set<string>, newest: number | null): { news: T[]; older: T[] } {
  const news: T[] = [];
  const older: T[] = [];
  for (const e of entries) {
    if (known.has(e.id)) continue;
    if (newest !== null && e.at < newest) older.push(e);
    else news.push(e);
  }
  return { news, older };
}

/** The scroll position that keeps what the person reads in place after entries were added above it. */
export function anchorTop(oldHeight: number, oldTop: number, newHeight: number): number {
  return Math.max(0, newHeight - (oldHeight - oldTop));
}
