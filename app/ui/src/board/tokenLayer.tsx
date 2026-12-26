// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens on the board (ADR 0121 step T4): making a note's card a token and
// back, its settings (size in cells, the public face, the bar shown to the
// players), the list of tokens in the outline, and the game master's window
// keeping the bar's coarse state, served to the players who do not see the
// note, in step with the note. The token is drawn by `tokenCard.tsx`; its
// pure parts are `token.ts`. The board (`view.tsx`) only places what this
// returns. Only the game master's window makes or changes a token: the
// server refuses anyone else's (`board_sight::check`).

import { faceOf, newTokenFor } from "./tokenFace";
import { boardApp, takeLastStep } from "./boardHistory";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type CanvasNode, type El, isSecret, nodeData, nodeElement } from "./model";
import { type Box, type Grid, sceneOf } from "./scene";
import { sceneAtPoint, tokenBox } from "./tokenPlace";
import { ToolButton } from "./tools";
import { type BarState, type Token, boardNumbering, canBeToken, labelsOf, noFace, noteName, settle, storedNumber, tokenNote, tokenOf, tokensOf, withHpHeld, withOwnHp, withToken } from "./token";
import { withStoredNumber } from "./tokenNumbers";
import { hearBarStates } from "./tokenCard";
import { sayDone } from "./doneLine";
import { type DropChoice, useDropAsk } from "./dropAsk";
import { useTokenGone } from "./tokenGone";
import { TokenMaker } from "./tokenMakerDialog";
import { TokenPanel, type TokenPanelProps, applyHud } from "./tokenPanel";
import { tokenPanelStrings } from "./tokenPanelStrings";
import { flagged } from "./maps";
import { isHidden } from "./hidden";
import { makerStrings } from "./tokenMakerStrings";
import type { NotAdded } from "../table/notAdded";
import { tokenStrings } from "./tokenStrings";
import { TokenDialog } from "./tokenDialog";
import { withMark } from "./tokenState";
import { duplicateTokens } from "./tokenAdd";
import { type TokenGroup } from "./tokenGroup";
import { TokenFlames, flamesOf } from "./tokenFlames";
import { carriedKind, carryRadii, levelOf, torchOf, withCarry, withTokenLightOn } from "./lights";
import { distanceText } from "./ruler";
import { lightStrings } from "./lightStrings";
import { type BoardHost } from "./types";
import { type View } from "./cards";
import { type Watch } from "./mapsView";
import { visionStrings } from "./visionStrings";
import { wallsOf } from "./walls";
import { playScenes } from "./play";
import { callHereFor } from "./useWhere";
import { AuraDialog } from "./auraDialog";
import { aurasOf, withAuras } from "./auras";
import { auraStrings } from "./auraStrings";

/** A token's icon: a circle with a head. */
const TOKEN_ICON = "M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M8 4.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M4.5 12.5c.8-1.8 2-2.5 3.5-2.5s2.7.7 3.5 2.5";

const asEl = (e: ExcalidrawElement): El => e as unknown as El;
const within = (p: { x: number; y: number }, b: Box): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;

type VisionPlace = { unit: string; walls: number; grid: Grid | null };

/** The unit, the walls and the grid of the scene whose box holds the
 *  point, for a token's vision (T12): its grid's unit ("" with none). */
function visionPlace(els: readonly El[], p: { x: number; y: number }, lang: string): VisionPlace {
  for (const f of els) {
    if (f.isDeleted || f.type !== "frame") continue;
    const sc = sceneOf(nodeData(f), lang);
    if (sc && within(p, { x: f.x, y: f.y, width: f.width, height: f.height })) return { unit: sc.grid ? sc.grid.unit || "" : "", walls: wallsOf(sc.rest["walls"]).list.length, grid: sc.grid };
  }
  return { unit: "", walls: 0, grid: null };
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  touched: RefObject<boolean>;
  selected: El | undefined;
  data: CanvasNode | null | undefined;
  elements: readonly El[];
  /** The cards as they are now, a token's box at every frame of a move
   *  (the `elements` are read again only once a move stops): the flames
   *  travel with their tokens. */
  cards?: readonly El[] | undefined;
  onFocus: (id: string) => void;
  /** The board's tick: a note's text read again (the bar). */
  tick: number;
  /** The board's view as it moves, and now: the panel beside its token. */
  watch?: Watch | undefined;
  view?: RefObject<View> | undefined;
  /** A phone's board (its HUD is placed again when the pane changes). */
  phone?: boolean | undefined;
  /** The board's canvas element (`.board-canvas`): its history, for the
   *  one step "Tornar token" and its dialog make. */
  container?: RefObject<HTMLDivElement | null> | undefined;
  /** In the rail's Tokens mode (ADR 0124) a left click selects and only a
   *  right click opens the token's floating buttons: the token they are
   *  open for (null: none). Undefined: they open with the selection. */
  hud?: string | null | undefined;
  /** Asks for a torch of hers lit or put out (useMoves.ts `torch`). */
  torch?: { current: (id: string, lit: boolean) => void } | undefined;
};

