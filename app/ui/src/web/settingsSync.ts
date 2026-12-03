// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The person's settings with the account, on a server (ADR 0073 item 5;
// ADR 0070, the person's layer): the theme, the language, the keys, remote
// content and the approved embed origins — the reader's choice, never the
// note's author's (the maintainer's answer I of 2026-10-09) — follow the
// person to every browser they sign in from. Read into the window's
// storage before the window starts; written back a moment after each
// change. Only the account's: the settings this browser keeps say whose
// they are — this server and the account's id — and another account's,
// or none known, are dropped before the window reads them, and on
// sign-out; what one person approved (an embed origin, a page let into
// the notes) never reaches another who signs in here.

import { api, ApiError } from "./api";

const KEY = "verso.settings";
/** Whose the settings under `KEY` are: this server's origin and the
 *  account's id. */
const OWNER = "verso.settings.account";

function owner(account: { id: string }): string {
  return `${location.origin} ${account.id}`;
}

/** The account's settings as last read or written here, and their
 *  revision (`null`: not known, read before writing). A write names the
 *  revision it is made over; the server refuses one made over another, so
 *  a browser on its start-up copy never undoes what another changed since
 *  (an embed origin revoked on the phone, approved again by the laptop's
 *  next change of language). */
let account: { text: string | null; revision: string | null } = { text: null, revision: null };
/** This window's settings as they were when they last matched what was
 *  written (or read): what changed since is this window's to write, and
 *  only that. `null`: everything here is (the account held none). */
let base: string | null = null;

const parsed = (text: string | null): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text ?? "{}");
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** The settings this window changed from `before` to `after`, laid over the
 *  account's `kept`: a setting changed elsewhere since stays as it is
 *  there. `null` when this window changed nothing. */
export function laidOver(kept: string | null, before: string | null, after: string): string | null {
  const was = before === null ? null : parsed(before);
  const now = parsed(after);
  const changed = [...new Set([...Object.keys(was ?? {}), ...Object.keys(now)])].filter(
    (k) => was === null || JSON.stringify(was[k]) !== JSON.stringify(now[k]),
  );
  if (changed.length === 0) return null;
  const out = parsed(kept);
  for (const k of changed) {
    if (k in now) out[k] = now[k];
    else delete out[k];
  }
  return JSON.stringify(out);
}

/** The account's settings into this browser, before the window reads them;
 *  another account's, kept here before, dropped first. */
export async function pullSettings(who: { id: string }): Promise<void> {
  account = { text: null, revision: null };
  base = null;
  try {
    if (localStorage.getItem(OWNER) !== owner(who)) {
      localStorage.removeItem(KEY);
      localStorage.setItem(OWNER, owner(who));
    }
  } catch {
    // No storage: nothing kept, nothing to carry over.
    return;
  }
  try {
    const kept = await api<{ settings: string | null; revision?: string }>("GET", "/api/me/settings");
    account = { text: kept.settings, revision: kept.revision ?? null };
    if (kept.settings) {
      localStorage.setItem(KEY, kept.settings);
      base = kept.settings;
    }
  } catch {
    // The server could not answer: this browser's own stand, the account's;
    // only what this window changes in it is written back, over the
    // account's as read then.
    try {
      base = localStorage.getItem(KEY) ?? "{}";
    } catch {
      base = "{}";
    }
  }
}

/** On sign-out: this browser keeps nothing of the account's settings. */
export function forgetSettings(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OWNER);
  } catch {
    // No storage: nothing kept.
  }
}

let timer = 0;

/** Each change written back to the account, a moment after the last; at
 *  once when the window asks (`verso:settings-flush`: a page about to
 *  reload, ADR 0094 item 10), then `verso:settings-pushed`. */
export function pushSettings(): void {
  const write = async (): Promise<void> => {
    let text: string | null = null;
    try {
      text = localStorage.getItem(KEY);
    } catch {
      return;
    }
    if (!text) return;
    // Over a revision that is no longer the account's: refused, read again
    // and laid over anew — a few times at most.
    for (let tries = 0; tries < 3; tries++) {
      if (account.revision === null) {
        const kept = await api<{ settings: string | null; revision?: string }>("GET", "/api/me/settings");
        account = { text: kept.settings, revision: kept.revision ?? null };
      }
      const settings = laidOver(account.text, base, text);
      if (settings === null) {
        base = text;
        return;
      }
      try {
        const wrote = await api<{ revision?: string } | null>("PUT", "/api/me/settings", { settings, base: account.revision ?? undefined });
        account = { text: settings, revision: wrote?.revision ?? null };
        base = text;
        return;
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 409)) throw e;
        account.revision = null;
      }
    }
  };
  // One write at a time: a change made while one is under way goes after it.
  let under: Promise<void> = Promise.resolve();
  const push = (): Promise<void> => (under = under.then(() => write().catch(() => undefined)));
  addEventListener("verso:settings-saved", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void push(), 800);
  });
  addEventListener("verso:settings-flush", () => {
    clearTimeout(timer);
    void push().finally(() => dispatchEvent(new Event("verso:settings-pushed")));
  });
}
