// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Notas mode's tools (ADR 0124 item 4, step R8), gathered from what the
// board already does with notes (ADR 0090 pins and cards, 0110's secret
// pins and *Revelar…*): no new act, only a new place for each.
//
// - *Alfinete*: a note chosen, pinned at the view's middle on the map there
//   (the maps tools' *Fixar uma nota aqui…*).
// - *Nova nota aqui*: a note made in the board's folder, then pinned there
//   (on no map: its card).
// - *Cartão*: a note chosen, its card at the view's middle — as a card, the
//   drop's question (*Token, cartão ou alfinete?*) is for drops.
// - *Esconder*: the selected card or pin made secret, or not (the card's
//   *Secreto* of the maps tools).
// - *Revelar…*: the selected secret pin shown to the whole table or chosen
//   players (0110 R1/R2).
//
// What is selected comes from Notas mode itself: a click on a card or a
// pin selects it (and opens its note beside, as before).

import { type RefObject, useEffect, useState } from "react";
import { pinMapAt } from "./maps";
import { type CanvasNode, type El, isPin, isSecret, newNode, nodeData } from "./model";
import { type BoardHost } from "./types";
import { randomId } from "./util";
import { railStrings } from "./railStrings";

/** What the board gives Notas mode (`view.tsx`). */
export type NotesActs = {
  pin: () => Promise<void>;
  card: () => Promise<void>;
  create: () => Promise<void>;
  secret: (id: string) => void;
};

type Deps = {
  api: RefObject<{ getSceneElements: () => readonly unknown[] } | null>;
  host: BoardHost;
  center: () => [number, number];
  add: (node: CanvasNode) => void;
  maps: { pin: (path: string, at: readonly [number, number], map: never) => void; pinHere: () => Promise<void>; toggleSecret: (id: string) => void };
};

export function notesActs(d: Deps): NotesActs {
  const els = (): El[] => (d.api.current?.getSceneElements() ?? []) as El[];
  return {
    pin: () => d.maps.pinHere(),
    card: async () => {
      const path = await d.host.pickFile("", { title: railStrings(d.host.lang).notesCardAsk });
      if (path) d.add(newNode("file", path, d.center(), randomId()));
    },
    create: async () => {
      const name = (await d.host.prompt(railStrings(d.host.lang).notesNewAsk, "", false))?.trim();
      if (!name || !d.host.newNote) return;
      const path = await d.host.newNote(name);
      if (!path) return;
      const at = d.center();
      const map = pinMapAt(els(), at[0], at[1]);
      if (map) d.maps.pin(path, at, map as never);
      else d.add(newNode("file", path, at, randomId()));
    },
    secret: (id) => d.maps.toggleSecret(id),
  };
}

/** The note card or pin selected, as Notas mode's tools read it: its id,
 *  whether it is a pin, whether it is secret; null for anything else (a
 *  token, a map, a drawing). */
export function noteOf(e: El | undefined): { id: string; file: string; pin: boolean; secret: boolean } | null {
  if (!e || e.isDeleted) return null;
  const n = nodeData(e);
  if (!n || n.type !== "file" || typeof n.file !== "string" || !n.file.toLowerCase().endsWith(".md")) return null;
  const v = n["verso"];
  if (v && typeof v === "object" && ("token" in v || "scene" in v || "map" in v)) return null;
  return { id: e.id, file: n.file, pin: isPin(n), secret: isSecret(n) };
}

/** The note of what is selected, when the table's players do not see it yet
 *  (its pin is a lock to them): what *Liberar* releases. Followed as notes
 *  are released or hidden, here or elsewhere. */
export function useUnreleased(host: BoardHost, selected: El | undefined): string | null {
  const [, again] = useState(0);
  useEffect(() => host.unreleased?.changed(() => again((n) => n + 1)), [host]);
  const file = noteOf(selected)?.file;
  return file !== undefined && host.unreleased?.is(file) ? file : null;
}
