// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The React side of `commitBind.ts`: an input that writes once per
// finished edit (a slider let go, a picker closed, a field left), showing
// the record's value whenever it is not being edited.

import { type InputHTMLAttributes, type JSX, useEffect, useRef } from "react";
import { type Bound, type CommitOpts, bindCommit } from "./commitBind";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "onInput"> & {
  value: string | number;
  parse: CommitOpts["parse"];
  onCommit: CommitOpts["commit"];
  onLive?: CommitOpts["live"];
  liveMs?: number;
  valueText?: (raw: string) => string;
};

export function CommitInput({ value, parse, onCommit, onLive, liveMs, valueText, ...rest }: Props): JSX.Element {
  const ref = useRef<HTMLInputElement>(null);
  const bound = useRef<Bound | null>(null);
  const cb = useRef({ parse, onCommit, onLive, valueText });
  cb.current = { parse, onCommit, onLive, valueText };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const b = bindCommit(el, {
      parse: (r) => cb.current.parse(r),
      commit: (v) => cb.current.onCommit(v),
      live: onLive ? (v) => cb.current.onLive?.(v) : undefined,
      liveMs,
      valueText: valueText ? (r) => cb.current.valueText?.(r) ?? "" : undefined,
    });
    bound.current = b;
    return () => {
      b.dispose();
      bound.current = null;
    };
  }, []);
  useEffect(() => bound.current?.show(String(value)), [value]);
  return <input ref={ref} defaultValue={String(value)} aria-valuetext={valueText?.(String(value))} {...rest} />;
}
