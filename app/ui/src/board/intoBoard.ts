// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A map imported into a board that is open (ADR 0120, "Into a board that is
// open", 2026-11-21): the board an import would have made (Watabou's
// dungeon, house or settlement) laid into the board in front instead, by
// the rules a scene pasted from another board follows (ADR 0121, the copy
// and paste of a scene; `sceneCopy.ts`):
//
// - every id its own: the import's tag on every node, edge and drawn
//   element (`freshIds`), one no element of the board already ends in, and
//   the drawing's groups renamed alike, so two imports into one board never
//   share an id nor join each other's group;
// - placed to the right of what the board holds, top edges level, a gap
//   between, never over it;
// - its scenes keep their grid, map, anchor and walls (all relative to the
//   scene's corner); their fog comes as a pasted scene's does when no fog
//   came with it: covered whole, a fog item of its own and `fogged` marked,
//   so the players see nothing of it until the game master reveals it;
// - the import's own top-level record (`verso.walls`, in the new board's
//   pixels, read by nothing) is left out: the board's own `verso` is never
//   overwritten, and the scenes carry their walls.
//
// Pure: no DOM, no Excalidraw. The window's side is `importPlace.ts`.

import { FOGGED, itemData } from "./fog";
import { freshIds, importTag } from "./freshIds";
import { type CanvasDoc, type CanvasNode } from "./model";
import { sceneOf, withScene } from "./scene";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

type Box = { x: number; y: number; width: number; height: number };
/** What a board's element or node tells of where it lies. */
export type Lying = { id?: unknown; x?: unknown; y?: unknown; width?: unknown; height?: unknown; points?: unknown; isDeleted?: unknown };

/** The gap left between the board's content and the map put beside it:
 *  two of the import's cells. */
export const GAP = 80;

/** The box an element covers (a line's or an arrow's points included);
 *  null when it says no place. */
