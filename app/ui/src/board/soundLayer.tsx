// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The Som mode's editor (ADR 0124 item 11): a layer over the board for who
// runs the scene, as the lights' editor (`lightLayer.tsx`). Its sub-rail
// holds **Som da cena** — the scene's sound: its file, Tocar / Parar (the
// game master's: `may(Play)`), the volume, Repetir, *Tocar ao chamar*, who
// does not hear it, and the person's own *Meu volume do ambiente* — for
// the scene of the source picked, else the one in the view's middle. A
// click (a tap) in a scene puts a sound source (the file asked the first
// time, then the last one chosen); a click on a source picks it, a drag
// moves it (written once, on release); beside it its file, reach in the
// grid's units and volume, removed. Everything the pointer does the
// keyboard does (a crosshair moved by the arrows, Enter to act, Delete to
// remove). Each change of the record is one step of the board's history.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditBar, balloonRoom } from "./editBar";
import { type BoardSound, addSound, moveSound, removeSound, setSound, setSoundSource, soundNear, soundOf } from "./sounds";
import { SOUND_RADIUS, SPEAKER, type SoundLook } from "./soundDraw";
import { type SoundStrings } from "./soundStrings";
import { hitReach, iconPx } from "./playHit";
import { railedNow } from "./railState";
import { type Pt, fromGridSpace, numberText } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { SubPop } from "./subRail";
import { type Changed, type TpSource, sceneAtPoint, snapped } from "./teleportEdit";
import { shiftHeld } from "./shiftHeld";
import { Ico } from "./vttUi";
import { sayTool, toolClosed } from "./doneLine";
import { numberAtLeast } from "./commitBind";
import { CommitInput } from "./commitInput";
import { allFiles } from "../folder";
import { askUnheard, pickSound } from "../table/sound/ask";
import { ambienceAt, changeAmbience, onAmbience, playAmbience, runsAmbience, soundingAt, whenAmbienceStarts } from "../table/sound/ambience";
import { isAudio } from "../table/sound/scene";
import { builtinOf, isBuiltin, isTrack, soundLabel } from "../table/sound/builtin";
import { LANG } from "../strings";
import { onSound, ownSound, setOwn } from "../table/sound/run";

const TAP_PX = 6;
const NO_GRID_CELL = 50;

type Props = {
  ss: SoundStrings;
  lang: string;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  board: () => string | null;
  scenes: readonly TpSource[];
  sounds: readonly BoardSound[];
  look: RefObject<SoundLook>;
  dragged: RefObject<{ id: string; x: number; y: number } | null>;
  paint: () => void;
  edit: (f: (scenes: readonly TpSource[]) => Changed) => void;
  onDone: () => void;
  status: (text: string) => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
};

/** A volume's or a reach's text: a number not below 0. */
const volumeOf = numberAtLeast(0);

const coarse = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;

/** The last file a source was put with, for the next. */
let lastSrc: string | null = null;

