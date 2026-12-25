// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A server's folder deleted from the server by its owner (ADR 0123): the
// dialog that asks — who loses access, what stops, that devices keep their
// files, the folder's name typed — and the folder trash, where the owner
// restores a folder as it was or deletes it for good now. The same pieces
// in the desktop app (the folder menu, Settings › Servers) and in a browser
// (the folder menu, the list of folders); the server decides who may, and
// asks for a fresh proof (ADR 0083 item 6), which is asked here on the
// spot, on that server.

import { commands, type ContractError, type DeletedServerFolder, type FolderDeletion } from "./bindings";
import { asDialog, closed, opened } from "./dialogs/a11y";
import { h } from "./dom";
import { errorSentence } from "./errors";
import { fb } from "./folderBinStrings";
import { flash } from "./notify";
import { LANG, LOCALE } from "./strings";
import { withServerProof } from "./serverProof";
import { ApiError } from "./web/api";
import { pageProver, type Prover } from "./web/proof";
import { proofDialog } from "./web/proveDialog";
import { setLang } from "./web/strings";

type Answer<T> = { status: "ok"; data: T } | { status: "error"; error: ContractError };

const inBrowser = (): boolean => document.documentElement.dataset["host"] === "server";

/** Who asks for a fresh proof on the server at `url`: a browser's page
 *  asks itself (`web/api.ts`); the app asks the password and sends it to
 *  that server (`server_prove_at`), wherever the window is. */
function proverFor(url: string): Prover | null {
  if (inBrowser()) return pageProver();
  return () => {
    setLang(LANG.toLowerCase().startsWith("pt") ? "pt" : "en");
    return proofDialog({
      password: async (typed) => {
        const r = await commands.serverProveAt(url, typed);
        if (r.status === "error") throw new ApiError(r.error.kind === "refused" ? 403 : 500, r.error.kind === "refused" ? "signin_failed" : "failed", r.error.message, null);
      },
      passkey: null,
    });
  };
}

function proved<T>(url: string, call: () => Promise<Answer<T>>): Promise<Answer<T>> {
  return withServerProof(call, proverFor(url));
}

function said(e: ContractError): string {
  if (e.kind === "prove_first") return fb.proveCancelled;
  if (e.message.includes("type the folder's name")) return fb.mismatch;
  return errorSentence(e);
}

function day(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });
}

/** The dialog layer the window's other dialogs use (`shares.ts`). */
function layer(titleText: string, close: () => void): { overlay: HTMLElement; dialog: HTMLElement } {
  const overlay = h("div", "quick share-overlay");
  const dialog = h("div", "web-dialog share-dialog folder-bin-dialog");
  overlay.append(dialog);
  const title = h("h2", "web-dialog-title", titleText);
  title.id = "folder-bin-title";
  dialog.append(title);
  asDialog(overlay, "", close, title.id);
  return { overlay, dialog };
}

/** A field for the folder's name, and whether what is typed is it. */
function nameField(name: string, label: string): { box: HTMLElement; input: HTMLInputElement; matches: () => boolean } {
  const box = h("div", "folder-bin-name");
  const l = h("label", "", label);
  const input = h("input");
  input.type = "text";
  input.id = `folder-bin-name-${Math.random().toString(36).slice(2)}`;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("keydown", (e) => e.stopPropagation());
  l.htmlFor = input.id;
  box.append(l, input);
  return { box, input, matches: () => input.value.trim() === name };
}

/** The dialogs of [`deleteServerFolder`] on the screen, by their folder. */
const asking = new Map<string, Promise<boolean>>();

/** Ask, and delete the server's folder `folder` of `url` from the server
 *  into its folder trash. True once deleted. Asked again with the question on
 *  the screen (a second click, before it was drawn), it is the same one. */
export function deleteServerFolder(url: string, folder: string): Promise<boolean> {
  const key = `${url} ${folder}`;
  const open = asking.get(key);
  if (open) return open;
  const asked = askToDelete(url, folder).finally(() => asking.delete(key));
  asking.set(key, asked);
  return asked;
}

