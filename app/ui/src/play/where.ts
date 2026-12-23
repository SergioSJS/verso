// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where everyone is at a table, and the game master's call (ADR 0121 item
// 13; the maintainer, 2026-11-18: when the party splits, "tem que ser
// possível invocar o jogador pra ver o mapa certo").
//
// - A window says where it plays (`table_here`): the board open and the
//   scene its play view shows, only when that changes, and nothing when the
//   board view goes. The server never lists the game master's and a
//   co-game-master's windows; where they are is where the table plays, and
//   a player who comes with no tab lands there (arrive.ts).
// - The game master and a co-game-master hold the list: asked once per
//   table, then kept by the `table-where` event — no polling.
// - The call (`table-summon`) and the game master's "go there" both become a
//   request to play a board's scene, which the board's play view takes when
//   it holds the scene; the board is opened by the person's normal path, so
//   what she is shown is what she is served.

import { listen } from "@tauri-apps/api/event";
import { commands, type TablePlace, type TableSummon, type TableSummoned, type TableWhere } from "../bindings";
import { blindTo, noteState, tableFor } from "../campaign";
import { openNote } from "../layout/spaces";
import { fail } from "../errors";
import type { BoardWhere, PlayAt } from "../board/types";
import { scenesInCanvas, servedScene } from "../board/whereModel";
import { runsAt } from "./runs";
import { askCall, callUnseen } from "./callAsk";

/** How long a request waits for its board to hold the scene. */
export const WAIT_MS = 8000;

// --- Where this window plays -------------------------------------------

let current: { board: string; scene: string | null } | null = null;
let sent = "";
let sentTable: string | null = null;

function send(table: string, board: string | null, scene: string | null): void {
  const key = `${table}\u0000${board ?? ""}\u0000${scene ?? ""}`;
  if (key === sent) return;
  sent = key;
  sentTable = board === null ? null : table;
  // A refusal (a board she no longer sees) says nothing: the server keeps nothing of it.
  void commands.tableHere(table, board, scene).catch(() => undefined);
}

const placeSubs = new Set<() => void>();

/** `run` when this window's place changes (the scene's sound, ADR 0124
 *  item 11); the way to stop. */
export function onPlace(run: () => void): () => void {
  placeSubs.add(run);
  return () => placeSubs.delete(run);
}

let following = false;
/** What was said is said again when the server cannot know it: the folder's
 *  tables known only after the board opened (a reload), the connection back
 *  (the server knows this window as a new one, that said nothing yet). */
function followServer(): void {
  if (following) return;
  following = true;
  const again = (): void => {
    if (current) placeHere(current.board, current.scene);
  };
  addEventListener("verso:campaign-status", again);
  addEventListener("verso:reconnected", () => {
    sent = "";
    again();
  });
}

/** This window plays `scene` of `board` (null: no board). */
export function placeHere(board: string | null, scene: string | null): void {
  followServer();
  const was = current;
  current = board === null ? null : { board, scene };
  if (was?.board !== current?.board || was?.scene !== current?.scene) for (const run of [...placeSubs]) run();
  const t = board === null ? undefined : tableFor(board);
  if (board !== null && !t) {
    if (sentTable !== null) send(sentTable, null, null);
    return;
  }
  const table = t ? t.root : sentTable;
  if (table === null || table === undefined) return;
  send(table, board, scene);
}

/** Where this window plays now, as it was last said. */
export function placeNow(): { board: string; scene: string | null } | null {
  return current;
}

// --- Requests to play a scene -------------------------------------------

const pending = new Map<string, PlayAt>();

/** Ask the board `r.board` to play `r.scene`, once it is open. */
export function askPlay(r: Omit<PlayAt, "at">): void {
  pending.set(r.board, { ...r, at: Date.now() });
  dispatchEvent(new CustomEvent("verso:play-at", { detail: r.board }));
}

/** Ask the board `r.board` to play `r.scene`, and open the board. */
export function requestPlay(r: Omit<PlayAt, "at">): void {
  askPlay(r);
  void openNote(r.board, false);
}

// --- The game master's list ---------------------------------------------

const lists = new Map<string, TablePlace[]>();
const asked = new Set<string>();
const subs = new Set<() => void>();
const names = new Map<string, Map<string, string>>();
const reading = new Set<string>();
let hearing = false;

const changed = (): void => {
  for (const run of subs) run();
};

function hearWhere(): void {
  if (hearing) return;
  hearing = true;
  void listen<TableWhere>("table-where", (e) => {
    lists.set(e.payload.table, e.payload.people);
    changed();
  });
  // Another folder: another table's people.
  addEventListener("verso:folder-shown", () => {
    lists.clear();
    asked.clear();
    names.clear();
    changed();
  });
}

/** The players of the table rooted at `table` and where each is; null until
 *  the first answer (asked once). */
export function whereAt(table: string): TablePlace[] | null {
  hearWhere();
  if (!asked.has(table)) {
    asked.add(table);
    void commands.tableWhere(table).then((r) => {
      if (r.status === "ok") lists.set(table, r.data.people);
      else lists.set(table, []);
      changed();
    });
  }
  return lists.get(table) ?? null;
}

/** `run` when the list (or a scene's name) changes; the way to stop. */
export function onWhere(run: () => void): () => void {
  subs.add(run);
  return () => subs.delete(run);
}

/** The scenes of `board` as a board view holds them (their names). */
export function learnScenes(board: string, scenes: readonly { id: string; name: string }[]): void {
  const was = names.get(board);
  const now = new Map(scenes.map((s) => [s.id, s.name]));
  if (was && was.size === now.size && [...now].every(([k, v]) => was.get(k) === v)) return;
  names.set(board, now);
  changed();
}

