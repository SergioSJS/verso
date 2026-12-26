// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sound per scene in this window (ADR 0124 item 11; the maintainer's
// answers 3, 4 and 6 of 2026-11-19), on the table's own sound stack (ADR
// 0116: the same playback state, clock, element and gain path as the
// music, never a second one):
//
// - **The scene's ambience** is the table's `ambience` channel, one state
//   per (board, scene) kept by the server. Each window plays the one of the
//   scene it plays (`play/where.ts`'s place): a player's window is told
//   only that one (the server judges), the game master's every scene's, to
//   run them. Alone in a folder of this computer the states are the
//   window's own (item 4), nothing sent.
// - **Positional sources**: a player's window asks the server what she
//   hears from her own tokens (`table_hear`: files and gains, never where),
//   when her place changes and every two seconds; the game master's window
//   and solo play work it out from the scene's record (`board/sounds.ts`),
//   from the middle of the view, given by the board (`setHeardHere`). Each
//   file heard loops in an element of its own at its gain.
// - **Each person's volume**: *Ambiente* (`ownSound().ambience`), with the
//   music's mute and *Seguir a mesa*; kept on this device, never sent.
//
// Loaded with the window (main.ts imports it, with the built-in sounds'
// list); the elements only once something plays.

import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { commands, type ContractError, type SceneAt, type TablePlayback } from "../../bindings";
import { audioContext, unlockAudio, whenContext } from "../../dice3d/audio";
import { retryPlain, routeMedia, unrouteMedia } from "../../dice3d/ownOutput";
import { clearSource, setSource } from "../../audio/source";
import { onPlace, placeNow } from "../../play/where";
import { resolveFileByName } from "../../resolve";
import { type Player } from "./player";
import { type Music, readPlayback } from "./source";
import { builtinUrl, isTrack } from "./builtin";
import { onSound, ownSound, setAmbienceWaiting, sound, soundOn, watchAmbienceAudible } from "./run";
import { InLine } from "./inLine";
import { gain } from "./sync";
import { soundError } from "./words";
import { UNOWNED_MS, afterFailure } from "./endWatch";
import { HeardOwners } from "./heardOwners";
import { soundsHere } from "./here";
import { scenesOf, trackName } from "./scene";
import { st } from "./strings";
import { endSteps, lengthsWanted, sounding, unownedEnds } from "./ambienceEnds";
import { canPlay } from "./formats";
import { fail } from "../../errors";
import { LANG } from "../../strings";
import { soundStrings } from "../../board/soundStrings";

import { BOARD_ROOM_CHANGED, HEAR_EVERY_MS, hearDue, hearWait } from "./hearPace";

type At = { board: string; scene: string };
const keyOf = (a: At): string => `${a.board}\u0000${a.scene}`;

/** The table joined (its name as the join gave it, whether this person
 *  runs the music); none: this window alone. */
let table: { table: string; controls: boolean } | null = null;
/** The ambience states this window was told (or keeps, alone), by scene. */
const states = new Map<string, Music>();
/** A note's playlist the game master's window walks, by scene. */
const lists = new Map<string, { tracks: string[]; loop: boolean }>();
/** The track this window asked each scene to play: only it moves the scene on at its end. */
const mine = new Map<string, string>();
/** The positional sounds heard here now, by file. */
let heard: { path: string; gain: number }[] = [];
const subs = new Set<() => void>();
const tell = (): void => {
  for (const fn of [...subs]) fn();
};

