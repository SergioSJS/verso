// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a teleport point leads on another board (ADR 0121 item 21,
// teleportFar.ts): the game master picks the board, then its scene, then a
// point of that scene, each a list of its own (keys and a screen reader
// reach them as any form), and links, one way from this point (a point of
// the other board leads back if he links it so from there). The points are
// named by their cells. The last choice is a point made in the middle of the
// scene (2026-12-22): only then is the other board written, over the
// revision read, as he presses Ligar.

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import { commands } from "../bindings";
import { allFiles } from "../folder";
import { boardName } from "./teleportFar";
import { type FarScene, farScenes, withMiddlePoint } from "./teleportFarPoints";
import { type TeleportStrings } from "./teleportStrings";

type Props = {
  ts: TeleportStrings;
  /** This board, never offered. */
  here: string | null;
  onPick: (far: { board: string; to: string }) => void;
  onClose: () => void;
};

/** The choice of a point made in the middle of the scene. */
const MIDDLE = "+";

/** What was read of the board picked: its scenes, its file, the revision. */
type Read = { scenes: FarScene[]; doc: unknown; revision: string };

export function TeleportFarPicker({ ts, here, onPick, onClose }: Props): JSX.Element {
  const boards = useMemo(() => allFiles.filter((p) => p.endsWith(".canvas") && p !== here).sort((a, b) => boardName(a).localeCompare(boardName(b))), [here]);
  const [board, setBoard] = useState(boards[0] ?? "");
  const [read, setRead] = useState<Read | null>(null);
  const [scene, setScene] = useState("");
  const [point, setPoint] = useState("");
  /** Why the last press did not link. */
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("select")?.focus();
  }, []);
  useEffect(() => {
    let live = true;
    setRead(null);
    setFailed("");
    if (!board) return;
    void commands.readText(board).then((r) => {
      if (!live) return;
      let doc: unknown = null;
      try {
        doc = r.status === "ok" ? JSON.parse(r.data.text) : null;
      } catch {
        doc = null;
      }
      const scenes = farScenes(doc);
      setRead({ scenes, doc, revision: r.status === "ok" ? r.data.revision : "" });
      const first = scenes.find((s) => s.points.length > 0) ?? scenes[0];
      setScene(first?.scene ?? "");
      setPoint(first?.points[0]?.id ?? MIDDLE);
    });
    return () => {
      live = false;
    };
  }, [board]);
  const sc = read?.scenes.find((s) => s.scene === scene) ?? null;
  const ok = !busy && board !== "" && !!sc && (point === MIDDLE || sc.points.some((p) => p.id === point));
  const say = boards.length === 0 ? ts.farNoBoard : read === null ? ts.farReading : read.scenes.length === 0 ? ts.farNoScene : failed || (point === MIDDLE ? ts.farMiddleHelp(boardName(board)) : "");
  const choose = async (): Promise<void> => {
    if (!read || !sc) return;
    if (point !== MIDDLE) return onPick({ board, to: point });
    const made = withMiddlePoint(read.doc, sc.scene);
    if (!made) return setFailed(ts.farMiddleFull);
    setBusy(true);
    const w = await commands.writeBoard(board, JSON.stringify(made.doc), read.revision);
    setBusy(false);
    if (w.status === "ok") return onPick({ board, to: made.id });
    // Changed there meanwhile: read again, for the next press.
    const r = await commands.readText(board);
    if (r.status === "ok") {
      try {
        const doc: unknown = JSON.parse(r.data.text);
        setRead({ scenes: farScenes(doc), doc, revision: r.data.revision });
      } catch {
        // Not a board any more: said the same.
      }
    }
    setFailed(ts.farMiddleFailed(boardName(board)));
  };
  return (
    <div
      className="board-export"
      data-testid="board-tp-far-picker"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="board-export-box" role="dialog" aria-modal="true" aria-label={ts.farTitle} ref={box}>
        <h2>{ts.farTitle}</h2>
        <p>{ts.farHelp}</p>
        <div className="board-export-options board-tp-far">
          <label className="board-export-row">
            <span>{ts.farBoard}</span>
            <select value={board} onChange={(e) => setBoard(e.currentTarget.value)} data-testid="board-tp-far-board" disabled={boards.length === 0}>
              {boards.map((b) => (
                <option key={b} value={b}>
                  {boardName(b)}
                </option>
              ))}
            </select>
          </label>
          <label className="board-export-row">
            <span>{ts.farScene}</span>
            <select
              value={scene}
              onChange={(e) => {
                const id = e.currentTarget.value;
                setFailed("");
                setScene(id);
                setPoint(read?.scenes.find((s) => s.scene === id)?.points[0]?.id ?? MIDDLE);
              }}
              data-testid="board-tp-far-scene"
              disabled={!read || read.scenes.length === 0}
            >
              {(read?.scenes ?? []).map((s) => (
                <option key={s.scene} value={s.scene}>
                  {s.sceneName || ts.farUnnamed}
                </option>
              ))}
            </select>
          </label>
          <label className="board-export-row">
            <span>{ts.farPoint}</span>
            <select
              value={point}
              onChange={(e) => {
                setFailed("");
                setPoint(e.currentTarget.value);
              }}
              data-testid="board-tp-far-point"
              disabled={!sc}
            >
              {(sc?.points ?? []).map((p, i) => (
                <option key={p.id} value={p.id}>
                  {p.cell ? ts.farPointAt(p.cell[0], p.cell[1]) : ts.farPointN(i + 1, sc?.points.length ?? 0)}
                </option>
              ))}
              {sc && <option value={MIDDLE}>{ts.farMiddle}</option>}
            </select>
          </label>
        </div>
        <p role="status" aria-live="polite" data-testid="board-tp-far-said">
          {say}
        </p>
        <div className="board-export-actions">
          <button type="button" onClick={onClose} data-testid="board-tp-far-cancel">
            {ts.cancel}
          </button>
          <button type="button" className="primary" disabled={!ok} onClick={() => void choose()} data-testid="board-tp-far-link">
            {ts.farLink}
          </button>
        </div>
      </div>
    </div>
  );
}