function askToDelete(url: string, folder: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const close = (done: boolean) => {
      overlay.remove();
      closed(overlay);
      if (!settled) resolve(done);
      settled = true;
    };
    const { overlay, dialog } = layer(fb.loading, () => close(false));
    const title = dialog.querySelector("h2") as HTMLElement;
    const body = h("div", "folder-bin-body");
    const status = h("p", "share-status");
    status.setAttribute("role", "status");
    const footer = h("div", "web-actions share-actions");
    const cancel = h("button", "btn quiet", fb.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", () => close(false));
    const go = h("button", "btn danger", fb.confirm);
    go.type = "button";
    go.disabled = true;
    footer.append(cancel, go);
    dialog.append(body, status, footer);
    document.body.append(overlay);
    opened(overlay);
    cancel.focus();
    void commands.serverFolderDeletion(url, folder).then((r) => {
      if (r.status !== "ok") {
        status.textContent = said(r.error);
        return;
      }
      const d: FolderDeletion = r.data;
      title.textContent = fb.title(d.name);
      const facts = h("ul", "folder-bin-facts");
      const fact = (text: string) => facts.append(h("li", "", text));
      fact(fb.people(d.people, d.members, d.share_people));
      if (d.tables > 0) fact(fb.tables(d.tables));
      if (d.read_links > 0) fact(fb.readLinks(d.read_links));
      fact(fb.devices);
      const typed = nameField(d.name, fb.typeName(d.name));
      typed.input.addEventListener("input", () => (go.disabled = !typed.matches()));
      typed.input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && typed.matches()) go.click();
      });
      body.replaceChildren(h("p", "", fb.lead(d.days)), facts, typed.box);
      typed.input.focus();
      go.addEventListener("click", () => {
        if (!typed.matches()) return;
        go.disabled = true;
        void proved(url, () => commands.serverFolderDelete(url, folder, typed.input.value.trim())).then((done) => {
          if (done.status !== "ok") {
            status.textContent = said(done.error);
            go.disabled = !typed.matches();
            return;
          }
          const until = d.days > 0 ? day(Date.now() / 1000 + d.days * 86400) : null;
          flash("info", fb.deleted(d.name), inBrowser() ? fb.deletedWhyWeb(until) : fb.deletedWhy(until));
          close(true);
        });
      });
    });
  });
}

/** The window's own folder deleted from its server (the folder menu): the
 *  server and the folder's id there, as the window reaches them now. */
export async function deleteThisFolder(): Promise<void> {
  const r = await commands.windowServer();
  if (r.status !== "ok" || !r.data) return flash("error", fb.menu.replace("…", ""), fb.notReached);
  await deleteServerFolder(r.data.url, r.data.folder);
}

/** The folder trash of the server at `url` as `deleted` lists it, or none
 *  when it is empty: each folder with who deleted it and when it goes for
 *  good; its owner's with *Restore* and *Delete now* (its name typed).
 *  `changed` draws the list again after either. */
export function folderTrash(url: string, deleted: DeletedServerFolder[], changed: () => void): HTMLElement | null {
  if (deleted.length === 0) return null;
  const section = h("section", "folder-trash");
  const head = h("h4", "folder-trash-title", fb.trash);
  head.id = `folder-trash-${url.replace(/[^a-z0-9]/gi, "-")}`;
  section.setAttribute("aria-labelledby", head.id);
  const status = h("p", "folder-trash-said");
  status.setAttribute("role", "status");
  const list = h("ul", "folder-trash-list");
  for (const f of deleted) {
    const li = h("li", "folder-trash-row");
    li.dataset["folder"] = f.id;
    const text = h("div", "folder-trash-text");
    const when = [fb.by(f.by ?? null, day(f.deleted ?? 0)), f.purge ? fb.until(day(f.purge)) : fb.forever, ...(f.owner ? [] : [fb.notYours])].join(" · ");
    text.append(h("span", "folder-trash-name", f.name), h("small", "folder-trash-when", when));
    const acts = h("div", "folder-trash-actions");
    li.append(text, acts);
    if (f.owner) {
      const back = h("button", "btn", fb.restore);
      back.type = "button";
      back.setAttribute("aria-label", fb.restoreNamed(f.name));
      back.addEventListener("click", () => {
        back.disabled = true;
        void commands.serverFolderRestore(url, f.id).then((r) => {
          back.disabled = false;
          if (r.status !== "ok") return void (status.textContent = said(r.error));
          flash("success", fb.restore, fb.restored(f.name));
          changed();
        });
      });
      const now = h("button", "btn quiet danger", fb.purge);
      now.type = "button";
      now.setAttribute("aria-label", fb.purgeNamed(f.name));
      now.addEventListener("click", () => {
        const ask = h("div", "share-ask folder-trash-ask");
        ask.setAttribute("role", "group");
        ask.setAttribute("aria-label", fb.purgeNamed(f.name));
        const typed = nameField(f.name, fb.purgeAsk(f.name));
        const yes = h("button", "btn danger", fb.purgeYes);
        yes.type = "button";
        yes.disabled = true;
        const no = h("button", "btn quiet", fb.cancel);
        no.type = "button";
        typed.input.addEventListener("input", () => (yes.disabled = !typed.matches()));
        no.addEventListener("click", () => {
          ask.remove();
          now.hidden = false;
          now.focus();
        });
        yes.addEventListener("click", () => {
          yes.disabled = true;
          void proved(url, () => commands.serverFolderPurge(url, f.id, typed.input.value.trim())).then((r) => {
            if (r.status !== "ok") {
              yes.disabled = !typed.matches();
              return void (status.textContent = said(r.error));
            }
            flash("info", fb.purge, fb.purged(f.name));
            changed();
          });
        });
        ask.append(typed.box, yes, no);
        now.hidden = true;
        li.append(ask);
        typed.input.focus();
      });
      acts.append(back, now);
    }
    list.append(li);
  }
  section.append(head, h("p", "settings-hint", fb.trashLead), list, status);
  return section;
}