export function SoundLayer({ ss, lang, api, board, scenes, sounds, look, dragged, paint, edit, onDone, status, watch }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const [picked, setPickedState] = useState<string | null>(null);
  const [cursor, setCursorState] = useState<{ scene: string; x: number; y: number } | null>(null);
  const [said, setSaid] = useState("");
  const [, setTick] = useState(0);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const soundsRef = useRef(sounds);
  soundsRef.current = sounds;
  const down = useRef<{ id: number; x: number; y: number; many: boolean; source: string | null } | null>(null);
  const touches = useRef(new Set<number>());

  const show = (p: string | null, c: { scene: string; x: number; y: number } | null): void => {
    look.current = { picked: p, cursor: c };
    paint();
  };
  const setPicked = (p: string | null): void => {
    setPickedState(p);
    show(p, cursor);
  };
  const setCursor = (c: { scene: string; x: number; y: number } | null): void => {
    setCursorState(c);
    show(picked, c);
  };
  const say = (t: string): void => {
    setSaid(t);
    sayTool(status, t);
  };
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    show(null, null);
    return () => toolClosed(document.getElementById("status"));
  }, []);
  useEffect(() => {
    if (picked && !sounds.some((l) => l.id === picked)) setPicked(null);
  }, [sounds]);
  // The view moved, an ambience changed, the person's volume: drawn again.
  useEffect(() => watch(() => setTick((n) => n + 1)), [watch]);
  useEffect(() => onAmbience(() => setTick((n) => n + 1)), []);
  useEffect(() => onSound(() => setTick((n) => n + 1)), []);

  const zoom = (): number => api.current?.getAppState().zoom.value ?? 1;
  const at = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const middle = (): Pt => {
    const st = api.current?.getAppState();
    return st ? [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)] : [0, 0];
  };
  const unitOf = (scene: string): string => scenesRef.current.find((s) => s.id === scene)?.scene.grid?.unit ?? "";
  const label = (src: string): string => soundLabel(src, LANG);
  const describe = (l: BoardSound): string => ss.describe(label(l.src), `${numberText(l.radius, lang)} ${unitOf(l.scene)}`.trim());

  /** The sound a new source plays: the last chosen, else asked (a source
   *  loops: Verso's ambiences and the folder's files, no effect). */
  const fileFor = async (): Promise<string | null> => {
    if (lastSrc && (allFiles.includes(lastSrc) || isBuiltin(lastSrc))) return lastSrc;
    const p = await pickSound(allFiles.filter(isAudio), true);
    if (p) lastSrc = p;
    return p;
  };

  /** One act at a board point: a source picked, or a source put. */
  const act = (p: Pt, key: boolean, touch = false): void => {
    const reach = Math.max(hitReach(zoom(), touch, iconPx(SOUND_RADIUS, zoom()) + 6), 1);
    const s = sceneAtPoint(scenesRef.current, p);
    const cell = s?.scene.grid?.size ?? NO_GRID_CELL;
    const near = soundNear(soundsRef.current, p, key ? Math.max(reach, cell / 2) : reach);
    if (near) {
      setPicked(near.id);
      return say(`${ss.source}: ${describe(near)}`);
    }
    if (!s) {
      setPicked(null);
      return say(scenesRef.current.length === 0 ? ss.noScene : ss.outside);
    }
    const rel = snapped(s.scene.grid, [p[0] - s.box.x, p[1] - s.box.y], !key && shiftHeld());
    void fileFor().then((src) => {
      if (!src) return;
      let id: string | null = null;
      edit((now) => {
        const r = addSound(now, [s.box.x + rel[0], s.box.y + rel[1]], src);
        id = r.id;
        return r.changed;
      });
      if (id) setPicked(id);
      say(ss.placed(s.name));
    });
  };

  const sel = picked ? (sounds.find((l) => l.id === picked) ?? null) : null;
  const remove = (): void => {
    if (!sel) return;
    const id = sel.id;
    edit((now) => removeSound(now, id));
    setPicked(null);
    say(ss.removed);
  };

  // A press on a source drags it; one elsewhere acts when let go without
  // moving. Never under a second finger (two fingers move the board).
  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") touches.current.add(e.pointerId);
    if (touches.current.size > 1) {
      if (down.current) down.current.many = true;
      dragged.current = null;
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    const p = at(e);
    const reach = Math.max(hitReach(zoom(), e.pointerType === "touch", iconPx(SOUND_RADIUS, zoom()) + 6), 1);
    const on = p ? soundNear(soundsRef.current, p, reach) : null;
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, many: false, source: on?.id ?? null };
    if (on) e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const d = down.current;
    if (!d || d.id !== e.pointerId || d.many || !d.source) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX && !dragged.current) return;
    const p = at(e);
    if (!p) return;
    dragged.current = { id: d.source, x: p[0], y: p[1] };
    paint();
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    const drag = dragged.current;
    dragged.current = null;
    if (drag && !d.many) {
      const l = soundsRef.current.find((x) => x.id === drag.id);
      const s = l ? scenesRef.current.find((x) => x.id === l.scene) : undefined;
      if (l && s) {
        const rel = snapped(s.scene.grid, [drag.x - s.box.x, drag.y - s.box.y], shiftHeld());
        edit((now) => moveSound(now, drag.id, [s.box.x + rel[0], s.box.y + rel[1]]));
        setPicked(drag.id);
        say(ss.moved);
      }
      paint();
      return;
    }
    if (d.many || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
    const p = at(e);
    if (p) act(p, false, e.pointerType === "touch");
  };

  const crosshair = (): { scene: string; x: number; y: number } | null => {
    if (cursor && scenesRef.current.some((s) => s.id === cursor.scene)) return cursor;
    const mid = middle();
    const s = sceneAtPoint(scenesRef.current, mid) ?? scenesRef.current[0];
    if (!s) return null;
    const p: Pt = sceneAtPoint([s], mid) ? mid : [s.box.x + s.box.width / 2, s.box.y + s.box.height / 2];
    const rel = snapped(s.scene.grid, [p[0] - s.box.x, p[1] - s.box.y]);
    return { scene: s.id, x: s.box.x + rel[0], y: s.box.y + rel[1] };
  };
  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const stop = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (k === "Escape") {
      stop();
      if (picked) return setPicked(null);
      return railedNow.on ? undefined : onDone();
    }
    if (k.startsWith("Arrow")) {
      stop();
      const c = crosshair();
      const s = c ? scenesRef.current.find((x) => x.id === c.scene) : undefined;
      if (!c || !s) return;
      const g = s.scene.grid;
      const step = (e.shiftKey ? 5 : 1) * (g?.size ?? NO_GRID_CELL);
      const sx = k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0;
      const sy = k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0;
      const o = g ? fromGridSpace(g, [0, 0]) : [0, 0];
      const q = g ? fromGridSpace(g, [sx, sy]) : [sx, sy];
      const to: Pt = cursor ? [c.x + q[0]! - o[0]!, c.y + q[1]! - o[1]!] : [c.x, c.y];
      const there = sceneAtPoint(scenesRef.current, to) ?? s;
      const rel = snapped(there.scene.grid, [to[0] - there.box.x, to[1] - there.box.y]);
      setCursor({ scene: there.id, x: there.box.x + rel[0], y: there.box.y + rel[1] });
      say(ss.cursor(there.name));
      return;
    }
    if (k === "Enter" || k === " ") {
      stop();
      const c = crosshair();
      if (!c) return;
      if (!cursor) setCursor(c);
      return act([c.x, c.y], true);
    }
    if ((k === "Delete" || k === "Backspace") && picked) {
      stop();
      remove();
    }
  };

  /** The balloon beside its source, inside the board, never over the bar. */
  const place = (): void => {
    const b = balloon.current;
    const r = root.current;
    const a = api.current;
    if (!b || !r || !a || !sel) return;
    const st = a.getAppState();
    const z = st.zoom.value;
    const sx = (sel.x + st.scrollX) * z;
    const sy = (sel.y + st.scrollY) * z;
    const { lo, hi, left: minX, right: maxX } = balloonRoom(r);
    const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)));
    let y = sy + iconPx(SOUND_RADIUS, z) + 12;
    if (y + b.offsetHeight > hi) y = sy - iconPx(SOUND_RADIUS, z) - 12 - b.offsetHeight;
    b.style.transform = `translate(${Math.round(clamp(sx - b.offsetWidth / 2, minX, maxX - b.offsetWidth))}px, ${Math.round(clamp(y, lo, hi - b.offsetHeight))}px)`;
  };
  useLayoutEffect(place);
  useEffect(() => watch(() => place()), [watch, sel]);

  // The scene whose sound the sub-rail sets: the picked source's, else the
  // one in the view's middle, else the first.
  const target = (sel ? scenes.find((s) => s.id === sel.scene) : undefined) ?? sceneAtPoint(scenes, middle()) ?? scenes[0];
  const rec = target ? soundOf(target.scene) : null;
  const path = board();
  const where = target && path ? { board: path, scene: target.id } : null;
  const now = where ? ambienceAt(where) : null;
  // An effect that ended says Tocar again at once (sound-web I1).
  const playing = !!where && soundingAt(where);
  const runs = runsAmbience();
  const mine = ownSound().ambience;
  const setRec = (to: Parameters<typeof setSound>[2]): void => {
    if (!target) return;
    const id = target.id;
    edit((all) => setSound(all, id, to));
  };
  const choose = async (): Promise<void> => {
    const p = await pickSound(allFiles.filter(isAudio));
    if (!p) return;
    // One of Verso's own: an ambience loops, an effect plays once.
    const own = builtinOf(p);
    setRec(own ? { src: p, loop: own.loop } : { src: p });
    // The pop-out stays, its Tocar next for the keys (UX 9 of 2026-11-21):
    // this board's, never another's beside it (Fable 2026-11-22 ui M13;
    // the pop-out is drawn in the board's sub-rail, outside this layer).
    window.requestAnimationFrame(() => (root.current?.closest(".board-root") ?? root.current)?.querySelector<HTMLElement>('[data-testid="board-sound-play"]')?.focus());
    const loops = own ? own.loop : rec?.loop;
    if (where && playing && rec && loops !== undefined) void playAmbience(where, p, { loop: loops, volume: rec.volume }, askUnheard).then((e) => e && say(e));
  };
  const toggle = (): void => {
    if (!where || !target || !rec) return;
    if (playing) {
      void changeAmbience(where, "stop").then((e) => say(e ?? ss.said(target.name, false)));
      return;
    }
    // "Tocando" once the sound starts here, never before a file fails (UX 9
    // and M9 of 2026-11-21); a window that does not hear that scene is told
    // as before, after a moment.
    const starts = whenAmbienceStarts(4000);
    void playAmbience(where, rec.src, { loop: rec.loop, volume: rec.volume }, askUnheard).then(async (e) => {
      if (e) return say(e);
      const ok = await starts;
      if (ok !== false) say(ss.said(target.name, true));
    });
  };
  // A slider writes when let go (Fable 2026-11-21 sound-web I6): one board
  // write, one step of history, one call to the table, its refusal said.
  const volume = (v: number): void => {
    setRec({ volume: v });
    if (where && playing) void changeAmbience(where, "master", v).then((e) => e && say(e));
  };
  const loop = (on: boolean): void => {
    setRec({ loop: on });
    if (where && playing && rec && isTrack(rec.src)) void changeAmbience(where, "loop", null, on);
  };
  const unit = sel ? unitOf(sel.scene) : "";

  return (
    <div
      className="board-walls board-sounds"
      ref={root}
      role="group"
      aria-label={ss.group}
      aria-describedby="board-sound-help"
      tabIndex={0}
      data-testid="board-sounds"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        down.current = null;
        dragged.current = null;
        paint();
      }}
      onKeyDown={onKey}
    >
      <span id="board-sound-help" className="sr-only">
        {ss.help}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-sound-said">
        {said}
      </span>
      <EditBar icon={SPEAKER} title={target ? `${ss.tool} · ${target.name}` : ss.tool} count={ss.count(sounds.length)} countTestId="board-sound-count" more={null} doneLabel={ss.done} doneTestId="board-sound-done" onDone={onDone} hint={ss.hint(sel ? "picked" : "place", coarse())} chips={[]}>
        <SubPop id="board-sound-scene" label={ss.scene} title={rec ? `${ss.sceneTitle} · ${label(rec.src)}` : ss.sceneTitle} testId="board-sound-scene" popTestId="board-sound-scene-pop" pressed={playing} icon="music">
          {() => (
            <div className="board-sound-pop" data-playing={playing ? "1" : "0"}>
              <span className="board-edit-balloon-name">{target ? `${ss.scene} · ${target.name}` : ss.scene}</span>
              <button type="button" className="board-edit-btn" title={ss.pickTitle} onClick={() => void choose()} data-testid="board-sound-file">
                <Ico name="music" />
                {rec ? label(rec.src) : ss.pick}
              </button>
              {rec && (
                <>
                  <button type="button" className="board-edit-btn" aria-pressed={playing} title={playing ? ss.stopTitle : ss.playTitle} disabled={!runs || !where} onClick={toggle} data-testid="board-sound-play">
                    <Ico name={playing ? "stop" : "play"} />
                    {playing ? ss.stop : ss.play}
                  </button>
                  <label className="board-edit-size board-sub-size">
                    <span>{ss.volume}</span>
                    <CommitInput type="range" min={0} max={100} step={1} value={rec.volume} valueText={(r) => ss.volumeText(Number(r))} parse={volumeOf} onCommit={(v) => volume(Number(v))} data-testid="board-sound-volume" />
                  </label>
                  <label className="board-edit-check">
                    <input type="checkbox" checked={rec.loop} onChange={(e) => loop(e.target.checked)} data-testid="board-sound-loop" />
                    {ss.loop}
                  </label>
                  <label className="board-edit-check" title={ss.callTitle}>
                    <input type="checkbox" checked={rec.call} onChange={(e) => setRec({ call: e.target.checked })} data-testid="board-sound-call" />
                    {ss.call}
                  </label>
                  <button type="button" className="board-edit-btn is-danger" title={ss.clearTitle} onClick={() => (where && playing ? void changeAmbience(where, "stop").then(() => setRec(null)) : setRec(null))} data-testid="board-sound-clear">
                    <Ico name="trash" />
                    {ss.clear}
                  </button>
                </>
              )}
              {!runs && <p className="board-sound-note">{ss.onlyMaster}</p>}
              {playing && now && now.unheard.length > 0 && <p className="board-sound-note" data-testid="board-sound-unheard">{ss.notHearing(now.unheard.join(", "))}</p>}
              {playing && now && now.cannot.length > 0 && <p className="board-sound-note">{ss.cannot(now.cannot.join(", "))}</p>}
              <label className="board-edit-size board-sub-size" title={ss.mineTitle}>
                <span>{ss.mine}</span>
                <CommitInput type="range" min={0} max={100} step={1} value={mine} valueText={(r) => ss.volumeText(Number(r))} parse={volumeOf} onLive={(v) => setOwn({ ambience: Number(v) })} onCommit={(v) => setOwn({ ambience: Number(v) })} data-testid="board-sound-mine" />
              </label>
            </div>
          )}
        </SubPop>
      </EditBar>
      {sel && (
        <div
          ref={balloon}
          className="board-edit-balloon board-sound-balloon"
          role="group"
          aria-label={`${ss.source}: ${describe(sel)}`}
          data-testid="board-sound-picked"
          data-picked={sel.id}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setPicked(null);
              root.current?.focus({ preventScroll: true });
            }
          }}
        >
          <span className="board-edit-balloon-name">{ss.source}</span>
          <button
            type="button"
            className="board-edit-btn"
            title={ss.pickTitle}
            onClick={() =>
              void pickSound(allFiles.filter(isAudio), true).then((p) => {
                if (!p) return;
                lastSrc = p;
                edit((all) => setSoundSource(all, sel.id, { src: p }));
              })
            }
            data-testid="board-sound-source-file"
          >
            <Ico name="music" />
            {label(sel.src)}
          </button>
          <label className="board-edit-check">
            {ss.radius} {unit && ss.radiusUnit(unit)}
            <CommitInput key={sel.id} type="number" min={0} step="any" inputMode="decimal" value={sel.radius} parse={volumeOf} onCommit={(n) => edit((all) => setSoundSource(all, sel.id, { radius: Number(n) }))} data-testid="board-sound-radius" />
          </label>
          <label className="board-edit-check">
            {ss.volume}
            <CommitInput key={sel.id} type="range" min={0} max={100} step={1} value={sel.volume} valueText={(r) => ss.volumeText(Number(r))} parse={volumeOf} onCommit={(v) => edit((all) => setSoundSource(all, sel.id, { volume: Number(v) }))} data-testid="board-sound-source-volume" />
          </label>
          <button type="button" className="board-edit-btn is-danger" title={ss.removeTitle} onClick={remove} data-testid="board-sound-remove">
            <Ico name="trash" />
            {ss.remove}
          </button>
        </div>
      )}
    </div>
  );
}
