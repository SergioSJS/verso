// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Several people in one file (ADR 0073 item 7; ADR 0082 item 12, decided
// 2026-10-12: a note, any text file, a board). Several people in one note: where the side the window
// talks to can do it (`capabilities`: `collab`, a server), a note opened
// for editing joins the server's room — a Yjs document bound to the
// editor by y-codemirror.next. The window's edits go to the room, the
// others' come from it, and the server writes the file; the window still
// says when its text is saved and shows a conflict when the disk changed
// while edits waited.
//
// A folder of this computer that syncs with a server (ADR 0082) has the
// same rooms while its sync's link is up — `capabilities` says `collab`
// then, with `host: desktop`. Such a note is live, and goes local when the
// link drops or sync pauses: the tab keeps its text and its Yjs document,
// saves on this computer, and comes back into the room when the link does
// (`verso:sync-state`, from the status the sync says).

import { joinsNothing } from "./joinAnswer";
import { lensOn } from "./lensOn";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Prec, type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { yCollab, ySyncAnnotation, yUndoManagerKeymap } from "y-codemirror.next";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import { commands, type Capabilities, type CollabJoin, type CollabOracle, type CollabRoll, type CollabState, type CollabUpdate } from "./bindings";
import { ValueWrites } from "./collabValue";
import { valueWritten } from "./live/valueWritten";
import { redact } from "./errorKinds";
import { oldServerOf } from "./oldServer";
import { note } from "./report";
import { baseOf, type Held, joined } from "./roomHandover";
import type { RoomSide, TextChange, VisitedRoom } from "./roomWrites";
import { timed } from "./slowOps";
import { UpdateQueue } from "./updateQueue";
import { tableMadeText } from "./tableMade";

let capabilities: Promise<Capabilities | null> | null = null;

/** What the side the window talks to can do, asked once. */
export function sideCan(): Promise<Capabilities | null> {
  capabilities ??= commands.capabilities().then((r) => (r.status === "ok" ? r.data : null));
  return capabilities;
}

/** Ask again (the person's role in the folder changed). */
export function forgetCapabilities(): void {
  capabilities = null;
}

export async function canCollab(): Promise<boolean> {
  return (await sideCan())?.can.includes("collab") ?? false;
}

/** Whether a file opened here now would go into a room: the side keeps
 *  them, and a synced folder's are not kept local by the person. */
export async function roomsHere(): Promise<boolean> {
  return (await canCollab()) && (!(await syncedSide()) || liveAllowed());
}

/** Why a synced folder's note is local now (ADR 0082 item 14); `old`, a
 *  board with a scene its server is too old to have. */
export type LocalWhy = "offline" | "paused" | "off" | "setting" | "old";

/** Whether the app kept a scene from a server that would show it whole to
 *  its players (`oldServer.ts`). */
const sceneKept = (message: string): boolean => oldServerOf(message)?.of === "scene";

/** The window's folder's sync, as `verso:sync-state` says it. */
export type SyncState = { on: boolean; state: string; role: string; live: boolean };

let syncState: SyncState | null = null;

/** Whether the synced folder's rooms can be reached now (the last answer of
 *  `follow`). */
let roomsOk = false;
/** What a rejoin waits, ms, after the link was not ready: grows, then stays. */
const REJOIN_WAITS = [1500, 4000, 10000, 30000, 60000];

/** Paths whose join is pending: it answered `unavailable` while the link
 *  was said to be up (the status says connected a moment before the host's
 *  live link is), or it never ran because the link was down. How many times
 *  it was asked again, and the timer of the next wait. A join that answered
 *  read_only, a refusal, or that the person turned off is not pending. */
type Pending = { tries: number; timer: number; logged: boolean; busy: boolean };
const pending = new Map<string, Pending>();
/** What a tab answers when told its join may be asked again: it started a
 *  join, it is busy (unsaved text, a load under way) and is asked again after
 *  the next wait, or it is gone (closed, on another file, or in its room). */
export type JoinAnswer = "started" | "busy" | "gone";
const retryListeners = new Set<(path: string) => JoinAnswer>();
export function onJoinRetry(fn: (path: string) => JoinAnswer): () => void {
  retryListeners.add(fn);
  return () => retryListeners.delete(fn);
}

/** Whether the join of `path` is pending: only such a tab is told to join
 *  again, never a tab that holds no room for another reason (mixed line
 *  ends, a reader, a kind no room takes). */
export function joinPending(path: string): boolean {
  return pending.has(path);
}

function logInfo(line: string): void {
  void commands.logWrite("INFO", line).catch(() => undefined);
}

function markPending(path: string): void {
  if (!pending.has(path)) pending.set(path, { tries: 0, timer: 0, logged: false, busy: false });
}

function scheduleJoin(path: string): void {
  const w = pending.get(path);
  if (!w) return;
  window.clearTimeout(w.timer);
  const wait = REJOIN_WAITS[Math.min(w.tries, REJOIN_WAITS.length - 1)] ?? 60000;
  const timer = window.setTimeout(() => {
    if (pending.get(path)?.timer === timer) fireJoin(path);
  }, wait);
  w.timer = timer;
}

/** The wait is over, or the link is back: each tab is told. A tab that
 *  started a join settles or reschedules it itself; busy ones are asked
 *  after the next wait; with nobody left to join, the path is let go. */
function fireJoin(path: string): void {
  const w = pending.get(path);
  if (!w) return;
  w.timer = 0;
  if (!roomsOk) return;
  w.tries++;
  const answers = [...retryListeners].map((fn) => fn(path));
  // A busy sibling (a split view's other tab) is asked again whatever the
  // others did: when one joins first, the sibling finds its session and
  // shares it, which ends the path's chain.
  w.busy = answers.includes("busy");
  if (w.busy) return scheduleJoin(path);
  if (answers.includes("started")) return;
  pending.delete(path);
}

/** A tab's retry found its file gone: nothing to ask again for it. */
export function joinGiveUp(path: string): void {
  if (!pending.get(path)?.busy) joinNotPending(path);
}

/** A tab's retry stopped before it reached the join (it was busy or the
 *  person typed): asked again after the next wait. */
export function joinBusy(path: string): void {
  // (the join may have answered and the tab let it go: pending again)
  markPending(path);
  if (roomsOk) scheduleJoin(path);
}

function joinNotReady(path: string): void {
  markPending(path);
  const w = pending.get(path);
  if (w && !w.logged) {
    w.logged = true;
    logInfo(`collab_join ${path}: the link is not ready; asking again`);
  }
  scheduleJoin(path);
}

