// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board in the server's room (ADR 0082 item 12, decided by the
// maintainer on 2026-10-12: "Deveria estar"), the window's side. The
// room's document holds the board's elements, an entry per element and
// version (board/roomModel.ts); this window sends the elements the board
// changed — only those, each at its new version — and takes in the ones
// the others changed, merged into the scene by Excalidraw's own rule
// without touching what this window is changing right now. The people in
// the board are its presence: pointer, selection, name and colour,
// stamped by the server, drawn as Excalidraw's collaborators.
//
// The server cannot draw a board: the first window to join draws the file
// the room was made from and puts it in; and each window that edits hands
// the room the file its own converter makes of the room's state, with
// that state's vector, for the room to write the one made of exactly the
// state it holds (`collab_canvas`).

import * as Y from "yjs";
import { commands } from "./bindings";
import { type CollabHandlers, fromB64, joinRoom, outOfRoom, REMOTE, RoomSession, roomSide, toB64 } from "./collab";
import { backgroundOf, type CanvasDoc, type El, parseCanvas } from "./board/model";
import type { BoardPane, BoardPerson as Person, BoardRoomLink } from "./board/types";
import { type Bring, bringOf } from "./board/play";
import { PING, type Ping, pingOf } from "./board/ping";
import { type Ruler, rulerOf } from "./board/ruler";
import { targetsOf } from "./board/targets";
import { canvasOf, changedElements, entryKey, Layouts, mergeScene, outrankedKeys, parseKey, type Rank, rankOf, resolve, sameSubstance, sendable, unsent } from "./board/roomModel";
import { nodeData } from "./board/model";
import { isToken } from "./board/token";
import { readerSends, readerSendsArea } from "./board/annotations";
import { isArea } from "./board/area";
import type { Box } from "./board/scene";
import { answerOf, type MoveAnswer } from "./board/tokenMove";
import { BOARD_ROOM_CHANGED } from "./table/sound/hearPace";

/** The origin of this window's own changes to the room's document. */
const LOCAL = "board";
/** How often the board's changes go out while a person draws. */
const PUSH_EVERY = 60;
/** The room's words to one who only sees the board, for an edit of hers
 *  it never takes (`collab_players_read.rs`, READS_ONLY). */
const READS_ONLY_WORDS = "you only see this board: it follows the game master's live, and you change nothing of it";
/** The window's own refusals of a change to what is not hers (said by
 *  `refusedMoveLine` and `refusedInsideLine`). */
const NOT_YOUR_TOKEN = "not your token";
const NOT_YOUR_STROKE = "not your stroke";
/** The room's refusals an eraser over another's stroke meets, said as
 *  `NOT_YOUR_STROKE` when that is what was refused: inside a scene not the
 *  players', not her own, a copy the room does not hold as hers, or no
 *  words at all (the real-app retest of 2026-11-22: her eraser read the
 *  room's generic refusal). The pause, the switch off, the fog keep theirs. */
const ERASE_REFUSED = ["not the players'", "not yours", "only your own", "an element that is not its entry's"];
const erasedRefusal = (why: string): boolean => why === "" || ERASE_REFUSED.some((w) => why.startsWith(w));
/** How long the room's state rests before this window hands it the file. */
const CANVAS_AFTER = 250;
/** How many times in a row the board's own change to an element it took
 *  in goes to the room before the room's version is let stand. */
const SELF_MADE_MOST = 3;
/** How soon an element taken from her sight while she holds it is looked at
 *  again: once she lets go it is gone before she wonders. */
const HELD_AGAIN_MS = 300;
/** How many passes in a row an element the room holds and the board does
 *  not draw is handed to the board again before it is let be. */
const MISSING_MOST = 3;
/** How often this window's pointer goes out. */
const POINTER_EVERY = 40;
/** How long a "bring everyone here" stays in the presence (ms). */
const BRING_FOR = 4000;

/** Whether the board's element `e` is still `drawn`, the element it drew of
 *  the file: but for what the board sets by itself as it draws (its
 *  repaired order, the frame it falls in, the arrows bound to it, a card's
 *  marker gone once it is validated). */
function sameDrawn(e: El, drawn: El): boolean {
  const own = (x: El): El => ({ ...x, index: null, frameId: null, boundElements: null, link: null });
  return sameSubstance(own(e), own(drawn));
}

export class BoardSession extends RoomSession implements BoardRoomLink {
  entries!: Y.Map<string>;
  meta!: Y.Map<unknown>;
  /** What this window last saw of each element in the room. */
  readonly known = new Map<string, Rank>();
  /** The rank this window last put of each element, since it last took
   *  the room's state in: one at that very rank is in the room as sent, or
   *  was outranked there since — never sent again (`push`). */
  private readonly putRanks = new Map<string, Rank>();
  /** Whether this person may change the board. */
  writable = true;
  /** The board's panes on it in this window: a tab, another tab. */
  private readonly panes = new Set<BoardPane>();
  private readonly peopleWatchers = new Set<() => void>();
  private rulerTimer: number | undefined;
  private rulerNext: Ruler | undefined;
  private edits = 0;
  private pending: { scene: readonly El[]; user: boolean; background: string } | null = null;
  /** Per element: how many times in a row the board changed by itself
   *  the room's version it took in. A person's change resets it. */
  private readonly selfMade = new Map<string, number>();
  /** The texts this window laid out, the only ones it measures again
   *  (roomModel.ts `Layouts`). */
  readonly layouts = new Layouts();
  /** Per element: passes in a row the room held it and the board did not
   *  draw it. */
  private readonly missing = new Map<string, number>();
  /** The scene as the board last said it. */
  private last: { scene: readonly El[]; user: boolean; background: string } | null = null;
  private pushTimer: number | undefined;
  private canvasTimer: number | undefined;
  private pointerTimer: number | undefined;
  private sentAt = "";
  /** Told when the room's state changed: the tab's text face and its
   *  saves out of the room follow it. */
  changed: (() => void) | null = null;

  constructor(path: string, joined: { update: string; revision: string; user: string; epoch: string }, handlers: CollabHandlers, synced = false) {
    super(path, joined, handlers, synced);
    this.bind();
  }

