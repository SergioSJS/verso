// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Focus mode (the maintainer's decision of 2026-11-20 on the space audit,
// item 7; Figma's ⌘\, Obsidian's hidden bars): asked for, never the
// default. The ribbon, the file list, the workspaces' and the tabs' bars
// and the status bar leave (css/chrome.css); the work keeps its own header
// row. Three ways back, all visible: the same keys (⌘⇧F, which neither
// Verso nor Excalidraw takes), a small button in the window's corner, and
// the palette's command. Said when it comes and when it goes, and kept for
// the folder's window, as its tabs are.

import { paintToggles } from "./chrome";
import { h, ui } from "./dom";
import { currentFolder } from "./folder";
import { icon } from "./icons";
import { keyOf, withKeys } from "./keys";
import { prettyKeys } from "./keyNames";
import { flash } from "./notify";
import { refreshFrame } from "./frame";
import { t } from "./strings";

const KEY = (): string => `verso.focusMode:${currentFolder}`;
let button: HTMLButtonElement | null = null;

export function focusModeOn(): boolean {
  return document.documentElement.classList.contains("focus-mode");
}

function paint(on: boolean): void {
  document.documentElement.classList.toggle("focus-mode", on);
  if (on) document.body.classList.remove("side-open");
  if (!button) {
    button = h("button", "focus-exit");
    button.type = "button";
    button.append(icon("sidebar"));
    button.addEventListener("click", () => setFocusMode(false));
    document.body.append(button);
  }
  const label = withKeys(t.focusModeExit, keyOf("focus-mode"));
  button.title = label;
  button.setAttribute("aria-label", label);
  button.hidden = !on;
  paintToggles();
  refreshFrame();
  // The failure line (screen/frame.ts) shows in focus mode: an old one, never seen on a desktop, is not raised.
  dispatchEvent(new CustomEvent("verso:focus-mode", { detail: on }));
}

/** Focus mode on or off, said in a toast, kept for the folder's window. */
export function setFocusMode(on: boolean): void {
  if (on === focusModeOn()) return;
  paint(on);
  try {
    if (on) localStorage.setItem(KEY(), "1");
    else localStorage.removeItem(KEY());
  } catch {
    // No storage: for as long as this page lives.
  }
  // The keys inside the sentence, never its first word in brackets (M11 of
  // the real-app test of 2026-11-21).
  const keys = keyOf("focus-mode");
  if (on) flash("info", t.focusModeOnTitle, keys ? t.focusModeOnSay.replace("{keys}", prettyKeys(keys)) : t.focusModeOnSayNoKeys);
  else ui.status.textContent = t.focusModeOff;
  // The keyboard stays where the person was, or goes to the way back.
  if (on && (document.activeElement === document.body || document.activeElement?.closest(".ribbon, .side, .tabs, .status-bar"))) button?.focus();
}

export function toggleFocusMode(): void {
  setFocusMode(!focusModeOn());
}

/** At start, and for each folder the window opens: its own choice. */
export function installFocusMode(): void {
  const follow = (): void => {
    let kept = false;
    try {
      kept = localStorage.getItem(KEY()) === "1";
    } catch {
      // No storage: off.
    }
    if (kept !== focusModeOn()) paint(kept);
  };
  follow();
  addEventListener("verso:folder-shown", follow);
}
