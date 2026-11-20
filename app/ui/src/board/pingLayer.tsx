// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pings on the board (ADR 0124; `ping.ts` is the rule): this window's
// own, at once, and the others' as the room tells them — an expanding ring
// and the pinger's name at a point of a scene, for about two seconds, told
// politely to a screen reader ("Ana marcou um ponto"). With reduced
// motion the ring does not grow; it shows and fades. Nothing is written:
// a presence. A ping of the others shows only inside a scene this window
// has, at a point inside it (a player's board holds what she is served).

import { type JSX, type RefObject, useEffect, useRef, useState } from "react";
import { type PlayScene } from "./play";
import { PING, PingsSeen, type Shown } from "./ping";
import { type RailStrings } from "./railStrings";
import { type ViewNow } from "./sceneDraw";
import { type BoardHost } from "./types";

type Deps = {
  host: BoardHost;
  rs: RailStrings;
  scenes: readonly PlayScene[];
  live: RefObject<ViewNow>;
  watch?: ((cb: (v: ViewNow) => void) => () => void) | undefined;
};

const ME = "\u0000me";

export function usePings({ host, rs, scenes, live, watch }: Deps): { layer: JSX.Element; ping: (scene: PlayScene, at: { x: number; y: number }) => void } {
  const seen = useRef(new PingsSeen());
  const [shown, setShown] = useState<Shown[]>([]);
  const [said, setSaid] = useState("");
  const [, setView] = useState(0);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const names = useRef(new Map<string, string>());
  // Each ping shown is looked at again once its time is up, whatever else
  // runs (a timer of its own: the interval below may be put off).
  const refresh = (): void => {
    setShown(seen.current.live(performance.now()));
    window.setTimeout(() => setShown(seen.current.live(performance.now())), PING.showMs + 60);
  };

  // The others' pings, as the room tells them; one already there is old.
  useEffect(() => {
    const room = host.room;
    if (!room) return;
    for (const [id, person] of room.people()) if (person.ping) seen.current.known(id, person.ping);
    return room.watchPeople(() => {
      let fresh = "";
      for (const [id, person] of room.people()) {
        if (!person.ping) continue;
        if (seen.current.take(id, person.ping, scenesRef.current, performance.now(), person.color.stroke)) {
          names.current.set(id, person.username);
          fresh = person.username;
        }
      }
      if (fresh) {
        setSaid(rs.pingOf(fresh));
        refresh();
      }
    });
  }, [host.room, rs]);

  // Gone after their time (looked at a few times a second while any is
  // shown); drawn again while the view moves under them.
  const any = shown.length > 0;
  const watchRef = useRef(watch);
  watchRef.current = watch;
  useEffect(() => {
    if (!any) return;
    const t = window.setInterval(() => {
      const now = seen.current.live(performance.now());
      setShown((was) => (was.length === now.length ? was : now));
    }, 200);
    const off = watchRef.current?.(() => setView((n) => n + 1));
    return () => {
      window.clearInterval(t);
      off?.();
    };
  }, [any]);

  const ping = (scene: PlayScene, at: { x: number; y: number }): void => {
    const n = Date.now();
    seen.current.take(ME, { scene: scene.id, at: [at.x, at.y], n }, scenesRef.current, performance.now());
    names.current.set(ME, rs.you);
    setSaid(rs.pinged);
    refresh();
    host.room?.ping?.(scene.id, [at.x, at.y]);
  };

  const v = live.current;
  const layer = (
    <div className="board-pings" aria-hidden={shown.length === 0 ? "true" : undefined} data-testid="board-pings">
      {v && v.zoom > 0
        ? shown.map((s) => (
            <div
              key={`${s.who}-${s.ping.n}`}
              className={`board-ping${s.who === ME ? " is-mine" : ""}`}
              data-testid="board-ping"
              style={{ left: `${(s.ping.at[0] + v.scrollX) * v.zoom}px`, top: `${(s.ping.at[1] + v.scrollY) * v.zoom}px`, ...(s.color ? { ["--ping" as string]: s.color } : {}) }}
            >
              <span className="board-ping-ring" />
              <span className="board-ping-ring is-late" />
              <span className="board-ping-dot" />
              <span className="board-ping-name">{names.current.get(s.who) ?? ""}</span>
            </div>
          ))
        : null}
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-ping-said">
        {said}
      </span>
    </div>
  );
  return { layer, ping };
}