  /** This session's maps and listeners, on the document it holds now (made
   *  again after a refusal, `reborn`). */
  private bind(): void {
    this.entries = this.doc.getMap<string>("elements");
    this.meta = this.doc.getMap("meta");
    for (const [id, el] of this.resolved()) this.known.set(id, rankOf(el));
    this.entries.observe((ev) => {
      if (ev.transaction.origin === LOCAL) return;
      const ids = new Set<string>();
      for (const key of ev.keysChanged) {
        const k = parseKey(key);
        if (k) ids.add(k.id);
      }
      this.pull(ids, undefined);
    });
    this.meta.observe((ev) => {
      if (ev.transaction.origin === LOCAL) return;
      if (ev.keysChanged.has("background")) this.pull(new Set(), this.background());
      // After the tasks queued, as the room's elements are (`pull`).
      if (ev.keysChanged.has("base") && !this.writable && !this.seeded) nextTask(() => this.open && this.rebase());
    });
    this.doc.on("update", (_u: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE && origin !== LOCAL) return;
      // What a player hears of the scene's sources may have changed
      // (table/sound/hearPace.ts): her window asks, paced, never on a timer alone.
      if (typeof dispatchEvent === "function") dispatchEvent(new Event(BOARD_ROOM_CHANGED));
      this.changed?.();
      this.canvasSoon();
    });
    this.awareness.on("change", () => {
      const people = this.people();
      for (const p of this.panes) p.people(people);
      for (const w of this.peopleWatchers) w();
    });
  }

  /** This person's name, as the room was told it when she joined (the
   *  server's own: the presence it relays is stamped with it). */
  get me(): string {
    const st = this.awareness.getLocalState() as { user?: { name?: unknown } } | null;
    return typeof st?.user?.name === "string" ? st.user.name : "";
  }

  /** This person's colour, as the room was told it. */
  get color(): string {
    const st = this.awareness.getLocalState() as { user?: { color?: unknown } } | null;
    return typeof st?.user?.color === "string" ? st.user.color : "";
  }

  /** Whether this window is in a shadow of the room: a player's, made by the
   *  server of what their account sees (ADR 0113 H). A card of a file they do
   *  not see is a locked marker in it, and the room refuses a change to one:
   *  the board's own adjustments of a locked element are never sent. */
  get shadow(): boolean {
    return this.meta.get("shadow") === true;
  }

  /** The room's state is a new document (an edit it refused is not in it):
   *  every board of this window takes it in, in place — the view, the
   *  selection and the tool are the board's own state, untouched — and what
   *  the board drew that the room does not hold goes. Nothing of it is sent
   *  back: the window agrees with the room. */
  protected override beforeRejoin(): void {
    if (this.erasedNotHers && erasedRefusal(this.refusal)) this.refusal = NOT_YOUR_STROKE;
    this.erasedNotHers = false;
    // What the refused update carried, and what waited behind it (dropped
    // with it): none of it is the room's.
    this.refusedIds = new Set([...this.flightIds, ...this.unsentIds]);
    this.flightIds.clear();
    this.unsentIds.clear();
    // What the board holds as the refusal came, and a change still waiting
    // to go: told from what the person changes while the state comes in.
    this.during = this.pending ? { ...this.pending } : null;
    this.snapshot = new Map((this.last?.scene ?? []).map((e) => [e.id, `${rankOf(e).version}:${rankOf(e).nonce}`] as const));
    window.clearTimeout(this.pushTimer);
    this.pushTimer = undefined;
    this.pending = null;
  }
  private during: { scene: readonly El[]; user: boolean; background: string } | null = null;
  /** The elements put into the room since the last update went. */
  private readonly unsentIds = new Set<string>();
  /** The elements of the update on its way. */
  private flightIds = new Set<string>();
  /** The elements of the update the room refused (and of those dropped
   *  behind it), until its state is in (`reborn`). */
  private refusedIds = new Set<string>();
  /** An update on its way erased a stroke or shape not this window's. */
  private erasedNotHers = false;
  private snapshot = new Map<string, string>();

  protected override reborn(): void {
    window.clearTimeout(this.pushTimer);
    window.clearTimeout(this.canvasTimer);
    this.pushTimer = undefined;
    this.canvasTimer = undefined;
    this.bind();
    // The presence is a new one: this window's targets told again.
    if (this.targetIds.length > 0) this.awareness.setLocalStateField("targets", [...this.targetIds]);
    const room = this.resolved();
    // What the person did while the state came in: kept, never undone, and
    // judged by the room as any change.
    const during = this.during;
    this.during = null;
    // What the refused update carried is never kept: the room refused it,
    // and a later frame of it — her drag going on, the board taking in the
    // version it had put (a deletion jumped ahead, `sendable`) — is the
    // same change. Kept, it went again: the harness's room, refusing once,
    // took a player's erasure of the game master's stroke, and a real
    // server refusing it again left the board out of the room with the
    // refused shape on it (the battery of 2026-11-26).
    const refused = new Set([...this.refusedIds, ...this.barred.keys()]);
    this.refusedIds = new Set();
    const kept = new Set<string>();
    for (const e of during?.scene ?? []) {
      if (refused.has(e.id)) continue;
      const r = rankOf(e);
      if (this.snapshot.get(e.id) !== `${r.version}:${r.nonce}`) kept.add(e.id);
    }
    const seen = new Set((this.last?.scene ?? []).map((e) => e.id));
    for (const e of during?.scene ?? []) if (!seen.has(e.id) && !refused.has(e.id)) kept.add(e.id);
    // The room has not been drawn into yet (a shadow made anew): what the
    // board drew is put in again, as the first window does.
    // What was sent and the room refused is not drawn into it: it goes back
    // to the file's version as the board drew it (`attach`: also in the
    // window of one who only sees the board, who never draws the file in),
    // or goes, on the board too, when the board never drew it.
    const back: El[] = [];
    let reseed: El[] | null = null;
    if (!this.seeded) {
      const scene = this.last?.scene ?? [];
      // Each element sent, also one the board never said as a scene: the
      // window of one who only sees the board says none (`scene`), and her
      // token's move goes alone (`moveToken`) — refused, it stayed where
      // she let it go (the real-phone test of 2026-11-22).
      const said = new Map(scene.map((e) => [e.id, e] as const));
      for (const id of this.sentIds) {
        if (kept.has(id) || room.has(id)) continue;
        const e = said.get(id);
        const orig = this.drawnAt.get(id);
        const version = Math.max(e ? rankOf(e).version : 0, orig ? rankOf(orig).version : 0, this.known.get(id)?.version ?? 0) + 1;
        if (orig) back.push({ ...orig, version });
        else if (e) back.push({ ...e, isDeleted: true, version });
      }
      const undone = new Map(back.map((e) => [e.id, e] as const));
      reseed = scene.map((e) => room.get(e.id) ?? undone.get(e.id) ?? e).filter((e) => !e.isDeleted && !kept.has(e.id));
    }
    this.sentIds.clear();
    const gone: El[] = [];
    if (!reseed) for (const e of this.last?.scene ?? []) if (!room.has(e.id) && !kept.has(e.id)) gone.push({ ...e, isDeleted: true, version: rankOf(e).version + 1 });
    // Still in her hand since a refusal before this one: handed again.
    const undo = reseed ? back : gone;
    for (const [id, e] of this.barred) if (!room.has(id) && !undo.some((u) => u.id === id)) undo.push(e);
    this.pending = null;
    this.last = null;
    this.known.clear();
    // The room's state is in, the board's own stale scenes dropped above:
    // a rank put before is no longer a reason not to send.
    this.putRanks.clear();
    for (const [id, e] of room) this.known.set(id, rankOf(e));
    for (const g of gone) this.known.set(g.id, rankOf(g));
    for (const b of back) this.known.set(b.id, rankOf(b));
    this.selfMade.clear();
    this.missing.clear();
    this.sentAt = "";
    this.adopting = true;
    this.keep = kept;
    const handed = [...room.values(), ...undo];
    let busy = new Set<string>();
    try {
      busy = this.hand(handed);
    } finally {
      this.adopting = false;
      this.keep = new Set();
    }
    // A token is judged at each drop, and never sent on the way: a new drag
    // of it is a new move.
    this.barred = new Map(handed.filter((e) => refused.has(e.id) && busy.has(e.id) && !isToken(nodeData(e))).map((e) => [e.id, e] as const));
    this.putBackSoon();
    if (reseed) this.seed(reseed);
    // The change made meanwhile goes out now, as any other.
    if (during && kept.size > 0) {
      // Only what the person did meanwhile: the refused change is not sent again.
      const replay = [...room.values(), ...during.scene.filter((e) => kept.has(e.id))];
      this.pending = { scene: replay, user: during.user, background: during.background };
      this.last = { scene: replay, user: false, background: during.background };
      this.pushSoon();
    }
    this.changed?.();
  }
  private adopting = false;
  /** What the room refused while it was in her hand — a shape still being
   *  drawn, a card still dragged —, as the board is to hold it: a board
   *  takes nothing from her while she is busy with it. Her going on with it
   *  is the change refused: never sent, and put back once she lets go.
   *  Sent, its last frames were refused again as no change of hers, and her
   *  window left the room with the shape on it (the whole battery on a slow
   *  machine, 2026-12-23). */
  private barred: ReadonlyMap<string, El> = new Map();
  private barredTimer: number | undefined;
  private putBackSoon(): void {
    window.clearTimeout(this.barredTimer);
    if (this.barred.size > 0) this.barredTimer = window.setTimeout(() => this.putBack(), HELD_AGAIN_MS);
  }
  private putBack(): void {
    // A refusal being answered puts all of it back itself (`reborn`).
    if (!this.open || this.rejoining || this.barred.size === 0) return;
    const room = this.resolved();
    const handed = [...room.values(), ...[...this.barred.values()].filter((e) => !room.has(e.id))];
    const ranks = new Map(handed.map((e) => [e.id, rankOf(e)] as const));
    const busy = this.hand(handed);
    for (const [id, r] of ranks) if (!busy.has(id)) this.known.set(id, r);
    this.barred = new Map([...this.barred].filter(([id]) => busy.has(id)));
    this.putBackSoon();
  }
  /** `els` handed to every board of this window; the ids one of them did
   *  not take. */
  private hand(els: El[]): Set<string> {
    const busy = new Set<string>();
    for (const p of this.panes) {
      const took = new Set(p.apply(els, this.background()));
      for (const e of els) if (!took.has(e.id)) busy.add(e.id);
    }
    return busy;
  }
  /** The ids sent to the room since the window last had its state from it. */
  private readonly sentIds = new Set<string>();
  /** The elements as the window drew them from the file when it seeded. */
  private readonly drawnAt = new Map<string, El>();
  private keep = new Set<string>();

  /** A shadow's refusal does not reload the board: the room's state comes
   *  in again, in place (`reborn`). */
  protected override keepsSceneOnRefusal(): boolean {
    return this.shadow;
  }

  /** Whether `e` is one this window never sends: a locked element of a
   *  shadow (a marker) — never an area, locked so that Excalidraw leaves it
   *  alone, placed and changed by its own tool (ADR 0121 item 3). */
  private mute(e: El): boolean {
    return this.shadow && e["locked"] === true && !isArea(e);
  }

  /** Whether a window drew the file into the room yet. */
  get seeded(): boolean {
    return this.meta.get("seeded") === true;
  }

  /** The canvas the room was made from: its other keys are kept. */
  base(): CanvasDoc {
    const text = this.meta.get("base");
    return (typeof text === "string" ? parseCanvas(text) : null) ?? { nodes: [], edges: [] };
  }

  /** The board's background in the room. */
  background(): string | null {
    const b = this.meta.get("background");
    if (typeof b === "string") return b === "" ? null : b;
    return backgroundOf(this.base());
  }

  /** The room's elements, as every window reads them. */
  resolved(): Map<string, El> {
    return resolve(this.entries.entries());
  }

  /** The canvas the room's elements make: the file the room writes. */
  canvas(): CanvasDoc {
    return canvasOf(this.resolved().values(), this.base(), this.background());
  }

  /** The people's edits counted, as the server counts them. */
  private editsNow(): string {
    const out: [string, string][] = [];
    for (const [k, v] of this.meta.entries()) if (k.startsWith("edit:")) out.push([k, String(v)]);
    out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return out.map(([k, v]) => `${k}=${v};`).join("");
  }

  /** Whether the room holds edits it has not written yet. */
  get waiting(): boolean {
    return this.editsNow() !== String(this.meta.get("saved") ?? "");
  }

  /** The board's pane is up: the room's changes and the others reach it.
   *  `drawn` are the elements it drew from the file the room was made
   *  from: put into a room no window drew in yet. */
  attach(pane: BoardPane, drawn: readonly El[]): void {
    this.panes.add(pane);
    // The browser tests read the room's state (e2e-server/): only when they
    // ask for it (`__VERSO_TEST__`), as the board's scene is read.
    const test = (window as unknown as { __VERSO_TEST__?: { boardRoom?: unknown } }).__VERSO_TEST__;
    if (test) test.boardRoom = this;
    // What the board drew of the file, kept for a refusal: an element the
    // room does not hold (one who only sees the board never draws the file
    // in) goes back to it, never away (the real-phone test of 2026-11-22: a
    // player's refused drag of her token in a room no game master's window
    // drew in took the token off her board until a reload).
    for (const e of drawn) this.drawnAt.set(e.id, e);
    if (this.holdsMore) {
      // Drawn from the file while the room held more: what the room holds.
      this.pull(new Set(this.resolved().keys()), this.background());
    } else {
      // A room no window drew in may hold what players changed over the
      // file (a player's token moved before the game master opened the
      // board): drawn in, the room's versions are drawn over the file's,
      // or his board showed her token where the file had it.
      const held = this.entries.size > 0;
      this.seed(drawn);
      if (held && this.seeded) this.pull(new Set(this.resolved().keys()), this.background());
    }
    pane.people(this.people());
  }

  /** The board the file draws for one who only sees it, told anew while no
   *  window drew the file into the room (`meta.base`: the server's cut of
   *  the file with her eyes now — her sight moved with her token, a door
   *  opened, a light lit): drawn again in place, the room's own elements
   *  standing over it, what it no longer draws gone. Drawn once at the
   *  join, her board kept the light and the sight of where her token stood
   *  then (the real-phone test of 2026-11-22). */
  private rebase(): void {
    const draw = [...this.panes].find((p) => p.draw)?.draw;
    if (!draw) return;
    const next = draw(this.base());
    const room = this.resolved();
    const ids = new Set(next.map((e) => e.id));
    const out: El[] = [];
    const above = (id: string, was: El | undefined): number => Math.max(was ? rankOf(was).version : 0, this.known.get(id)?.version ?? 0) + 1;
    for (const e of next) {
      if (room.has(e.id)) continue;
      const was = this.drawnAt.get(e.id);
      if (was && sameSubstance(was, e)) continue;
      out.push({ ...e, version: above(e.id, was) });
    }
    for (const [id, was] of this.drawnAt) {
      if (ids.has(id) || room.has(id) || was.isDeleted) continue;
      out.push({ ...was, isDeleted: true, version: above(id, was) });
    }
    if (out.length === 0) return;
    for (const e of out) {
      this.drawnAt.set(e.id, e);
      this.known.set(e.id, rankOf(e));
    }
    for (const p of this.panes) p.apply(out, undefined);
  }

  /** Whether the room holds more than the file the board was drawn from:
   *  once a window drew the file in, all of it. One who only sees the
   *  board cannot draw it in (`seed`), and a room no game master's window
   *  drew in yet — theirs out of it, as WebKit leaves the room of a window
   *  not in front — still holds what a player who edits changed over the
   *  file since: drawn over it all the same, or the reader would never see
   *  it (ADR 0121 T2). Nothing of it is the reader's to send. */
  private get holdsMore(): boolean {
    return this.seeded || (!this.writable && this.entries.size > 0);
  }

  /** The file the room was made from, drawn (`drawn`), put into a room no
   *  window drew in yet: not anyone's edit, so nothing is written for it.
   *  A change made before it would make a file of a part of the board. */
  seed(drawn: readonly El[]): void {
    if (this.seeded || !this.writable || !this.open) return;
    this.doc.transact(() => {
      for (const e of drawn) {
        this.put(e);
        this.known.set(e.id, rankOf(e));
      }
      this.layouts.seeded(drawn);
      for (const e of drawn) this.drawnAt.set(e.id, e);
      this.meta.set("seeded", true);
      this.meta.set("background", backgroundOf(this.base()) ?? "");
    }, LOCAL);
  }

  /** Everything the room holds, into the boards again: what came in while
   *  a board was starting. */
  resync(): void {
    if (this.open && this.holdsMore) this.pull(new Set(this.resolved().keys()), this.background());
  }

  detach(pane: BoardPane): void {
    this.panes.delete(pane);
  }

  /** Whether this window's version of `e` is its own, still on its way. */
  mine(e: El): boolean {
    if (this.barred.has(e.id)) return false;
    // What this window never sends is never a change on its way: a marker
    // her board adjusted by itself stood against the room's next version of
    // it, and won half the time (the review of 2026-12-22).
    if (this.mute(e)) return false;
    // One who only sees the board never draws the file in: what her board
    // drew of it, unchanged, is the file's, not hers, and the room's
    // version wins (a reload in a room no game master's window drew in:
    // her token's move the room took was drawn back where the file had it).
    const drawn = this.drawnAt.get(e.id);
    if (!this.writable && drawn && sameDrawn(e, drawn)) return false;
    // Nor does she ever delete a token: a token her board holds deleted is
    // what the room took from her sight (`gone`), or a move of hers the
    // room refused while it held none of it — never a change of hers, and
    // the room's version wins. Counted hers, its rank tied the room's when
    // the token came back into her sight, and half the time her board kept
    // it deleted (the real-Mac review of 2026-11-23, the goblin brought
    // back into her light and not drawn; board-two-players-dark).
    if (!this.writable && e.isDeleted && isToken(nodeData(e))) return false;
    const sends = this.writable || (!this.back.has(e.id) && this.sends(e, undefined));
    return sends && (!this.adopting || this.keep.has(e.id)) && unsent(e, this.known);
  }

  /** The scenes this window, which only sees the board, may annotate in
   *  now (ADR 0121 T10c): the view's, as its elements say. */
  private open_: readonly { id: string; box: Box }[] = [];
  /** What her board changed that takes the room's version again. */
  private back = new Set<string>();
  /** What one who only sees the board put from this window: her own
   *  strokes, the ones her eraser takes. */
  private made = new Set<string>();
  /** Whether `id` is an annotation of hers: put from this window, or one
   *  her shadow says is hers (`mine`, the ids the server stamped with her
   *  account, ADR 0124 fork 3: after a reload too; never another's). */
  private hers(id: string): boolean {
    if (this.made.has(id)) return true;
    const told = this.meta.get("mine");
    return typeof told === "string" && told.split("\n").includes(id);
  }
  /** Whether one who only sees the board sends her change of `e`: an
   *  annotation where she may annotate, or a token's move (the room judges
   *  both: whose token, the walls, the pause, the switch). */
  private sends(e: El, was: El | undefined): boolean {
    // Her eraser takes only her own strokes (a reader's Desenho, ADR 0124
    // fork 3, 2026-11-20 and 2026-11-21): an annotation not hers is not
    // deleted from this window, and takes the room's version again.
    // (Asked with no `was` too: whether the board's deletion is its own.)
    if (e.isDeleted && (!was || !was.isDeleted) && !isToken(nodeData(e)) && !this.hers(e.id)) return false;
    return (this.open_.length > 0 && (isToken(nodeData(e)) || readerSends(e, was, this.open_))) || readerSendsArea(e, was, this.areas_);
  }
  annotateIn(open: readonly { id: string; box: Box }[] | null): void {
    this.open_ = !this.writable && this.reader && open ? open : [];
    const early = this.early;
    this.early = null;
    if (early && this.open_.length > 0) this.scene(early.scene, early.background, true);
  }
  /** A reader's change made before her scenes were known (`scene`). */
  private early: { scene: readonly El[]; user: boolean; background: string } | null = null;
  /** The scenes this window, which only sees the board, places areas in
   *  (ADR 0121 item 3): every scene of the board. */
  private areas_: readonly { id: string; box: Box }[] = [];
  areasIn(scenes: readonly { id: string; box: Box }[] | null): void {
    this.areas_ = !this.writable && this.reader && scenes ? scenes : [];
  }

  /** The board changed: what it changed goes to the room, in a moment.
   *  `user`: a person's edit is in it (only that leaves something to
   *  write; what the board adjusts by itself rides along). */
  scene(scene: readonly El[], background: string, user: boolean, dragging?: Readonly<Record<string, true>>): void {
    // Out of the room for good (closed, left): the board is drawn again.
    // One who only sees the board says only a person's edit, and only where
    // she may annotate (ADR 0121 T10c).
    // One who only sees the board, her scenes not known yet (they come a
    // moment after the mode): her first stroke is kept and goes once they
    // are (`annotateIn`), never lost (M4 of the real-app test of 2026-11-21).
    if (!this.writable && user && this.open && this.reader && this.open_.length === 0 && this.areas_.length === 0) {
      this.early = { scene, user: true, background };
      return;
    }
    if (!(this.writable || ((this.open_.length > 0 || this.areas_.length > 0) && user)) || !this.open) return;
    this.dragging = dragging ?? null;
    if (user) this.edited = true;
    // The room's state is on its way: kept, and sent after it is in.
    if (this.rejoining) {
      this.during = { scene, user: user || (this.during?.user ?? false), background };
      return;
    }
    const was = this.pending;
    this.pending = { scene, user: user || (was?.user ?? false), background };
    this.last = { scene, user: false, background };
    if (this.pushTimer === undefined) this.pushTimer = window.setTimeout(() => this.push(), PUSH_EVERY);
  }

  /** Send what the board holds of its own on the next beat, though it
   *  said nothing new (a change Excalidraw made by itself while taking the
   *  room's elements in). */
  private pushSoon(): void {
    if (this.pushTimer !== undefined) return;
    this.pushTimer = window.setTimeout(() => this.push(), PUSH_EVERY);
  }

  /** What a drag here moves that goes only with what follows it, once it is
   *  let go (`keepBack`). */
  private kept: ReadonlySet<string> = new Set();
  /** `ids` wait here until `keepBack(null)`: a scene's map dragged went out a
   *  step ahead of its scene, and the room had it for a moment out of its
   *  place in it — another shape of the scene, on which every player's
   *  explored map is forgotten (the play test of 2026-12-22). */
  keepBack(ids: readonly string[] | null): void {
    const had = this.kept.size > 0;
    this.kept = new Set(ids ?? []);
    if (had && this.kept.size === 0) this.pushSoon();
  }

  /** What waits to go out, now. */
  push(): void {
    window.clearTimeout(this.pushTimer);
    this.pushTimer = undefined;
    if (this.rejoining) return;
    // Nothing new said: the scene as last said, for what the board changed
    // by itself since (`pushSoon`).
    const p = this.pending ?? this.last;
    this.pending = null;
    if (!p || !(this.writable || this.open_.length > 0 || this.areas_.length > 0) || !this.open) return;
    const held = this.resolved();
    let changed = changedElements(p.scene, this.known).filter((e) => {
      if (this.barred.has(e.id)) return false;
      // Already put at this very rank: a scene the board said before the
      // room's answer came in is stale. The bug of 2026-11-19: a player's
      // move went alone (`moveToken`), the room landed her token at a
      // teleport's pair, and her scene of a moment before — the token on
      // the point — went out after it; the room refused it as "blocked" and
      // her window joined the room again, after every teleport.
      const sent = this.putRanks.get(e.id);
      const r = rankOf(e);
      if (sent && sent.version === r.version && sent.nonce === r.nonce) return false;
      // A scene's map on its way: with its scene, once let go (`keepBack`).
      if (this.kept.has(e.id) && !e.isDeleted) return false;
      // A player's token being dragged goes on its drop, never on the way:
      // the drop is the move the room judges (ADR 0121 T10, item 10).
      if (this.shadow && this.dragging?.[e.id] && isToken(nodeData(e))) return false;
      const was = held.get(e.id);
      // An element that is what the room told in substance (a version the
      // board bumped by itself): agreed on here, never sent — the server
      // would take it for nothing, and there is nothing to say.
      if (this.shadow && was && !e.isDeleted && sameSubstance(e, was)) {
        this.known.set(e.id, rankOf(e));
        return false;
      }
      // So is one the board drew of the file the room does not hold (a
      // room no window of the whole board drew in): her first move took
      // every such element for a change of hers, and took it off her
      // board — all white, her token alone (the real-phone test of
      // 2026-11-22).
      // One who only sees the board changes nothing the file drew but her
      // tokens' places: the board's own adjustments of the rest (a frame
      // a token moved in) are agreed on here, never taken back as hers.
      const drawn = this.drawnAt.get(e.id);
      if (this.shadow && !was && drawn && !e.isDeleted && (sameDrawn(e, drawn) || (!this.writable && !isToken(nodeData(e))))) {
        this.known.set(e.id, rankOf(e));
        return false;
      }
      if (!this.mute(e)) return true;
      // The board's own change of a marker: agreed on here, never sent.
      this.known.set(e.id, rankOf(e));
      return false;
    });
    if (!this.writable && !this.readerSplit(changed, held, p.user)) return;
    if (!this.writable) changed = changed.filter((e) => this.sends(e, held.get(e.id)));
    const bg = p.background === "transparent" ? "" : p.background;
    // The background is the person's to change, never the board loading.
    const bgChanged = p.user && this.seeded && (typeof this.meta.get("background") === "string" ? this.meta.get("background") : (backgroundOf(this.base()) ?? "")) !== bg;
    if (changed.length > 0 || bgChanged) {
      // A deletion jumps ahead of any move made meanwhile (roomModel.ts).
      // One who only sees the board sends hers as a move goes (T10c).
      this.movesAlone = !this.writable;
      if (!this.writable) this.movedToken = true;
      try {
      this.doc.transact(() => {
        for (const e of changed) {
          if (!this.writable && !held.has(e.id) && !e.isDeleted) this.made.add(e.id);
          // A stroke or shape not hers erased (a table player's room): what
          // the room's refusal is said as, if it refuses (`beforeRejoin`).
          if (this.shadow && e.isDeleted && !held.get(e.id)?.isDeleted && !nodeData(e) && !this.hers(e.id)) this.erasedNotHers = true;
          this.layouts.sent(e, held.get(e.id));
          this.put(sendable(e, held.get(e.id)));
          this.known.set(e.id, rankOf(e));
          this.sentIds.add(e.id);
        }
        if (bgChanged) this.meta.set("background", bg);
        if (p.user) this.meta.set(`edit:${this.doc.clientID}`, ++this.edits);
      }, LOCAL);
      } finally {
        this.movesAlone = false;
      }
      if (p.user) for (const e of changed) this.selfMade.delete(e.id);
    }
    // What the board shows that is not the room's winner, and is not a
    // change of its own still to go — a deletion as it was sent (jumped
    // ahead), a version of its own another outranked, one it was busy with
    // while the room's later version came in — takes the room's version
    // now: an undo here then counts from it, and nothing is left behind.
    const room = this.resolved();
    const behind = new Set<string>();
    for (const e of p.scene) {
      const w = room.get(e.id);
      if (!w || unsent(e, this.known)) continue;
      // The room's version let stand here, laid out this board's way.
      if ((this.selfMade.get(e.id) ?? 0) > SELF_MADE_MOST) continue;
      const a = rankOf(e);
      const b = rankOf(w);
      if (a.version !== b.version || a.nonce !== b.nonce) behind.add(e.id);
    }
    // An element the room holds and the board does not draw at all — taken
    // in while the board replaced its scene, and lost there (seen on macOS,
    // 2026-10-13: three windows agreed on the room and the file, and one of
    // them never drew an element another had just made) — is drawn now.
    // Tried a few times, so a board that will not take an element cannot
    // loop on it.
    const drawn = new Set(p.scene.map((e) => e.id));
    for (const id of room.keys()) {
      if (drawn.has(id)) {
        this.missing.delete(id);
        continue;
      }
      const n = (this.missing.get(id) ?? 0) + 1;
      this.missing.set(id, n);
      if (n <= MISSING_MOST) behind.add(id);
    }
    if (behind.size > 0) this.pull(behind, undefined);
  }

  /** One who only sees the board (ADR 0121 T10c): what her board changed
   *  that she may not send — anything outside a scene she may annotate in,
   *  of a kind no player adds, brought in or taken out — takes the room's
   *  version again, and a new element of hers there goes from her board, as
   *  the room would refuse it (said, as the room says it). False: nothing
   *  goes now (the board's own change, never a person's). */
  private readerSplit(changed: readonly El[], held: ReadonlyMap<string, El>, user: boolean): boolean {
    const back = changed.filter((e) => !this.sends(e, held.get(e.id)));
    this.back = new Set(back.map((e) => e.id));
    const pull = new Set(back.filter((e) => held.has(e.id)).map((e) => e.id));
    if (pull.size > 0) this.pull(pull, undefined);
    // A person's change of what is not hers taken back: said in one line
    // (the real-app test of 2026-11-21, I5), never whose it is — her eraser
    // over another's stroke, a drag of a token not hers.
    if (user) {
      const was = (e: El): El | undefined => held.get(e.id);
      const token = back.some((e) => was(e) && isToken(nodeData(e)) && (e["x"] !== was(e)?.["x"] || e["y"] !== was(e)?.["y"]));
      const erased = back.some((e) => was(e) && !isToken(nodeData(e)) && e.isDeleted && !was(e)?.isDeleted);
      if (token) this.handlers.refused?.(NOT_YOUR_TOKEN);
      else if (erased) this.handlers.refused?.(NOT_YOUR_STROKE);
    }
    // What the board drew of the file and she changed goes back to what it
    // drew, never off her board; anything else of hers the room does not
    // hold goes.
    const gone = back
      .filter((e) => !held.has(e.id) && !e.isDeleted)
      .map((e) => {
        const drawn = this.drawnAt.get(e.id);
        const version = rankOf(e).version + 1;
        return drawn && !drawn.isDeleted ? { ...drawn, version } : { ...e, isDeleted: true, version };
      });
    if (gone.length > 0) {
      for (const g of gone) this.known.set(g.id, rankOf(g));
      for (const p of this.panes) p.apply(gone);
      if (user) this.handlers.refused?.(READS_ONLY_WORDS);
    }
    return user;
  }

  /** `e` into the room at its version; the entries of it it outranks go.
   *  One a later version outranks stays beside it, and loses. */
  private put(e: El): void {
    const r = rankOf(e);
    this.unsentIds.add(e.id);
    this.putRanks.set(e.id, r);
    for (const key of outrankedKeys(this.entries.keys(), e.id, r)) this.entries.delete(key);
    this.entries.set(entryKey(e.id, r), JSON.stringify(e));
  }

  /** The room's elements `ids` (and its background), into the board — in
   *  a task of its own, after the tasks already queued, the ones asked for
   *  meanwhile together. Excalidraw changes its scene at once but its
   *  state (the selection above all) only when React renders, in a task it
   *  queued: a key or a pointer just handled — an undo selecting again an
   *  element it restored, a press selecting the element under it — can
   *  have a selection still to come. Handed the room's elements in
   *  between, the board deletes an element the person's own action is
   *  about to select, and draws it selected and deleted (Excalidraw's
   *  "[NONDELETED][INVARIANT] getSelectedElements skipping deleted
   *  selected element", seen on macOS and in Linux under load,
   *  2026-10-13). After those tasks, the selection the board reads is the
   *  one it will draw, and the elements another deleted leave it first. */
  private pull(ids: ReadonlySet<string>, background: string | null | undefined): void {
    for (const id of ids) this.pullIds.add(id);
    if (background !== undefined) this.pullBackground = background;
    if (this.pullQueued) return;
    this.pullQueued = true;
    nextTask(() => {
      this.pullQueued = false;
      const queued = this.pullIds;
      const bg = this.pullBackground;
      this.pullIds = new Set();
      this.pullBackground = undefined;
      // Never the stale document while a refusal is answered: it holds the
      // refused change, and the room's state comes in whole (`reborn`).
      if (this.open && !this.rejoining) this.pullNow(queued, bg);
    });
  }
  private pullIds = new Set<string>();
  private pullBackground: string | null | undefined = undefined;
  private pullQueued = false;
  private heldTimer: number | undefined;
  /** What the room took from her while her board was busy with it, until a
   *  pull that names it is taken: another change of the room in between
   *  forgot it, and the token stayed on her board. */
  private readonly held = new Set<string>();

  /** [`pull`], now. */
  private pullNow(ids: ReadonlySet<string>, background: string | null | undefined): void {
    for (const id of ids) this.held.delete(id);
    const all = this.resolved();
    // An element the room no longer holds at all (every entry of it gone,
    // as a player's shadow loses what she is not served now): deleted on
    // the board, one version above what it last agreed on, and agreed on so.
    const gone = new Map<string, Rank>();
    for (const id of ids) {
      const k = this.known.get(id);
      if (!all.has(id) && k) gone.set(id, { version: k.version + 1, nonce: k.nonce });
    }
    if (![...ids].some((id) => all.has(id)) && gone.size === 0 && background === undefined) return;
    // Every element of the room, not only the ones that changed: the board
    // is handed the room's own version of each element it agrees on, so
    // what it draws — the indices repaired the same in every window
    // (`repairedIndices`) — is made of the room's state alone, never of an
    // earlier repair this window made over fewer elements.
    const remote = [...all.values()];
    // Merged while `known` still says what the board last agreed on: a
    // change of its own not sent yet — a deletion above all — is told from
    // one the room already has (`mine`). What a board took in is agreed on
    // now; what it kept (its own, or what it is busy with) is not.
    if (this.panes.size === 0) {
      for (const e of remote) this.known.set(e.id, rankOf(e));
      return;
    }
    // The versions as the room holds them, taken before the board has
    // them: Excalidraw changes an element it is handed in place — a new
    // index where two share a place, a new version with its own nonce in
    // each window — and that change is the board's own, to be sent, not
    // the room's (seen on macOS, 2026-10-13: every window one version
    // ahead of the room, for good).
    const ranks = new Map(remote.map((e) => [e.id, rankOf(e)] as const));
    const taken = new Set<string>();
    for (const p of this.panes) for (const id of p.apply(remote, background, gone)) taken.add(id);
    for (const [id, r] of gone) if (taken.has(id)) this.known.set(id, r);
    // What the room took from her sight while she had it in her hand (a
    // token hidden as she drags it) goes once she lets go: no change of the
    // room says it again.
    for (const id of gone.keys()) if (!taken.has(id)) this.held.add(id);
    window.clearTimeout(this.heldTimer);
    if (this.held.size > 0) this.heldTimer = window.setTimeout(() => this.pull(this.held, undefined), HELD_AGAIN_MS);
    let own = false;
    const again = new Set<string>();
    for (const e of remote) {
      if (!taken.has(e.id)) continue;
      const rank = ranks.get(e.id)!;
      this.known.set(e.id, rank);
      if (!unsent(e, this.known)) {
        this.selfMade.delete(e.id);
        continue;
      }
      // Changed by the board itself as it took the room's version (a text
      // laid out again by another engine; never an index any more, which
      // `repairedIndices` hands it valid). Two engines that lay an element
      // out each their own way would answer each other's version for
      // ever: after a few rounds the board is handed the room's version
      // once more, as its own is not — so that it draws the room's — and
      // if it changes that one too, its own stands here, never sent.
      const n = (this.selfMade.get(e.id) ?? 0) + 1;
      this.selfMade.set(e.id, n);
      if (n <= SELF_MADE_MOST) own = true;
      else {
        this.known.set(e.id, rankOf(e));
        if (n === SELF_MADE_MOST + 1) again.add(e.id);
      }
    }
    // The room's version over the board's own, once (see above).
    if (again.size > 0) this.pull(again, undefined);
    // What the board changed of them by itself goes out on the next beat.
    if (own && this.writable) this.pushSoon();
  }

  /** The board as the room has it, merged over `local` (mergeScene). */
  merged(local: readonly El[], busy: ReadonlySet<string>): El[] {
    return mergeScene(local, this.resolved().values(), busy, (e) => this.mine(e));
  }

  protected override sending(): void {
    this.flightIds = new Set(this.unsentIds);
    this.unsentIds.clear();
  }

  protected override taken(): void {
    this.flightIds.clear();
  }

  protected override idle(): void {
    // A file sent while an update was still on its way was set aside by the
    // room (its state was not the room's yet): sent again, though the state
    // is the same.
    this.sentAt = "";
    // Every update was taken: nothing erased waits for an answer.
    this.erasedNotHers = false;
    // Every move sent was taken.
    for (const w of this.moveWaiters.splice(0)) w("ok");
    this.canvasSoon();
  }

  /** The elements being dragged now, as the board last said. */
  private dragging: Readonly<Record<string, true>> | null = null;
  /** Who waits for the room's answer to a token's move. */
  private readonly moveWaiters: ((a: MoveAnswer) => void)[] = [];
  /** This window moved a token of its own, or annotated in a scene (ADR 0121
   *  T10c), since it last had the room's state: one who only sees the board
   *  hands the room a file of it too. */
  private movedToken = false;

  /** A token of the person's own to `e`'s place (ADR 0121 T10): into the
   *  room at once — by one who only sees the board too, whose window sends
   *  nothing else — and judged there (the walls, the doors, the bounds, the
   *  pause). The answer once the room has it: a refusal takes the room's
   *  state in again, in place, as any. `back`: the move is her undo of her
   *  last move of that token (the decision of 2026-11-19), said to the room
   *  by the fact `back:<client>` in the same change — a teleport's undo
   *  crosses back, and an undo never fires a point (`board_undo.rs`). */
  moveToken(e: El, back = false): Promise<MoveAnswer> {
    if (!this.open || this.rejoining) return Promise.resolve("refused");
    return new Promise((done) => {
      this.moveWaiters.push(done);
      this.edited = true;
      this.movedToken = true;
      this.movesAlone = true;
      try {
        this.doc.transact(() => {
          this.put(e);
          this.known.set(e.id, rankOf(e));
          this.sentIds.add(e.id);
          this.meta.set(`edit:${this.doc.clientID}`, ++this.edits);
          if (back) this.meta.set(`back:${this.doc.clientID}`, `${e.id}\n${this.edits}`);
        }, LOCAL);
      } finally {
        this.movesAlone = false;
      }
    });
  }

  protected override lost(): void {
    // Let go by the room, not refused: the move goes again once back in,
    // and is answered then (`idle`).
    if (!outOfRoom(this.refusal)) {
      const why = answerOf(this.refusal);
      for (const w of this.moveWaiters.splice(0)) w(why);
    }
    super.lost();
  }

  /** Back in the room that had let this window go: what the board said
   *  while the join was on its way goes now, as any change. */
  protected override backInDone(): void {
    const during = this.during;
    this.during = null;
    if (!during) {
      if (this.pending) this.pushSoon();
      return;
    }
    this.pending = during;
    this.last = { scene: during.scene, user: false, background: during.background };
    this.pushSoon();
  }

  /** Hand the room the file, once the state rests, when edits wait. */
  private canvasSoon(): void {
    if (!(this.writable || this.movedToken) || !this.live || !this.waiting) return;
    window.clearTimeout(this.canvasTimer);
    this.canvasTimer = window.setTimeout(() => void this.sendCanvas(), CANVAS_AFTER);
  }

  /** The file this window's converter makes of the room's state now. */
  async sendCanvas(): Promise<void> {
    window.clearTimeout(this.canvasTimer);
    if (!(this.writable || this.movedToken) || !this.live || !this.open || !this.waiting) return;
    const at = toB64(Y.encodeStateVector(this.doc));
    if (at === this.sentAt) return;
    this.sentAt = at;
    const r = await commands.collabCanvas(this.path, at, JSON.stringify(this.canvas()));
    // The room could not make the file of this window's board: told as any
    // refusal of the room is (the board takes the room's state in again).
    if (r.status !== "ok" && r.error.kind === "refused" && this.shadow) {
      // Let go by the room: joined again (`backIn`), never a refusal said.
      if (outOfRoom(r.error.message)) this.refusal = r.error.message;
      this.lost();
    }
  }

  /** Everything this window changed is in the room, and the room has the
   *  file of it: before ⌘S, a closing tab, a choice on a conflict. */
  async flush(): Promise<void> {
    this.push();
    this.sentAt = "";
    await this.sendCanvas();
  }

  /** What the board changed so far is in the room (or the room's link is
   *  down, and it goes with the rejoin). */
  settled(): Promise<void> {
    this.push();
    return this.rested();
  }

  /** The changes of a canvas given anew — its text edited, a link
   *  rewritten — as elements at versions that win (roomModel.ts). */
  patch(elements: readonly El[]): void {
    if (!this.writable || !this.open || elements.length === 0) return;
    this.doc.transact(() => {
      for (const e of elements) this.put(e);
      this.meta.set(`edit:${this.doc.clientID}`, ++this.edits);
    }, LOCAL);
    this.pull(new Set(elements.map((e) => e.id)), undefined);
  }

  /** This window's pointer, for the others: at most every few frames,
   *  and where it came to rest last. */
  pointer(x: number, y: number, tool: "pointer" | "laser", button: "up" | "down"): void {
    this.lastPointer = { x, y, tool, button };
    if (this.pointerTimer !== undefined) return;
    const send = (): void => {
      const p = this.lastPointer;
      this.lastPointer = null;
      if (!p || !this.open) {
        this.pointerTimer = undefined;
        return;
      }
      this.awareness.setLocalStateField("pointer", { x: p.x, y: p.y, tool: p.tool });
      this.awareness.setLocalStateField("button", p.button);
      this.pointerTimer = window.setTimeout(send, POINTER_EVERY);
    };
    send();
  }
  private lastPointer: { x: number; y: number; tool: "pointer" | "laser"; button: "up" | "down" } | null = null;

  /** This window's ruler, for the others: at most every few frames, and
   *  put down at once (ADR 0121 item 3). */
  ruler(r: Ruler | null): void {
    if (r === null) {
      window.clearTimeout(this.rulerTimer);
      this.rulerTimer = undefined;
      this.rulerNext = undefined;
      this.awareness.setLocalStateField("ruler", null);
      return;
    }
    this.rulerNext = r;
    if (this.rulerTimer !== undefined) return;
    const send = (): void => {
      const next = this.rulerNext;
      this.rulerNext = undefined;
      if (!next || !this.open) {
        this.rulerTimer = undefined;
        return;
      }
      this.awareness.setLocalStateField("ruler", next);
      this.rulerTimer = window.setTimeout(send, POINTER_EVERY);
    };
    send();
  }

  /** Bring everyone here (ADR 0121 item 13, T7b): a rectangle of the board
   *  and the call's number, a presence put down again after a few seconds
   *  so that a window that comes later is not moved by an old one. */
  bring(rect: [number, number, number, number]): void {
    window.clearTimeout(this.bringTimer);
    const n = Date.now();
    this.awareness.setLocalStateField("bring", { rect, n } satisfies Bring);
    this.bringTimer = window.setTimeout(() => this.awareness.setLocalStateField("bring", null), BRING_FOR);
  }
  private bringTimer: number | undefined;

  /** A ping (ADR 0124): a point of a scene and a number, put down again
   *  after a moment, so a window that comes later sees no old one. */
  ping(scene: string, at: [number, number]): void {
    window.clearTimeout(this.pingTimer);
    this.awareness.setLocalStateField("ping", { scene, at, n: Date.now() } satisfies Ping);
    this.pingTimer = window.setTimeout(() => this.awareness.setLocalStateField("ping", null), PING.presenceMs);
  }
  private pingTimer: number | undefined;

  watchPeople(cb: () => void): () => void {
    this.peopleWatchers.add(cb);
    return () => void this.peopleWatchers.delete(cb);
  }

  /** This window's selection, for the others. */
  selected(ids: readonly string[]): void {
    this.awareness.setLocalStateField("selected", [...ids]);
  }

  /** This window's targets (ADR 0124's T), for the others; none: put down.
   *  Kept, and told again once the room's state is new (`reborn`). */
  targets(ids: readonly string[]): void {
    this.targetIds = [...ids];
    this.awareness.setLocalStateField("targets", ids.length > 0 ? [...ids] : null);
  }
  private targetIds: string[] = [];

  /** The others on the board, as Excalidraw draws them: their pointer,
   *  their selection, their name and colour. */
  people(): Map<string, Person> {
    const out = new Map<string, Person>();
    for (const [id, state] of this.awareness.getStates()) {
      if (id === this.doc.clientID) continue;
      const s = state as { user?: { name?: string; color?: string; colorLight?: string }; pointer?: Person["pointer"]; button?: "up" | "down"; selected?: string[]; ruler?: unknown; bring?: unknown; ping?: unknown; targets?: unknown };
      const name = s.user?.name;
      if (!name) continue;
      const stroke = s.user?.color ?? "#b5651d";
      const person: Person = { username: name, color: { background: s.user?.colorLight ?? `${stroke}33`, stroke }, id: String(id) };
      if (s.pointer && Number.isFinite(s.pointer.x) && Number.isFinite(s.pointer.y)) person.pointer = { x: s.pointer.x, y: s.pointer.y, tool: s.pointer.tool === "laser" ? "laser" : "pointer" };
      if (s.button === "down" || s.button === "up") person.button = s.button;
      const ruler = rulerOf(s.ruler);
      if (ruler) person.ruler = ruler;
      const bring = bringOf(s.bring);
      if (bring) person.bring = bring;
      const ping = pingOf(s.ping);
      if (ping) person.ping = ping;
      const targets = targetsOf(s.targets);
      if (targets && targets.length > 0) person.targets = targets;
      if (Array.isArray(s.selected)) person.selectedElementIds = Object.fromEntries(s.selected.filter((x) => typeof x === "string").map((x) => [x, true] as const));
      out.set(String(id), person);
    }
    return out;
  }

  /** A room made again from the file loses nothing of this one when every
   *  edit it held was written (`waiting`: the count the room wrote is the
   *  count of edits; a shadow is told its own). One that waited may have
   *  lost what was made in the last moments before the link dropped: said
   *  (`closed("lost")`) unless the new room holds the very same elements.
   *  A new room no window drew in yet holds none, so before this a board
   *  always said its edits were lost (the review of 2026-12-06). */
  protected sameAs(fresh: Y.Doc): boolean {
    if (!this.waiting) return true;
    const theirs = resolve(fresh.getMap<string>("elements").entries());
    const mine = this.resolved();
    if (theirs.size !== mine.size) return false;
    for (const [id, e] of mine) {
      const t = theirs.get(id);
      if (!t || rankOf(t).version !== rankOf(e).version || rankOf(t).nonce !== rankOf(e).nonce) return false;
    }
    return true;
  }

  override leave(): void {
    window.clearTimeout(this.heldTimer);
    window.clearTimeout(this.barredTimer);
    window.clearTimeout(this.pushTimer);
    window.clearTimeout(this.canvasTimer);
    window.clearTimeout(this.pointerTimer);
    window.clearTimeout(this.rulerTimer);
    window.clearTimeout(this.bringTimer);
    window.clearTimeout(this.pingTimer);
    this.panes.clear();
    super.leave();
  }
}

