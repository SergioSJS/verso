// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's music in this window (ADR 0116 section A): which source is
// active (the server's table, or this window alone), the person's own
// volume, mute and "Follow the table" (kept on this device, never sent),
// the player (a lazy chunk, loaded when a track first plays, item 30), the
// game master's flow — the release question for a file some players do not
// see, the scene that next and previous walk, the next track when one ends
// — and the first gesture that lets a late joiner hear (item 25).

import { convertFileSrc } from "@tauri-apps/api/core";
import { commands } from "../../bindings";
import { hasCapability } from "../../capabilities";
import { audioContext, unlockAudio, whenContext } from "../../dice3d/audio";
import { ui } from "../../dom";
import { tableOn } from "../record";
import { soundError } from "./words";
import { canPlay } from "./formats";
import type { Player } from "./player";
import { type Scene, nextIn, previousIn, trackName } from "./scene";
import { type Music, type SoundSource, type Wish, localSound } from "./source";
import { st } from "./strings";
import { ended, gain, settleLength } from "./sync";
import { EndWatch, UNOWNED_MS, afterFailure } from "./endWatch";
import { installSoundHere, onHere, soundSeat, soundsHere } from "./here";
import { fail } from "../../errors";

/** Whether the table's music exists in this window: its switch and the Table's. */
export function soundOn(): boolean {
  return tableOn() && hasCapability("tableSound");
}

const local = localSound();
let active: SoundSource = local;
let offActive: (() => void) | null = null;
const subs = new Set<() => void>();
function tell(): void {
  for (const fn of [...subs]) fn();
}
/** Told when anything the strip shows changes. */
export function onSound(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Something the cards show changed that the source did not say (a live share, ADR 0116 section B). */
export function soundChanged(): void {
  tell();
}

/** The source the strip and the player read. */
export function sound(): SoundSource {
  return active;
}

/** The folder the window's own music was played in: another folder stops it. */
let localFolder: string | null = null;
/** The table the source is (its folder and name); none: this window alone. */
let activeKey: string | null = null;
/** What this window ran at the last table it left: the track it asked
 *  for, the scene and the scene's loop. A rejoin of the same table (a
 *  reconnect, a switch flipped, a drop to the window's own music and back)
 *  takes them up again; before, the rejoin forgot them and the scene's list
 *  stopped at the end of its track (review 2026-12-06). */
let away: { key: string; ends: EndWatch; scene: Scene | null; sceneLoop: boolean } | null = null;

/** The server's table joined (its music), or none: this window alone in `folder`. */
export function setSoundSource(next: SoundSource | null, folder: string | null = null): void {
  const to = next ?? local;
  if (!next && folder !== localFolder) {
    localFolder = folder;
    void local.change("stop");
  }
  if (to === active) {
    if (next) next.close();
    return;
  }
  if (active !== local) active.close();
  offActive?.();
  const key = next ? `${folder ?? ""}\u0000${next.table ?? ""}` : null;
  if (activeKey !== null) away = { key: activeKey, ends, scene, sceneLoop };
  if (key !== null && away?.key === key) {
    ({ ends, scene, sceneLoop } = away);
    away = null;
  } else {
    ends = new EndWatch();
    scene = null;
  }
  activeKey = key;
  // One window of this device sounds at a table (here.ts).
  soundSeat(key);
  active = to;
  offActive = active.onChange(changed);
  changed();
}

// The person's own: kept on this device, never sent (item 22).
// `ambience`: the person's own volume of a scene's sound (ADR 0124 item
// 11, as Foundry's per-user *Ambient*), beside the music's.
type Own = { volume: number; muted: boolean; follow: boolean; ambience: number };
const KEY = "verso:table-sound";
function readOwn(): Own {
  const vol = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 80);
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Own>;
    return { volume: vol(raw.volume), muted: raw.muted === true, follow: raw.follow !== false, ambience: vol(raw.ambience) };
  } catch {
    return { volume: 80, muted: false, follow: true, ambience: 80 };
  }
}
let own: Own = readOwn();
export function ownSound(): Readonly<Own> {
  return own;
}
export function setOwn(change: Partial<Own>): void {
  own = { ...own, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(own));
  } catch {
    // Kept for this run only.
  }
  changed();
}

