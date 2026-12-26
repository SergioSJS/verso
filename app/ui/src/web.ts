// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The window in a browser, served by `verso serve` (ADR 0073): `web.html`
// is the app's own page with this script in place of `main.js`
// (`build-index.mjs --web`). It asks the server who is signed in, shows the
// page the address names — sign-in, the first admin's setup, an
// invitation, a reset, a device, the account, the admin page — or, for a
// person signed in, starts the window over the bridge (`web/bridge.ts`).

import { setByApp, setStateFallback, state, stateWasKept } from "./web/api";
import { offline } from "./web/offline/manager";
import { o } from "./web/offline/strings";
import type { HeldFolder } from "./web/offline/held";
import { currentFolderId, linkedNote, startBridge, startVisitorBridge } from "./web/bridge";
import { pullSettings, pushSettings } from "./web/settingsSync";
import { notice } from "./web/notice";
import { ensureClipboard } from "./web/clipboard";
import { plainHttpMark, plainHttpNotice } from "./web/plainHttp";
import { chooseFolder, devicePage, invitePage, pairPage, resetPage, setupPage, signInLinkPage, signInPage } from "./web/pages";
import { setLang, w } from "./web/strings";
import { setProver } from "./web/proof";
import { askProof } from "./web/proveDialog";
import { holdClicks } from "./earlyClicks";
import { watchDeskOnPhone } from "./deskOnPhone";
import { localSignInNotes, watchIfLocal, watchTableOffline } from "./web/localTable";
import { setPasskeysOffered } from "./web/passkeys";
import { afterFailedStart } from "./web/openingRefused";
import { tellStale } from "./web/staleBuild";

// A page passed through (the sign-in, an invitation taken) is replaced by
// the one it leads to: Back never comes to it again, spent.

// The folder button is on the page before the window's script, which this
// one imports only after the server said who is signed in: a click on it
// meanwhile is kept and made once the switcher is wired (the button shows
// it is busy until then).
watchDeskOnPhone();
const openHeld = holdClicks(document.getElementById("open"));

/** The window of a read link (ADR 0105): no account, no offline copy, no
 *  sync — the page the address names, asked of the server and shown only
 *  when the link opens (and its passphrase, if any, was proved). */
async function visitor(token: string): Promise<void> {
  const { readLinkGate, endedPage, rw } = await import("./web/readLink");
  const gate = await readLinkGate(token);
  if (!gate) return;
  document.documentElement.dataset.host = "server";
  document.documentElement.dataset.visitor = "link";
  startVisitorBridge(token, endedPage);
  // At a computer that serves (the gate says so), its table can go away
  // under the visitor too: the same offline page as a player's, asked of
  // the link's own gate — heard once the bridge is there, as a player's.
  watchIfLocal(gate.local, token);
  addEventListener("verso:role", (e) => (document.documentElement.dataset.role = (e as CustomEvent<string | null>).detail ?? ""));
  // A link to one note opens that note: there is nothing else to choose.
  // Heard before the window starts, which shows the folder as it does.
  const { note } = gate;
  // The window of a note link is named for the note: the tree must not
  // take that note for the root's folder note and hide it.
  if (note) document.documentElement.dataset.visitorNote = "1";
  const loaded = import("./main");
  addEventListener(
    "verso:folder-shown",
    () => {
      notice(rw().banner);
      if (note) void loaded.then((m) => m.openNote(note, false));
    },
    { once: true },
  );
  const window_ = await loaded;
  window_.installPageBack(() => location.href);
  tellStale(window_.serverUpdate);
  openHeld();
}

/** The window's address: the page's, naming the folder it shows now. */
function folderAddress(): string {
  const url = new URL(location.href);
  const id = currentFolderId();
  if (id) url.searchParams.set("folder", id);
  else url.searchParams.delete("folder");
  return url.href;
}

/** How many changes a page before this one kept when the server ended the
 *  session (`verso.heldWith`, offline/manager.ts), taken once; null when
 *  none did. */
function takeHeldEarlier(): number | null {
  try {
    const kept = sessionStorage.getItem("verso.heldWith");
    if (kept === null) return null;
    sessionStorage.removeItem("verso.heldWith");
    const n = Number(kept);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return null;
  }
}

