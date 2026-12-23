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

import { sayAfterHeld } from "./heldLine";
import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import type { FogTileAt } from "../bindings";
import { type FogStrings } from "./fogStrings";
import { type FogMap, type Squares, type TileOnBoard, PictureTooLarge, TILE, bareRuns, cutPicture, cutPlan, keepTooLarge, refusedWords, serverBytesMost, serverSideMost, tooLargeOf, freshScene, heldTile, isPainted, keepTile, laterTile, lessHoles, levelFor, missTile, servedTile, spanHolds, tileCovered, tileImg, tileKey, tileSig, tileWait, tilesIn, wasMissed } from "./fogTiles";
import { coarseLevel } from "./pictureCut";
import { pictureBlob } from "./pictureBlob";
import { FOG } from "./fogDraw";
import { type BoardHost } from "./types";
import type { ViewNow } from "./sceneDraw";
import { openStep } from "./openTimes";
import { isPoster, isVideoFile } from "./videoMap";
import { hearTile, toneKey } from "./tileTone";
import { posterBytes } from "./videoPoster";

/** A scene as the tiles need it: its id, name, and what makes its map
 *  change for a player (the squares served, or none). */
export type FogScene = {
  id: string;
  name: string;
  squares: Squares | null;
  /** Where the scene lies as its window reads it (its box, its grid:
   *  `placeOf`): its map asked again when it changes — the game master
   *  moved or resized the map card and the scene followed it
   *  (sceneFollow.ts), so the map's box the server tells has moved. */
  place?: string | undefined;
  /** The scene names a map card that is not on this window's board (the
   *  server serves it as tiles): a map answered "whole" (the card as it
   *  is) then cannot be drawn, the server a moment behind, and is asked
   *  again (N2 of the real-app retest of 2026-11-22). */
  cardless?: boolean | undefined;
};

/** A scene's place, for {@link FogScene}'s `place`: its box and its grid's
 *  origin and cell, which follow its map card. */
export function placeOf(box: { x: number; y: number; width: number; height: number }, grid: { origin: readonly number[]; size: number; sizeY?: number; angle?: number } | null): string {
  return JSON.stringify([box.x, box.y, box.width, box.height, grid ? [grid.origin, grid.size, grid.sizeY ?? grid.size, grid.angle ?? 0] : null]);
}

/** What a scene's map stands as when the server could not be asked or
 *  refused: not "no map" (that is an answer), only a map not known. Told by
 *  identity (`fogMapPending`); drawn as none. */
const UNKNOWN: FogMap = { state: "none", width: 0, height: 0, levels: 0, tile: 0, x: 0, y: 0, w: 0, h: 0, picture: "" };

/** Whether a scene's map, as answered, leaves her board blank: served
 *  "whole" (the card as it is) though the card is not on her board — the
 *  server a moment behind (N2 of the real-app retest of 2026-11-22). */
export function fogMapBehind(m: FogMap | undefined, s: FogScene): boolean {
  return s.cardless === true && m?.state === "whole";
}

/** Whether a scene's map is still to come for this player, said with the
 *  loading words, never blank paper: its card is not on her board and its
 *  map is not answered yet, could not be asked, or was answered behind. */
export function fogMapPending(m: FogMap | undefined, s: FogScene): boolean {
  return s.cardless === true && (m === undefined || m === UNKNOWN || m.state === "whole");
}

/** How each scene's map stands for this player: asked once a scene is
 *  seen, again when its fog comes or goes, again when she looks at another
 *  scene (`looking`: picked on the chip, landed on), every few seconds
 *  while its tiles are missing (the game master's window is making them)
 *  or it was answered behind (`fogMapBehind`), every little while when
 *  the server refused or could not be reached, and when the server says the
 *  board's maps changed (`fogTiles.heard`): a window that had a map never
 *  asked for the picture that took its place, and kept the old one for as
 *  long as it was open (2026-12-22). */
