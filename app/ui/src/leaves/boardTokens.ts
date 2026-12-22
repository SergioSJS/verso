// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a board's tokens need of the window (ADR 0121 step T4): whether this
// window is the game master's (the seat the server told; outside a table,
// whoever may edit the board), the picture a note's property names,
// resolved from the note, and the write of a note's tracker by a token's
// bar — an ordinary write of the note, refused without *Edits* on it (M7),
// with the concurrency check of invariant 11: the text it was planned on
// is the text it replaces, or nothing is written.

import { may, seat, tableViewer } from "../access";
import { coMasterAt, noteAudience, noteState, tableFor } from "../campaign";
import { runsAt } from "../play/runs";
import { commands } from "../bindings";
import { afterFileChange, flushed, stopped } from "../changes";
import { fail } from "../errors";
import { allFiles, allNotes } from "../folder";
import { leavesOf } from "../layout/spaces";
import { opening } from "../opening";
import { setNoteProperty } from "../organize/frontmatter";
import { dirOf } from "../paths";
import { resolveFileByName } from "../resolve";
import { TOKEN_PROPERTY, playerEditsNote } from "../board/token";
import { baseOf, tokenFileName, tokenLink } from "../board/tokenMaker";
import type { BoardHost } from "../board/types";
import { whyNotAdded } from "../table/notAdded";

const base64 = (bytes: Uint8Array): string => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

export function boardTokens(listed: (path: string) => string, board: () => string): NonNullable<BoardHost["tokens"]> {
  const folderOf = (note: string): string => dirOf(listed(note));
  const taken = (): string[] => [...allNotes, ...allFiles];
  return {
    maker: {
      // A new image into a note the person edits: Edits alone (ADR 0113 K.6).
      allowed: (note) => may(listed(note), "edit") && may(listed(note), "attachImage"),
      name: (note, ext) => tokenFileName(folderOf(note), baseOf(note), ext, taken()),
      make: async (note, bytes, ext) => {
        const rel = listed(note);
        if (!may(rel, "edit") || !may(rel, "attachImage")) return { status: "refused" };
        // Beside the note, never over anything: a name taken is passed over, also if it was taken meanwhile.
        const used = taken();
        let file = "";
        for (let tries = 0; tries < 50 && file === ""; tries++) {
          const path = tokenFileName(dirOf(rel), baseOf(rel), ext, used);
          const r = await commands.createFile(path, base64(bytes));
          if (r.status === "ok") file = r.data;
          else if (r.error.kind === "exists") used.push(path);
          else {
            fail(r.error);
            return { status: "failed" };
          }
        }
        if (file === "") return { status: "failed" };
        allFiles.push(file);
        await afterFileChange();
        // The one property, by the ordinary property edit: over the revision read, only its lines changed.
        const linked = await setNoteProperty(rel, TOKEN_PROPERTY, {
          kind: "text",
          value: tokenLink(file),
        });
        return { status: "ok", file, linked };
      },
    },
    master: () => {
      const s = seat();
      return runsAt(board()) || (s === "own" && may(board(), "edit"));
    },
    seat: () => {
      const s = seat();
      if (tableFor(board())) return s === "master" ? "master" : coMasterAt(board()) ? "co-master" : "player";
      return s === "own" && may(board(), "edit") ? "owner" : s === "master" ? "master" : "player";
    },
    // A token's place (ADR 0121 T10): who runs the table moves any, a player
    // the tokens of a note they edit (the server asks `MoveToken`).
    movable: (note) => runsAt(board()) || (seat() === "own" && may(board(), "edit")) || may(listed(note), "edit"),
    // A note a player of the table EDITS (ADR 0121 Q12, decided 2026-11-18):
    // who edits it, as the server told the game master; a grant alone, read
    // only or an older server's, fills nothing (the gate of 2026-11-18).
    // Any other window cannot tell: no.
    playerEdits: (note) => tableViewer() === "owner" && playerEditsNote(noteState(listed(note))),
    creature: (note) => (tableViewer() === "owner" && tableFor(board()) ? !playerEditsNote(noteState(listed(note))) : undefined),
    unseen: (note) => tableViewer() === "owner" && tableFor(board()) !== undefined && noteAudience(listed(note)).kind === "hidden",
    // Only who runs a server's table (the game master, a co-game-master): the list is that table's, kept on its server.
    initiative: {
      add: async (token) => {
        const table = tableFor(board());
        if (!table || !runsAt(board())) return "refused";
        const r = await commands.tableInitiativeEdit(table.root, { kind: "add", note: null, board: board(), token });
        if (r.status === "ok") return "added";
        if (r.error.kind !== "refused") fail(r.error);
        return whyNotAdded(r.error);
      },
    },
    // The player window: only the game master of a server's table; a chosen player's view is the server's.
    playWindow: {
      can: () => tableFor(board()) !== undefined && seat() === "master",
      // Asked by an event: the lens's page (`play/lens.ts`) listens and offers the players.
      open: (at, scene) => {
        const table = tableFor(board());
        if (!table || seat() !== "master") return;
        dispatchEvent(new CustomEvent("verso:play-window", { detail: { root: table.root, board: board(), scene, at } }));
      },
    },
    resolve: (target, from) => resolveFileByName(target, listed(from)),
    write: async (path, edit) => {
      const rel = listed(path);
      if (!may(rel, "edit")) return "refused";
      const left = await flushed(leavesOf(rel));
      if (left.length > 0) {
        stopped(left);
        return "changed";
      }
      const r = await opening.readText(rel, true);
      if (r.status !== "ok") return "refused";
      const next = edit(r.data.text);
      if (next === null) return "none";
      const w = await commands.writeText(rel, next, r.data.revision);
      if (w.status === "ok") return "ok";
      return w.error.kind === "changed" ? "changed" : "refused";
    },
  };
}
