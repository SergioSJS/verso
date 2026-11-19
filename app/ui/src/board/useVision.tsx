// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision on the board (ADR 0121 item 10, step T12). Sight is the
// server's, worked out per viewer; this window draws what it was served
// and offers the game master his acts:
//
// - to a player, her scene's ghosts (last-seen places with their frozen
//   public face), faded with a "last seen" mark, never picked or moved; the
//   squares themselves are the fog's (`useFog.tsx`: explored ones dimmed
//   and hatched); her text equivalent made only of what was served (item
//   16); and, in a scene whose sight follows the drag, her drag's places
//   told to the server at most 5 a second, the end at the drop;
// - to the game master, the players' sight outlined — smooth, along the
//   line of sight (decided 2026-11-18; `sightShape.ts` from the walls and
//   tokens this window holds, the served squares saying whose); a token clicked shows
//   only that token's sight as its player is served it, with its ghosts (a
//   docked bar: "Seeing as …", each ghost removable, "See all"; Esc or a
//   click on the ground goes back) — a view only, asked again a moment
//   after the room changes; and "Reset fog", "Forget explored" and the
//   players' sight shown or hidden in the fog bar's ⋯.
//
// Only at a table on a server: elsewhere there is no one to see.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type CSSProperties, type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { EditBar, type MoreItem } from "./editBar";
import { bitsOf, fogOf } from "./fog";
import { type CanvasNode, type El, nodeData } from "./model";
import { type Box, type Scene } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { initials, labelsOf, shownName, tokenNote, tokenOf } from "./token";
import { BoardIcon } from "./tools";
import { type BoardHost } from "./types";
import type { TableSight } from "../bindings";
import type { FogExtra } from "./useFog";
import { partyOf, sceneTokens, soloElements } from "./solo";
import { type Rect, type SightToken, edgeShapesOf, outlineOf } from "./sightShape";
import { type Ghost, Pace, ghostsOf, viewGhosts, viewWhy, visionOf } from "./vision";
import { type ShapeSet, drawMask, outlineImage, shapesPainter, viewerImage } from "./visionDraw";
import { whoOf } from "./visionWho";
import { type Sees } from "./seeingAs";
import { type VisionStrings, visionStrings } from "./visionStrings";

/** An eye: the token view's icon. */
export const EYE = "M1.5 8c1.6-3 4-4.5 6.5-4.5s4.9 1.5 6.5 4.5c-1.6 3-4 4.5-6.5 4.5S3.1 11 1.5 8M8 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4";
/** A clock: the "last seen" mark. */
const CLOCK = "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M8 5v3.2l2.2 1.4";

export type VisionScene = { id: string; name: string; box: Box; scene: Scene };

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  scenes: readonly VisionScene[];
  selected: El | undefined;
  data: CanvasNode | null | undefined;
  /** The walls or the fog are being edited: a click is theirs. */
  editing: boolean;
  ready: boolean;
  paint: () => void;
  /** The doors' play state: sight follows a toggle. */
  doors: unknown;
};

export type Vision_ = {
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  layer: JSX.Element | null;
  /** What a screen reader is told of sight. */
  said: string;
  /** The fog bar's ⋯ items and question (reset, forget, the players' sight). */
  extra: FogExtra;
  /** The token view's chip ("Vendo como Bia · Ver tudo"), for Jogar. */
  chip: JSX.Element | null;
  /** A token view is shown (Jogar then draws no painted veil under it). */
  viewing: boolean;
  /** The players' sight outlined, on or off (the game master's). */
  sightToggle: { label: string; title: string; on: boolean; run: () => void } | null;
  /** A token clicked again (Jogar): its view comes back after "Ver tudo". */
  again: () => void;
  /** What the token view shows: Jogar draws only the tokens it sees. */
  sees: Sees | null;
  /** The players' sight outlined (no token view): the board draws it over
   *  the walls' lines, where its edge mostly runs (the UX review of
   *  2026-11-19, I7: under them the edge was lost and the switch looked
   *  dead); a token view's mask stays under them. */
  over: () => boolean;
};