export function useFogMaps(host: BoardHost, scenes: readonly FogScene[], master: boolean, looking: string | null = null): ReadonlyMap<string, FogMap> {
  const [maps, setMaps] = useState<ReadonlyMap<string, FogMap>>(new Map());
  const held = useRef(new Map<string, FogMap>());
  const ft = host.fogTiles;
  const key = `${looking ?? ""}#` + scenes.map((s) => `${s.id}:${s.squares ? "f" : "-"}:${s.place ?? ""}:${s.cardless ? "c" : ""}`).join("|");
  useEffect(() => {
    if (!ft || master || scenes.length === 0) {
      setMaps(new Map());
      return;
    }
    let gone = false;
    let timer: number | undefined;
    let busy = false;
    let again = false;
    const ask = async (): Promise<void> => {
      window.clearTimeout(timer);
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        await asked();
      } finally {
        busy = false;
      }
      if (again && !gone) {
        again = false;
        void ask();
      }
    };
    const asked = async (): Promise<void> => {
      // The table is known once the folder's state has come: asked again.
      if (!ft.there()) {
        timer = window.setTimeout(() => void ask(), 1000);
        return;
      }
      const next = new Map<string, FogMap>();
      let missing = false;
      let soon = false;
      let failed = false;
      // Every scene asked at once: one round trip for the board, not one
      // after another per scene; each scene's tiles asked for as soon as
      // its own answer comes (measured 2026-11-18: a player's first tiles
      // came 0.3 s after the board's grid, behind two answers in a row).
      const took = (id: string, now: FogMap): void => {
        // An answer that says nothing new is the one held: nothing of it is
        // worked out, or drawn, again.
        const was = held.current.get(id);
        const m = was && was !== UNKNOWN && now !== UNKNOWN && JSON.stringify(was) === JSON.stringify(now) ? was : now;
        next.set(id, m);
        held.current.set(id, m);
        if (!gone && m !== was) setMaps((all) => new Map(all).set(id, m));
      };
      await Promise.all(
        scenes.map(async (s) => {
          try {
            const m = await ft.map(s.id);
            took(s.id, m);
            const lacks = m.state === "missing" || fogMapBehind(m, s);
            missing ||= lacks;
            soon ||= lacks && (s.squares !== null || m.state !== "missing");
          } catch {
            // Refused or unreachable: the map she had, else no tiles, the
            // scene drawn as served, and said as not loaded, never as having
            // no map.
            took(s.id, held.current.get(s.id) ?? UNKNOWN);
            failed = true;
          }
        }),
      );
      if (gone) return;
      setMaps((was) => (was.size === next.size && [...next].every(([id, m]) => was.get(id) === m) ? was : next));
      // One missing with no fog may just not have been shown yet: heard when
      // it is (`heard`), and asked now and then.
      if (missing) timer = window.setTimeout(() => void ask(), soon ? 5000 : 15000);
      else if (failed) timer = window.setTimeout(() => void ask(), 15000);
    };
    void ask();
    const unheard = ft.heard?.(() => void ask());
    return () => {
      gone = true;
      unheard?.();
      window.clearTimeout(timer);
    };
    // The scenes' ids, whether each has fog, where each lies, whether its
    // card is on the board and the scene looked at say when to ask again.
  }, [ft, master, key]);
  return maps;
}

type Want = { t: TileOnBoard; key: string };

/** How the scenes' tiles reach the table's canvas (sceneMaps.ts, decided
 *  2026-11-23): each scene leaves its drawing here, and asks for a frame
 *  when a tile comes. Drawn from the camera of the frame, never laid out. */
export type TileCanvas = { set: (scene: string, draw: TileDraw | null) => void; paint: () => void };
export type TileDraw = (ctx: CanvasRenderingContext2D, v: { scrollX: number; scrollY: number; zoom: number; width: number; height: number }, dpr: number) => void;

/** The longest a window waits for tiles it asked for before asking again. */
const TILES_WAIT_MOST = 20000;

/** The tiles of one scene's map the view wants, drawn in a box the caller
 *  places over the fitted picture (`map.x`, `map.y`, `map.w`, `map.h` on the
 *  board): the coarsest level whole beneath, the zoom's level over it. */