async function start(): Promise<void> {
  // A read link's address opens the window for whoever holds it, with no
  // account to ask for (ADR 0105); nothing of the signed-in flow runs.
  if (location.pathname.startsWith("/r/")) {
    const token = decodeURIComponent(location.pathname.slice("/r/".length)).split("/")[0] ?? "";
    return visitor(token);
  }
  // The game master's view of his table as one player sees it (ADR 0110
  // item 13): the same window as a link's, through that player's eyes.
  if (location.pathname.startsWith("/v/")) {
    const token = decodeURIComponent(location.pathname.slice("/v/".length)).split("/")[0] ?? "";
    const { lensPage } = await import("./play/lensPage");
    return lensPage(token, async (board) => {
      const loaded = import("./main");
      // The player window opens the board it was asked for once the folder is shown (ADR 0121 T7b').
      if (board) addEventListener("verso:folder-shown", () => void loaded.then((m) => m.openNote(board, false)), { once: true });
      tellStale((await loaded).serverUpdate);
      openHeld();
    });
  }
  // Copying works over plain HTTP too, where the browser gives no
  // clipboard of its own (ADR 0073 item 6, amended 2026-10-16).
  ensureClipboard();
  // A sensitive action the server wants proved again asks here, on any
  // page (ADR 0083 item 6).
  setProver(askProof);
  // What this browser keeps for use offline (ADR 0092), opened first: the
  // page that opens with no network is told who it is from it.
  await offline.init();
  setStateFallback(() => offline.cachedState());
  const s = await state();
  setByApp(Boolean(s.local));
  setPasskeysOffered(s.passkeys !== false);
  setLang(s.account?.lang);
  /** Another account's changes kept on this browser, offered once the
   *  window is up. */
  let others: HeldFolder[] = [];
  if (stateWasKept()) {
    // Offline: the folders kept open the window; nothing else is asked.
    notice(offline.keptFolders().length > 0 ? o().startOffline : o().nothingKept);
  } else if (s.account) {
    void offline.rememberState({ ...s, csrf: null });
    // Signed in again after the server ended the session: the changes this
    // browser kept for this account go up now, judged by the server as any
    // sync's (ADR 0092 item 6, revised 2026-11-15); another account's are
    // offered as files, never sent as this one's (offline/heldDialog.ts).
    const sent = await offline.release(s.account.id).catch(() => 0);
    if (sent > 0) notice(o().heldSending(sent));
    others = await offline.heldElsewhere(s.account.id);
  } else {
    // A page before this one may have kept the changes, or begun to, when
    // its sync connection heard the session end (offline/manager.ts): its
    // count is said here, where the person reads it, never dropped in
    // silence. The same changes both times, so the larger count, not both.
    const earlier = takeHeldEarlier();
    if (offline.keptFolders().length > 0) {
      // The server says nobody is signed in here: the session ended (signed
      // out in another tab, or the server ended it). What this device kept
      // goes, but for the changes not sent, kept for the account until it
      // signs in again (ADR 0092 item 6, revised 2026-11-15).
      const held = await offline.hold().catch(() => earlier ?? 0);
      notice(o().heldByServer(Math.max(held, earlier ?? 0)), "error");
    } else if (earlier !== null) notice(o().heldByServer(earlier), "error");
  }
  const path = location.pathname;
  const token = (prefix: string) => decodeURIComponent(path.slice(prefix.length));
  if (path.startsWith("/invite/")) return invitePage(token("/invite/"), s.account);
  if (path.startsWith("/reset/")) return resetPage(token("/reset/"));
  if (path.startsWith("/signin-link/")) return signInLinkPage(token("/signin-link/"));
  if (path === "/setup") return setupPage();
  if (path === "/device") return devicePage(s.account);
  // "This app is a server" (ADR 0096, ADR 0117 D3 item 2): the owner's
  // phone is paired (the QR's address, or a code typed at /pair) where
  // this door pairs — on the network, and through the internet link (ADR
  // 0117 D5); a person invited signs in, on the network as through the
  // internet link.
  if (s.local && !s.account) {
    const pairing = s.pairing !== false;
    if (path === "/pair" && pairing) return pairPage(s.link === true);
    if (path !== "/signin") {
      location.replace(`/signin?next=${encodeURIComponent(path === "/pair" ? "/" : path + location.search)}`);
      return;
    }
    signInPage(false);
    localSignInNotes(pairing, s.passkeys !== false);
    return;
  }
  if (s.local && path === "/pair") {
    location.replace("/");
    return;
  }
  if (!s.account) {
    if (path !== "/signin") {
      location.replace(`/signin?next=${encodeURIComponent(path + location.search)}`);
      return;
    }
    return signInPage(s.mail);
  }
  if (path === "/signin") {
    location.replace("/");
    return;
  }
  // The administration is a console of its own (ADR 0077), served with or
  // without the window.
  if (path === "/admin" || path.startsWith("/admin/")) {
    if (!s.account.admin) {
      location.replace("/");
      return;
    }
    const { consolePage } = await import("./web/console");
    consolePage(s.account);
    return;
  }
  // The account is a section of the window's settings: its address opens
  // the window with the settings there.
  const section = path === "/account" ? "account" : null;
  // Without the window (`verso serve` without `--web`), the account on a
  // page of its own.
  if (!s.web) {
    const { settingsPage } = await import("./web/standalone");
    settingsPage(s.account, "account", w().noWeb);
    if (path !== "/account") history.replaceState(null, "", "/account");
    return;
  }
  if (path === "/account") history.replaceState(null, "", "/");
  document.documentElement.dataset.host = "server";
  await pullSettings(s.account);
  // A change the account kept refusing is said, in the window's own toast
  // (imported later, for the reason given at plainHttpNotice below).
  pushSettings((title, sentence) => void import("./main").then((m) => m.flash("warning", title, sentence)));
  // Ask the browser to keep this site's storage (ADR 0073 item 8): WebKit
  // is likelier to grant it to a page installed on the home screen; a
  // refusal changes nothing today, when nothing is kept offline.
  void navigator.storage?.persist?.().catch(() => false);
  startBridge(chooseFolder);
  // A computer that serves: its table can go away under the window (the
  // computer off, asleep, the link ended), said as the table offline.
  if (s.local) watchTableOffline();
  // The window's toast, through the window's own module: ./notify, imported
  // here (statically, or as an entry of its own), takes the window's modules
  // in an order where main.ts runs before settings.ts — the sign-in never
  // drew, or the window broke on a setting not yet made (2026-11-21).
  void plainHttpNotice((title, sentence) => import("./main").then((m) => m.flash("info", title, sentence)));
  plainHttpMark();
  // The reader's role is shown by the closed lock beside the folder's name
  // (screen/frame.ts), not by a line at the top (maintainer, 2026-10-23).
  addEventListener("verso:role", (e) => {
    const next = currentFolderId() ? (e as CustomEvent<string | null>).detail : null;
    document.documentElement.dataset.role = next ?? "";
  });
  const window_ = await import("./main");
  // Back on a phone goes back inside the window (screen/browserBack.ts).
  window_.installPageBack(folderAddress);
  tellStale(window_.serverUpdate);
  // The file list's foot is the window's (screen/frame.ts): its mark now.
  plainHttpMark();
  openHeld();
  if (others.length > 0) {
    const me = s.account.id;
    void window_.started
      .catch(() => undefined)
      .then(() => import("./web/offline/heldDialog"))
      .then((m) => m.offerHeld(others, me));
  }
  // A link's note (`/?folder=…&note=…`) opens as a tab once its folder is
  // shown — if the person sees it. One they do not (hidden from them, not
  // there, outside the folder) opens nothing and is named nowhere: the
  // folder alone, as a hidden note's read answers "not found" (ADR 0113).
  void window_.started.then(() => {
    const note = linkedNote();
    if (!note) return;
    if (window_.allNotes.includes(note) || window_.allFiles.includes(note)) window_.openNote(note, false);
  }, () => undefined);
  if (section) {
    const { loadCan } = await import("./can");
    await loadCan();
    window_.settingsDialog.show(section);
  }
}

