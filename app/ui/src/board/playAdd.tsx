// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens added without leaving Jogar (ADR 0121 item 13, as requested by the
// maintainer 2026-11-18), for whoever runs the scene:
// - "＋ Token" on Jogar's bar: the app's note picker (the quick switcher),
//   then the note's token put at the middle of what Jogar shows, held
//   inside the scene, on the nearest cell no token stands on, snapped to the
//   scene's cells — one step of the board's history;
// - a note dropped from the file tree onto Jogar's stage is asked "Token ou
//   cartão?" as on the board (dropActions.ts): `stagePoint` reads where the
//   drop fell on the board through Jogar's camera.

import { newTokenFor } from "./tokenFace";
import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject } from "react";
import { sayDone } from "./doneLine";
import { type El, newNode, toElements } from "./model";
import { type Cam, type PlayScene, tokensIn } from "./play";
import { boardPoint, spotFor, viewMiddle } from "./playCards";
import { type PlayStrings } from "./playStrings";
import { noteName, tokenDims, withToken } from "./token";
import { asNewToken, NEW_TOKEN } from "./tokenPlace";
import { tokenStrings } from "./tokenStrings";
import { type BoardHost } from "./types";
import { randomId } from "./util";
import { ext } from "../paths";

/** The point of the board under a point of the screen when it falls on
 *  Jogar's stage (its camera is on the stage: `data-zoom`, `data-scroll`);
 *  null when it does not (the board's own view then reads it). */
export function stagePoint(clientX: number, clientY: number): { x: number; y: number } | null {
  const stage = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>(".board-play-stage");
  const zoom = Number(stage?.dataset["zoom"]);
  const [sx, sy] = (stage?.dataset["scroll"] ?? "").split(",").map(Number);
  if (!stage || !(zoom > 0) || !Number.isFinite(sx) || !Number.isFinite(sy)) return null;
  const r = stage.getBoundingClientRect();
  return boardPoint(clientX, clientY, r.left, r.top, { zoom, scrollX: sx!, scrollY: sy! });
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  ps: PlayStrings;
  touched?: { current: boolean } | undefined;
  /** The keys back to Jogar's stage (⌘Z there takes the token back). */
  focus?: (() => void) | undefined;
};

/** "＋ Token": a note picked, its token at the middle of Jogar's view. */
export function addTokenFromPicker({ api, host, ps, touched, focus }: Deps, scene: PlayScene, cam: Cam, w: number, h: number): void {
  void host.pickFile().then(async (path) => {
    if (!path) return;
    if (ext(path) !== "md") {
      host.status(ps.addTokenNote);
      return;
    }
    // Its public face read from the note first (tokenFace.ts).
    const face = await newTokenFor(host, path);
    const a = api.current;
    if (!a) return;
    const els = a.getSceneElements() as unknown as El[];
    const dims = tokenDims(NEW_TOKEN.size, scene.grid);
    const side = Math.max(dims.width, dims.height);
    const taken = tokensIn(els, scene).map((t) => ({ x: t.el.x, y: t.el.y, width: t.el.width, height: t.el.height }));
    const at = spotFor(viewMiddle(cam, w, h), side, scene.box, taken);
    const node = withToken(asNewToken(newNode("file", path, [at.x, at.y], randomId()), els, host.lang), face);
    const made = restoreElements(toElements({ nodes: [node], edges: [] }) as never, null, { refreshDimensions: false });
    if (made.length === 0) return;
    if (touched) touched.current = true;
    a.updateScene({ elements: [...a.getSceneElementsIncludingDeleted(), ...made], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    sayDone(host.status, tokenStrings(host.lang).tokenMade(noteName(path)));
    focus?.();
  });
}
