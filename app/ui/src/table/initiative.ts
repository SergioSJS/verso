// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's initiative list, in the Table panel (ADR 0121 item 12, T6): an
// ordered list of characters, each with an "already acted" check. No rounds,
// no turns, no roll; a tick writes nothing to the log. It is the server's
// (`table_initiative`): the game master is told every entry and orders them
// by hand (the arrow buttons, or Alt with the arrow keys), shows or hides
// each to the players, ticks and clears; a player is told only the entries
// shown, in order, by the name the server allows — never a position, a gap
// or a count of the others. A folder only on this computer has no table, and
// so no list.

import { listen } from "@tauri-apps/api/event";
import { commands, type InitiativeChange, type InitiativeEntry, type TableInitiative } from "../bindings";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { icon } from "../icons";
import { resolveNoteByName } from "../resolve";
import { isTableRoot } from "../campaign";
import { is } from "./initiativeStrings";
import { type NotAdded, whyNotAdded } from "./notAdded";
import { pick } from "./pick";

/** The table the panel is at, `null` when none is. */
function at(): string | null {
  const p = pick();
  if (p.choosing) return null;
  return p.current ?? (isTableRoot("") ? "" : null);
}

function button(cls: string, label: string, ic?: Parameters<typeof icon>[0]): HTMLButtonElement {
  const b = h("button", cls);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.title = label;
  if (ic) b.append(icon(ic, ""));
  else b.textContent = label;
  return b;
}

export class Initiative {
  readonly el = h("section", "table-initiative");
  private readonly list = h("ol", "table-initiative-list");
  private readonly said = h("div", "sr-only table-initiative-said");
  private readonly tools = h("div", "table-initiative-tools");
  private readonly empty = h("p", "table-initiative-empty");
  private readonly clear = button("ghost table-initiative-clear", is.clear);
  private readonly keys = h("p", "table-initiative-keys", is.keys);
  private answer: TableInitiative | null = null;
  private root: string | null = null;
  private ask = 0;
  private focusId: number | null = null;

  constructor() {
    const head = h("h3", "table-initiative-head", is.heading);
    head.id = `initiative-${Math.random().toString(36).slice(2, 8)}`;
    this.el.setAttribute("aria-labelledby", head.id);
    this.list.setAttribute("aria-label", is.list);
    this.said.setAttribute("role", "status");
    this.said.setAttribute("aria-live", "polite");
    this.el.hidden = true;
    this.el.append(head, this.empty, this.list, this.tools, this.said);
    void listen<{ table: string }>("table-initiative", (e) => {
      if (this.root !== null && (e.payload.table === this.root || e.payload.table === "")) void this.refresh();
    });
  }

  /** The panel drew: ask again only when it is at another table. */
  sync(): void {
    const root = at();
    if (root === this.root && this.answer !== null) return;
    this.root = root;
    this.answer = null;
    if (root === null) {
      this.el.hidden = true;
      return;
    }
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const root = this.root;
    if (root === null) return;
    const mine = ++this.ask;
    const r = await commands.tableInitiative(root);
    if (mine !== this.ask || root !== this.root) return;
    if (r.status !== "ok") {
      // No table here (a folder of this computer alone), or not a player of it: no list.
      this.answer = null;
      this.el.hidden = true;
      return;
    }
    this.answer = r.data;
    this.paint();
  }

  /** Why the last change was not made. */
  private why: NotAdded = "refused";

  private async edit(change: InitiativeChange, say?: string, focus?: number): Promise<boolean> {
    const root = this.root;
    if (root === null) return false;
    const r = await commands.tableInitiativeEdit(root, change);
    if (r.status !== "ok") {
      if (r.error.kind !== "refused") fail(r.error);
      this.why = whyNotAdded(r.error);
      return false;
    }
    this.answer = r.data;
    this.focusId = focus ?? null;
    this.paint();
    if (say) this.speak(say);
    return true;
  }

  private speak(text: string): void {
    this.said.textContent = "";
    requestAnimationFrame(() => (this.said.textContent = text));
    ui.status.textContent = text;
  }

  private paint(): void {
    const a = this.answer;
    if (!a) return;
    const master = a.viewer === "owner";
    // A player with nothing shown sees no section at all: nothing tells how many are hidden.
    this.el.hidden = !master && a.entries.length === 0;
    this.empty.textContent = master ? is.emptyMaster : is.empty;
    this.empty.hidden = a.entries.length > 0;
    const rows = a.entries.map((e, i) => this.row(e, i, a.entries, master));
    // Another's change redraws the rows under the keys: the control they were on
    // is found again in its entry.
    const held = this.list.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const heldIn = held?.closest<HTMLElement>("[data-entry]")?.dataset["entry"];
    const heldAs = held ? [...held.classList].find((c) => c.startsWith("table-initiative-")) : undefined;
    this.list.replaceChildren(...rows);
    if (heldIn && heldAs && this.focusId === null) this.list.querySelector<HTMLElement>(`[data-entry="${heldIn}"] .${heldAs}`)?.focus();
    this.paintTools(master, a.entries.length > 0);
    if (this.focusId !== null) {
      this.list.querySelector<HTMLElement>(`[data-entry="${this.focusId}"] .table-initiative-check`)?.focus();
      this.focusId = null;
    }
  }

