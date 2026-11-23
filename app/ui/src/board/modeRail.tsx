// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail (ADR 0124 items 1, 4, 8 and 9; its rule is `railModel.ts`):
// a vertical toolbar on the board's right edge, one mode at a time, under
// the board's top-right toolbar. Each button is its mode's icon, named by
// our tooltip after 200 ms (`barTip.tsx`) with its key, and by its
// accessible name. The mode chosen is `aria-pressed`, framed and its icon
// filled: never colour alone. Roving focus: one tab stop, ↑ ↓ Home End move,
// Enter or Space choose. A dimmed mode stays in its place, its reason in
// the tooltip. The game master's foot of the rail, after a divider, holds
// "Trazer todos aqui". On a phone the rail is a bottom bar in the same
// order: the modes that fit (44 px each), the rest behind ⋯.
//
// The sub-rail of the modes that have no editor of their own (Tokens) stands
// beside the rail as the editors' do (`subRail.tsx`); a mode with no tools
// (Som, a player's Tokens) has none. → or ← enters it.

import { SUN } from "./lightDraw";
import { type JSX, type KeyboardEvent as ReactKey, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type IconName } from "../icons";
import { useBarTip } from "./barTip";
import { FOOT_DIVIDER, MODE_KEYS, type ModeId, type RailMode, phoneBar, roveTo } from "./railModel";
import { type RailStrings } from "./railStrings";
import { RAIL_COUNT, SubBtn, SubRail, subRailEntry } from "./subRail";
import { ICO } from "./tools";
import { Ico } from "./vttUi";

/** A token: a circle with a head (tokenLayer.tsx's own). */
const TOKEN_ICON = "M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M8 4.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M4.5 12.5c.8-1.8 2-2.5 3.5-2.5s2.7.7 3.5 2.5";

const LOOK: Record<ModeId, { name?: IconName; d?: string }> = {
  tokens: { d: TOKEN_ICON },
  draw: { name: "edit" },
  measure: { d: ICO.ruler },
  walls: { d: ICO.walls },
  fog: { d: ICO.fog },
  notes: { name: "note" },
  teleport: { d: ICO.teleport },
  light: { d: SUN },
  sound: { name: "music" },
};

export type RailFoot = { label: string; title: string; run: () => void; testId: string; d: string };

type Props = {
  rs: RailStrings;
  modes: readonly RailMode[];
  mode: ModeId;
  choose: (m: ModeId) => void;
  /** Desenho: the letters are Excalidraw's, the tooltips say Alt + the letter. */
  foot?: RailFoot | undefined;
  phone: boolean;
};

