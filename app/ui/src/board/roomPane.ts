// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board as a room's pane (view.tsx, moved out to keep that file under
// the size limit, Fable 2026-11-21 board-ui M15): the others' changes come
// in as the room's, merged over what this window is changing right now
// (roomModel.ts), never counted as this person's edit; the others are drawn
// where they are.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { type El } from "./model";
import { type BoardState, remoteScene } from "./roomModel";
import { keepShown, type ShownTracing, tracingLook } from "./tracing";
import { type BoardPane, type BoardPerson, type BoardRoomLink } from "./types";
import { type Seen, shownPeople } from "./cursorLabels";

type Deps = {
  /** The elements a canvas draws (view.tsx `drawnOf`). */
  draw?: (doc: import("./model").CanvasDoc) => El[];
  api: RefObject<ExcalidrawImperativeAPI | null>;
  /** False once the board is unmounting. */
  alive: RefObject<boolean>;
  born: { fromRoom: (ids: readonly string[]) => void };
  room: BoardRoomLink | undefined;
  shownTrace: RefObject<ShownTracing<ExcalidrawElement>>;
  own: (update: (a: ExcalidrawImperativeAPI) => void) => void;
};

/** The pane, and `stop`: the board unmounts, its cursors' fade ends (Fable
 *  2026-11-22 ui M11: the fade's timer outlived the board). */
export function roomPane({ api, alive, born, room, shownTrace, own, draw }: Deps): BoardPane & { stop: () => void } {
  // The others' cursors: a name fades when its cursor stays still, one's
  // own other device is not drawn (cursorLabels.ts, UX 7 of 2026-11-21).
  const seen: Seen = new Map();
  let last: Map<string, BoardPerson> = new Map();
  let fade: number | undefined;
  const showPeople = (people: Map<string, BoardPerson>): void => {
    last = people;
    window.clearTimeout(fade);
    const shown = shownPeople(people, room?.me ?? "", seen, Date.now());
    api.current?.updateScene({ collaborators: shown.people as never });
    if (shown.next !== null && alive.current) fade = window.setTimeout(() => showPeople(last), shown.next + 20);
  };
  return {
    apply: (remote, background, gone) => {
      born.fromRoom(remote.map((e) => e.id));
      const a = api.current;
      // Not up yet: it is drawn from the room's elements as they are.
      if (!a || !alive.current) return remote.map((e) => e.id);
      // The scene merged (what this window is changing right now kept),
      // and what of the board's state names an element the room deleted
      // let go — a selection, a group, a line — in the same change.
      const { elements: merged, appState: fixed } = remoteScene(
        a.getSceneElementsIncludingDeleted() as unknown as El[],
        remote,
        a.getAppState() as unknown as BoardState,
        (e) => room?.mine(e) ?? false,
        gone,
      );
      const appState = { ...fixed, ...(background !== undefined ? { viewBackgroundColor: background ?? "transparent" } : {}) };
      // Committed at once. Excalidraw changes its scene there and then,
      // but its state only when React renders, in a task of its own: in
      // between, a key or a pointer handled — Delete on the selection, a
      // press — read the deleted element still selected, and a render
      // for them drew it so ("[NONDELETED][INVARIANT] getSelectedElements
      // skipping deleted selected element", the board stress test,
      // 2026-10-14). Called from a task of the room's own (`pull`), never
      // from inside a render.
      // A traced element the others changed, shown here, stays shown.
      const remoteIds = new Set(remote.map((e) => e.id));
      const drawn = keepShown(merged as unknown as ExcalidrawElement[], remoteIds, shownTrace.current, (e) => newElementWith(e, tracingLook(true)));
      flushSync(() =>
        own((b) =>
          b.updateScene({
            elements: drawn as never,
            ...(Object.keys(appState).length > 0 ? { appState: appState as never } : {}),
            captureUpdate: CaptureUpdateAction.NEVER,
          }),
        ),
      );
      // Taken: the room's version is what the board now holds — the
      // same object, or a copy of it with its index repaired, at the same
      // version and nonce (roomModel.ts `repairedIndices`).
      const now = new Map(merged.map((e) => [e.id, e] as const));
      const took = remote
        .filter((e) => {
          const m = now.get(e.id);
          return m === e || (m !== undefined && m["version"] === e["version"] && m["versionNonce"] === e["versionNonce"]);
        })
        .map((e) => e.id);
      for (const id of gone?.keys() ?? []) if (now.get(id)?.isDeleted ?? true) took.push(id);
      return took;
    },
    people: (people) => showPeople(people),
    ...(draw ? { draw } : {}),
    stop: () => window.clearTimeout(fade),
  };
}
