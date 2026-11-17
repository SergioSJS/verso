// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's move refused, said where the player looks (ADR 0121 T10's
// answer, "blocked" or "paused", never where the wall is): a short line
// over the board or the play view for a few seconds, besides the polite
// live region it always was. Found by the screenshots of 2026-11-17: the
// refusal was only a tiny line of the status bar.

import { type JSX, useEffect, useState } from "react";
import { type MoveStrings } from "./moveStrings";

/** How long the line stays, in ms. */
const SHOWN_MS = 4000;

export function MoveNotice({ said, ms, testId }: { said: { text: string; n: number }; ms: MoveStrings; testId: string }): JSX.Element {
  const [shown, setShown] = useState(false);
  const refusal = said.text !== "" && [ms.blocked, ms.paused, ms.refused].includes(said.text);
  useEffect(() => {
    if (!refusal) {
      setShown(false);
      return;
    }
    setShown(true);
    const t = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [said.n, refusal]);
  return (
    <p className={`board-move-notice${shown ? " is-shown" : ""}`} role="status" aria-live="polite" data-testid={testId} data-n={said.n} data-shown={shown ? "1" : "0"}>
      {said.text}
    </p>
  );
}
