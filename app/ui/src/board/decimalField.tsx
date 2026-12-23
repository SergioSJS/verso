// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A number typed freely (sceneDistance.ts): the scene's distance per cell in
// its two places, and the cell's size. What is typed stays while it is not a
// number that serves (an empty field, "1,", the "1" of "150"), said under
// the field, and left like that the field goes back to the value it had and
// says so. It reverted without a word, and a cell of "1" was made the
// smallest cell under the hand, so "150" typed over it came out as "450"
// (the VTT review of 2026-12-22).

import { type JSX, useState } from "react";
import { numberText } from "./scene";
import { badNumber, within } from "./sceneDistance";

type Props = {
  id?: string;
  lang: string;
  value: number;
  onValue: (v: number) => void;
  /** Bounds served; none: any number above zero. */
  min?: number;
  max?: number;
  label?: string;
  className?: string;
  testid?: string;
  /** The arrows up and down, as a number field has them. */
  onStep?: (by: 1 | -1) => void;
};

export function DecimalField({ id, lang, value, onValue, min = 0, max = Infinity, label, className, testid, onStep }: Props): JSX.Element {
  const [text, setText] = useState<string | null>(null);
  const [left, setLeft] = useState<string | null>(null);
  const bad = text !== null && within(text, min, max) === null;
  const say = bad ? (text.trim() === "" ? null : badNumber(lang, text, min, max)) : text === null ? left : null;
  // The type is left out (it is text): Excalidraw's `.excalidraw input[type=text]` would dress it, over the red line of a bad value.
  return (
    <>
      <input
        id={id}
        inputMode="decimal"
        aria-label={label}
        className={className}
        aria-invalid={bad || undefined}
        value={text ?? numberText(value, lang)}
        onChange={(e) => {
          setLeft(null);
          setText(e.target.value);
          const n = within(e.target.value, min, max);
          if (n !== null) onValue(n);
        }}
        onKeyDown={(e) => {
          if (!onStep || (e.key !== "ArrowUp" && e.key !== "ArrowDown") || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          setText(null);
          onStep(e.key === "ArrowUp" ? 1 : -1);
        }}
        onBlur={() => {
          setLeft(bad ? badNumber(lang, text, min, max, numberText(value, lang)) : null);
          setText(null);
        }}
        data-testid={testid}
      />
      {say && (
        <small className="board-field-bad" role="status" data-testid={testid ? `${testid}-bad` : undefined}>
          {say}
        </small>
      )}
    </>
  );
}
