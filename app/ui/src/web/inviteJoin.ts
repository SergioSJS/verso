// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An account that already exists accepts an invitation (ADR 0074 item 4,
// 2026-10-23): signed in already, one button; not signed in, the sign-in
// fields on the invitation's own page, then the join.

import { ApiError, api, setCsrf, type Account } from "./api";
import { el, field, form } from "./form";
import { w } from "./strings";

type Offer = { email: string | null };

function explain(e: unknown): string {
  return e instanceof ApiError ? e.said : w().failed;
}

const join = (token: string, name?: string) =>
  api<{ open?: string | null }>("POST", `/api/invite/${encodeURIComponent(token)}/join`, name === undefined ? {} : { name });

const nameTaken = (e: unknown): boolean => e instanceof ApiError && e.code === "name_taken";

/** Someone at the table already goes by the account's name (decided
 *  2026-12-06): a name is the account's, the same at every table, so the
 *  page says so and asks another, which joins and becomes the account's.
 *  Nobody is turned away. */
function renameToJoin(token: string, current: string): HTMLElement {
  const s = w();
  const name = field(s.inviteNewName, "text", { autocomplete: "nickname", required: "" });
  const f = form([name], s.inviteRenameJoin, async () => {
    location.replace(landing((await join(token, name.input.value.trim())).open));
  }, explain);
  const block = el("div", { class: "web-block" }, el("p", { class: "web-lead", role: "status" }, s.inviteRenameWhy(current)), f.form);
  queueMicrotask(() => name.input.focus());
  return block;
}

/** The join, or, its name taken at the table, the question for another
 *  in place of `block`. */
async function joinOrRename(token: string, block: HTMLElement, current: string): Promise<void> {
  try {
    location.replace(landing((await join(token)).open));
  } catch (e) {
    if (!nameTaken(e)) throw e;
    block.replaceWith(renameToJoin(token, current));
  }
}

/** Where the page goes once the invitation is taken: the folder or share
 *  just joined, open (the table the person came for), else the home. The
 *  invitation's address is replaced, not left behind: used, it only says so
 *  (the VTT review of 2026-12-22). */
export function landing(open: unknown): string {
  return typeof open === "string" && open !== "" ? `/?folder=${encodeURIComponent(open)}` : "/";
}

/** "I am not them": the session ends and the page opens again, signed out. */
function notMe(label: string): HTMLButtonElement {
  const b = el("button", { type: "button", class: "web-link" }, label);
  b.addEventListener("click", () => {
    void api("POST", "/api/signout", {})
      .catch(() => undefined)
      .then(() => location.reload());
  });
  return b;
}

/** For someone signed in: the table as themselves, or the way out. */
export function signedInJoin(token: string, offer: Offer, account: Account): HTMLElement {
  const s = w();
  const other = offer.email !== null && offer.email.trim().toLowerCase() !== account.email.trim().toLowerCase();
  if (other) {
    return el("div", { class: "web-block" }, el("p", { class: "web-lead" }, s.inviteOtherAccount(offer.email ?? "", account.email)), notMe(s.inviteNotMe));
  }
  const f = form([], s.inviteJoinAs(account.name), () => joinOrRename(token, block, account.name), explain);
  const block = el("div", { class: "web-block" }, f.form, notMe(s.inviteNotMe));
  return block;
}

/** For someone with an account who is not signed in here. `known`: the
 *  e-mail typed in the new account's form, and why the page is here. */
export function signInJoin(token: string, offer: Offer, known?: { email: string; why: string }): HTMLElement {
  const s = w();
  const email = field(s.email, "email", { autocomplete: "username", required: "" });
  if (known) email.input.value = known.email;
  if (offer.email) {
    email.input.value = offer.email;
    email.input.setAttribute("readonly", "");
  }
  const password = field(s.password, "password", { autocomplete: "current-password", required: "" });
  const f = form([email, password], s.inviteSignIn, async () => {
    const r = await api<{ csrf: string; account?: Account }>("POST", "/api/signin", { email: email.input.value, password: password.input.value });
    setCsrf(r.csrf);
    await joinOrRename(token, block, r.account?.name ?? email.input.value);
  }, explain);
  if (known) f.error.textContent = known.why;
  const block = el("div", { class: "web-block" }, f.form);
  return block;
}

/** Whether someone has used Verso with an account in this browser: it keeps
 *  the folder last open here (main.ts's), which a new player's has not. */
export function knownBrowser(): boolean {
  try {
    return localStorage.getItem("verso.lastFolder") !== null;
  } catch {
    return false;
  }
}

/** The two ways in for someone not signed in, one at a time: a new player's
 *  account first (it used to be the other's form on top, and new players
 *  typed the password they wanted there; the VTT review of 2026-12-22), the
 *  account they have first where this browser knew one; the other a link. */
export function waysIn(create: () => HTMLElement, signIn: (known?: { email: string; why: string }) => HTMLElement, first: "create" | "signin", drawn: (which: "create" | "signin") => void): { el: HTMLElement; toSignIn: (known: { email: string; why: string }) => void } {
  const s = w();
  const box = el("div", { class: "web-ways" });
  // The new account's form is one: what was typed stays when she comes back.
  let made: HTMLElement | null = null;
  const show = (which: "create" | "signin", known?: { email: string; why: string }, focus = true): void => {
    const other = el("button", { type: "button", class: "web-link web-way" }, which === "create" ? s.inviteHaveAccount : s.inviteCreateTitle);
    other.addEventListener("click", () => show(which === "create" ? "signin" : "create"));
    box.dataset["way"] = which;
    box.replaceChildren(which === "create" ? (made ??= create()) : signIn(known), other);
    drawn(which);
    if (focus) [...box.querySelectorAll<HTMLInputElement>("input:not([readonly])")].find((i) => i.value === "")?.focus();
  };
  show(first, undefined, false);
  return { el: box, toSignIn: (known) => show("signin", known) };
}
