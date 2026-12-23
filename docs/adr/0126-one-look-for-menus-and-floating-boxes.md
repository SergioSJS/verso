# ADR 0126 — One look for the window's menus and floating boxes

- Date: 2026-12-22
- Source: the maintainer, 2026-12-22, on the strip of buttons that opened over
  a picked teleport point ("que modal horroroso de botões, por que ele é
  assim? horizontal? você já fez um monte desses no projeto"), then, seeing
  the menu that took its place: the instructions should say it, "para que
  seja seguido a cada construção, tipo sempre aplicar algum ícone, sempre
  fazer esse estilo visual, justamente para não dar essa divergência". What
  he said is marked `[DECIDED 2026-12-22]`; the rest was the author's, and he
  accepted it on 2026-12-23 over pictures of the menus on the desktop and on a
  phone (*"por mim tá aprovado"*). Written by Opus 5.6; to be read by the other model
  ([0032](0032-author-and-reviewer-roles.md)).
- Builds on: [0029](0029-guardrails-in-ci.md),
  [0035](0035-cross-cutting-requirements.md),
  [0076](0076-the-window-on-every-screen.md),
  [0121](0121-a-virtual-tabletop-layer-on-the-board.md) (the round of
  2026-12-22), [0124](0124-the-vtt-mode-rail.md).
- Status in the briefing: not present.

## Context

Each tool of the board had drawn its own box for the thing picked: the
teleport point, the light, the sound source, the wall, the door, several
walls. Each was a strip that grew sideways, wrapped, and lay over the tokens;
some rows had an icon and some did not. The right-click menus had no icon at
all, and a base's menu said the current view with a tick typed into the text.

The rule existed, as a comment at the top of a style sheet since 2026-11-17
(*an icon of the app's set and a short word*). Nobody building a new tool had
to read it, and nothing failed when it was not followed.

## Decision

### 1. Every row and button of a menu has an icon `[DECIDED 2026-12-22]`

An icon of the app's own set (`app/ui/src/icons.ts`, or a path on the same
16-unit grid), then a short word.

### 2. One style, the same in every tool `[DECIDED 2026-12-22]`

What is done to a picked thing is a narrow vertical menu beside it, one thing
on each line. Never a strip of buttons side by side. A new tool takes the
shared piece and does not draw its own.

### 3. It is in the instructions `[DECIDED 2026-12-22]`

[`CLAUDE.md`](../../CLAUDE.md) §5 carries the rule, and
[`AGENTS.md`](../../AGENTS.md) points to it.

### 4. The shared pieces `[DECIDED 2026-12-23]`

| For | Piece |
|---|---|
| What is picked on the map | `PickedMenu` and its rows (`app/ui/src/board/pickedMenu.tsx`) |
| A right click, a **⋯** or a chip's list on the board | `MenuRow`, `MenuActs` (`app/ui/src/board/vttUi.tsx`) |
| A menu anywhere else in the window | `showMenu` (`app/ui/src/menu.ts`) |
| Many fields set together (the grid's aligner) | a panel, a column at the board's right |
| A field (`input`, `select`, `textarea`) | nothing to do: `app/ui/css/base.css` dresses it. A screen's own rule sets its size, and draws its line, if it must, with `--control-line`, never `--hair` |

A field inside Excalidraw's own box (the grid's aligner) leaves
`type="text"` out: Excalidraw's rule looks for it and would dress the field
its own way.

### 5. The shape of a menu `[DECIDED 2026-12-23]`

- The name of what it is about on top, when the menu is of a picked thing.
- What removes or destroys is the last row, after a line, in red.
- On or off, or the one chosen, is said by a tick as well as the colour.
- A row's words stay on one line. A value that does not fit beside them goes
  under them, over the row's whole width; it never squeezes them into a
  narrow column (`PickedField`; the maintainer on 2026-12-22, of *Meu /
  volume do / ambiente* beside its slider: *"isso não ficou bom"*).
- It opens beside the thing and over no token while there is room.
- On a phone the order is the same and each row has 44 px; the arrows go from
  row to row, Esc closes it and the focus goes back.

### 6. What has no icon `[DECIDED 2026-12-23]`

A line between two parts, a heading or a note, the answers to a question
(*Remove* · *Cancel*), the menu bar of Windows and Linux, and rows put inside
Excalidraw's own right-click menu, whose rows have none.

The answers to a question have one shape too (the maintainer on 2026-12-23,
of *Cancel* beside *Delete the scene*: *"por que cada botão tem altura
diferente? provavelmente temos esse problema em outros modais"*): every row of
them, in any dialog, is dressed by `app/ui/css/answers.css` and by nothing
else — one height (44 px under a finger), one letter, one corner and a line;
the one that does it is filled. The ring of the focus is drawn inside the
button, since around it, it read as a taller one.

### 7. Seen before it is called done `[DECIDED 2026-12-23]`

A new menu, panel or bar is looked at in a picture, in the light and the dark
theme, on a desktop and on a 390 px phone.

### 8. What holds it `[DECIDED 2026-12-23]`

- **The types.** `RowIcon`, `MenuItem` and the rows of the shared pieces
  require the icon: a row without one does not compile.
- **`scripts/check-ui-shape.mjs`**, in `scripts/check.sh` and in the CI: a
  menu's row written by hand outside the shared pieces fails, and so does a
  floating box that wraps its row, and a field drawn with the page's
  hairline, and a dialog's own rule for the size of its answers. Its short
  lists of exceptions carry a reason for each. Seen failing on the code of the
  day before.

## Discarded alternatives

- **The written rule alone.** It is what there was, as a comment, and each
  tool still came out its own way.

## Consequences

- A menu that needs something the shared row lacks changes the shared row,
  and every menu gains it.
- The two checks see the shape of the code, not the picture: a menu that
  compiles can still be ugly, which is why item 7 asks for a look.
