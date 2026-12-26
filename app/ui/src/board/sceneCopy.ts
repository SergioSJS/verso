// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene copied whole: pasted (the same board or another), duplicated
// (⌘D) or Alt-dragged (ADR 0121, the copy and paste of a scene; the
// maintainer, 2026-11-19: "copiar e colar uma cena inteira … tem que
// funcionar"). Excalidraw makes the copy: every element a new id, the
// scene's record and every `customData` verbatim. One pass, run inside the
// duplication itself (Excalidraw's `onDuplicate`: the same undo step, the
// same change sent to the room), makes the copy a scene of its own:
//
// - its grid's alignment names ITS map card (the copy of the map), never
//   the original's — nor, between two imported boards that use the same
//   ids, the destination's own map;
// - its teleport points get fresh ids; a pair copied whole stays linked
//   inside the copy; a point whose pair stayed behind is unlinked, and the
//   window says so;
// - its fog comes with it, pointed at the copy (`of`): the items the
//   clipboard carried (`carryFog`, the copy's own listener), or for a
//   duplicate the original's items on this board. Pasted from a clipboard
//   that did not carry them (another app, a cut), the copy is covered
//   whole and the window says so: a scene is never pasted less covered
//   than its original;
// - a fog item copied on its own is refused, with a word: it would paint
//   the original's scene;
// - a duplicate (⌘D) that lands over another frame moves to the right,
//   beside it; a paste lands at the pointer, as Excalidraw puts it; an
//   Alt-drag lands where the pointer lets go;
// - a map card pasted alone into another scene is offered as that scene's
//   map;
// - a player's character stands on a board once: a copy leaves out the one
//   whose token stays on this board (`character`; a scene cut, or pasted
//   into another board, brings it). Copied, "Bia" read "Bia 1" to everyone,
//   her second token kept hit points apart from her sheet's, and she would
//   have seen through both (the play test of 2026-12-22);
// - what stands in a scene goes with it (`strays`): a token put there by
//   "＋ Adicionar token" or moved there by a teleport was in no scene's
//   frame, or in the one it left, and stayed behind (the real-Mac review
//   of 2026-11-20, M2); set right just before the copy.
//
// Pure: no DOM, no Excalidraw. The window's hook is `sceneCopyLayer.tsx`.

import { type ItemOp, FOGGED, boundsOf, itemData, itemOf, isFogItem } from "./fog";
import type { Brought } from "./sceneCopyStrings";
import { type CanvasNode, type El, isMap, isNode, nodeData } from "./model";
import { isToken, noteName, tokenNote, tokenOf } from "./token";
import { type Scene, sceneOf, withScene } from "./scene";
import { hiddenData } from "./hidden";
import { pointId } from "./teleportEdit";
import { type Area, areaOf, boundsOf as areaBounds, isArea, outline, withArea } from "./area";

/** The key a scene's frame carries in the clipboard only: its fog items
 *  came with it (`carryFog`). Never kept on the board. */
export const CARRIED = "versoCarried";

/** The clipboard's MIME type and Excalidraw's word for its contents. */
export const CLIPBOARD = "excalidraw/clipboard";

/** What the window says after a copy. */
export type Said = {
  /** Points whose pair stayed behind, unlinked. */
  unlinked: number;
  /** Scenes pasted covered whole (their fog could not come), by name. */
  covered: string[];
  /** Fog items copied on their own, refused. */
  refused: number;
  /** Map cards pasted alone into a scene that names another map. */
  offers: { card: string; scene: string; name: string }[];
  /** The scenes copied, by name. */
  scenes: string[];
  /** Made beside its original by a duplicate, not pasted. */
  duplicated?: boolean;
  /** The copies were made hidden from the players. */
  hidden?: boolean;
  /** What came with them, of what a person draws on a scene. */
  brought: Brought[];
  /** The players' characters left where they stand, by name. */
  stayed: string[];
  /** A line said after the fact (a map card taken as a scene's map). */
  done?: string;
};

