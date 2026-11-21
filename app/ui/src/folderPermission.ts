// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The host's word on a folder being opened (event `folder-permission`): its
// first read waits on macOS's privacy prompt, or macOS refused it. Said in
// the status bar and, in a window with no folder yet, where the folder would
// be; a refusal also as a toast that says where the permission is given.
// The words: folderPermissionSays.ts.

import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { FolderPermission } from "./bindings";
import { h, ui } from "./dom";
import { currentFolder } from "./folder";
import { Refusal, permissionSays } from "./folderPermissionSays";
import { flash } from "./notify";
import { page } from "./settings";

let shown: HTMLElement | null = null;
let waiting = false;
const refused = new Refusal();

function show(e: FolderPermission): void {
  const said = permissionSays(e, getCurrentWindow().label, currentFolder !== "");
  if (!said) return;
  ui.status.textContent = said.status;
  waiting = !said.refused;
  if (said.refused) {
    refused.said(Date.now());
    flash("error", said.title, said.body);
  }
  if (!said.inPlace) return;
  page?.classList.add("empty");
  const box = h("div", "table-closed-state folder-permission-state");
  box.setAttribute("role", "status");
  box.append(h("h1", "", said.title), h("p", "", said.body));
  ui.panes.replaceChildren(box);
  shown = box;
}

/** The opening answered: a wait said is over (a refusal stays, until a
 *  folder is shown). */
export function openingAnswered(): void {
  if (!waiting) return;
  waiting = false;
  shown?.remove();
  shown = null;
}

/** Whether a failed opening is the refusal said just now (once). */
export function refusedJustNow(): boolean {
  return refused.take(Date.now());
}

let hearing = false;
export function hearFolderPermission(): void {
  if (hearing) return;
  hearing = true;
  void listen<FolderPermission>("folder-permission", (e) => show(e.payload));
  addEventListener("verso:folder-shown", () => {
    refused.clear();
    waiting = false;
    shown?.remove();
    shown = null;
  });
}
