// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token walked to a place tapped (ADR 0121 item 5a, decided 2026-11-21):
// the way asked of who knows the walls (the server at a table, the app's
// host in solo play), shown with its distance, and walked only after a
// *Sim*: a cell at a time, each step a move as any other, judged where a
// drop is. It stops at the last good cell when one is refused (a door shut
// meanwhile, the pause), when the token is carried off or moved by someone
// else, and when the person says so.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type El, nodeData } from "./model";
import { moveFree } from "./moveFree";
import { type PlayScene } from "./play";
import { distanceText } from "./ruler";
import { type Pt } from "./scene";
import { tokenCells } from "./teleports";
import { dropAt, type MoveAnswer } from "./tokenMove";
import { type BoardHost } from "./types";
import { cellsOfWay } from "./walk";

/** A way shown and asked: the token's own middle, then each it stands on. */
export type Way = { id: string; scene: string; points: Pt[]; far: string | null };

export type Walk = {
  /** The way asked now ("Mover?"), and the one being walked. */
  asked: Way | null;
  going: Way | null;
  /** A way to the board point `at` for the token `id`: asked, never walked. */
  ask: (id: string, at: { x: number; y: number }) => void;
  yes: () => void;
  no: () => void;
  stop: () => void;
};

/** The least time a cell takes, in ms: a walk is seen, never a jump. */
const STEP_MS = 110;

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  scenes: readonly PlayScene[];
  /** Who runs the scene: with *Mover livre* on, straight there. */
  master: boolean;
  /** One move of a token, as a drop, and what the room answered of it
   *  (null: nothing to ask, or let go unasked). */
  move: (id: string, x: number, y: number) => Promise<MoveAnswer | null>;
  say: (text: string) => void;
  words: { noWay: string; paused: string };
};

const middle = (e: El): Pt => [e.x + e.width / 2, e.y + e.height / 2];

export function useWalk({ api, host, scenes, master, move, say, words }: Deps): Walk {
  const [asked, setAsked] = useState<Way | null>(null);
  const [going, setGoing] = useState<Way | null>(null);
  const turn = useRef(0);
  const now = useRef<{ stop: boolean } | null>(null);
  const live = useRef({ scenes, master, move, say, words, asked });
  live.current = { scenes, master, move, say, words, asked };

  const token = useCallback((id: string): El | undefined => api.current?.getSceneElements().find((e) => e.id === id) as unknown as El | undefined, [api]);

  const stop = useCallback((): void => {
    if (now.current) now.current.stop = true;
  }, []);

  const ask = useCallback(
    (id: string, at: { x: number; y: number }): void => {
      const n = ++turn.current;
      const { scenes: all, master: runs, say: tell, words: w } = live.current;
      const el = token(id);
      if (!el || now.current) return;
      const from = middle(el);
      const holds = (s: PlayScene): boolean => from[0] >= s.box.x && from[1] >= s.box.y && from[0] <= s.box.x + s.box.width && from[1] <= s.box.y + s.box.height;
      const scene = [...all].filter(holds).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
      if (!scene) return;
      const show = (way: readonly Pt[]): void => {
        if (n !== turn.current || way.length === 0) return;
        const points: Pt[] = [from, ...way];
        const rel = points.map(([x, y]): Pt => [x - scene.box.x, y - scene.box.y]);
        setAsked({ id, scene: scene.id, points, far: scene.grid ? distanceText(scene.grid, cellsOfWay(scene.grid, rel) * scene.grid.distance, host.lang) : null });
      };
      if (runs && moveFree.on()) {
        const to = dropAt({ x: at.x - el.width / 2, y: at.y - el.height / 2, width: el.width, height: el.height }, scene, tokenCells(nodeData(el)));
        show([[to.x + el.width / 2, to.y + el.height / 2]]);
        return;
      }
      setAsked(null);
      const elements = (): string => {
        const ids = new Set([id, ...all.map((s) => s.id)]);
        return JSON.stringify(api.current?.getSceneElements().filter((e) => ids.has(e.id)) ?? []);
      };
      const route = host.sight?.there() ? host.sight.route(id, at.x, at.y) : host.solo?.there() ? host.solo.route(elements(), id, at.x, at.y) : Promise.resolve(null);
      void route.then((r) => {
        if (n !== turn.current || !r) return;
        if (r.found) return show(r.way.filter((p): p is [number, number] => typeof p[0] === "number" && typeof p[1] === "number"));
        tell(r.paused ? w.paused : w.noWay);
      });
    },
    [api, host, token],
  );

  const no = useCallback((): void => {
    turn.current++;
    setAsked(null);
  }, []);

  const yes = useCallback((): void => {
    const way = live.current.asked;
    turn.current++;
    setAsked(null);
    if (!way || now.current) return;
    const me = { stop: false };
    now.current = me;
    setGoing(way);
    void (async () => {
      let at = way.points[0]!;
      for (const to of way.points.slice(1)) {
        const el = token(way.id);
        // Carried off by a teleport, or moved by someone else: its way ends.
        if (me.stop || !el || Math.hypot(middle(el)[0] - at[0], middle(el)[1] - at[1]) > Math.max(2, el.width / 2)) break;
        const began = performance.now();
        const said = await live.current.move(way.id, Math.round((to[0] - el.width / 2) * 100) / 100, Math.round((to[1] - el.height / 2) * 100) / 100);
        if (said !== "ok") break;
        at = to;
        await new Promise((r) => window.setTimeout(r, Math.max(0, STEP_MS - (performance.now() - began))));
      }
    })().finally(() => {
      now.current = null;
      setGoing(null);
    });
  }, [token]);

  // A way asked stands while its token does: moved by anyone, gone, or its
  // board left, it is asked no more.
  useEffect(() => {
    if (!asked) return;
    const a = api.current;
    if (!a) return;
    return a.onChange(() => {
      const el = token(asked.id);
      const [x, y] = asked.points[0]!;
      if (!el || Math.hypot(middle(el)[0] - x, middle(el)[1] - y) > 1) no();
    });
  }, [api, asked, no, token]);
  useEffect(() => stop, [stop]);

  return { asked, going, ask, yes, no, stop };
}