// A page left while it still loads (a link followed, a reload) has its
// module imports cut short: that is not a failure to report.
let leaving = false;
addEventListener("pagehide", () => (leaving = true));
addEventListener("beforeunload", () => (leaving = true));

/** The tab's own reloads after a failed start (web/openingRefused.ts). */
const RELOADS = "verso.reloadsAfterFailure";

void start().catch((e: unknown) => {
  if (leaving) return;
  console.error(e);
  // A file of the window that did not come (refused, cut), or anything else
  // that stopped the start: never a blank page. Loaded again by itself a
  // few times a minute, said; past them, the person is asked to reload.
  let kept: unknown = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(RELOADS) ?? "null");
  } catch {
    kept = null;
  }
  const next = afterFailedStart(Date.now(), kept);
  try {
    sessionStorage.setItem(RELOADS, JSON.stringify(next.recent));
  } catch {
    // No storage: the page still says what happened.
  }
  if (next.reload) {
    notice(w().failedReloading, "error", true);
    // The main script has one name in every build: a copy the browser kept
    // of the build before asks for pieces that are gone, and a reload alone
    // asks for it again. Fetched anew, it is the one the reload finds.
    void fetch("/main.js", { cache: "reload", signal: AbortSignal.timeout(5000) }).catch(() => undefined).finally(() => setTimeout(() => location.reload(), 3000));
  } else {
    notice(w().failedReload, "error", true);
  }
});
