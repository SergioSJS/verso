// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens added without leaving the table (ADR 0121 item 13, as requested by
// the maintainer 2026-11-18), for whoever runs the scene: "＋ Token" in the
// rail's Tokens mode (tableLayer.tsx) opens the app's note picker (the
// quick switcher), then puts the note's token at the middle of the board's
// view, held inside the scene, on the nearest cell no token stands on,
// snapped to the scene's cells — one step of the board's history.

import { newTokenFor } from "./tokenFace";
import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject } from "react";
import { sayDone } from "./doneLine";
import { type El, newNode, toElements } from "./model";
import { type Cam, type PlayScene, tokensIn } from "./play";
import { spotFor, viewMiddle } from "./playCards";
import { type PlayStrings } from "./playStrings";
import { noFace, noteName, tokenDims, withToken } from "./token";
import { asNewToken, NEW_TOKEN, tokenBox } from "./tokenPlace";
import { tokenStrings } from "./tokenStrings";
import { type BoardHost } from "./types";
import { randomId } from "./util";
import { ext } from "../paths";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  ps: PlayStrings;
  touched?: { current: boolean } | undefined;
  /** The keys back to the rail's Tokens mode (⌘Z there takes the token back). */
  focus?: (() => void) | undefined;
};

/** "＋ Token": a note picked, its token at the middle of the board's view. */
export function addTokenFromPicker({ api, host, ps, touched, focus }: Deps, scene: PlayScene, cam: Cam, w: number, h: number): void {
  void host.pickFile("", { notes: true, title: ps.addTokenPick }).then(async (path) => {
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
    const middle = (p: { x: number; y: number }): { x: number; y: number } => {
      const b = tokenBox(els, p, NEW_TOKEN.size, host.lang);
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const at = spotFor(viewMiddle(cam, w, h), side, scene.box, taken, middle);
    const node = withToken(asNewToken(newNode("file", path, [at.x, at.y], randomId()), els, host.lang), face);
    const made = restoreElements(toElements({ nodes: [node], edges: [] }) as never, null, { refreshDimensions: false });
    if (made.length === 0) return;
    if (touched) touched.current = true;
    // Selected, so it is the one told from its neighbours of the same face.
    a.updateScene({ elements: [...a.getSceneElementsIncludingDeleted(), ...made], appState: { selectedElementIds: { [made[0]!.id]: true } } as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    const unseen = noFace(face) && (host.tokens?.unseen?.(path) ?? false);
    sayDone(host.status, unseen ? ps.addTokenUnseen(noteName(path)) : tokenStrings(host.lang).tokenMade(noteName(path)));
    focus?.();
  });
}
