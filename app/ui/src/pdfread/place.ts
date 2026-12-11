// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the PDF reader remembers, on this device and never in the file or the
// folder (as the folds and the table widths are): where each PDF was left —
// its page and the point of it at the top, its zoom, its layout — and how the
// reader itself looks. A PDF is named by its folder and its path.

const PLACES = "verso.pdfPlaces";
const LOOK = "verso.pdfLook";
/** PDFs remembered; the least recently read goes first. */
export const MAX_PLACES = 300;

export type Place = {
  page: number;
  /** The point of the page at the view's top left, in the PDF's own units. */
  left?: number;
  top?: number;
  /** `page-width`, `page-fit`, or a scale. */
  zoom: string;
  spread: number;
  scroll: number;
  rotation: number;
};

export type Tone = "plain" | "sepia" | "dark";
export type SideTab = "outline" | "pages" | "marks" | "hits";
export type Look = { side: SideTab | null; tone: Tone; color: string };

function read(key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // No storage: the place lasts as long as the tab.
  }
}

const keyOf = (folder: string, path: string): string => `${folder}\u0000${path}`;
const whole = (v: unknown, from: number, to: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= from && v <= to ? v : null);
const finite = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** A place as kept, or null for one that is not whole. */
export function placeFrom(raw: unknown): Place | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const page = whole(r["page"], 1, 1_000_000);
  if (page === null) return null;
  const zoom = r["zoom"];
  const scale = Number(zoom);
  const turned = whole(r["rotation"], 0, 270) ?? 0;
  return {
    page,
    left: finite(r["left"]),
    top: finite(r["top"]),
    zoom: zoom === "page-fit" || (scale >= 0.1 && scale <= 10) ? String(zoom) : "page-width",
    spread: whole(r["spread"], 0, 2) ?? 0,
    scroll: whole(r["scroll"], 0, 3) ?? 0,
    rotation: turned % 90 === 0 ? turned : 0,
  };
}

export function loadPlace(folder: string, path: string): Place | null {
  return placeFrom(read(PLACES)[keyOf(folder, path)]);
}

export function savePlace(folder: string, path: string, place: Place): void {
  const all = read(PLACES);
  const k = keyOf(folder, path);
  // Written last: the least recently read goes when there are too many.
  delete all[k];
  all[k] = place;
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PLACES))) delete all[old];
  write(PLACES, all);
}

/** A PDF moved or renamed, or a folder with the PDFs in it. */
export function placesMoved(folder: string, from: string, to: string): void {
  const all = read(PLACES);
  const prefix = keyOf(folder, "");
  let changed = false;
  for (const k of Object.keys(all)) {
    if (!k.startsWith(prefix)) continue;
    const path = k.slice(prefix.length);
    const moved = path === from ? to : path.startsWith(`${from}/`) ? to + path.slice(from.length) : null;
    if (moved === null) continue;
    all[keyOf(folder, moved)] = all[k];
    delete all[k];
    changed = true;
  }
  if (changed) write(PLACES, all);
}

const TONES: readonly Tone[] = ["plain", "sepia", "dark"];
const TABS: readonly SideTab[] = ["outline", "pages", "marks", "hits"];

export function loadLook(): Look {
  const r = read(LOOK);
  return {
    side: TABS.find((x) => x === r["side"]) ?? null,
    tone: TONES.find((x) => x === r["tone"]) ?? "plain",
    color: typeof r["color"] === "string" ? r["color"] : "yellow",
  };
}

export function saveLook(change: Partial<Look>): void {
  write(LOOK, { ...loadLook(), ...change });
}
