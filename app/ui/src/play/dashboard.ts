// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table dashboard (ADR 0110 item 8): a table folder's home page, under
// the table's strip of the folder page (P1 = a). What it holds (P2 = a):
//  - everyone: the session (the last, or the one under way) and the game
//    master's line about the next one (S2, `[PROPOSED]`: a free line, no
//    date field); the table's latest entries, *Open the Table* and quick
//    dice; *New* (the notes released to the person, newest first); the
//    players' sheets and the group's notes, as the person sees them;
//  - the game master only: open and end a session, write the line, the
//    hidden notes with *Release* and *Release all*, *Show to the table* on
//    each note, and *See as player*.
// Every list is the server's answer for the person (`table_dashboard`): a
// player's page never holds a note the player does not see. A page with
// headings and a landmark (item 19); on a phone the cards are one column
// and every control is at least 44 px.

import { listen } from "@tauri-apps/api/event";
import { commands, type TableDashboard } from "../bindings";
import { tableViewer } from "../access";
import { coMasterAt, noteAudience, releaseAll, releaseNotes } from "../campaign";
import { cp } from "../campaignStrings";
import { under } from "../campaignParts";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { icon } from "../icons";
import { openNote } from "../layout/spaces";
import { name } from "../paths";
import { saidOf } from "../table/addToNote";
import { isServerTable } from "../table/model";
import { tableSource } from "../table/record";
import { showTable } from "../table/show";
import { allNotes } from "../folder";
import { seeAsButton } from "./lens";
import { closeSession, openSession } from "./sessions";
import { showToTable } from "./show";
import { ps } from "./strings";
import { sessionLine, whenOf } from "./words";

const DICE = ["d4", "d6", "d8", "d10", "d12", "d20"] as const;
/** The most hidden notes the game master's card lists (the rest: the tree). */
const HIDDEN_SHOWN = 12;

function button(cls: string, label: string, iconName?: Parameters<typeof icon>[0]): HTMLButtonElement {
  const b = h("button", cls, label);
  b.type = "button";
  if (iconName) b.prepend(icon(iconName));
  return b;
}

function link(path: string): HTMLAnchorElement {
  const a = h("a", "play-link", name(path));
  a.href = "#";
  a.addEventListener("click", (e) => {
    e.preventDefault();
    openNote(path, false);
  });
  return a;
}

function card(title: string, cls: string): { box: HTMLElement; list: HTMLUListElement } {
  const box = h("section", `play-card ${cls}`);
  const head = h("h3", "play-card-title", title);
  head.id = `play-${cls}-${Math.random().toString(36).slice(2, 8)}`;
  box.setAttribute("aria-labelledby", head.id);
  const list = h("ul", "play-list");
  box.append(head, list);
  return { box, list };
}

function row(path: string, extra: (string | HTMLElement)[], master: boolean): HTMLLIElement {
  const li = h("li", "play-row");
  li.append(link(path));
  for (const x of extra) li.append(typeof x === "string" ? h("span", "play-row-meta", x) : x);
  if (master) {
    const show = button("ghost iconic play-row-act", "", "eye");
    show.setAttribute("aria-label", `${ps.show}: ${name(path)}`);
    show.title = ps.show;
    show.addEventListener("click", () => void showToTable(path));
    li.append(show);
  }
  return li;
}

/** The game master's hidden notes of the table at `root`. */
function hiddenOf(root: string): string[] {
  return allNotes.filter((p) => under(root, p) && noteAudience(p).kind === "hidden");
}

export class Dashboard {
  readonly el = h("section", "play-dashboard");
  private data: TableDashboard | null = null;
  /** The line about the next session as the game master is typing it: kept
   *  across a repaint (the tables' status, a release) until it is saved. */
  private draft: string | null = null;
  /** The line was saved: said beside it until it is typed in again. */
  private saved = false;
  private asked = 0;
  private readonly stops: (() => void)[] = [];

  constructor(readonly root: string) {
    this.el.setAttribute("aria-label", ps.dashboard);
    const again = () => {
      if (!this.el.isConnected && this.data) return this.stop();
      void this.load();
    };
    // The table's page changed (a session, the line), notes were released or
    // hidden, the table's state moved: asked again.
    for (const ev of ["table-play", "campaign-changed", "access-changed", "table-news"]) {
      void listen(ev, again).then((un) => this.stops.push(un));
    }
    const status = () => this.paint();
    addEventListener("verso:campaign-status", status);
    this.stops.push(() => removeEventListener("verso:campaign-status", status));
    const off = tableSource().onChange(() => this.paintLog());
    this.stops.push(off);
    void this.load();
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
  }

  async load(): Promise<void> {
    const n = ++this.asked;
    const r = await commands.tableDashboard(this.root);
    if (n !== this.asked) return;
    if (r.status !== "ok") {
      this.data = null;
      this.el.hidden = true;
      return;
    }
    this.data = r.data;
    this.el.hidden = false;
    this.paint();
  }

  private readonly log = h("ul", "play-log");

  private paintLog(): void {
    const src = tableSource();
    const here = isServerTable(src) && src.table === this.root;
    const last = here ? src.entries().slice(-5) : [];
    this.log.replaceChildren(...last.map((e) => h("li", "play-log-row", `${e.by || "?"}: ${saidOf(e)}`)));
    this.log.hidden = last.length === 0;
  }

