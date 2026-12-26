// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where everyone is, in a board's play view (ADR 0121 item 13; the
// maintainer, 2026-11-18: when the party splits, "tem que ser possível
// invocar o jogador pra ver o mapa certo"):
//
// - the window says where it plays (the board, the scene open in Play, else
//   the scene its bar names on the board: "Ver o board" on the scene the
//   game master plays is "In this scene", the maintainer's test of
//   2026-11-18), and that it left when the board goes;
// - a request to play a scene of this board (the game master's call, his
//   "go there") is taken once the board holds the scene: Play opens on it,
//   the camera on the viewer's own token there (a call), or on the token
//   of the player he went to, else the place given, else Play's own;
// - a called player is told "The game master called you to <scene>", the
//   scene's name read from what she is served, with "Back"; and, when her
//   token stands in another scene, so (the maintainer's test of 2026-11-18:
//   a black screen and no word): "Your token is in <scene>: here you only
//   see what the game master shows";
// - the game master's bar carries one line, "In this scene: … · Elsewhere:
//   …", each name taking him there, and "Call everyone".

import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type El } from "./model";
import { type PlayScene, boxOf, tokensIn } from "./play";
import { type Box } from "./scene";
import { tokenNote } from "./token";
import { sceneHolding } from "./tokenFit";
import { type BoardHost, type PlayAt } from "./types";
import { landingOf, placeWords, roundBox, splitPlaces } from "./whereModel";
import { summonSaid, type WhereStrings, whereStrings } from "../play/whereStrings";
import { Ico } from "./vttUi";
import { useReadTime } from "./readTime";
import { playOnCall } from "./soundCall";

/** How long a request waits for the board to hold its scene. */
const WAIT_MS = 8000;

/** Where Play lands: a token's box, a place, or Play's own way. */
export type Land = { kind: "token"; box: Box; side: number } | { kind: "rect"; box: Box } | null;

/** One name of the game master's line: where they are, and the way there. */
export type WhereName = { id: string; name: string; where: string | null; go: (() => void) | null };
export type WhereLine = { ws: WhereStrings; here: WhereName[]; elsewhere: WhereName[] };

type Deps = {
  host: BoardHost;
  scenes: readonly PlayScene[];
  elements: readonly El[];
  /** The scene open in Play. */
  open: string | null;
  /** Out of Play, the scene the board's bar names (the one nearest the
   *  view's middle): where this window says it is. */
  looking?: string | null | undefined;
  /** This window runs the play (the line, the calls). */
  master: boolean;
  /** The player window (the lens's page): it says nothing and takes no request. */
  windowed: boolean;
  movable: (el: El) => boolean;
  /** Opens Play on `scene` (null: closes it), landing as told. */
  land: (scene: string | null, at: Land) => void;
  /** What Play shows now, for "Call everyone". */
  view: () => Box | null;
  /** The board's own element: shown again (its tab chosen), it says where it plays. */
  container?: RefObject<HTMLDivElement | null> | undefined;
  /** The mode rail (ADR 0124): one board, no Play; the line is of the
   *  scene looked at. */
  railed?: boolean | undefined;
};

const boundsOf = (bs: readonly Box[]): Box | null => {
  if (bs.length === 0) return null;
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
};

/** The tokens' boxes as a landing: their bounds, the smallest side. */
function landOn(boxes: readonly Box[]): Land {
  const box = boundsOf(boxes);
  return box ? { kind: "token", box, side: Math.min(...boxes.map((b) => Math.min(b.width, b.height))) } : null;
}

