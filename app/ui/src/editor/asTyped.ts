// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What is typed stays as typed, in a browser (2026-12-22). With the Mac's
// *Use smart quotes and dashes* on, Safari replaces what was typed with the
// next key: `"porta"` read `“porta"`, and `---`, a note's properties or a
// rule, read `—`. It asks the page first (`insertReplacementText`), as it
// does for a word the person picks from the spelling menu, which goes on.
// The app needs none of this: its web view has the substitution off until
// the person turns it on (`src-tauri/src/as_typed.rs`), and then it is theirs.

import { isTauri } from "@tauri-apps/api/core";
import { EditorView } from "@codemirror/view";

/** Whether `text`, put in the place of what was typed, is a quote or a dash the system prefers. */
export const isPrettier = (text: string): boolean => /^[“”‘’«»„‚–—]$/u.test(text);

export const asTyped = EditorView.domEventHandlers({
  beforeinput: (e) => {
    if (isTauri() || e.inputType !== "insertReplacementText") return false;
    if (!isPrettier(e.dataTransfer?.getData("text/plain") ?? e.data ?? "")) return false;
    e.preventDefault();
    return true;
  },
});
