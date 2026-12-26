// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision on the board (ADR 0121 item 10, step T12). Sight is the
// server's, worked out per viewer; this window draws what it was served
// and offers the game master his acts:
//
// - to a player, her scene's ghosts (last-seen places with their frozen
//   public face), faded with a "last seen" mark, never picked or moved; the
//   squares themselves are the fog's (`useFog.tsx`: explored ones an even
//   half shade); her text equivalent made only of what was served (item
//   16); and, in a scene whose sight follows the drag, her drag's places
//   told to the server at most 5 a second, the end at the drop;
// - to the game master, what the maintainer decided on 2026-11-19 ("eu
//   como mestre vejo tudo"): one switch, fog mode, and a token picked or
//   not —
//
//   |             | no token                  | a token picked              |
//   |-------------|---------------------------|-----------------------------|
//   | fog mode off| the whole map, no fog     | the map, a translucent shade|
//   |             |                           | outside what it sees        |
//   | fog mode on | the players' fog, as they | solid, as its player sees   |
//   |             | have it, translucent      | it (covered, explored dim)  |
//
//   The players' fog is every player's put together at a table (each
//   player's token asked, `table_sight_view`), the party's in solo play;
//   its sight's edge drawn smooth, along the line of sight (`sightShape.ts`
//   from the walls and tokens this window holds). A token's view is
//   asked again a moment after the room changes; Esc, a click on the
//   ground or "See all" goes back, and any table tool opened puts it away.
//   "Reset exploration" and "Forget explored" in the fog bar's ⋯.
//
// Only at a table on a server: elsewhere there is no one to see.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type CSSProperties, type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type MoreItem } from "./editBar";
import { DarkNotice, type DarkScene } from "./darkNotice";
import { bitsOf, fogOf } from "./fog";
import { type CanvasNode, type El, nodeData } from "./model";
import { type Box, type Scene } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { boardNumbering, initials, labelsOf, shownName, tokenNote, tokenOf } from "./token";
import { BoardIcon } from "./tools";
import { type BoardHost } from "./types";
import type { SightGlow, TableSight } from "../bindings";
import type { FogExtra } from "./useFog";
import type { GmVeil } from "./fogDraw";
import { FOGGED } from "./fog";
import { partyOf, sceneTokens, soloElements } from "./solo";
import { type Rect, type SightToken, edgeShapesOf, outlineOf } from "./sightShape";
import { onHand } from "./tokenHand";
import { type Ghost, CLEAR, COVERED, Pace, ghostsOf, layerOf, viewGhosts, viewWhy, visionOf } from "./vision";
import { type ShapeSet, answeredRound, drawMask, layerImage, shapesPainter, viewerImage } from "./visionDraw";
import { onCanvasesLost } from "./canvasLoss";
import type { Veil } from "./lightGlow";
import { REACH, SHADE } from "./softMask";
import { levelOf } from "./lights";
import { whoOf } from "./visionWho";
import { type Sees } from "./seeingAs";
import { type VisionStrings, visionStrings } from "./visionStrings";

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
  /** The fog bar's ⋯ items and question (reset exploration, forget explored). */
  extra: FogExtra;
  /** A token view is shown (Jogar then draws no painted veil under it). */
  viewing: boolean;
  /** Fog mode, on or off (the game master's switch; see the table above). */
  fogMode: { label: string; title: string; on: boolean; run: () => void } | null;
  /** A scene with vision's exploration begun again (the explored and the
   *  ghosts forgotten; what the tokens see now stays): told, and null when
   *  this window cannot (no table, no solo play). Asked first by the caller. */
  restart: ((scene: string) => void) | null;
  /** A token clicked again (Jogar): its view comes back after "Ver tudo". */
  again: () => void;
  /** What the token view shows: Jogar draws only the tokens it sees. */
  sees: Sees | null;
  /** The veil a token view in fog mode draws over its scene, as its player's
   *  own (the light's darkness is lifted by it, `lightGlow.ts`). */
  veilOf: (scene: string) => Veil | null;
  /** The players' fog (no token view): the board draws it over the walls'
   *  lines, where its sight's edge mostly runs (the UX review of
   *  2026-11-19, I7); a token view's mask stays under them. */
  over: () => boolean;
  /** How his painted fog is drawn (`fogDraw.ts`): as the players are
   *  served it in fog mode with no token view, else not at all; the scenes
   *  with vision, whose players' fog is drawn here. */
  veil: () => GmVeil;
};

