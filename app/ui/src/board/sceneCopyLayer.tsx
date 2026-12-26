// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene copied whole, in the window (ADR 0121, the copy and paste of a
// scene, 2026-11-19; the pass itself is sceneCopy.ts). Three parts:
//
// - Excalidraw's `onDuplicate` (a paste, ⌘D, an Alt-drag, the context
//   menu's Duplicate): the copy made a scene of its own inside the
//   duplication, so the same undo step and the same change to the room
//   hold it — no version of the copy without its fog ever leaves the
//   window;
// - the copy's clipboard: a copy that holds a scene carries its fog items
//   too (they are locked and not the frame's children, so Excalidraw leaves
//   them out). Excalidraw writes the clipboard itself, inside the `copy`
//   event; this window's listener runs first and has that write add them;
// - one line over the board saying what happened (teleports unlinked, a
//   copy covered, a fog stroke refused), with "Use as this scene's map"
//   for a map card pasted into another scene.

import { CaptureUpdateAction, newElementWith, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { boardApp } from "./boardHistory";
import { type El, nodeData } from "./model";
import { CLIPBOARD, type Said, asMapOf, carryFog, cutWith, fixDuplicates, strays } from "./sceneCopy";
import { sceneCopyStrings } from "./sceneCopyStrings";
import { sceneOf } from "./scene";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  container: RefObject<HTMLDivElement | null>;
  lang: string;
  touched: RefObject<boolean>;
  /** Whether this window may set the board's elements right (who runs it). */
  may?: () => boolean;
  /** Whether a note is a player's character (`Duplication.character`). */
  character?: ((note: string) => boolean) | undefined;
};

/** How long the line stays (ms), held while the pointer or focus is on it. */
const SHOWN_MS = 9000;

const newId = (): string => {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join("");
};

const writable = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !["checkbox", "radio", "button", "range"].includes(t.type)));

/** What stands in the scenes selected made their own (`strays`). */
function gather(a: ExcalidrawImperativeAPI, lang: string): void {
  const all = a.getSceneElementsIncludingDeleted() as unknown as El[];
  const picked = a.getAppState().selectedElementIds as Record<string, boolean>;
  const scenes = all.filter((x) => picked[x.id] && x.type === "frame" && !x.isDeleted).map((x) => x.id);
  const fix = new Map(strays(all, scenes, lang).map((f) => [f.id, f.frameId] as const));
  if (fix.size === 0) return;
  a.updateScene({ elements: all.map((e) => (fix.has(e.id) ? newElementWith(e as never, { frameId: fix.get(e.id) } as never) : e)) as never, captureUpdate: CaptureUpdateAction.NEVER });
}

/** The scenes being duplicated now are hidden as they are made
 *  (`duplicateScene`: Excalidraw calls `onDuplicate` inside its action). */
let hiding = false;

/** The scene `id` duplicated whole, as ⌘D does with it selected: the scene's
 *  menu, where a scene is found (2026-12-22: it was only a key, in Desenho,
 *  on the frame's own border). `hide`: the copy is made hidden from the
 *  players. The copy's id; null when the board could not. */
export async function duplicateScene(a: ExcalidrawImperativeAPI, root: Element | null | undefined, id: string, o: { hide: boolean; lang: string }): Promise<string | null> {
  const app = boardApp(root?.querySelector(".excalidraw"));
  const action = app?.actionManager.actions["duplicateSelection"];
  if (!app || !action) return null;
  const turn = (): Promise<void> => new Promise((r) => window.setTimeout(r, 0));
  const picked = (ids: Record<string, true>): void => a.updateScene({ appState: { selectedElementIds: ids, selectedGroupIds: {} } as never });
  picked({ [id]: true });
  await turn();
  gather(a, o.lang);
  await turn();
  const frames = (): string[] => a.getSceneElements().filter((e) => e.type === "frame").map((e) => e.id);
  const before = new Set(frames());
  hiding = o.hide;
  try {
    app.actionManager.executeAction(action, "api");
  } finally {
    hiding = false;
  }
  await turn();
  picked({});
  return frames().find((f) => !before.has(f)) ?? null;
}

