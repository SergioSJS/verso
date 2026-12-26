// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an import or a drop says: the status line has it all, and a file left
// out is also a notice that stays until closed (the maintainer, 2026-12-10: a
// large PDF dropped on the tree did not come, and the line at the window's
// foot went unseen). Too large for the limit the person set, the notice opens
// that setting.

import { SERVER_FILE_MB, importSetting } from "./attachName";
import { host } from "./can";
import { ui } from "./dom";
import { imp, type ImportReport } from "./importStrings";
import { flash } from "./notify";
import { settings } from "./settings";
import { t } from "./strings";

/** How many left-out files the notice names; the status line has them all. */
const NAMED = 3;

/** `bytes`: the files were taken as bytes, into a note or a board, where the
 *  limit is fixed and a larger file goes by the tree. */
export function sayImport(r: ImportReport, bytes = false): void {
  const said = imp.summary(r);
  if (said) ui.status.textContent = said;
  if (r.skipped.length === 0) return;
  const named = r.skipped.slice(0, NAMED).map((s) => `${s.name}: ${s.reason === "too_large" ? imp.limit(r.limitMb) : imp.reason[s.reason]}.`);
  if (r.skipped.length > NAMED) named.push(imp.more(r.skipped.length - NAMED));
  const large = r.skipped.some((s) => s.reason === "too_large");
  const server = host() === "server";
  // Raising the setting helps only where the setting is what stopped it.
  const raise = large && !bytes && (!server || importSetting(settings.importMaxMb) < SERVER_FILE_MB);
  if (large && bytes && !server) named.push(imp.dropOnTree);
  if (large && server && !raise) named.push(imp.serverLimit);
  flash("warning", imp.leftOut(r.skipped.length), named.join(" "), raise ? [{ label: imp.changeLimit, act: "setting", arg: `files/${t.importMax}` }] : []);
}