/** A scene's name; a board no view holds is read once from its file. */
export function sceneName(board: string, scene: string): string | null {
  const known = names.get(board);
  if (known) return known.get(scene) ?? null;
  if (!reading.has(board)) {
    reading.add(board);
    void commands.readText(board).then((r) => {
      reading.delete(board);
      if (r.status !== "ok" || names.has(board)) return;
      names.set(board, scenesInCanvas(r.data.text));
      changed();
    });
  }
  return null;
}

/** Takes this window to a player's place: the board, its scene in Play, the
 *  camera on that player's token as this window knows it. */
export function goPlace(p: TablePlace): void {
  if (p.board === null) return;
  requestPlay({ board: p.board, scene: p.scene, focus: { account: p.by_id }, rect: null, called: false, back: null });
}

/** Calls players (`who`: accounts; null: every player) to `scene` of
 *  `board`; the answers summed (null: not done, said). */
export async function summon(board: string, scene: string, who: readonly string[] | null, rect: [number, number, number, number] | null): Promise<TableSummoned | null> {
  const t = tableFor(board);
  if (!t) return null;
  const hidden: string[] = [];
  const out: TableSummoned = { reached: 0, unseen: [], scene_hidden: hidden };
  for (const one of who === null ? [null] : who) {
    const r = await commands.tableSummon(t.root, board, scene, one, rect);
    if (r.status !== "ok") {
      fail(r.error);
      return null;
    }
    out.reached += r.data.reached;
    out.unseen.push(...r.data.unseen);
    // Absent from a server before 2026-12-06.
    hidden.push(...(r.data.scene_hidden ?? []));
  }
  return out;
}

// --- A player's window, called -----------------------------------------

let heardSummon = false;
const seen = new Set<string>();

/** The game master's call, heard once per window: the board opens on its
 *  scene, the camera on her own token there (else the place he gave); on
 *  the mode rail, asked first, on the place he called her to (2026-11-20). */
export function hearSummon(): void {
  if (heardSummon) return;
  heardSummon = true;
  void listen<TableSummon>("table-summon", (e) => {
    const s = e.payload;
    const key = `${s.table}\u0000${s.n}`;
    if (seen.has(key)) return;
    seen.add(key);
    const rect = s.rect && s.rect.length === 4 && s.rect.every((n) => typeof n === "number" && Number.isFinite(n)) ? (s.rect as [number, number, number, number]) : null;
    const back = current && !(current.board === s.board && current.scene === s.scene) ? { ...current } : null;
    const go = (): void => requestPlay({ board: s.board, scene: s.scene, focus: "mine", rect, called: true, back });
    // She is asked first (Juntar, ADR 0124).
    // A scene she is not served on that board (her own copy of it, as the
    // server serves it) is never opened: she is told plainly and stays.
    void commands.readText(s.board).then((r) => {
      if (r.status === "ok" && servedScene(r.data.text, s.scene)) askCall(go);
      else callUnseen();
    });
  });
}

// --- A player's window, her token teleported to another board -------------

let heardTeleport = false;

/** Her token went to another board through a teleport point (ADR 0121 item
 *  21; `board-teleport`, the call's payload, told by the server only to her
 *  own windows): that board opens on its scene, the camera on her token
 *  there, as a call lands her — no notice of a call, nothing to go back to. */
export function hearTeleport(): void {
  if (heardTeleport) return;
  heardTeleport = true;
  void listen<TableSummon>("board-teleport", (e) => {
    const s = e.payload;
    const key = `tp\u0000${s.table}\u0000${s.n}`;
    if (seen.has(key)) return;
    seen.add(key);
    // `[x, y, width, height]`, as the contract has it (the server sends so
    // since 2026-11-20, board_far.rs).
    const c = s.rect && s.rect.length === 4 && s.rect.every((n) => typeof n === "number" && Number.isFinite(n)) ? s.rect : null;
    const rect: [number, number, number, number] | null = c ? [c[0]!, c[1]!, c[2]!, c[3]!] : null;
    requestPlay({ board: s.board, scene: s.scene, focus: "mine", rect, called: false, back: null });
  });
}

// --- A board's part -------------------------------------------------------

/** What a board's play view is given (`BoardHost.where`). */
export function boardWhere(path: () => string): BoardWhere {
  const table = (): string | null => tableFor(path())?.root ?? null;
  return {
    here: (scene) => placeHere(path(), scene),
    gone: () => {
      if (current?.board === path()) placeHere(null, null);
    },
    peek: () => pending.get(path()) ?? null,
    take: () => void pending.delete(path()),
    heard: (run) => {
      const on = (e: Event): void => {
        if ((e as CustomEvent<string>).detail === path()) run();
      };
      addEventListener("verso:play-at", on);
      return () => removeEventListener("verso:play-at", on);
    },
    request: (r) => requestPlay(r),
    runs: () => table() !== null && runsAt(path()),
    people: () => {
      const t = table();
      return t === null || !runsAt(path()) ? null : whereAt(t);
    },
    watch: (run) => onWhere(run),
    sceneName: (board, scene) => sceneName(board, scene),
    learn: (scenes) => learnScenes(path(), scenes),
    go: (p) => goPlace(p),
    summon: (scene, who, rect) => summon(path(), scene, who, rect),
    // The game master's window is told who edits each note; a
    // co-game-master's is not (null: not known).
    editors: (note) => {
      const s = noteState(note);
      return s?.edits ?? null;
    },
    blind: (file, among) => blindTo(file, among),
    board: path,
  };
}
