// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table bar's order and its tools, with no DOM (the maintainer,
// 2026-11-18: "faz mais sentido serem apenas ícones com hover rápido
// mostrando o que é"; the bar "mistura ferramentas e interruptores").
// Icons only, in two groups always in this order — the switches (on or
// off, said by the icon pressed) and the session (Desfazer, Trazer todos
// aqui, Janela do jogador, ⋯) — the same order on every size: where the
// row is short the first entries stay and the rest go behind ⋯ in the same
// order. The modes and their tools are the rail's (ADR 0124, railModel.ts).

import { type RowIcon } from "../icons";

export type BarGroup = "toggles" | "session";
export const GROUPS: readonly BarGroup[] = ["toggles", "session"];

/** One icon of the bar. A switch has `pressed`. */
export type BarEntry = RowIcon & {
  id: string;
  group: BarGroup;
  /** The name, said by the tooltip and to a screen reader; never changes with the state. */
  label: string;
  /** A line more in the tooltip: what it does. */
  desc?: string | undefined;
  run: () => void;
  pressed?: boolean | undefined;
  /** Behind ⋯, where its words are read: what a press does now, in place
   *  of the name and the pressed look. */
  inMenu?: { label: string; d: string } | undefined;
  /** A state to see at once (the scene paused). */
  alert?: boolean;
  /** Shown, not usable now (nothing to undo): the bar keeps its order. */
  disabled?: boolean;
  testId: string;
};

/** An item that lives only behind ⋯ (rare actions), or in the where chip's list. */
export type MenuItem = MenuLine | MenuWords;
export type MenuLine = RowIcon & { id: string; label: string; desc?: string | undefined; title?: string | undefined; run: () => void; pressed?: boolean | undefined; disabled?: boolean | undefined; testId?: string; note?: never; sep?: never; group?: BarGroup; checked?: boolean; sub?: readonly MenuItem[]; /** Kept from the players: an eye struck through after the name, with these words. */ hidden?: string | undefined };
/** Words with nothing to do (a heading, who is not here), or a line between two parts. */
export type MenuWords = { id: string; label: string; testId?: string } & ({ note: true; sep?: never } | { sep: true; note?: never });

/** The entries in the bar's order: by group, then as given. */
export function ordered(entries: readonly BarEntry[]): BarEntry[] {
  return GROUPS.flatMap((g) => entries.filter((e) => e.group === g));
}

/** The first `shown` entries stay on the row; the rest go behind ⋯ in the
 *  same order, before the menu's own items. */
export function split(entries: readonly BarEntry[], shown: number): { row: BarEntry[]; rest: BarEntry[] } {
  const all = ordered(entries);
  const n = Math.max(0, Math.min(all.length, shown));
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
export const asItem = (e: BarEntry): MenuItem => ({ ...(e.inMenu ? { d: e.inMenu.d } : e.icon ? { icon: e.icon } : { d: e.d }), id: e.id, label: e.inMenu?.label ?? e.label, desc: e.desc, run: e.run, pressed: e.inMenu ? undefined : e.pressed, disabled: e.disabled, testId: e.testId, group: e.group });

/** The tools are one at a time: given which were on and which are on now,
 *  the ones to close — every other one, when one was just opened (the
 *  last in the given order if several were). */
export function toClose(was: Readonly<Record<string, boolean>>, now: Readonly<Record<string, boolean>>): string[] {
  const opened = Object.keys(now).filter((k) => now[k] && !was[k]);
  const keep = opened[opened.length - 1];
  if (keep === undefined) return [];
  return Object.keys(now).filter((k) => k !== keep && now[k]);
}

/** A tool given by a part of the board (the teleport points' editor): a
 *  mode of the rail opens it. */
export type BarTool = RowIcon & { id: string; label: string; desc?: string; on: boolean; toggle: () => void; testId?: string };
