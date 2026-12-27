// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- The bottom bar that is not always there (ADR 0076 item 6) ----------
 * With *Bottom bar always shown* off, the phone's bar leaves the text to the
 * reader and is one small movement away, as Obsidian's is (the maintainer,
 * 2026-12-26): it goes as the page is read on, and comes back when the page
 * is scrolled back up a little, or with a tap on it. Off is not "never".
 *
 * Only what a finger (or a wheel) scrolls counts, and its glide after the
 * lift: a note opened where it was left, a jump to a heading, a line written
 * by someone else and a screen reader's own scroll leave the bar as it is.
 * A view that does not scroll (the graph, a map) keeps it. The rule itself
 * is pill.ts's `rolled`. */

import { narrow } from "../chrome";
import { layout } from "../layout/spaces";
import { settings } from "../settings";
import { type Roll, rolled } from "./pill";

/** A touch this short and this still is a tap. */
const TAP_MS = 350;
const TAP_PX = 10;
/** A glide goes on while its scrolls come closer together than this. */
const GLIDE_MS = 400;
/** What a tap acts on: it does its own thing, and says nothing of the bar. */
const ACTS = "a[href], button, input, select, textarea, summary, label, audio, video, iframe, [role='button'], [role='link'], [role='tab'], [role='checkbox'], [role='switch'], [role='menuitem']";

/** The bar aside or there; the drawing is css/pill.css's. */
export function barAway(away: boolean): void {
  const root = document.documentElement;
  // Never from under the keyboard's focus.
  if (away && document.querySelector(".bottom-bar :focus-visible")) return;
  if (root.classList.contains("bar-away") !== away) root.classList.toggle("bar-away", away);
}

export function installPillScroll(): void {
  const page = document.querySelector<HTMLElement>("#panes");
  if (!page) return;
  const rolls = new WeakMap<Element, Roll>();
  let held = false;
  let until = 0;
  let tap: { x: number; y: number; t: number } | null = null;
  const auto = (): boolean => narrow.matches && !settings.phoneBottomBar;

  page.addEventListener("touchstart", (e) => {
    held = true;
    const at = e.touches.length === 1 ? e.touches[0] : undefined;
    tap = at ? { x: at.clientX, y: at.clientY, t: e.timeStamp } : null;
  }, { passive: true });
  page.addEventListener("touchmove", (e) => {
    const at = e.touches[0];
    if (tap && at && Math.hypot(at.clientX - tap.x, at.clientY - tap.y) > TAP_PX) tap = null;
  }, { passive: true });
  const lifted = (e: TouchEvent): void => {
    if (e.touches.length > 0) return;
    held = false;
    until = e.timeStamp + GLIDE_MS;
    const was = tap;
    tap = null;
    if (e.type !== "touchend" || !was || e.timeStamp - was.t > TAP_MS || !auto()) return;
    if (e.target instanceof Element && !e.target.closest(ACTS)) barAway(false);
  };
  // On the document: a touch whose element left the page meanwhile ends there.
  document.addEventListener("touchend", lifted, { passive: true, capture: true });
  document.addEventListener("touchcancel", lifted, { passive: true, capture: true });
  page.addEventListener("wheel", (e) => (until = e.timeStamp + GLIDE_MS), { passive: true });

  // `scroll` does not bubble: caught on its way down.
  page.addEventListener("scroll", (e) => {
    const el = e.target;
    if (!(el instanceof Element) || !auto()) return;
    const top = el.scrollTop;
    const roll = rolls.get(el);
    const byHand = held || e.timeStamp <= until;
    if (!roll || !byHand) {
      rolls.set(el, { at: top, turn: top });
      return;
    }
    if (!held) until = e.timeStamp + GLIDE_MS;
    // A sideways scroll of a table or a code block.
    if (top === roll.at) return;
    const says = rolled(roll, top, el.scrollHeight - el.clientHeight);
    if (says) barAway(says === "away");
  }, { passive: true, capture: true });

  // Another tab, or another note in this one: the bar is there to begin
  // with. (The event also says that a pane was touched: that is no news.)
  let front = "";
  document.addEventListener("verso:nav", () => {
    const leaf = layout().activeLeaf;
    const now = leaf ? `${leaf.kind} ${leaf.path}` : "";
    if (now !== front) barAway(false);
    front = now;
  });
}