export type Duplication = {
  /** Every element after the duplication, the duplicates included. */
  next: readonly El[];
  /** Every element before it (no duplicate). */
  prev: readonly El[];
  /** A duplicate's id → its original's. */
  dupToOrig: ReadonlyMap<string, string>;
  /** The originals by id (the board's own for a duplicate; the clipboard's
   *  for a paste). */
  originals: ReadonlyMap<string, El>;
  /** A new element id. */
  newId: () => string;
  random?: () => number;
  lang?: string;
  /** An Alt-drag: the copies follow the pointer, never moved aside. */
  dragging?: boolean;
  /** The scenes copied are hidden from the players as they are made. */
  hide?: boolean;
  /** Whether the note `note` is a player's character (a player edits it). */
  character?: (note: string) => boolean;
};

/** A fog item made for a copy (an element the hook restores). */
export type Fresh = Partial<El> & { id: string; customData: NonNullable<El["customData"]> };

export type Fixed = { elements: El[]; fresh: Fresh[]; said: Said };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
type Box = { x: number; y: number; width: number; height: number };
const boxOf = (e: Box): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });
const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** A name no scene of the board has, for a copy of `name`: "Cripta 2",
 *  "Cripta 3". Two scenes of one name could not be told apart in the scene's
 *  menu, his or a player's (the play test of 2026-12-22). */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (name === "" || !taken.has(name)) return name;
  const stem = name.replace(/ \d{1,3}$/, "");
  for (let n = 2; ; n++) if (!taken.has(`${stem} ${n}`)) return `${stem} ${n}`;
}

/** The gap left between a moved copy and the frame it would overlap. */
const GAP = 80;

/** The scene a frame is, with its node; null for none. */
function sceneEl(e: El, lang: string): { node: CanvasNode; scene: Scene } | null {
  if (e.type !== "frame" || e.isDeleted) return null;
  const node = nodeData(e);
  const scene = node ? sceneOf(node, lang) : null;
  return node && scene ? { node, scene } : null;
}

/** The fog item an element makes, relative to a frame at (x, y). */
function freshItem(id: string, of: string, n: number, op: ItemOp, at: { x: number; y: number; width: number; height: number }): Fresh {
  const b = boundsOf(op) ?? [0, 0, at.width, at.height];
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  return {
    id,
    type: "rectangle",
    x: tenth(at.x + b[0]),
    y: tenth(at.y + b[1]),
    width: Math.max(1, tenth(b[2] - b[0])),
    height: Math.max(1, tenth(b[3] - b[1])),
    strokeColor: "transparent",
    backgroundColor: "transparent",
    roughness: 0,
    opacity: 0,
    locked: true,
    customData: itemData(of, n, op),
  };
}

/** An area's `customData` for a copy in the scene `of` (ADR 0121 item 3):
 *  its author never copied — the server stamps the one who pastes — nor its
 *  name (a copy is who copied it's; the game master's when unnamed). */
function areaCopyData(customData: unknown, a: Area, of: string): NonNullable<El["customData"]> {
  const cd = withArea(customData, { ...a, of });
  const verso = { ...(cd["verso"] as Record<string, unknown>) };
  delete verso["by"];
  const area = { ...(verso["area"] as Record<string, unknown>) };
  delete area["who"];
  verso["area"] = area;
  return { ...cd, verso } as NonNullable<El["customData"]>;
}

/** An area made for a copy of its scene, the scene's frame at `at`. */
function freshArea(id: string, a: Area, of: string, at: Box, scene: Scene): Fresh {
  const b = scene.grid ? areaBounds(outline(a, scene.grid)) : { x: a.at[0], y: a.at[1], width: 1, height: 1 };
  const tenth = (v: number): number => Math.round(v * 10) / 10;
  return {
    id,
    type: "rectangle",
    x: tenth(at.x + b.x),
    y: tenth(at.y + b.y),
    width: Math.max(1, tenth(b.width)),
    height: Math.max(1, tenth(b.height)),
    strokeColor: "transparent",
    backgroundColor: "transparent",
    roughness: 0,
    opacity: 0,
    locked: true,
    frameId: of,
    customData: areaCopyData(undefined, a, of),
  };
}