type Picture = { box: Box; cols: number; rows: number; step: number; image: CanvasImageSource };
const NO_SHAPES: ShapeSet[] = [];
type Placed = Ghost & { at: Box };

const centreIn = (e: { x: number; y: number; width: number; height: number }, b: Box): boolean => {
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return cx >= b.x && cy >= b.y && cx <= b.x + b.width && cy <= b.y + b.height;
};

const rectOf = (e: { x: number; y: number; width: number; height: number }): Rect => [Math.min(e.x, e.x + e.width), Math.min(e.y, e.y + e.height), Math.max(e.x, e.x + e.width), Math.max(e.y, e.y + e.height)];

/** The doors of a scene as played (the table's, `useWalls`' map): wall id → open. */
function openDoors(doors: unknown, scene: string): Map<string, boolean> {
  const out = new Map<string, boolean>();
  if (doors instanceof Map)
    for (const d of doors.values() as Iterable<unknown>)
      if (typeof d === "object" && d !== null && (d as { scene?: unknown }).scene === scene) out.set(String((d as { wall?: unknown }).wall), (d as { open?: unknown }).open === true);
  return out;
}

/** The tokens whose sight the players' outline of scene `s` may be made of:
 *  those whose centre lies in it and in no smaller scene with vision (the
 *  core's rule); at a table not those no player sees through (`who: "gm"`),
 *  in solo play the party's only (whose sight the host outlines). */
function outlineTokens(els: readonly El[], s: VisionScene, seeing: readonly VisionScene[], solo: boolean): SightToken[] {
  const area = (b: Box): number => b.width * b.height;
  const home = (e: El): boolean => !seeing.some((o) => o.id !== s.id && area(o.box) < area(s.box) && centreIn(e, o.box));
  let list = sceneTokens(els, s.box).filter((t) => home(t.el));
  if (solo) {
    const party = new Set(partyOf(list));
    list = list.filter((t) => party.has(t.el.id));
  } else list = list.filter((t) => whoOf(t.token).kind !== "gm");
  return list.map((t) => ({ id: t.el.id, rect: rectOf(t.el), has: "vision" in t.token.rest, vision: t.token.rest["vision"] }));
}