export function useWhere({ host, scenes, elements, open: playing, looking = null, master, windowed, movable, land, view, container, railed = false }: Deps): {
  line: WhereLine | null;
  notice: JSX.Element | null;
  callAll: { label: string; title: string; run: () => void } | undefined;
  waiting: () => boolean;
} {
  const ws = useMemo(() => whereStrings(host.lang), [host.lang]);
  const w = windowed ? undefined : host.where;
  const [called, setCalled] = useState<{ name: string | null; back: PlayAt["back"]; mineIn: string | null } | null>(null);
  const [tick, setTick] = useState(0);
  const deps = useRef({ scenes, elements, movable, land });
  deps.current = { scenes, elements, movable, land };

  // Where this window plays, said when it changes; and that it left.
  const here = playing ?? looking;
  // The scene the line and the calls are of: Play's, or on the rail the one looked at.
  const open = playing ?? (railed ? looking : null);
  useEffect(() => {
    if (w) w.here(here);
  }, [w, here]);
  useEffect(() => () => w?.gone(), [w]);
  // A board in a tab chosen again plays here again (another tab's board said
  // where it played meanwhile).
  const openNow = useRef(here);
  openNow.current = here;
  useEffect(() => {
    const el = container?.current;
    if (!w || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) w.here(openNow.current);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [w, container]);
  // The scenes' names, for the lists.
  const names = useMemo(() => scenes.map((s) => ({ id: s.id, name: s.name })), [scenes]);
  useEffect(() => {
    if (w && names.length > 0) w.learn(names);
  }, [w, names]);

  // A request for this board: taken when the board holds its scene.
  useEffect(() => (w ? w.heard(() => setTick((n) => n + 1)) : undefined), [w]);
  useEffect(() => {
    const r = w?.peek();
    if (!w || !r) return;
    const { scenes: all, elements: els } = deps.current;
    const mine = (x: PlayScene): boolean => tokensIn(els, x).some((t) => deps.current.movable(t.el));
    const told = r.scene === null ? undefined : all.find((s) => s.id === r.scene);
    // Just come in: her token's scene before the one the game master is in
    // (seen in an iPad's browser, 2026-12-23: every first visit landed on
    // his, her token in another, and only a reload took her to it).
    const sc = r.arriving && !(told && mine(told)) ? (all.find(mine) ?? told) : told;
    if (r.scene !== null && !sc && Date.now() - r.at < WAIT_MS) {
      const t = window.setTimeout(() => setTick((n) => n + 1), 400);
      return () => window.clearTimeout(t);
    }
    w.take();
    let at: Land = null;
    if (sc) {
      const toks = tokensIn(els, sc);
      let named: Land = null;
      if (r.focus === "mine") named = landOn(toks.filter((t) => deps.current.movable(t.el)).map((t) => boxOf(t.el)));
      else if (r.focus) {
        const who = r.focus.account;
        named = landOn(
          toks
            .filter((t) => {
              const note = tokenNote(t.node);
              return note !== null && (w.editors(note) ?? []).includes(who);
            })
            .map((t) => boxOf(t.el)),
        );
      }
      // A call on the rail lands on the game master's place (2026-11-20),
      // a teleport on the box her token has here (teleportFarMove.ts).
      at = landingOf(r, railed, named);
    }
    deps.current.land(sc ? sc.id : null, at);
    w.here(sc ? sc.id : null);
    if (r.called) {
      // Her token in another scene (none in this one): which, as she is served it.
      const mineIn = sc && !mine(sc) ? (all.find((x) => x.id !== sc.id && mine(x))?.name ?? null) : null;
      setCalled({ name: sc?.name ?? null, back: r.back, mineIn });
    }
    return undefined;
  }, [w, tick, scenes]);

  // The game master's list, live.
  const [, setHeard] = useState(0);
  const runs = master && w !== undefined && w.runs();
  useEffect(() => (runs && w ? w.watch(() => setHeard((n) => n + 1)) : undefined), [runs, w]);
  let line: WhereLine | null = null;
  const people = runs && w ? w.people() : null;
  if (people && w && open !== null) {
    const board = w.board();
    const { here, elsewhere } = splitPlaces(people, board, open);
    const name = (p: (typeof people)[number], where: string | null): WhereName => ({ id: p.by_id, name: p.name, where, go: p.board === null ? null : () => w.go(p) });
    line = {
      ws,
      here: here.map((p) => name(p, null)),
      elsewhere: elsewhere.map((p) => name(p, placeWords(p, (b, s) => (b === board ? (scenes.find((x) => x.id === s)?.name ?? null) : w.sceneName(b, s)), ws.out, board))),
    };
  }

  const say = (r: Awaited<ReturnType<NonNullable<BoardHost["where"]>["summon"]>>, anyone = false): void => {
    if (!r) return host.status(ws.failed);
    host.status(summonSaid(ws, r, anyone));
  };
  const callAll =
    runs && w && open !== null
      ? {
          label: ws.callAll,
          title: ws.callAllTitle,
          run: () => {
            const v = view();
            playOnCall(w.board(), open, elements, host.lang);
            void w.summon(open, null, v ? [v.x, v.y, v.width, v.height] : null).then((r) => say(r));
          },
        }
      : undefined;

  // Why she sees so little there is no news of a moment: that one stays.
  useReadTime(called !== null && called.mineIn === null ? called : null, "board-called-note", () => setCalled(null));
  const back = (): void => {
    const b = called?.back;
    setCalled(null);
    if (!b || !w) return;
    if (b.board === w.board()) deps.current.land(b.scene, null);
    else w.request({ board: b.board, scene: b.scene, focus: "mine", rect: null, called: false, back: null });
  };
  const notice = called ? (
    <div className="board-bring-note is-on board-called-note" data-testid="board-called-note">
      <span role="status" aria-live="polite" data-testid="board-called-said">
        {ws.summoned(called.name)}
        {called.mineIn !== null && (
          <>
            {" "}
            <span className="board-called-mine" data-testid="board-called-mine">
              {ws.tokenElsewhere(called.mineIn)}
            </span>
          </>
        )}
      </span>
      {called.back && (
        <button type="button" onClick={back} title={ws.backTitle} data-testid="board-called-back">
          <Ico name="arrowLeft" />
          {ws.back}
        </button>
      )}
      <button type="button" onClick={() => setCalled(null)} aria-label={ws.dismiss} title={ws.dismiss} data-testid="board-called-dismiss">
        <Ico name="close" />
      </button>
    </div>
  ) : null;

  return { line, notice, callAll, waiting: () => w?.peek() != null };
}

/** "Call here" for a token (its HUD's ⋯): the players who edit its note, as
 *  this window knows them, to the scene it stands in — else everyone who
 *  sees the board, said so. Null where this window does not call. */
export function callHereFor(host: BoardHost, scenes: readonly PlayScene[], el: El, note: string | null, master: boolean): (() => void) | null {
  const w = host.where;
  if (!master || !w || !w.runs()) return null;
  const centre = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  const sc = sceneHolding(scenes, centre);
  if (!sc) return null;
  const ws = whereStrings(host.lang);
  return () => {
    const who = note ? w.editors(note) : null;
    const anyone = !who || who.length === 0;
    void w.summon(sc.id, anyone ? null : who, roundBox(el)).then((r) => {
      if (!r) return host.status(ws.failed);
      host.status(summonSaid(ws, r, anyone));
    });
  };
}
