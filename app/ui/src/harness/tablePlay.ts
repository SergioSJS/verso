// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Playing at a table (ADR 0110 phase 2), played in the page: the commands
// of `crates/verso-server/src/table_play.rs`, `table_pins.rs` and `lens.rs`
// with the same rules — only the game master opens and ends a session,
// writes the line about the next one, shows, makes a lens and reveals a pin;
// a player's dashboard holds only what that player sees — so the window's
// dashboard, cards and notices run against what the server answers. What the
// server tells a player's window (`table-shown`, `table-news`, `table-pins`)
// a test plays with `show`, `reveal` and `revealPin`.

import { emit } from "@tauri-apps/api/event";
import type { ContractError, TableDashboard, TableNews, TableNow, TablePin, TableRecap, TableSession, TableSheet } from "../bindings";
import type { Campaign } from "./campaign";
import type { Core } from "./core";
import type { Table } from "./table";

function refuse(message: string): never {
  const e: ContractError = { kind: "refused", message };
  throw e;
}

type Session = { n: number; path: string; opened: string; first: number; closed: string | null };

const NEXT_MOST = 200;
const covers = (root: string, p: string): boolean => root === "" || p === root || p.startsWith(`${root}/`);

export class TablePlay {
  private readonly sessions = new Map<string, Session[]>();
  private readonly next = new Map<string, string>();
  /** The window's *Novidades* (a player's), newest last. */
  private readonly news: TableNews[] = [];
  /** Where the table plays, as the server would tell this window's person; a test says it. */
  now: TableNow | null = null;
  /** What the game master showed, for a test to read. */
  readonly shown: string[] = [];
  /** The lenses made, by account, for a test to read. */
  readonly lenses: string[] = [];
  /** Who each secret pin is revealed to, by board and pin. */
  private readonly audiences = new Map<string, string[]>();
  /** The pins revealed to this window's player, by board. */
  private readonly mine = new Map<string, TablePin[]>();

