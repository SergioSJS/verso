// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- The phone's floating bar: what it holds, when it steps aside ----------
 * The maintainer's variant B (2026-12-07): the bar at the foot of a phone
 * floats, a pill over the page, with five marks and no words — the order of
 * the bar it replaces, Voltar out (Android's Back and the pane's ⋯ take the
 * pane's steps, screen/backStep.ts). Each mark keeps its word as its name and
 * tip. Kept free of the page so that the order and the rules are tested
 * alone (test/phonePill.test.mjs); screen/frame.ts draws them. */

import type { ScreenStrings } from "./strings";

export type BarVerb = {
  id: "files" | "search" | "new" | "commands" | "panel";
  /** The mark (icons.ts). */
  icon: string;
  /** Its word: the button's name and tip, and its word in the ⋯ sheet. */
  word: "barFiles" | "barSearch" | "barNew" | "barCommands" | "barPanel";
  /** The classes other parts find it by (swipe, edge handles, the badge, the loose window). */
  cls: string;
};

/** The bar's verbs, in their order on every size. */
export const BAR_VERBS: readonly BarVerb[] = [
  { id: "files", icon: "sidebar", word: "barFiles", cls: "bar-files" },
  { id: "search", icon: "search", word: "barSearch", cls: "bar-folder bar-search" },
  { id: "new", icon: "plus", word: "barNew", cls: "bar-folder bar-write bar-new" },
  { id: "commands", icon: "command", word: "barCommands", cls: "bar-folder bar-commands" },
  { id: "panel", icon: "panelRight", word: "barPanel", cls: "bar-right" },
];

/** The words of the bar, in its order, in `s`'s language. */
export function barWords(s: ScreenStrings): string[] {
  return BAR_VERBS.map((v) => s[v.word]);
}

/** What has the focus, as far as typing goes. */
export type Focused = { tagName: string; type?: string; readOnly?: boolean; disabled?: boolean; isContentEditable?: boolean } | null;

/** Inputs that bring no keyboard up. */
const NO_KEYS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

/** Whether the focus is where the phone's keyboard types. */
export function takesTyping(at: Focused): boolean {
  if (!at || at.disabled || at.readOnly) return false;
  if (at.isContentEditable) return true;
  const tag = at.tagName.toUpperCase();
  if (tag === "TEXTAREA") return true;
  return tag === "INPUT" && !NO_KEYS.has((at.type ?? "text").toLowerCase());
}

/** The keyboard is up (the bar steps aside: the keyboard's own bar owns the
 *  foot): on a touch screen a field that takes typing has the focus, or the
 *  screen says a keyboard covers the window's foot (iOS's measure; Android's
 *  window shrinks instead, so there only the focus tells). */
export function keyboardUp(at: Focused, touch: boolean, covered: number): boolean {
  return covered > 0 || (touch && takesTyping(at));
}

/* With the bar not always there (pillScroll.ts): when a scroll takes it
 * away and when it brings it back. */

/** Read on this far, in CSS pixels, and the bar goes. */
export const AWAY_PX = 24;
/** Scrolled back up this far, and it comes. */
export const BACK_PX = 10;
/** A page that hides less than this under its end is all but in sight: the
 *  bar stays (its own height and room). */
export const SHORT_PX = 90;

/** Where a scroller was, and where it last turned. */
export type Roll = { at: number; turn: number };

/** What a scroll to `top` (of `max` at most) says of the bar: `"away"`,
 *  `"back"`, or `null` when it says nothing yet. `roll` follows it. */
export function rolled(roll: Roll, top: number, max: number): "away" | "back" | null {
  // iOS scrolls past both ends and springs back: that is no turn.
  const at = Math.min(Math.max(top, 0), Math.max(max, 0));
  const was = roll.at;
  // The turn is the furthest point before the way it goes now.
  if ((at > was && was < roll.turn) || (at < was && was > roll.turn)) roll.turn = was;
  roll.at = at;
  if (max < SHORT_PX || at <= 0) return "back";
  if (at - roll.turn >= AWAY_PX) return "away";
  if (roll.turn - at >= BACK_PX) return "back";
  return null;
}
