// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where everyone is at a table (ADR 0121 item 13; the maintainer,
// 2026-11-18: "tem que ser possível invocar o jogador pra ver o mapa
// certo"), worked out with no window: the scenes a board file names, the
// game master's line "In this scene · In another", and a place's words.

import type { TablePlace } from "../bindings";

/** A scene's group node id and its name, as the board file holds them. */
export function scenesInCanvas(text: string, untitled = ""): Map<string, string> {
  const out = new Map<string, string>();
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return out;
  }
  const nodes = typeof doc === "object" && doc !== null ? (doc as { nodes?: unknown }).nodes : null;
  if (!Array.isArray(nodes)) return out;
  for (const n of nodes) {
    if (typeof n !== "object" || n === null) continue;
    const r = n as { id?: unknown; type?: unknown; label?: unknown; verso?: unknown };
    const scene = typeof r.verso === "object" && r.verso !== null ? (r.verso as { scene?: unknown }).scene : null;
    if (r.type !== "group" || typeof r.id !== "string" || typeof scene !== "object" || scene === null) continue;
    out.set(r.id, typeof r.label === "string" && r.label.trim() !== "" ? r.label : untitled);
  }
  return out;
}

/** A board's name: its file's, without the folder and `.canvas`. */
export function boardName(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.canvas$/i, "");
}

/** The players in the scene `scene` of `board`, and everyone else, each
 *  list in the order given. */
export function splitPlaces(people: readonly TablePlace[], board: string, scene: string | null): { here: TablePlace[]; elsewhere: TablePlace[] } {
  const here: TablePlace[] = [];
  const elsewhere: TablePlace[] = [];
  for (const p of people) (scene !== null && p.board === board && p.scene === scene ? here : elsewhere).push(p);
  return { here, elsewhere };
}

/** Where a person is, in words: the scene first, then its board ("Scene ·
 *  Board") only when it is not `from`, the board the game master is on
 *  (the gate of 2026-11-18: "Bruno Cripta dos Sussurros › C…" cut the
 *  scene, the one useful word); the board alone; or out of any scene.
 *  `sceneName` answers null for a scene not known. */
export function placeWords(p: TablePlace, sceneName: (board: string, scene: string) => string | null, out: string, from?: string | null): string {
  if (p.board === null) return out;
  const scene = p.scene === null ? null : sceneName(p.board, p.scene);
  if (from !== undefined && from !== null && p.board === from) return scene ?? boardName(p.board);
  return scene ? `${scene} · ${boardName(p.board)}` : boardName(p.board);
}

/** A rectangle round a box, as "Bring everyone here" takes a selection: a
 *  quarter of its size and 20 units of margin. */
export function roundBox(b: { x: number; y: number; width: number; height: number }): [number, number, number, number] {
  const m = Math.max(b.width, b.height) * 0.25 + 20;
  return [b.x - m, b.y - m, b.width + 2 * m, b.height + 2 * m];
}

/** The forms of the game master's line, widest first (2026-11-18: at
 *  1500 px with the right panel open the line was cut to "Nesta cena: …"
 *  and every name was gone): the words "In this scene:" / "Elsewhere:"
 *  with the names; the names with an icon in place of those words; one
 *  chip, "2 here · 1 away", that opens the list. Never an ellipsis that
 *  hides every name. */
export const WHERE_FORMS = ["full", "bare", "chip"] as const;
export type WhereForm = (typeof WHERE_FORMS)[number];

/** The form after `form` when its words overflow its room; the chip is the
 *  last (it does not shrink: the bar's icons go behind ⋯ for it). */
export function narrowerForm(form: WhereForm, overflows: boolean): WhereForm {
  if (!overflows) return form;
  return WHERE_FORMS[Math.min(WHERE_FORMS.indexOf(form) + 1, WHERE_FORMS.length - 1)]!;
}

/** The form a narrow bar (a phone) starts in: the chip, the names one tap away. */
export function firstForm(narrow: boolean): WhereForm {
  return narrow ? "chip" : "full";
}

/** The chip's list, in the line's order: a heading per part, each name
 *  under it ("nobody" when no one is in this scene). */
export function whereEntries<N extends { id: string }>(here: readonly N[], elsewhere: readonly N[]): ({ kind: "head"; part: "here" | "elsewhere" } | { kind: "nobody" } | { kind: "name"; part: "here" | "elsewhere"; n: N })[] {
  return [
    { kind: "head", part: "here" },
    ...(here.length > 0 ? here.map((n) => ({ kind: "name" as const, part: "here" as const, n })) : [{ kind: "nobody" as const }]),
    ...(elsewhere.length > 0 ? [{ kind: "head" as const, part: "elsewhere" as const }, ...elsewhere.map((n) => ({ kind: "name" as const, part: "elsewhere" as const, n }))] : []),
  ];
}

type Rect4 = readonly [number, number, number, number];
type Spot = { x: number; y: number; width: number; height: number };

/** Where a request lands on a board (the maintainer, 2026-11-20: "move
 *  her to WHERE THE GM CALLED"): a call on the mode rail that carries the
 *  game master's place lands on that place, whatever tokens she has there;
 *  any other request on the tokens it names (`tokens`, hers or a player's),
 *  else on the place it carries, else on the scene (null).
 *
 *  A call's place is what the game master sees, fitted to her screen. Any
 *  other request's is a token's box, sent there by a teleport: landed on as
 *  a token is, at play's zoom, also while the board just opened does not
 *  hold the token yet (fitted, one cell filled the screen, at 1162 %). */
export function landingOf<T>(r: { called: boolean; rect: Rect4 | null }, railed: boolean, tokens: T | null): { kind: "rect"; box: Spot } | { kind: "token"; box: Spot; side: number } | T | null {
  const box = r.rect ? { x: r.rect[0], y: r.rect[1], width: r.rect[2], height: r.rect[3] } : null;
  if (r.called) return box && (railed || tokens === null) ? { kind: "rect", box } : tokens;
  return tokens ?? (box ? { kind: "token", box, side: Math.min(box.width, box.height) } : null);
}

/** Whether a call's scene is one she is served on that board, from her own
 *  copy of its file (`scenesInCanvas`): only then does her window go. */
export const servedScene = (text: string, scene: string): boolean => scenesInCanvas(text).has(scene);