function joinSettled(path: string): void {
  const w = pending.get(path);
  if (!w) return;
  if (w.logged) logInfo(`collab_join ${path}: joined after ${w.tries} retries`);
  w.logged = false;
  // A busy sibling tab still waits to share this room: its ask stays.
  if (w.busy) return;
  window.clearTimeout(w.timer);
  pending.delete(path);
}

function joinNotPending(path: string): void {
  const w = pending.get(path);
  if (w) window.clearTimeout(w.timer);
  pending.delete(path);
}

/** The link went down: no timer runs meanwhile; the way back asks. */
function pauseJoinRetries(): void {
  for (const w of pending.values()) {
    window.clearTimeout(w.timer);
    w.timer = 0;
  }
}

/** Whether the server let the person edit this synced note, though they
 *  only read the folder (ADR 0113 S8): access.ts says, from what the host
 *  heard; a reader of the folder is a typist of a note they edit. */
let syncedMay: (path: string) => boolean = () => false;
export function setSyncedMay(fn: (path: string) => boolean): void {
  syncedMay = fn;
}

/** Whether the person lets this folder's notes be live (item 15). */
function liveAllowed(): boolean {
  return syncState?.live ?? true;
}

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** What the note's tab hears of its room. */
export type CollabHandlers = {
  saved: (revision: string) => void;
  conflict: () => void;
  /** The room is gone: the tab reads the note again — `lost` when text
   *  typed while the connection was down could not go along, `rejected`
   *  when the room refused an edit (the connection never dropped),
   *  `typed` when what was typed goes over the text of the room there is
   *  now. `held`: what was typed, and over which text (roomHandover.ts);
   *  with `lost`, over the last text the old room had. */
  closed: (why?: ClosedWhy, held?: Held) => void;
  /** Someone else's edit arrived: the reading view may be stale. */
  remote: () => void;
  /** Heard just before `closed`: a table was made in the folder, and this
   *  window of a share joins again as a player (ADR 0081 item 11). */
  tableMade?: () => void;
  /** A synced folder's note went local, its text kept (ADR 0082 item 8). */
  local?: (why: LocalWhy) => void;
  /** Back in the same room, what was typed meanwhile merged (item 9). */
  live?: () => void;
  /** Back, but the room is another: the tab reads the note anew after
   *  sync compared its text from the base (item 9). */
  anew?: () => void;
  /** The room refused an edit of a board and the window took the room's
   *  state in again, in place: said once per refused change. `why` is the
   *  room's answer (a token's move: blocked, paused, ADR 0121 T10). */
  refused?: (why: string) => void;
  /** Who else is in the note changed. */
  presence?: () => void;
  /** Before going back into the room: what the tab typed out of it is
   *  saved here first, so that sync knows it for the tab's own. `false`: it
   *  could not be. */
  settle?: () => Promise<boolean | void>;
};

/** Why a room closed under its tab, when the tab says something of it:
 *  `lost`, the connection dropped and what was typed meanwhile could not
 *  go along; `typed`, it can: the file is as the old room left it;
 *  `rejected`, the room refused an edit; `refused`, a board in a shadow
 *  refused over and over and stopped. */
export type ClosedWhy = "lost" | "typed" | "rejected" | "refused";

/** What a room's holder hears of the window's link (`watchDown`): out of
 *  reach, back in the room, an edit tried meanwhile. */
export type DownNews = "down" | "up" | "tried";

/** Whether a `server-gone` says the window's link to its server is down
 *  now (the host tries again by itself): a drop, or a try that found the
 *  server out of reach. Not an end — a session, a folder, a closed table —
 *  each said and handled as itself. */
export function linkDropped(what: string): boolean {
  return what === "connection" || what === "unreachable";
}

/** Whether the room refused an update because it no longer held this
 *  window (`collab.rs`, "join the note first"; "join the board first"):
 *  not the edit's fault — the window joins again and sends it again. */
export function outOfRoom(why: string): boolean {
  return why.startsWith("join the note first") || why.startsWith("join the board first");
}

/** The most often a window sends its presence (its pointer, its
 *  selection), in ms: the latest only. */
const PRESENCE_EVERY = 100;
/** How long a person gone from the room's presence is still named (a room
 *  joined anew loses everyone's presence for a moment). */
const PRESENCE_GRACE_MS = 5000;
/** How long everyone is still named when a presence lapsed by itself, no
 *  leave heard: it may be this window's own link that died, and its watch
 *  (web/linkWatch.ts) says so within this. */
const LAPSED_GRACE_MS = 12_000;
/** And once the link is back: each window renews its presence within 15 s,
 *  and none is told again before. */
const BACK_GRACE_MS = 20_000;

export const REMOTE = "remote";
/** A colour for each person, from their name. */
// Eight hues far apart (the real-app test of 2026-11-21, UX 8: two players'
// marks looked alike — two browns and an olive), each dark enough for a
// white letter on it and a ring on the light paper, light enough on the dark.
const COLORS = ["#c2410c", "#277536", "#1864ab", "#862e9c", "#c2255c", "#0b7285", "#856100", "#5f3dc4"];

/** The colour of a person's cursor in a note, from their name: the table's
 *  roster shows the same one (ADR 0107 item 8). */
export function presenceColor(user: string): string {
  let hash = 0;
  for (const c of user) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length] ?? "#c2410c";
}

/** Every holder's handlers as one: each event told to each holder of the
 *  session — a note's tab and a board's card on the same note, in one
 *  window, share the window's one place in the room. An event no holder
 *  hears is none. */
function fanOut(holders: Set<CollabHandlers>): CollabHandlers {
  const all = (): CollabHandlers[] => [...holders];
  const some = <K extends keyof CollabHandlers>(k: K): CollabHandlers[] => all().filter((h) => h[k] !== undefined);
  return {
    saved: (revision) => all().forEach((h) => h.saved(revision)),
    conflict: () => all().forEach((h) => h.conflict()),
    closed: (why, held) => all().forEach((h) => h.closed(why, held)),
    remote: () => all().forEach((h) => h.remote()),
    get local() {
      const hs = some("local");
      return hs.length ? (why: LocalWhy) => hs.forEach((h) => h.local?.(why)) : undefined;
    },
    get live() {
      const hs = some("live");
      return hs.length ? () => hs.forEach((h) => h.live?.()) : undefined;
    },
    get anew() {
      const hs = some("anew");
      return hs.length ? () => hs.forEach((h) => h.anew?.()) : undefined;
    },
    get tableMade() {
      const hs = some("tableMade");
      return hs.length ? () => hs.forEach((h) => h.tableMade?.()) : undefined;
    },
    get refused() {
      const hs = some("refused");
      return hs.length ? (why: string) => hs.forEach((h) => h.refused?.(why)) : undefined;
    },
    get presence() {
      const hs = some("presence");
      return hs.length ? () => hs.forEach((h) => h.presence?.()) : undefined;
    },
    get settle() {
      const hs = some("settle");
      return hs.length ? async () => (await Promise.all(hs.map((h) => h.settle?.()))).every((ok) => ok !== false) : undefined;
    },
  };
}