export function boxOfLying(e: Lying): Box | null {
  if (e.isDeleted === true || typeof e.x !== "number" || typeof e.y !== "number" || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return null;
  const w = typeof e.width === "number" && Number.isFinite(e.width) ? e.width : 0;
  const h = typeof e.height === "number" && Number.isFinite(e.height) ? e.height : 0;
  let [x0, y0, x1, y1] = [e.x, e.y, e.x + w, e.y + h];
  if (Array.isArray(e.points)) {
    for (const p of e.points) {
      if (!Array.isArray(p) || typeof p[0] !== "number" || typeof p[1] !== "number") continue;
      x0 = Math.min(x0, e.x + p[0]);
      y0 = Math.min(y0, e.y + p[1]);
      x1 = Math.max(x1, e.x + p[0]);
      y1 = Math.max(y1, e.y + p[1]);
    }
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The box round everything in `list`; null for none. */
export function boundsOf(list: readonly Lying[]): Box | null {
  let out: [number, number, number, number] | null = null;
  for (const e of list) {
    const b = boxOfLying(e);
    if (!b) continue;
    out = out ? [Math.min(out[0], b.x), Math.min(out[1], b.y), Math.max(out[2], b.x + b.width), Math.max(out[3], b.y + b.height)] : [b.x, b.y, b.x + b.width, b.y + b.height];
  }
  return out ? { x: out[0], y: out[1], width: out[2] - out[0], height: out[3] - out[1] } : null;
}

/** What laying an import into a board gives: the elements' document to
 *  add, the scenes it holds (frame id and name), and where it lies. */
export type Laid = { doc: CanvasDoc; scenes: { id: string; name: string }[]; box: Box | null };

/** The drawn elements and nodes of a board document. */
const drawnOf = (doc: CanvasDoc): Record<string, unknown>[] => (isRecord(doc.verso) && Array.isArray(doc.verso.drawing) ? doc.verso.drawing.filter(isRecord) : []);
const nodesOf = (doc: CanvasDoc): CanvasNode[] => (Array.isArray(doc.nodes) ? doc.nodes.filter((n): n is CanvasNode => isRecord(n) && typeof n.id === "string") : []);

/** A tag no id of `taken` ends in (`-<tag>`), drawn by `random`. */
export function freeTag(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  const ends = new Set([...taken].map((id) => id.slice(id.lastIndexOf("-") + 1)));
  for (let i = 0; i < 64; i++) {
    const t = importTag(random);
    if (!ends.has(t)) return t;
  }
  // Thirty-six to the sixth tags over a handful of imports: unreachable,
  // but never a loop without end.
  return `${importTag(random)}${importTag(random)}`;
}

/** Every group id of the drawing (`groupIds`) and of the nodes
 *  (`verso.groups`) ending in `-<tag>`. */
function freshGroups(doc: CanvasDoc, tag: string): CanvasDoc {
  const re = (g: unknown): unknown => (typeof g === "string" ? `${g}-${tag}` : g);
  const nodes = nodesOf(doc).map((n) => {
    const v = n["verso"];
    if (!isRecord(v) || !Array.isArray(v["groups"])) return n;
    return { ...n, verso: { ...v, groups: (v["groups"] as unknown[]).map(re) } };
  });
  const drawing = drawnOf(doc).map((e) => (Array.isArray(e["groupIds"]) ? { ...e, groupIds: (e["groupIds"] as unknown[]).map(re) } : e));
  return { ...doc, nodes, verso: { ...(isRecord(doc.verso) ? doc.verso : {}), drawing } };
}

/** The board document `made` (what an import would write as a new board)
 *  laid into a board whose elements are `board`: ids its own, beside the
 *  content, each scene covered whole. `random` draws the tag; `lang` reads
 *  the scenes. */
export function intoBoard(made: CanvasDoc, board: readonly Lying[], random: () => number = Math.random, lang = "en"): Laid {
  const taken = new Set(board.flatMap((e) => (typeof e.id === "string" ? [e.id] : [])));
  const tag = freeTag(taken, random);
  // Only what a board's elements are made of travels: no top-level record.
  const bare: CanvasDoc = { nodes: nodesOf(made), edges: Array.isArray(made.edges) ? made.edges : [], verso: { drawing: drawnOf(made) } };
  const doc = freshGroups(freshIds(bare, tag), tag);
  // Where it goes: right of the board's content, top edges level.
  const here = boundsOf(board);
  const mine = boundsOf([...nodesOf(doc), ...drawnOf(doc)] as Lying[]);
  const dx = here && mine ? Math.ceil(here.x + here.width + GAP - mine.x) : 0;
  const dy = here && mine ? Math.round(here.y - mine.y) : 0;
  const shift = <T extends Record<string, unknown>>(e: T): T => (typeof e["x"] === "number" && typeof e["y"] === "number" ? { ...e, x: (e["x"] as number) + dx, y: (e["y"] as number) + dy } : e);
  const scenes: Laid["scenes"] = [];
  const fog: Record<string, unknown>[] = [];
  const nodes = nodesOf(doc).map((n0) => {
    const n = shift(n0);
    const scene = sceneOf(n, lang);
    if (!scene) return n;
    scenes.push({ id: n.id, name: typeof n.label === "string" ? n.label : "" });
    // Covered whole, as a scene pasted with no fog of its own (sceneCopy.ts).
    fog.push({
      id: `${n.id}-fog`,
      type: "rectangle",
      x: n.x,
      y: n.y,
      width: Math.max(1, n.width),
      height: Math.max(1, n.height),
      strokeColor: "transparent",
      backgroundColor: "transparent",
      roughness: 0,
      opacity: 0,
      locked: true,
      customData: itemData(n.id, 1, ["all", "cover"]),
    });
    return withScene(n, { ...scene, rest: { ...scene.rest, [FOGGED]: true } });
  });
  const drawing = [...drawnOf(doc).map(shift), ...fog];
  const out: CanvasDoc = { nodes, edges: doc.edges ?? [], verso: { drawing } };
  return { doc: out, scenes, box: mine ? { ...mine, x: mine.x + dx, y: mine.y + dy } : null };
}