/** `customData` without the clipboard's key, the node's id made the element's. */
function cleanData(e: El): El["customData"] {
  const cd = e.customData;
  if (!isRecord(cd)) return cd;
  const out: Record<string, unknown> = { ...cd };
  delete out[CARRIED];
  const c = out["canvas"];
  if (isRecord(c) && typeof c["id"] === "string" && c["id"] !== e.id) out["canvas"] = { ...c, id: e.id };
  return out as El["customData"];
}

/** The duplication made right; null when it holds nothing to change. */
export function fixDuplicates(d: Duplication): Fixed | null {
  const lang = d.lang ?? "en";
  const said: Said = { unlinked: 0, covered: [], refused: 0, offers: [], scenes: [], brought: [], stayed: [] };
  const dups = d.next.filter((e) => d.dupToOrig.has(e.id) && !e.isDeleted);
  if (dups.length === 0) return null;
  const out = new Map<string, El>();
  const veto = new Set<string>();
  const now = (e: El): El => out.get(e.id) ?? e;
  const put = (e: El, to: Partial<El>): void => {
    out.set(e.id, { ...now(e), ...to });
  };

  // Every copy's node names itself, and the clipboard's key goes.
  for (const e of dups) {
    const cd = cleanData(e);
    if (cd !== e.customData) put(e, { customData: cd });
  }

  // The scenes copied: the duplicate, its original's id, its record.
  type Copy = { el: El; orig: string; node: CanvasNode; scene: Scene; carried: boolean; items: number; areas: number };
  const copies: Copy[] = [];
  for (const e of dups) {
    const s = sceneEl(e, lang);
    if (!s) continue;
    const orig = d.dupToOrig.get(e.id) as string;
    const carried = isRecord(e.customData) && e.customData[CARRIED] === true;
    copies.push({ el: e, orig, node: { ...s.node, id: e.id }, scene: s.scene, carried, items: 0, areas: 0 });
  }
  const byOrig = new Map(copies.map((c) => [c.orig, c] as const));

  // Fog items copied: with their scene, pointed at the copy; alone, refused.
  const maxN = new Map<string, number>();
  for (const e of dups) {
    if (!isFogItem(e)) continue;
    const it = itemOf(e);
    const c = it ? byOrig.get(it.of) : undefined;
    if (!it || !c) {
      veto.add(e.id);
      said.refused += 1;
      continue;
    }
    c.items += 1;
    maxN.set(c.el.id, Math.max(maxN.get(c.el.id) ?? 0, it.n));
    put(e, { customData: { ...(now(e).customData ?? {}), ...itemData(c.el.id, it.n, it.op) } });
  }

  // Areas copied (ADR 0121 item 3): with their scene, pointed at the copy,
  // their author not carried; alone, refused as a fog item is.
  for (const e of dups) {
    if (!isArea(e)) continue;
    const a = areaOf(e);
    const c = a ? byOrig.get(a.of) : undefined;
    if (!a || !c) {
      veto.add(e.id);
      said.refused += 1;
      continue;
    }
    c.areas += 1;
    put(e, { frameId: c.el.id, customData: areaCopyData(now(e).customData, a, c.el.id) } as Partial<El>);
  }

  // A player's character whose token stays on this board is not made twice.
  const character = d.character;
  if (character && copies.length > 0) {
    const noted = (e: El): string | null => {
      const node = e.isDeleted ? null : nodeData(e);
      return node && tokenOf(node) ? tokenNote(node) : null;
    };
    const here = new Set(d.prev.map(noted));
    const into = new Set(copies.map((c) => c.el.id));
    for (const e of dups) {
      const note = into.has(e.frameId ?? "") ? noted(e) : null;
      if (note === null || !here.has(note) || !character(note)) continue;
      veto.add(e.id);
      const name = tokenOf(nodeData(e))?.name || noteName(note);
      if (!said.stayed.includes(name)) said.stayed.push(name);
    }
  }

  // Where the copies land. A duplicate (⌘D, the menu's Duplicate) is made
  // a step off its original (Excalidraw's half a grid cell): back on the
  // original's row, then beside what it would cover. A paste lands where
  // Excalidraw put it, round the pointer, over whatever lies there, as any
  // paste of Excalidraw's (the real-server round of 2026-11-20, F7: a
  // scene pasted into empty space was moved beside its source); an
  // Alt-drag follows the pointer.
  const frames = d.prev.filter((e) => e.type === "frame" && !e.isDeleted).map(boxOf);
  let dx = 0;
  let dy = 0;
  const first = copies[0];
  const o = first ? d.prev.find((e) => e.id === first.orig && !e.isDeleted) : undefined;
  const was = first ? d.originals.get(first.orig) : undefined;
  // The original this board's own as it is (not another board's frame of
  // the same id, two imports), and the copy a step off it.
  const own = !!o && was !== undefined && o["versionNonce"] === was["versionNonce"] && o["version"] === was["version"] && JSON.stringify(o.customData ?? null) === JSON.stringify(was.customData ?? null);
  const stepped = !!first && !!o && own && Math.abs(first.el.x - o.x) <= 20 && Math.abs(first.el.y - o.y) <= 20;
  // A paste Excalidraw laid where its originals were, not at the pointer
  // (seen now and then in WebKit): over a frame there, moved aside as a
  // duplicate is, never left over its source.
  const unmoved = !!first && was !== undefined && first.el.x === was.x && first.el.y === was.y;
  if (!d.dragging && (stepped || unmoved) && first) {
    if (stepped && o) dy = o.y - first.el.y;
    for (let i = 0; i < 64; i++) {
      let move = 0;
      for (const c of copies) {
        const b = { ...boxOf(c.el), x: c.el.x + dx, y: c.el.y + dy };
        for (const f of frames) if (meets(b, f)) move = Math.max(move, f.x + f.width + GAP - b.x);
      }
      if (move <= 0) break;
      dx += move;
    }
  }
  if (dx !== 0 || dy !== 0) for (const e of dups) put(e, { x: now(e).x + dx, y: now(e).y + dy });

  // Teleport points: fresh ids; pairs copied whole relinked; the others
  // unlinked.
  const taken = new Set<string>();
  for (const e of d.prev) {
    const s = sceneEl(e, lang);
    const list = s && Array.isArray(s.scene.rest["teleports"]) ? (s.scene.rest["teleports"] as unknown[]) : [];
    for (const p of list) if (isRecord(p) && typeof p["id"] === "string") taken.add(p["id"]);
  }
  const ids = new Map<string, string>();
  for (const c of copies) {
    const list = Array.isArray(c.scene.rest["teleports"]) ? (c.scene.rest["teleports"] as unknown[]) : [];
    for (const p of list) {
      if (!isRecord(p) || typeof p["id"] !== "string" || ids.has(p["id"])) continue;
      const id = pointId(taken, d.random);
      taken.add(id);
      ids.set(p["id"], id);
    }
  }

  const nameOf = (e: El): string => (typeof e["name"] === "string" ? e["name"] : (nodeData(e)?.label ?? ""));
  const names = new Set(d.prev.filter((e) => e.type === "frame" && !e.isDeleted).map(nameOf));
  said.duplicated = copies.length > 0 && !d.dragging && stepped;
  const fresh: Fresh[] = [];
  for (const c of copies) {
    const given = nameOf(c.el);
    const name = freeName(given, names);
    names.add(name);
    if (name !== given) {
      c.node = { ...c.node, label: name };
      put(c.el, { name });
    }
    const rest: Record<string, unknown> = { ...c.scene.rest };
    if (Array.isArray(rest["teleports"])) {
      rest["teleports"] = (rest["teleports"] as unknown[]).flatMap((p) => {
        if (!isRecord(p) || typeof p["id"] !== "string") return [];
        const q: Record<string, unknown> = { ...p, id: ids.get(p["id"]) ?? p["id"] };
        if (typeof p["to"] === "string") {
          const to = ids.get(p["to"]);
          if (to) q["to"] = to;
          else {
            delete q["to"];
            said.unlinked += 1;
          }
        }
        return [q];
      });
    }
    // The map: the copy of the original's map card, or none.
    let map = c.scene.map;
    let anchor = c.scene.anchor;
    if (map) {
      const dupMap = dups.find((e) => d.dupToOrig.get(e.id) === map);
      map = dupMap ? dupMap.id : null;
      if (!map) anchor = null;
    }
    // The fog: carried; or the original's on this board (a duplicate); or
    // none known (a paste from elsewhere): covered whole.
    const at = { ...boxOf(c.el), x: c.el.x + dx, y: c.el.y + dy };
    // The original is this board's own (a duplicate, or a paste of this
    // board's element as it still is): never a frame of another board that
    // happens to share its id (two imports).
    const original = d.prev.find((e) => e.id === c.orig && e.type === "frame" && !e.isDeleted);
    const was = d.originals.get(c.orig);
    const sameBoard = original !== undefined && was !== undefined && original["versionNonce"] === was["versionNonce"] && original["version"] === was["version"] && JSON.stringify(original.customData ?? null) === JSON.stringify(was.customData ?? null);
    if (!c.carried && c.items === 0) {
      if (sameBoard) {
        for (const e of d.prev) {
          if (e.isDeleted || !isFogItem(e)) continue;
          const it = itemOf(e);
          if (!it || it.of !== c.orig) continue;
          fresh.push(freshItem(d.newId(), c.el.id, it.n, it.op, at));
          c.items += 1;
        }
      } else {
        fresh.push(freshItem(d.newId(), c.el.id, (maxN.get(c.el.id) ?? 0) + 1, ["all", "cover"], at));
        c.items += 1;
        said.covered.push(name);
      }
    }
    if (c.items > 0) rest[FOGGED] = true;
    // Its areas, when they did not come with it (a duplicate on this board).
    if (!c.carried && c.areas === 0 && sameBoard) {
      for (const e of d.prev) {
        const a = e.isDeleted ? null : areaOf(e);
        if (!a || a.of !== c.orig) continue;
        fresh.push(freshArea(d.newId(), a, c.el.id, at, c.scene));
        c.areas += 1;
      }
    }
    const node = withScene(c.node, { ...c.scene, map, anchor, rest });
    put(c.el, { customData: { ...(now(c.el).customData ?? {}), canvas: node } });
    if (d.hide) {
      put(c.el, { customData: hiddenData(now(c.el), true) });
      said.hidden = true;
    }
    said.scenes.push(name);
    const had = (what: Brought, is: boolean): void => {
      if (is && !said.brought.includes(what)) said.brought.push(what);
    };
    had("fog", c.items > 0);
    had("walls", isRecord(rest["walls"]) && Array.isArray(rest["walls"]["segments"]) && rest["walls"]["segments"].length > 0);
    had("teleports", Array.isArray(rest["teleports"]) && rest["teleports"].length > 0);
  }

  // A map card pasted alone into another scene: offered as its map.
  const copied = new Set(copies.map((c) => c.el.id));
  for (const e of dups) {
    const n = nodeData(e);
    const home = e.frameId ?? null;
    if (!n || !isMap(n) || !home || copied.has(home)) continue;
    const f = d.prev.find((x) => x.id === home);
    const s = f ? sceneEl(f, lang) : null;
    if (s && s.scene.map !== e.id) said.offers.push({ card: e.id, scene: home, name: s.node.label ?? "" });
  }

  if (out.size === 0 && veto.size === 0 && fresh.length === 0) return null;
  const elements = d.next.filter((e) => !veto.has(e.id)).map((e) => out.get(e.id) ?? e);
  return { elements, fresh, said };
}