/** What every room's session is, a text's or a board's: the room's Yjs
 *  document, the people in it, the way out and back. */
export abstract class RoomSession {
  doc = new Y.Doc();
  awareness: Awareness;
  revision: string;
  epoch: string;
  protected closedLocally = false;
  /** In the room now; false while a synced folder's note is local. */
  live = true;
  /** Why it is local, while it is. */
  why: LocalWhy | null = null;
  /** A scene was kept from an older server, and the room has not taken this
   *  window back since: `why` says a later reason once the link drops too. */
  private keptOld = false;
  /** The window's link to its server dropped and this room has not taken
   *  the window back yet: a server window's (a browser, a phone, the app on
   *  a server's folder), never a synced folder's, which goes local
   *  (`goLocal`). A board reads only meanwhile (decided 2026-12-06): what
   *  it would take could be thrown away by a room come back another. */
  down = false;
  private readonly downWatchers = new Set<(news: DownNews) => void>();
  /** The note's room is reached through this computer's synced folder. */
  readonly synced: boolean;
  /** Left on the server by the person's setting: back only anew. */
  private left = false;
  /** The names of the others in the note, as last said. */
  private seen: string[] = [];
  /** Who holds the session in this window: a tab, a card. */
  private readonly holders = new Set<CollabHandlers>();
  /** What the room says, told to every holder. */
  readonly handlers: CollabHandlers;
  /** This window's updates to the room, one in flight at a time
   *  (updateQueue.ts). */
  private outbox: UpdateQueue;
  /** The name this window is in the room as. */
  private readonly person: string;

  constructor(
    readonly path: string,
    joined: { update: string; revision: string; user: string; epoch: string; read_only?: boolean },
    first: CollabHandlers,
    synced = false,
  ) {
    this.holders.add(first);
    this.handlers = fanOut(this.holders);
    this.synced = synced;
    Y.applyUpdate(this.doc, fromB64(joined.update), REMOTE);
    this.revision = joined.revision;
    this.epoch = joined.epoch;
    this.readerRoom = joined.read_only === true;
    this.person = joined.user;
    this.awareness = new Awareness(this.doc);
    this.outbox = this.queue();
    this.wire();
    sessions.set(this.path, this);
  }

  /** The queue of this window's updates to the room. */
  private queue(): UpdateQueue {
    return new UpdateQueue(
      async (update) => {
        this.sending();
        const r = await commands.collabUpdate(this.path, toB64(update));
        if (r.status === "ok") {
          this.taken();
          return "ok";
        }
        if (r.error.kind !== "unavailable") this.refusal = r.error.message;
        return r.error.kind === "unavailable" ? "unavailable" : "refused";
      },
      // Refused — the person reads only now, the room is gone: what is
      // typed here would never be written. Out of the room, and the tab
      // says it (offline is not this: the rejoin sends it all).
      () => this.lost(),
      () => !this.closedLocally,
      () => this.idle(),
    );
  }

  /** Every update sent so far was answered. */
  protected rested(): Promise<void> {
    return this.outbox.rest();
  }

  /** An update goes now: everything this window put since the last one
   *  is in it (the queue merges what waited). */
  protected sending(): void {}

  /** The update on its way was taken. */
  protected taken(): void {}

  /** Every update this window sent has been answered: the room holds what
   *  the window holds (a board's file, made of exactly that state, goes
   *  now, if it went before the room had the last update). */
  protected idle(): void {}