  private row(e: InitiativeEntry, i: number, all: InitiativeEntry[], master: boolean): HTMLLIElement {
    const li = h("li", `table-initiative-row${e.acted ? " is-acted" : ""}`);
    li.dataset["entry"] = String(e.id);
    const text = h("span", "table-initiative-text", e.name);
    if (!master) {
      // A player reads the check, which is the game master's to change: a
      // mark, not a box that looks ready for a tap (2026-12-22).
      const mark = h("span", "table-initiative-mark");
      mark.setAttribute("aria-hidden", "true");
      if (e.acted) mark.append(icon("check"));
      const name = h("span", "table-initiative-name is-read");
      name.append(mark, text);
      li.append(name, h("span", "sr-only", e.acted ? is.actedWord : is.notActedWord));
      return li;
    }
    const check = h("input", "table-initiative-check");
    check.type = "checkbox";
    check.checked = e.acted;
    check.setAttribute("aria-label", is.acted(e.name));
    check.addEventListener("change", () => void this.edit({ kind: "check", id: e.id, acted: check.checked }, undefined, e.id));
    li.addEventListener("keydown", (ev) => {
      if (!ev.altKey || (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") || ev.target instanceof HTMLInputElement && ev.target.type === "text") return;
      ev.preventDefault();
      void this.move(e, i, all.length, ev.key === "ArrowUp" ? -1 : 1);
    });
    const label = h("label", "table-initiative-name");
    label.append(check, text);
    li.append(label);
    const note = h("span", "table-initiative-meta", e.seen_as ? is.seenAs(e.seen_as) : is.notSeen);
    const shown = button("ghost iconic table-initiative-show", e.shown ? is.hideTitle : is.showTitle, e.shown ? "eye" : "eyeOff");
    shown.setAttribute("aria-pressed", String(e.shown));
    shown.setAttribute("aria-label", e.shown ? is.shown(e.name) : is.hidden(e.name));
    shown.addEventListener("click", () => void this.edit({ kind: "show", id: e.id, shown: !e.shown }, undefined, undefined));
    const up = button("ghost iconic table-initiative-up", is.up(e.name), "chevronUp");
    up.disabled = i === 0;
    up.addEventListener("click", () => void this.move(e, i, all.length, -1));
    const down = button("ghost iconic table-initiative-down", is.down(e.name), "chevronDown");
    down.disabled = i === all.length - 1;
    down.addEventListener("click", () => void this.move(e, i, all.length, 1));
    const gone = button("ghost iconic table-initiative-remove", is.remove(e.name), "trash");
    gone.addEventListener("click", () => void this.edit({ kind: "remove", id: e.id }, is.removed(e.name)));
    li.append(note, shown, up, down, gone);
    return li;
  }

  private async move(e: InitiativeEntry, i: number, n: number, by: number): Promise<void> {
    const to = i + by;
    if (to < 0 || to >= n) return;
    await this.edit({ kind: "move", id: e.id, to }, is.moved(e.name, to + 1, n), e.id);
  }

  /** Built once: what is being typed, and the focus, live through every change of
   *  the list. With nobody on it there is nothing to clear and nothing to move. */
  private paintTools(master: boolean, any: boolean): void {
    this.tools.hidden = !master;
    if (!master) return;
    if (this.tools.childElementCount === 0) this.buildTools();
    for (const el of [this.clear, this.keys]) el.hidden = !any;
  }

  private buildTools(): void {
    const { clear } = this;
    clear.title = is.clearTitle;
    clear.addEventListener("click", () => void this.edit({ kind: "clear" }, is.cleared));
    const field = h("input", "table-initiative-add-field");
    field.type = "text";
    field.placeholder = is.addPlaceholder;
    field.setAttribute("aria-label", is.addLabel);
    const add = button("ghost table-initiative-add", is.add);
    const run = async (): Promise<void> => {
      const path = resolveNoteByName(field.value, "");
      if (!path) {
        this.speak(is.noNote);
        return;
      }
      const name = field.value.trim();
      const ok = await this.edit({ kind: "add", note: path, board: null, token: null });
      this.speak(ok ? is.added(name) : is.notAdded[this.why]);
      // Ready for the next name, unless another is being typed already.
      if (ok && field.value.trim() === name) field.value = "";
    };
    add.addEventListener("click", () => void run());
    field.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        void run();
      }
    });
    this.tools.append(field, add, clear, this.keys);
  }
}