/** The scene the game master's play came from (a heading of a note): what next and previous walk. */
let scene: Scene | null = null;
/** Loop: off, the track (the table's `looping`), or the scene (the master's window wraps it). */
let sceneLoop = false;
export function loopMode(): "off" | "track" | "scene" {
  const m = active.music();
  if (m?.looping) return "track";
  return sceneLoop && scene ? "scene" : "off";
}
export function currentScene(): Scene | null {
  return scene;
}

// What the player says.
let blocked = false;
let failed = false;
let cannotHere = false;
let player: Player | null = null;
/** The table's music lowered while an embed plays for this person alone
 *  (src/audio/player.ts, ADR 0116 amendment of 2026-11-01): 1 is the gain as set. */
let duck = 1;
let loading: Promise<void> | null = null;
/** A live share waits for a gesture to be heard (share.ts): "Hear the table" too. */
let shareWaiting = false;
export function setShareWaiting(on: boolean): void {
  if (shareWaiting === on) return;
  shareWaiting = on;
  tell();
}
/** A live share cannot be heard in this page at all (no audio path: shareLife.ts), said in the tab. */
let shareDeaf = false;
export function setShareDeaf(on: boolean): void {
  if (shareDeaf === on) return;
  shareDeaf = on;
  tell();
}
/** A scene's sound (its ambience, a positional source) the engine refused
 *  to start without a gesture (ambience.ts): "Hear the table" too. */
let ambienceWaiting = false;
export function setAmbienceWaiting(on: boolean): void {
  if (ambienceWaiting === on) return;
  ambienceWaiting = on;
  tell();
  if (on) focusHear();
}
/** Whether a scene's sound is heard here now (ambience.ts): a sleeping context is said for it too. */
let ambienceAudible: () => boolean = () => false;
export function watchAmbienceAudible(fn: () => boolean): void {
  ambienceAudible = fn;
}
/** The control takes focus when it appears (item 26). */
function focusHear(): void {
  requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>(".music-hear, .table-mini-hear")].find((b) => b.getClientRects().length > 0)?.focus());
}
/** The window's audio context the system put to sleep (an iPhone's lock
 *  screen, a call, Siri leave it suspended or interrupted) while the
 *  table's sound goes through it: the music's element still plays, into
 *  nothing. Said as "Hear the table", woken by the next gesture. */
let asleep = false;
export function playerState(): { blocked: boolean; failed: boolean; cannotHere: boolean; shareWaiting: boolean; shareDeaf: boolean; ambienceWaiting: boolean } {
  // Asleep with only a scene's sound playing: asked as a scene's sound waiting.
  return { blocked: blocked || asleep, failed, cannotHere, shareWaiting, shareDeaf, ambienceWaiting: ambienceWaiting || (asleep && !tableAudible()) };
}

/** Whether a context in `state` plays nothing until it is resumed. */
export function sleeping(state: string | undefined): boolean {
  return state === "suspended" || state === "interrupted";
}

/** The file's address for this window: `/f/` on a server, `verso://` on the desktop. */
function urlOf(path: string): string {
  return convertFileSrc(path, "verso");
}

let lastRevision = -1;
let lastPath: string | null = null;
let told: string | null = null;
/** What was to be said before the Music tab was first drawn: said when it is. */
let pendingSay: string | null = null;
export function takePendingSay(): string | null {
  const s = pendingSay;
  pendingSay = null;
  return s;
}
function changed(): void {
  const m = active.music();
  let cannotNow = false;
  if (m?.path !== lastPath) {
    lastPath = m?.path ?? null;
    failed = false;
    cannotHere = !!m?.path && !canPlay(m.path, (mime) => document.createElement("audio").canPlayType(mime));
    if (cannotHere && m) active.cannotPlay(m.revision);
    cannotNow = cannotHere;
  }
  if (m && m.revision !== lastRevision) lastRevision = m.revision;
  ends.heard(m);
  if (cannotNow && m) skipFailed(m);
  apply();
  say(m);
  tell();
}

/** The polite announcement of a change of track or state (item 26), not of seeks. */
function say(m: Music | null): void {
  const line = !m || m.state === "stopped" ? (m ? st.stopped : null) : m.state === "playing" ? st.playing(nameOf(m)) : st.paused(nameOf(m));
  if (line === told) return;
  told = line;
  const live = document.querySelector(".table-sound-said");
  if (live && line) live.textContent = line;
  else if (line) pendingSay = line;
}

