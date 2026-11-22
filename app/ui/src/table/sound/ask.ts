// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The two questions of the table's music (ADR 0116 items 9 and 24): a file
// some players do not see — release it to the table and play, play without
// them, or cancel, never silent (Q3 a) — and "Play a file…", the folder's
// sound files as a list. Both are the page's own dialog (`dialog.ts`'s
// look): focus inside, Escape and a click outside cancel, the safe button
// first.

import { builtinName, builtinSrc, builtinsFor } from "./builtin";
import { trackName } from "./scene";
import { LANG } from "../../strings";
import { st } from "./strings";

type Choice<T> = { label: string; value: T; primary?: boolean; desc?: string; group?: string };

/** How long after the dialog opens a click with no press in it is taken
 *  for the ghost of the tap that opened it. */
export const GHOST_MS = 500;

/** Whether a click chooses: one from the keyboard (no count), one whose
 *  press began in the dialog, or any once the ghost's moment has passed —
 *  a click made by VoiceOver, Switch Control or voice control has a count
 *  and no pointer press before it, and was refused for good (Fable
 *  2026-11-22 ui M10). */
export function clickCounts(e: { detail: number }, pressed: boolean, openFor: number): boolean {
  return e.detail === 0 || pressed || openFor >= GHOST_MS;
}

function modal<T>(title: string, choices: Choice<T>[], cancel: T, list = false): Promise<T> {
  return new Promise<T>((resolve) => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const shade = document.createElement("div");
    shade.className = "confirm";
    const box = document.createElement("div");
    box.className = list ? "confirm-box table-sound-pick" : "confirm-box";
    box.setAttribute("role", list ? "dialog" : "alertdialog");
    box.setAttribute("aria-modal", "true");
    const text = document.createElement(list ? "h2" : "p");
    text.id = `table-sound-ask-${Math.random().toString(36).slice(2)}`;
    text.textContent = title;
    box.setAttribute("aria-labelledby", text.id);
    const actions = document.createElement(list ? "ul" : "div");
    actions.className = list ? "table-sound-pick-list" : "confirm-actions";
    const buttons: HTMLButtonElement[] = [];
    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "ghost";
    cancelButton.textContent = st.cancel;
    let done = false;
    // A finger's tap that opened it (a sound source put on a phone's board)
    // ends in a click the browser sends after the dialog is up, under the
    // same finger, which chose the item that happened to lie there: for a
    // moment only a press begun in the dialog, or the keyboard's click
    // (`clickCounts`).
    let pressed = false;
    const opened = performance.now();
    box.addEventListener("pointerdown", () => (pressed = true), true);
    const ours = (e: MouseEvent): boolean => clickCounts(e, pressed, performance.now() - opened);
    const finish = (v: T) => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      shade.remove();
      if (back?.isConnected) back.focus();
      resolve(v);
    };
    cancelButton.addEventListener("click", (e) => {
      if (ours(e)) finish(cancel);
    });
    if (!list) {
      actions.append(cancelButton);
      buttons.push(cancelButton);
    }
    let group: string | undefined;
    for (const c of choices) {
      if (list && c.group !== undefined && c.group !== group) {
        group = c.group;
        const head = document.createElement("li");
        head.className = "table-sound-pick-group";
        head.setAttribute("role", "presentation");
        head.textContent = c.group;
        actions.append(head);
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = c.primary ? "save" : list ? "ghost table-sound-pick-item" : "ghost";
      b.textContent = c.label;
      if (c.desc) b.title = c.desc;
      b.addEventListener("click", (e) => {
        if (ours(e)) finish(c.value);
      });
      buttons.push(b);
      if (list) {
        const li = document.createElement("li");
        li.append(b);
        actions.append(li);
      } else actions.append(b);
    }
    box.append(text, actions);
    if (list) {
      const foot = document.createElement("div");
      foot.className = "confirm-actions";
      foot.append(cancelButton);
      buttons.push(cancelButton);
      box.append(foot);
    }
    shade.append(box);
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        finish(cancel);
      } else if (e.key === "Tab" || ((e.key === "ArrowDown" || e.key === "ArrowUp") && list)) {
        e.preventDefault();
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const back = e.shiftKey || e.key === "ArrowUp";
        const next = (i + (back ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    };
    shade.addEventListener("mousedown", (e) => {
      if (e.target === shade) {
        e.preventDefault();
        finish(cancel);
      }
    });
    document.addEventListener("keydown", onKey, true);
    document.body.append(shade);
    (list ? buttons[0] : cancelButton)?.focus();
  });
}

/** Some players do not see the file: what the game master does (item 9). */
export function askUnheard(names: string[]): Promise<"release" | "without" | "cancel"> {
  return modal<"release" | "without" | "cancel">(
    st.askUnheard(names.length, names.join(", ")),
    [
      { label: st.without, value: "without" },
      { label: st.release, value: "release", primary: true },
    ],
    "cancel",
  );
}

/** "Play a file…": one of the folder's sound files, or none. */
export function pickTrack(files: readonly string[]): Promise<string | null> {
  if (files.length === 0) {
    return modal<string | null>(st.pickNone, [], null);
  }
  return modal<string | null>(
    st.pickTitle,
    files.map((f) => ({ label: trackName(f), value: f, desc: f })),
    null,
    true,
  );
}

/** A scene's sound or a source's (ADR 0124 item 11): one of Verso's own
 *  sounds — ambiences, then effects (`ambiencesOnly`: a source, which
 *  loops, offers no effect) — or one of the folder's sound files; none. */
export function pickSound(files: readonly string[], ambiencesOnly = false): Promise<string | null> {
  const own = builtinsFor(ambiencesOnly);
  const choices: Choice<string>[] = [
    ...own.map((s) => ({
      // An ambience that does not loop (a wave, a storm) says so in its
      // name, as the effects' group does (M9 of 2026-11-21).
      label: s.kind === "ambience" && !s.loop ? `${builtinName(s, LANG)} · ${st.pickOnce}` : builtinName(s, LANG),
      value: builtinSrc(s.id),
      group: `${st.pickOwn} · ${s.kind === "ambience" ? st.pickAmbiences : st.pickEffects}`,
      // An effect, or an ambience that does not loop, plays once; each says
      // its author (the credits point here, M10 of 2026-11-21).
      desc: [s.kind === "effect" ? st.pickEffectDesc : !s.loop ? st.pickOnceDesc : "", st.pickBy(s.by)].filter(Boolean).join(" · "),
    })),
    ...files.map((f) => ({ label: trackName(f), value: f, desc: f, group: st.pickFolder })),
  ];
  return modal<string | null>(st.pickSoundTitle, choices, null, true);
}
