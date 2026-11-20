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
// A map card an import marked (`verso.map`, Watabou, UVTT) is locked and
// cannot be grabbed: "Mover ou redimensionar o mapa" (`moveMap`) unlocks it
// and selects it, with no step of its own; the follow locks it again in
// its own write (one step: the card back where it was, locked, on ⌘Z); let
// go without a move, it is locked again with no step either.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import { mapFollowStrings } from "./mapFollowStrings";
import { type El } from "./model";
import { type Scene } from "./scene";
import { type FollowLive, type Held, followsAfter, heldAt } from "./sceneFollow";
import { type BoardHost } from "./types";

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

/** "Mover ou redimensionar o mapa": for a scene (its frame's id, or its
 *  map card's) whose map card is locked. */
export type MoveMap = { label: string; title: string; can: (id: string) => boolean; run: (id: string) => void };

export function useMapFollow({ api, host, writable, runs, ready, scenesOf }: MapFollowDeps): { moveMap: MoveMap | null } {
  const ms = useMemo(() => mapFollowStrings(host.lang), [host.lang]);
  const scenesRef = useRef(scenesOf);
  scenesRef.current = scenesOf;
  const hostRef = useRef(host);
  hostRef.current = host;
  // The map card "Mover ou redimensionar o mapa" unlocked, to lock again.
  const relock = useRef<string | null>(null);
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
    });
    const offUp = a.onPointerUp(() => {
      const was = held;
      held = [];
      if (was.length === 0) return;
      const els = a.getSceneElementsIncludingDeleted() as unknown as El[];
      const records = new Map<string, Scene>(scenesRef.current().map((s) => [s.id, s.scene] as const));
      const follows = followsAfter(was, els, records, selectedNow(), hostRef.current.lang);
      if (follows.length === 0) return;
      const patches = new Map<string, Record<string, unknown>>();
      for (const f of follows) {
        for (const [id, p] of f.out.patches) patches.set(id, p);
        if (relock.current === f.held.map) {
          patches.set(f.held.map, { locked: true });
          relock.current = null;
        }
      }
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
    // A map unlocked to move, let go of without a move: locked again, no step.
    const offChange = a.onChange((_els, st) => {
      const id = relock.current;
      if (!id || st.selectedElementsAreBeingDragged || st.selectedElementIds[id]) return;
      relock.current = null;
      window.setTimeout(() => {
        a.updateScene({
          elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === id && !e.locked ? newElementWith(e, { locked: true }) : e)),
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }, 0);
    });
    return () => {
      offDown();
      offUp();
      offChange();
    };
  }, [api, on, ms, ready]);

  const mapOf = (id: string): { map: string; name: string } | null => {
    const s = scenesRef.current().find((x) => x.id === id || x.map?.id === id);
    return s?.map && s.scene.map === s.map.id ? { map: s.map.id, name: s.name ?? "" } : null;
  };
  const moveMap: MoveMap | null = on
    ? {
        label: ms.moveMap,
        title: ms.moveMapTitle,
        can: (id) => {
          const m = mapOf(id);
          const el = m ? api.current?.getSceneElements().find((e) => e.id === m.map) : undefined;
          return el?.locked === true;
        },
        run: (id) => {
          const a = api.current;
          const m = mapOf(id);
          if (!a || !m) return;
          relock.current = m.map;
          a.updateScene({
            elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === m.map && e.locked ? newElementWith(e, { locked: false }) : e)),
            appState: { selectedElementIds: { [m.map]: true }, activeLockedId: null } as never,
            // No step of its own: taken with the move that follows, or
            // undone by the lock again with none.
            captureUpdate: CaptureUpdateAction.EVENTUALLY,
          });
          hostRef.current.status(ms.unlocked(m.name));
        },
      }
    : null;
  return { moveMap };
}
