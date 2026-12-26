// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's token stopped on a teleport that did not take it, told to who
// runs the table (the play test of 2026-12-22: stairs to a hidden scene
// refused her token with a wall's words, and nobody told the game master).
// To her the point is an ordinary cell, with no word, as the server judges
// it: anything said would tell her there is something there. In his window,
// which has every point, a line says where it leads and why it did not take
// her — the scene there is hidden, or she does not see that board — so that
// he shows it, or not. Never in the player window (the TV), and never of a
// token he moved himself: his own moves cross.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { commands } from "../bindings";
import { isHidden } from "./hidden";
import { type El } from "./model";
import type { Rect } from "./moveJudge";
import { type PlayScene, busy } from "./play";
import { scenesOf } from "./playedScenes";
import { rectOf } from "./stairsTaken";
import { shownName, tokenNote, tokensOf } from "./token";
import { boardName, farAfter } from "./teleportFar";
import { farSceneHidden, shutScene } from "./teleportShutModel";
import { teleportStrings } from "./teleportStrings";
import type { BoardHost } from "./types";

/** How long the line stays in sight, in ms (it stays in the live region). */
const SHOWN_MS = 8000;

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  elements: readonly El[];
  scenes: readonly PlayScene[];
  /** This window runs the scenes, and is no player window. */
  on: boolean;
  /** The token this window just moved. */
  lastMoved: () => string | null;
};

export function useTeleportShut({ api, host, elements, scenes, on, lastMoved }: Deps): JSX.Element | null {
  const ts = useMemo(() => teleportStrings(host.lang), [host.lang]);
  /** Where each token stood when last looked at. */
  const stood = useRef<Map<string, Rect> | null>(null);
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const [shown, setShown] = useState(false);
  const say = (text: string): void => setSaid((s) => ({ text, n: s.n + 1 }));
  useEffect(() => {
    if (!on) {
      stood.current = null;
      return;
    }
    // His own drag: looked at once he lets go, from where it began.
    if (busy(api.current?.getAppState())) return;
    const before = stood.current;
    const tokens = tokensOf(elements);
    stood.current = new Map(tokens.map(({ el }) => [el.id, rectOf(el)]));
    // At a table only: whose play it is may be known a moment late.
    if (!before || host.where?.runs() !== true) return;
    for (const { el, node } of tokens) {
      const from = before.get(el.id);
      const to = rectOf(el);
      if (!from || (from[0] === to[0] && from[1] === to[1]) || lastMoved() === el.id) continue;
      const played = scenesOf(elements);
      const name = shownName(node);
      const near = shutScene(played, (id) => elements.some((e) => e.id === id && isHidden(e)), from, to);
      if (near) {
        say(ts.shutScene(name, scenes.find((s) => s.id === near)?.name ?? ""));
        continue;
      }
      const far = farAfter(played, from, to);
      if (!far) continue;
      const note = tokenNote(node);
      const blind = host.where?.blind?.(far.board, note ? (host.where.editors(note) ?? null) : null) ?? [];
      if (blind.length > 0) {
        say(ts.shutBoard(name, boardName(far.board), blind));
        continue;
      }
      // They see that board: its scene may be hidden there.
      void commands.readText(far.board).then((r) => {
        const scene = r.status === "ok" ? farSceneHidden(r.data.text, far.to) : null;
        if (scene !== null) say(ts.shutScene(name, scene || boardName(far.board)));
      });
    }
  }, [elements, on]);
  useEffect(() => {
    if (said.n === 0) return;
    setShown(true);
    const t = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [said.n]);
  if (!on) return null;
  return (
    <p className={`board-move-notice board-teleport-notice${shown ? " is-shown" : ""}`} role="status" aria-live="polite" data-testid="board-teleport-shut" data-n={said.n}>
      {said.text}
    </p>
  );
}
