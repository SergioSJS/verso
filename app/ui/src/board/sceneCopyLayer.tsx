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
import { type El, nodeData } from "./model";
import { CLIPBOARD, type Said, asMapOf, carryFog, fixDuplicates } from "./sceneCopy";
import { sceneCopyStrings } from "./sceneCopyStrings";
import { sceneOf } from "./scene";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  container: RefObject<HTMLDivElement | null>;
  lang: string;
  touched: RefObject<boolean>;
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

export function useSceneCopy({ api, container, lang, touched }: Deps): {
  onDuplicate: (next: readonly unknown[], prev: readonly unknown[], data: { duplicateIdToOrigId: Map<string, string>; originalElements: Map<string, unknown> }) => unknown[] | void;
  notice: JSX.Element | null;
} {
  const cs = useMemo(() => sceneCopyStrings(lang), [lang]);
  const [said, setSaid] = useState<Said | null>(null);
  const langRef = useRef(lang);
  langRef.current = lang;
  // A pointer held down on the board: a duplication then is an Alt-drag.
  const down = useRef(false);

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const press = (): void => {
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
    root.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", lift, true);
    window.addEventListener("pointercancel", lift, true);
    window.addEventListener("copy", copy, true);
    return () => {
      root.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
      window.removeEventListener("copy", copy, true);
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
    window.setTimeout(() => setSaid({ unlinked: 0, covered: [], refused: 0, offers: [], scenes: [], done: cs.usedAsMap(name) }), 0);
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
    said.scenes.length > 0 && said.covered.length === 0 ? cs.copied(said.scenes) : "",
    said.covered.length > 0 ? cs.covered(said.covered) : "",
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
