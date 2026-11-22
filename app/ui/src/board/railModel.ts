// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The VTT mode rail (ADR 0124, step R1), with no DOM: the modes and their
// order, which a seat is offered, the mode a window lands in, the keys
// (a plain letter in every mode but Desenho, where Excalidraw owns the
// letters and Alt + the same letter works), the keys kept from Excalidraw
// outside Desenho (it takes no key there: Delete deletes nothing), the
// roving focus of a vertical toolbar, and the phone's bottom bar (the
// first that fit, the rest behind ⋯ in the same order).
//
// The rail is the board's at a table since Jogar was removed (step R7): the
// switch it grew behind is gone, and an "off" this browser kept from it is
// ignored (`verso.board.rail` is no longer read).

/** The modes, in the rail's order (ADR 0124 item 1). */
export const MODES = ["tokens", "draw", "measure", "walls", "fog", "notes", "teleport", "light", "sound"] as const;
export type ModeId = (typeof MODES)[number];

/** Each mode's letter (ADR 0124 item 8): T X M P N J G L O. */
export const MODE_KEYS: Readonly<Record<ModeId, string>> = { tokens: "t", draw: "x", measure: "m", walls: "p", fog: "n", notes: "j", teleport: "g", light: "l", sound: "o" };

/** The ping's letter (`[PROPOSED]` here: the ADR names none; K is
 *  Excalidraw's laser, a pointing gesture its users know). Shift + K is
 *  the game master's "Trazer todos aqui" at the same spot. */
export const PING_KEY = "k";

/** A player's "Meu token" and any token's sheet (ADR 0124 item 8, decided
 *  2026-11-19: H, C), by the same rule as the modes' letters. */
export const MINE_KEY = "h";
export const SHEET_KEY = "c";

/** Excalidraw's own Alt keys (ADR 0124 item 8): the rail's Alt letters
 *  must collide with none of them. */
export const EXCALIDRAW_ALT = ["Alt-/", "Alt-r", "Alt-s", "Alt-v", "Alt-z", "Alt-Shift-d", "Alt-Shift-c"] as const;

/** Who looks at the board: who runs the table (a game master, a
 *  co-game-master, the folder's owner with no table), a player, or one who
 *  only sees it. */
export type Seat = "master" | "player" | "reader";

/** What the board offers now, for the modes that depend on it. */
export type Offered = {
  /** A scene the ruler measures on (a grid, aligned). */
  measure: boolean;
  /** Who runs the scene has the walls', fog's and teleport's editors. */
  walls: boolean;
  fog: boolean;
  teleport: boolean;
  /** Lighting is built (0121 T13): until then it is absent, no dead button. */
  light: boolean;
  /** Why this person may not draw here now, or null when she may. */
  noDraw: string | null;
};

/** A mode as the rail shows it: offered, or dimmed with its reason. */
export type RailMode = { id: ModeId; off: string | null };

/** The modes a seat is offered, in the rail's order (ADR 0124 items 1 and
 *  7): who runs the table has them all (Iluminação once built), a player
 *  and one who only sees Tokens · Desenho · Medir · Notas (a reader's
 *  Desenho reduced to her strokes, decided 2026-11-20: `READER_TOOLS`).
 *  Medir with no scene to measure, and Desenho where she may not
 *  draw, stay in their place dimmed, with the reason: the same order every
 *  time (2026-11-14, "same order on every size"). */
export function railModes(seat: Seat, has: Offered, why: { noMeasure: string }): RailMode[] {
  const out: RailMode[] = [];
  const add = (id: ModeId, off: string | null = null): void => void out.push({ id, off });
  add("tokens");
  add("draw", has.noDraw);
  add("measure", has.measure ? null : why.noMeasure);
  if (seat === "master") {
    if (has.walls) add("walls");
    if (has.fog) add("fog");
  }
  add("notes");
  if (seat === "master") {
    if (has.teleport) add("teleport");
    if (has.light) add("light");
    add("sound");
  }
  return out;
}

/** The mode a window lands in (ADR 0124 item 1): a player and one who only
 *  sees, always Tokens; who runs the table, the one he last used on this
 *  board when it is still offered, else Tokens. */
export function landing(seat: Seat, remembered: string | null, modes: readonly RailMode[]): ModeId {
  if (seat !== "master" || remembered === null) return "tokens";
  const m = modes.find((x) => x.id === remembered && x.off === null);
  return m ? m.id : "tokens";
}

