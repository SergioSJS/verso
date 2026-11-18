// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture under fog, drawn (ADR 0121 item 9, step T11b). A player
// is served a fogged scene's map only as tiles: `useFogMaps` asks how each
// scene's map stands, `FogMapTiles` draws the tiles the view wants at the
// zoom shown — beneath the cards on the board, beneath the grid's canvas in
// the play view — and the fog's squares are drawn over them as before. A
// tile is asked for again only when its own squares change (`tileSig`).
// The game master's window (`useFogUpload`) cuts a scene's picture on his
// device when the server has no tiles of it, and uploads them, saying how
// far it is.

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import type { FogTileAt } from "../bindings";
import { type FogStrings } from "./fogStrings";
import { type FogMap, type Squares, type TileOnBoard, cutPicture, heldTile, isPainted, keepTile, levelFor, tileKey, tileSig, tilesIn } from "./fogTiles";
import { type BoardHost } from "./types";

/** A scene as the tiles need it: its id, name, and what makes its map
 *  change for a player (the squares served, or none). */
export type FogScene = { id: string; name: string; squares: Squares | null };

/** What a scene's map stands as when the server could not be asked or
 *  refused: not "no map" (that is an answer), only a map not known. Told by
 *  identity (`fogMapUnknown`); drawn as none. */
const UNKNOWN: FogMap = { state: "none", width: 0, height: 0, levels: 0, tile: 0, x: 0, y: 0, w: 0, h: 0, picture: "" };

/** Whether the scene's map could not be loaded (refused or unreachable),
 *  which is not the scene having no picture. */
export function fogMapUnknown(m: FogMap | undefined): boolean {
  return m === UNKNOWN;
}

/** How each scene's map stands for this player: asked once a scene is
 *  seen, again when its fog comes or goes, every few seconds while its
 *  tiles are missing (the game master's window is making them), and every
 *  little while when the server refused or could not be reached. */
export function useFogMaps(host: BoardHost, scenes: readonly FogScene[], master: boolean): ReadonlyMap<string, FogMap> {
  const [maps, setMaps] = useState<ReadonlyMap<string, FogMap>>(new Map());
  const ft = host.fogTiles;
  const key = scenes.map((s) => `${s.id}:${s.squares ? "f" : "-"}`).join("|");
  useEffect(() => {
    if (!ft || master || scenes.length === 0) {
      setMaps(new Map());
      return;
    }
    let gone = false;
    let timer: number | undefined;
    const ask = async (): Promise<void> => {
      // The table is known once the folder's state has come: asked again.
      if (!ft.there()) {
        timer = window.setTimeout(() => void ask(), 1000);
        return;
      }
      const next = new Map<string, FogMap>();
      let missing = false;
      let failed = false;
      for (const s of scenes) {
        try {
          const m = await ft.map(s.id);
          next.set(s.id, m);
          missing ||= m.state === "missing";
        } catch {
          // Refused or unreachable: no tiles, the scene drawn as served, and
          // said as not loaded, never as having no map.
          next.set(s.id, UNKNOWN);
          failed = true;
        }
      }
      if (gone) return;
      setMaps(next);
      if (missing) timer = window.setTimeout(() => void ask(), 5000);
      else if (failed) timer = window.setTimeout(() => void ask(), 15000);
    };
    void ask();
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
    // The scenes' ids and whether each has fog say when to ask again.
  }, [ft, master, key]);
  return maps;
}

type Want = { t: TileOnBoard; key: string };

/** The tiles of one scene's map the view wants, drawn in a box the caller
 *  places over the fitted picture (`map.x`, `map.y`, `map.w`, `map.h` on the
 *  board): the coarsest level whole beneath, the zoom's level over it. */
