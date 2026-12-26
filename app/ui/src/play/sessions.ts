// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sessions (ADR 0110 item 10, S1 = a). *Abrir sessão* makes the note
// `Sessões/Sessão N — <date>.md` in the table's folder — from the campaign
// bundle's session template when the folder has one (ADR 0098) — and the
// server marks the table's log from that moment (`table_session_open`; the
// number is the server's). *Encerrar sessão* closes it and the server hands
// back the session's rolls and messages; the window offers them as a recap,
// which the game master edits before it is written at the end of the note
// (invariant 8: nothing is written without his yes; invariant 11: over the
// revision that was read, or through the note's room).

import { roomSide } from "../collab";
import { afterFileChange } from "../changes";
import { commands, type TableEntry as Wire, type TableRecap } from "../bindings";
import { promptText } from "../dialog";
import { ui } from "../dom";
import { fail } from "../errors";
import { liveHolder } from "../layout/spaces";
import { opening } from "../opening";
import { drawWords } from "../oracle/room";
import { appendLines, writeLive } from "../roomWrites";
import { LOCALE } from "../strings";
import { lineFor } from "../table/addToNote";
import { entryOfServer } from "../table/model";
import { fillTemplate } from "../templateFill";
import { ps } from "./strings";
import { sessionName, templatePlaces, today } from "./words";

async function templateText(root: string, title: string): Promise<string> {
  for (const p of templatePlaces(root)) {
    const r = await opening.readNote(p);
    if (r.status === "ok") return fillTemplate(r.data.text, title, new Date(), LOCALE);
  }
  return `# ${title}\n\n`;
}

/** Open the next session of the table at `root`: its note made, the log
 *  marked. The number asked of the server's last session. */
export async function openSession(root: string): Promise<boolean> {
  const d = await commands.tableDashboard(root);
  if (d.status !== "ok") return fail(d.error), false;
  const n = (d.data.last?.n ?? 0) + 1;
  const title = ps.sessionName(n, today());
  const made = await commands.createNote(sessionName(root, n, today()), await templateText(root, title));
  if (made.status !== "ok") return fail(made.error), false;
  await afterFileChange();
  const r = await commands.tableSessionOpen(root, made.data.path);
  if (r.status !== "ok") return fail(r.error), false;
  ui.status.textContent = ps.sessionOpened(r.data.n);
  return true;
}

/** The recap of a closed session as lines of Markdown for its note. Pure. */
export function recapText(recap: TableRecap, you: string, target: string): string {
  const lines = recap.entries
    .map((w: Wire) => entryOfServer(w, you, drawWords))
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .map((e) => lineFor(e, target));
  const body = lines.length > 0 ? lines : [ps.recapEmpty];
  return [`## ${ps.recapHeading}`, "", ...body, ...(recap.more ? ["", ps.recapMore] : [])].join("\n");
}

/** Close the session of the table at `root`; offer the recap, edited, to its note. */
export async function closeSession(root: string, you: string): Promise<boolean> {
  const r = await commands.tableSessionClose(root);
  if (r.status !== "ok") return fail(r.error), false;
  const recap = r.data;
  ui.status.textContent = ps.recapClosed(recap.session.n);
  const target = recap.session.path;
  if (!target) return true;
  const edited = await promptText(ps.recapTitle(recap.session.n), recapText(recap, you, target), true, { yes: ps.recapWrite, no: ps.recapSkip });
  if (edited === null || edited.trim() === "") return true;
  const lines = edited.replace(/\r\n/g, "\n").split("\n");
  const live = await writeLive(target, liveHolder(target), (was) => appendLines(was, ["", ...lines]), roomSide);
  if (live !== "room" && live !== "same") {
    const existing = await opening.readNote(target);
    if (existing.status !== "ok") return fail(existing.error), false;
    const w = await commands.writeNote(target, appendLines(existing.data.text, ["", ...lines]), existing.data.revision);
    if (w.status !== "ok") return fail(w.error), false;
    await afterFileChange();
  }
  ui.status.textContent = ps.recapWritten;
  return true;
}