export function FogMapTiles({ host, map, scene, view: laid, scale, label, loading, onReady, looked = false, canvas, watch }: { host: BoardHost; map: FogMap; scene: FogScene; view: readonly [number, number, number, number]; scale: number; label: string; loading?: string | undefined; onReady?: ((ready: boolean) => void) | undefined; looked?: boolean | undefined; canvas?: TileCanvas | undefined; watch?: ((cb: (v: ViewNow) => void) => () => void) | undefined }): JSX.Element | null {
  const ft = host.fogTiles;
  // A tick asks again what is due: a tile answered "later" (the server's
  // pace), missed, or whose call failed. It re-runs the asking below, which
  // a re-render alone did not (I2 of 2026-11-21: tiles answered "later" were
  // asked again only when the view moved).
  const [tick, setTick] = useState(0);
  const asking = useRef(new Set<string>());
  const lastTile = useRef(new Map<string, { base: string; url: string }>());
  /** Each place's tile as last painted on the table's canvas, and the
   *  squares it was cut for. */
  const painted = useRef(new Map<string, { base: string; url: string; squares: Squares | null }>());
  /** This scene's drawing on the table's canvas, as of the last render. */
  const drawRef = useRef<TileDraw | null>(null);
  useEffect(() => {
    if (!canvas) return;
    canvas.set(scene.id, (ctx, v, dpr) => drawRef.current?.(ctx, v, dpr));
    return () => canvas.set(scene.id, null);
  }, [canvas, scene.id]);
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
  // The scene looked at anew (picked on the chip, landed on): what it still
  // lacks is asked at once, not after the wait it grew out of view (N2 of
  // the real-app retest of 2026-11-22).
  useEffect(() => {
    if (!looked) return;
    freshScene(board, scene.id);
    setTick((n) => n + 1);
  }, [looked, board, scene.id]);
  // Beneath, the coarsest level whose tiles are laid out no larger than
  // LAID_OUT_MAX (the whole picture while it is): the web view painted a
  // tile laid out at a map's whole size wrong at a high zoom (pictureCut.ts).
  const top = coarseLevel(TILE, (scale * map.w) / Math.max(1, map.width), levelFor(map, scale), map.levels - 1);
  const level = levelFor(map, scale);
  // The view the tiles are wanted for: the one laid out at the last zoom
  // (`laid`), or where she has panned since — a pan alone lays nothing out
  // again, and her map's tiles out past the view of the last zoom were
  // never asked: only the coarse level beneath was drawn there, stretched
  // (the maintainer's Retina test of 2026-11-24). Worked out again only
  // when the view leaves the tiles already wanted, never per frame.
  const laidKey = laid.join(",");
  const [panned, setPanned] = useState<{ of: string; box: readonly [number, number, number, number] } | null>(null);
  const view = panned?.of === laidKey ? panned.box : laid;
  const asked = useRef({ map, view, level, top, laidKey, scale });
  asked.current = { map, view, level, top, laidKey, scale };
  useEffect(() => {
    if (!watch) return;
    return watch((v) => {
      const a = asked.current;
      // A zoom on its way: its own level is asked once it settles, never
      // this one's tiles over the wider view a zoom out shows.
      if (a.map.state !== "ready" || v.width <= 0 || v.zoom <= 0 || Math.abs(v.zoom * (window.devicePixelRatio || 1) - a.scale) > 1e-6 * a.scale) return;
      const now = [-v.scrollX, -v.scrollY, -v.scrollX + v.width / v.zoom, -v.scrollY + v.height / v.zoom] as const;
      if (spanHolds(a.map, a.level, a.view, now, 1) && spanHolds(a.map, a.top, a.view, now, a.top === a.level ? 1 : 0)) return;
      setPanned({ of: a.laidKey, box: now });
    });
  }, [watch]);
  const wanted: Want[] = useMemo(() => {
    const list = [...tilesIn(map, top, view, top === level ? 1 : 0)];
    if (level < top) list.push(...tilesIn(map, level, view, 1));
    return list.map((t) => ({ t, key: tileKey(map, board, scene.id, t, tileSig(scene.squares, t.box)) }));
  }, [map, top, level, view, scene, board]);
  // Drawn again after `ms`: a tile asked later (paced, missed, failed).
  const retick = (ms: number): void => {
    window.clearTimeout(later.current);
    later.current = window.setTimeout(() => mounted.current && setTick((n) => n + 1), Math.max(250, ms));
  };
  useEffect(() => {
    if (!ft || map.state !== "ready") return;
    const now = Date.now();
    const waiting = wanted.filter((w) => heldTile(w.key) === undefined && !asking.current.has(w.key));
    // A tile missed or answered "later" waits its turn (I1 of 2026-11-22:
    // a "later" tile was asked again at once, as fast as the server answered).
    const need = waiting.filter((w) => tileWait(w.key, now) === 0);
    // A tile not due yet: looked at again when it is.
    const soonest = Math.min(...waiting.map((w) => tileWait(w.key, now)).filter((ms) => ms > 0));
    if (Number.isFinite(soonest)) retick(soonest);
    if (need.length === 0) return;
    for (let i = 0; i < need.length; i += 32) {
      const part = need.slice(i, i + 32);
      for (const w of part) asking.current.add(w.key);
      const at: FogTileAt[] = part.map((w) => ({ level: w.t.level, x: w.t.x, y: w.t.y }));
      // An answer that never comes (a connection dropped on the way) frees
      // its tiles to be asked again (I2 of 2026-11-21).
      // Its timer ends with the race (Fable 2026-11-22 ui M11: one 20 s
      // timer a batch, never cleared).
      let waitTimer = 0;
      const timeout = new Promise<never>((_, reject) => {
        waitTimer = window.setTimeout(() => reject(new Error("no answer")), TILES_WAIT_MOST);
      });
      void Promise.race([ft.tiles(scene.id, at), timeout])
        .finally(() => window.clearTimeout(waitTimer))
        .then(
        (got) => {
          openStep(`tiles:${scene.id}`);
          let again = false;
          let missedOne = false;
          for (const w of part) {
            asking.current.delete(w.key);
            const g = got.find((x) => x.level === w.t.level && x.x === w.t.x && x.y === w.t.y);
            if (g?.later) {
              laterTile(w.key);
              again = true;
            } else if (g?.data) {
              servedTile(w.key);
              keepTile(w.key, `data:image/webp;base64,${g.data}`);
            } else if (tileCovered(scene.squares, w.t.box)) {
              // Wholly under the fog this window was served: kept as none,
              // asked again only when its squares change.
              keepTile(w.key, "");
            } else {
              // Not served though some of it is open here: the server a
              // moment behind (a move, a reveal, a call landing). Asked
              // again, later each time (fogTiles.ts `missTile`).
              missTile(w.key);
              missedOne = true;
            }
          }
          if (!mounted.current) return;
          setTick((n) => n + 1);
          if (again) retick(1000);
          else if (missedOne) retick(1000);
        },
        () => {
          for (const w of part) asking.current.delete(w.key);
          retick(2000);
        },
      );
    }
  }, [ft, map.state, wanted, scene.id, tick]);
  useEffect(() => () => window.clearTimeout(later.current), []);
  // Whether the coarse level of the view is all here (drawn, or known to be
  // not served): Play shows a scene it arrived at only then (a teleport's
  // frame, the UX review of 2026-11-19, I5).
  const coarse = map.state === "ready" && wanted.every((w) => w.t.level !== top || heldTile(w.key) !== undefined || wasMissed(w.key));
  useEffect(() => onReady?.(coarse), [coarse, onReady]);
  if (map.state !== "ready") {
    drawRef.current = null;
    return null;
  }
  // No tile drawn yet and some still to come: said, never blank paper (UX 2
  // of 2026-11-21).
  const loadingNow = loading !== undefined && !wanted.some((w) => !!heldTile(w.key)) && wanted.some((w) => heldTile(w.key) === undefined);
  const pct = (n: number, of: number): string => `${(n / of) * 100}%`;
  // A drawn scene's tiles are its drawing cut in light colours: drawn in the
  // board's theme as Excalidraw draws the drawing itself (its dark filter).
  const themed = map.drawn === true && host.dark();
  // Each place's tile as last drawn: kept while the tile of its new squares
  // is on its way (the maintainer's phone test of 2026-11-22: each move
  // took the tiles whose squares changed off until the server sent them
  // again, and the paper flashed). Only the same picture's tile at the same
  // place, served to her before; what is covered now is under her fog.
  const base = `${map.picture}|${board}|${scene.id}|`;
  const urlOf = (t: TileOnBoard, key: string): string | undefined => {
    const at = `${t.level}/${t.x}/${t.y}`;
    const url = heldTile(key);
    if (url !== undefined) {
      lastTile.current.set(at, { base, url });
      return url;
    }
    const was = lastTile.current.get(at);
    return was?.base === base ? was.url : undefined;
  };
  // On the table's canvas (not a drawing in the dark theme, whose filter
  // the canvas cannot take everywhere): the tiles drawn where the camera of
  // the frame puts them, the coarse level beneath, the view's over it. A
  // tile asked for or still being read is drawn as it last was, and what
  // that one leaves bare — squares seen only now — is the fog's dark until
  // it comes, never the board's paper (2026-12-22). A drawn scene's paper is
  // its floor: nothing is painted under it.
  const onCanvas = canvas !== undefined && !themed;
  const bare = new Map<string, ReturnType<typeof bareRuns>>();
  drawRef.current = onCanvas
    ? (ctx, v, dpr) => {
        const k = v.zoom * dpr;
        // Edges on the device's pixels: two tiles side by side share one.
        const px = (b: TileOnBoard["box"]): [number, number, number, number] => {
          const x0 = Math.round((b.x + v.scrollX) * k);
          const y0 = Math.round((b.y + v.scrollY) * k);
          return [x0, y0, Math.round((b.x + b.w + v.scrollX) * k) - x0, Math.round((b.y + b.h + v.scrollY) * k) - y0];
        };
        const now: { t: TileOnBoard; url: string | undefined; img: HTMLImageElement | null; r: [number, number, number, number] }[] = [];
        for (const { t, key } of wanted) {
          const r = px(t.box);
          if (r[0] + r[2] <= 0 || r[1] + r[3] <= 0 || r[0] >= v.width * dpr || r[1] >= v.height * dpr) continue;
          const url = heldTile(key);
          now.push({ t, url, r, img: url ? tileImg(url, () => canvas.paint()) : null });
        }
        // The coarse level only where the zoom's own tile is not here: a
        // tile is transparent where nothing is drawn, and the coarse one
        // stretched beneath showed through it, a smudge along every line
        // (2026-12-22). With all of the view's here it is not drawn at all.
        const over = level < top ? now.filter((n) => n.t.level !== top) : [];
        const done = over.filter((n) => n.url === "" || n.img !== null);
        const seen = [-v.scrollX, -v.scrollY, -v.scrollX + v.width / v.zoom, -v.scrollY + v.height / v.zoom] as const;
        const none = over.length > 0 && done.length === over.length && spanHolds(map, level, view, seen, 1);
        const holed = !none && done.length > 0;
        if (holed) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, v.width * dpr, v.height * dpr);
          for (const n of done) ctx.rect(...n.r);
          ctx.clip("evenodd");
        }
        let under = holed;
        for (const { t, url, r, img: held } of now) {
          // The coarse level comes first: past it, nothing is left out.
          if (under && t.level !== top) {
            ctx.restore();
            under = false;
          }
          const at = `${t.level}/${t.x}/${t.y}`;
          // Not served: wholly under her fog.
          if (url === "") continue;
          let img = held;
          if (url && img) painted.current.set(at, { base, url, squares: scene.squares });
          if (none && t.level === top) continue;
          if (!img) {
            const last = painted.current.get(at);
            const was = last?.base === base ? last : undefined;
            img = was ? tileImg(was.url, () => canvas.paint()) : null;
            if (t.level === top && map.drawn !== true) {
              const id = was && img ? at : `${at} whole`;
              let runs = bare.get(id);
              if (!runs) bare.set(id, (runs = bareRuns(was && img ? was.squares : null, scene.squares, t.box)));
              ctx.fillStyle = FOG;
              for (const b of runs) ctx.fillRect(...px(b));
            }
          }
          if (img) ctx.drawImage(img, ...r);
          // The grid's automatic colour follows what the map is (tileTone.ts).
          if (url && img && map.drawn !== true && hearTile(toneKey(host.path(), scene.id, map.picture), url, img)) queueMicrotask(() => canvas.paint());
        }
        if (under) ctx.restore();
      }
    : null;
  if (onCanvas) {
    canvas.paint();
    // How many tiles of the view's levels it has to draw (for a test).
    const held = wanted.filter((w) => urlOf(w.t, w.key)).length;
    return (
      <div className="board-fog-map" role="img" aria-label={label} data-testid="board-fog-map" data-scene={scene.id} data-level={level} data-drawn={map.drawn === true ? "1" : undefined} data-canvas="1" data-tiles={held}>
        {loadingNow && (
          <p className="board-map-note board-map-loading" role="status" data-testid="board-fog-map-loading">
            {loading}
          </p>
        )}
      </div>
    );
  }
  // As on the canvas: the coarse level only where the zoom's own is not here.
  const here = (key: string): boolean => {
    const url = heldTile(key);
    return url === "" || (url !== undefined && tileImg(url, () => mounted.current && setTick((n) => n + 1)) !== null);
  };
  const over = level < top ? wanted.filter((w) => w.t.level !== top && here(w.key)).map((w) => w.t.box) : [];
  return (
    <div className={themed ? "board-fog-map is-drawn-dark" : "board-fog-map"} role="img" aria-label={label} data-testid="board-fog-map" data-scene={scene.id} data-level={level} data-drawn={map.drawn === true ? "1" : undefined}>
      {loadingNow && (
        <p className="board-map-note board-map-loading" role="status" data-testid="board-fog-map-loading">
          {loading}
        </p>
      )}
      {wanted.map(({ t, key }) => {
        const url = urlOf(t, key);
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
            style={{ left: pct(t.box.x - map.x, map.w), top: pct(t.box.y - map.y, map.h), width: pct(t.box.w, map.w), height: pct(t.box.h, map.h), ...(t.level === top && over.length > 0 ? { clipPath: lessHoles(t.box, over) } : {}) }}
          />
        );
      })}
    </div>
  );
}