type Picture = { box: Box; cols: number; rows: number; step: number; image: CanvasImageSource };
const NO_PICS: Picture[] = [];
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

/** How long after the last change of the board the sight is asked once
 *  more, its room having it by then (ms). */
const SETTLED_MS = 600;

/** How long to wait before asking again: nothing when the last ask is
 *  older than `ms` (one change lands at once), else `ms` (a stream of
 *  changes asked once they stop). */
function quietFor(last: { current: number }, ms: number): number {
  return performance.now() - last.current >= ms ? 0 : ms;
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
  const look = async (s: VisionScene, token: string | null): Promise<Pick<TableSight, "cols" | "rows" | "step" | "covered" | "sight" | "ghosts" | "glow"> | null> => {
    if (there && sight) {
      host.room?.push();
      return sight.view(s.id, token);
    }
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
  // At a table the server answers from the board its room holds, and a
  // change made here goes to the room a beat after it was made
  // (boardRoom.ts `PUSH_EVERY`): what was asked at once was answered from
  // the board before it (a torch given to the token he looks through left
  // his view blind until he picked it anew: the play test on an iPad,
  // 2026-12-23). So the change goes out just before the ask (`look`), and,
  // the two on ways of their own, it is asked once more when the board has
  // been still a moment.
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    if (!there || !runs) return;
    const t = window.setTimeout(() => setSettled((n) => n + 1), SETTLED_MS);
    return () => window.clearTimeout(t);
  }, [scenes, doors, there, runs]);
  // The canvases reset by the graphics process (canvasLoss.ts): the token
  // view's and the players' sight's pictures are blank, asked for again.
  useEffect(() => onCanvasesLost(() => setTick((x) => x + 1)), []);
  const say = (words: string): void => {
    setTold(words);
    host.status(words);
  };

  // "It sees nothing" stays on the status bar while it is so, and no longer.
  const blindSaid = useRef("");
  const unsayBlind = (): boolean => {
    if (blindSaid.current === "") return false;
    host.unsay?.(blindSaid.current);
    blindSaid.current = "";
    return true;
  };

  /** The smooth sight of `tokens` in scene `s` (its edge drawn as a line),
   *  and the same in the answer's squares (the mask's straight edge). */
  const sightOf = (s: VisionScene, r: { cols: number; rows: number; step?: number | null }, bits: Uint8Array, tokens: readonly SightToken[]): { line: ShapeSet | null; edge: ReturnType<typeof edgeShapesOf> | null } => {
    const els = sceneEls();
    const el = els.find((e) => e.id === s.id && !e.isDeleted);
    if (!el) return { line: null, edge: null };
    const rect = rectOf(el);
    const i = { rect, origin: [el.x, el.y] as [number, number], scene: (nodeData(el)?.["verso"] as Record<string, unknown> | undefined)?.["scene"], open: openDoors(doors, s.id), tokens, sight: bits, raster: { x: rect[0], y: rect[1], step: r.step ?? 8, cols: r.cols, rows: r.rows } };
    const regions = outlineOf(i).regions;
    return { line: regions.length > 0 ? { box: s.box, regions } : null, edge: edgeShapesOf(i) };
  };

  // Fog mode (the game master's switch, 2026-11-19): off by default.
  const [fogOn, setFogOn] = useState(false);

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
  // A click on the token whose view was put away (Esc, a tool opened) shows
  // it again: it stayed selected, so nothing else would (2026-12-22).
  useEffect(() => onHand(api, (n) => n.kind === "click" && setDismissed((d) => (d === n.id ? null : d))), [api]);
  const inScene = tok ? seeing.find((s) => centreIn(tok, s.box)) : undefined;
  const viewing = runs && !editing && tok && inScene && dismissed !== tok.id ? { token: tok.id, scene: inScene } : null;
  viewingNow.current = viewing?.token ?? null;
  const name = tok && tokData ? (labelsOf((api.current?.getSceneElements() ?? []) as unknown as El[], boardNumbering(host.path()), !!host.tokens && !host.tokens.master()).own.get(tok.id) || shownName(tokData) || vs.noName) : "";
  const [view, setView] = useState<{ token: string; scene: string; pic: Picture | null; line: ShapeSet | null; ghosts: Ghost[]; why: "blind" | null; sees: Sees | null } | null>(null);
  const viewRef = useRef(view);
  /** When the token's view and the players' fog were last asked. */
  const askedView = useRef(-Infinity);
  const askedPlayers = useRef(-Infinity);
  viewRef.current = view;
  const viewKey = viewing ? `${viewing.token}\n${viewing.scene.id}` : "";
  useEffect(() => {
    if (!viewing || (!sight && !solo)) {
      if (viewRef.current) setTold(vs.viewEnded);
      unsayBlind();
      setView(null);
      return;
    }
    let gone = false;
    const { token, scene } = viewing;
    const ask = async (): Promise<void> => {
      askedView.current = performance.now();
      const r = await look(scene, token);
      if (gone) return;
      const sq = r && r.sight ? await bitsOf(r.sight, r.cols * r.rows) : null;
      if (gone) return;
      // The edge along the true sight: this window holds the walls, and
      // sweeps the token's sight as the core does (sightEdge.ts). Fog mode:
      // solid, as its player sees it; off: one translucent shade outside
      // its sight, and the sight's edge as a line (how far it sees).
      const mine = sceneTokens(sceneEls(), scene.box)
        .filter((t) => t.el.id === token)
        .map((t) => ({ id: t.el.id, rect: rectOf(t.el), has: "vision" in t.token.rest, vision: t.token.rest["vision"] }));
      const drawn = r && sq ? sightOf(scene, r, sq, mine) : { line: null, edge: null };
      let got: { image: HTMLCanvasElement } | null = null;
      const round = r && sq ? await answeredRound(r) : null;
      if (gone) return;
      if (r && fogOn) got = await viewerImage(r.cols, r.rows, r.covered, r.sight || null, true, drawn.edge, round);
      else if (r) {
        const out = new Uint8Array(r.cols * r.rows);
        for (let i = 0; i < out.length; i++) out[i] = sq && sq[i] ? CLEAR : COVERED;
        const image = layerImage(r.cols, r.rows, out, sq ? { shapes: drawn.edge, round: round ?? undefined } : undefined, REACH);
        got = image ? { image } : null;
      }
      if (gone) return;
      const ghosts = r ? viewGhosts(r.ghosts) : [];
      const first = viewRef.current?.token !== token;
      // Why the view may show nothing: no sight (his painted fog never hides it).
      const why = r && got ? viewWhy(sq) : null;
      const sees: Sees | null = r && got ? { token, scene: scene.id, box: scene.box, cols: r.cols, rows: r.rows, step: r.step ?? 8, bits: sq } : null;
      setView({ token, scene: scene.id, pic: r && got ? { box: scene.box, cols: r.cols, rows: r.rows, step: r.step ?? 8, image: got.image } : null, line: fogOn ? null : drawn.line, ghosts, why, sees: fogOn ? sees : null });
      if (!r) setTold(vs.failed);
      // Told once; a token that sees nothing is said on the status bar too.
      else if (why === "blind") {
        if (first || blindSaid.current === "") {
          blindSaid.current = vs.blind(name);
          say(blindSaid.current);
        }
      } else {
        const saw = unsayBlind();
        if (first || saw) setTold(vs.viewOf(name));
      }
    };
    // A new token at once; a change at once too (a drop, a key step: the
    // sight lands with the token, ADR 0124 fork 2, decided 2026-11-20),
    // and while changes keep coming (a drag's live places) a moment after
    // they stop, never per pointer move.
    const t = window.setTimeout(() => void ask(), viewRef.current?.token === token ? quietFor(askedView, solo ? 30 : 300) : 0);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [viewKey, scenes, doors, tick, moved, fogOn, settled]);
  // A table tool opened puts the token view away (2026-11-19: the ruler
  // over a darkened map); Esc then closes the tool, not the view.
  useEffect(() => {
    if (editing && tok) setDismissed(tok.id);
  }, [editing]);
  useEffect(() => {
    if (!viewing) return;
    // Heard first, wherever the focus is, and judged once everyone has: an
    // Escape that closed the token's buttons or a menu (a phone's Back is
    // one, too) was taken, and leaves the token picked with its view.
    let after = 0;
    const key = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      window.clearTimeout(after);
      after = window.setTimeout(() => !e.defaultPrevented && setDismissed(viewing.token));
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.clearTimeout(after);
      window.removeEventListener("keydown", key, true);
    };
  }, [viewKey]);

  // The players' fog for the game master in fog mode, translucent: per
  // scene with vision, what its players are shown put together — at a
  // table each player's token's view asked (`table_sight_view`: covered
  // where every one is covered, in sight where any sees), in solo play the
  // party's (explored written, as Jogar's play remembers it). Its sight's
  // edge swept here, smooth, from the walls, doors and tokens. Made again
  // only when the room, the doors or the tokens change, a moment after they
  // stop; never per pointer move.
  const [players, setPlayers] = useState<{ pics: Picture[]; shapes: ShapeSet[] }>({ pics: NO_PICS, shapes: NO_SHAPES });
  const playersKey = runs && fogOn ? seeing.map((s) => s.id).join("\n") : "";
  useEffect(() => {
    if (!playersKey || (!sight && !solo)) {
      setPlayers((o) => (o.pics.length || o.shapes.length ? { pics: NO_PICS, shapes: NO_SHAPES } : o));
      return;
    }
    let gone = false;
    const t = window.setTimeout(() => {
      askedPlayers.current = performance.now();
      void (async () => {
        const pics: Picture[] = [];
        const shapes: ShapeSet[] = [];
        for (const s of seeing) {
          const els = sceneEls();
          const tokens = outlineTokens(els, s, seeing, solo);
          let got: { cols: number; rows: number; step: number; covered: Uint8Array; sight: Uint8Array | null; glow?: SightGlow | null } | null = null;
          if (solo && host.solo) {
            const r = await host.solo.sight(s.id, soloElements(els, s.id, s.box), null, true);
            if (r) {
              const total = r.cols * r.rows;
              const covered = r.covered === "" ? new Uint8Array(total) : await bitsOf(r.covered, total);
              const bits = r.sight ? await bitsOf(r.sight, total) : null;
              if (covered) got = { cols: r.cols, rows: r.rows, step: r.step ?? 8, covered, sight: bits, glow: r.glow };
            }
          } else if (there && sight) {
            const all = await sight.view(s.id, null);
            if (all) {
              const total = all.cols * all.rows;
              const bits = all.sight ? await bitsOf(all.sight, total) : null;
              // No player's token here: the players see nothing of it.
              const covered = new Uint8Array(total).fill(1);
              for (const tk of tokens) {
                const r = await sight.view(s.id, tk.id);
                if (!r || r.cols !== all.cols || r.rows !== all.rows) continue;
                const c = r.covered === "" ? new Uint8Array(total) : await bitsOf(r.covered, total);
                if (c) for (let i = 0; i < total; i++) covered[i] = covered[i]! & c[i]!;
              }
              got = { cols: all.cols, rows: all.rows, step: all.step ?? 8, covered, sight: bits, glow: all.glow };
            }
          }
          if (gone) return;
          if (!got) continue;
          const drawn = got.sight ? sightOf(s, got, got.sight, tokens) : { line: null, edge: null };
          // Round at the lights' reach as the fog's veil is (useFog): the
          // shade cut at the squares' steps showed them black inside the
          // veil's circle (the real-Mac review of 2026-11-23).
          const round = (got.sight && (await answeredRound(got))) || undefined;
          if (gone) return;
          const image = layerImage(got.cols, got.rows, layerOf(got.covered, got.sight), got.sight ? { shapes: drawn.edge, round } : undefined, SHADE);
          if (image) pics.push({ box: s.box, cols: got.cols, rows: got.rows, step: got.step, image });
          if (drawn.line) shapes.push(drawn.line);
        }
        if (!gone) setPlayers({ pics, shapes });
      })();
    }, quietFor(askedPlayers, 300));
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [playersKey, scenes, doors, tick, moved, settled]);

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
    if (gm) return players.pics.length > 0 ? seeing.map((s) => vs.playersFogSaid(s.name)).join(" ") : "";
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    const labels = labelsOf(els, boardNumbering(host.path()), !!host.tokens && !host.tokens.master());
    return served
      .map(({ s, ghosts }) => {
        const names = els.flatMap((e) => {
          const n = nodeData(e);
          return n && tokenOf(n) && centreIn(e, s.box) ? [labels.own.get(e.id) || shownName(n) || vs.noName] : [];
        });
        return vs.inSight(s.name, names, ghosts.map((g) => g.name || vs.noName));
      })
      .join(" ");
  }, [gm, served, players, seeing, vs, api]);

  // A player's live drag on the board (a scene whose sight follows it): the
  // Tokens mode's own hand, whose element stays put until the drop.
  const liveScenes = useRef<readonly VisionScene[]>([]);
  liveScenes.current = seeing.filter((s) => visionOf(s.scene.rest)?.live === true);
  useEffect(() => {
    if (!ready || gm || !sight || !there) return;
    let pace: Pace | null = null;
    let id: string | null = null;
    let ending = 0;
    const stop = (): void => {
      window.clearTimeout(ending);
      pace?.end();
      pace = null;
      id = null;
    };
    const off = onHand(api, (n) => {
      // A click right after the drop is no hand on the token: the end stays
      // on its way, or her sight stood for good where she let go.
      if (n.kind === "click") return;
      window.clearTimeout(ending);
      // A moment after the drop: the move itself reaches the server first,
      // and her sight never goes back to where she came from in between.
      if (n.kind === "end") ending = window.setTimeout(stop, 250);
      if (n.kind !== "drag") return;
      if (id !== n.id) {
        stop();
        id = n.id;
        const el = sceneEls().find((e) => e.id === n.id && !e.isDeleted);
        const node = el ? nodeData(el) : null;
        const note = node && tokenOf(node) ? tokenNote(node) : null;
        if (el && note && host.tokens?.movable?.(note) && liveScenes.current.some((s) => centreIn(el, s.box))) {
          pace = new Pace((x, y, end) => sight.drag(n.id, x, y, end));
        }
      }
      pace?.feed(n.x, n.y);
    });
    return () => {
      off();
      stop();
    };
  }, [ready, api, host, gm, sight, there]);

  // Reset exploration and forget explored (the game master's), asked first.
  const [asking, setAsking] = useState<{ kind: "reset" | "forget"; scene: string; name: string } | null>(null);
  const clear = (q: { kind: "reset" | "forget"; scene: string; name: string }): void => {
    setAsking(null);
    const done =
      there && sight ? (q.kind === "reset" ? sight.reset(q.scene) : sight.forget(q.scene)) : solo && host.solo ? host.solo.clear(q.scene, { kind: q.kind }) : null;
    if (!done) return;
    void done.then((n) => {
      // Solo play's views ask again for what they draw.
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
        { icon: "history", label: vs.reset, title: vs.resetTitle, run: () => setAsking({ kind: "reset", scene: s.id, name: s.name }), testId: "board-fog-reset" },
        { icon: "eyeOff", label: vs.forget, title: vs.forgetTitle, run: () => setAsking({ kind: "forget", scene: s.id, name: s.name }), testId: "board-fog-forget" },
      );
    }
    const q = asking;
    const ask = q ? (
      <div className="board-edit-hint board-edit-ask" role="alertdialog" aria-label={q.kind === "reset" ? vs.reset : vs.forget} data-testid="board-fog-clear-ask" onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // The question alone, not the tool under it.
        e.preventDefault();
        e.stopPropagation();
        setAsking(null);
      }}>
        <span className="board-edit-hint-text">{q.kind === "reset" ? vs.resetAsk(q.name) : vs.forgetAsk(q.name)}</span>
        <button type="button" className="board-edit-chip" onClick={() => clear(q)} data-testid="board-fog-clear-yes">
          {q.kind === "reset" ? vs.resetYes : vs.forgetYes}
        </button>
        <button type="button" className="board-edit-chip" autoFocus onClick={() => setAsking(null)} data-testid="board-fog-clear-no">
          {vs.no}
        </button>
      </div>
    ) : null;
    return { more, ask };
  };

  // Drawn: the token's view, or the players' sight; the ghosts placed.
  const ghostsBox = useRef<HTMLDivElement>(null);
  const pics = view?.pic ? [view.pic] : view ? NO_PICS : players.pics;
  const picsRef = useRef(pics);
  picsRef.current = pics;
  // Kept by identity: the painter draws its picture again only when they change.
  const shapes = useMemo(() => (view ? (view.line ? [view.line] : NO_SHAPES) : players.shapes), [view, players.shapes]);
  const outlining = useRef(false);
  outlining.current = view === null;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const painter = useMemo(() => shapesPainter(), []);
  useEffect(() => paint(), [view, players, fogOn, paint, placed.length]);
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
      drawMask(ctx, p.image, sx(p.box.x), sy(p.box.y), p.cols * p.step * z, p.rows * p.step * z);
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

  // No chip and no tip (the maintainer, 2026-11-19: "por que tem tudo isso
  // escrito?"): the token picked is the view, its ring says which; a click
  // on the ground, Esc or another token ends it. A screen reader is told
  // once, politely ("Visão de Ana"); Jogar holds its own live region (the
  // board's layer is hidden there).
  const shown = viewing && view ? view.token : "";
  // Her own tokens in the Dark scenes, for the line that says they see nothing.
  const darkScenes: DarkScene[] = gm
    ? []
    : seeing
        .filter((s) => levelOf(s.scene) === "dark")
        .map((s) => ({
          id: s.id,
          at: s.box,
          fog: s.scene.rest["fog"],
          tokens: sceneTokens(sceneEls(), s.box).flatMap((t) => {
            const n = nodeData(t.el);
            const note = n ? tokenNote(n) : null;
            return n && note && host.tokens?.movable?.(note) ? [{ rect: rectOf(t.el), name: shownName(n) || vs.noName }] : [];
          }),
        }));
  const layer =
    seeing.length > 0 || told ? (
      <>
        {!gm && <DarkNotice scenes={darkScenes} words={vs.inDark} />}
        <div className="board-vision-ghosts" ref={ghostsBox} data-viewing={shown} data-sight-shapes={players.shapes.reduce((n, x) => n + x.regions.length, 0)} data-players-fog={players.pics.length} data-fog-mode={fogOn ? "on" : "off"}>
          {placed.map((g) => (
            <GhostMark key={`${g.at.x},${g.at.y}:${g.id}`} g={g} host={host} vs={vs} />
          ))}
        </div>
        <span className="sr-only" role="status" aria-live="polite" data-testid="board-vision-told">
          {told}
        </span>
      </>
    ) : null;
  // Fog mode sits on the top bar: offered where a scene has vision or
  // painted fog.
  const fogged = seeing.length > 0 || scenes.some((s) => s.scene.rest[FOGGED] === true || s.scene.rest["fog"] !== undefined);
  const fogMode = runs && fogged ? { label: vs.fogMode, title: vs.fogModeTitle, on: fogOn, run: () => setFogOn((o) => !o) } : null;
  const restart =
    master && (there || solo)
      ? (id: string): void => {
          const s = scenes.find((x) => x.id === id);
          if (s) clear({ kind: "reset", scene: s.id, name: s.name });
        }
      : null;
  const again = (): void => {
    setDismissed(null);
    setFresh(null);
  };
  // What the view shows, only while it is the token's shown now (a view of
  // another token or scene still on its way shows nothing of the tokens but
  // the token itself).
  const sees: Sees | null = fogOn && viewing && view ? (view.token === viewing.token && view.scene === viewing.scene.id && view.sees ? view.sees : { token: viewing.token, scene: viewing.scene.id, box: viewing.scene.box, cols: 0, rows: 0, step: 0, bits: null }) : null;
  const veil = (): GmVeil => ({ mode: fogOn && !view ? "players" : "none", vision: seeing.map((s) => s.box) });
  // Only a view made in fog mode (`sees`): its explored part is `DIM`.
  const veilOf = (scene: string): Veil | null => (view?.scene === scene && view.sees ? view.pic : null);
  return { draw, layer, said, extra, viewing: viewing !== null && view !== null, fogMode, restart, again, sees, over: () => outlining.current, veil, veilOf };
}

/** A ghost: its frozen face faded, a clock for "last seen" at its corner,
 *  inside its square (a token is pure, 2026-11-24: nothing written under
 *  it), the words its accessible name and tip; never picked, moved or
 *  given the pointer. */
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
    </div>
  );
}