  /** The document's and the awareness's listeners, and this window's name
   *  and colour: again whenever the document is made anew. */
  private wire(): void {
    const color = presenceColor(this.person);
    this.awareness.setLocalStateField("user", { name: this.person, color, colorLight: `${color}33` });
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      // A reader's document never sends: whatever lands in it from this
      // window (the disk's text through `fromDisk`) is noted, so the
      // rejoin remakes the editor from the room instead of keeping it.
      if (origin !== REMOTE && this.reader && !this.movesAlone) {
        this.readerTouched = true;
        return;
      }
      // Local: kept in the document, sent whole when the tab is back.
      if (origin === REMOTE || this.closedLocally || !this.live || this.rejoining) return;
      this.outbox.push(update);
    });
    this.awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === REMOTE || this.closedLocally || !this.live || this.rejoining) return;
      for (const id of [...added, ...updated, ...removed]) this.presenceDue.add(id);
      // A pointer moved sends its place at most every PRESENCE_EVERY ms,
      // the latest only: ~45 a second a window held the edits back behind
      // them on the server (2026-10-13). Someone leaving goes at once.
      if (removed.length > 0) this.sendPresence();
      else if (this.presenceTimer === undefined) this.presenceTimer = window.setTimeout(() => this.sendPresence(), PRESENCE_EVERY);
    });
    this.awareness.on("change", ({ added }: { added: number[] }, origin: unknown) => {
      // Someone new here heard nothing of who was already in the room (the
      // server keeps no presence): this window is told to them too.
      if (origin === REMOTE && added.length > 0) this.announce();
      if (origin === "timeout") this.graceTill = Date.now() + LAPSED_GRACE_MS;
      const now = this.others();
      const mine = this.elsewhere();
      if (now.join("\n") === this.seen.join("\n") && mine === this.seenElsewhere) return;
      this.seen = now;
      this.seenElsewhere = mine;
      this.handlers.presence?.();
    });
    this.announce();
  }

  /** This window's name told to the room at the next beat, though nothing
   *  of its presence changes (2026-12-22: it was told with the first move of
   *  the pointer only, so whoever joined and sat still was not in the room
   *  for the others, and "Bia saiu do quadro" was said of a player whose
   *  refused move had her window join again). */
  private announce(): void {
    this.presenceDue.add(this.doc.clientID);
    this.presenceTimer ??= window.setTimeout(() => this.sendPresence(), PRESENCE_EVERY);
  }

  /** A reader's document took a change of this window's own. */
  private readerTouched = false;
  /** A change of the window's own that goes out though it only reads: a
   *  move of its own token, which the room judges (ADR 0121 T10). */
  protected movesAlone = false;
  /** The room's answer to the last update it refused. */
  protected refusal = "";

  /** Between a refusal and the room's state coming in: nothing is sent. */
  protected rejoining = false;

  /** The room's state, as it is now, in a document of this window's own
   *  again (the refused edit is not in it: a Yjs document cannot take an
   *  operation back, and the room never had it). The caller binds what it
   *  keeps of the old one. */
  protected rebuild(joined: { update: string; revision: string; epoch: string }): void {
    window.clearTimeout(this.presenceTimer);
    this.presenceTimer = undefined;
    this.presenceDue.clear();
    // The old cursor leaves the others' boards before it is let go.
    const me = this.doc.clientID;
    removeAwarenessStates(this.awareness, [me], "local");
    if (!this.silent) void commands.collabAwareness(this.path, toB64(encodeAwarenessUpdate(this.awareness, [me]))).catch(() => {});
    this.awareness.destroy();
    this.doc.destroy();
    this.doc = new Y.Doc();
    Y.applyUpdate(this.doc, fromB64(joined.update), REMOTE);
    this.revision = joined.revision;
    this.epoch = joined.epoch;
    this.readerTouched = false;
    this.awareness = new Awareness(this.doc);
    this.outbox = this.queue();
    this.wire();
  }

  /** *See as player* is no one in the room: the server refuses its presence. */
  private readonly silent = lensOn();
  /** Presence of these clients to send at the next beat. */
  private readonly presenceDue = new Set<number>();
  private presenceTimer: number | undefined;

  /** The presence changed since the last one sent, in one message. */
  private sendPresence(): void {
    window.clearTimeout(this.presenceTimer);
    this.presenceTimer = undefined;
    if (this.presenceDue.size === 0 || this.closedLocally || !this.live || this.silent) {
      this.presenceDue.clear();
      return;
    }
    const ids = [...this.presenceDue];
    this.presenceDue.clear();
    void commands.collabAwareness(this.path, toB64(encodeAwarenessUpdate(this.awareness, ids)));
  }

  /** Another holder in this window: a card on a note a tab holds, a tab
   *  on a note a card holds. */
  hold(h: CollabHandlers): void {
    this.holders.add(h);
  }

  /** A holder lets the file go: the session leaves the room when it was
   *  the last one. */
  release(h: CollabHandlers): void {
    this.holders.delete(h);
    if (this.holders.size === 0) this.leave();
  }

  /** Whether the session is still in its room's place in this window. */
  get open(): boolean {
    return !this.closedLocally;
  }

  /** The person only reads the folder on the server: present in the
   *  room, not typing (ADR 0082 item 4). */
  get reader(): boolean {
    return this.readerRoom || (this.synced && syncState?.role === "reader" && !syncedMay(this.path));
  }
  /** The server said, at the join, that this person may not type in the
   *  note (ADR 0113 `may`): in the room to follow it, read-only. */
  private readonly readerRoom: boolean;

  /** The names of the other people in the note now, each once. */
  others(): string[] {
    // Out of reach: who was in it is not known to have left (the review of
    // 2026-12-22: "Ana saiu do quadro" told to the one whose link had died).
    if (this.down) return [...this.seen];
    const names = new Set<string>();
    for (const [id, state] of this.awareness.getStates()) {
      if (id === this.doc.clientID) continue;
      const name = (state as { user?: { name?: string } }).user?.name;
      // Another window of this person's own (a phone beside the desktop) is
      // not another person: the server stamps each presence with its
      // account's name, the one this login joined with (2026-12-22: "ao
      // vivo, com admin" to admin): said as his own (`elsewhere`).
      if (name && name !== this.person) names.add(name);
    }
    // A name gone a moment stays a little (M14 of the real-app test of
    // 2026-11-21: "ao vivo, com Mestre" dropped for a few seconds each time
    // the game master changed what a player sees, her room joined anew and
    // his presence not yet in it); gone longer, it goes.
    const now = Date.now();
    for (const n of names) this.seenAt.set(n, now);
    let held = false;
    let soonest = Infinity;
    for (const [n, at] of this.seenAt) {
      if (names.has(n)) continue;
      const left = Math.max(PRESENCE_GRACE_MS - (now - at), this.graceTill - now);
      if (left > 0) {
        names.add(n);
        held = true;
        soonest = Math.min(soonest, left);
      } else this.seenAt.delete(n);
    }
    // Looked at again when the soonest held name's moment ends (Fable
    // 2026-11-22 ui M11: set once, a second name gone 3 s after the first
    // was held up to 10 s).
    if (held) {
      window.clearTimeout(this.graceTimer);
      this.graceTimer = window.setTimeout(() => {
        this.graceTimer = undefined;
        // What the presence was last told, as the awareness's change does:
        // left at the held name, that name coming back was the same list
        // and never told.
        this.seen = this.others();
        this.handlers.presence?.();
      }, soonest + 20);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }
  /** Whether another window of this person's own is in the note too. */
  elsewhere(): boolean {
    if (this.down) return false;
    for (const [id, state] of this.awareness.getStates()) if (id !== this.doc.clientID && (state as { user?: { name?: string } }).user?.name === this.person) return true;
    return false;
  }
  private seenElsewhere = false;
  /** When each other person was last seen in the room (`others`). */
  private readonly seenAt = new Map<string, number>();
  /** Until when nobody seen is taken as gone (`LAPSED_GRACE_MS`, `BACK_GRACE_MS`). */
  private graceTill = 0;
  private graceTimer: number | undefined;

  /** Out of the room, the text kept (ADR 0082 items 8 and 10): the others'
   *  cursors go, what is typed stays in the document for the return. Off
   *  by the person's setting, the room is left on the server too. */
  goLocal(why: LocalWhy): void {
    if (this.closedLocally) return;
    this.live = false;
    this.why = why;
    if (why === "old") this.keptOld = true;
    const others = [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID);
    if (others.length) removeAwarenessStates(this.awareness, others, REMOTE);
    if (why === "setting" && !this.left) {
      this.left = true;
      void commands.collabLeave(this.path);
    }
    this.handlers.local?.(why);
  }

  /** Whether a room made again from the disk holds what this one does:
   *  then nothing typed meanwhile is lost by reading it anew. */
  protected abstract sameAs(fresh: Y.Doc): boolean;

  /** `cb` told when the room goes out of reach, comes back, or an edit is
   *  tried meanwhile (`downTried`); the way to stop. */
  watchDown(cb: (news: DownNews) => void): () => void {
    this.downWatchers.add(cb);
    return () => this.downWatchers.delete(cb);
  }

  /** Out of reach, or back in the room (`down`). */
  setDown(on: boolean): void {
    if (this.down === on || (on && (this.synced || this.closedLocally))) return;
    if (on) this.seen = this.others();
    else this.graceTill = Date.now() + BACK_GRACE_MS;
    this.down = on;
    for (const w of [...this.downWatchers]) w(on ? "down" : "up");
    // The line that says who is here says so, or names them again.
    this.handlers.presence?.();
  }

  /** An edit was tried while the room is out of reach: not made, and the
   *  holders told, so that it is never met with silence. */
  downTried(): void {
    if (!this.down) return;
    for (const w of [...this.downWatchers]) w("tried");
  }

  applyRemote(update: string): void {
    Y.applyUpdate(this.doc, fromB64(update), REMOTE);
    this.handlers.remote();
  }

  applyAwareness(update: string): void {
    applyAwarenessUpdate(this.awareness, fromB64(update), REMOTE);
  }

  /** The connection came back: into the room again. The same room (it
   *  outlives a dropped connection two minutes): its state comes in and
   *  this window's whole state goes out — Yjs keeps each edit once, so
   *  what was typed meanwhile joins without doubling. Another room, made
   *  again from the disk: the tab reads the note anew, and says so if
   *  something typed meanwhile could not go along. */
  async rejoin(): Promise<void> {
    if (this.rejoinBusy) return;
    this.rejoinBusy = true;
    try {
      await this.rejoinOnce();
    } finally {
      this.rejoinBusy = false;
    }
  }
  private rejoinBusy = false;
  private async rejoinOnce(): Promise<void> {
    if (this.closedLocally) return;
    if (this.synced && this.live) return;
    // Left by the setting: the note is read anew, never sent again.
    if (this.synced && this.left && this.handlers.anew) return this.handlers.anew();
    // A scene kept from an older server: the app refuses the room by what the
    // file here holds, so the board is saved first. A large one was not yet
    // when the first wait ended, and the old room took the tab back in: its
    // file without the scene, and a conflict nobody made (the rehearsal of
    // 2026-12-25). One that cannot be saved stays out.
    if (this.synced && this.keptOld) {
      const saved = await this.handlers.settle?.();
      if (this.closedLocally || this.live) return;
      if (saved === false) return this.rejoinLater();
    }
    const r = await commands.collabJoin(this.path);
    // An edit refused as the link came back asked for the room too
    // (`backIn`), and was answered first: this session is over. Closed a
    // second time, the tab put what was typed back twice (the play test of
    // 2026-12-22).
    if (this.closedLocally) return;
    // A synced note whose link is not ready (the status says connected a
    // moment before the host's live link is) stays local and asks again.
    if (this.synced && r.status !== "ok" && r.error.kind === "unavailable") {
      if (sceneKept(r.error.message) && this.why !== "old") this.goLocal("old");
      return this.rejoinLater();
    }
    if (r.status !== "ok" || joinsNothing(r.data)) return this.handlers.closed();
    // A reader whose document took the disk's text meanwhile is not kept.
    const touched = this.reader && this.readerTouched;
    if (r.data.epoch === this.epoch && !touched) {
      Y.applyUpdate(this.doc, fromB64(r.data.update), REMOTE);
      this.live = true;
      this.retries = 0;
      this.why = null;
      this.keptOld = false;
      // After whatever this window still had on its way. A reader has
      // nothing on its way: the room refuses its updates, which would end
      // its stay in the room at every reconnection.
      if (!this.reader) this.outbox.push(Y.encodeStateAsUpdate(this.doc));
      this.revision = r.data.revision;
      // This window's cursor and name, to the others again.
      const me = this.awareness.getLocalState();
      if (me) this.awareness.setLocalState({ ...me });
      this.setDown(false);
      this.handlers.live?.();
      return;
    }
    // A synced folder's note keeps every version: the tab's text is in the
    // local file, which sync compares from its base (item 9).
    if (this.synced && this.handlers.anew) return this.handlers.anew();
    // Nothing of the reader's was typed: the editor is remade, no line.
    if (touched) {
      this.leave();
      this.handlers.closed();
      return;
    }
    this.another(r.data.update, "lost");
  }

  /** The room is another, made again from the disk (the server restarted):
   *  this one closes, its holder told whether what it has can go over the
   *  new one's text, `why` when not. */
  private another(update: string, why: ClosedWhy): void {
    const fresh = new Y.Doc();
    Y.applyUpdate(fresh, fromB64(update));
    const same = this.sameAs(fresh);
    const typed = same ? null : this.typedOver(fresh);
    fresh.destroy();
    this.leave();
    if (typed) this.handlers.closed(typed.why, typed.held);
    else this.handlers.closed(same ? undefined : why);
  }

  /** What a holder that typed text needs to keep it in the room `fresh`;
   *  null for what is no text (a board). */
  protected typedOver(_fresh: Y.Doc): { why: ClosedWhy; held: Held } | null {
    return null;
  }
  /** What was typed here over the text the room last had, with no other
   *  room to compare it with; none for a board. */
  protected heldNow(): Held | undefined {
    return undefined;
  }

  private retries = 0;
  private retryTimer: number | undefined;
  /** The join found the link not ready: again after a wait that grows,
   *  while the link is said to be back and the note is still local. */
  private rejoinLater(): void {
    window.clearTimeout(this.retryTimer);
    const wait = REJOIN_WAITS[Math.min(this.retries++, REJOIN_WAITS.length - 1)] ?? 60000;
    this.retryTimer = window.setTimeout(() => {
      if (this.closedLocally || this.live || !roomsOk) return;
      void this.rejoin();
    }, wait);
  }

  /** The tab is about to say that a change was refused: the reason, which
   *  the person has no use for, goes to the app's log. */
  private logRefusal(reason: string): void {
    note("WARN", `room ${this.path}: a change was refused, read again from the server: ${redact(reason)}`);
  }

  /** An edit the room refused: closed here, the tab told what did not go.
   *  One refused because the room no longer held this window is no
   *  refusal of the edit: the window joins again and it goes (`backIn`). */
  protected lost(): void {
    if (this.closedLocally) return;
    if (outOfRoom(this.refusal)) {
      void this.backIn();
      return;
    }
    // A scene the server is too old to have: said, for it is the person who
    // has the server to update. A synced folder's board keeps it, with all
    // that was drawn, on this computer and out of the room, and asks for the
    // room again as one whose link is not ready.
    if (sceneKept(this.refusal)) {
      this.handlers.refused?.(this.refusal);
      if (this.synced) {
        note("WARN", `room ${this.path}: a scene is kept from an older server, the board goes on here`);
        this.outbox = this.queue();
        void commands.collabLeave(this.path);
        this.goLocal("old");
        this.rejoinLater();
        return;
      }
    }
    if (!this.keepsSceneOnRefusal()) {
      this.logRefusal(this.refusal);
      this.leave();
      this.handlers.closed("rejected");
      return;
    }
    // A board in a shadow: the room's state comes in again, in place. Twice
    // within moments with no change of the person's in between would be a
    // loop (a bug, logged): then it stops, and says so once.
    const now = Date.now();
    if (now - this.refusedAt < 3000 && !this.edited) {
      console.error(`room ${this.path}: refused again with no change of the person's in between; not rejoining`);
      this.leave();
      this.handlers.closed("refused");
      return;
    }
    this.refusedAt = now;
    this.edited = false;
    this.rejoining = true;
    this.beforeRejoin();
    void this.refusedInPlace();
  }
  private refusedAt = 0;
  /** A change of the person's since the last refusal (the loop guard). */
  protected edited = true;

  /** The room's truth in, the view kept: a new document of the room's
   *  state, then the holder's board takes it in place (`reborn`). */
  private async refusedInPlace(): Promise<void> {
    let joined: Awaited<ReturnType<typeof commands.collabJoin>> | null = null;
    try {
      joined = await commands.collabJoin(this.path);
    } catch {
      joined = null;
    }
    // Never left rejoining: the way out is the old one (the board read anew).
    if (this.closedLocally) return;
    if (!joined || joined.status !== "ok" || joinsNothing(joined.data)) {
      this.rejoining = false;
      this.leave();
      this.handlers.closed("lost");
      return;
    }
    try {
      this.rebuild(joined.data);
    } finally {
      this.rejoining = false;
    }
    this.reborn();
    this.handlers.refused?.(this.refusal);
  }

  /** When this window last joined again after the room had let it go. */
  private backAt = 0;

  /** The room no longer held this window — its leave of the room and its
   *  join crossed on the server, or the room was closed as it joined (the
   *  scenario test of 2026-11-22: a game master's edit right after he went
   *  back to a board's tab, refused, the board read anew, and the window
   *  saying the connection had dropped). Into the room again; what this
   *  window holds that the room does not — the refused edit, what was done
   *  while the join was on its way — goes after it, as on a reconnection.
   *  Nothing is said: nothing was lost. Let go again at once, or put in
   *  another room (made anew from the file), the tab reads the note anew. */
  private async backIn(): Promise<void> {
    const now = Date.now();
    if (now - this.backAt < 3000) {
      this.logRefusal(`let go again within moments: ${this.refusal}`);
      this.leave();
      this.handlers.closed("rejected");
      return;
    }
    this.backAt = now;
    this.rejoining = true;
    let r: Awaited<ReturnType<typeof commands.collabJoin>> | null = null;
    try {
      r = await commands.collabJoin(this.path);
    } catch {
      r = null;
    }
    this.rejoining = false;
    if (this.closedLocally) return;
    if (!r || r.status !== "ok" || joinsNothing(r.data)) {
      const held = this.heldNow();
      const refused = r?.status === "error" && r.error.kind !== "unavailable" ? r.error.message : null;
      if (refused !== null) this.logRefusal(`joining again: ${refused}`);
      this.leave();
      this.handlers.closed(refused !== null ? "rejected" : "lost", held);
      return;
    }
    if (r.data.epoch !== this.epoch || (this.reader && this.readerTouched)) {
      this.logRefusal(r.data.epoch !== this.epoch ? `the room was made anew: ${this.refusal}` : `a reader's change: ${this.refusal}`);
      return this.another(r.data.update, "rejected");
    }
    const room = fromB64(r.data.update);
    // What the room lacks, before its state comes in.
    const missing = Y.encodeStateAsUpdate(this.doc, Y.encodeStateVectorFromUpdate(room));
    Y.applyUpdate(this.doc, room, REMOTE);
    this.revision = r.data.revision;
    if (!this.reader || this.movesAlone) this.outbox.push(missing);
    const me = this.awareness.getLocalState();
    if (me) this.awareness.setLocalState({ ...me });
    this.backInDone();
  }

  /** Back in the room after it let this window go (`backIn`): what the
   *  holder changed while the join was on its way goes now. */
  protected backInDone(): void {}

  /** A refusal is being answered: the subclass notes what its holder has
   *  now, to tell what changes while the room's state is on its way. */
  protected beforeRejoin(): void {}

  /** The document is the room's anew: the subclass binds to it. */
  protected reborn(): void {}

  /** Whether a refused update leaves the window's scene as it is and takes
   *  the room's state in again, in place, instead of reading the file anew:
   *  a board's, whose reload would reset the view. */
  protected keepsSceneOnRefusal(): boolean {
    return false;
  }

  /** The tab goes, or reads another note: out of the room. */
  leave(): void {
    if (this.closedLocally) return;
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.closedLocally = true;
    window.clearTimeout(this.retryTimer);
    window.clearTimeout(this.graceTimer);
    this.graceTimer = undefined;
    sessions.delete(this.path);
    this.awareness.destroy();
    this.doc.destroy();
    void commands.collabLeave(this.path);
  }
}

