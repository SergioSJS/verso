// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board with a scene that no player of the table sees says so to who runs
// it, with the way to show it (the play test of 2026-12-22: a new board is
// hidden, its header said "0/2", and "Ana (fora de cena)" was all the game
// master read). The way is the one access dialog: nothing is shown by this
// notice itself. Put away, it stays away for this board while the window is
// open: a board may be kept from them on purpose.

import { type JSX, useEffect, useState } from "react";
import type { BoardHost } from "./types";
import { boardUnseenStrings } from "./boardUnseenStrings";
import { Ico, VttButton } from "./vttUi";

/** The boards whose notice was put away in this window. */
const away = new Set<string>();

export function useBoardUnseen(host: BoardHost, active: boolean): JSX.Element | null {
  const shown = active ? host.shownTo : undefined;
  const path = host.path();
  const [unseen, setUnseen] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!shown) return setUnseen(false);
    let gone = false;
    let turn = 0;
    const ask = (): void => {
      const n = ++turn;
      // Not known (no answer, no player yet): nothing is said.
      void shown.anyone().then(
        (yes) => !gone && n === turn && setUnseen(yes === false),
        () => !gone && n === turn && setUnseen(false),
      );
    };
    ask();
    const stop = shown.changed(ask);
    return () => {
      gone = true;
      stop();
    };
  }, [shown, path]);
  if (!shown || !unseen || away.has(path)) return null;
  const bs = boardUnseenStrings(host.lang);
  return (
    <div className="board-map-guard-chip" role="status" data-testid="board-unseen">
      <Ico name="eyeOff" />
      <span className="board-map-guard-text">{bs.unseen}</span>
      <VttButton icon="eye" label={bs.show} title={bs.showTitle} onClick={shown.show} testId="board-unseen-show" />
      <VttButton
        icon="close"
        compact
        label={bs.away}
        onClick={() => {
          away.add(path);
          setTick((n) => n + 1);
        }}
        testId="board-unseen-away"
      />
    </div>
  );
}
