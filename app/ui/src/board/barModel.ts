// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table bar's order and its tools, with no DOM (the maintainer,
// 2026-11-18: "faz mais sentido serem apenas ícones com hover rápido
// mostrando o que é"; the bar "mistura ferramentas e interruptores").
// Icons only, in four groups always in this order — the mode (Jogar ·
// Preparar), the tools (one at a time: Régua, Paredes, Névoa, Grade, a
// slot for more), the switches (on or off, said by the icon pressed) and
// the session (Trazer todos, Chamar todos, Janela do jogador, ⋯) — the
// same order in both modes and on every size: where the row is short the
// first entries stay and the rest go behind ⋯ in the same order.

import { type IconName } from "../icons";

export type BarGroup = "mode" | "tools" | "toggles" | "session";
export const GROUPS: readonly BarGroup[] = ["mode", "tools", "toggles", "session"];

/** One icon of the bar. A switch has `pressed`; a tool has `pressed` too
 *  (it is on while it is open). */
export type BarEntry = {
  id: string;
  group: BarGroup;
  icon?: IconName;
  d?: string;
  /** The name, said by the tooltip and to a screen reader; never changes with the state. */
  label: string;
  /** A line more in the tooltip: what it does. */
  desc?: string | undefined;
  run: () => void;
  pressed?: boolean | undefined;
  /** A state to see at once (the scene paused). */
  alert?: boolean;
  /** Shown, not usable now (nothing to undo): the bar keeps its order. */
  disabled?: boolean;
  testId: string;
};

/** An item that lives only behind ⋯ (rare actions), or in the where chip's list. */
export type MenuItem = { id: string; icon?: IconName; d?: string; label: string; desc?: string | undefined; title?: string | undefined; run: () => void; pressed?: boolean | undefined; disabled?: boolean | undefined; testId?: string; note?: boolean; sep?: boolean; group?: BarGroup; checked?: boolean };

/** The entries in the bar's order: by group, then as given. */
export function ordered(entries: readonly BarEntry[]): BarEntry[] {
  return GROUPS.flatMap((g) => entries.filter((e) => e.group === g));
}

/** The first `shown` entries stay on the row; the mode is never put away.
 *  The rest go behind ⋯ in the same order, before the menu's own items. */
export function split(entries: readonly BarEntry[], shown: number): { row: BarEntry[]; rest: BarEntry[] } {
  const all = ordered(entries);
  const modes = all.filter((e) => e.group === "mode").length;
  const n = Math.max(modes, Math.min(all.length, shown));
  return { row: all.slice(0, n), rest: all.slice(n) };
}

/** Where a divider goes on the row: before each entry that starts a group
 *  after another one. */
export function dividers(row: readonly BarEntry[]): Set<string> {
  const out = new Set<string>();
  for (let i = 1; i < row.length; i++) if (row[i]!.group !== row[i - 1]!.group) out.add(row[i]!.id);
  return out;
}

/** An entry put away behind ⋯, as a menu item. */
export const asItem = (e: BarEntry): MenuItem => ({ id: e.id, ...(e.icon ? { icon: e.icon } : {}), ...(e.d ? { d: e.d } : {}), label: e.label, desc: e.desc, run: e.run, pressed: e.pressed, disabled: e.disabled, testId: e.testId, group: e.group });

/** The tools are one at a time: given which were on and which are on now,
 *  the ones to close — every other one, when one was just opened (the
 *  last in the given order if several were). */
export function toClose(was: Readonly<Record<string, boolean>>, now: Readonly<Record<string, boolean>>): string[] {
  const opened = Object.keys(now).filter((k) => now[k] && !was[k]);
  const keep = opened[opened.length - 1];
  if (keep === undefined) return [];
  return Object.keys(now).filter((k) => k !== keep && now[k]);
}

/** A tool of the bar given by a part of the board (the teleport points'
 *  editor, a later step, comes in here). */
export type BarTool = { id: string; label: string; desc?: string; icon?: IconName; d?: string; on: boolean; toggle: () => void; testId?: string };
