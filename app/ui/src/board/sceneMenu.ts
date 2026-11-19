// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Fazer uma cena" in the board's right-click menu (the polish round of
// 2026-11-19): where the maintainer first looked for it. Excalidraw's own
// menu gets one more item while the one element selected — a picture, a
// frame — offers a scene (sceneEntry.ts), as "Esconder dos jogadores" is
// added (hiddenLayer.tsx). A map marked by an earlier version is locked and
// cannot be selected: a right-click on it offers "Transformar em cena". A
// picture card's right-click opens the window's own picture menu (main.ts),
// which asks the board for its items first (`verso-card-menu`).

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useRef } from "react";

/** What the menu offers now: its words and its act; null: nothing. `at` is
 *  where the menu was asked for, in the board's units. */
export type MenuEntry = (at: { x: number; y: number } | null) => { label: string; title: string; run: () => void } | null;

/** What a card offers by its id; null: nothing. */
export type CardEntry = (id: string) => { label: string; title: string; run: () => void } | null;

export function useSceneMenu(container: RefObject<HTMLDivElement | null> | undefined, api: RefObject<ExcalidrawImperativeAPI | null>, entry: MenuEntry, card: CardEntry): void {
  const entryRef = useRef(entry);
  entryRef.current = entry;
  const cardRef = useRef(card);
  cardRef.current = card;
  useEffect(() => {
    const c = container?.current;
    if (!c) return;
    let at: { x: number; y: number } | null = null;
    const asked = (e: MouseEvent): void => {
      const a = api.current;
      at = a ? viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState()) : null;
    };
    const put = (): void => {
      const menu = c.querySelector<HTMLElement>(".context-menu");
      if (!menu || menu.querySelector("[data-verso-scene]")) return;
      const got = entryRef.current(at);
      if (!got) return;
      const li = document.createElement("li");
      li.dataset["versoScene"] = "";
      li.dataset["testid"] = "board-menu-scene";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "context-menu-item";
      b.title = got.title;
      const label = document.createElement("div");
      label.className = "context-menu-item__label";
      label.textContent = got.label;
      b.append(label);
      b.addEventListener("click", () => {
        api.current?.updateScene({ appState: { contextMenu: null } as never });
        got.run();
      });
      li.append(b);
      // First: what the menu was opened for.
      menu.prepend(li);
    };
    const cardMenu = (e: Event): void => {
      const id = (e.target as Element | null)?.closest?.("[data-card]")?.getAttribute("data-card");
      const got = id ? cardRef.current(id) : null;
      if (got) (e as CustomEvent<{ items: unknown[] }>).detail.items.push([got.label, got.run, "grid"]);
    };
    c.addEventListener("contextmenu", asked, true);
    c.addEventListener("verso-card-menu", cardMenu);
    const mo = new MutationObserver(put);
    mo.observe(c, { childList: true, subtree: true });
    return () => {
      c.removeEventListener("contextmenu", asked, true);
      c.removeEventListener("verso-card-menu", cardMenu);
      mo.disconnect();
    };
  }, [container, api]);
}
