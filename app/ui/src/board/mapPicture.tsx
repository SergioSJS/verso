// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture of a scene with vision or fog, guarded from the players
// (ADR 0121 item 9, Q6b; the gate of 2026-11-18, B1). A player is served
// such a scene's map only as masked tiles, but the picture's own file opens
// for whoever sees it in the folder: the one rule (`may()`) answers for it,
// so its access is set the usual way, "Does not see" for the table
// (`host.fogPicture.hide`, as the fog tool's first stroke and the import
// do). Since vision alone covers a scene (2026-11-18), nobody paints fog
// and the fog tool never asks; so the game master is asked here too:
//
// - when vision is turned on for a scene (the quick switch, the scene's
//   dialog: any change of the board that gives a scene vision);
//
// and a chip stays while any such picture is readable, with "Esconder a
// figura". A scene with neither, its picture hidden (an import leaves it so),
// shows the players no map at all: a chip says so while the board is theirs
// to see, with "Mostrar o mapa" (2026-12-22: they had an empty white scene
// and nobody was told). (Jogar's question on opening a scene went with Jogar, ADR 0124
// R7: the board has no opening of a scene to ask on.) Only at a table on a server and for who runs it:
// elsewhere there are no players to keep it from.

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import { type BoardHost } from "./types";
import { type MapGuardStrings, mapGuardStrings } from "./mapPictureStrings";
import { Ico, VttButton } from "./vttUi";
import { type Guarded, readableOf, turnedOn, unshownOf } from "./mapPictureModel";

export { type Guarded, guardedOf, plainOf, shownScenes } from "./mapPictureModel";

type Deps = {
  host: BoardHost;
  /** Who runs the table's scenes, at a table on a server. */
  active: boolean;
  guarded: readonly Guarded[];
  /** The scenes with a map and neither vision nor fog. */
  plain: readonly Guarded[];
  /** The board's scenes, and those with vision now. */
  scenes: ReadonlySet<string>;
  vision: ReadonlySet<string>;
  /** The pause note is shown: the chip stands above it. */
  raised: boolean;
};

export type MapGuard = { box: JSX.Element | null; chip: JSX.Element | null; readable: readonly Guarded[] };

export function useMapGuard({ host, active, guarded, plain, scenes, vision, raised }: Deps): MapGuard {
  const gs: MapGuardStrings = useMemo(() => mapGuardStrings(host.lang), [host.lang]);
  const fp = active ? host.fogPicture : undefined;
  const [hidden, setHidden] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [tick, setTick] = useState(0);
  const [asking, setAsking] = useState<Guarded | null>(null);
  const [boardShown, setBoardShown] = useState(false);
  const guardedRef = useRef(guarded);
  guardedRef.current = guarded;
  const plainRef = useRef(plain);
  plainRef.current = plain;

  // Who sees the pictures, asked again when the pictures or the access change.
  const key = [...guarded, ...plain].map((g) => g.paths.join("\n")).join("\n\n");
  useEffect(() => {
    const ask = fp?.hidden;
    if (!ask || key === "") {
      setHidden((h) => (h.size === 0 ? h : new Map()));
      return;
    }
    let gone = false;
    const paths = [...new Set([...guardedRef.current, ...plainRef.current].flatMap((g) => g.paths))];
    if (plainRef.current.length > 0) void fp.boardShown?.().then((on) => !gone && setBoardShown(on), () => undefined);
    void Promise.all(paths.map((p) => ask(p).catch(() => false))).then((all) => {
      if (!gone) setHidden(new Map(paths.map((p, i) => [p, all[i] === true])));
    });
    return () => {
      gone = true;
    };
  }, [key, tick, fp]);
  useEffect(() => fp?.changed?.(() => setTick((n) => n + 1)), [fp]);

  /** Asks to hide the scene's pictures, unless they are hidden already. */
  const askFor = (id: string): void => {
    const g = guardedRef.current.find((x) => x.id === id);
    const ask = fp?.hidden;
    if (!g || !fp) return;
    if (!ask) return setAsking(g);
    void Promise.all(g.paths.map((p) => ask(p).catch(() => false))).then((all) => {
      if (!all.every(Boolean)) setAsking(g);
    });
  };
  const askRef = useRef(askFor);
  askRef.current = askFor;

  // Vision turned on for a scene (any change that gives a scene vision).
  const was = useRef<{ scenes: ReadonlySet<string>; vision: ReadonlySet<string> } | null>(null);
  useEffect(() => {
    const on = turnedOn(was.current, vision);
    was.current = { scenes, vision };
    if (!fp) return;
    // The scene's pictures as the board has them a moment later.
    if (on.length > 0) window.setTimeout(() => askRef.current(on[0]!), 0);
  }, [vision, scenes, fp]);

  const hide = (g: Guarded): void => {
    setAsking(null);
    if (!fp) return;
    void Promise.all(g.paths.map((p) => fp.hide(p).catch(() => false))).then((all) => {
      host.status(all.every(Boolean) ? gs.hidden(g.name) : gs.failed);
      setTick((n) => n + 1);
    });
  };

  const show = (all: readonly Guarded[]): void => {
    const put = fp?.show;
    if (!put) return;
    const paths = [...new Set(all.flatMap((g) => g.paths))];
    void Promise.all(paths.map((p) => put(p).catch(() => false))).then((done) => {
      host.status(done.every(Boolean) ? gs.shown(all.map((g) => g.name).join(", ")) : gs.showFailed);
      setTick((n) => n + 1);
    });
  };

  const readable = fp ? readableOf(guarded, hidden) : [];
  const unshown = fp?.show && boardShown ? unshownOf(plain, hidden) : [];
  const box = asking ? (
    <div className="board-map-guard-ask" role="alertdialog" aria-label={gs.ask(asking.name)} data-testid="board-map-guard-ask">
      <span className="board-map-guard-text">{gs.ask(asking.name)}</span>
      <span className="board-map-guard-acts">
        <VttButton icon="eyeOff" label={gs.hide} primary onClick={() => hide(asking)} testId="board-map-guard-hide" />
        <VttButton
          icon="close"
          label={gs.keep}
          onClick={() => setAsking(null)}
          testId="board-map-guard-keep"
        />
      </span>
    </div>
  ) : null;
  const first = readable[0];
  const chip =
    first && !asking ? (
      <div className={`board-map-guard-chip${raised ? " is-raised" : ""}`} role="status" title={gs.warnTitle} data-testid="board-map-guard-chip" data-scenes={readable.map((g) => g.id).join(" ")}>
        <Ico name="alert" />
        <span className="board-map-guard-text">{gs.warn(readable.map((g) => g.name).join(", "))}</span>
        <VttButton icon="eyeOff" label={gs.hide} onClick={() => readable.forEach((g) => hide(g))} testId="board-map-guard-chip-hide" />
      </div>
    ) : unshown.length > 0 && !asking ? (
      <div className={`board-map-guard-chip${raised ? " is-raised" : ""}`} role="status" title={gs.unshownTitle} data-testid="board-map-unshown-chip" data-scenes={unshown.map((g) => g.id).join(" ")}>
        <Ico name="alert" />
        <span className="board-map-guard-text">{gs.unshown(unshown.map((g) => g.name).join(", "))}</span>
        <VttButton icon="eye" label={gs.show} onClick={() => show(unshown)} testId="board-map-unshown-show" />
      </div>
    ) : null;
  return { box, chip, readable };
}