/** A text's room — a note's, or any text file's: one Yjs text bound to
 *  the editor. */
export class CollabSession extends RoomSession {
  readonly text: Y.Text;
  readonly crlf: boolean;

  constructor(path: string, joined: { update: string; revision: string; crlf: boolean; user: string; epoch: string }, handlers: CollabHandlers, synced = false) {
    super(path, joined, handlers, synced);
    this.text = this.doc.getText("verso");
    this.crlf = joined.crlf;
    this.taken_ = this.wrote = this.text.toString();
  }
  /** The text as the room last had all this window sent, and as it was
   *  when the room last wrote its file. */
  private taken_: string;
  private wrote: string;
  protected override idle(): void {
    this.taken_ = this.text.toString();
  }
  override applyRemote(update: string): void {
    const all = this.text.toString() === this.taken_;
    super.applyRemote(update);
    if (all) this.taken_ = this.text.toString();
  }
  /** The texts of the room this window last knew it had, the last first:
   *  what is typed since is over one of them (roomHandover.ts `baseOf`). */
  hadTexts(): readonly string[] {
    return [this.taken_, this.wrote];
  }
  /** The room wrote its file. */
  written(): void {
    this.wrote = this.taken_;
  }

  /** A server that restarted makes the room again from the file, which it
   *  wrote as it stopped, or moments before: the same text as this window
   *  saw there, so what was typed since goes over it as it is. Read again
   *  instead, the note lost it: all of it to a player, who may make no
   *  copy beside it (the review of 2026-12-22, 24 words of 24). */
  protected override typedOver(fresh: Y.Doc): { why: ClosedWhy; held: Held } | null {
    if (this.reader) return null;
    const now = fresh.getText("verso").toString();
    const held = this.heldNow();
    // Or the file stopped in the middle of the words being typed; or others
    // changed it too: joined where both did not change the same words.
    const base = baseOf(now, held.text, this.hadTexts());
    const goes = base === now || joined(base, held.text, now) !== null;
    return goes ? { why: "typed", held: { ...held, base } } : { why: "lost", held };
  }
  protected override heldNow(): Held {
    return { base: this.taken_, text: this.text.toString(), put: false };
  }