  constructor(
    private readonly core: Core,
    private readonly campaign: Campaign,
    private readonly table: Table | null,
  ) {
    const h = core.handlers;
    h["table_dashboard"] = (a) => this.dashboard(this.root(a["table"]));
    h["table_next_set"] = (a) => {
      const root = this.root(a["table"]);
      this.master();
      const text = String(a["text"] ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim()
        .slice(0, NEXT_MOST)
        .trim();
      if (text) this.next.set(root, text);
      else this.next.delete(root);
      return this.dashboard(root);
    };
    h["table_session_open"] = (a) => this.open(this.root(a["table"]), String(a["path"] ?? ""));
    h["table_session_close"] = (a) => this.close(this.root(a["table"]));
    h["table_show"] = (a) => {
      const root = this.root(a["table"]);
      const path = String(a["path"] ?? "");
      this.master();
      if (!covers(root, path) || !this.core.files.has(path)) refuse("not a file of this table");
      this.shown.push(path);
      const note = this.campaign.status().notes.find((n) => n.path === path);
      return { people: note?.sees?.length ?? 0 };
    };
    h["table_lens"] = (a) => {
      const root = this.root(a["table"]);
      const account = String(a["account"] ?? "");
      this.master();
      const player = this.campaign.players.find((p) => p.id === account && p.id !== this.campaign.account);
      if (!player) refuse("not a player of this table");
      this.lenses.push(account);
      return { link: `/v/harness-${encodeURIComponent(root)}-${account}`, expires: Math.floor(Date.now() / 1000) + 3600, name: player.name };
    };
    h["table_pins"] = (a) => {
      const path = String(a["path"] ?? "");
      this.boardOf(path);
      if (this.campaign.viewer === "owner") return { pins: [], audiences: this.audiencesOf(path) };
      return { pins: this.mine.get(path) ?? [], audiences: [] };
    };
    h["table_pin_reveal"] = (a) => {
      const path = String(a["path"] ?? "");
      const pin = String(a["pin"] ?? "");
      const accounts = (a["accounts"] as string[] | undefined) ?? [];
      this.boardOf(path);
      this.master();
      const ids = this.campaign.players.map((p) => p.id);
      if (accounts.some((x) => !ids.includes(x))) refuse("not a player of this table");
      if (accounts.length > 0) this.audiences.set(`${path}\0${pin}`, [...accounts].sort());
      else this.audiences.delete(`${path}\0${pin}`);
      return { pins: [], audiences: this.audiencesOf(path) };
    };
  }

  private root(given: unknown): string {
    if (!this.campaign.up) refuse("a table is a server's; a folder of this computer alone has none");
    const tables = this.campaign.tables;
    const root = typeof given === "string" ? given : (tables[0]?.root ?? "");
    if (!tables.some((t) => t.root === root)) refuse("no such table");
    return root;
  }

  private master(): void {
    if (this.campaign.viewer !== "owner") refuse("only the folder's owner runs its table");
  }

  private boardOf(path: string): void {
    if (!this.campaign.up || !/\.canvas$/i.test(path) || !this.campaign.tables.some((t) => covers(t.root, path))) refuse("not a board of a table");
    if (this.campaign.viewer === "player" && this.campaign.hidden(path)) refuse("not a board of a table");
  }

  private audiencesOf(path: string): { pin: string; accounts: string[] }[] {
    return [...this.audiences.entries()].filter(([k]) => k.startsWith(`${path}\0`)).map(([k, accounts]) => ({ pin: k.slice(path.length + 1), accounts }));
  }

  private sees(path: string): boolean {
    return this.campaign.viewer === "owner" || !this.campaign.hidden(path);
  }

  private sessionOf(s: Session): TableSession {
    return { n: s.n, path: this.sees(s.path) ? s.path : null, opened: s.opened, closed: s.closed };
  }

  private dashboard(root: string): TableDashboard {
    const t = this.campaign.tables.find((x) => x.root === root)!;
    const list = this.sessions.get(root) ?? [];
    const last = list[list.length - 1] ?? null;
    const notes = [...this.campaign.notes.values()].filter((n) => covers(root, n.path) && this.core.files.has(n.path) && this.sees(n.path));
    const name = (id: string) => this.campaign.players.find((p) => p.id === id)?.name ?? "";
    const sheets: TableSheet[] = notes.flatMap((n) => (n.grant.kind === "player" ? [{ path: n.path, account: n.grant.account, name: name(n.grant.account) }] : []));
    const group = notes.filter((n) => n.grant.kind === "group").map((n) => n.path);
    const news = [...this.news].reverse().filter((n) => covers(root, n.path) && this.sees(n.path));
    return { table: root, viewer: this.campaign.viewer, open: t.open, last: last ? this.sessionOf(last) : null, in_session: last !== null && last.closed === null, next: this.next.get(root) ?? "", news, sheets, group, now: this.now };
  }

  private open(root: string, path: string): TableSession {
    this.master();
    if (!/\.md$/i.test(path) || !covers(root, path) || !this.core.files.has(path)) refuse("not a note of this table");
    const list = this.sessions.get(root) ?? [];
    const last = list[list.length - 1];
    if (last && last.closed === null) refuse("a session is open");
    const s: Session = { n: (last?.n ?? 0) + 1, path, opened: new Date().toISOString(), first: this.table?.entries(root).length ?? 0, closed: null };
    list.push(s);
    this.sessions.set(root, list);
    this.table?.mark("Mestre", "session", s.n, root);
    void emit("table-play", { table: root });
    return this.sessionOf(s);
  }

  private close(root: string): TableRecap {
    this.master();
    const list = this.sessions.get(root) ?? [];
    const s = list[list.length - 1];
    if (!s || s.closed !== null) refuse("no session is open");
    s.closed = new Date().toISOString();
    const entries = (this.table?.entries(root) ?? []).slice(s.first).filter((e) => e.kind !== "session" && e.kind !== "session-end");
    this.table?.mark("Mestre", "session-end", s.n, root);
    void emit("table-play", { table: root });
    return { session: this.sessionOf(s), entries: entries.slice(0, 500), more: entries.length > 500 };
  }

  /* ---------- what the server tells a player's window, played by a test ---------- */

  /** The game master shows `path` to this player. */
  show(path: string, by = "Mestre Ravena", table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    return emit("table-shown", { table, path, by });
  }

  /** `paths` were released to this player in one action. */
  reveal(paths: string[], table = this.campaign.tables[0]?.root ?? ""): Promise<void> {
    const at = new Date().toISOString();
    for (const p of paths) this.news.push({ path: p, at });
    return emit("table-news", { table, paths });
  }

  /** The pin `pin` of the board at `path` revealed to this player. */
  revealPin(path: string, pin: TablePin): Promise<void> {
    const list = this.mine.get(path) ?? [];
    this.mine.set(path, [...list.filter((p) => p.id !== pin.id), pin]);
    return emit("table-pins", { path });
  }
}