/** A share's start or end, said politely where the track changes are (item 26). */
export function sayShare(line: string): void {
  const live = document.querySelector(".table-sound-said");
  if (live) live.textContent = line;
  else pendingSay = line;
}

export function nameOf(m: Music): string {
  return m.path ? trackName(m.path) : st.hidden;
}

/** Give the player what plays now; load it the first time something does (item 30). */
function apply(): void {
  const m = active.music();
  const playable = soundOn() && !!m && !!m.path && m.state !== "stopped" && !cannotHere;
  if (!player && !playable) return;
  const want = {
    music: soundOn() ? m : null,
    url: playable && m?.path ? urlOf(m.path) : null,
    // Another window of this device sounds the table: this one plays muted, in time.
    gain: m && soundsHere() ? gain(m.master, own.volume, own.muted, own.follow) * duck : 0,
    serverNow: () => active.serverNow(),
  };
  if (player) {
    player.set(want);
    return;
  }
  loading ??= import("./player").then(({ Player }) => {
    player = new Player({
      blocked: () => {
        if (!blocked) {
          blocked = true;
          tell();
          focusHear();
        }
      },
      started: () => {
        failedHere.clear();
        if (blocked) {
          blocked = false;
          tell();
        }
      },
      failed: () => {
        failed = true;
        const now = active.music();
        if (now) active.cannotPlay(now.revision);
        tell();
        if (now) skipFailed(now);
      },
      length: reportLength,
    });
    player.set({ ...want, music: active.music(), serverNow: () => active.serverNow() });
    apply();
  });
}

/** An element read the length of the table's track (ms): told to the table when
 *  it has none or another (an early estimate); only by whoever controls the music. */
export function reportLength(ms: number): void {
  const now = active.music();
  if (!now || !active.controls()) return;
  const say = settleLength(now.durationMs, ms);
  if (say !== null) void active.change("duration", say);
}

/** "Hear the table": inside the person's gesture. */
export function hearTable(): void {
  unlockAudio();
  player?.unlock();
  if (asleep) {
    asleep = false;
    tell();
  }
}

/** What the game master's play asks first: the players who do not see the file. */
export type Unheard = (names: string[]) => Promise<"release" | "without" | "cancel">;

/** Play `path` for the table (or for this window alone), from `from`'s scene.
 *  Call it inside the gesture: the audio is unlocked before any await. */
export async function playTrack(path: string, from: Scene | null, unheard: Unheard, positionMs = 0): Promise<string | null> {
  unlockAudio();
  if (!active.controls()) return st.onlyMaster;
  if (from !== scene) failedHere.clear();
  scene = from;
  ends.asking(path);
  const opts = { looping: false, durationMs: null, ask: true, positionMs };
  const first = await active.play(path, opts);
  if (first.error) return first.error;
  if (first.unheard && first.unheard.length > 0) {
    const answer = await unheard(first.unheard);
    if (answer === "cancel") return null;
    if (answer === "release") {
      const r = await commands.accessSet([path], { kind: "set", set: { whole: "see", rows: [] }, secret_name: null });
      if (r.status !== "ok") return st.releaseFailed(soundError(r.error));
      ui.status.textContent = st.released(trackName(path));
    }
    const again = await active.play(path, { ...opts, ask: false });
    if (again.error) return again.error;
  }
  player?.unlock();
  return null;
}

/** A control of the game master's (pause, seek, volume...): the refusal's words, or null. */
export async function control(wish: Wish, value: number | null = null, looping?: boolean): Promise<string | null> {
  unlockAudio();
  return active.change(wish, value, looping);
}

/** Loop: off, then the track, then the scene (when the play came from one), then off. */
export async function cycleLoop(): Promise<string | null> {
  const mode = loopMode();
  if (mode === "off") return control("loop", null, true);
  if (mode === "track") {
    sceneLoop = !!scene;
    const r = await control("loop", null, false);
    tell();
    return r;
  }
  sceneLoop = false;
  tell();
  return null;
}

/** The next or previous track of the scene; none: nothing. */
export function neighbour(dir: 1 | -1): string | null {
  const m = active.music();
  if (!m?.path) return null;
  return dir > 0 ? nextIn(scene, m.path, sceneLoop) : previousIn(scene, m.path, sceneLoop);
}
export async function step(dir: 1 | -1, unheard: Unheard): Promise<string | null> {
  const to = neighbour(dir);
  return to ? playTrack(to, scene, unheard) : null;
}