export function useVision({ api, host, writable, scenes, selected, data, editing, ready, paint, doors }: Deps): Vision_ {
  const vs = useMemo(() => visionStrings(host.lang), [host.lang]);
  const sight = host.sight;
  const gm = writable && host.tokens?.master() === true;
  const there = sight?.there() ?? false;
  // Solo play (2026-11-18): a folder of this computer at no table; the host
  // works out the sight, and its owner is the game master and the party.
  const solo = !there && gm && host.solo?.there() === true;
  const runs = gm && ((there && (sight?.runs() ?? false)) || solo);
  const master = gm && ((there && (sight?.master() ?? false)) || solo);
  const sceneEls = (): El[] => (api.current?.getSceneElements() ?? []) as unknown as El[];
  /** A token's view (or, with none, the players' / the party's sight) of a
   *  scene: the server's at a table, the host's in solo play. */
  const look = async (s: VisionScene, token: string | null): Promise<Pick<TableSight, "cols" | "rows" | "step" | "covered" | "sight" | "ghosts"> | null> => {
    if (there && sight) return sight.view(s.id, token);
    if (solo && host.solo) return host.solo.sight(s.id, soloElements(sceneEls(), s.id, s.box), token, false);
    return null;
  };
  // In solo play the views follow the tokens as they move (a server's
  // room tells its own changes through `scenes`).
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    const a = api.current;
    if (!ready || !a || !solo) return;
    let was = "";
    return a.onChange((els) => {
      let sig = "";
      for (const e of els) if (!e.isDeleted && e.type === "embeddable" && tokenOf(nodeData(e as unknown as El))) sig += `${e.id}:${Math.round(e.x)},${Math.round(e.y)};`;
      if (sig !== was) {
        was = sig;
        setMoved((n) => n + 1);
      }
    });
  }, [ready, api, solo]);
  const seeing = useMemo(() => scenes.filter((s) => visionOf(s.scene.rest) !== null), [scenes]);
  const [told, setTold] = useState("");
  const [tick, setTick] = useState(0);
  const say = (words: string): void => {
    setTold(words);
    host.status(words);
  };

  /** The true sight of some tokens of a scene, swept here (its walls, its
   *  doors as played), for the edge of a view: those whose squares lie in
   *  the answer's `bits`. */
  const shapesFor = (s: VisionScene, r: { cols: number; rows: number; step?: number | null }, bits: Uint8Array, only: readonly string[]): ReturnType<typeof edgeShapesOf> | null => {
    const els = sceneEls();
    const el = els.find((e) => e.id === s.id && !e.isDeleted);
    if (!el) return null;
    const rect = rectOf(el);
    const tokens = sceneTokens(els, s.box)
      .filter((t) => only.includes(t.el.id))
      .map((t) => ({ id: t.el.id, rect: rectOf(t.el), has: "vision" in t.token.rest, vision: t.token.rest["vision"] }));
    return edgeShapesOf({ rect, origin: [el.x, el.y], scene: (nodeData(el)?.["verso"] as Record<string, unknown> | undefined)?.["scene"], open: openDoors(doors, s.id), tokens, sight: bits, raster: { x: rect[0], y: rect[1], step: r.step ?? 8, cols: r.cols, rows: r.rows } });
  };

  // The game master's token view: the selected token, in a scene with vision.
  // A token he has just put on the board (a note dropped, its card made a
  // token) is selected by the board, but never takes his view: the view he
  // had stays (2026-11-18), until he picks a token himself.
  const picked = selected && data && tokenOf(data) ? selected : undefined;
  const [fresh, setFresh] = useState<{ id: string; keep: string | null } | null>(null);
  const viewingNow = useRef<string | null>(null);
  useEffect(() => {
    const a = api.current;
    if (!ready || !a || !runs) return;
    let prev: readonly { id: string }[] = a.getSceneElements();
    let last: string | null = null;
    return a.onChange((els, st) => {
      const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      const one = ids.length === 1 ? ids[0]! : null;
      if (one !== last) {
        // Only when the selection changes: one look at the elements before.
        if (one !== null && !prev.some((e) => e.id === one)) setFresh({ id: one, keep: viewingNow.current });
        else setFresh(null);
        last = one;
      }
      prev = els;
    });
  }, [ready, api, runs]);
  const held = fresh && picked?.id === fresh.id ? fresh.keep : undefined;
  const heldEl = held ? (sceneEls().find((e) => e.id === held && !e.isDeleted) ?? undefined) : undefined;
  const heldData = heldEl ? nodeData(heldEl) : null;
  const tok = held === undefined ? picked : heldEl && heldData && tokenOf(heldData) ? heldEl : undefined;
  const tokData = held === undefined ? data : heldData;
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    if (!tok) setDismissed(null);
  }, [tok?.id]);
  const inScene = tok ? seeing.find((s) => centreIn(tok, s.box)) : undefined;
  const viewing = runs && !editing && tok && inScene && dismissed !== tok.id ? { token: tok.id, scene: inScene } : null;
  viewingNow.current = viewing?.token ?? null;
  const name = tok && tokData ? (labelsOf((api.current?.getSceneElements() ?? []) as unknown as El[]).own.get(tok.id) || shownName(tokData) || vs.noName) : "";
  const [view, setView] = useState<{ token: string; scene: string; pic: Picture | null; ghosts: Ghost[]; why: "blind" | null; sees: Sees | null } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const viewKey = viewing ? `${viewing.token}\n${viewing.scene.id}` : "";
  useEffect(() => {
    if (!viewing || (!sight && !solo)) {
      if (viewRef.current) setTold(vs.viewEnded);
      setView(null);
      return;
    }
    let gone = false;
    const { token, scene } = viewing;
    const ask = async (): Promise<void> => {
      const r = await look(scene, token);
      if (gone) return;
      const sq = r && r.sight ? await bitsOf(r.sight, r.cols * r.rows) : null;
      if (gone) return;
      // The edge along the true sight: this window holds the walls, and
      // sweeps the token's sight as the core does (sightEdge.ts).
      const got = r ? await viewerImage(r.cols, r.rows, r.covered, r.sight || null, true, sq ? shapesFor(scene, r, sq, [token]) : null) : null;
      if (gone) return;
      const ghosts = r ? viewGhosts(r.ghosts) : [];
      const first = viewRef.current?.token !== token;
      // Why the view may show nothing: no sight (his painted fog never hides it).
      const why = r && got ? viewWhy(sq) : null;
      const sees: Sees | null = r && got ? { token, scene: scene.id, box: scene.box, cols: r.cols, rows: r.rows, step: r.step ?? 8, bits: sq } : null;
      setView({ token, scene: scene.id, pic: r && got ? { box: scene.box, cols: r.cols, rows: r.rows, step: r.step ?? 8, image: got.image } : null, ghosts, why, sees });
      if (!r) setTold(vs.failed);
      else if (first) setTold(vs.viewSaid(name, ghosts.length));
    };
    // A new token at once; the room's changes a moment after they stop (in
    // solo play the host answers at once: a step's sight lands with the
    // token, `visionDraw.ts`'s fade).
    const t = window.setTimeout(() => void ask(), viewRef.current?.token === token ? (solo ? 30 : 300) : 0);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [viewKey, scenes, doors, tick, moved]);
  useEffect(() => {
    if (!viewing) return;
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setDismissed(viewing.token);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [viewKey]);

  // The players' sight, outlined for the game master (every player's at once).
  // Smooth (decided 2026-11-18): each scene's shapes swept here from its
  // walls, doors and tokens, the served squares saying which tokens are the
  // players'; a served square no shape holds is drawn as a square. Made
  // again only when the room, the doors or the tokens change, a moment
  // after they stop; never per pointer move.
  const [outlined, setOutlined] = useState(true);
  const [outlines, setOutlines] = useState<{ pics: Picture[]; shapes: ShapeSet[] }>({ pics: [], shapes: [] });
  const outlineKey = runs && outlined ? seeing.map((s) => s.id).join("\n") : "";
  useEffect(() => {
    if (!outlineKey || (!sight && !solo)) {
      setOutlines((o) => (o.pics.length || o.shapes.length ? { pics: [], shapes: [] } : o));
      return;
    }
    let gone = false;
    const t = window.setTimeout(() => {
      void (async () => {
        const pics: Picture[] = [];
        const shapes: ShapeSet[] = [];
        for (const s of seeing) {
          const r = await look(s, null);
          const bits = r && r.sight ? await bitsOf(r.sight, r.cols * r.rows) : null;
          if (!r || !bits) continue;
          const els = sceneEls();
          const el = els.find((e) => e.id === s.id && !e.isDeleted);
          const step = r.step ?? 8;
          const made = el
            ? outlineOf({
                rect: rectOf(el),
                origin: [el.x, el.y],
                scene: (nodeData(el)?.["verso"] as Record<string, unknown> | undefined)?.["scene"],
                open: openDoors(doors, s.id),
                tokens: outlineTokens(els, s, seeing, solo),
                sight: bits,
                raster: { x: rectOf(el)[0], y: rectOf(el)[1], step, cols: r.cols, rows: r.rows },
              })
            : { regions: [], residual: bits };
          if (made.regions.length > 0) shapes.push({ box: s.box, regions: made.regions });
          const image = made.residual ? outlineImage(r.cols, r.rows, made.residual) : null;
          if (image) pics.push({ box: s.box, cols: r.cols, rows: r.rows, step, image });
        }
        if (!gone) setOutlines({ pics, shapes });
      })();
    }, 300);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [outlineKey, scenes, doors, tick, moved]);

  // A player's ghosts, from what she was served.
  const served = useMemo(
    () =>
      gm
        ? []
        : seeing.flatMap((s) => {
            const fog = s.scene.rest["fog"];
            return fogOf(fog) && visionOf(s.scene.rest)?.ghosts !== false ? [{ s, ghosts: ghostsOf(fog) }] : fogOf(fog) ? [{ s, ghosts: [] as Ghost[] }] : [];
          }),
    [seeing, gm],
  );
  const placed: Placed[] = view
    ? (() => {
        const s = scenes.find((x) => x.id === view.scene);
        return s ? view.ghosts.map((g) => ({ ...g, at: s.box })) : [];
      })()
    : served.flatMap(({ s, ghosts }) => ghosts.map((g) => ({ ...g, at: s.box })));

  // Her text equivalent: the tokens she was served in the scene, and the ghosts.
  const said = useMemo(() => {
    if (gm) return outlines.pics.length + outlines.shapes.length > 0 ? seeing.map((s) => vs.playersSight(s.name)).join(" ") : "";
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    const labels = labelsOf(els);
    return served
      .map(({ s, ghosts }) => {
        const names = els.flatMap((e) => {
          const n = nodeData(e);
          return n && tokenOf(n) && centreIn(e, s.box) ? [labels.own.get(e.id) || shownName(n) || vs.noName] : [];
        });
        return vs.inSight(s.name, names, ghosts.map((g) => g.name || vs.noName));
      })
      .join(" ");
  }, [gm, served, outlines, seeing, vs, api]);

  // A player's live drag on the board (a scene whose sight follows it).
  const liveScenes = useRef<readonly VisionScene[]>([]);
  liveScenes.current = seeing.filter((s) => visionOf(s.scene.rest)?.live === true);
  useEffect(() => {
    const a = api.current;
    if (!ready || !a || gm || !sight || !there) return;
    let pace: Pace | null = null;
    let id: string | null = null;
    const stop = (): void => {
      pace?.end();
      pace = null;
      id = null;
    };
    const off = a.onChange((els, st) => {
      if (!st.selectedElementsAreBeingDragged) return stop();
      const picked = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      const el = picked.length === 1 ? (els.find((e) => e.id === picked[0]) as unknown as El | undefined) : undefined;
      if (!el) return;
      if (id !== el.id) {
        stop();
        id = el.id;
        const node = nodeData(el);
        const note = node && tokenOf(node) ? tokenNote(node) : null;
        if (note && host.tokens?.movable?.(note) && liveScenes.current.some((s) => centreIn(el, s.box))) {
          const token = el.id;
          pace = new Pace((x, y, end) => sight.drag(token, x, y, end));
        }
      }
      pace?.feed(el.x, el.y);
    });
    const offUp = a.onPointerUp(() => stop());
    return () => {
      off();
      offUp();
      stop();
    };
  }, [ready, api, host, gm, sight, there]);

  // Reset fog and forget explored (the game master's), asked first.
  const [asking, setAsking] = useState<{ kind: "reset" | "forget"; scene: string; name: string } | null>(null);
  const clear = (q: { kind: "reset" | "forget"; scene: string; name: string }): void => {
    setAsking(null);
    const done =
      there && sight ? (q.kind === "reset" ? sight.reset(q.scene) : sight.forget(q.scene)) : solo && host.solo ? host.solo.clear(q.scene, { kind: q.kind }) : null;
    if (!done) return;
    void done.then((n) => {
      // Jogar's Explorar asks again for what it draws.
      if (solo) setMoved((x) => x + 1);
      say(n === null ? vs.failed : q.kind === "reset" ? vs.resetDone(q.name) : vs.forgetDone(q.name));
      setTick((x) => x + 1);
    });
  };
  const extra: FogExtra = (id) => {
    const s = scenes.find((x) => x.id === id);
    const more: MoreItem[] = [];
    if (!s || !(there || solo) || !runs) return { more, ask: null };
    if (master) {
      more.push(
        { label: vs.reset, title: vs.resetTitle, run: () => setAsking({ kind: "reset", scene: s.id, name: s.name }), testId: "board-fog-reset" },
        { label: vs.forget, title: vs.forgetTitle, run: () => setAsking({ kind: "forget", scene: s.id, name: s.name }), testId: "board-fog-forget" },
      );
    }
    if (visionOf(s.scene.rest)) more.push({ label: outlined ? vs.hideSight : vs.showSight, run: () => setOutlined((o) => !o), testId: "board-fog-players-sight" });
    const q = asking;
    const ask = q ? (
      <div className="board-edit-hint board-edit-ask" role="alertdialog" aria-label={q.kind === "reset" ? vs.reset : vs.forget} data-testid="board-fog-clear-ask">
        <span className="board-edit-hint-text">{q.kind === "reset" ? vs.resetAsk(q.name) : vs.forgetAsk(q.name)}</span>
        <button type="button" className="board-edit-chip" onClick={() => clear(q)} data-testid="board-fog-clear-yes">
          {q.kind === "reset" ? vs.resetYes : vs.forgetYes}
        </button>
        <button type="button" className="board-edit-chip" onClick={() => setAsking(null)} data-testid="board-fog-clear-no">
          {vs.no}
        </button>
      </div>
    ) : null;
    return { more, ask };
  };

  const removeGhost = (g: Ghost): void => {
    if (!view) return;
    const who = g.name || vs.noName;
    const done = there && sight ? sight.ghostRemove(view.scene, g.id) : solo && host.solo ? host.solo.clear(view.scene, { kind: "ghost", token: g.id }).then((n) => n !== null) : null;
    if (!done) return;
    void done.then((ok) => {
      say(ok ? vs.ghostRemoved(who) : vs.failed);
      setTick((x) => x + 1);
    });
  };

  // Drawn: the token's view, or the players' sight; the ghosts placed.
  const ghostsBox = useRef<HTMLDivElement>(null);
  const pics = view?.pic ? [view.pic] : view ? [] : outlines.pics;
  const picsRef = useRef(pics);
  picsRef.current = pics;
  const shapes = view ? NO_SHAPES : outlines.shapes;
  const outlining = useRef(false);
  outlining.current = view === null;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const painter = useMemo(() => shapesPainter(), []);
  useEffect(() => paint(), [view, outlines, paint, placed.length]);
  const draw: Vision_["draw"] = (ctx, v, dpr) => {
    const z = v.zoom * dpr;
    if (v.width <= 0 || z <= 0) return;
    const sx = (x: number): number => (x + v.scrollX) * z;
    const sy = (y: number): number => (y + v.scrollY) * z;
    for (const p of picsRef.current) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx(p.box.x), sy(p.box.y), p.box.width * z, p.box.height * z);
      ctx.clip();
      drawMask(ctx, p.image, sx(p.box.x), sy(p.box.y), p.cols * p.step * z, p.rows * p.step * z, `vision:${p.box.x},${p.box.y}`);
      ctx.restore();
    }
    painter(ctx, shapesRef.current, v, dpr);
    for (const el of Array.from(ghostsBox.current?.children ?? []) as HTMLElement[]) {
      const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => Number(el.dataset[k]));
      el.style.transform = `translate(${Math.round((x! + v.scrollX) * v.zoom)}px, ${Math.round((y! + v.scrollY) * v.zoom)}px)`;
      el.style.width = `${Math.max(8, w! * v.zoom)}px`;
      el.style.height = `${Math.max(8, h! * v.zoom)}px`;
    }
  };

  const tap = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
  const bar =
    viewing && view ? (
      <div className="board-vision-view" data-testid="board-vision-view">
        <EditBar
          icon={EYE}
          title={vs.seeingAs(name)}
          who={name}
          count={vs.ghostCount(view.ghosts.length)}
          countTestId="board-vision-ghosts"
          more={null}
          doneLabel={vs.seeAll}
          doneTestId="board-vision-see-all"
          onDone={() => setDismissed(viewing.token)}
          hint={view.why === "blind" ? vs.blind(name) : tap ? vs.viewHintTap : vs.viewHint}
          chips={master ? view.ghosts.map((g) => ({ label: vs.removeGhost(g.name || vs.noName), run: () => removeGhost(g), testId: `board-vision-ghost-remove-${g.id}` })) : []}
        >
          {null}
        </EditBar>
      </div>
    ) : null;
  const layer =
    seeing.length > 0 || told ? (
      <>
        <div className="board-vision-ghosts" ref={ghostsBox} data-sight-shapes={outlines.shapes.reduce((n, x) => n + x.regions.length, 0)} data-sight-squares={outlines.pics.length}>
          {placed.map((g) => (
            <GhostMark key={`${g.at.x},${g.at.y}:${g.id}`} g={g} host={host} vs={vs} />
          ))}
        </div>
        <span className="sr-only" role="status" aria-live="polite" data-testid="board-vision-told">
          {told}
        </span>
        {bar}
      </>
    ) : null;
  // Jogar draws the same chip in its own layer (the board's is hidden there),
  // and the players' sight toggle sits on its bar.
  const sightToggle = runs && seeing.length > 0 ? { label: vs.sightToggle, title: vs.sightToggleTitle, on: outlined, run: () => setOutlined((o) => !o) } : null;
  const again = (): void => {
    setDismissed(null);
    setFresh(null);
  };
  // What the view shows, only while it is the token's shown now (a view of
  // another token or scene still on its way shows nothing of the tokens but
  // the token itself).
  const sees: Sees | null = viewing && view ? (view.token === viewing.token && view.scene === viewing.scene.id && view.sees ? view.sees : { token: viewing.token, scene: viewing.scene.id, box: viewing.scene.box, cols: 0, rows: 0, step: 0, bits: null }) : null;
  return { draw, layer, said, extra, chip: bar, viewing: viewing !== null && view !== null, sightToggle, again, sees, over: () => outlining.current };
}