/** The clipboard's JSON with the fog of every scene it copies: each scene's
 *  live items of this board added, and the scene's frame marked
 *  ([`CARRIED`]) so that the paste knows its fog came. Any other text as it
 *  is. */
export function carryFog(json: string, board: readonly El[], lang = "en"): string {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return json;
  }
  if (!isRecord(data) || data["type"] !== CLIPBOARD || !Array.isArray(data["elements"])) return json;
  const els = data["elements"] as El[];
  const scenes = new Set(els.filter((e) => isRecord(e) && sceneEl(e, lang)).map((e) => e.id));
  if (scenes.size === 0) return json;
  const have = new Set(els.map((e) => e.id));
  // The fog items, and the areas (ADR 0121 item 3), of the scenes copied.
  const items = board.filter((e) => !e.isDeleted && !have.has(e.id) && ((isFogItem(e) && scenes.has(itemOf(e)?.of ?? "")) || (isArea(e) && scenes.has(areaOf(e)?.of ?? ""))));
  const marked = els.map((e) => (scenes.has(e.id) ? { ...e, customData: { ...(e.customData ?? {}), [CARRIED]: true } } : e));
  return JSON.stringify({ ...data, elements: [...marked, ...items] });
}

/** The scene `scene` made to use the card `card` as its map, aligned as
 *  things lie now (the grid kept where it is). */