type KeyLike = { key: string; code?: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** The letter a key is, from its place on the keyboard when it has one
 *  (Alt + T on a Mac types "†"). */
export function letterOf(e: KeyLike): string {
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  return m ? m[1]!.toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : "";
}

/** The mode a key chooses, or null: a plain letter in every mode but
 *  Desenho, Alt + the letter in any mode (in Desenho the only way). Never
 *  with ⌘, Ctrl or Shift, and only a mode offered now. */
export function modeForKey(e: KeyLike, current: ModeId, modes: readonly RailMode[]): ModeId | null {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (current === "draw" && !e.altKey) return null;
  const l = letterOf(e);
  if (!l) return null;
  const m = modes.find((x) => MODE_KEYS[x.id] === l && x.off === null);
  return m ? m.id : null;
}

/** Whether a key is the ping (K; Shift + K: "Trazer todos aqui"), by the
 *  same rule as the modes' letters. */
export function pingForKey(e: KeyLike, current: ModeId): "ping" | "bring" | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (current === "draw" && !e.altKey) return null;
  if (letterOf(e) !== PING_KEY) return null;
  return e.shiftKey ? "bring" : "ping";
}

/** Whether a key is H (Meu token) or C (the sheet): a plain letter outside
 *  Desenho, Alt + the letter anywhere; never with ⌘, Ctrl or Shift. */
export function actForKey(e: KeyLike, current: ModeId): "mine" | "sheet" | null {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return null;
  if (current === "draw" && !e.altKey) return null;
  const l = letterOf(e);
  return l === MINE_KEY ? "mine" : l === SHEET_KEY ? "sheet" : null;
}

/** The modes where Space, tapped, pauses the scene in view (ADR 0124 item
 *  8, Foundry's Space; the game master's): those whose surface has no Space
 *  of its own. Desenho's Space pans (Excalidraw's), and an editor's acts at
 *  the keyboard's cursor (a wall's point), so neither pauses. */
export const PAUSE_MODES: readonly ModeId[] = ["tokens", "notes", "sound"];

/** Whether a tapped Space pauses: a plain Space in one of those modes. */
export function pauseForKey(e: KeyLike, current: ModeId): boolean {
  return e.key === " " && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && PAUSE_MODES.includes(current);
}

/** The letters that step a selected token a cell (tokenMove.ts
 *  `keyDirection`): W A S D as the arrows, and a hex grid's slanted
 *  neighbours Q E Z. C is the sheet (decided 2026-11-19); a hex grid's
 *  slanted neighbours are two keys pressed together (W+D the north-east,
 *  S+D the south-east, DECIDED 2026-11-21, tokenMove.ts `HexChord`). */
export const STEP_LETTERS = ["w", "a", "s", "d", "q", "e", "z"] as const;

/** Whether a key is a step key (the maintainer, 2026-11-20: W A S D
 *  exactly as the arrows, judged, in Tokens): the arrows in every mode
 *  (Desenho's are free, as before); the letters in every mode but Desenho,
 *  whose letters are Excalidraw's tools. `mode` undefined: no rail (a board
 *  with no scene), the letters step as they did. Never with a modifier but
 *  Shift (a capital letter steps as its small one). Whether the mode steps a token at
 *  all is `stepIn`'s. */
export function stepKey(e: KeyLike, mode: ModeId | undefined): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return true;
  if (e.key.length !== 1 || !(STEP_LETTERS as readonly string[]).includes(e.key.toLowerCase())) return false;
  return mode !== "draw";
}

/** How a key steps a selected token in a mode (Fable 2026-11-21 board-ui
 *  I1): in Tokens judged as a drop there is (the walls stop it, Mover
 *  livre and Alt aside); in Desenho free, as a drag there is; with no rail
 *  (a board with no scene) free, as before. In every other mode never:
 *  Medir, Paredes, Névoa, Teleporte, Iluminação keep the arrows for their
 *  own keyboard cursor, and a token left selected by the mode change stays
 *  where it is (Notas and Som have no cursor: the key moves nothing). */
export function stepIn(mode: ModeId | undefined): "judged" | "free" | null {
  if (mode === "tokens") return "judged";
  if (mode === "draw" || mode === undefined) return "free";
  return null;
}

/** A reader's Desenho (the maintainer, 2026-11-20, ADR 0124 fork 3): one
 *  who only sees the board draws where a scene lets the players annotate
 *  (0121 T10c, judged by the server), with these and nothing else — a pen,
 *  a marker (a wide, see-through stroke), the eraser of her own strokes.
 *  Excalidraw's toolbar is hidden; these are her sub-rail. */
