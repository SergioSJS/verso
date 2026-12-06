// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which window of this device sounds at a table (decided 2026-12-06): when
// several windows of one app or browser sit at the same table, ONE plays its
// sound — the music, a scene's ambience and positional sources, a live
// share, the chime, the dice — so the laptop's window and the board on a TV
// beside it do not play everything twice. The window that joined first
// sounds, until the person presses *Sound here* in another, which takes it
// over; when the window that sounds closes or leaves the table, the next one
// (the earliest left, or the one whose *Sound here* still holds) takes over
// by itself. Other devices, even of the same account, all keep sounding.
//
// The windows talk over a BroadcastChannel named by the folder and the
// table: browser tabs of one origin, and the app's windows, which load the
// same origin and storage (the volume and mute of run.ts reach every window
// by the same storage). It works in a page without a secure context (a
// server over plain HTTP), where Web Locks do not exist. No channel: the
// window sounds, as before. Nothing is sent outside this device.
//
// `Election` is the rule with no DOM and no clock of its own (the tests
// drive it); the rest of the file wires it to a channel and a timer.

type RolledMsg = { kind: "rolled"; id: string };
type Claim = { id: string; at: number };
export type HereMsg =
  | { kind: "hello"; id: string; joined: number; claim: Claim | null; reply: boolean }
  | { kind: "take"; id: string; at: number; joined: number }
  | { kind: "bye"; id: string };

/** How often a window with others at the table says it is still there. */
export const BEAT_MS = 20_000;
/** A window not heard for this long is gone (closed without a word: a
 *  crash). Long, because a hidden tab's timers may run once a minute. */
export const GONE_MS = 150_000;

export class Election {
  private readonly peers = new Map<string, { joined: number; seen: number }>();
  /** The last *Sound here* pressed, by whichever window. */
  private claim: Claim | null = null;

  constructor(
    readonly id: string,
    private readonly joined: number,
    private readonly send: (m: HereMsg) => void,
  ) {
    send({ kind: "hello", id, joined, claim: null, reply: false });
  }

  /** A word from another window of this device at the same table. */
  receive(m: HereMsg, now: number): void {
    if (m.id === this.id) return;
    if (m.kind === "bye") {
      this.peers.delete(m.id);
      return;
    }
    const known = this.peers.has(m.id);
    this.peers.set(m.id, { joined: m.joined, seen: now });
    if (m.kind === "take") {
      this.adopt({ id: m.id, at: m.at });
      return;
    }
    this.adopt(m.claim);
    // A newcomer learns who is here (and whose *Sound here* holds) at once.
    if (!known && !m.reply) this.send({ kind: "hello", id: this.id, joined: this.joined, claim: this.claim, reply: true });
  }

  /** *Sound here* pressed in this window. */
  takeOver(now: number): void {
    this.claim = { id: this.id, at: now };
    this.send({ kind: "take", id: this.id, at: now, joined: this.joined });
  }

  /** Every `BEAT_MS`: still here, to the others; the ones gone quiet are gone. */
  tick(now: number): void {
    for (const [id, p] of this.peers) if (now - p.seen > GONE_MS) this.peers.delete(id);
    if (this.peers.size > 0) this.send({ kind: "hello", id: this.id, joined: this.joined, claim: this.claim, reply: true });
  }

  /** This window leaves the table or closes. */
  leave(): void {
    this.send({ kind: "bye", id: this.id });
  }

  /** The window that sounds: the last *Sound here* of a window still
   *  here, else the one that joined first. */
  holder(): string {
    const c = this.claim;
    if (c && (c.id === this.id || this.peers.has(c.id))) return c.id;
    let best = { id: this.id, joined: this.joined };
    for (const [id, p] of this.peers) if (p.joined < best.joined || (p.joined === best.joined && id < best.id)) best = { id, joined: p.joined };
    return best.id;
  }

  /** Whether this window sounds now. A window that just joined sounds
   *  until the others answer, a moment later, that one of them does: no
   *  sound starts in that moment (an element loads for longer), and a
   *  window alone never waits. */
  sounds(): boolean {
    return this.holder() === this.id;
  }

  private adopt(c: Claim | null): void {
    if (!c) return;
    const was = this.claim;
    if (!was || c.at > was.at || (c.at === was.at && c.id > was.id)) this.claim = c;
  }
}

// --- This window ----------------------------------------------------------

type Seat = { key: string; e: Election; ch: BroadcastChannel; beat: ReturnType<typeof setInterval> };
let seat: Seat | null = null;
let was = { sounds: true, elsewhere: false };
const subs = new Set<() => void>();