export function ModeRail({ rs, modes, mode, choose, foot, phone }: Props): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const { bind, tip } = useBarTip();
  const [width, setWidth] = useState(390);
  const [menu, setMenu] = useState(false);
  const [focus, setFocus] = useState(() => Math.max(0, modes.findIndex((m) => m.id === mode)));
  // What the chosen mode's tools hold ("32 paredes, 5 portas", subRail.tsx):
  // said by its button's tooltip, the tools' column having no head.
  const [count, setCount] = useState<string | null>(null);
  useEffect(() => {
    const root = box.current?.closest<HTMLElement>(".board-root");
    if (!root) return;
    setCount(root.dataset["railCount"] ?? null);
    const heard = (e: Event): void => setCount((e as CustomEvent<string | null>).detail ?? null);
    root.addEventListener(RAIL_COUNT, heard);
    return () => root.removeEventListener(RAIL_COUNT, heard);
  }, []);
  useLayoutEffect(() => {
    const el = box.current?.parentElement;
    if (!phone || !el) return;
    const read = (): void => setWidth(el.clientWidth);
    read();
    const w = new ResizeObserver(read);
    w.observe(el);
    return () => w.disconnect();
  }, [phone]);
  // On a phone the foot (Trazer todos aqui, Meu token) is the bar's last
  // place: it stays in the row when everything fits, else goes behind ⋯ last.
  type Item = RailMode | "foot";
  const items: Item[] = foot ? [...modes, "foot"] : [...modes];
  const bar = phone ? phoneBar(items, width, foot ? FOOT_DIVIDER : 0) : { row: items, rest: [] as Item[] };
  const row = bar.row.filter((x): x is RailMode => x !== "foot");
  const rest = bar.rest.filter((x): x is RailMode => x !== "foot");
  const footIn = foot !== undefined && bar.rest.includes("foot") ? undefined : foot;
  const footOut = foot !== undefined && bar.rest.includes("foot") ? foot : undefined;
  const more = bar.rest.length > 0;
  // The focus follows the mode when it changes by a key or elsewhere: to
  // the ⋯ when the mode is behind it (a phone's bar).
  useEffect(() => {
    const i = row.findIndex((m) => m.id === mode);
    if (i >= 0) setFocus(i);
    else if (rest.some((m) => m.id === mode)) setFocus(row.length);
  }, [mode]);
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [menu]);
  const alt = mode === "draw";
  const pick = (m: RailMode): void => {
    if (m.off !== null) return;
    choose(m.id);
  };
  const onKey = (e: ReactKey<HTMLButtonElement>, i: number): void => {
    // Into the mode's sub-rail: → or ← beside it (↑ to a phone's row above).
    const into = phone ? e.key === "ArrowUp" : e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (into) {
      const to = box.current ? subRailEntry(box.current) : null;
      if (to) {
        e.preventDefault();
        e.stopPropagation();
        to.focus();
      }
      return;
    }
    const n = row.length + (footIn ? 1 : 0) + (more ? 1 : 0);
    const to = roveTo(i, e.key, n, phone);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    setFocus(to);
    box.current?.querySelectorAll<HTMLButtonElement>(":scope > .board-rail-btn, :scope > .board-rail-more-wrap > .board-rail-btn")[to]?.focus();
  };
  const button = (m: RailMode, i: number): JSX.Element => {
    const on = m.id === mode;
    const name = rs.mode[m.id];
    const tipOf = bind(m.id, rs.tip(m.id, alt), m.off ?? (on && count ? `${rs.desc[m.id]} · ${count}` : rs.desc[m.id]));
    return (
      <button
        key={m.id}
        type="button"
        className={`board-rail-btn${on ? " is-on" : ""}`}
        aria-label={name}
        aria-pressed={on}
        aria-disabled={m.off !== null ? true : undefined}
        aria-keyshortcuts={`${alt ? "Alt+" : ""}${MODE_KEYS[m.id].toUpperCase()}`}
        tabIndex={i === focus ? 0 : -1}
        data-mode={m.id}
        data-testid={`board-rail-${m.id}`}
        onClick={() => pick(m)}
        onKeyDown={(e) => onKey(e, i)}
        {...tipOf}
        onFocus={(e) => {
          setFocus(i);
          tipOf.onFocus(e);
        }}
      >
        <Ico {...LOOK[m.id]} />
      </button>
    );
  };
  const at = row.length;
  return (
    <div className={`board-rail${phone ? " is-phone" : ""}`} ref={box} role="toolbar" aria-orientation={phone ? "horizontal" : "vertical"} aria-label={rs.rail} data-testid="board-rail" data-mode={mode} onPointerDown={(e) => e.stopPropagation()}>
      {row.map(button)}
      {more && (
        <span className="board-rail-more-wrap">
          <button
            type="button"
            className={`board-rail-btn is-more${rest.some((m) => m.id === mode) ? " is-on" : ""}`}
            aria-label={rs.more}
            aria-haspopup="menu"
            aria-expanded={menu}
            tabIndex={focus === at ? 0 : -1}
            data-testid="board-rail-more"
            onClick={() => setMenu((o) => !o)}
            onKeyDown={(e) => onKey(e, at)}
            {...bind("more", rs.more)}
          >
            <Ico name="more" />
          </button>
          {menu && (
            <div className="vtt-menu board-rail-menu" role="menu" aria-label={rs.more} data-testid="board-rail-menu">
              {rest.map((m) => (
                <button key={m.id} type="button" role="menuitemradio" aria-checked={m.id === mode} aria-disabled={m.off !== null ? true : undefined} className="vtt-menu-item" data-testid={`board-rail-${m.id}`} onClick={() => (setMenu(false), pick(m))}>
                  <Ico {...LOOK[m.id]} />
                  <span>{rs.mode[m.id]}</span>
                </button>
              ))}
              {footOut && (
                <>
                  <hr className="vtt-menu-sep" />
                  <button type="button" role="menuitem" className="vtt-menu-item" title={footOut.title} data-testid={footOut.testId} onClick={() => (setMenu(false), footOut.run())}>
                    <Ico d={footOut.d} />
                    <span>{footOut.label}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </span>
      )}
      {footIn && (
        <>
          <span className="board-rail-div" aria-hidden="true" />
          <button type="button" className="board-rail-btn is-foot" aria-label={footIn.label} tabIndex={focus === at + (more ? 1 : 0) ? 0 : -1} data-testid={footIn.testId} onClick={footIn.run} onKeyDown={(e) => onKey(e, at + (more ? 1 : 0))} {...bind("foot", footIn.label, footIn.title)}>
            <Ico d={footIn.d} />
          </button>
        </>
      )}
      {tip}
    </div>
  );
}

export type SubTool = { id: string; label: string; title: string; run: () => void; pressed?: boolean | undefined; disabled?: boolean | undefined; icon?: IconName; d?: string; testId: string; /** One of a choice (a radio's part), never a switch: its name said, never "off". */ choice?: boolean };

/** The sub-rail of a mode with no editor of its own (`subRail.tsx`): its
 *  tools as icons beside the rail; none, no sub-rail. Its hint line, and a
 *  note of what comes later, stand at the board's foot. */
export function SubColumn({ rs, lang, mode, tools, note, hint }: { rs: RailStrings; lang: string; mode: ModeId; tools: readonly SubTool[]; note?: string | undefined; hint?: string | undefined }): JSX.Element | null {
  if (tools.length === 0 && !note && !hint) return null;
  return (
    <>
      {tools.length > 0 && (
        <SubRail label={rs.sub(mode)} lang={lang}>
          {tools.map((t) => (
            <SubBtn key={t.id} id={t.id} label={t.label} title={t.title} icon={t.icon} d={t.d} pressed={t.pressed} toggle={t.pressed !== undefined && !t.choice} disabled={t.disabled} run={t.run} testId={t.testId} />
          ))}
        </SubRail>
      )}
      {(hint || note) && (
        <div className="board-edit-foot is-quiet">
          {/* Keyed by what it says: new words show for their 6 s again (css/rail.css). */}
          <div className="board-edit-hint" key={`${mode}:${hint ?? ""}`}>
            {hint && (
              <span className="board-edit-hint-text" aria-hidden="true">
                {hint}
              </span>
            )}
            {note && (
              <span className="board-edit-hint-text board-rail-note" data-testid="board-rail-note">
                {note}
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );
}