  /** The editor's binding: the text kept in step with the room, the
   *  others' cursors and names, and ⌘Z undoing this window's edits only. */
  extension(): Extension {
    const undoManager = new Y.UndoManager(this.text);
    this.values?.close();
    // A value settled with another's is a new one: an undo of the click
    // before it would put the old number beside it.
    const values = new ValueWrites(this.text, (v) => {
      undoManager.clear();
      dispatchEvent(new CustomEvent<string>("verso:value-settled", { detail: v }));
    });
    this.values = values;
    return [yCollab(this.text, this.awareness, { undoManager }), Prec.highest(keymap.of(yUndoManagerKeymap)), valueWritten.of((at, was, now) => values.wrote(at, was, now))];
  }
  private values: ValueWrites | undefined;

  /** The text as it starts in the editor (`\n` line ends). */
  initial(): string {
    return this.text.toString();
  }

  protected sameAs(fresh: Y.Doc): boolean {
    return fresh.getText("verso").toString() === this.text.toString();
  }
}

const sessions = new Map<string, RoomSession>();
let listening = false;

/** The window's own label: a room's event is told to the windows that hold
 *  the note (`emit_to`), and a window hears its own only — two windows on
 *  two folders may hold notes of the same path. */
function ownLabel(): string | undefined {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return undefined;
  }
}