/** A scene as the game master's window holds it, for the upload: its map
 *  picture (the players' picture when it names one), and `why`, what may
 *  change whether its players need tiles (its painted fog, its vision, a
 *  players' picture) — only a reason to ask the server again, never the
 *  answer. */
export type UploadScene = {
  id: string;
  name: string;
  picture: string | null;
  why: string;
  /** A drawn scene's drawing made one picture (`drawnMap.ts`): cut in
   *  place of a picture, by the stamp the server gives (never the
   *  window's own). */
  drawing?: (() => Promise<HTMLCanvasElement | null>) | undefined;
  /** Its map card is turned or flipped (`mapTurned`): the server serves
   *  its players no tile while something is covered, so nothing is cut;
   *  said. */
  turned?: boolean | undefined;
  /** Its map card carries a crop (`mapCropped`): the server names the part
   *  to cut; one that names none is older, and is given nothing. */
  cropped?: boolean | undefined;
};

/** How long a change of this window waits for its room's answer before the
 *  server is asked about it anyway. */
const SETTLE_MOST = 10_000;
/** How long a map that could not be cut is left alone while nothing of it
 *  changes. */
const FAILED_AGAIN = 60_000;

/** The game master's device makes the tiles the players need (ADR 0121
 *  item 9, Q6 (b2)). Whether a scene's players need them is the server's
 *  answer alone (`table_fog_tiles`' `needed`: some square covered to a
 *  player — painted fog, or a scene with vision, which starts covered out
 *  of sight even never painted — or a players' picture), asked for every
 *  scene with a picture: the window never guesses it from what it drew.
 *  When the server lacks them, the picture is cut here and uploaded, one
 *  scene at a time. A change while it works is not lost: it looks again
 *  once done. What it says, for the status line (`said`), and in a few
 *  words for the fog's bar (`short`). */
