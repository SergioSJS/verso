// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** What Android's Back does, in its order (screen/back.ts), kept free of
 *  the page so that the order is tested alone (test/phonePill.test.mjs). */
export type BackState = {
  /** The Escape sent where the person is was taken, or a layer closed with it. */
  closed: boolean;
  /** A dialog or a menu is still open (one that does not close on Escape). */
  layer: boolean;
  /** A drawer of a phone is out (the file list, the right panel). */
  drawer: boolean;
  /** The focused pane has a step to go back to. */
  history: boolean;
};

/** Back's step: whatever closed on Escape; else a layer that stays keeps the
 *  app; else the drawer closes; else the focused pane steps back (the
 *  bottom bar's Voltar left it, 2026-12-07); only then Android's own Back,
 *  which leaves the app. */
export type BackStep = "closed" | "stay" | "drawer" | "history" | "leave";

export function backStep(s: BackState): BackStep {
  if (s.closed) return "closed";
  if (s.layer) return "stay";
  if (s.drawer) return "drawer";
  if (s.history) return "history";
  return "leave";
}
