// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The import itself (ADR 0121 item 7, step T9): a folder named after the
// map, the picture written out as a file in it (never base64 in the board,
// ADR 0063) and the board beside it. At a table the folder is made hidden
// from the players through the one access model (ADR 0113) **before the
// picture is written**: a new file takes its folder's access, so the picture
// is born hidden and never reaches a player's device before the game master
// shows it (ADR 0121 Status item 14, N-I8). If the folder cannot be hidden
// nothing is written: it fails closed. The commands are passed in so that
// the order is tested.

import { fitName } from "../attachName";
import type { ContractError } from "../bindings";
import { placeFile } from "../placeFile";
import { uvttBoard } from "./board";
import { freshIds, importTag } from "../board/freshIds";
import type { Uvtt } from "./read";
import type { Scale } from "../watabou/scenes";

type Res<T> = { status: "ok"; data: T } | { status: "error"; error: ContractError };

/** What the import asks of the folder, as the contract's commands. */
export type Ops = {
  createFolder: (path: string) => Promise<Res<string>>;
  /** The folder's access set to *Does not see* for the whole table. */
  hide: (folder: string) => Promise<Res<unknown>>;
  createFile: (path: string, base64: string) => Promise<Res<string>>;
  boardText: (json: string) => Promise<Res<string>>;
  hash: (base64: string) => Promise<string | null>;
  /** A text as base64, for the board's file. */
  encode: (text: string) => string;
};

export type Made = { folder: string; board: string; picture: string; hidden: boolean } | { failed: ContractError | null; hiding?: boolean } | { exists: true };

/** The folder's name for a map: its file's name made fit, then "Name 2"… . */
export function folderName(fileName: string, fallback: string, parent = "", taken: ReadonlySet<string> = new Set()): string {
  const stem = fileName.replace(/\.(dd2vtt|uvtt|df2vtt)$/i, "");
  const base = fitName(stem) || fallback;
  const at = (n: string): string => `${parent ? `${parent}/` : ""}${n}`.toLowerCase();
  let name = base;
  for (let i = 2; taken.has(at(name)) || taken.has(`${at(name)}.md`) || taken.has(`${at(name)}.canvas`); i++) name = `${base} ${i}`;
  return name;
}

/** Import `u` into a new folder `name` inside `parent` (`""`: the root).
 *  `hide`: make the folder hidden from the table's players first. `scale`:
 *  what a square is worth (the dialog's *Cada quadrado vale*). */
export async function importUvtt(u: Uvtt, parent: string, name: string, taken: Set<string>, hide: boolean, ops: Ops, lang: string, scale?: Scale): Promise<Made> {
  const folder = `${parent ? `${parent}/` : ""}${name}`;
  if (taken.has(folder.toLowerCase())) return { exists: true };
  const made = await ops.createFolder(folder);
  if (made.status !== "ok") return made.error.kind === "exists" ? { exists: true } : { failed: made.error };
  const dir = made.data;
  // First, before any file: whoever the folder's table has as a player sees
  // nothing in it until the game master shows it.

  if (hide) {
    const hidden = await ops.hide(dir);
    if (hidden.status !== "ok") return { failed: hidden.error, hiding: true };
  }
  const inside = new Set<string>();
  const placed = await placeFile(dir, `${name}.${u.imageKind}`, inside, (path) => ops.createFile(path, u.image));
  if ("failed" in placed) return { failed: placed.failed };
  const hash = await ops.hash(u.image);
  // Ids of its own: never the same as another import's (2026-11-19).
  const doc = freshIds(uvttBoard(u, name, placed.made, hash, lang, scale), importTag());
  const text = await ops.boardText(JSON.stringify(doc));
  if (text.status !== "ok") return { failed: text.error };
  const board = await ops.createFile(`${dir}/${name}.canvas`, ops.encode(text.data));
  if (board.status !== "ok") return { failed: board.error };
  return { folder: dir, board: board.data, picture: placed.made, hidden: hide };
}
