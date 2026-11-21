// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A field that writes once, when its edit is done (Fable 2026-11-21
// board-ui I4 and sound-web I6): a slider let go, a colour picker closed,
// a number field left or Enter pressed — the native `change` — never at
// every `input` event of a drag or a keystroke. So one gesture is one write
// to the board, one step of its history, one call to the server; a number
// that does not read (an emptied field between two digits) writes nothing
// and the field shows the record's value again when left. A live preview,
// when a field has one, is this window's alone and paced (`liveMs`).

export type CommitOpts = {
  /** The field's text as a value to write, or null when it does not read. */
  parse: (raw: string) => number | string | null;
  /** The value written, once per finished edit, only when it changed. */
  commit: (v: number | string) => void;
  /** This window's preview while the edit goes on (never a write). */
  live?: (v: number | string) => void;
  /** At most one preview per this many ms (the last one always comes). */
  liveMs?: number;
  /** The words a screen reader says for the value shown (a slider's). */
  valueText?: (raw: string) => string;
};

export type Bound = {
  /** The record's value now: shown unless the field is being edited. */
  show: (value: string) => void;
  dispose: () => void;
};

export function bindCommit(el: HTMLInputElement, o: CommitOpts): Bound {
  let written = el.value;
  let editing = false;
  let lastLive = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;
  const said = (): void => {
    if (o.valueText) el.setAttribute("aria-valuetext", o.valueText(el.value));
  };
  const preview = (): void => {
    pending = null;
    lastLive = Date.now();
    const v = o.parse(el.value);
    if (v !== null) o.live?.(v);
  };
  const onInput = (): void => {
    editing = true;
    said();
    if (!o.live) return;
    const wait = (o.liveMs ?? 100) - (Date.now() - lastLive);
    if (wait <= 0) preview();
    else if (pending === null) pending = setTimeout(preview, wait);
  };
  const onChange = (): void => {
    editing = false;
    if (pending !== null) {
      clearTimeout(pending);
      pending = null;
    }
    const v = o.parse(el.value);
    if (v === null) {
      el.value = written;
      said();
      return;
    }
    if (String(v) === String(o.parse(written))) return;
    written = el.value;
    o.commit(v);
  };
  const onBlur = (): void => {
    // Left with no change told (nothing finished): the record's value again.
    if (!editing) return;
    editing = false;
    if (o.parse(el.value) === null) {
      el.value = written;
      said();
    }
  };
  el.addEventListener("input", onInput);
  el.addEventListener("change", onChange);
  el.addEventListener("blur", onBlur);
  return {
    show: (value) => {
      written = value;
      if (editing) return;
      el.value = value;
      said();
    },
    dispose: () => {
      if (pending !== null) clearTimeout(pending);
      el.removeEventListener("input", onInput);
      el.removeEventListener("change", onChange);
      el.removeEventListener("blur", onBlur);
    },
  };
}

/** A number field or slider's text: a finite number at or above `min`. */
export const numberAtLeast =
  (min: number) =>
  (raw: string): number | null => {
    if (raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min ? n : null;
  };

/** A colour field's text: `#rrggbb`. */
export const colourOf = (raw: string): string | null => (/^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : null);