/** Run `f` in a task of its own, after the tasks already queued (a
 *  posted message: not delayed as a timer is in a window in the
 *  background). */
function nextTask(f: () => void): void {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    f();
  };
  port2.postMessage(null);
}

/** Join the room of the board at `path`: null where the side keeps no
 *  rooms, the person keeps the folder local, or the link is down. */
export function joinBoard(path: string, handlers: CollabHandlers, writable: boolean, catching?: () => void): Promise<BoardSession | null> {
  return joinRoom(
    path,
    catching,
    (joined, synced) => {
      if (joined.kind !== "board") return null;
      const s = new BoardSession(path, joined, handlers, synced);
      s.writable = writable && !s.reader;
      return s;
    },
    // The same board in another tab of this window: one place in the room.
    { handlers, is: (s): s is BoardSession => s instanceof BoardSession },
  );
}

/** Into the room of the board at `path` for one change, with no tab: the
 *  elements `change` makes of the room's (null: nothing to change), sent,
 *  the room handed the file and asked to write it, and out. False when no
 *  room took it: the caller writes the file as before. */
export async function visitBoard(path: string, change: (room: ReadonlyMap<string, El>, base: CanvasDoc) => El[] | null, draw: (base: CanvasDoc) => El[]): Promise<boolean> {
  // Someone is in it, and this window may go in (roomSide: the side keeps
  // rooms, the person keeps the folder live, this window holds no tab of it).
  if (!(await roomSide.present(path).catch(() => false))) return false;
  const r = await commands.collabJoin(path);
  if (r.status !== "ok" || r.data.read_only || r.data.kind !== "board") {
    if (r.status === "ok") void commands.collabLeave(path);
    return false;
  }
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, fromB64(r.data.update), REMOTE);
    const entries = doc.getMap<string>("elements");
    const meta = doc.getMap("meta");
    const base = (typeof meta.get("base") === "string" ? parseCanvas(meta.get("base") as string) : null) ?? { nodes: [], edges: [] };
    // A room no window drew in yet: the file it was made from goes in
    // first, or the room would write a part of the board.
    const unseeded = meta.get("seeded") !== true;
    const room = unseeded ? new Map(draw(base).map((e) => [e.id, e] as const)) : resolve(entries.entries());
    const els = change(room, base);
    if (!els) return true;
    if (els.length === 0) return true;
    const before = Y.encodeStateVector(doc);
    doc.transact(() => {
      if (unseeded) {
        for (const e of room.values()) entries.set(entryKey(e.id, rankOf(e)), JSON.stringify(e));
        meta.set("seeded", true);
        meta.set("background", backgroundOf(base) ?? "");
      }
      for (const e of els) {
        const rank = rankOf(e);
        for (const key of outrankedKeys(entries.keys(), e.id, rank)) entries.delete(key);
        entries.set(entryKey(e.id, rank), JSON.stringify(e));
      }
      meta.set(`edit:${doc.clientID}`, 1);
    }, LOCAL);
    const sent = await commands.collabUpdate(path, toB64(Y.encodeStateAsUpdate(doc, before)));
    if (sent.status !== "ok") return false;
    const bg = meta.get("background");
    const background = typeof bg === "string" ? (bg === "" ? null : bg) : backgroundOf(base);
    await commands.collabCanvas(path, toB64(Y.encodeStateVector(doc)), JSON.stringify(canvasOf(resolve(entries.entries()).values(), base, background)));
    await commands.collabSave(path);
    return true;
  } finally {
    doc.destroy();
    await commands.collabLeave(path);
  }
}