/** A ghost: its frozen face faded, a clock for "last seen", the words in
 *  its name and tip; never picked, moved or given the pointer. */
export function GhostMark({ g, host, vs, style }: { g: Placed | Ghost; host: BoardHost; vs: VisionStrings; style?: CSSProperties }): JSX.Element {
  const [broken, setBroken] = useState(false);
  const words = vs.lastSeenOf(g.name || vs.noName);
  const at = "at" in g ? g.at : { x: 0, y: 0 };
  return (
    <div className="board-ghost" role="img" aria-label={words} title={words} data-testid="board-ghost" data-ghost={g.id} data-x={at.x + g.x} data-y={at.y + g.y} data-w={g.w} data-h={g.h} style={style}>
      <span className="board-ghost-face" aria-hidden="true">
        {g.image && !broken ? <img src={host.fileSrc(g.image)} alt="" draggable={false} decoding="async" onError={() => setBroken(true)} /> : <span className="board-ghost-initials">{initials(g.name || "?")}</span>}
      </span>
      <span className="board-ghost-mark" aria-hidden="true">
        <BoardIcon d={CLOCK} />
      </span>
      <span className="board-ghost-word" aria-hidden="true">
        {vs.lastSeen}
      </span>
    </div>
  );
}

/** A player's live drag in the play view: its places paced (5 a second),
 *  the end at the drop or a cancel; nothing outside a table or a scene
 *  whose sight follows the drag. */
export function useSightDrag(host: BoardHost, live: boolean): { feed: (token: string, x: number, y: number) => void; end: () => void } {
  const pace = useRef<{ token: string; pace: Pace } | null>(null);
  useEffect(() => () => pace.current?.pace.end(), []);
  return {
    feed: (token, x, y) => {
      const sight = host.sight;
      if (!live || !sight?.there()) return;
      if (pace.current?.token !== token) {
        pace.current?.pace.end();
        pace.current = { token, pace: new Pace((px, py, end) => sight.drag(token, px, py, end)) };
      }
      pace.current.pace.feed(x, y);
    },
    end: () => {
      pace.current?.pace.end();
      pace.current = null;
    },
  };
}
