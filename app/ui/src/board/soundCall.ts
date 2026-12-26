// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *Tocar ao chamar* (ADR 0124 item 11, as Foundry's *Activate* starts the
// scene's playlist): bringing everyone to a scene starts its sound, when
// the scene has one and its switch is on (on unless turned off), and it
// does not play already (an effect played once and ended plays again). The game master's window alone (`may(Play)`).

import { type El, nodeData } from "./model";
import { sceneOf } from "./scene";
import { soundOf } from "./sounds";
import { askUnheard } from "../table/sound/ask";
import { playAmbience, runsAmbience, soundingAt } from "../table/sound/ambience";

/** Start the sound of `scene` (its group node among `elements`) of `board`. */
export function playOnCall(board: string | null, scene: string, elements: readonly El[], lang: string): void {
  if (!board || !runsAmbience()) return;
  const el = elements.find((e) => e.id === scene);
  const rec = el ? sceneOf(nodeData(el) as Parameters<typeof sceneOf>[0], lang) : null;
  const s = rec ? soundOf(rec) : null;
  if (!s || !s.call) return;
  const at = { board, scene };
  // Played already and not past its end (an effect that ended is played again, sound-web I1).
  if (soundingAt(at)) return;
  void playAmbience(at, s.src, { loop: s.loop, volume: s.volume }, askUnheard);
}