export function useFogUpload(host: BoardHost, scenes: readonly UploadScene[], gm: boolean, fs: FogStrings): { said: string; short: string } {
  const [told, setTold] = useState({ said: "", short: "" });
  const ft = host.fogTiles;
  // A player lacks a map of this board (the server says so): looked at again
  // whatever this window thinks changed.
  const [lacked, setLacked] = useState(0);
  useEffect(() => (ft && gm ? ft.heard?.(() => setLacked((n) => n + 1)) : undefined), [ft, gm]);
  const key = scenes.map((s) => `${s.id}:${s.picture ?? (s.drawing ? "drawn" : "")}:${s.why}`).join("|");
  const now = useRef({ host, scenes, fs });
  now.current = { host, scenes, fs };
  const run = useRef({ busy: false, again: false, gone: false, told: new Map<string, string>(), failed: new Map<string, { what: string; at: number }>() });
  useEffect(() => {
    const r = run.current;
    r.gone = false;
    return () => {
      r.gone = true;
    };
  }, []);
  useEffect(() => {
    const r = run.current;
    if (!ft || !gm) return;
    if (r.busy) {
      r.again = true;
      return;
    }
    r.busy = true;
    const say = (said: string, short: string): void => {
      if (!r.gone) setTold({ said, short });
    };
    const once = async (): Promise<void> => {
      // The board's tiles as they are now (it may have been named anew).
      const ft = now.current.host.fogTiles;
      if (!ft) return;
      // The table is known once the folder's state has come.
      for (let i = 0; i < 30 && !ft.there() && !r.gone; i++) await new Promise((res) => window.setTimeout(res, 1000));
      if (!ft.there()) return;
      // The change that brought us here is this window's own, a moment ago:
      // in the room first, or the server answers of the board before it —
      // that nobody needs a tile — and nothing here changes again to ask
      // (2026-12-22: vision turned on, and the players' scene stayed covered).
      await Promise.race([now.current.host.room?.settled?.(), new Promise((res) => window.setTimeout(res, SETTLE_MOST))]);
      for (const s of now.current.scenes.filter((x) => x.picture || x.drawing)) {
        if (r.gone) return;
        const words = now.current.fs;
        let hash = "";
        // The picture's size once read (before its first part is sent).
        const size = { w: 0, h: 0 };
        try {
          let st = await ft.state(s.id);
          hash = st.hash;
          // Turned under fog (or cropped and turned): no tile is served of
          // it (the server fails closed), so none is cut; the bar says why,
          // the status line once. A cropped card on a server too old to
          // serve its crop: nothing cut either (it would take the whole
          // picture's tiles).
          const plan = cutPlan(st, s);
          if (plan === "turned" || plan === "old-server") {
            const said = plan === "turned" ? words.turned(s.name) : words.croppedOld(s.name);
            say(said, plan === "turned" ? words.turnedShort : words.croppedOldShort);
            if (r.told.get(s.id) !== plan) now.current.host.status(said);
            r.told.set(s.id, plan);
            continue;
          }
          if (r.told.delete(s.id)) say("", "");
          if (plan !== "cut") continue;
          // It failed a moment ago, and the players ask every few seconds:
          // not cut again, nor said again, for each of them.
          const fell = r.failed.get(s.id);
          if (fell && fell.what === `${st.hash} ${s.why}` && Date.now() - fell.at < FAILED_AGAIN) continue;
          // A picture refused for its size: said again, never downloaded
          // and decoded again after each stroke (review 2026-12-06).
          const big = tooLargeOf(st.hash);
          if (big) {
            say(refusedWords(words, s.name, big), words.tooLargeShort);
            continue;
          }
          // A video map (item 9, "As built (a video map)"): its players are
          // served its poster's tiles, a still frame this window makes once,
          // beside the video, before it is cut as any picture.
          if (!s.drawing && s.picture && isVideoFile(s.picture) && isPoster(st.picture) && !now.current.host.exists(st.picture)) {
            const vp = now.current.host.videoPoster;
            const bytes = vp ? await posterBytes(now.current.host.fileSrc(s.picture)) : null;
            if (!vp || !bytes || !(await vp(s.picture, bytes))) throw new Error("the video's still frame could not be made");
            st = await ft.state(s.id);
            if (!st.needed || st.ready || st.hash === "") continue;
            hash = st.hash;
          }
          // A drawn scene's drawing, made one picture here; else the
          // picture the server names.
          if (!s.drawing && !st.picture) continue;
          const t0 = performance.now();
          const blob = s.drawing ? await s.drawing() : await pictureBlob(now.current.host.fileSrc(st.picture));
          // The drawing rendered, or the picture downloaded (a test's measure).
          const source = performance.now() - t0;
          if (!blob) throw new Error("the picture could not be read");
          let last = st;
          let upload = 0;
          const cut = await cutPicture(
            blob,
            !s.drawing && isPainted(st.picture),
            async (tiles, done, total) => {
              const t = performance.now();
              last = await ft.put(s.id, { hash: st.hash, width: size.w, height: size.h, tiles, last: done === total, crop: st.crop ?? null });
              upload += performance.now() - t;
              say(words.preparing(s.name, done, total), words.preparingShort(done, total));
            },
            (w, h) => {
              size.w = w;
              size.h = h;
            },
            undefined,
            // A cropped card: only its part is cut (the server names it).
            s.drawing ? null : (st.crop ?? null),
          );
          // Where the time went, for a test that asks (`__VERSO_TEST__`).
          const test = (window as unknown as { __VERSO_TEST__?: { fogCuts?: unknown[] } }).__VERSO_TEST__;
          if (test) (test.fogCuts ??= []).push({ ...cut.times, upload, source, scene: s.id, at: performance.now() });
          const said = last.ready ? words.prepared(s.name) : words.prepareFailed(s.name, "");
          say(said, last.ready ? words.preparedShort : words.failedShort);
          // Ready: after a line being read (the scene just made, heldLine.ts);
          // a failure at once.
          const status = now.current.host.status;
          if (r.gone) {
            // Nothing to say: the board went.
          } else if (last.ready) sayAfterHeld(status, () => document.getElementById("status")?.textContent ?? "", said);
          else status(said);
        } catch (e) {
          if (r.gone) return;
          // The board itself went from its name — renamed or deleted, here
          // or in another window: nothing to prepare, and nothing went wrong.
          if (!ft.there()) {
            r.again = true;
            return;
          }
          // Or the scene went — a copy taken back by ⌘Z, cut, deleted: the
          // same, and its line goes. Kept as a failure, the scene put back
          // by ⇧⌘Z stayed covered for a minute (the play test of 2026-12-22).
          if (!now.current.scenes.some((x) => x.id === s.id)) {
            say("", "");
            continue;
          }
          // Or the scene's picture is not there: the other scenes' are.
          if ((e as { kind?: unknown } | null)?.kind === "not_found") continue;
          // The drawing changed while it was cut: its newer signature asks
          // again, so nothing went wrong to say.
          if (s.drawing && /drawing changed/.test(String((e as { message?: unknown } | null)?.message ?? e))) continue;
          // Too large: the true reason, the picture's size, kept so it is
          // not decoded again (a drawing is made within the side). For this
          // device, or for the server: one older than this window refuses
          // a picture past its own side (8,192 before 2026-12-06), and says
          // the side it takes.
          // Its tiles past the bytes the server keeps for its size (a PNG's
          // are lossless): refused for good too, said so.
          const why = e instanceof PictureTooLarge ? "" : String((e as { message?: unknown } | null)?.message ?? e);
          const server = serverSideMost(why);
          const mb = serverBytesMost(why);
          const big = e instanceof PictureTooLarge ? e : server !== null && size.w > 0 ? new PictureTooLarge(size.w, size.h, server) : mb !== null && size.w > 0 ? new PictureTooLarge(size.w, size.h, server ?? 0, mb) : null;
          if (big) {
            if (!s.drawing) keepTooLarge(hash, big);
            const said = refusedWords(words, s.name, big);
            say(said, words.tooLargeShort);
            now.current.host.status(said);
            continue;
          }
          const what = `${hash} ${s.why}`;
          const before = r.failed.get(s.id);
          r.failed.set(s.id, { what, at: Date.now() });
          if (before?.what === what && Date.now() - before.at < FAILED_AGAIN) continue;
          // The server's own words stay in the log, never on the screen.
          console.warn("fog tiles", e);
          const said = words.prepareFailed(s.name, words.prepareWhy);
          say(said, words.failedShort);
          now.current.host.status(said);
        }
      }
    };
    void (async () => {
      do {
        r.again = false;
        await once();
      } while (r.again && !r.gone);
    })().finally(() => {
      r.busy = false;
    });
    // The scenes' pictures and what may make their players need tiles say
    // when to ask again.
  }, [ft, gm, key, lacked]);
  return told;
}
