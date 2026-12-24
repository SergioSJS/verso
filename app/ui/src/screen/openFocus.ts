// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- The focus a field gets when what holds it opens ----------
 * On a keyboard (a desktop, a laptop) the field of a dialog that opens takes
 * the focus: the words typed go there at once. On a touch screen a field
 * focused by the page brings up the on-screen keyboard over half the
 * screen, which the person did not ask for — Settings, the switcher, the
 * folder just opened did it on the maintainer's phone, in the app and in the
 * browser (2026-11-08). There the field waits for the person's own tap; a
 * button or a list still takes the focus, which brings up no keyboard. */

/** A finger, not a mouse: the screen is touched and nothing hovers. */
const touch = typeof matchMedia === "function" ? matchMedia("(hover: none) and (pointer: coarse)") : null;

/** How the person last acted: a key of a real keyboard (a tablet's, a
 *  phone's on a cable or Bluetooth) or a finger. A dialog opened by a key
 *  shortcut takes the focus in its field even on a touch screen: the keys
 *  are at hand. The on-screen keyboard does not count: its letters come as
 *  "Unidentified" and its Enter and Backspace as their keys but with no
 *  `code` — a real keyboard's key has a physical place (`code`, "KeyP",
 *  "Enter"), and a shortcut holds Ctrl or ⌘, which no on-screen keyboard
 *  sends (seen on the maintainer's phone, Gboard, 2026-11-10). */
let byKey = false;
export function fromKeyboard(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "isComposing">): boolean {
  return !e.isComposing && (e.code !== "" || e.ctrlKey || e.metaKey);
}
/** Whether a line may name keys: not to who only has fingers — unless a real
 *  keyboard is what they last used. */
export const keysAtHand = (): boolean => !touch?.matches || byKey;

/** The same for the stylesheet: `fingers-only` on the page while no key is
 *  at hand. A window that has just loaded has had no press yet, and the
 *  browser takes the focus given to the board for a keyboard's: a dark frame
 *  stood around the whole map until the first tap (an iPad's browser,
 *  2026-12-23). Written only when it changes: a key costs nothing more. */
function acted(key: boolean): void {
  if (key === byKey) return;
  byKey = key;
  mark();
}
const mark = (): void => void document.documentElement.classList.toggle("fingers-only", !keysAtHand());
if (typeof addEventListener === "function" && typeof document === "object") {
  addEventListener("keydown", (e) => { if (fromKeyboard(e)) acted(true); }, true);
  addEventListener("pointerdown", () => acted(false), true);
  touch?.addEventListener("change", mark);
  mark();
}

/** Whether `el` brings up the on-screen keyboard when focused. */
export function typesText(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) {
    const noKeys = ["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"];
    return !el.readOnly && !noKeys.includes(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

/** Focus `el` because what holds it has just opened (not because the person
 *  tapped it). A field that types text is left alone on a touch screen,
 *  the dialog that holds it focused instead (no dialog: a field focused
 *  before lets its keyboard go); `select` selects the field's words where
 *  it does focus.
 *  Whether the focus was given. */
export function focusOnOpen(el: HTMLElement | null | undefined, opts: { select?: boolean; preventScroll?: boolean } = {}): boolean {
  if (!el) return false;
  if (touch?.matches && !byKey && typesText(el)) {
    // The dialog itself takes the focus, which brings up no keyboard: a
    // keyboard's Escape and Tab (a tablet's) still reach it, and the field
    // under it lets its keyboard go.
    const holder = el.closest<HTMLElement>('[role="dialog"], [role="alertdialog"], dialog, .quick');
    if (holder) {
      if (!holder.hasAttribute("tabindex")) holder.tabIndex = -1;
      holder.focus({ preventScroll: true });
    } else {
      const at = document.activeElement;
      if (at instanceof HTMLElement && at !== el && typesText(at)) at.blur();
    }
    return false;
  }
  el.focus({ preventScroll: opts.preventScroll ?? false });
  if (opts.select && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) el.select();
  return true;
}

/** `focus` once what `selector` names is drawn in `el` — a board comes in a
 *  while after its tab —, unless the person put the keyboard elsewhere
 *  meanwhile. */
export function focusOnceUp(el: HTMLElement, selector: string, focus: () => void): void {
  const at = document.activeElement;
  const up = (): boolean => {
    if (!el.querySelector(selector)) return false;
    const now = document.activeElement;
    if (now === at || now === null || now === document.body) focus();
    return true;
  };
  if (up()) return;
  const seen = new MutationObserver(() => {
    if (up() || !el.isConnected) seen.disconnect();
  });
  seen.observe(el, { childList: true, subtree: true });
}

/** Watch, from now, for the person's own key or press on `target` (the
 *  window). The function returned stops watching and says whether one came.
 *  A folder that takes a moment to open gives the search its focus at the
 *  end only if the person did nothing meanwhile: one who opened the
 *  switcher (⌘P) and typed a name while the folder was still coming in
 *  kept it, and her Enter is not sent to the search instead, which opens
 *  the tree's first file (the server suite's share-board spec in WebKit,
 *  2026-11-19: the board never opened, Livre.md did). */
export function watchPerson(target: EventTarget = globalThis): () => boolean {
  let acted = false;
  const mark = (): void => {
    acted = true;
  };
  // As an object: Node's EventTarget (the unit test) matches a removal by a
  // bare `true` with no listener.
  const capture = { capture: true };
  target.addEventListener("keydown", mark, capture);
  target.addEventListener("pointerdown", mark, capture);
  return () => {
    target.removeEventListener("keydown", mark, capture);
    target.removeEventListener("pointerdown", mark, capture);
    return acted;
  };
}
