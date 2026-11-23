// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The doors of a table's scenes as they are played (ADR 0121 item 7, T8;
// Status item 18 (b)), for a board's host: whether a door is open and
// whether it is locked is the server's, kept per table, one small message
// for a toggle; the board's file says only how a door starts. Only the game
// master of a server's table, and a co-game-master the game master marked
// there (ADR 0121 item 22, T9c), have them: elsewhere the host has none and the
// board keeps the state in its file as before.

import { listen } from "@tauri-apps/api/event";
import { type DoorPlay, type DoorSeen, type DoorsChange, type TableDoorsChanged, commands } from "../bindings";
import type { BoardHost } from "../board/types";
import { tableFor } from "../campaign";
import { fail } from "../errors";
import { runsAt } from "./runs";

/** This window's own door changes, by board: the server tells only the
 *  game master's other windows (`table-doors`), and this window's move
 *  judge (useMoves.ts) kept the door shut it had just opened (the
 *  maintainer's session of 2026-11-22: "deixei aberta e o token não passa"). */
const own = new Map<string, Set<(change: DoorsChange) => void>>();

/** What the board at `path` gets: the game master's doors of a table.
 *  `can` is asked at each use (the seat and the table are told after the
 *  window opens): false outside a table and for anyone else. */
export function boardDoors(path: string): NonNullable<BoardHost["doors"]> {
  const root = (): string | null => (runsAt(path) ? (tableFor(path)?.root ?? null) : null);
  return {
    can: () => root() !== null,
    list: async () => {
      const table = root();
      if (table === null) return null;
      const r = await commands.tableDoors(table, path);
      if (r.status === "ok") return r.data.doors;
      if (r.error.kind !== "refused") fail(r.error);
      return null;
    },
    set: async (change: DoorsChange) => {
      const table = root();
      if (table === null) return false;
      const r = await commands.tableDoorsEdit(table, path, change);
      if (r.status === "ok") {
        for (const run of own.get(path) ?? []) run(change);
        return true;
      }
      fail(r.error);
      return false;
    },
    heard: (run) => {
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<TableDoorsChanged>("table-doors", (e) => {
        if (e.payload.board === path) run(e.payload.change);
      }).then((un) => (gone ? un() : (stop = un)));
      // And this window's own changes.
      const mine = own.get(path) ?? new Set();
      own.set(path, mine);
      mine.add(run);
      return () => {
        gone = true;
        stop?.();
        mine.delete(run);
        if (mine.size === 0) own.delete(path);
      };
    },
    // A player's (decided 2026-11-22): the doors she sees, and her turn of one.
    playing: () => !runsAt(path) && tableFor(path) !== undefined,
    seen: async () => {
      const table = tableFor(path)?.root;
      if (table === undefined) return null;
      const r = await commands.tableDoorsSeen(table, path);
      if (r.status === "ok") return r.data.doors;
      if (r.error.kind !== "refused") fail(r.error);
      return null;
    },
    turn: async (scene: string, wall: string) => {
      const table = tableFor(path)?.root;
      if (table === undefined) return null;
      const r = await commands.tableDoorTurn(table, path, scene, wall);
      if (r.status === "ok") return r.data.doors;
      if (r.error.kind === "refused" && /locked/.test(r.error.message)) return "locked";
      if (r.error.kind !== "refused") fail(r.error);
      return null;
    },
    heardSeen: (run) => {
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<{ table: string; board: string }>("table-doors-seen", (e) => {
        if (e.payload.board === path) run();
      }).then((un) => (gone ? un() : (stop = un)));
      return () => {
        gone = true;
        stop?.();
      };
    },
  };
}

export type { DoorSeen };

/** A door's state as the board holds it, by the scene and wall it is of. */
export const doorKey = (scene: string, wall: string): string => `${scene}\n${wall}`;

/** The play states as a map by [`doorKey`]. */
export const playMap = (doors: readonly DoorPlay[]): Map<string, DoorPlay> => new Map(doors.map((d) => [doorKey(d.scene, d.wall), d]));
