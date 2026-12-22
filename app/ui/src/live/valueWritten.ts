// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A card wrote one value of the note through the editor (a sheet's hit
// points): told to who keeps the text shared (`collabValue.ts`).

import { Facet } from "@codemirror/state";

/** `now` was written at `at`, in the place of `was` (empty: the key was not
 *  there). */
export type ValueWritten = (at: number, was: string, now: string) => void;

export const valueWritten = Facet.define<ValueWritten>();
