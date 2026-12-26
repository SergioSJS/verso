// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The console's part in deleting a folder from the server (ADR 0123): on a
// folder's page, *Delete the folder…* asked in the page — who loses access,
// the name typed; on the folders' page, the folder trash, each folder with
// *Restore* (naming a new owner when it has none) and *Delete now*; on an
// account's page, the folders it alone owns, deleted or given to another
// account before the account is removed. Every request goes through `api`,
// which asks for the fresh proof the server wants (ADR 0083 item 6).

import { api, ApiError } from "./api";
import { cfb } from "./consoleFolderBinStrings";
import { cw } from "./consoleStrings";
import { button, controls, el, input } from "./form";
import { when } from "./strings";

function explain(e: unknown): string {
  return e instanceof ApiError ? e.said : cw().failed;
}

/** What deleting a folder takes, as its page is told (`deletion`). */
export type Deletion = { id: string; name: string; people: number; members: number; sharePeople: number; tables: number; readLinks: number; days: number };

type Deleted = { id: string; name: string; deleted: number; by: string | null; purge: number | null; owners: string[] };

/** A field for a folder's name, with whether it is typed right. */
function typedName(name: string, label: string): { box: HTMLElement; field: HTMLInputElement; matches: () => boolean } {
  const field = input("text", { autocomplete: "off", spellcheck: "false", "aria-label": label });
  const box = el("label", { class: "console-typed" }, el("span", {}, label), field);
  return { box, field, matches: () => field.value.trim() === name };
}

/** The ask that opens under `after`: words, a typed name, a danger button
 *  disabled until it matches, and Cancel, which gives the focus back. */
function ask(question: string[], name: string, yesLabel: string, back: HTMLElement, yes: (typed: string) => Promise<void>): HTMLElement {
  const s = cfb();
  const box = el("div", { class: "trash-ask console-ask", role: "group", "aria-label": yesLabel });
  const typed = typedName(name, s.typeName(name));
  const go = button(yesLabel, "danger");
  go.disabled = true;
  const no = button(s.cancel);
  const said = el("p", { class: "settings-hint web-said", role: "status" });
  typed.field.addEventListener("input", () => (go.disabled = !typed.matches()));
  no.addEventListener("click", () => {
    box.remove();
    back.focus();
  });
  go.addEventListener("click", () => {
    go.disabled = true;
    void yes(typed.field.value.trim()).catch((e: unknown) => {
      said.textContent = explain(e);
      go.disabled = !typed.matches();
    });
  });
  box.append(...question.map((q) => el("p", {}, q)), typed.box, controls(go, no), said);
  queueMicrotask(() => typed.field.focus());
  return box;
}

/** The folder page's row: *Delete the folder…*, asked in the page; `gone`
 *  once it is in the folder trash. */
export function deleteRow(d: Deletion, gone: () => void): HTMLElement {
  const s = cfb();
  const holder = el("div", { class: "console-delete" });
  const open = button(s.deleteButton, "danger");
  open.addEventListener("click", () => {
    if (holder.querySelector(".console-ask")) return;
    holder.append(
      ask([s.impact(d.people, d.members, d.sharePeople, d.tables, d.readLinks), s.kept(d.days)], d.name, s.yes, open, async (typed) => {
        await api("DELETE", `/api/admin/folders/${encodeURIComponent(d.id)}`, { name: typed });
        gone();
      }),
    );
  });
  holder.prepend(
    el("div", { class: "setting" }, el("div", { class: "setting-text" }, el("div", { class: "setting-title" }, s.deleteTitle), el("div", { class: "setting-desc" }, s.deleteDesc)), controls(open)),
  );
  return holder;
}

/** The folders' page's folder trash: drawn into `box`, again after each
 *  restore or purge (`changed` redraws the folders' table too). Nothing
 *  when it is empty. */
