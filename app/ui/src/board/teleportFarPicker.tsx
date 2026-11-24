// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a teleport point leads on another board (ADR 0121 item 21,
// teleportFar.ts): the game master picks the board, then its scene, then a
// point of that scene, each a list of its own (keys and a screen reader
// reach them as any form), and links. The other board is read, never
// written: the link is one way from this point (its own point leads back if
// he links it so from there). A scene with no point says so: he puts one
// there first, as any point.

import { type JSX, useEffect, useMemo, useRef, useState } from "react";
import { commands } from "../bindings";
import { allFiles } from "../folder";
import { boardName, pointsToPick } from "./teleportFar";
import { type TeleportStrings } from "./teleportStrings";

type Props = {
  ts: TeleportStrings;
  /** This board, never offered. */
  here: string | null;
  onPick: (far: { board: string; to: string }) => void;
  onClose: () => void;
};

type Read = { scene: string; sceneName: string; points: string[] }[];

export function TeleportFarPicker({ ts, here, onPick, onClose }: Props): JSX.Element {
  const boards = useMemo(() => allFiles.filter((p) => p.endsWith(".canvas") && p !== here).sort((a, b) => boardName(a).localeCompare(boardName(b))), [here]);
  const [board, setBoard] = useState(boards[0] ?? "");
  const [read, setRead] = useState<Read | null>(null);
  const [scene, setScene] = useState("");
  const [point, setPoint] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("select")?.focus();
  }, []);
  useEffect(() => {
    let live = true;
    setRead(null);
    if (!board) return;
    void commands.readText(board).then((r) => {
      if (!live) return;
      let doc: unknown = null;
      try {
        doc = r.status === "ok" ? JSON.parse(r.data.text) : null;
      } catch {
        doc = null;
      }
      const got = pointsToPick(doc);
      setRead(got);
      const first = got.find((s) => s.points.length > 0) ?? got[0];
      setScene(first?.scene ?? "");
      setPoint(first?.points[0] ?? "");
    });
    return () => {
      live = false;
    };
  }, [board]);
  const sc = read?.find((s) => s.scene === scene) ?? null;
  const ok = board !== "" && point !== "" && !!sc?.points.includes(point);
  const say = boards.length === 0 ? ts.farNoBoard : read === null ? ts.farReading : read.length === 0 ? ts.farNoScene : sc && sc.points.length === 0 ? ts.farNoPoint : "";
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
                setScene(id);
                setPoint(read?.find((s) => s.scene === id)?.points[0] ?? "");
              }}
              data-testid="board-tp-far-scene"
              disabled={!read || read.length === 0}
            >
              {(read ?? []).map((s) => (
                <option key={s.scene} value={s.scene}>
                  {s.sceneName || ts.farUnnamed}
                </option>
              ))}
            </select>
          </label>
          <label className="board-export-row">
            <span>{ts.farPoint}</span>
            <select value={point} onChange={(e) => setPoint(e.currentTarget.value)} data-testid="board-tp-far-point" disabled={!sc || sc.points.length === 0}>
              {(sc?.points ?? []).map((p, i) => (
                <option key={p} value={p}>
                  {ts.farPointN(i + 1, sc?.points.length ?? 0)}
                </option>
              ))}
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
          <button type="button" className="primary" disabled={!ok} onClick={() => onPick({ board, to: point })} data-testid="board-tp-far-link">
            {ts.farLink}
          </button>
        </div>
      </div>
    </div>
  );
}
