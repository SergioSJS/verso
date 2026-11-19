// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's move refused, said where the player looks (ADR 0121 T10's
// answer, "blocked" or "paused", never where the wall is): a short line
// over the board or the play view for a few seconds, besides the polite
// live region it always was. Found by the screenshots of 2026-11-17: the
// refusal was only a tiny line of the status bar. A drag that starts, or a
// move accepted, puts the line away (it lay over the next, accepted move).
// So does the next press or key anywhere (the maintainer's test of
// 2026-11-18: "Bloqueado" stayed in the status bar after accepted steps,
// and over the board when the Névoa tool opened): the status bar's copy of
// the refusal goes with it.

import { type JSX, useEffect, useRef, useState } from "react";
import { type MoveStrings, isRefusedMoveLine } from "./moveStrings";

/** How long the line stays, in ms. */
const SHOWN_MS = 4000;

/** The status bar's copy of a refused move, put away (any other words stay). */
export function clearRefusedStatus(): void {
  const status = typeof document !== "undefined" ? document.getElementById("status") : null;
  if (status && isRefusedMoveLine(status.textContent ?? "")) status.textContent = "";
}

const MODIFIER = /^(Shift|Control|Alt|Meta|CapsLock|Fn)$/;

export function MoveNotice({ said, ms, testId, hush = 0 }: { said: { text: string; n: number }; ms: MoveStrings; testId: string; hush?: number }): JSX.Element {
  const [shown, setShown] = useState(false);
  // Any refusal, "Torre está pausada pelo mestre." too (a shown point into
  // a paused scene; the real table of 2026-11-19: it was told a screen
  // reader only), in either language.
  const refusal = isRefusedMoveLine(said.text);
  // What was said before this line was drawn is old: the board's line,
  // drawn again as Play gives way to a tool, never says Play's refusal.
  const first = useRef(said.n);
  useEffect(() => {
    if (!refusal || said.n === first.current) {
      setShown(false);
      return;
    }
    setShown(true);
    const t = window.setTimeout(() => setShown(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, [said.n, refusal]);
  // A new drag, or a move accepted, puts an old refusal away (the gate's D11).
  useEffect(() => {
    if (hush > 0) {
      setShown(false);
      clearRefusedStatus();
    }
  }, [hush]);
  // The next press or key: a step, a drag, a tool opened. A refusal that
  // answers it comes after, and is said again.
  useEffect(() => {
    const away = (e: Event): void => {
      if (e instanceof KeyboardEvent && MODIFIER.test(e.key)) return;
      setShown(false);
      clearRefusedStatus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", away, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", away, true);
    };
  }, []);
  return (
    <p className={`board-move-notice${shown ? " is-shown" : ""}`} role="status" aria-live="polite" data-testid={testId} data-n={said.n} data-shown={shown ? "1" : "0"}>
      {said.text}
    </p>
  );
}