function hear(): void {
  if (listening) return;
  listening = true;
  addEventListener("verso:reconnected", () => {
    for (const s of [...sessions.values()]) void s.rejoin();
  });
  const label = ownLabel();
  const opts = label ? { target: label } : undefined;
  void listen<CollabUpdate>("collab-update", (e) => sessions.get(e.payload.path)?.applyRemote(e.payload.update), opts);
  void listen<CollabUpdate>("collab-awareness", (e) => sessions.get(e.payload.path)?.applyAwareness(e.payload.update), opts);
  void listen<CollabState>("collab-saved", (e) => {
    // A room wrote its file: the views over the folder read it again
    // (bases.ts), whoever holds the note.
    dispatchEvent(new CustomEvent<string>("verso:room-saved", { detail: e.payload.path }));
    const s = sessions.get(e.payload.path);
    if (s && e.payload.revision) {
      s.revision = e.payload.revision;
      if (s instanceof CollabSession) s.written();
      s.handlers.saved(e.payload.revision);
    }
  }, opts);
  void listen<CollabState>("collab-conflict", (e) => sessions.get(e.payload.path)?.handlers.conflict(), opts);
  // The link dropped (dialogs/servers.ts says it): each room of a server
  // window is out of reach until its rejoin takes it back (`rejoinOnce`).
  void listen<{ what: string }>("server-gone", (e) => {
    if (!linkDropped(e.payload.what)) return;
    for (const s of [...sessions.values()]) s.setDown(true);
  }, opts);
  // Dice rolled in a room by another (ADR 0088 item 4; dice/card.ts).
  void listen<CollabRoll>("collab-roll", (e) => dispatchEvent(new CustomEvent<CollabRoll>("verso:collab-roll", { detail: e.payload })), opts);
  // The oracle drawn in a room by another (ADR 0102 item 5; oracle/room.ts).
  void listen<CollabOracle>("collab-oracle", (e) => dispatchEvent(new CustomEvent<CollabOracle>("verso:collab-oracle", { detail: e.payload })), opts);
  void listen<CollabState>("collab-closed", (e) => {
    const s = sessions.get(e.payload.path);
    if (!s) return;
    s.leave();
    // A table made in the folder: said before the window joins again.
    if (e.payload.reason === "table-made") s.handlers.tableMade?.();
    s.handlers.closed();
  }, opts);
}

/** The room of `path` this window is in now, live: where dice are rolled
 *  by the server (ADR 0088 item 4). */
export function liveRoom(path: string): RoomSession | null {
  const s = sessions.get(path);
  return s && s.open && s.live ? s : null;
}

/** Whether the side the window talks to is this computer's synced folder:
 *  the app (desktop or phone) answering `collab` (ADR 0082 item 3). */
async function syncedSide(): Promise<boolean> {
  const side = (await sideCan())?.host;
  return side === "desktop" || side === "mobile";
}

/** Join the room of `path`, made into a session by `make` (null: the room
 *  is of another kind than the tab's, and is left); null where the side
 *  cannot, the person keeps the folder's files local (ADR 0082 item 15),
 *  or the file is shown read-only (its line ends mixed). `catching` is
 *  told while a synced folder's join waits for the file's local text to
 *  cross (item 7). */
export function joinRoom<S extends RoomSession>(
  path: string,
  catching: (() => void) | undefined,
  make: (joined: CollabJoin, synced: boolean) => S | null,
  share?: { handlers: CollabHandlers; is: (s: RoomSession) => s is S },
): Promise<S | null> {
  // One join of a path at a time: two tabs of it (a split view) join one
  // after the other, and the second finds the first's session to share.
  const prior = joining.get(path);
  const run = (prior ?? Promise.resolve()).then(() => joinRoomNow(path, catching, make, share));
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  joining.set(path, tail);
  void tail.then(() => {
    if (joining.get(path) === tail) joining.delete(path);
  });
  return run;
}
const joining = new Map<string, Promise<void>>();

async function joinRoomNow<S extends RoomSession>(
  path: string,
  catching: (() => void) | undefined,
  make: (joined: CollabJoin, synced: boolean) => S | null,
  share?: { handlers: CollabHandlers; is: (s: RoomSession) => s is S },
): Promise<S | null> {
  if (!(await canCollab())) {
    // The link of a synced folder is down: the way back asks. (A side that
    // keeps no rooms at all is not a synced one: nothing to ask.)
    if (await syncedSide()) markPending(path);
    return null;
  }
  const synced = await syncedSide();
  if (synced && !liveAllowed()) {
    joinNotPending(path);
    return null;
  }
  hear();
  // Held already in this window — a card on a note a tab holds: shared.
  const held = sessions.get(path);
  if (share && held && held.open && share.is(held)) {
    held.hold(share.handlers);
    joinNotPending(path);
    return held;
  }
  held?.leave();
  if (synced) catching?.();
  const r = await timed(`collab_join ${path}`, () => commands.collabJoin(path));
  if (r.status !== "ok") {
    if (synced && roomsOk && r.error.kind === "unavailable") joinNotReady(path);
    else joinNotPending(path);
    return null;
  }
  if (joinsNothing(r.data)) {
    joinNotPending(path);
    return null;
  }
  joinSettled(path);
  dispatchEvent(new CustomEvent("verso:room-rolls", { detail: { path, rolls: r.data.rolls ?? [], user: r.data.user } }));
  const made = make(r.data, synced);
  if (!made) void commands.collabLeave(path);
  return made;
}

