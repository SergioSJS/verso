// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The player window on the board (ADR 0121 T7b'; ADR 0124 step R6, the
// maintainer's answer 1 of 2026-11-19: "mostra como está para jogador").
// The lens's page opened for a screen (`play/lensPage.ts`) is the board
// itself as the chosen player is served it — every answer the server's for
// her, none worked out here — read-only, in Tokens mode with no rail: the
// canvas pans and zooms, nothing is selected, moved or written. It fills the
// page (css/sceneplay.css hides the app's frame and Excalidraw's own tools),
// says whose eyes it shows in a small corner, has full screen (F), lands on
// the scene it was opened for (else the first it is served) and follows
// "Trazer todos aqui" with no question (`tableLayer.tsx`). It never offers a
// way back: there is no board to go back to, and nobody at the TV to press it.

import { type JSX, type RefObject, useEffect, useRef, useState } from "react";
import { type Cam, type PlayScene } from "./play";
import { type Watch } from "./mapsView";
import { resizedCam, sameCam } from "./playCam";
import { type PlayStrings } from "./playStrings";
import { type Box } from "./scene";
import { type ViewNow } from "./sceneDraw";
import { Ico } from "./vttUi";

/** This page is the player window: whose eyes, and the scene asked for. */
export const tvOf = (): { name: string; scene: string | null } | null => {
  const d = document.documentElement.dataset;
  return d["playWindow"] === "1" ? { name: d["playAs"] ?? "", scene: d["playScene"] || null } : null;
};

type Props = {
  ps: PlayStrings;
  name: string;
  scenes: readonly PlayScene[];
  /** The scene the game master opened it for. */
  scene: string | null;
  live: RefObject<ViewNow>;
  watch: Watch | undefined;
  /** The camera that shows a rectangle whole in a view of this size. */
  fit: (rect: Box, w: number, h: number) => Cam;
  /** The board's camera set, at once. */
  aim: (c: Cam) => void;
};

export function TvChrome({ ps, name, scenes, scene, live, watch, fit, aim }: Props): JSX.Element {
  const [full, setFull] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const sync = (): void => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const toggleRef = useRef(toggleFull);
  toggleRef.current = toggleFull;
  // F: full screen, from anywhere on the page (nothing here types).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        toggleRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // The first sight: the scene it was opened for, else the first it is
  // served, fitted; again when the scene it shows goes and another comes.
  const shown = useRef<string | null>(null);
  const landed = useRef<{ box: Box; cam: Cam } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (shown.current && scenes.some((s) => s.id === shown.current)) return;
    const sc = scenes.find((s) => s.id === scene) ?? scenes[0];
    if (!sc) {
      shown.current = null;
      return;
    }
    const v = live.current;
    if (!v || v.width <= 0) {
      const t = window.setTimeout(() => setTries((n) => n + 1), 100);
      return () => window.clearTimeout(t);
    }
    shown.current = sc.id;
    const cam = fit(sc.box, v.width, v.height);
    landed.current = { box: sc.box, cam };
    aim(cam);
  }, [scenes, scene, tries]);

  // Full screen, or the window dragged larger: the scene landed on is fitted
  // again; a view moved since keeps what is in its middle. The map stood in
  // a corner of the screen, at the size of the window it opened in
  // (2026-12-22).
  useEffect(() => {
    let was: ViewNow | null = null;
    return watch?.((v) => {
      const from = was;
      was = v;
      if (!from || v.width <= 0 || from.width <= 0 || (from.width === v.width && from.height === v.height)) return;
      const cam = { zoom: from.zoom, scrollX: from.scrollX, scrollY: from.scrollY };
      const l = landed.current;
      if (l && sameCam(cam, l.cam)) {
        l.cam = fit(l.box, v.width, v.height);
        aim(l.cam);
      } else aim(resizedCam(cam, { w: from.width, h: from.height }, { w: v.width, h: v.height }));
    });
  }, [watch]);

  return (
    <>
      <div className="board-tv-bar" data-testid="board-tv-bar">
        <span className="board-tv-as" data-testid="board-tv-as">
          {ps.asPlayer(name)}
        </span>
        <button type="button" className="board-tv-full" aria-label={full ? ps.exitFullscreen : ps.fullscreen} title={`${full ? ps.exitFullscreen : ps.fullscreen} (F)`} aria-pressed={full} onClick={toggleFull} data-testid="board-tv-full">
          <Ico name="maximize" />
        </button>
      </div>
      {scenes.length === 0 && (
        <div className="board-tv-wait" role="status" data-testid="board-tv-wait">
          <p>{ps.waiting}</p>
        </div>
      )}
    </>
  );
}
