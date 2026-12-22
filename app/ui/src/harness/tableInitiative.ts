// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's initiative list (ADR 0121 item 12, T6), played in the page: the
// commands of `crates/verso-server/src/table_initiative.rs` with the same
// rules — only the game master changes the list; an entry is hidden from
// players unless the game master shows it (or it is a player's own sheet);
// the game master's `seen_as` is what a player would be told; a player's list is only the shown entries, in order, numbered afresh, by
// the token's public face or a note the player sees; nothing else — so the
// Table panel's list runs against what the server answers. A player's
// window hears `table-initiative` only when its own list changed.

import { emit } from "@tauri-apps/api/event";
import type { ContractError, InitiativeChange, InitiativeEntry, TableInitiative } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

type Row = { id: number; path: string; board: string; token: string; shown: boolean; acted: boolean };

const MOST = 100;
const stem = (p: string): string => (p.split("/").pop() ?? p).replace(/\.[^.]{1,6}$/, "");

export class TableInitiativeHarness {
  private readonly rows = new Map<string, Row[]>();
  private next = 1;

  constructor(
    private readonly core: Core,
    private readonly campaign: Campaign,
  ) {
    const h = core.handlers;
    h["table_initiative"] = (a) => this.answer(this.root(a["table"]));
    h["table_initiative_edit"] = (a) => {
      const root = this.root(a["table"]);
      if (this.campaign.viewer !== "owner") refuse("only the folder's owner runs its table");
      const before = this.view(root);
      this.change(root, a["change"] as InitiativeChange);
      if (JSON.stringify(before) !== JSON.stringify(this.view(root))) void emit("table-initiative", { table: root });
      return this.answer(root);
    };
  }

  private root(given: unknown): string {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof given === "string" ? given : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    return root;
  }

  private list(root: string): Row[] {
    let l = this.rows.get(root);
    if (!l) this.rows.set(root, (l = []));
    return l;
  }

  private face(r: Row): string | null {
    if (!r.board || !r.token) return null;
    const stored = this.core.files.get(r.board);
    if (!stored) return null;
    try {
      const text = new TextDecoder().decode(stored.bytes);
      const node = (JSON.parse(text).nodes as { id: string; verso?: { token?: { name?: string } } }[]).find((n) => n.id === r.token);
      const name = node?.verso?.token?.name?.trim();
      return name ? name : null;
    } catch {
      return null;
    }
  }

  private hidden(p: string): boolean {
    return this.campaign.viewer === "player" && this.campaign.hidden(p);
  }

  /** What a player is told: only the shown, by what that player may see. */
  private view(root: string): InitiativeEntry[] {
    const out: InitiativeEntry[] = [];
    for (const r of this.list(root).filter((x) => x.shown)) {
      const face = r.board && !this.hidden(r.board) ? this.face(r) : null;
      const name = face ?? (!this.hidden(r.path) ? stem(r.path) : null);
      if (name === null) continue;
      out.push({ id: out.length + 1, name, acted: r.acted, shown: true, note: null, seen_as: null });
    }
    return out;
  }

  /** What a player would be told of the entry, whatever `shown` says: the token's face on a board a player sees, else the note's name when a player sees it. */
  private seenAs(r: Row): string | null {
    // With no player seated there is none to ask: the token's face, as the server tells it.
    if (!this.campaign.hasSeats()) return this.face(r);
    const face = r.board && this.campaign.anyPlayerSees(r.board) ? this.face(r) : null;
    return face ?? (this.campaign.anyPlayerSees(r.path) ? stem(r.path) : null);
  }

  private answer(root: string): TableInitiative {
    const master = this.campaign.viewer === "owner";
    const entries: InitiativeEntry[] = master
      ? this.list(root).map((r) => ({ id: r.id, name: stem(r.path), acted: r.acted, shown: r.shown, note: r.path, seen_as: this.seenAs(r) }))
      : this.view(root);
    return { table: root, viewer: master ? "owner" : "player", entries };
  }

  private change(root: string, c: InitiativeChange): void {
    const l = this.list(root);
    const find = (id: number): Row => l.find((r) => r.id === id) ?? refuse("no such entry");
    switch (c.kind) {
      case "add": {
        let path = c.note ?? "";
        const board = c.board ?? "";
        const token = c.token ?? "";
        if (board && token) {
          path = this.tokenNote(board, token) ?? refuse("not a token of that board");
        }
        if (!path || !this.core.files.has(path)) refuse("not a note of this table");
        if (l.some((r) => r.path === path && r.board === board && r.token === token)) refuse("already on the list");
        if (l.length >= MOST) refuse("the list is full");
        const own = this.campaign.notes.get(path)?.grant.kind === "player";
        l.push({ id: this.next++, path, board, token, shown: own, acted: false });
        return;
      }
      case "show":
        find(c.id).shown = c.shown;
        return;
      case "check":
        find(c.id).acted = c.acted;
        return;
      case "move": {
        const r = find(c.id);
        l.splice(l.indexOf(r), 1);
        l.splice(Math.min(c.to, l.length), 0, r);
        return;
      }
      case "remove":
        l.splice(l.indexOf(find(c.id)), 1);
        return;
      case "clear":
        for (const r of l) r.acted = false;
    }
  }

  private tokenNote(board: string, token: string): string | null {
    const stored = this.core.files.get(board);
    if (!stored) return null;
    try {
      const text = new TextDecoder().decode(stored.bytes);
      const node = (JSON.parse(text).nodes as { id: string; file?: string; verso?: { token?: unknown } }[]).find((n) => n.id === token);
      return node?.verso?.token !== undefined && typeof node.file === "string" ? node.file : null;
    } catch {
      return null;
    }
  }

  /** The server tells a player's window its list changed, played by a test. */
  told(table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    return emit("table-initiative", { table });
  }
}