  paint(): void {
    const d = this.data;
    if (!d) return;
    const master = d.viewer === "owner" && tableViewer() === "owner";
    const title = h("h2", "play-title", ps.dashboard);
    // The session and the line about the next one.
    const session = h("div", "play-session");
    const line = h("p", "play-session-line");
    line.append(icon("calendar"), ` ${sessionLine(d)}`);
    session.append(line);
    const acts = h("div", "play-actions");
    if (d.last?.path) {
      const note = button("btn", ps.sessionNote, "note");
      const path = d.last.path;
      note.addEventListener("click", () => openNote(path, false));
      acts.append(note);
    }
    if (master) {
      const toggle = d.in_session ? button("btn", ps.sessionClose, "stop") : button("btn primary", ps.sessionOpen, "play");
      toggle.addEventListener("click", async () => {
        toggle.disabled = true;
        // The recap names everyone as the log stamped them.
        const done = d.in_session ? await closeSession(this.root, "") : await openSession(this.root);
        toggle.disabled = false;
        if (done) void this.load();
      });
      acts.append(toggle);
    }
    session.append(acts);
    session.append(this.nextPart(d, master));
    // The table: its latest entries, the panel, quick dice.
    const table = h("div", "play-table");
    const open = button("btn", ps.openTable, "dice");
    open.addEventListener("click", () => showTable());
    const dice = h("div", "play-dice");
    dice.setAttribute("role", "group");
    dice.setAttribute("aria-label", ps.dice);
    for (const die of DICE) {
      const b = button("btn play-die", die);
      b.setAttribute("aria-label", ps.diceRoll(`1${die}`));
      b.addEventListener("click", () => void this.roll(`1${die}`));
      dice.append(b);
    }
    table.append(open, dice, this.log);
    this.paintLog();
    // The lists.
    const grid = h("div", "play-grid");
    const news = card(ps.news, "news");
    for (const n of d.news) news.list.append(row(n.path, [whenOf(n.at)], master));
    if (d.news.length === 0) news.list.append(h("li", "play-empty", ps.newsNone));
    grid.append(news.box);
    if (d.sheets.length > 0) {
      const sheets = card(ps.sheets, "sheets");
      for (const s of d.sheets) sheets.list.append(row(s.path, [ps.sheetOf(s.name)], master));
      grid.append(sheets.box);
    }
    if (d.group.length > 0) {
      const group = card(ps.group, "group");
      for (const p of d.group) group.list.append(row(p, [], master));
      grid.append(group.box);
    }
    if (master) grid.append(this.hiddenCard());
    const top = h("div", "play-top");
    top.append(title);
    if (master) top.append(seeAsButton(this.root));
    // A co-game-master says what they are here (ADR 0121 item 22, T9c).
    const role = coMasterAt(this.root) ? h("p", "play-role", cp.coMaster.you) : null;
    role?.setAttribute("role", "note");
    this.el.replaceChildren(top, ...(role ? [role] : []), session, table, grid);
  }

  private nextPart(d: TableDashboard, master: boolean): HTMLElement {
    const box = h("div", "play-next");
    if (!master) {
      box.hidden = d.next === "";
      box.append(h("span", "play-next-label", `${ps.nextLabel}: `), h("span", "play-next-text", d.next));
      return box;
    }
    const id = `play-next-${Math.random().toString(36).slice(2, 8)}`;
    const label = h("label", "play-next-label", ps.nextLabel);
    label.htmlFor = id;
    const input = h("input", "play-next-input");
    input.id = id;
    input.type = "text";
    input.maxLength = 200;
    input.value = this.draft ?? d.next;
    input.addEventListener("input", () => {
      this.draft = input.value;
      this.saved = false;
      said.textContent = "";
    });
    input.placeholder = ps.nextPlaceholder;
    const hint = h("span", "play-next-hint", ps.nextHint);
    hint.id = `${id}-hint`;
    input.setAttribute("aria-describedby", hint.id);
    const save = button("btn", ps.nextSave);
    const said = h("span", "play-next-said");
    said.setAttribute("role", "status");
    if (this.saved) said.textContent = ps.nextSaved;
    const keep = async () => {
      const r = await commands.tableNextSet(this.root, input.value);
      if (r.status !== "ok") return fail(r.error);
      this.draft = null;
      this.saved = true;
      input.value = r.data.next;
      said.textContent = ps.nextSaved;
    };
    save.addEventListener("click", () => void keep());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void keep();
    });
    box.append(label, input, save, said, hint);
    return box;
  }

  private hiddenCard(): HTMLElement {
    const hidden = hiddenOf(this.root);
    const c = card(ps.hidden, "hidden");
    const count = h("p", "play-card-meta", ps.hiddenCount(hidden.length));
    c.box.insertBefore(count, c.list);
    for (const p of hidden.slice(0, HIDDEN_SHOWN)) {
      const release = button("btn play-row-release", ps.release);
      release.setAttribute("aria-label", `${ps.release}: ${name(p)}`);
      release.addEventListener("click", () => void releaseNotes([p], true));
      c.list.append(row(p, [release], true));
    }
    if (hidden.length > 0) {
      const all = button("btn", ps.releaseAll);
      all.addEventListener("click", () => void releaseAll(this.root));
      c.box.append(all);
    }
    return c.box;
  }

  private async roll(notation: string): Promise<void> {
    const src = tableSource();
    if (!isServerTable(src) || src.table !== this.root) {
      showTable();
      ui.status.textContent = ps.refused;
      return;
    }
    const r = await src.roll(notation);
    if ("error" in r) ui.status.textContent = `${ps.refused}: ${r.error}`;
  }
}

/** The dashboard of the table at `root`, for the folder's page. */
export function tableDashboard(root: string): HTMLElement {
  return new Dashboard(root).el;
}