export function asMapOf(frame: El, card: El, lang = "en"): El["customData"] | null {
  const s = sceneEl(frame, lang);
  if (!s) return null;
  const size: [number, number] = [Math.round(frame.width * 1000) / 1000, Math.round(frame.height * 1000) / 1000];
  const r = (v: number): number => Math.round(v * 1000) / 1000;
  const box: [number, number, number, number] = [r(card.x - frame.x), r(card.y - frame.y), r(card.width), r(card.height)];
  const node = withScene({ ...s.node, id: frame.id }, { ...s.scene, map: card.id, anchor: { size, box } });
  return { ...(frame.customData ?? {}), canvas: node };
}

/** The cards standing in the scenes `scenes` (frame ids) whose frame is not
 *  that scene's: a token whose middle lies in the scene's box (the
 *  smallest frame round it, as the file is read, `model.ts`) but in no
 *  frame or another's, and a card in none. Each with the frame it is the
 *  scene's by; empty when all are. */
export function strays(els: readonly El[], scenes: readonly string[], lang = "en"): { id: string; frameId: string }[] {
  if (scenes.length === 0) return [];
  const frames = els.filter((e) => e.type === "frame" && !e.isDeleted);
  const out: { id: string; frameId: string }[] = [];
  for (const e of els) {
    if (e.isDeleted || e.type === "frame" || !isNode(e)) continue;
    const n = nodeData(e);
    const token = !!n && isToken(n);
    if (!token && e.frameId) continue;
    const [cx, cy] = [e.x + e.width / 2, e.y + e.height / 2];
    const home = frames
      .filter((f) => cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height)
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    if (!home || home.id === e.frameId || !scenes.includes(home.id) || !sceneEl(home, lang)) continue;
    out.push({ id: e.id, frameId: home.id });
  }
  return out;
}

/** What goes with the scenes cut: their frames, what stands in them, their
 *  fog, the areas on them, the texts bound to any of these, and whatever
 *  else was selected (`strays` made the members the frames' own first). */
export function cutWith(els: readonly El[], scenes: ReadonlySet<string>, picked: Readonly<Record<string, boolean>>): string[] {
  const out = new Set<string>();
  for (const e of els) {
    const of = itemOf(e)?.of ?? areaOf(e)?.of;
    if (scenes.has(e.id) || picked[e.id] || (typeof e.frameId === "string" && scenes.has(e.frameId)) || (of !== undefined && scenes.has(of))) out.add(e.id);
  }
  for (const e of els) if (typeof e.containerId === "string" && out.has(e.containerId)) out.add(e.id);
  return [...out];
}