/** The game master's window plays the next track of the scene when one ends,
 *  or stops it (item 11): checked once a second, and only by the window
 *  that asked for the track (endWatch.ts): another knows no scene, and
 *  stops it only when nobody moved it on for a few seconds. */
let ends = new EndWatch();
let unheardAsk: Unheard = () => Promise.resolve("cancel");
export function askUnheardWith(fn: Unheard): void {
  unheardAsk = fn;
}
function watchEnd(): void {
  const m = active.music();
  if (!m || !active.controls() || !soundOn()) return;
  const now = active.serverNow();
  if (!ended(m, now)) return;
  if (!ends.moveOn(m)) {
    if (active.shared && ended(m, now - UNOWNED_MS) && ends.unowned(m)) void active.change("stop");
    return;
  }
  const to = neighbour(1);
  if (to) void playTrack(to, scene, unheardAsk);
  else void active.change("stop");
}

/** The scene's tracks that did not play in this window in this pass; a
 *  track that plays, or another scene, clears it. */
const failedHere = new Set<string>();
/** A track of the scene did not load or decode in the window that asked
 *  for it (decided 2026-12-06): the next one plays, said with the file's
 *  name; when every track failed, the list stops and says so. A track
 *  played alone, not from a scene, is left as it was (said in the tab). */
function skipFailed(m: Music): void {
  if (!m.path || !scene || !active.controls() || !soundOn() || !ends.moveOn(m)) return;
  failedHere.add(m.path);
  const { to, all } = afterFailure(m.looping ? [m.path] : scene.tracks, sceneLoop, m.path, failedHere);
  fail(all ? st.noneCouldPlay : st.skipped(trackName(m.path)));
  if (to) void playTrack(to, scene, unheardAsk);
  else void active.change("stop");
}

/** Start: the switch followed, the end watched, the first gesture unlocks a waiting track. */
export function installTableSound(): void {
  addEventListener("verso:features-changed", () => changed());
  // The person's own volume, mute and Follow are the device's: another
  // window of the app that changes them is heard here at once (a key of
  // null: the storage was cleared).
  addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    own = readOwn();
    changed();
  });
  setInterval(watchEnd, 1000);
  // This window starts or stops sounding the table (here.ts): the music,
  // a scene's sound and a live share follow (they listen to `onSound`).
  installSoundHere();
  onHere(() => changed());
  // Every gesture wakes a context the system put to sleep, whatever the
  // dice's sound and the chime say (their own wake, dice3d/audio.ts
  // `armAudio`, runs only while they are on): the music and the scenes'
  // sound go through it too.
  for (const t of ["pointerdown", "keydown", "touchend"]) {
    document.addEventListener(
      t,
      () => {
        if (blocked || shareWaiting || sleeping(audioContext()?.state)) hearTable();
      },
      true,
    );
  }
  whenContext((c) =>
    c.addEventListener("statechange", () => {
      const now = sleeping(c.state) && (tableAudible() || ambienceAudible());
      if (now === asleep) return;
      asleep = now;
      tell();
    }),
  );
  offActive = active.onChange(changed);
}

/** Whether the Music tab is on screen now (set by the panel). */
let musicShown: () => boolean = () => false;
export function watchMusicOnScreen(fn: () => boolean): void {
  musicShown = fn;
}
export function musicOnScreen(): boolean {
  return soundOn() && musicShown();
}

export function setDuck(factor: number): void {
  if (factor === duck) return;
  duck = factor;
  apply();
}

/** Whether this window plays its own music, the folder having no table joined. */
export function soundAlone(): boolean {
  return active === local;
}

/** Whether the table's music is heard in this window now: a track this
 *  person sees, playing, the switch on, not muted or unfollowed. */
export function tableAudible(): boolean {
  const m = active.music();
  return soundOn() && soundsHere() && !!m?.path && m.state === "playing" && !cannotHere && !failed && gain(m.master, own.volume, own.muted, own.follow) > 0;
}

/** For the tests and the harness: the player's element, if loaded. */
export function playerElement(): HTMLAudioElement | null {
  return player?.el ?? null;
}
