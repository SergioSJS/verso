// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens put on the board beside the others: a copy of one ("Duplicar" in
// its buttons), and tokens pasted in Tokens mode, at the point asked and
// not at the middle of the view (Excalidraw pastes there in a pane narrower
// than a desktop's), each on a free cell of its scene and in one step of
// the history (the play test of 2026-12-22: a paste was two steps, the
// token off the grid between them).

import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type CanvasNode, type El, newNode, nodeData, toElements } from "./model";
import { spotFor } from "./playCards";
import { type Token, tokenOf, tokensOf, withToken } from "./token";
import { sceneAtPoint, tokenBox } from "./tokenPlace";
import { randomId } from "./util";

type Pt = { x: number; y: number };
type Box = Pt & { width: number; height: number };
const centre = (b: Box): Pt => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** The box a token of `size` cells takes for the wanted centre: on the
 *  nearest free cell of the scene there (`taken`: the tokens' boxes); where
 *  it is asked, outside every scene. */
export function freeBox(els: readonly El[], want: Pt, size: number, taken: readonly Box[], lang: string): Box {
  const scene = sceneAtPoint(els, want, lang);
  const box = (p: Pt): Box => tokenBox(els, p, size, lang);
  if (!scene) return box(want);
  const b = box(want);
  return box(spotFor(want, Math.max(b.width, b.height), scene.box, taken, (p) => centre(box(p))));
}

/** A copy's token: its look, sight and light, with no number, damage or
 *  state of the one it is a copy of. */
export function copyOf(t: Token): Token {
  const { hp: _hp, number: _number, ...rest } = t.rest;
  const { marks: _marks, state: _state, ...own } = t;
  return { ...own, rest };
}

/** The tokens of Excalidraw's clipboard text, when it holds tokens and
 *  nothing else; null otherwise (Excalidraw's own paste takes it). */
export function tokensInClipboard(text: string): El[] | null {
  if (!text.startsWith("{") || !text.includes("excalidraw/clipboard")) return null;
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return null;
  }
  const c = read as { type?: unknown; elements?: unknown } | null;
  if (c?.type !== "excalidraw/clipboard" || !Array.isArray(c.elements) || c.elements.length === 0) return null;
  const els = c.elements as El[];
  return els.every((e) => e && e.type === "embeddable" && Number.isFinite(e.x + e.y + e.width + e.height) && tokenOf(nodeData(e)) !== null) ? els : null;
}

/** The nodes put on the board, selected, one step of the history. */
function put(api: ExcalidrawImperativeAPI, nodes: readonly CanvasNode[]): void {
  const made = restoreElements(toElements({ nodes: [...nodes], edges: [] }) as never, null, { refreshDimensions: false });
  if (made.length === 0) return;
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...made],
    appState: { selectedElementIds: Object.fromEntries(made.map((e) => [e.id, true as const])) } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

const boxes = (els: readonly El[]): Box[] => tokensOf(els).map(({ el }) => ({ x: el.x, y: el.y, width: el.width, height: el.height }));

/** Tokens copied put about the point `at`, as they stood to one another. */
export function pasteTokens(api: ExcalidrawImperativeAPI, copied: readonly El[], at: Pt, lang: string): void {
  const els = api.getSceneElements() as unknown as El[];
  const taken = boxes(els);
  const left = Math.min(...copied.map((e) => e.x));
  const top = Math.min(...copied.map((e) => e.y));
  const mid = { x: (left + Math.max(...copied.map((e) => e.x + e.width))) / 2, y: (top + Math.max(...copied.map((e) => e.y + e.height))) / 2 };
  const nodes = copied.flatMap((e): CanvasNode[] => {
    const node = nodeData(e);
    const t = tokenOf(node);
    if (!node || !t) return [];
    const c = centre(e);
    const box = freeBox(els, { x: at.x + c.x - mid.x, y: at.y + c.y - mid.y }, t.size, taken, lang);
    taken.push(box);
    const { number: _number, ...rest } = t.rest;
    return [{ ...withToken(node, { ...t, rest }), ...box, id: randomId() }];
  });
  put(api, nodes);
}

/** Copies of the tokens `ids`, each on the nearest free cell to its own. */
export function duplicateTokens(api: ExcalidrawImperativeAPI, ids: readonly string[], lang: string): number {
  const els = api.getSceneElements() as unknown as El[];
  const taken = boxes(els);
  const nodes = tokensOf(els).filter((t) => ids.includes(t.el.id)).flatMap(({ el, node, token }): CanvasNode[] => {
    if (typeof node.file !== "string") return [];
    const box = freeBox(els, centre(el), token.size, taken, lang);
    taken.push(box);
    const { x, y, width, height, id: _id, ...look } = node;
    void [x, y, width, height];
    return [{ ...withToken({ ...newNode("file", node.file, [box.x, box.y], randomId()), ...look } as CanvasNode, copyOf(token)), ...box }];
  });
  put(api, nodes);
  return nodes.length;
}