/** A card just made a token by "Tornar token", until its dialog closes:
 *  the element as it was, the history's step the making recorded, and the
 *  listener that hears it. */
type Fresh = { id: string; was: Record<string, unknown>; step: unknown; off: () => void };

/** How the board shows a token's HUD: `place` puts it round its token
 *  now (after it drew). */
type PanelExtra = { onClose?: () => void; panelRef?: (e: HTMLElement | null) => void; place?: () => void };

export function useTokens({ api, host, writable, touched, selected, data, elements, cards, onFocus, tick, watch, view, phone, container, hud, torch }: Deps): { tools: JSX.Element | null; dialog: JSX.Element | null; panel: JSX.Element | null; picked: boolean; ask: ((names: readonly string[], pinnable: boolean) => Promise<DropChoice | null>) | null; flames: JSX.Element | null; group: TokenGroup | undefined } {
  const ts = useMemo(() => tokenStrings(host.lang), [host.lang]);
  const master = writable && (host.tokens?.master() ?? false);
  // Notes dropped on a scene: "Token ou cartão?" (P1-6), asked by the window that makes tokens.
  const asker = useDropAsk(host.lang);
  const [open, setOpen] = useState<string | null>(null);
  // The token maker (item 19), over the token's dialog, which keeps what was typed in it.
  const [making, setMaking] = useState<string | null>(null);
  // A token's auras' dialog (from its ⋯), the game master's.
  const [auraOpen, setAuraOpen] = useState<string | null>(null);
  const as = useMemo(() => auraStrings(host.lang), [host.lang]);
  const ms = useMemo(() => makerStrings(host.lang), [host.lang]);
  // The coarse states this window read of its tokens' notes, and the first
  // read of each: only a change after it is written (opening the board
  // never rewrites it).
  const states = useRef(new Map<string, { first: BarState; now: BarState }>());
  // "Tornar token" and its dialog's Apply are one step of the history (the
  // audit of 2026-11-19: two presses took a made token back). The making is
  // recorded at once, as a step of its own (a dialog closed without Apply
  // leaves it so); an Apply while that step is still the board's last puts
  // the card back unrecorded and writes the token as it was applied, one
  // step from the card. Any other step in between: two steps, as before.
  const fresh = useRef<Fresh | null>(null);
  const endFresh = (): void => {
    fresh.current?.off();
    fresh.current = null;
  };
  useEffect(() => endFresh, []);

  /** The token's node written back on its element; its box sized to its
   *  cells and held to the scene's, when `place`. */
  const write = (id: string, t: Token | null, place: boolean, capture: "now" | "quiet" = "now"): void => {
    const a = api.current;
    if (!a) return;
    touched.current = true;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        if (e.id !== id || e.isDeleted) return e;
        const node = nodeData(asEl(e));
        if (!node) return e;
        const canvas = withToken(node, t);
        const drawn = nodeElement(canvas);
        const look = { strokeColor: drawn.strokeColor, backgroundColor: drawn.backgroundColor };
        if (!place || !t) return newElementWith(e, { customData: { ...(e.customData ?? {}), canvas }, ...look } as never);
        const box = tokenBox(a.getSceneElements(), { x: e.x + e.width / 2, y: e.y + e.height / 2 }, t.size, host.lang);
        return newElementWith(e, { ...box, customData: { ...(e.customData ?? {}), canvas }, ...look } as never);
      }),
      captureUpdate: capture === "now" ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER,
    });
  };

  // The bar's state the players are served follows the note, in the game
  // master's window, once it changed after the board was opened.
  const live = useRef({ master, elements, write });
  live.current = { master, elements, write };
  useEffect(() => {
    hearBarStates(host, (id, state) => {
      const was = states.current.get(id);
      states.current.set(id, { first: was?.first ?? state, now: state });
      const { master: gm, elements: els } = live.current;
      // Heard before and changed since (a value, or the tracker the game
      // master chose): written. Opening the board writes nothing.
      if (!gm || !was || was.now === state) return;
      // The scene as it is now, not the list of a moment ago: a further
      // token's own value just written is kept (its `rest`).
      const el = (api.current?.getSceneElements().find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined) ?? els.find((e) => e.id === id);
      const t = el ? tokenOf(nodeData(el)) : null;
      if (t?.bar && t.state !== state) live.current.write(id, { ...t, state }, false, "quiet");
    });
    return () => hearBarStates(host, null);
  }, [host]);

  const sel = selected && data ? selected : undefined;
  const selToken = sel ? tokenOf(data) : null;
  let tools: JSX.Element | null = null;
  if (master && sel && data) {
    // A token's settings are its panel's (Ajustes); making one acts on the selection.
    if (!selToken && canBeToken(data))
      tools = (
        <ToolButton
          label={ts.makeToken}
          title={ts.makeTokenTitle}
          onClick={() => {
            const file = String(data.file);
            void newTokenFor(host, file).then((face) => {
              endFresh();
              const a = api.current;
              const app = boardApp(container?.current?.querySelector(".excalidraw"));
              const cur = a?.getSceneElements().find((e) => e.id === sel.id);
              if (a && app && cur) {
                const f: Fresh = { id: sel.id, was: { x: cur.x, y: cur.y, width: cur.width, height: cur.height, customData: cur.customData, strokeColor: cur.strokeColor, backgroundColor: cur.backgroundColor }, step: null, off: () => {} };
                // The making's own step, the next the board records; any
                // step after it ends the fold.
                f.off = a.onIncrement((inc) => {
                  if (inc.type !== "durable") return;
                  if (f.step === null) f.step = app.history.undoStack.at(-1) ?? null;
                  else if (fresh.current === f) endFresh();
                });
                fresh.current = f;
              }
              write(sel.id, face, true);
              sayDone(host.status, ts.tokenMade(noteName(file)));
              setOpen(sel.id);
            });
          }}
          icon={TOKEN_ICON}
          testId="board-tool-token"
        />
      );
  }

  // Named as the cards name them (cards.tsx): a window that does not run
  // the table counts no hidden token, and both say the same numbers.
  const runs = host.tokens?.master() ?? false;
  const labels = useMemo(() => labelsOf(host.tokens && !runs ? elements.filter((e) => !isHidden(e)) : elements, boardNumbering(host.path()), !!host.tokens && !runs), [elements, host, runs]);
  const ps = useMemo(() => tokenPanelStrings(host.lang), [host.lang]);
  // A token taken off the board, by whatever means: said, with its Desfazer.
  const gone = useTokenGone({ api, elements, nameOf: (id) => labels.own.get(id) || ts.hiddenToken, master, lang: host.lang, status: host.status, touched });
  /** The nodes of the tokens `ids` changed by `f`, one step of the history. */
  const flag = (ids: readonly string[], f: (n: CanvasNode, id: string) => CanvasNode): void => {
    const a = api.current;
    if (!a) return;
    touched.current = true;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        const n = ids.includes(e.id) && !e.isDeleted ? nodeData(asEl(e)) : null;
        return n ? newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: f(n, e.id) } } as never) : e;
      }),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  /** A token no player is served though it is not hidden: no face, and its
   *  note seen by none of them (the play test of 2026-12-22). */
  const unseen = (node: CanvasNode, t: Token): boolean => {
    const note = tokenNote(node);
    return master && noFace(t) && note !== null && (host.tokens?.unseen?.(note) ?? false);
  };
  /** Such a token shown to the players: by the picture its note names, or,
   *  with none, by a name that says nothing (the note's own is his to give,
   *  in Ajustes). One step of the history, with a hidden token's sign. */
  const showFaces = async (ids: readonly string[]): Promise<void> => {
    const pictures = new Map<string, string | null>();
    await Promise.all(
      ids.map(async (id) => {
        const el = api.current?.getSceneElements().find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined;
        const node = el ? nodeData(el) : null;
        const t = tokenOf(node);
        const file = node && t && unseen(node, t) ? tokenNote(node) : null;
        if (file) pictures.set(id, await faceOf(host, file));
      }),
    );
    flag(ids, (n, id) => {
      const t = tokenOf(n);
      const picture = pictures.get(id);
      const faced = t && picture !== undefined && noFace(t) ? withToken(n, picture ? { ...t, image: picture } : { ...t, name: ps.unseenName }) : n;
      return flagged(faced, { secret: false });
    });
    if (ids.length > 1) return host.status(ps.shownMany(ids.length));
    const picture = pictures.get(ids[0] ?? "");
    if (picture !== undefined) host.status(picture ? ps.shownPicture : ps.shownAs(ps.unseenName));
  };
  /** Whether a token's damage is its own from the first: a creature's, a
   *  note no player edits; in solo play, one not of the party where a party
   *  is marked. The note keeps the creature as it was written. */
  const ownsHp = (note: string, t: Token): boolean => {
    const said = host.tokens?.creature?.(note);
    if (said !== undefined) return said;
    return host.solo?.there() === true && t.rest["party"] !== true && tokensOf(elements).some((x) => x.token.rest["party"] === true);
  };
  /** Hit points of `id`'s note about to change (ADR 0121, several tokens of
   *  one note): every other token of it holding none takes its own
   *  (token.ts `settle`), so the token that reads the note stays the one
   *  it is, whatever is taken off or brought to the front; with `own`,
   *  `id`'s own value written in the same step. */
  const settleHp = (id: string, own: { current: number; max: number } | null): void => {
    const a = api.current;
    if (!a) return;
    const els = a.getSceneElements() as unknown as El[];
    const held = new Set(settle(els, id, labelsOf(els, boardNumbering(host.path())).numbers));
    if (held.size === 0 && own === null) return;
    touched.current = true;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        const n = !e.isDeleted && (held.has(e.id) || (own && e.id === id)) ? nodeData(asEl(e)) : null;
        let t = n ? tokenOf(n) : null;
        if (!n || !t) return e;
        if (held.has(e.id)) t = withHpHeld(t);
        if (own && e.id === id) t = withOwnHp(t, own.current, own.max);
        return newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: withToken(n, t) } } as never);
      }),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  /** The token added to the table's initiative list, its number stored on
   *  it first when it has none (decided 2026-12-06): the list reads the
   *  number on the token, as the board does, and hears the board written
   *  (`table_initiative::board_saved`). */
  const addInitiative = (id: string, name: string, quiet = false): Promise<"added" | NotAdded> => {
    const a = api.current;
    const el = a?.getSceneElements().find((e) => e.id === id && !e.isDeleted);
    const t = el ? tokenOf(nodeData(asEl(el))) : null;
    const n = a && t && storedNumber(t) === null ? labelsOf(a.getSceneElements() as unknown as El[], boardNumbering(host.path())).numbers.get(id) : undefined;
    if (a && n !== undefined) {
      touched.current = true;
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === id && !e.isDeleted ? newElementWith(e, { customData: withStoredNumber(asEl(e), n).customData } as never) : e)),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
    return host.tokens?.initiative?.add(id).then((r) => {
      if (!quiet) host.status(r === "added" ? ts.initiativeAdded(name) : ts.initiativeNot[r]);
      return r;
    }) ?? Promise.resolve("refused");
  };
  /** Tokens off the board, one step; said by the line with its Desfazer
   *  (tokenGone.tsx), as a token deleted by the Delete key is. */
  const remove = (ids: readonly string[]): void => {
    const a = api.current;
    if (!a) return;
    touched.current = true;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => (ids.includes(e.id) ? newElementWith(e, { isDeleted: true }) : e)),
      appState: { selectedElementIds: {} } as never,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  /** What the token `id` carries lit, and its choice (the menu's "Luz"):
   *  its radii in the units of the scene it stands in. */
  const lightOn = (id: string, token: Token, at: { x: number; y: number }): NonNullable<TokenPanelProps["light"]> => {
    const place = sceneAtPoint(elements, at, host.lang);
    const grid = place?.grid ?? null;
    const frame = place ? elements.find((e) => e.id === place.id) : undefined;
    const scene = frame ? sceneOf(nodeData(frame), host.lang) : null;
    return {
      now: carriedKind(token, grid),
      day: scene !== null && levelOf(scene) === "daylight",
      radii: (k) => {
        const r = carryRadii(k, grid);
        return grid ? `${distanceText({ ...grid, unit: "" }, r.bright, host.lang)} / ${distanceText(grid, r.dim, host.lang)}` : "";
      },
      set: (k) => write(id, withCarry(token, k, grid), false),
    };
  };
  /** A token's panel (tokenPanel.tsx) for the element `id`: on the board
   *  for its selection, in the play view for the token clicked there. */
  const panelFor = (id: string, extra: PanelExtra = {}): JSX.Element | null => {
    const el = (api.current?.getSceneElements().find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined) ?? elements.find((e) => e.id === id && !e.isDeleted);
    const node = el ? nodeData(el) : null;
    const token = tokenOf(node);
    if (!el || !node || !token) return null;
    const note = tokenNote(node);
    const name = labels.own.get(id) || (master && note ? noteName(note) : ts.hiddenToken);
    return (
      <TokenPanel
        key={id}
        ts={ts}
        ps={ps}
        host={host}
        node={node}
        token={token}
        name={name}
        // The name this viewer was served, never the placeholder (2026-11-24).
        label={labels.own.get(id) ?? ""}
        tick={tick}
        master={master}
        movable={master || (note !== null && (host.tokens?.movable?.(note) ?? false))}
        hidden={isSecret(node)}
        onSize={(n) => write(id, { ...token, size: n }, true)}
        onSettings={() => setOpen(id)}
        onAuras={master ? () => setAuraOpen(id) : null}
        targetId={id}
        onMaker={node.type === "file" && host.tokens?.maker ? () => setMaking(id) : null}
        onInitiative={host.tokens?.initiative ? () => void addInitiative(id, name) : null}
        onSummon={master && host.where?.runs() ? callHereFor(host, playScenes(elements, host.lang, host.strings), el, note, master) : null}
        onHide={host.secret ? () => (unseen(node, token) ? void showFaces([id]) : flag([id], (n) => flagged(n, { secret: !isSecret(n) }))) : null}
        onCopy={
          master && node.type === "file"
            ? () => {
                if (!api.current) return;
                touched.current = true;
                duplicateTokens(api.current, [id], host.lang);
              }
            : null
        }
        unseen={unseen(node, token)}
        light={master ? lightOn(id, token, { x: el.x + el.width / 2, y: el.y + el.height / 2 }) : null}
        torch={master || !torch || torchOf(token) === null ? null : { lit: torchOf(token) === true, turn: (lit) => torch.current(id, lit) }}
        onMark={master ? (m) => write(id, { ...token, marks: withMark(token.marks ?? [], m) }, false) : undefined}
        creature={note !== null && ownsHp(note, token)}
        shared={labels.shared.has(id)}
        onOwnHp={master ? (current, max) => settleHp(id, { current, max }) : undefined}
        onSheetStep={master ? () => settleHp(id, null) : undefined}
        onRemove={() => {
          remove([id]);
          extra.onClose?.();
        }}
        onClose={extra.onClose}
        panelRef={extra.panelRef}
        place={extra.place}
      />
    );
  };
  // The selected token's HUD, in place of Excalidraw's shape properties,
  // round the token (the gate's D3, then the maintainer's 2026-11-18: no
  // card over the map); it follows the view without drawing React again.
  const panelEl = useRef<HTMLElement | null>(null);
  // And a ring round it, the accent's 2 px circle as in Play (the gate's D19).
  const selBox = sel && selToken ? { x: sel.x, y: sel.y, width: sel.width, height: sel.height } : null;
  const selBoxRef = useRef(selBox);
  selBoxRef.current = selBox;
  /** The other tokens' boxes (board units): the HUD never lies over one. */
  const othersRef = useRef<readonly { x: number; y: number; width: number; height: number }[]>([]);
  const placedView = useRef("");
  const placeAt = (v: View): void => {
    const el = panelEl.current;
    const b = selBoxRef.current;
    if (!b || v.width <= 0) return;
    // Its menu's size − / + pressed: the token grows and the buttons stay
    // under the pointer, until the menu closes or the view moves.
    const now = [v.scrollX, v.scrollY, v.zoom, v.width, v.height].join();
    if (el?.dataset["hold"] !== undefined && placedView.current === now) return;
    placedView.current = now;
    const on = (o: { x: number; y: number; width: number; height: number }) => ({ left: (o.x + v.scrollX) * v.zoom, top: (o.y + v.scrollY) * v.zoom, width: o.width * v.zoom, height: o.height * v.zoom });
    applyHud(el, on(b), v.width, v.height, othersRef.current.map(on));
  };
  const placeRef = useRef(placeAt);
  placeRef.current = placeAt;
  const shownId = selBox ? sel?.id : undefined;
  useLayoutEffect(() => (watch && shownId ? watch((v) => placeRef.current(v)) : undefined), [watch, shownId]);
  useLayoutEffect(() => {
    if (view?.current) placeRef.current(view.current);
  }, [selBox?.x, selBox?.y, selBox?.width, selBox?.height, phone]);
  // Esc on the HUD (or the strip's ×) lets the token go, the keys back on the board.
  const letGo = (): void => {
    api.current?.updateScene({ appState: { selectedElementIds: {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
    panelEl.current?.closest(".board-main")?.querySelector<HTMLElement>(".board-canvas .excalidraw")?.focus({ preventScroll: true });
  };
  const tokenPanel = sel && data && selToken && (hud === undefined || hud === sel.id) ? panelFor(sel.id, { panelRef: (e) => void (panelEl.current = e), onClose: letGo, place: () => view?.current && placeRef.current(view.current) }) : null;
  const list = useMemo(() => tokensOf(elements), [elements]);
  othersRef.current = useMemo(() => list.filter((t) => t.el.id !== sel?.id).map(({ el }) => ({ x: el.x, y: el.y, width: el.width, height: el.height })), [list, sel?.id]);
  const panel =
    list.length > 0 ? (
      <section className="board-tokens-panel" data-testid="board-tokens-panel">
        <h3>{ts.tokens}</h3>
        <ul aria-label={ts.tokens}>
          {list.map(({ el, node, token }) => {
            const own = labels.own.get(el.id) || ts.token("");
            const players = master ? labels.players.get(el.id) : undefined;
            const extra = [ts.cells(token.size), master && !token.name ? ts.noFace : null, master && players && players !== own ? ts.players(players) : null, token.bar && token.state ? ts.barState(ts.state[token.state]) : null, master && isSecret(node) ? "🔒" : null].filter(Boolean).join(" · ");
            return (
              <li key={el.id}>
                <button type="button" className="board-outline-item board-outline-token" onFocus={() => onFocus(el.id)} onClick={() => onFocus(el.id)} data-token-row={el.id}>
                  {own}
                  {extra ? <small> · {extra}</small> : null}
                </button>
                {master && (
                  <button type="button" className="board-outline-act" onClick={() => setOpen(el.id)}>
                    {ts.tokenSettings}
                  </button>
                )}
                {master && host.tokens?.initiative && (
                  <button
                    type="button"
                    className="board-outline-act"
                    title={ts.addInitiativeTitle}
                    data-testid="board-token-initiative"
                    onClick={() => void addInitiative(el.id, own)}
                  >
                    {ts.addInitiative}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;

  const openEl = open ? elements.find((e) => e.id === open && !e.isDeleted) : undefined;
  const openNode = openEl ? nodeData(openEl) : null;
  const openToken = tokenOf(openNode);
  const vs = useMemo(() => visionStrings(host.lang), [host.lang]);
  const place = openEl ? visionPlace(elements, { x: openEl.x + openEl.width / 2, y: openEl.y + openEl.height / 2 }, host.lang) : { unit: "", walls: 0, grid: null };
  const makerNote = making ? elements.find((e) => e.id === making && !e.isDeleted) : undefined;
  const makerFile = makerNote ? tokenNote(nodeData(makerNote) ?? ({} as CanvasNode)) : null;
  const maker =
    making && makerNote && makerFile ? (
      <TokenMaker key={`maker-${making}`} ms={ms} host={host} note={makerFile} name={labels.own.get(making) || noteName(makerFile)} onClose={() => setMaking(null)} onDone={() => setMaking(null)} />
    ) : null;
  const dialog =
    open && openNode && openToken ? (
      <>
      <TokenDialog
        key={open}
        ts={ts}
        ms={ms}
        onMake={openNode.type === "file" && host.tokens?.maker ? () => setMaking(open) : null}
        vision={{ vs, ...place }}
        host={host}
        name={labels.own.get(open) || noteName(String(openNode.file ?? ""))}
        token={openToken}
        note={tokenNote(openNode)}
        tick={tick}
        shared={labels.shared.has(open)}
        onClose={() => {
          endFresh();
          setOpen(null);
        }}
        onApply={(t) => {
          setOpen(null);
          const next = t.bar && !t.state ? { ...t, state: states.current.get(open)?.now } : t;
          if (!next.bar) delete next.state;
          const f = fresh.current;
          endFresh();
          const a = api.current;
          const app = boardApp(container?.current?.querySelector(".excalidraw"));
          if (f && f.id === open && f.step !== null && a && app && app.history.undoStack.at(-1) === f.step) {
            // The making's step out, the card as it was, unrecorded: the
            // token written next is one step from the card.
            takeLastStep(app);
            a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === open && !e.isDeleted ? newElementWith(e, f.was as never) : e)), captureUpdate: CaptureUpdateAction.NEVER });
            write(open, next, true);
          } else write(open, next, next.size !== openToken.size);
          host.status(ts.tokenSaved);
        }}
        onUnmake={() => {
          endFresh();
          setOpen(null);
          write(open, null, false);
          host.status(ts.tokenUnmade(noteName(String(openNode.file ?? ""))));
        }}
      />
      {maker}
      </>
    ) : null;
  // The board's element as it is now (the auras just applied, reopened at
  // once, before this layer's elements caught up), as `panelFor` reads it.
  const auraEl = auraOpen ? ((api.current?.getSceneElements().find((e) => e.id === auraOpen && !e.isDeleted) as unknown as El | undefined) ?? elements.find((e) => e.id === auraOpen && !e.isDeleted)) : undefined;
  const auraToken = auraEl ? tokenOf(nodeData(auraEl)) : null;
  const auraName = auraOpen ? labels.own.get(auraOpen) || ts.hiddenToken : "";
  const auraDialog =
    auraOpen && auraEl && auraToken ? (
      <AuraDialog
        key={`auras-${auraOpen}`}
        as={as}
        lang={host.lang}
        name={auraName}
        auras={aurasOf(auraToken)}
        grid={visionPlace(elements, { x: auraEl.x + auraEl.width / 2, y: auraEl.y + auraEl.height / 2 }, host.lang).grid}
        onClose={() => setAuraOpen(null)}
        onApply={(list) => {
          setAuraOpen(null);
          write(auraOpen, withAuras(auraToken, list), false);
          host.status(as.saved(auraName));
        }}
      />
    ) : null;
  // No ring drawn round a selected token: its own ring is its selection
  // (token.css `.board-token.is-selected`; the maintainer's shots of
  // 2026-11-19, a stack of four rings round one token).
  const shown = tokenPanel || dialog || maker || asker.dialog || gone || auraDialog;
  // The flames of the tokens that carry a light, the game master's alone
  // (tokenFlames.tsx): a click lights or puts out, one step of the history.
  const ls = useMemo(() => lightStrings(host.lang), [host.lang]);
  const flames =
    master && watch ? (
      <TokenFlames
        flames={flamesOf(cards ?? elements, (id) => labels.own.get(id) || noteName(String(nodeData(elements.find((e) => e.id === id) as El)?.file ?? "")))}
        selected={selected?.id ?? null}
        gridOf={(x, y) => visionPlace(elements, { x, y }, host.lang).grid}
        watch={watch}
        ls={ls}
        onToggle={(id, lit) => {
          const el = elements.find((e) => e.id === id && !e.isDeleted);
          const t = el ? tokenOf(nodeData(el)) : null;
          if (t) write(id, withTokenLightOn(t, lit), false);
        }}
      />
    ) : null;
  // Several tokens selected in Tokens mode (tokenGroup.ts).
  const group: TokenGroup | undefined = master
    ? {
        show: (ids) => void showFaces(ids),
        hide: (ids) => {
          flag(ids, (n) => flagged(n, { secret: true }));
          host.status(ps.hiddenMany(ids.length));
        },
        initiative: (ids) =>
          void (async () => {
            let added = 0;
            let why: NotAdded = "there";
            for (const id of ids) {
              const r = await addInitiative(id, labels.own.get(id) || ts.hiddenToken, true);
              if (r === "added") added += 1;
              else if (why !== "full") why = r;
            }
            host.status(added > 0 ? ps.initiativeMany(added) : ts.initiativeNot[why]);
          })(),
        remove,
      }
    : undefined;
  return { tools, dialog: shown ? <>{tokenPanel}{dialog}{!dialog && maker}{auraDialog}{asker.dialog}{gone}</> : null, panel, picked: tokenPanel !== null || (hud !== undefined && selToken !== null), ask: master ? asker.ask : null, flames, group };
}