export function useSceneCopy({ api, container, lang, touched, may = () => true, character }: Deps): {
  onDuplicate: (next: readonly unknown[], prev: readonly unknown[], data: { duplicateIdToOrigId: Map<string, string>; originalElements: Map<string, unknown> }) => unknown[] | void;
  notice: JSX.Element | null;
} {
  const cs = useMemo(() => sceneCopyStrings(lang), [lang]);
  const [said, setSaid] = useState<Said | null>(null);
  const langRef = useRef(lang);
  langRef.current = lang;
  // A pointer held down on the board: a duplication then is an Alt-drag.
  const down = useRef(false);

  const mayRef = useRef(may);
  mayRef.current = may;
  const characterRef = useRef(character);
  characterRef.current = character;
  const touchedRef = useRef(touched);
  touchedRef.current = touched;

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    // What stands in a selected scene made its own before Excalidraw copies
    // it (`strays`): its own listeners run after these, on the scene as set.
    const settle = (): void => {
      const a = api.current;
      if (a && mayRef.current()) gather(a, langRef.current);
    };
    const key = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "d" && !writable(e.target)) settle();
    };
    const press = (e: PointerEvent): void => {
      if (e.altKey) settle();
      down.current = true;
    };
    const lift = (): void => {
      down.current = false;
    };
    // Excalidraw writes the clipboard in its own `copy` listener (on the
    // document); this one, on the window's capture, runs first and makes
    // that write carry the scenes' fog (sceneCopy.ts `carryFog`). What it
    // asked to write is what it reads back, so Excalidraw's own check holds.
    const copy = (e: ClipboardEvent): void => {
      const a = api.current;
      const dt = e.clipboardData;
      if (!a || !dt || !root.contains(document.activeElement) || writable(e.target)) return;
      settle();
      const board = a.getSceneElements() as unknown as El[];
      const picked = a.getAppState().selectedElementIds as Record<string, boolean>;
      if (!board.some((x) => picked[x.id] && x.type === "frame" && sceneOf(nodeData(x)) !== null)) return;
      const asked = new Map<string, string>();
      const set = dt.setData.bind(dt);
      const get = dt.getData.bind(dt);
      Object.assign(dt, {
        setData: (type: string, value: string): void => {
          asked.set(type, value);
          set(type, type === CLIPBOARD || type === "text/plain" ? carryFog(value, board, langRef.current) : value);
        },
        getData: (type: string): string => asked.get(type) ?? get(type),
      });
      // Only for this event: once it is over, the clipboard's own again.
      window.setTimeout(() => {
        delete (dt as unknown as Record<string, unknown>)["setData"];
        delete (dt as unknown as Record<string, unknown>)["getData"];
      }, 0);
    };
    // A scene cut goes whole (the play test of 2026-12-22: Excalidraw cuts
    // the frame and leaves its map, tokens and fog loose on the board, and
    // the paste then doubled them): copied as ⌘C copies it, then taken off
    // with all that stands in it, one step of the history.
    const cutting = (e: ClipboardEvent): void => {
      const a = api.current;
      const dt = e.clipboardData;
      const focus = document.activeElement;
      if (!a || !root.contains(focus) || writable(e.target)) return;
      settle();
      if (!dt || !focus || !mayRef.current()) return;
      const board = a.getSceneElements() as unknown as El[];
      const picked = a.getAppState().selectedElementIds as Record<string, boolean>;
      const scenes = new Set(board.filter((x) => picked[x.id] && x.type === "frame" && sceneOf(nodeData(x)) !== null).map((x) => x.id));
      if (scenes.size === 0) return;
      const copied = new DataTransfer();
      focus.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: copied }));
      // Nothing copied: nothing is taken off.
      if (copied.types.length === 0) return;
      for (const type of copied.types) dt.setData(type, copied.getData(type));
      e.preventDefault();
      e.stopImmediatePropagation();
      const gone = new Set(cutWith(board, scenes, picked));
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((x) => (gone.has(x.id) ? newElementWith(x, { isDeleted: true }) : x)),
        appState: { selectedElementIds: {} } as never,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      touchedRef.current.current = true;
    };
    root.addEventListener("pointerdown", press, true);
    root.addEventListener("contextmenu", settle, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerup", lift, true);
    window.addEventListener("pointercancel", lift, true);
    window.addEventListener("copy", copy, true);
    window.addEventListener("cut", cutting, true);
    return () => {
      root.removeEventListener("pointerdown", press, true);
      root.removeEventListener("contextmenu", settle, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
      window.removeEventListener("copy", copy, true);
      window.removeEventListener("cut", cutting, true);
    };
  }, [api, container]);

  const onDuplicate = useCallback(
    (next: readonly unknown[], prev: readonly unknown[], data: { duplicateIdToOrigId: Map<string, string>; originalElements: Map<string, unknown> }): unknown[] | void => {
      const fixed = fixDuplicates({
        next: next as El[],
        prev: prev as El[],
        dupToOrig: data.duplicateIdToOrigId,
        originals: data.originalElements as Map<string, El>,
        newId,
        lang: langRef.current,
        dragging: down.current,
        hide: hiding,
        ...(characterRef.current ? { character: characterRef.current } : {}),
      });
      if (!fixed) return;
      const fresh = fixed.fresh.length > 0 ? (restoreElements(fixed.fresh as never, null, { refreshDimensions: false }) as unknown as El[]) : [];
      const s = fixed.said;
      if (s.scenes.length > 0 || s.unlinked > 0 || s.refused > 0 || s.offers.length > 0) window.setTimeout(() => setSaid(s), 0);
      return [...fixed.elements, ...fresh];
    },
    [],
  );

  const takeAsMap = (card: string, scene: string): void => {
    const a = api.current;
    setSaid(null);
    if (!a) return;
    const els = a.getSceneElementsIncludingDeleted();
    const frame = els.find((e) => e.id === scene && !e.isDeleted);
    const pic = els.find((e) => e.id === card && !e.isDeleted);
    if (!frame || !pic) return;
    const cd = asMapOf(frame as unknown as El, pic as unknown as El, langRef.current);
    if (!cd) return;
    touched.current = true;
    a.updateScene({ elements: els.map((e) => (e === frame ? newElementWith(e, { customData: cd } as never) : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    const name = frame.type === "frame" && typeof frame.name === "string" ? frame.name : "";
    window.setTimeout(() => setSaid({ unlinked: 0, covered: [], refused: 0, offers: [], scenes: [], brought: [], stayed: [], done: cs.usedAsMap(name) }), 0);
  };

  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const arm = useCallback((): void => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!held.current) setSaid(null);
    }, SHOWN_MS);
  }, []);
  useEffect(() => {
    held.current = false;
    if (said) arm();
    return () => window.clearTimeout(timer.current);
  }, [said, arm]);
  const hold = (on: boolean): void => {
    held.current = on;
    if (on) window.clearTimeout(timer.current);
    else arm();
  };

  if (!said) return { onDuplicate, notice: null };
  const lines = [
    said.done ?? "",
    said.scenes.length > 0 && said.covered.length === 0 ? (said.duplicated ? cs.duplicated(said.scenes, said.brought, said.hidden === true) : cs.copied(said.scenes, said.brought)) : "",
    said.covered.length > 0 ? cs.covered(said.covered) : "",
    said.stayed.length > 0 ? cs.stayed(said.stayed) : "",
    said.unlinked > 0 ? cs.unlinked(said.unlinked) : "",
    said.refused > 0 ? cs.refused : "",
    ...said.offers.map((o) => cs.offer(o.name)),
  ].filter((l) => l !== "");
  const offer = said.offers[0];
  const notice = (
    <div
      className="board-scene-copied"
      role="status"
      data-testid="board-scene-copied"
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <span>{lines.join(" ")}</span>
      {offer && (
        <button type="button" onClick={() => takeAsMap(offer.card, offer.scene)} title={cs.useAsMapTitle} data-testid="board-scene-use-map">
          {cs.useAsMap}
        </button>
      )}
      <button type="button" className="board-scene-copied-close" onClick={() => setSaid(null)} aria-label={cs.close} title={cs.close}>
        ×
      </button>
    </div>
  );
  return { onDuplicate, notice };
}