/** Told when an ambience state, or what is heard, changes. */
export function onAmbience(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Whether this person runs the scenes' sound here (the game master; anyone alone). */
export function runsAmbience(): boolean {
  return table === null || table.controls;
}

function take(w: TablePlayback | null | undefined): void {
  if (!w || w.channel !== "ambience" || !w.board || !w.scene) return;
  const key = keyOf({ board: w.board, scene: w.scene });
  const next = readPlayback(w);
  const was = states.get(key);
  if (was && next.revision < was.revision) return;
  states.set(key, next);
  changed();
}

let listening = false;
function hearEvents(): void {
  if (listening) return;
  listening = true;
  void listen<TablePlayback>("table-playback", (e) => {
    if (table && (e.payload.table === table.table || e.payload.table === "")) take(e.payload);
  }).catch(() => undefined);
}

/** The table joined (its folder and name); none: alone. */
let joined: string | null = null;
/** What this window ran at the last table it left: the track it asked
 *  each scene to play, the playlists, the tracks that failed. A rejoin of
 *  the same table (a reconnect, a switch flipped) takes them up again;
 *  before, the rejoin forgot them and no window moved a scene's list on at
 *  the end of its track (review 2026-12-06). */
let away: { key: string; mine: Map<string, string>; lists: Map<string, { tracks: string[]; loop: boolean }>; failedAt: Map<string, Set<string>> } | null = null;

/** The table joined, its ambience states as the join told them; none: alone. */
export function setAmbienceTable(t: { table: string; controls: boolean; playback: readonly TablePlayback[]; folder?: string | null } | null): void {
  const key = t ? `${t.folder ?? ""}\u0000${t.table}` : null;
  if (joined !== null) away = { key: joined, mine: new Map(mine), lists: new Map(lists), failedAt: new Map(failedAt) };
  states.clear();
  lists.clear();
  mine.clear();
  failedAt.clear();
  if (key !== null && away?.key === key) {
    for (const [k, v] of away.mine) mine.set(k, v);
    for (const [k, v] of away.lists) lists.set(k, v);
    for (const [k, v] of away.failedAt) failedAt.set(k, v);
    away = null;
  }
  joined = key;
  heard = [];
  table = t ? { table: t.table, controls: t.controls } : null;
  if (t) {
    hearEvents();
    for (const w of t.playback) take(w);
  }
  changed();
  void askHeard();
}

/** The scene this window plays now. */
function here(): At | null {
  const p = placeNow();
  return p && p.scene ? { board: p.board, scene: p.scene } : null;
}

/** A scene's ambience as this window knows it (none: nothing played there). */
export function ambienceAt(at: At): Music | null {
  return states.get(keyOf(at)) ?? null;
}

/** Whether a scene's ambience sounds now (played, not past its end). */
export function soundingAt(at: At): boolean {
  return sounding(ambienceAt(at), table ? sound().serverNow() : Date.now());
}

/** What plays here: the ambience of this window's scene. */
export function ambienceHere(): Music | null {
  const h = here();
  return h ? ambienceAt(h) : null;
}

/** The positional sounds heard here now. */
export function heardHere(): readonly { path: string; gain: number }[] {
  return heard;
}

/** Whether a board of this window works out what is heard (it runs the scene). */
let worksOut = false;
/** The boards of this window that work it out, each with its own list. */
const owners = new HeardOwners<readonly { path: string; gain: number }[]>();

/** The game master's (or a co-game-master's) window and solo play: what is
 *  heard of the scene in view, worked out by the board from its record
 *  (`board/sounds.ts`); null: no board of this window runs one now, and a
 *  player's window asks the server. */
export function setHeardHere(owner: object, list: readonly { path: string; gain: number }[] | null): void {
  const now = owners.set(owner, list);
  hearList(now);
}
function hearList(list: readonly { path: string; gain: number }[] | null): void {
  worksOut = list !== null;
  if (list === null) {
    if (heard.length > 0) {
      heard = [];
      changed();
    }
    void askHeard();
    return;
  }
  const same = list.length === heard.length && list.every((h, i) => heard[i]?.path === h.path && heard[i]?.gain === h.gain);
  if (same) return;
  heard = list.map((h) => ({ ...h }));
  changed();
}

// --- The game master's controls ------------------------------------------

type R<T> = { status: "ok"; data: T } | { status: "error"; error: ContractError };
const failed = (e: unknown): R<never> => ({ status: "error", error: { kind: "unavailable", message: String(e) } as ContractError });

/** What a play asks first: the players who do not see the file (ADR 0116 item 9). */
export type Unheard = (names: string[]) => Promise<"release" | "without" | "cancel">;

/** The tracks a note lists (a playlist, ADR 0116 item 15), in order. */
async function tracksOf(note: string): Promise<string[]> {
  const r = await commands.readText(note).catch((): null => null);
  if (!r || r.status !== "ok") return [];
  const all = scenesOf(r.data.text, (t) => resolveFileByName(t, note)).flatMap((s) => s.tracks);
  return [...new Set(all)];
}

/** Play a scene's ambience: `src` a sound file or one of Verso's own, or a
 *  note whose sound links are its playlist. Inside the gesture. The
 *  refusal's words, or null. */
export async function playAmbience(at: At, src: string, o: { loop: boolean; volume: number }, unheard: Unheard): Promise<string | null> {
  unlockAudio();
  if (!runsAmbience()) return null;
  let path = src;
  let looping = o.loop;
  lists.delete(keyOf(at));
  failedAt.delete(keyOf(at));
  if (!isTrack(src)) {
    const tracks = await tracksOf(src);
    if (tracks.length === 0) return null;
    lists.set(keyOf(at), { tracks, loop: o.loop });
    path = tracks[0]!;
    looping = tracks.length === 1 && o.loop;
  }
  return playTrackAt(at, path, looping, o.volume, unheard);
}

async function playTrackAt(at: At, path: string, looping: boolean, volume: number, unheard: Unheard): Promise<string | null> {
  mine.set(keyOf(at), path);
  if (!table) {
    const was = states.get(keyOf(at));
    states.set(keyOf(at), { revision: (was?.revision ?? 0) + 1, path, unseen: false, state: "playing", positionMs: 0, anchorMs: Date.now(), master: volume, looping, durationMs: null, by: "", byId: "", unheard: [], cannot: [] });
    changed();
    return null;
  }
  const t = table.table;
  const scene: SceneAt = { board: at.board, scene: at.scene };
  const first = await commands.tablePlayScene(path, scene, looping, true, t).catch(failed);
  if (first.status !== "ok") return soundError(first.error);
  let played = first.data.playback;
  if (!played && first.data.unheard.length > 0) {
    const answer = await unheard(first.data.unheard);
    if (answer === "cancel") return null;
    if (answer === "release") {
      const r = await commands.accessSet([path], { kind: "set", set: { whole: "see", rows: [] }, secret_name: null });
      if (r.status !== "ok") return soundError(r.error);
    }
    const again = await commands.tablePlayScene(path, scene, looping, false, t).catch(failed);
    if (again.status !== "ok") return soundError(again.error);
    played = again.data.playback;
  }
  take(played);
  if (played && played.master !== volume) return changeAmbience(at, "master", volume);
  return null;
}

type Wish = "stop" | "pause" | "resume" | "master" | "loop" | "duration";

/** *Repeat* turned on or off while the scene's sound `src` plays: a note's
 *  playlist goes round, or ends, from the track it is at (it kept the
 *  answer it was started with until played again, 2026-12-23). */
export async function loopAmbience(at: At, src: string, on: boolean): Promise<string | null> {
  const key = keyOf(at);
  const plays = states.get(key)?.path;
  const list = lists.get(key);
  // This window walks the list only while what plays is what it asked for:
  // another window may have played something since.
  if (list && plays !== undefined && mine.get(key) === plays) {
    list.loop = on;
    // Of several tracks each plays once: the list is what repeats.
    if (list.tracks.length > 1) return null;
  } else if (!isTrack(src)) return null; // Another window's list: one track of it looped would never end.
  return changeAmbience(at, "loop", null, on);
}

/** A change of a scene's ambience (stop, the volume, loop...): the
 *  refusal's words, or null. */
export async function changeAmbience(at: At, wish: Wish, value: number | null = null, looping?: boolean): Promise<string | null> {
  const key = keyOf(at);
  if (!states.has(key)) return null;
  if (wish === "stop") lists.delete(key);
  let line = lines.get(key);
  if (!line) lines.set(key, (line = new InLine()));
  return line.run(wish === "master", () => changeNow(at, wish, value, looping));
}

/** This window's changes of each scene's sound, one after the other. */
const lines = new Map<string, InLine>();

async function changeNow(at: At, wish: Wish, value: number | null, looping?: boolean): Promise<string | null> {
  const key = keyOf(at);
  const m = states.get(key);
  if (!m) return null;
  if (!table) {
    const next: Music = { ...m, revision: m.revision + 1 };
    if (wish === "stop") Object.assign(next, { state: "stopped", positionMs: 0 });
    else if (wish === "master") next.master = Math.max(0, Math.min(100, Math.round(value ?? 100)));
    else if (wish === "loop") next.looping = !!looping;
    else if (wish === "duration") next.durationMs = value && value > 0 ? value : null;
    states.set(key, next);
    changed();
    return null;
  }
  const r = await commands.tableSound(wish, m.revision, "ambience", value, looping ?? null, table.table, { board: at.board, scene: at.scene }).catch(failed);
  if (r.status !== "ok") return soundError(r.error);
  take(r.data);
  return null;
}

/** A playlist's next track when one ends (the game master's window, alone:
 *  the person's), else the scene's sound stops — an effect played once too
 *  (Fable 2026-11-21 sound-web I1). Checked once a second. */
const stopping = new Set<string>();
function watchEnds(): void {
  if (!runsAmbience()) return;
  probeLengths();
  const now = table ? sound().serverNow() : Date.now();
  for (const { key, to } of endSteps(states, lists, now, mine)) {
    if (stopping.has(key)) continue;
    const m = states.get(key);
    if (!m) continue;
    const [board, scene] = key.split("\u0000") as [string, string];
    const at = { board, scene };
    stopping.add(key);
    const done = (): void => void stopping.delete(key);
    if (to) void playTrackAt(at, to, false, m.master, () => Promise.resolve("without")).finally(done);
    else void changeAmbience(at, "stop").finally(done);
  }
  // A scene's track nobody moved on (the window that asked for it
  // closed): stopped after a few seconds, once here; the server takes the
  // first stop of the game master's windows, which names its revision.
  if (!table) return;
  for (const key of unownedEnds(states, now - UNOWNED_MS, mine)) {
    const m = states.get(key);
    const once = m ? `${m.path ?? ""}\u0000${m.revision}` : "";
    if (!m || stopping.has(key) || unownedDone.get(key) === once) continue;
    unownedDone.set(key, once);
    const [board, scene] = key.split("\u0000") as [string, string];
    stopping.add(key);
    void changeAmbience({ board, scene }, "stop").finally(() => void stopping.delete(key));
  }
}
/** The track of each scene this window stopped as nobody's, so once. */
const unownedDone = new Map<string, string>();

/** A track this window asked a scene to play, whose length nobody told the
 *  table: its element plays where the scene is in view, and nowhere here
 *  when the game master looks at another scene (review 2026-12-06). One
 *  element per such track reads only its metadata, muted and never played,
 *  and goes once the length is told or the scene moved on. */
const probes = new Map<string, HTMLAudioElement>();
function probeLengths(): void {
  const h = here();
  const played = h && (soundOn() || table === null) ? keyOf(h) : null;
  const wanted = lengthsWanted(states, mine, played);
  const name = (w: { key: string; path: string }): string => `${w.key}\u0000${w.path}`;
  for (const [k, el] of probes) {
    if (wanted.some((w) => name(w) === k)) continue;
    clearSource(el);
    probes.delete(k);
  }
  for (const w of wanted) {
    if (probes.has(name(w))) continue;
    const el = document.createElement("audio");
    el.preload = "metadata";
    el.muted = true;
    const [board, scene] = w.key.split("\u0000") as [string, string];
    const at = { board, scene };
    el.addEventListener("loadedmetadata", () => {
      const ms = el.duration * 1000;
      const m = states.get(w.key);
      failedAt.delete(w.key);
      if (m && m.path === w.path && m.durationMs === null && Number.isFinite(ms) && ms > 0) void changeAmbience(at, "duration", ms);
    });
    el.addEventListener("error", () => void (retryPlain(el) || skipFailed(w.key, w.path)));
    probes.set(name(w), el);
    void setSource(el, urlOf(w.path));
  }
}

/** The tracks of each scene's playlist that did not play in this window
 *  in this pass; a track that plays (or whose length reads) clears it. */
const failedAt = new Map<string, Set<string>>();
const skippedAt = new Map<string, string>();
/** A playlist's track did not load or decode in the window that asked for
 *  it (decided 2026-12-06): the next one plays, said with the file's name;
 *  when every track failed, the scene's sound stops and says so. A track
 *  played alone, not from a note's list, is left as it was. */
function skipFailed(key: string, path: string): void {
  const m = states.get(key);
  const list = lists.get(key);
  if (!runsAmbience() || !m || m.path !== path || mine.get(key) !== path || !list || stopping.has(key)) return;
  // Once per track played: its element and the probe may both fail.
  const once = `${path}\u0000${m.revision}`;
  if (skippedAt.get(key) === once) return;
  skippedAt.set(key, once);
  const failed = failedAt.get(key) ?? new Set<string>();
  failed.add(path);
  failedAt.set(key, failed);
  const { to, all } = afterFailure(list.tracks, list.loop, path, failed);
  fail(all ? st.noneCouldPlay : st.skipped(trackName(path)));
  const [board, scene] = key.split("\u0000") as [string, string];
  const at = { board, scene };
  stopping.add(key);
  const done = (): void => void stopping.delete(key);
  if (to) void playTrackAt(at, to, false, m.master, () => Promise.resolve("without")).finally(done);
  else void changeAmbience(at, "stop").finally(done);
}

// --- Said when a sound cannot be played (sound-web I2) ----------------------

/** The revisions already said, so a failure is said once. */
let saidFor: string | null = null;
/** The scene's sound did not play here: the table is told (the game
 *  master's pop-out names who cannot hear it), and this person is told. */
function cannotPlayHere(m: Music): void {
  const h = here();
  const key = h ? `${keyOf(h)}\u0000${m.revision}` : null;
  if (!h || key === saidFor) return;
  saidFor = key;
  if (table) void commands.tableCannotPlay(m.revision, "ambience", table.table, { board: h.board, scene: h.scene }).catch(() => undefined);
  fail(soundStrings(LANG).failed);
}
/** A sound source heard here did not play (after its retry without CORS). */
const sourcesSaid = new Set<string>();
function sourceCannotPlay(path: string): void {
  if (sourcesSaid.has(path)) return;
  sourcesSaid.add(path);
  fail(soundStrings(LANG).sourceFailed(path.split("/").pop() ?? path));
}

// --- Playing here -----------------------------------------------------------

let player: Player | null = null;
let loading: Promise<void> | null = null;
let blocked = false;
/** The engine refused a play without a gesture: "Hear the table", as the
 *  music's (review 2026-12-06: a scene's sound waited in silence). */
function setBlocked(on: boolean): void {
  blocked = on;
  setAmbienceWaiting(on);
}
const refused = (e: unknown): boolean => e instanceof DOMException && e.name === "NotAllowedError";
const loops = new Map<string, { el: HTMLAudioElement; node: GainNode | null }>();

/** A file of the folder by the `verso` protocol, or one of Verso's own sounds by the window's own files. */
const urlOf = (path: string): string => builtinUrl(path) ?? convertFileSrc(path, "verso");

/** The person's gain; none while another window of this device sounds the table (here.ts). */
function ownGain(master: number): number {
  const o = ownSound();
  return soundsHere() ? gain(master, o.ambience, o.muted, o.follow) : 0;
}

/** What plays here, given to the elements. */
function changed(): void {
  const m = ambienceHere();
  const on = soundOn() || table === null;
  // A file this engine does not play (an OGG on an iPhone) is said, not tried.
  if (on && m && m.path && m.state !== "stopped" && !builtinUrl(m.path) && !canPlay(m.path, (mime) => document.createElement("audio").canPlayType(mime))) {
    cannotPlayHere(m);
    const h = here();
    if (h) skipFailed(keyOf(h), m.path);
  }
  const playable = on && !!m && !!m.path && m.state !== "stopped";
  const want = { music: on ? m : null, url: playable && m?.path ? urlOf(m.path) : null, gain: m ? ownGain(m.master) : 0, serverNow: () => (table ? sound().serverNow() : Date.now()) };
  if (player) player.set(want);
  else if (playable)
    loading ??= import("./player").then(({ Player }) => {
      player = new Player({
        blocked: () => setBlocked(true),
        started: () => {
          setBlocked(false);
          const h = here();
          if (h) failedAt.delete(keyOf(h));
          settleStart(true);
        },
        failed: () => {
          const now = ambienceHere();
          if (now) cannotPlayHere(now);
          const h = here();
          if (now?.path && h) skipFailed(keyOf(h), now.path);
          settleStart(false);
        },
        length: (ms) => {
          const now = ambienceHere();
          const h = here();
          if (h && now && runsAmbience() && now.durationMs === null && Number.isFinite(ms) && ms > 0) void changeAmbience(h, "duration", ms);
        },
      });
      player.el.classList.add("table-ambience-audio");
      changed();
    });
  if (player) player.el.dataset["path"] = playable && m?.path ? m.path : "";
  loopsFor(on ? heard : []);
  tell();
}

/** One looping element per file heard, at its gain; the others go. */
function loopsFor(list: readonly { path: string; gain: number }[]): void {
  for (const [path, l] of loops) {
    if (list.some((h) => h.path === path)) continue;
    l.el.pause();
    unrouteMedia(l.el);
    clearSource(l.el);
    l.el.remove();
    loops.delete(path);
  }
  for (const h of list) {
    let l = loops.get(h.path);
    if (!l) {
      const el = document.createElement("audio");
      el.className = "table-ambience-loop";
      el.hidden = true;
      el.loop = true;
      el.preload = "auto";
      el.dataset["path"] = h.path;
      el.addEventListener("error", () => void (retryPlain(el) || sourceCannotPlay(h.path)));
      document.body.append(el);
      void setSource(el, urlOf(h.path));
      l = { el, node: null };
      loops.set(h.path, l);
    }
    const g = Math.max(0, Math.min(1, h.gain * ownGain(100)));
    l.el.dataset["gain"] = String(h.gain);
    const ctx = audioContext();
    l.node ??= ctx ? routeMedia(l.el, ctx) : null;
    if (l.node) {
      l.node.gain.value = g;
      l.el.volume = 1;
    } else {
      try {
        l.el.volume = g;
      } catch {
        // iOS: read-only; the gain path is the one that works there.
      }
    }
    l.el.muted = g === 0;
    if (l.el.paused) void l.el.play().catch((e: unknown) => void (refused(e) && setBlocked(true)));
  }
}

/** A player's window: what she hears of her scene's sources, asked of the server. */
let asking = false;
/** When this window last asked; a change of the board waiting for its ask. */
let lastAsk = 0;
let hearSoon: number | undefined;
/** The board changed (her token, the game master's edit): asked soon, at
 *  most once a second (hearPace.ts). */
function boardChanged(): void {
  if (hearSoon !== undefined || !table || table.controls || !here()) return;
  hearSoon = window.setTimeout(() => {
    hearSoon = undefined;
    void askHeard();
  }, hearWait(Date.now(), lastAsk));
}
async function askHeard(): Promise<void> {
  const h = here();
  if (worksOut) return;
  // A hidden window asks nothing (sound-web M3): asked again when shown.
  if (typeof document !== "undefined" && document.hidden) return;
  if (!table || table.controls || !h || !soundOn() || asking) {
    if (heard.length > 0 && !h) {
      heard = [];
      changed();
    }
    return;
  }
  asking = true;
  lastAsk = Date.now();
  const r = await commands.tableHear(h.board, h.scene, table.table).catch((): null => null);
  asking = false;
  const now = here();
  if (!r || r.status !== "ok" || !now || keyOf(now) !== keyOf(h)) return;
  const next = r.data.sounds.flatMap((s) => (typeof s.gain === "number" && Number.isFinite(s.gain) && s.gain > 0 ? [{ path: s.path, gain: Math.min(1, s.gain) }] : []));
  const same = next.length === heard.length && next.every((x, i) => heard[i]?.path === x.path && heard[i]?.gain === x.gain);
  if (same) return;
  heard = next;
  changed();
}

/** Start: the place followed, the person's volume, the first gesture, the
 *  playlists' ends and a player's sources. */
export function installAmbience(): void {
  // The loops made before the window's audio context (an iPhone before its
  // first tap) went by `el.volume`, which iOS ignores: once the context
  // runs they are routed and given their gain (review 2026-12-06).
  whenContext((c) => {
    changed();
    c.addEventListener("statechange", () => void (c.state === "running" && changed()));
  });
  // A context put to sleep while only a scene's sound plays is said too.
  watchAmbienceAudible(() => {
    const m = ambienceHere();
    const on = soundOn() || table === null;
    return on && ((!!m?.path && m.state === "playing" && ownGain(m.master) > 0) || [...loops.values()].some((l) => !l.el.muted));
  });
  onPlace(() => {
    // Another scene: what was heard of the last one goes (the board, or the
    // server, tells the new one's). The states of other scenes stay: a
    // player's window is told a scene's again when it comes back to it.
    heard = [];
    changed();
    void askHeard();
  });
  onSound(() => changed());
  addEventListener("verso:features-changed", () => changed());
  setInterval(watchEnds, 1000);
  // Asked when the board changes, and otherwise seldom (hearPace.ts).
  addEventListener(BOARD_ROOM_CHANGED, boardChanged);
  setInterval(() => void (hearDue(Date.now(), lastAsk) && askHeard()), HEAR_EVERY_MS / 2);
  document.addEventListener("visibilitychange", () => void (document.hidden || askHeard()));
  for (const t of ["pointerdown", "keydown", "touchend"]) {
    document.addEventListener(
      t,
      () => {
        if (!blocked) return;
        setBlocked(false);
        unlockAudio();
        player?.unlock();
        for (const l of loops.values()) void l.el.play().catch((e: unknown) => void (refused(e) && setBlocked(true)));
      },
      true,
    );
  }
}

/** For the tests and the harness: the elements that play here. */
/** Who waits for this window's scene sound to start or fail (UX 9 and M9
 *  of the real-app test of 2026-11-21: "tocando" was said before a broken
 *  file failed). */
let startWaiters: ((ok: boolean | null) => void)[] = [];
function settleStart(ok: boolean): void {
  const w = startWaiters;
  startWaiters = [];
  for (const f of w) f(ok);
}

/** Whether this window's scene sound starts (true), fails (false), or
 *  neither within `ms` (null: this window does not hear that scene, say). */
export function whenAmbienceStarts(ms: number): Promise<boolean | null> {
  return new Promise((resolve) => {
    let done = false;
    const f = (ok: boolean | null): void => {
      if (done) return;
      done = true;
      window.clearTimeout(t);
      resolve(ok);
    };
    const t = window.setTimeout(() => {
      startWaiters = startWaiters.filter((x) => x !== f);
      f(null);
    }, ms);
    startWaiters.push(f);
  });
}

export function ambienceElements(): { ambience: HTMLAudioElement | null; loops: HTMLAudioElement[] } {
  return { ambience: player?.el ?? null, loops: [...loops.values()].map((l) => l.el) };
}