/** Told when this window starts or stops sounding. */
export function onHere(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Whether this window sounds: at no table, alone at it, or the one chosen. */
export function soundsHere(): boolean {
  return !seat || seat.e.sounds();
}

/** Whether this window sounds a roll's dice (decided 2026-12-06): a roll
 *  it made itself (`own`) always — its own action's feedback, even while
 *  another window of this device sounds the table; anyone else's only
 *  where the table sounds, and not a roll `id` another window of this
 *  device has already sounded (told by `announceOwnRoll`; heard once). */
export function diceSoundHere(own: boolean, id?: string): boolean {
  if (own) return true;
  if (id !== undefined && rolledElsewhere.delete(id)) return false;
  return soundsHere();
}

/** The rolls other windows of this device made and sounded, whose entry
 *  may still arrive here from the table: bounded, the oldest forgotten (a
 *  roll whose entry never comes, a secret one, leaves nothing for long). */
const rolledElsewhere = new Set<string>();
const ROLLED_MOST = 32;

/** This window sounded the dice of a roll it made (`id`, as the table's
 *  entry for it will name it): the other windows of the device, which
 *  hear the entry too, skip that one. Sent as the fall starts, ahead of
 *  the entry reaching a window that has to load the dice's sound first;
 *  if it ever came after, the roll is heard twice, once. */
export function announceOwnRoll(id: string): void {
  seat?.ch.postMessage({ kind: "rolled", id } satisfies RolledMsg);
}

/** Whether another window of this device sounds this table instead. */
export function soundElsewhere(): boolean {
  return !!seat && !seat.e.sounds();
}

function check(): void {
  const now = { sounds: soundsHere(), elsewhere: soundElsewhere() };
  if (now.sounds === was.sounds && now.elsewhere === was.elsewhere) return;
  was = now;
  for (const fn of [...subs]) fn();
}

/** This window leaves the table's sound at once: the desktop app's window
 *  closing (main.ts), which may go without a `pagehide`. */
export function leaveSoundSeat(): void {
  leaveSeat();
  check();
}

function leaveSeat(): void {
  if (!seat) return;
  seat.e.leave();
  clearInterval(seat.beat);
  seat.ch.close();
  seat = null;
}

const isMsg = (d: unknown): d is HereMsg => {
  const m = d as Partial<HereMsg> | null;
  return !!m && typeof m === "object" && typeof m.id === "string" && (m.kind === "hello" || m.kind === "take" || m.kind === "bye");
};

/** The table this window sits at (its folder and name), or none. */
export function soundSeat(key: string | null): void {
  if (seat?.key === key) return;
  leaveSeat();
  if (key !== null && typeof BroadcastChannel === "function") {
    // Encoded: the key holds a NUL between folder and table, which some engines cut a channel's name at.
    const ch = new BroadcastChannel(`verso-sound-here:${encodeURIComponent(key)}`);
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    // When it joined, finer than a millisecond: windows the app restores together join in the same one.
    const joined = typeof performance === "object" ? performance.timeOrigin + performance.now() : Date.now();
    const e = new Election(id, joined, (m) => ch.postMessage(m));
    ch.onmessage = (ev: MessageEvent) => {
      const d = ev.data as Partial<RolledMsg> | null;
      if (d && d.kind === "rolled" && typeof d.id === "string") {
        rolledElsewhere.add(d.id);
        if (rolledElsewhere.size > ROLLED_MOST) rolledElsewhere.delete(rolledElsewhere.values().next().value as string);
        return;
      }
      if (!isMsg(ev.data)) return;
      e.receive(ev.data, Date.now());
      check();
    };
    const beat = setInterval(() => {
      e.tick(Date.now());
      check();
    }, BEAT_MS);
    seat = { key, e, ch, beat };
  }
  check();
}

/** *Sound here*: this window takes the table's sound over. */
export function soundHereNow(): void {
  seat?.e.takeOver(Date.now());
  check();
}

let installed = false;
/** The table the page sat at when it was hidden into the cache. */
let lastKey: string | null = null;
/** A closing page says so (its sound goes to the next window at once); a
 *  page back from the cache sits down again; a page shown again says it
 *  is still here. */
export function installSoundHere(): void {
  if (installed) return;
  installed = true;
  addEventListener("pagehide", () => {
    lastKey = seat?.key ?? null;
    leaveSeat();
  });
  addEventListener("pageshow", (e) => {
    if ((e as PageTransitionEvent).persisted && !seat && lastKey !== null) soundSeat(lastKey);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !seat) return;
    seat.e.tick(Date.now());
    check();
  });
}