/** Join the room of a text — a note, any text file of the folder. A
 *  session this window holds already for it, live, is shared, not left:
 *  a board's card on a note open in a tab (ADR 0082 item 12). */
export function joinCollab(path: string, handlers: CollabHandlers, catching?: () => void): Promise<CollabSession | null> {
  // *See as player* follows the boards' rooms alone (the server's `lens.rs`).
  if (lensOn()) return Promise.resolve(null);
  return joinRoom(path, catching, (joined, synced) => (joined.kind === "text" ? new CollabSession(path, joined, handlers, synced) : null), {
    handlers,
    is: (s): s is CollabSession => s instanceof CollabSession,
  });
}

/** Whether someone else is in the room of `path` now — another person,
 *  or another window of this app — while this window holds it in no tab:
 *  a write that is not a keystroke then joins the room (roomWrites.ts,
 *  ADR 0082). False where the side keeps no rooms, the person keeps the
 *  folder's notes local (item 15), or the link is down: the file is
 *  written as before. */
async function presentElsewhere(path: string): Promise<boolean> {
  if (sessions.has(path) || !(await canCollab())) return false;
  if ((await syncedSide()) && !liveAllowed()) return false;
  const r = await commands.collabPresent(path);
  return r.status === "ok" && r.data;
}

/** Into the room of `path` for one write, with no tab: the room's text as
 *  it is, the one edit made into a document of its own, sent, the room
 *  asked to write the file at once (⌘S's `collab_save`; on a synced folder
 *  sync brings it down), and out. The others' edits meanwhile are not
 *  heard here: Yjs merges this edit with them in the room. */
async function visitRoom(path: string): Promise<VisitedRoom | null> {
  if (sessions.has(path)) return null;
  const r = await commands.collabJoin(path);
  // A file whose line ends are mixed is in no room: written as before.
  if (r.status !== "ok" || joinsNothing(r.data)) return null;
  // A reader is in the room now (the server has put it there): it reads,
  // so the visit has no edit to make, and leaves.
  // A board's room takes elements, not text (boardRoom.ts).
  if (r.data.read_only || r.data.kind !== "text") {
    void commands.collabLeave(path);
    return null;
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fromB64(r.data.update), REMOTE);
  } catch (e) {
    // Joined, so left in every path.
    doc.destroy();
    void commands.collabLeave(path);
    throw e;
  }
  const text = doc.getText("verso");
  const before = Y.encodeStateVector(doc);
  let left = false;
  return {
    text: () => text.toString(),
    edit: (c: TextChange) => {
      doc.transact(() => {
        if (c.to > c.from) text.delete(c.from, c.to - c.from);
        if (c.insert) text.insert(c.from, c.insert);
      });
    },
    send: async () => {
      const sent = await commands.collabUpdate(path, toB64(Y.encodeStateAsUpdate(doc, before)));
      // Refused — the person only reads, the link dropped: nothing went.
      if (sent.status !== "ok") return false;
      // In the room now, whatever the save says: a room stopped by a
      // change on disk writes it once the people in it choose.
      await commands.collabSave(path);
      return true;
    },
    leave: async () => {
      if (left) return;
      left = true;
      doc.destroy();
      await commands.collabLeave(path);
    },
  };
}

/** The rooms as the window's writes that are not keystrokes reach them. */
export const roomSide: RoomSide = { present: presentElsewhere, visit: visitRoom };

/** The synced folder's state changed (sync.ts): what the side can do is
 *  asked again, and each synced note goes local or back into its room. */
async function follow(next: SyncState): Promise<void> {
  const before = syncState;
  syncState = next;
  if (before && before.on === next.on && before.state === next.state && before.role === next.role && before.live === next.live) return;
  forgetCapabilities();
  const ok = next.on && next.live && (await canCollab());
  const why: LocalWhy = !next.on ? "off" : !next.live ? "setting" : next.state === "paused" ? "paused" : "offline";
  const wasOk = roomsOk;
  roomsOk = ok;
  // Down: no timer runs; the way back asks each pending join again.
  if (!ok) pauseJoinRetries();
  if (ok && !wasOk) for (const path of [...pending.keys()]) fireJoin(path);
  for (const s of [...sessions.values()]) {
    if (!s.synced) continue;
    if (!ok && s.live) s.goLocal(why);
    else if (!ok && s.why !== why) {
      // Still local, for another reason now (sync paused while offline).
      s.goLocal(why);
    } else if (ok && !s.live) void (s.handlers.settle?.() ?? Promise.resolve()).then(() => s.rejoin());
  }
}

addEventListener("verso:sync-state", (e) => void follow((e as CustomEvent<SyncState>).detail));

/** Every synced file open in this window, for the status bar. */
export function syncedSessions(): RoomSession[] {
  return [...sessions.values()].filter((s) => s.synced);
}

/** What the tab says when its room closed under it (`ClosedWhy`), in the
 *  window's language: null when there is nothing to say. A shadow's board
 *  that stopped says `refusedLine(true)` itself. */
export function closedLine(why: ClosedWhy | undefined): string | null {
  if (why === "lost") return lostLine();
  if (why !== "rejected") return null;
  return document.documentElement.lang.startsWith("pt")
    ? "O servidor recusou uma alteração e a nota foi relida dele: o que não foi aceito não pôde ser mantido."
    : "The server refused a change and the note was read again from it: what it did not take could not be kept.";
}

/** What the tab says when text typed while the connection was down could
 *  not go into the room, in the window's language. */
export function lostLine(): string {
  return document.documentElement.lang.startsWith("pt")
    ? "A conexão caiu e a nota foi relida do servidor: o que foi digitado enquanto isso não pôde ser mantido."
    : "The connection dropped and the note was read again from the server: what was typed meanwhile could not be kept.";
}

/** What the tab says once when the room refused an edit of a board: the
 *  board stays as it is, and sends nothing more. */
export function refusedLine(stopped = false): string {
  const pt = document.documentElement.lang.startsWith("pt");
  if (stopped) {
    return pt
      ? "A mesa recusou alterações do board repetidamente: nada mais é enviado daqui. Reabra o board para voltar a editar."
      : "The table refused changes to the board over and over: nothing more is sent from here. Reopen the board to edit again.";
  }
  return pt ? "A mesa recusou uma alteração do board: ele voltou ao estado da mesa; o resto continua como estava." : "The table refused a change to the board: it went back to the table's state; the rest stays as it was.";
}

/** What the window says when a table was made in its board's folder: it was
 *  live there through a share, and joins again as a player. */
export function tableMadeLine(): string {
  return tableMadeText(document.documentElement.lang.startsWith("pt"));
}

/** Whether an editor transaction came from the room, not from this window. */
export { ySyncAnnotation };
