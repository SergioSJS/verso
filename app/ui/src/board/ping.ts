// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The ping (ADR 0124; the maintainer, 2026-11-19: "sim, alta prioridade"),
// with no DOM: a plain ping everyone at the table sees — hold the click
// (or K) on a spot, and an expanding ring with the pinger's name shows for
// about two seconds. A presence, never written: the scene it marks, a
// point in board units and a number (the server keeps it to that and tells
// a player only one on a scene she sees, `presence.rs`). A window shows a
// ping only inside a scene it has, at a point inside that scene's box. It
// says "a ping here" and nothing more, also over the fog: where to ping is
// the pinger's choice.
//
// The game master's Shift + hold is "Trazer todos aqui": his view, its
// middle at the spot, told as the bring (a rectangle and a number); each
// player's window then asks for 5 s, and with no "Não" her view moves.

import { type Box } from "./scene";

export type Ping = { scene: string; at: [number, number]; n: number };

/** How long a press stays still to be a ping, how far it may wander, how
 *  long a ping shows, how long it stays in the presence, and how long a
 *  player has to say Não to a bring (ms, px). */
export const PING = { holdMs: 450, holdPx: 6, showMs: 2000, presenceMs: 2600, askMs: 5000 } as const;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A ping as a presence told it (the server's `ping_of`), or null. */
export function pingOf(v: unknown): Ping | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as { scene?: unknown; at?: unknown; n?: unknown };
  if (typeof o.scene !== "string" || o.scene.length === 0 || o.scene.length > 128) return null;
  if (!Array.isArray(o.at) || o.at.length !== 2) return null;
  const [x, y] = o.at as unknown[];
  if (!finite(x) || !finite(y) || Math.abs(x) > 1e9 || Math.abs(y) > 1e9) return null;
  if (!finite(o.n) || !Number.isInteger(o.n) || o.n < 0 || o.n >= 2 ** 53) return null;
  return { scene: o.scene, at: [x, y], n: o.n };
}

const inside = (b: Box, x: number, y: number): boolean => x >= b.x && y >= b.y && x <= b.x + b.width && y <= b.y + b.height;

/** A ping being shown: who, where, since when. */
export type Shown = { who: string; ping: Ping; at: number; color?: string | undefined };

/** The pings a window shows: each person's told once, by its number; only
 *  in a scene the window has, at a point inside it; gone after `showMs`. */
export class PingsSeen {
  private last = new Map<string, number>();
  private shown: Shown[] = [];

  /** A ping already in the presence when the window came: old, not shown. */
  known(who: string, ping: Ping): void {
    this.last.set(who, ping.n);
  }

  /** Whether `ping` from `who` is new and is shown here now. */
  take(who: string, ping: Ping, scenes: readonly { id: string; box: Box }[], now: number, color?: string): boolean {
    if (this.last.get(who) === ping.n) return false;
    this.last.set(who, ping.n);
    const sc = scenes.find((s) => s.id === ping.scene);
    if (!sc || !inside(sc.box, ping.at[0], ping.at[1])) return false;
    this.shown = this.shown.filter((s) => s.who !== who);
    this.shown.push({ who, ping, at: now, color });
    return true;
  }

  /** The pings still shown at `now`, oldest first. */
  live(now: number): Shown[] {
    this.shown = this.shown.filter((s) => now - s.at <= PING.showMs);
    return [...this.shown];
  }
}

/** A press held: still waiting, a ping (long enough and still), or moved
 *  first (a pan or a drag, never a ping). */
export function holdState(p: { ms: number; px: number }): "wait" | "ping" | "moved" {
  if (p.px > PING.holdPx) return "moved";
  return p.ms >= PING.holdMs ? "ping" : "wait";
}

/** "Trazer todos aqui" at a spot: the game master's view, the same size,
 *  its middle at the spot (Foundry's pan ping: everyone at his zoom). */
export function bringAt(view: Box, at: { x: number; y: number }): Box {
  return { x: at.x - view.width / 2, y: at.y - view.height / 2, width: view.width, height: view.height };
}

/** Whether a key answers Não to a bring's or a call's question (Fable
 *  2026-11-21 board-ui M14: five seconds is short to reach a button by
 *  Tab or with a screen reader): Esc anywhere, N outside a field (no
 *  player's mode has N), never with ⌘, Ctrl or Alt. */
export function answersNo(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, inField: boolean): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.key === "Escape" || (!inField && (e.key === "n" || e.key === "N"));
}

/** The whole seconds a player still has to say Não (5 → 0). */
export function askLeft(started: number, now: number): number {
  return Math.max(0, Math.ceil((PING.askMs - (now - started)) / 1000));
}