export function FogMapTiles({ host, map, scene, view, scale, label }: { host: BoardHost; map: FogMap; scene: FogScene; view: readonly [number, number, number, number]; scale: number; label: string }): JSX.Element | null {
  const ft = host.fogTiles;
  const [, setTick] = useState(0);
  const asking = useRef(new Set<string>());
  const later = useRef<number | undefined>(undefined);
  // Mounted: a tile that comes after the view moved on is still drawn (a
  // request is not dropped when the wanted list is worked out again, which
  // happens at every render; only an unmounted view hears nothing).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const board = ft?.board ?? "";
  const top = map.levels - 1;
  const level = levelFor(map, scale);
  const wanted: Want[] = useMemo(() => {
    const list = [...tilesIn(map, top, view, 0)];
    if (level < top) list.push(...tilesIn(map, level, view, 1));
    return list.map((t) => ({ t, key: tileKey(map, board, scene.id, t, tileSig(scene.squares, t.box)) }));
  }, [map, top, level, view, scene, board]);
  useEffect(() => {
    if (!ft || map.state !== "ready") return;
    const need = wanted.filter((w) => heldTile(w.key) === undefined && !asking.current.has(w.key));
    if (need.length === 0) return;
    for (let i = 0; i < need.length; i += 32) {
      const part = need.slice(i, i + 32);
      for (const w of part) asking.current.add(w.key);
      const at: FogTileAt[] = part.map((w) => ({ level: w.t.level, x: w.t.x, y: w.t.y }));
      void ft.tiles(scene.id, at).then(
        (got) => {
          let again = false;
          for (const w of part) {
            asking.current.delete(w.key);
            const g = got.find((x) => x.level === w.t.level && x.x === w.t.x && x.y === w.t.y);
            if (g?.later) again = true;
            // Not served (wholly under fog, or missing): kept as none, so it
            // is not asked again until its squares change.
            else keepTile(w.key, g?.data ? `data:image/webp;base64,${g.data}` : "");
          }
          if (!mounted.current) return;
          setTick((n) => n + 1);
          if (again) {
            window.clearTimeout(later.current);
            later.current = window.setTimeout(() => setTick((n) => n + 1), 1000);
          }
        },
        () => {
          for (const w of part) asking.current.delete(w.key);
        },
      );
    }
  }, [ft, map.state, wanted, scene.id]);
  useEffect(() => () => window.clearTimeout(later.current), []);
  if (map.state !== "ready") return null;
  const pct = (n: number, of: number): string => `${(n / of) * 100}%`;
  return (
    <div className="board-fog-map" role="img" aria-label={label} data-testid="board-fog-map" data-scene={scene.id} data-level={level}>
      {wanted.map(({ t, key }) => {
        const url = heldTile(key);
        if (!url) return null;
        return (
          <img
            key={`${t.level}/${t.x}/${t.y}`}
            className="map-tile"
            data-level={t.level}
            src={url}
            alt=""
            draggable={false}
            decoding="async"
            style={{ left: pct(t.box.x - map.x, map.w), top: pct(t.box.y - map.y, map.h), width: pct(t.box.w, map.w), height: pct(t.box.h, map.h) }}
          />
        );
      })}
    </div>
  );
}

/** A scene as the game master's window holds it, for the upload. */
export type UploadScene = { id: string; name: string; picture: string | null; fogged: boolean };

/** The game master's device makes the tiles the players need (ADR 0121
 *  item 9, Q6 (b2)): for each scene with a picture and fog (or a players'
 *  picture), the server is asked whether it holds the tiles of the picture
 *  as it is now; when it does not, the picture is cut here and uploaded, one
 *  scene at a time. What it says, for the status line (`said`), and in a
 *  few words for the fog's bar (`short`). */
export function useFogUpload(host: BoardHost, scenes: readonly UploadScene[], gm: boolean, fs: FogStrings): { said: string; short: string } {
  const [told, setTold] = useState({ said: "", short: "" });
  const ft = host.fogTiles;
  const key = scenes.map((s) => `${s.id}:${s.picture ?? ""}:${s.fogged ? 1 : 0}`).join("|");
  const busy = useRef(false);
  useEffect(() => {
    if (!ft || !gm || busy.current) return;
    const work = scenes.filter((s) => s.picture && s.fogged);
    if (work.length === 0) return;
    busy.current = true;
    let gone = false;
    const run = async (): Promise<void> => {
      // The table is known once the folder's state has come.
      for (let i = 0; i < 30 && !ft.there() && !gone; i++) await new Promise((r) => window.setTimeout(r, 1000));
      if (!ft.there()) return;
      for (const s of work) {
        if (gone) return;
        try {
          const st = await ft.state(s.id);
          if (!st.needed || st.ready || !st.picture) continue;
          const blob = await (await fetch(host.fileSrc(st.picture))).blob();
          let last = st;
          await cutPicture(blob, isPainted(st.picture), async (tiles, done, total) => {
            last = await ft.put(s.id, { hash: st.hash, width: size.w, height: size.h, tiles, last: done === total });
            if (!gone) setTold({ said: fs.preparing(s.name, done, total), short: fs.preparingShort(done, total) });
          }, (w, h) => {
            size.w = w;
            size.h = h;
          });
          if (!gone) {
            const words = last.ready ? fs.prepared(s.name) : fs.prepareFailed(s.name, "");
            setTold({ said: words, short: last.ready ? fs.preparedShort : fs.failedShort });
            host.status(words);
          }
        } catch (e) {
          if (gone) return;
          // The server's own words stay in the log, never on the screen.
          console.warn("fog tiles", e);
          const words = fs.prepareFailed(s.name, fs.prepareWhy);
          setTold({ said: words, short: fs.failedShort });
          host.status(words);
        }
      }
    };
    const size = { w: 0, h: 0 };
    void run().finally(() => {
      busy.current = false;
    });
    return () => {
      gone = true;
    };
    // The scenes' pictures and fog say when to look again.
  }, [ft, gm, key]);
  return told;
}