export async function drawFolderTrash(box: HTMLElement, changed: () => void): Promise<void> {
  const s = cfb();
  const list = await api<Deleted[]>("GET", "/api/admin/folders/deleted");
  if (list.length === 0) {
    box.replaceChildren();
    return;
  }
  const said = el("p", { class: "settings-hint web-said", role: "status" });
  const redraw = () => {
    changed();
    void drawFolderTrash(box, changed);
  };
  const rows = list.map((f) => {
    const li = el("li", { class: "console-trash-row", "data-folder": f.id });
    const what = [s.by(f.by, when(f.deleted)), f.purge ? s.until(when(f.purge)) : s.forever, s.owners(f.owners)].join(" · ");
    const owner = f.owners.length === 0 ? input("email", { "aria-label": `${s.newOwner}: ${f.name}`, placeholder: s.newOwner }) : null;
    const back = button(s.restore, "save");
    back.setAttribute("aria-label", `${s.restore}: ${f.name}`);
    back.addEventListener("click", () => {
      void api("POST", `/api/admin/folders/${encodeURIComponent(f.id)}/restore`, { owner: owner?.value.trim() || null })
        .then(redraw)
        .catch((e: unknown) => (said.textContent = explain(e)));
    });
    const now = button(s.purge, "danger");
    now.setAttribute("aria-label", `${s.purge}: ${f.name}`);
    now.addEventListener("click", () => {
      if (li.querySelector(".console-ask")) return;
      li.append(
        ask([s.purgeAsk(f.name)], f.name, s.purgeYes, now, async (typed) => {
          await api("POST", `/api/admin/folders/${encodeURIComponent(f.id)}/purge`, { name: typed });
          redraw();
        }),
      );
    });
    li.append(el("div", { class: "console-trash-text" }, el("strong", {}, f.name), el("small", {}, what)), controls(...(owner ? [owner] : []), back, now));
    return li;
  });
  box.replaceChildren(el("section", { class: "console-panel", "data-folder-trash": "" }, el("h2", {}, s.trash), el("p", { class: "settings-hint" }, s.trashDesc), el("ul", { class: "console-list" }, ...rows), said));
}

/** The account page's removal when the account is the only owner of
 *  `owned`: what becomes of them chosen first — the folder trash, or given
 *  to another account — then removed. `done` once removed. */
export function removeWithFolders(account: { id: string; email: string }, owned: { id: string; name: string }[], back: HTMLElement, done: () => void): HTMLElement {
  const s = cfb();
  const box = el("div", { class: "trash-ask console-ask", role: "group", "aria-label": s.removeYes });
  const name = `console-owned-${account.id}`;
  const trash = el("input", { type: "radio", name, value: "trash" });
  trash.checked = true;
  const give = el("input", { type: "radio", name, value: "give" });
  const to = input("email", { "aria-label": s.giveTo, placeholder: s.giveTo });
  to.disabled = true;
  const pick = () => (to.disabled = !give.checked);
  trash.addEventListener("change", pick);
  give.addEventListener("change", pick);
  const said = el("p", { class: "settings-hint web-said", role: "status" });
  const go = button(s.removeYes, "danger");
  const no = button(s.cancel);
  no.addEventListener("click", () => {
    box.remove();
    back.focus();
  });
  go.addEventListener("click", () => {
    const q = give.checked ? `?folders=give&to=${encodeURIComponent(to.value.trim())}` : "?folders=trash";
    go.disabled = true;
    void api("DELETE", `/api/admin/accounts/${encodeURIComponent(account.id)}${q}`)
      .then(done)
      .catch((e: unknown) => {
        said.textContent = explain(e);
        go.disabled = false;
      });
  });
  box.append(
    el("p", {}, s.onlyOwner(owned.length)),
    el("ul", { class: "console-list" }, ...owned.map((f) => el("li", {}, f.name))),
    el("p", {}, s.onlyOwnerWhat),
    el("label", { class: "console-choice" }, trash, el("span", {}, s.toTrash)),
    el("label", { class: "console-choice" }, give, el("span", {}, s.toGive)),
    to,
    controls(go, no),
    said,
  );
  queueMicrotask(() => trash.focus());
  return box;
}
