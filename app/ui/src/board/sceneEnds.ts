// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene with fog or vision is not deleted without a question (the
// maintainer, 2026-12-23): its group gone, what the fog hid is on the board
// for everybody, and what a device received is not taken back. The ways to
// delete are many — the key, a cut, Excalidraw's own menu and button, an
// undo —, so the change itself is caught, before anything of it is sent or
// saved: it is put back, the question asked, and done again on a yes.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { ask } from "../dialog";
import type { Painted } from "./fog";
import { isHidden } from "./hidden";
import { type El, nodeData } from "./model";
import { sceneOf } from "./scene";
import { leaving } from "./sceneLeaves";
import { sceneStrings } from "./sceneStrings";
import { undoing } from "./tokenGone";

const VERSION = new Set(["version", "versionNonce", "updated", "index"]);
/** What of `to` is not as in `from`, an element's own versions aside. */
const changed = (from: El, to: El): Record<string, unknown> => {
  const a = from as unknown as Record<string, unknown>, b = to as unknown as Record<string, unknown>;
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !VERSION.has(k) && a[k] !== b[k]).map((k) => [k, b[k]]));
};
const within = (e: El, f: El): boolean => {
  const x = e.x + e.width / 2, y = e.y + e.height / 2;
  return x >= f.x && y >= f.y && x <= f.x + f.width && y <= f.y + f.height;
};

export interface Ending {
  names: string[];
  /** The players would see what they do not now. */
  shows: boolean;
  /** Something of them stays on the board. */
  stays: boolean;
}

/** The scenes with fog or vision that went between `was` and `now`; null
 *  with none. `served`: a player may be served the board. */
export function endingScenes(was: readonly El[], now: readonly El[], o: { lang: string; served: boolean; painted: (id: string) => Painted | null }): Ending | null {
  const gone = new Set(now.filter((e) => e.isDeleted && e.type === "frame").map((e) => e.id));
  if (gone.size === 0) return null;
  const out: Ending = { names: [], shows: false, stays: false };
  for (const f of was) {
    if (f.isDeleted || !gone.has(f.id)) continue;
    const node = nodeData(f), scene = node && sceneOf(node, o.lang);
    if (!scene) continue;
    const l = leaving(scene.rest, o.painted(f.id), o.served, isHidden(f));
    if (!l.dark) continue;
    const stays = now.some((e) => !e.isDeleted && e.type !== "frame" && within(e, f));
    out.names.push(typeof f["name"] === "string" && f["name"] !== "" ? f["name"] : (node.label ?? ""));
    out.stays ||= stays;
    out.shows ||= l.shows && stays;
  }
  return out.names.length > 0 ? out : null;
}

/** Told each change of the person's (`looked` for the others'): true, the
 *  change ended a scene and was put back, to be asked. */
export function sceneEnds(o: { api: () => ExcalidrawImperativeAPI | null; lang: string; served: () => boolean; painted: (id: string) => Painted | null }): { looked(els: readonly El[]): void; held(els: readonly El[]): boolean } {
  let was: readonly El[] = [], agreed = false;
  const looked = (els: readonly El[]): void => void (was = els);
  const held = (els: readonly El[]): boolean => {
    const before = was, api = o.api();
    was = els;
    if (agreed || !api) return false;
    const end = endingScenes(before, els, { lang: o.lang, served: o.served(), painted: o.painted });
    // A copy just made and taken back by ⌘Z, or a step undone: nothing the
    // players get to see, nothing to ask.
    if (!end || (undoing() && !end.shows)) return false;
    const stood = new Map(before.map((e) => [e.id, e]));
    const steps = els.flatMap((e) => {
      const b = stood.get(e.id);
      return b && b !== e ? [{ id: e.id, back: changed(e, b), done: changed(b, e) }] : [];
    });
    const put = (way: "back" | "done", captureUpdate: "NEVER" | "IMMEDIATELY", picked: string[]): void => {
      const by = new Map(steps.map((s) => [s.id, s[way]]));
      api.updateScene({
        elements: api.getSceneElementsIncludingDeleted().map((e) => (by.has(e.id) ? newElementWith(e, by.get(e.id)! as never) : e)),
        appState: { selectedElementIds: Object.fromEntries(picked.map((id) => [id, true])) } as never,
        captureUpdate: CaptureUpdateAction[captureUpdate],
      });
    };
    put("back", "NEVER", steps.filter((s) => s.done["isDeleted"] === true && stood.get(s.id)?.type === "frame").map((s) => s.id));
    const ss = sceneStrings(o.lang);
    void ask(ss.endAsk(end), { yes: ss.endYes(end.names.length), no: ss.cancel }).then((yes) => {
      if (!yes || o.api() !== api) return;
      agreed = true;
      try {
        put("done", "IMMEDIATELY", []);
      } finally {
        // The change is told as this one ends, or in the next frame.
        requestAnimationFrame(() => requestAnimationFrame(() => (agreed = false)));
      }
    });
    return true;
  };
  return { looked, held };
}
