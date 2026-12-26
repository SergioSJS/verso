// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene follows its map card in Prepare (the maintainer's A1 of
// 2026-11-19; sceneFollow.ts): whoever runs the scene drags or resizes its
// map card, and when the press is let go the grid, the anchor, the tokens,
// walls, doors, fog, teleport points, pins, cards and drawings of the scene
// follow it, the frame grown to hold it — written in the drag's own step,
// so one ⌘Z takes both back (as `snap` in sceneLayer.tsx).
//
// Told only by this window's own press (Excalidraw's pointer down and up):
// a change from the room (another window), an undo or a redo is never a
// press of the map card here, so it is never followed. Nothing at all for a
// reader or a player (`runs`).
//
// The follow runs only for a map that moved, which only an unlocked map
// does (mapLock.ts: the game master's *Destravar mapa*, 2026-11-20; locked
// by default). `lock` is that switch: one step writes the scene's record
// and the map card's own Excalidraw lock (an imported map, `verso.map`, is
// locked there too) together, so ⌘Z takes both back.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { mapFollowStrings } from "./mapFollowStrings";
import { type El } from "./model";
import { mapLocked, withMapLock } from "./mapLock";
import { isMap, nodeData } from "./model";
import { type Scene, withScene } from "./scene";
import { type FollowLive, type Held, followsAfter, heldAt } from "./sceneFollow";
import { type BoardHost } from "./types";

type Capture = (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction];

export type MapFollowDeps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** The board may be written here. */
  writable: boolean;
  /** Who runs the scene: the game master, a co-game-master; the folder's
   *  owner outside a table. */
  runs: boolean;
  /** Excalidraw is up (its API there to listen to). */
  ready: boolean;
  /** The board's scenes as they are now (sceneLayer's `livesOf`). */
  scenesOf: () => readonly FollowLive[];
};

/** *Travar mapa* / *Destravar mapa* for a scene (its frame's id, or its
 *  map card's) that has a map: null for one that has none. */
export type MapLock = { of: (id: string) => { locked: boolean; label: string; title: string; run: () => void } | null; set: (id: string, locked: boolean, capture?: Capture) => void };

export function useMapFollow({ api, host, writable, runs, ready, scenesOf }: MapFollowDeps): { lock: MapLock | null } {
  const ms = useMemo(() => mapFollowStrings(host.lang), [host.lang]);
  const scenesRef = useRef(scenesOf);
  scenesRef.current = scenesOf;
  const hostRef = useRef(host);
  hostRef.current = host;
  const on = writable && runs;

  useEffect(() => {
    const a = api.current;
    if (!a || !on) return;
    let held: Held[] = [];
    const selectedNow = (): Set<string> => {
      const st = a.getAppState();
      return new Set(Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]));
    };
    const offDown = a.onPointerDown((_tool, down) => {
      held = [];
      const els = a.getSceneElements() as unknown as El[];
      // What the press may move: what it hit, what is selected, and what is
      // grouped with what it hit (a map's pins select it with them).
      const ids = selectedNow();
      const hit = down.hit.element as unknown as El | null;
      for (const e of (down.hit.allHitElements ?? []) as unknown as El[]) ids.add(e.id);
      if (hit) {
        ids.add(hit.id);
        const groups = new Set((hit["groupIds"] as string[] | undefined) ?? []);
        if (groups.size > 0) for (const e of els) if (((e["groupIds"] as string[] | undefined) ?? []).some((g) => groups.has(g))) ids.add(e.id);
      }
      const lives = scenesRef.current();
      if (!lives.some((s) => s.map && ids.has(s.map.id))) return;
      held = heldAt(lives, els, ids);
      // The others have the map with its scene, in one step (`keepBack`).
      hostRef.current.room?.keepBack?.(held.map((h) => h.map));
    });
    // The press taken by the system (a phone's gesture, a call) never ends in
    // a pointer up: what it moved goes as it is.
    const cancelled = (): void => hostRef.current.room?.keepBack?.(null);
    addEventListener("pointercancel", cancelled);
    addEventListener("blur", cancelled);
    const offUp = a.onPointerUp(() => {
      const was = held;
      held = [];
      if (was.length === 0) return;
      // After the follow below is in the board, whatever way out.
      queueMicrotask(cancelled);
      const els = a.getSceneElementsIncludingDeleted() as unknown as El[];
      const records = new Map<string, Scene>(scenesRef.current().map((s) => [s.id, s.scene] as const));
      const follows = followsAfter(was, els, records, selectedNow(), hostRef.current.lang);
      if (follows.length === 0) return;
      const patches = new Map<string, Record<string, unknown>>();
      for (const f of follows) for (const [id, p] of f.out.patches) patches.set(id, p);
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => {
          const p = patches.get(e.id);
          return p ? newElementWith(e as ExcalidrawElement, p as never) : e;
        }),
        // In the drag's own step: one ⌘Z takes the drag and the follow back.
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      hostRef.current.status(follows.map((f) => ms.followed(f.held.name)).join(" "));
    });
    return () => {
      offDown();
      offUp();
      removeEventListener("pointercancel", cancelled);
      removeEventListener("blur", cancelled);
      cancelled();
    };
  }, [api, on, ms, ready]);

  const mapOf = (id: string): { scene: FollowLive; map: string; name: string } | null => {
    const s = scenesRef.current().find((x) => x.id === id || x.map?.id === id);
    return s?.map ? { scene: s, map: s.map.id, name: s.name ?? "" } : null;
  };
  const set = (id: string, locked: boolean, capture: Capture = CaptureUpdateAction.IMMEDIATELY): void => {
    const a = api.current;
    const m = mapOf(id);
    if (!a || !m) return;
    const sceneId = m.scene.id;
    const next = withMapLock(m.scene.scene, locked);
    const st = a.getAppState();
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        if (e.id === sceneId) {
          const node = nodeData(e as unknown as El);
          return node ? newElementWith(e as ExcalidrawElement, { customData: { ...(e.customData ?? {}), canvas: withScene(node, next) } } as never) : e;
        }
        if (e.id !== m.map) return e;
        // Excalidraw's own lock: off while unlocked; an imported map's on again.
        const node = nodeData(e as unknown as El);
        const want = locked ? node !== null && isMap(node) : false;
        return e.locked === want ? e : newElementWith(e as ExcalidrawElement, { locked: want });
      }),
      // Locked: the map let go of, so no handle is left on it.
      ...(locked && st.selectedElementIds[m.map] ? { appState: { selectedElementIds: {} } as never } : {}),
      captureUpdate: capture,
    });
    hostRef.current.status(locked ? ms.locked(m.name) : ms.unlocked(m.name));
  };
  const lock: MapLock | null = on
    ? {
        of: (id) => {
          const m = mapOf(id);
          if (!m) return null;
          const locked = mapLocked(m.scene.scene);
          return { locked, label: locked ? ms.unlock : ms.lock, title: locked ? ms.unlockTitle : ms.lockTitle, run: () => set(id, !locked) };
        },
        set,
      }
    : null;
  return { lock };
}