export type ReaderTool = { id: "pen" | "marker" | "eraser"; tool: "freedraw" | "eraser"; width?: number; opacity?: number };
export const READER_TOOLS: readonly ReaderTool[] = [
  { id: "pen", tool: "freedraw", width: 1, opacity: 100 },
  { id: "marker", tool: "freedraw", width: 4, opacity: 40 },
  { id: "eraser", tool: "eraser" },
];

/** Whether an Excalidraw tool is one of a reader's (any other is taken
 *  back to the one she chose). */
export const readerToolOf = (type: string): boolean => READER_TOOLS.some((t) => t.tool === type);

/** What becomes of a key in Desenho: a reader's letters, Delete and
 *  Backspace reach no Excalidraw tool (her tools are the sub-rail's), as
 *  outside Desenho; anyone else's Desenho is Excalidraw's whole. */
export function drawKey(e: KeyLike, seat: Seat): "pass" | "keep" {
  return seat === "reader" ? boardKey(e, "notes", false) : "pass";
}

/** What becomes of a key on the board outside Desenho, where Excalidraw
 *  takes no key (ADR 0124 item 2): `pass` to whoever listens (the token's
 *  steps, ⌘Z, Space, Esc), `keep` from Excalidraw (Delete, Backspace and
 *  ⌘X delete nothing; its tools' letters do not change its tool). The step
 *  letters (`STEP_LETTERS`) pass while a token is selected. */
export function boardKey(e: KeyLike, mode: ModeId, tokenSelected: boolean): "pass" | "keep" {
  if (mode === "draw") return "pass";
  const k = e.key;
  if (k === "Delete" || k === "Backspace") return "keep";
  if (e.ctrlKey || e.metaKey) return letterOf(e) === "x" || letterOf(e) === "d" ? "keep" : "pass";
  if (e.altKey) return "pass";
  if (k.length !== 1 || k === " ") return "pass";
  if (tokenSelected && (STEP_LETTERS as readonly string[]).includes(k.toLowerCase())) return "pass";
  return "keep";
}

/** Where the arrows take the focus in a toolbar of `n` buttons, from `i`:
 *  up and down (left and right where it lies flat, a phone's bar), Home,
 *  End; null for any other key. The ends wrap. */
export function roveTo(i: number, key: string, n: number, flat = false): number | null {
  if (n <= 0) return null;
  const back = flat ? "ArrowLeft" : "ArrowUp";
  const on = flat ? "ArrowRight" : "ArrowDown";
  if (key === back) return (i - 1 + n) % n;
  if (key === on) return (i + 1) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}

/** The buttons a bar `width` px wide holds, each `side` px with no gap,
 *  inside 16 px gutters (ADR 0124 item 9: at 390 px, seven and ⋯). */
export const fitting = (width: number, side = 44): number => Math.max(1, Math.floor((width - 32) / side));

/** The divider before the rail's foot on a phone's bar: 1 px and 3 px each side. */
export const FOOT_DIVIDER = 7;

/** A phone's bottom bar `width` px wide (ADR 0124 item 9; "same order on
 *  every size"): `items` are the modes then the rail's foot (Trazer todos
 *  aqui, Meu token), in the desktop's order. All of them when they fit with
 *  the foot's divider (`divider` px); else the first that fit beside ⋯, the
 *  rest behind it in the same order, the foot last (QA of 2026-11-20, F3:
 *  the foot was not counted and nine buttons overflowed 390 px). */
export function phoneBar<T>(items: readonly T[], width: number, divider = 0, side = 44): { row: T[]; rest: T[] } {
  if (items.length * side + divider <= width - 32) return { row: [...items], rest: [] };
  const n = Math.max(1, fitting(width, side) - 1);
  return { row: items.slice(0, n), rest: items.slice(n) };
}

/** The mode this browser last used on a board, by the board's path. */
const MODE_KEY = (path: string): string => `verso.board.rail.mode:${path}`;

const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function rememberedMode(path: string): string | null {
  try {
    return store()?.getItem(MODE_KEY(path)) ?? null;
  } catch {
    return null;
  }
}

export function rememberMode(path: string, mode: ModeId): void {
  try {
    store()?.setItem(MODE_KEY(path), mode);
  } catch {
    // Nothing kept: he lands in Tokens next time.
  }
}
