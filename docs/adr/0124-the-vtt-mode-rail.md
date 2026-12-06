# ADR 0124 — The VTT mode rail: one board for everyone, modes on the right, Jogar removed

- Date: 2026-11-19
- Source: the maintainer, 2026-11-19, after comparing the table with Foundry
  VTT: the bar mixed tools and switches and the ▶ Jogar / Preparar split cost
  the board its strength (notes, sheets, clues and drawings around the map).
  The coordinating session proposed a vertical mode rail like Foundry's layer
  controls; he agreed (*"eu concordo"*) and added sound per scene. His
  decisions are marked `[DECIDED 2026-11-19]`; everything else is the
  author's and marked `[PROPOSED]`. Written by Opus 5.5; to be read by the
  other model ([0032](0032-author-and-reviewer-roles.md)).
- Foundry was read only in its **public** knowledge base (ADR 0009's rule
  applied by analogy; none of its source was read): the Tutorial (layer
  controls, scene navigation, pause), Basic Controls (keys), Tokens,
  Measurement, Tiles, Walls, Lighting, Ambient Sounds, Journal, Scenes
  (active and viewed scene, *Activate*, *pull to scene*, the scene's
  playlist), Playlists and Pings. Atlas VTT was not read for this record.
- Builds on: [0121](0121-a-virtual-tabletop-layer-on-the-board.md) (item 13's
  play view, bring, player window and the table bar; items 3, 7, 8, 20, 21;
  the token HUD), [0116](0116-music-and-sound-at-the-table-heard-by-everyone.md)
  (table sound), [0090](0090-maps-on-the-board.md) (pins),
  [0057](0057-board-json-canvas.md), [0113](0113-one-access-model-for-a-table.md),
  [0035](0035-cross-cutting-requirements.md), [0026](0026-core-ui-contract-inviolable-rules.md).
- Supersedes in part: 0121 item 13's *Prepare and Play* (2026-11-17), its
  decided (a) *a table player opens straight into Jogar*, and the as-built
  bar's *mode* and *tools* groups. The supersession rests on the
  maintainer's decision of 2026-11-19 (the rail, Jogar removed), not on this
  record's acceptance, which is still his to give; 0121 has its pointer line
  (step R7, built 2026-11-20).
- Status in the briefing: not present.

## Context

Since 2026-11-17 a board with a scene has two modes. *Preparar* is the
Excalidraw board. *Jogar* is a second renderer, `playView.tsx`, laid over the
board: it draws the map, grid, fog, tokens, and copies of the note cards and
drawings. The copies came later (2026-11-18), as the maintainer found the
board's things missing there. One bar above both carries four groups: the
mode, the tools (Régua, Paredes, Névoa, Grade, Teleporte), the switches and
the session.

Three costs showed in use:
- Jogar loses the board: no drawing, no dragging a note beside the map, and a
  player's sheet and clues are not around the map.
- Every board feature needs a second, read-only copy in Jogar. That is about
  3,000 lines in `board/play*.ts(x)`.
- A player's drag on the board is refused (0121 P0 (q): *she moves it in
  Jogar*), so the board alone is not playable.

Foundry solves the same problem with a column of **layer controls**. Each
layer decides what the pointer touches, and its tools appear in a
**sub-column beside it**. Foundry's layers, from its public articles:

| Foundry layer | Its tools (public docs) |
|---|---|
| Basic / Token | Select Tokens, Select Targets, Measure Distance; pings (hold the click; Alt: alert; Shift: GM-only *Pan Canvas* ping centres every user on the scene at the GM's zoom) |
| Measurement | Ruler, Circle / Cone / Rectangle / Ray templates, Clear Templates |
| Tiles | Select, Place Tile, Tile Browser, Snap to grid, Palette; overhead tiles, roofs, occlusion |
| Drawing | Shapes, freehand, text, Configure defaults, Clear; players only if granted |
| Walls | Select, Draw; presets (Solid, Terrain, Invisible, Ethereal, Door, Secret Door, Window); Snap; Palette; Clear |
| Lighting | Draw Light, To Daylight, To Darkness, **Reset Fog of War**, Clear Lights |
| Ambient Sounds | Draw Ambient Sound (a point and a radius heard by controlled tokens, optionally blocked by walls, eased), Preview, Clear |
| Journal Notes | A note pinned on the scene opens its entry; who sees it follows the entry's permission |

Around the canvas, Foundry also has:
- a **Scene Navigation** bar of scene bookmarks;
- *View* (the scene for me) and *Activate* (the scene for everyone; it pulls
  all users and starts the scene's **playlist** and **playlist sound**);
- *pull to scene* for one player, from the players list;
- Space to pause;
- **Playlists**, with each user's own *Playlists / Ambient / Interface*
  volumes.

## Decision

### 1. The rail `[DECIDED 2026-11-19]`

- **A vertical rail of modes on the board's right edge.** The left side
  belongs to Excalidraw's own tools.
- **One mode at a time.** A mode decides what the pointer touches.
- The order: **Tokens · Desenho · Medir · Paredes · Névoa · Notas · Teleporte
  · Iluminação · Som**.
- **Tokens is the default at a table.** Only tokens answer clicks there, and
  the map cannot move by accident. This replaces Jogar's protection.
- **Iluminação** comes with 0121 T13 (later).
- **Som** is ambient sound **per scene** (item 11).

The details are `[PROPOSED]`:
- The rail shows once the board has a scene. A board with none stays a plain
  Excalidraw board.
- It sits under the board's top-right toolbar (*Fazer uma cena*, *Tornar
  token* stay there) and left of the app's right panel.
- Buttons are 32 px with a mouse and 44 px on touch.
- **Iluminação is absent until T13 ships.** No dead button.
- The game master lands in the mode he last used on that board, remembered in
  this browser only. The first time, he lands in Tokens. A player always
  lands in Tokens.
- **Leaving a mode is choosing another.** The tools' *Concluir / Pronto*
  buttons go.

### 2. What each mode touches `[PROPOSED]`

Each mode answers only its own objects. Everything else is drawn and is not
touchable.

| Mode | The pointer hits | Excalidraw | Who |
|---|---|---|---|
| Tokens | A token (padded circle, 28 px with a mouse, 44 px with a finger): select (HUD), drag (judged); a door's button (GM); a note card or pin: opens it beside; else pan; wheel / pinch zoom | Takes no pointer and no key | All |
| Desenho | Excalidraw as today; tokens and a scene's map are untouchable (fork *Travar?*) | Everything | GM; a player as her permission allows (inside a scene: the annotation switch, 0121 T10b/T10c) |
| Medir | The ruler (0121 item 3); area templates (*Área*, built 2026-11-20) | None | All |
| Paredes | The walls and doors editor (0121 item 7) | None | GM, co-GM |
| Névoa | The fog brush (0121 item 8) | None | GM, co-GM |
| Notas | Place a note as a pin or a card (0090), drag cards and pins | None | GM; a player places her annotation cards (T10b) |
| Teleporte | The points editor (0121 item 21) | None | GM, co-GM |
| Iluminação | Lights (T13) | None | GM, co-GM |
| Som | The scene's sound panel; the canvas only pans (positional sources: fork *Fontes?*) | None | GM, co-GM |

**Tokens mode is input only.** It is a transparent layer over the board's
canvas, with Jogar's hit code (`playHit.ts`, `pressHit.ts`) on the board's
own camera.

- Excalidraw keeps drawing and gets no pointer.
- **A player's drag goes through the judged move** (`useMoves`, `MoveToken`,
  the one `verso-core` judge). This replaces P0 (q), *a player's press never
  drags*.
- The game master's drag is judged by walls as in Jogar. Alt-drag stays
  *Mover livre*.
- Delete, Backspace and ⌘X delete nothing there, as in Jogar.
- What is served does not change: **the projection, the allowlist and every
  read path are untouched.**

### 3. Foundry's layers in Verso `[PROPOSED]`

| Foundry | Verso | Why |
|---|---|---|
| Basic / Token | **Tokens** | Same role; the HUD is 0121's ring of buttons |
| Measurement | **Medir** | Ruler now; Circle / Cone / Rectangle / Ray later, as the maintainer said |
| Tiles | **No mode.** Pictures, map cards and shapes are board elements, placed in **Desenho**. A scene's map is aligned in the scene's settings (0121 Q0) | Verso has no tile object. Roofs and overhead levels are teleports between scenes (0121 Q17) |
| Drawing | **Desenho** = Excalidraw | Excalidraw is the drawing tool |
| Walls | **Paredes** | Presets ≈ our *Bloqueia* kinds plus door, secret, locked |
| Lighting | **Iluminação** (T13) | *Reset Fog of War* lives in **Névoa** here (exploration restarted) |
| Ambient Sounds | **Som** | Per scene first; positional sources later (fork) |
| Journal Notes | **Notas** | A note is a markdown file; a pin (0090) is Foundry's map note; a secret pin and *Revelar…* (0110 R1/R2) are its permission |
| — (none) | **Névoa** | Verso's painted fog (0121 item 8); Foundry has no fog painting |
| Regions (v12+) | **Teleporte** only | It covers Regions' teleport; other region behaviours are not taken |

### 4. The sub-column `[PROPOSED]`

A mode's own tools stand in a vertical column just left of the rail, as
Foundry's tools stand beside its layers. They are icons with our tooltip
(`barTip`, 200 ms). The *what to do now* line stays at the stage's foot.

| Mode | Sub-tools (from today's tools) | Moved from |
|---|---|---|
| Tokens | Selecionar (default) · ＋ Token (GM) · Mover livre (GM, = Alt) | ＋ Token from the bar's session group |
| Desenho | None of ours: Excalidraw's toolbar is the sub-column | — |
| Medir | Régua · (later: círculo, cone, retângulo, raio) · Limpar | The bar's Régua tool |
| Paredes | Desenhar · Meia parede (2026-11-26: draws walls of *só movimento*, 0121's revision of that day) · Porta · Selecionar · Abrir e fechar · *Bloqueia* (visão e luz / só visão / só luz / só movimento) · Secreta · Trancada · Desfazer ponto; keys 1–5 for the five tools while the layer has the focus | The editor's own bar |
| Névoa | Cobrir / Revelar · Retângulo · Polígono · Pincel · Células · brush size · Cobrir tudo · Revelar tudo… · Recomeçar exploração… (scene with vision) · Figura dos jogadores… | The tool's bar and the ⋯ menu |
| Notas | Alfinete (pin a note) · Nova nota aqui (create, then pin) · Cartão · Esconder · Revelar… (whole table / chosen players) | The drop's *Token, cartão ou alfinete?* stays for drops |
| Teleporte | Pôr e ligar · Só ida · Visível aos jogadores | The editor's own bar |
| Som | The scene's sound (item 11) | New |

- **The token HUD stays in Tokens mode** (Ficha, Esconder, HP pill, ⋯).
- **Grade…** moves to the scene's settings in the scene menu (item 10).
- **Visão** stays in the HUD's ⋯ and the ⋯ menu.

### 5. Toggles, scene and session: the top bar `[DECIDED 2026-11-19]` toggles separate

**The toggles are separate from the modes:**
- **Modo névoa** (GM; its four cases decided 2026-11-19);
- **walls shown** (GM);
- **Pausar** (at a table; 0121 item 20, per scene).

They work in every mode. `[PROPOSED]` They stay in the top table bar, which
now holds, in order:
1. the **scene chip** (item 10);
2. the game master's **where line** (*Onde estão*, unchanged);
3. the toggles;
4. the session: **Desfazer**, **Chamar todos**, **Janela do jogador**, ⋯.

- The bar's *mode* and *tools* groups leave it.
- A player's top bar is the scene chip, Desfazer and ⋯.
- A player sees the pause as today's note, not as a button.

### 6. Jogar's pieces on the board `[DECIDED 2026-11-19]` Jogar removed; `[PROPOSED]` how

| Jogar's piece | On the one board |
|---|---|
| ▶ Jogar / Preparar / *Ver o board* | Gone. One infinite board for everyone |
| A player lands in Jogar (0121 13 (a)) | She lands **on the board in Tokens mode**, the camera on her token (`landCam`: her tokens' box grown by four cells, token 36–96 px). With no token in the scene, I6's line (*Você não tem token nesta cena…*) shows on the board. First-use help once |
| *Meu token* | **On the player's rail**, after a divider (key H). It glides to her token at ≥ 44 px (`mineCam`). [DECIDED 2026-11-19] |
| *Trazer todos* | **The GM's rail foot**: *Trazer todos aqui* (key: Shift + press-and-hold in Tokens mode, Foundry's pan ping). It brings the selection's box, else his view. Unchanged on the wire: a rectangle and a number, never an id (0121 T7b). [DECIDED 2026-11-19] |
| *Chamar todos*, *Chamar* one, *Chamar para cá* | Unchanged (`table_summon`), in the top bar, the where list and the HUD. Merging *Chamar todos* into *Trazer todos aqui* is fork *Juntar?* |
| *Pausar* | A toggle (item 5). Moves and annotations are refused as today |
| Doors in Jogar | The GM clicks a door's button in **Tokens** mode (`hitDoor`); editing doors is **Paredes** |
| Note cards and drawings copied into Jogar | Not needed: the board draws its own |
| *＋ Token* | The Tokens sub-column |
| Esc never leaves Jogar | **Esc never changes the mode.** It lets go of what is in progress, then the selection |
| The player window `/v/` (Jogar for a TV) | Shows **the board itself**, read-only, as the player's shadow (0121 T7b'), in Tokens mode with no rail. It has full screen (F), follows *Trazer todos*, and never offers a way back. Fork *TV?* |

### 7. A player's rail `[DECIDED 2026-11-19]`

**Tokens · Desenho · Medir · Notas**, then *Meu token* after a divider.
`[PROPOSED]`:
- Desenho is shown dimmed, with its reason in the tooltip, where she may not
  draw. The reasons are no *Edits* off a scene, or the annotation switch off
  or the scene paused inside one.
- *Meu token* is hidden when she has no token on this board (as today).
- A table reader (sees only) gets Tokens, Medir and Notas. Her Notas places
  only annotation cards, when the switch allows.

### 8. Keys and accessibility `[PROPOSED]`

Foundry has no letters for its layers (Basic Controls article). Its R, Space,
C and W A S D are kept where they do not collide. Plain letters work in every
mode but Desenho, where Excalidraw owns them. There **Alt + the same letter**
works. Letters never fire in a text field.

| Key | Action |
|---|---|
| T | Tokens |
| X | Desenho |
| M | Medir |
| P | Paredes |
| N | Névoa |
| J | Notas |
| G | Teleporte |
| L | Iluminação (T13) |
| O | Som |
| H | Meu token |
| C | The selected token's sheet (Foundry's C) |
| Space | Pausar the scene in view (GM; Foundry's Space; announced) |
| Arrows / W A S D | Step the selected tokens in Tokens (judged) and Desenho (free, arrows only); in an editor's mode the arrows move its cursor |
| Shift + hold | Trazer todos aqui (GM, Tokens mode) |

- **Medir is not R.** Alt+R is Excalidraw's view mode, so R would break the
  Alt rule. Excalidraw's Alt keys (Alt+/, R, S, V, Z, Alt+Shift+D,
  Shift+Alt+C) collide with none of T X M P N J G L O.
- Step R1 checks these keys against `keys.ts`' user hotkeys, with a test.

Accessibility:
- The rail is a `role="toolbar"` with `aria-orientation="vertical"`, named
  *Modos da mesa* / *Table modes*.
- Roving focus: ↑ ↓ Home End move; Enter or Space chooses. The mode is
  `aria-pressed` and shown by a frame and a filled icon, never by colour
  alone (beside its tools, the frame is the tab's outline, open on their
  side: item 8, as built 2026-11-22).
- A mode change is said politely (*Modo Paredes*).
- The sub-column is a second toolbar named after its mode, reached by Tab.
- With reduced motion, nothing slides.
- Strings in pt-BR and EN (0035).

### 9. The phone `[DECIDED 2026-11-19]` the rail becomes a bottom bar, same order

`[PROPOSED]`:
- At 390 px, 44 px buttons fit seven plus ⋯. The rest go behind ⋯ in the same
  order (*same order on every size*).
- The sub-column becomes a row above the bar.
- In Desenho, Excalidraw's own phone toolbar is that row.
- The top bar keeps the scene chip, the where chip, the toggles and ⋯ (as
  today).
- The HUD keeps its foot strip. Every hide has a way back.

### 10. Scene navigation `[PROPOSED]`

The scene chip at the head of the top bar is Verso's Scene Navigation. It
names the scene nearest the view's middle. Its menu lists **the board's
scenes the viewer is served**: a player's lists only what her projection
holds. The menu offers:
- **Ir** — glide my view to it (Foundry's *View*);
- GM: **Chamar todos para cá** — `table_summon` to it, and its sound starts
  (Foundry's *Activate*);
- GM: **Ajustes da cena…** — today's scene dialog, with *Grade*;
- GM: **Pausar esta cena**.

Scenes of other boards are reached through the where line, as today. The
outline panel's *Scenes* list glides the board instead of opening Jogar.
*Preload* and a world-wide "active scene" are not taken: one board is one
room.

### 11. Sound per scene `[DECIDED 2026-11-19]` ambient sound per scene; `[PROPOSED]` how

- **What plays.** `verso.scene.sound`: `{ src, loop, volume }` in the scene's
  record. `src` is a path relative to the folder, never absolute, never `..`.
  It names either:
  - an **audio file** (the formats 0116 item 13 plays); or
  - a **note**, whose audio links are a playlist (0116 item 15's grammar;
    the Music tab's playlists).

  The key is **not served to players**: the allowlist fails closed, and a
  file's name can be a spoiler.
- **How it runs.** It plays on 0116's **Ambiente** channel, one playback
  state **per (table, scene)** in the server's memory (0116 item 8: never in
  a file). The game master starts and stops it in **Som**: tocar, parar,
  volume, repetir, *tocar ao chamar* (on by default). *Chamar todos para cá*
  starts it, as Foundry's *Activate* starts the scene playlist.
- **Who hears.** Each window hears the ambience of **the scene it plays**
  (`table_here`, already reported), and only if `may(See, file)`
  (0116 item 9: no second door). The **Música** channel stays table-wide and
  mixes over it. Each person keeps their own volume (a new *Ambiente* slider
  beside the music's, as Foundry's per-user *Ambient*) and *Seguir a mesa*.
- **What the game master is told.** Som tells him when a player at the table
  cannot see the file (*Bruno não ouve: não vê o arquivo*).
- **Solo.** In a folder with no table, the state is the window's own
  (0116 item 4).
- **The contract.** It gains the ambience channel's scene. This is an additive
  change (N/N-1), with **the server deployed first**.
- **Forks.** *Ambiente?* (0116 Q4 (a) put the channel after V1), *Ouvir?*,
  *Fontes?*

### 12. What does not change

The server's bring, summon, where and lens. Fog, sight, walls, doors and
teleport rules. The projection and its canaries. The token HUD. The drop's
question. The table's Music tab and the live share (0116).

### 13. Migration `[PROPOSED]`

**Deleted** (Jogar's renderer, about 1,300 lines):
- `playView.tsx`, `playTokens.tsx`, `playNotes.tsx`, `playDrawings.tsx`,
  `playFog.ts`;
- `playCards.ts`' `drawingsIn` and the parts only they use;
- `playStrings`' Jogar / Preparar / Ver o board / `*Play` lines;
- the phone sheet's *Open the scene* verb;
- the bar's *mode* and *tools* groups (`barModel.ts`).

**Kept and moved:**
- `playHit.ts` stays; it is used by the board's hits.
- `playCam.ts`' `openCam / landCam / mineCam / keepIn` serve the board's
  camera.
- `playLayer.tsx` keeps bring, Back, the call and the undo, renamed
  `tableLayer.tsx`.
- `playBar.tsx` splits into `modeRail.tsx` (with its pure `railModel.ts`) and
  the top bar.
- `sceneEntry.ts` lands in Tokens mode.
- `tokenGuard.ts` loses `playing()` and rule (q). Its P0-1 guard (never
  entered, no handles) stays.
- `useOneTool.ts` becomes the mode.
- `lensPage.ts` mounts the board (fork *TV?*).

**Tests:**
- Rewritten for the rail: `e2e/board-play.spec`, `-alone`, `-crowd`,
  `-window`, `board-table-bar`, `board-bar-shots`, `board-vtt-shots`,
  `board-where`, `board-fog-mode`.
- Deleted: `board-play-drawings`, `board-play-notes(-shots)`, and
  `test/playCards`' drawing cases.
- `board-play-mode.spec`'s guard cases move to `board-token-guard.spec`.
- e2e-server: `board-play.spec` and `board-play-window.spec` are rewritten on
  the board.
- Server tests are unchanged.
- **Every canary seen failing before** keeps one board equivalent.

**Docs:**
- lessons 20, 26 and 28 in both vaults, `tour.mjs`, the walkthrough, manual
  checks and the changelog (both languages);
- the site's wiki imported again (0058).

### Order and size

Sizes as 0121's: S days, M about a week, L two to three weeks.

| # | Step | Size | Needs |
|---|---|---|---|
| R1 | `railModel.ts` + `modeRail.tsx` on the desktop: the modes open today's ruler, walls, fog and teleport editors as modes; *Concluir* goes; keys (item 8) with the collision test; a11y | S–M | — |
| R2 | Tokens mode on the board: the input layer (token, door, note open, pan, zoom), **a player's judged drag**, the GM's judged and free drags, Excalidraw off, Delete refused. Canaries: a press on the map leaves the file's bytes equal; a player's drag arrives as `MoveToken` and is judged | M | R1 |
| R3 | The top bar: scene chip and menu (item 10), where line, toggles, session; Grade into the scene's settings | S | R1 |
| R4 | Jogar's pieces on the board: landing, Meu token, Trazer todos aqui (+ Shift hold), the no-token line, help | S–M | R2 |
| R5 | Phone bottom bar, sub-tool row, Excalidraw's phone toolbar in Desenho; 390 × 844 shots, light and dark | S–M | R1–R4 |
| R6 | The player window on the board (fork *TV?*); its canaries on the board | S–M | R2 |
| R7 | Delete Jogar (item 13): files, strings, tests; lessons, walkthrough, manual checks, changelog; 0121's pointer line | M | R2–R6 |
| R8 | Notas mode: its sub-tools gathered from the existing actions | S | R1 |
| R9 | Som: `verso.scene.sound`, its allowlist entry, the ambience state per scene (server first), each window playing its scene, the Som panel, the per-person slider | M | R3; forks *Ambiente?*, *Ouvir?* |
| — | Iluminação with T13; templates; positional sounds; pings | later | — |

## Consequences

- Playing and preparing happen on one board. The play renderer and its
  copies of board features disappear. Each later VTT feature is built once.
- A player can play on the board. Her drag is judged by the same core judge
  as Jogar's was.
- The table bar is shorter (scene, where, three toggles, session). The modes
  move to the rail.
- One more contract change (R9) needs the server first.
- 0121's decided (a) and its P0-5 / P0-6 / D5 bar text are superseded in part
  (R7 writes the pointer).

## Discarded alternatives

- **Keep ▶ Jogar as a separate stage** (0121's direction of 2026-11-17).
  Dropped by the maintainer on 2026-11-19: the board's notes, sheets, clues
  and drawings around the map are the strength.
- **A rail on the left, as Foundry's.** The left is Excalidraw's tool side
  (the maintainer).

## Status

**Accepted (2026-11-21)**: the maintainer accepted the ADR and the choices
listed on his question page of 2026-11-21 (item 66). The `[PROPOSED]`
items of the real-app round (UX 4-10, after that page) still wait for his
word. Proposed 2026-11-19; built 2026-11-20/21. The maintainer's decisions of 2026-11-19 are
marked `[DECIDED 2026-11-19]`: the right rail and its modes, Tokens by
default, separate toggles, Jogar removed, Trazer todos aqui, Meu token, the
phone bottom bar, sound per scene. The rest is `[PROPOSED]`, his to confirm.
**Partly built (2026-11-19, branch `feat/mode-rail`): R1, R2, the ping and the sub-rail (answer 8)**;
2026-11-20 on `feat/after-beta3`: solo play's pause (answer B2), **R3**, **R4**, **R8** and **R5**;
then **R6** and **R7** (Jogar deleted, the rail always on, the switch gone, the
player window on the board) and the **one header line** (the maintainer's
request of 2026-11-20); **R9** (Som, with the positional sources of answer 6) built
2026-11-20 — see *As built: Som (R9)*. The three forks the port found are
decided (2026-11-20) and built: the map lock, no fade with W A S D, a
reader's strokes. See *As built* at the end. **T as target** built
2026-11-21 on `feat/after-beta3` (*As built: Targets*).

**Forks, his to answer** (recommendation in brackets):

1. **TV?** — the `/v/` window shows the board, read-only, or keeps Jogar's
   stage? [**board**: one renderer; the TV shows the notes around the map
   too]
2. **Juntar?** — *Chamar todos* merged into *Trazer todos aqui* (calls those
   elsewhere, then moves every view)? [**sim**]
3. **Ambiente?** — 0116's *Ambiente* channel in V1 (Q4 (a) had it after V1)?
   [**sim**: sound per scene needs it]
4. **Ouvir?** — each window hears its own scene's sound, or every player
   hears the game master's scene? [**própria**]
5. **Travar?** — in Desenho, tokens and a scene's map are untouchable?
   [**sim**: tokens move in Tokens mode]
6. **Fontes?** — positional sound sources (a point, a radius, walls), as
   Foundry's ambient sounds? [**depois**, with T13]
7. **Ping?** — a plain ping for everyone (hold the click)? [**depois**]

**Answers of the maintainer, 2026-11-19** (each fork above is now decided):

1. **TV** `[DECIDED 2026-11-19]`: the `/v/` window shows the board as a player sees it ("mostra como está para jogador"), read-only, with no rail.
2. **Juntar** `[DECIDED 2026-11-19]`: yes, one *Trazer todos aqui*. Each player's window shows a prompt she may answer *Não* within 5 s; with no answer in 5 s it is *yes* and her view moves. The TV window (`/v/`) gets no prompt and always follows.
3. **Ambiente** `[DECIDED 2026-11-19]`: yes, in V1, but built last (after R1–R8).
4. **Ouvir** `[DECIDED 2026-11-19]`: each window hears its own scene's sound.
5. **Travar** `[DECIDED 2026-11-19]`: yes, in Desenho tokens and a scene's map are untouchable. (Amended `[DECIDED 2026-11-20]`: it holds only inside that person's own window — a mode locks nothing for anyone else — and a scene's map is locked by the game master's own switch per scene, *Travar mapa* / *Destravar mapa*; see the forks found by the port.)
6. **Fontes** `[DECIDED 2026-11-19]`: positional sound sources come together with item 3 (built last, with the Ambiente channel), not after T13.
7. **Ping** `[DECIDED 2026-11-19]`: yes, a plain ping for everyone, HIGH priority.

8. **The sub-column is a second rail** `[DECIDED 2026-11-19]` (after seeing slice 1): "os botões que abrem a partir do primeiro trilho deveriam abrir um novo trilho logo ao lado, coladinho do primeiro, e não uma janela gigante ocupando espaço". A mode's tools are a second narrow vertical rail of icons, flush against the first on its left, as Foundry's layer tools; icons only, each with the 200 ms tooltip and an accessible name; a tool's own options (the brush's size, cover or reveal, a one-way stair) are small pop-outs from its icon or icon toggles in the same column, never a panel; the hint stays the slim line at the foot; the counts go to tooltips or a tiny badge; a mode with no tools has no second rail. Responsive at every size: on a phone the tools are a row of icons just above the bottom bar, in the same order; nothing covers the map's middle, overlaps or is cut off. Keys: its own vertical toolbar with roving focus; from the rail → enters it and ← goes back; tools are said; strings in both languages.
   As built 2026-11-22 (the maintainer, from a screenshot: "devem parecer uma aba só"): the chosen mode's button and its column are **one tab**, one background (the seal's wash) and one outline (the rail's line), no line between them, the joins above and below the button curved inwards; the column moves down when the chosen button lies lower than it reaches (`board/railTab.ts`), and the rail's top corner is squared where the column stands level with it. With the first or last button chosen the tab reaches the rail's edge (2026-11-22, Som's tab ended in a step below the rail): the column level with the rail's top or foot, that corner squared, the wash filling the rail's padding round the button out to the rail's own line, one line along that edge; the rail's shadow moved right, so none of it leaves a seam down the column. On a phone the row stands on the bar, open into the chosen button, moved sideways when that lies beyond its centre. `css/rail.css`, `e2e/board-rail-tab.spec.mjs`.

Also from the same day, for the Tokens mode (Foundry-like): the selected token is marked by a square box in the theme's accent colour; dragging a token shows its path and distance before the drop; the right button opens the token's floating buttons, a left click selects; `T` marks a token as a target (later; built 2026-11-21, see *As built: Targets*).

**As built (R1, R2 and the ping, 2026-11-19, `feat/mode-rail`).** What the
code chose where the ADR was silent is marked `[PROPOSED]`, his to confirm.

- **The switch** `[PROPOSED]`: the rail grows behind *Trilho de modos
  (prévia)* / *Mode rail (preview)* in the table bar's ⋯, this browser's
  choice (`localStorage`, `railModel.ts`), **off by default**, so Jogar and
  the old bar stay as they were until R7 removes them and the switch.
  The existing tests run the old UI; the rail has its own
  (`e2e/board-rail.spec.mjs`, `e2e-server/board-rail.spec.mjs`).
- **R1, the rail** (`railModel.ts`, `modeRail.tsx`, `railLayer.tsx`): on
  the board's right edge once it has a scene, the order and seats of
  items 1 and 7 (Iluminação absent; Medir with no aligned grid and Desenho
  where she may not draw stay in place, dimmed, the reason in the
  tooltip). Medir, Paredes, Névoa and Teleporte open today's editors as
  modes; their bars (`editBar.tsx`, railed) are the sub-column, with no
  Concluir, their hint line at the board's foot (the sub-column is now
  the sub-rail, below); an editor's Esc lets go
  of what is in progress and never closes it. An editor opened another way
  (Jogar's bar, a phone's sheet) brings its mode; one that closes by
  itself (no scene left to measure) brings Tokens. Excalidraw's toolbar is
  hidden in every mode but Desenho. Keys as item 8, checked against
  `keys.ts` and Excalidraw's Alt keys (`test/rail.test.mjs`); outside
  Desenho, Delete, Backspace, ⌘X, ⌘D and Excalidraw's tool letters reach
  nothing (W A S D pass in Tokens while a token is selected). A vertical toolbar
  with roving focus, `aria-pressed` with a 2 px frame, a filled icon and a
  notch, the mode said politely; strings in both languages
  (`railStrings.ts`). The game master's mode remembered per board in this
  browser; a player lands in Tokens, **on the board** (no longer pushed
  into Jogar while the switch is on). Desenho locks tokens (`Travar`):
  the guard treats them as a player's, a press selects, never drags.
  *Notas* is, for now, a click that opens a card's note beside (its tools
  are R8); *Som* a note listing what comes (R9). The phone: a bottom bar
  in the same order, 44 px, ⋯ for what does not fit; the sub-column a row
  above it; Excalidraw's own bar lifted over it in Desenho.
- **The top bar on the rail** (an R3 start): the scene (chip or title),
  where they are, the switches, then Desfazer · Trazer todos aqui · Janela
  do jogador · ⋯; ⋯ holds *Grade…* (the scene's settings), *Abrir Jogar* and the
  switch. A player's: the scene, Desfazer, ⋯.
- **R2, Tokens mode** (`tokensMode.tsx`): an input layer over the canvas
  (`data-board-tool`, so the wheel, a pinch, Space and the middle button
  are `boardNav.ts`'s), Jogar's hit rule on the board's camera. A left
  click selects (the square box of 0121); the **right button** opens the
  HUD (`tokenLayer.tsx` shows it only for that token; Shift+F10 or the
  menu key too); a drag of a token she moves shows a ghost snapped to the
  cells, the path from where it stands and the distance in the scene's
  units (`ruler.ts reading`), and drops through `useMoves.moveTo` — judged
  by the walls for the game master (Alt or *Mover livre* passes them), by
  the room for a player; a door's button opens or shuts (game master); a
  note's card opens beside; a double click opens a token's note beside;
  anything else pans. Pins stay clickable over the layer. Esc lets go of
  the drag, then the HUD, then the selection. Sub-rail: *＋ Token*,
  *Mover livre* (game master). Served paths unchanged.
- **The ping** (`ping.ts`, `pingLayer.tsx`, `boardRoom.ts`): a press held
  still 450 ms on a scene in Tokens mode, or **K** `[PROPOSED]` (the ADR
  names no key; K is Excalidraw's laser, a pointing gesture; Alt+K in
  Desenho) at the pointer, else the selected token, else the view's
  middle. A presence `{scene, at, n}` for 2.6 s, never written; the server
  keeps it to that form from anyone and tells a player one only on a scene
  her shadow holds (`presence.rs`, unit and room tests with canaries); a
  window shows one only inside a scene it has. A ring that grows twice, a
  dot and the name for 2 s (no growth with reduced motion), said politely.
  A ping off every scene does nothing. Moving after a ping pans.
  `[DECIDED 2026-11-19]` (the maintainer's answer B4): a ping in a fogged
  area shows the players only the ring and the name, drawn over the fog;
  nothing under it is revealed.
  **No contract or bindings change**: the presence is opaque to the
  contract. An old server drops the field for players, so **deploy the
  server first** for players to see pings.
- **Trazer todos aqui** (Juntar): the game master's Shift + hold or
  Shift+K brings everyone to his view centred on the spot (and pings it);
  the rail's foot and the top bar bring to the selection or the view. On
  a player's window **with the rail on** a line asks *«Mestre» está
  trazendo todos para cá* with **Não** and the seconds left; Não keeps her
  view, no answer moves it after 5 s; the player window follows at once,
  with no question. **Not yet:** calling those on other boards in the same
  act (today's *Chamar todos* stays in Jogar's bar) — R4.
- **The sub-rail** (answer 8, built 2026-11-19, `subRail.tsx`): a
  mode's tools in a second vertical toolbar of icons, flush against the
  rail's left side and level with its top; on a phone a row of the same
  icons just above the bar of modes. The editors' bars render into it on
  the rail (`Segmented`, `MoreMenu` and `EditToggle`, `EditRange`,
  `EditChoice` in `editBar.tsx` are icons there, words on the old bar).
  Tools today: Tokens (game master) **＋** and *Mover livre*; Paredes
  *Desenhar · Porta · Selecionar · Abrir e fechar* and ⋯ (a served
  board); Névoa *Cobrir · Revelar*, *Retângulo · Polígono · Pincel ·
  Células*, the brush's size (with Pincel), the scene painted (with two
  scenes or more) and ⋯; Teleporte *Só ida* and *Visível aos jogadores*
  (switches); Medir *Tirar o último ponto* and *Limpar*. Notas, Som and a
  player's Tokens have none. What the code chose `[PROPOSED]`:
  - Widths: 32 px buttons, the rail 37 px wide; 42 px buttons and 47 px
    on touch (under the ADR's 44 px, to keep the column under 48 px); a
    phone's row 40 px buttons. Its right side has no border and touches
    the rail.
  - A **head**: the mode's icon, not a button, whose tooltip holds the
    tool's name and the **count**; the count is also the toolbar's
    description (`aria-describedby`), and on touch, where no tooltip
    shows, it stays in the line at the foot. No badge: an upload's
    progress (the fog's pictures) is in the foot's line.
  - **Pop-outs** left of the column (above a phone's row), level with
    their icon and kept inside the board: the brush's size (its icon a
    dot as big as the brush; name, slider and number), ⋯'s menu, the
    scene painted. Esc or a press elsewhere closes them and gives the
    focus back to the icon.
  - What applies only now (a line's *Desfazer ponto* and *Concluir
    linha*, a door's *Cancelar*, the fog's polygon's) stays as chips in
    the foot's line; the ruler's two, always there, are tools of the rail.
  - Notas' and Som's notes of what comes go to the foot's line.
  - Keys: ↑ ↓ Home End rove inside it (← → on a phone's row); from the
    rail **→ or ←** enters it and from it **← or →** goes back (both, as
    it stands left of the rail; ↑ and ↓ on a phone). A tool chosen by
    Enter keeps the focus (the editors took it to their layer to draw by
    keys); a choice is said by its name, a switch with *ligado* /
    *desligado*.
  - *＋ Token*'s accessible name is *Adicionar token* / *Add a token*
    (its icon is the +).
  - Found by its e2e and fixed with it: a note's card under the rail took
    a tool's click (a card's buttons and preview are found by the
    pointer's place, `hooks.ts`): over the board's own controls no card
    is pressed or previewed; and the rail stayed under Excalidraw's
    top-right island when the island came after it (the whole board is
    watched now, read once a frame).
  - Tests: `e2e/board-rail.spec.mjs`, seen failing on the commit before,
    green in chromium, webkit, phone-webkit and tablet-webkit (Docker),
    with shots of each mode at each size.
- **The grid aligner on the rail** (the merge of `feat/mode-rail` into
  `feat/after-beta3`, 2026-11-20): 0121 item 2 replaced the scene dialog's
  two-click alignment by the grid aligner's strip, and its *Mais da cena…*
  opens the scene's settings. So *Grade…* in the rail's ⋯ opens the
  aligner, as *Grade* does on the old bar; item 4's "Grade… moves to the
  scene's settings" reads as "the scene's settings start at the aligner".
  `[PROPOSED]` while the strip is open the rail, its sub-rail and their
  foot are hidden (as Excalidraw's bottom bar is), so on a phone the
  sheet lies over nothing of theirs; the aligner's keys (+ − [ ], the
  arrows, every letter) are its own and never choose a mode; **Pronto**
  or **Esc** gives the rail back. Tested in `e2e/board-rail.spec.mjs`.
- **Pausar in solo play** (the maintainer's answer B2 of 2026-11-19, built
  2026-11-20, `play/scenePause.ts`, `play/soloPause.ts`): in a folder of
  this computer with no table (the rule of solo sight, `soloHost.ts`) the
  one who plays has the same switch, the same note and the same words but
  for the game master (*Cena pausada*, *A cena Cripta foi pausada.*,
  `moveStrings(lang, solo)`). It stops what applies alone: a teleport whose
  far end is paused does not carry the token (0121 Status 15, already the
  window's judge); his own moves are not judged. `[PROPOSED]` where it is
  kept: this app's own storage (`localStorage`, by the folder and the board,
  at most 500 scenes), never the board's file (0012), so it stays until he
  goes on, as a table's does; every window of the app on the folder hears a
  change (its storage event), which is how a second window on a TV honours
  it — solo play has no `/v/` window. On a server's folder with no table
  there is still no pause.
- **Space as Pausar** (item 8, built 2026-11-20): ~~`[PROPOSED]`~~
  **DECIDED 2026-11-21 by the maintainer, as built**: the game
  master's Space **tapped** (let go with no pan, `boardNav.ts`'s rule for a
  tool's layer) in **Tokens, Notas and Som** pauses the scene in view or
  lets it go on, said politely. Held with a drag it pans, as before. Not in
  Desenho (Excalidraw's pan) nor in Medir, Paredes, Névoa and Teleporte,
  whose Space acts at the keyboard's cursor (`pauseForKey`, tested in
  `test/rail.test.mjs`).
- **The pause's note on the rail** `[PROPOSED]`: at the board's top middle,
  under whatever tools stand there (Excalidraw's toolbar in Desenho, a
  tablet's wide island; measured as `--rail-under`), no longer at the foot,
  where it lay over the foot's line and a phone's rows of tools. Tested at
  every size in `e2e/board-rail-pause.spec.mjs`.
- **R3, the top bar** (built 2026-11-20, `playBar.tsx`'s `sceneActs`,
  `playLayer.tsx`): the order of item 5 — the scene chip, the game master's
  where line, the toggles, then Desfazer · Trazer todos aqui · Janela do
  jogador · ⋯ (*Chamar todos* is not on the rail's bar: Juntar makes
  *Trazer todos aqui* the one call, R4). The chip names the scene nearest
  the view's middle, `[PROPOSED]` **also on a board with one scene** (it is
  where the scene's acts live). Its menu: the scenes the viewer is served,
  as choices (choosing one is *Ir*: the board glides there); then, for who
  runs the table, *Trazer todos para cá* (the bar's act, for what he sees
  of that scene; it needs a room), *Pausar esta cena* (pressed while
  paused), **Grade…** (the aligner; it left ⋯, item 4) and *Ajustes da
  cena…* (the scene's dialog) — `[PROPOSED]` both kept, as the aligner
  replaced the dialog's alignment (above) but not its other fields. A
  player's bar: the chip (her scenes, no acts), Desfazer, ⋯. The where
  line (`useWhere`'s `railed`) is of the scene looked at, as Jogar's is of
  the scene open. The outline's *Scenes* read *Ir para …* and glide the
  board. Found by the layout test and fixed with it: on a tablet and a
  phone the bar's menus and sheets lay under Excalidraw's top bar
  (z-index 100) and the rail's bottom bar (62); the bar is now a stacking
  layer of its own over the board (110), under Excalidraw's dialogs.
- **R4, Jogar's pieces on the board** (built 2026-11-20, `railPlay.tsx`,
  `play/callAsk.ts`; no server change):
  - *Landing*: a table's player lands on the board with the camera on her
    tokens (`landCam`), once per board shown; `[PROPOSED]` her tokens are
    waited for up to 4 s (what she edits comes with the table's state). A
    call (or the game master's *go there*) lands her on the board the same
    way, never in Jogar.
  - *Meu token*: the foot of her rail after a divider, and **H** (Alt+H in
    Desenho); hidden while she has no token on this board; it glides to
    her token in the scene in view, else her first (`mineCam`, ≥ 44 px).
  - **C** (decided 2026-11-19): the selected token's sheet beside;
    `[PROPOSED]` a player with nothing selected gets her own token's; with
    nothing to open it says so. H and C collide with no window key nor
    Excalidraw's Alt keys (`test/rail.test.mjs`).
  - *The no-token line*: I6's words with the way to her token in another
    scene, for the scene in view.
  - *Help*: `[PROPOSED]` one line the first time a player plays on the rail
    (its keys; touch words on a touch screen), **Entendi** keeps it away in
    this browser.
  - *Trazer todos aqui* (Juntar): the bar's, the chip's, the rail's foot
    (the selection's box, else his view, as the bar's), Shift + hold and
    Shift+K all do one act: the room's bring (this board's viewers and the
    TV) and, `[PROPOSED]` for the players his where list places elsewhere,
    `table_summon` to the scene the place lies on. Unchanged on the wire.
    `[PROPOSED]` on the rail **every call asks first**, before her window
    opens another board (*O mestre está chamando você para uma cena*, Não
    and the seconds; a single *Chamar* too: the call carries no word of
    which it is, and telling would need a contract change); no answer in
    5 s lands her on her token there (superseded on 2026-11-20: she lands
    where he called her, below). Tested against a real server
    (`e2e-server/board-rail.spec.mjs`), with her chip listing no scene she
    is not served.
  - *The notes' stack* `[PROPOSED]`: on the rail the pause, a bring's
    question, *Voltar*, the call's notice and her lines stand in one
    column at the board's top under its tools (`--rail-under`); at the
    foot they lay over the rail's hint line and a phone's rows.
- **R8, Notas mode** (built 2026-11-20, `railNotes.ts`): its sub-rail
  gathers what the board already did with notes — *Alfinete* (the maps
  tools' *Fixar uma nota aqui…*), *Nova nota aqui* (a note made in the
  board's folder, `BoardHost.newNote`, then pinned at the view's middle;
  `[PROPOSED]` on no map there, its card; a name already taken pins that
  note), *Cartão* (a note's card at the view's middle; the drop's question
  stays for drops), *Esconder* (the card's *Secreto*, `verso.secret`,
  pressed while secret) and, where a table serves secret pins, *Revelar…*
  (0110 R1/R2, the selected secret pin). `[PROPOSED]` what they act on: a
  click on a card or a pin in Notas **selects it** and still opens its note
  beside; Esconder and Revelar… are dimmed with nothing fit selected, their
  tip saying what to select. `[PROPOSED]` a player (or a reader) who may
  draw has *Cartão* only, judged by the room as any of her annotations; a
  card she may not place is refused there. *Dragging cards and pins* in
  Notas (item 2's table) is not built: they move in Desenho, as before.
- **Where a call lands** `[DECIDED 2026-11-20]` (the maintainer: when the
  player does nothing for 5 s she is moved to *where the GM called*): on the
  rail a call's landing is the place it carries — the rectangle *Trazer
  todos aqui* already sends (his selection's box, else his view), fitted
  and centred — never her token there (`whereModel.ts landingOf`,
  `railPlay.tsx`). A call with no place still lands on her token, else the
  scene. Off the rail (Jogar, until R7) as before. `[PROPOSED]` before she
  is asked, her window reads her own copy of the board (the projection
  the server serves her) for the scene; one she is not served is never
  opened: *O mestre chamou você para uma cena que você não vê. Você ficou
  onde estava.* No contract or server change (the rectangle was on the
  wire). Only her view moves, never her token. Since 2026-12-06 the server
  leaves her out of such a call and sends her nothing (the call carried
  the scene's id and rectangle to her); the game master's status line
  names her and says to show the scene first (`TableSummoned.scene_hidden`).
  Her window's own line stays only as a guard against an older server. Tested in
  `test/where.test.mjs` and `e2e-server/board-rail.spec.mjs`.
- **R5, the phone** (built 2026-11-20): the bottom bar, the tools' row
  and Excalidraw's own phone toolbar in Desenho were built with R1 and the
  sub-rail; R5 fixed and tested them on the painted pixels, at 320, 360,
  390, 412 and 430 px, light and dark (`e2e/board-rail-phone.spec.mjs`).
  Found by the QA round (F3): the rail's foot was not counted, so the game
  master's eight modes and *Trazer todos aqui* (nine 44 px buttons and a
  divider) ran past both edges at 390 px. The foot is now the bar's last
  place (`railModel.ts phoneBar`): all stay in the row when they fit with
  its divider, else the first that fit beside ⋯ and the rest behind ⋯ in
  the same order, the foot last after a line. At 390 px: seven modes and
  ⋯ (Som, Trazer todos aqui), item 9's *seven plus ⋯*. A player's four
  modes and Meu token fit at 320 px. Found by the pixel test and fixed
  with it: the bar's ⋯ menu opened below the screen (the menus' `top`
  and the rail's `bottom` both set). The foot's line speaks of a finger on
  a touch screen (F11: *Toque seleciona · toque de novo…*, no right button,
  no K).
- **The QA round's other fixes** (2026-11-20): the rail-off bar's switches
  in the rail's order (F13); the foot's line kept between the board's
  bottom islands (measured as `--rail-foot-max`; it wraps; M5a — found
  with it: the rail's measures were set on Excalidraw's first root, which
  the board makes again once ready, so `--rail-top` and `--rail-under`
  could be lost; the root is now read at each placing); the
  rail's switch heard from another window (its storage event, M5b);
  `[PROPOSED]` scenes named alike numbered in the chip's menu in the
  board's reading order, top to bottom then left to right (*Cripta (1)*,
  *Cripta (2)*), counting only the scenes the viewer is served (M5c);
  Jogar's chip fits the scene chosen (M3). F10 (a player's pause over the
  foot's line) had been fixed by the pause note's move to the top; it got
  its test. M4 (no Pausar for the owner of a table on the Mac): the server
  had told the device `seat: master, table: true` (kept in its sync
  state); the window had asked for the tables when it opened, before the
  sync's link was up, and the seat's arrival (`seat-changed`) asked the
  capabilities again but not the tables — so no table was known, and with
  B2 the bar would have offered solo play's pause, kept on this computer.
  The tables are now asked again on `seat-changed` (`campaign.ts`,
  `e2e/board-rail-seat.spec.mjs`).
- **R6, the player window on the board** (built 2026-11-20,
  `tvLayer.tsx`, `tableLayer.tsx`, `play/lensPage.ts`; no server or
  contract change): the `/v/` page of a *Janela do jogador* mounts the
  board itself as the lens serves it (every answer the server's for the
  chosen player, none worked out on the page): read-only (view mode), in
  Tokens mode with no rail, no sub-rail, no top bar and no HUD; a drag
  pans, the wheel and a pinch zoom, nothing is selected, moved or written.
  A small corner says whose eyes it shows and holds full screen (also
  **F**). It lands on the scene it was opened for, fitted, else the first
  it is served (`[PROPOSED]`), and with no scene served it says it waits.
  *Trazer todos aqui* moves it at once, with no question and no *Voltar*
  (answer 2). Pings are drawn there now. The canaries kept on the board:
  nothing of a wall, a door, a hidden token, a hidden card or the fog's
  covered map is in the page (`e2e/board-play-window.spec.mjs`,
  `e2e-server/board-play-window.spec.mjs`, against a real server).
- **R7, Jogar deleted** (built 2026-11-20): `playView`, `playTokens`,
  `playNotes`, `playDrawings`, `playFog`, `playLayer` (its living parts are
  `tableLayer.tsx`) and the bar's *mode* and *tools* groups. The rail's
  switch is gone and a remembered "off" is ignored (`railState.ts`): every
  board with a scene has the rail. The tests written for Jogar were
  rewritten on the board, each with a board twin or, where the piece went
  with Jogar, a written reason in place of the test (Jogar's own zoom
  buttons, *Preparar*, its copies of note cards and drawings, which the
  board draws itself); `board-play-drawings`, `board-play-notes` and
  `board-play-notes-shots` are deleted as item 13 says; `board-play-mode`
  became `board-token-guard.spec.mjs` and `board-play-crowd`
  `board-hud-crowd.spec.mjs`. Fixed with the ported tests, each a piece
  Jogar had and the board lacked: the game master's key steps in Tokens are
  judged (walls, doors, stairs), as Jogar's were, and free in Desenho
  (`useMoves.ts`, the rail's mode written on Excalidraw's root at each
  placing, as it is made again once ready); a window that does not run the
  table draws no hidden card or token (`cards.tsx`, Jogar's own filter);
  Esc on the page lets the board's selected token go; a teleport lands the
  view in one frame with the token (it glided, the token already gone);
  *Trazer todos aqui* waits for a press held in Tokens mode, not only
  Excalidraw's; the HUD avoids the neighbours' name plates; the walls
  editor keeps its O (a tool's layer names its letters in `data-keys` and
  the rail leaves them); the rail's keys ignore a dialog's; a scene's
  *align again* badge is pressable over the Tokens layer; the board's
  dialogs lie over the rail's bottom bar on a phone (z-index 115); a
  player's phone no longer shows *Você só lê esta pasta* over the board;
  the map's *picture still seen* chip stands in the notes' stack at the top
  (at the foot it lay over the fog editor's question).
- **Forks found by the port** `[DECIDED 2026-11-20]` (the maintainer's
  answers of 2026-11-20; the three waiting `test.fixme` run now):
  1. *A1 against Travar*: **the map lock is the game master's explicit
     switch per scene**, *Travar mapa* / *Destravar mapa*, in the scene
     chip's menu and the scene's settings, **locked by default**. Unlocked,
     he drags or resizes the scene's map card and everything of the scene
     follows (the grid with its `sizeY` and turn, tokens, walls, doors,
     fog, teleport points, areas, lights); locked, nobody moves or resizes
     it. **Modes are per person and per window**: one player in Desenho
     while another moves tokens; a mode never locks anything for anyone
     else, and answer 5 (*Desenho locks tokens and the map*) holds only
     inside that person's own window.
  2. *The sight and a token's step*: **no fade and no glide**: a token's
     sight (and the fog it reveals, and lighting) is drawn at once when the
     token is dropped, or at each cell stepped by the keys. **W A S D**
     move a selected token one cell exactly as the arrows do (judged:
     walls, doors, stairs, the pause; undone by ⌘Z), in Tokens mode only
     (amended 2026-11-21: Desenho keeps Excalidraw's own letters, and an
     editor's mode gives the arrows to its own cursor)
  3. *A reader's strokes*: **yes**. One who only sees the board gets a
     reduced Desenho — a pen, a marker and the eraser of her own strokes,
     nothing else — where a scene lets the players annotate (0121 T10c;
     the server already judges her annotations). The rail's order is the
     same for every seat, Desenho dimmed with its reason where she may not
     draw.
- **As built (the answers of 2026-11-20, `feat/after-beta3`).** What the
  code chose where the answers were silent is `[PROPOSED]`.
  - *The map lock* (`mapLock.ts`, `useMapFollow.ts`, `tokenGuard.ts`,
    `pressHit.ts mapFree`): kept in the scene's record, `verso.scene.mapLock:
    "off"` while unlocked (absent is locked, as `annotate`'s absent is on),
    so it is the board's state, the same in every window, and one ⌘Z takes
    a switch back. Unlocked, the map moves **in Desenho** `[PROPOSED]`
    (where the board's cards are pressed; Tokens mode pans), by who runs
    the scene (the game master, a co-game-master, the folder's owner): a
    first press selects it alone with Excalidraw's handles, a press on it
    then selected drags it, a handle resizes it, and the follow writes in
    the drag's own step (`sceneFollow.ts`; the scene's **lights** are
    carried now too). An imported map (`verso.map`), which Excalidraw also
    locks, is unlocked there with the switch and locked again with it.
    The map card's own menu item *Mover ou redimensionar o mapa* (one
    drag, then locked again) became the same switch. The switch reaches
    the menu of a scene that has a map, for who runs it; a player's chip
    has none. **Not served** to a player (`canvas_scene`'s allowlist leaves
    it out; a Rust canary, `the_map_lock_is_never_served`): she never moves
    a map, which the room already refuses, so the server judges nothing
    new and **no server deploy** is needed for it. Tests:
    `e2e/board-rail-top.spec.mjs` (the chip's switch and *Mapa travado* in
    the settings write the scene), `e2e/board-scene.spec.mjs` (unlocked:
    dragged, its grid and anchor follow; locked: selected and dragged, it
    stays, no handles), `e2e/board-grid-align.spec.mjs` (unlocked: resized
    by its handle, the grid on the map's lines), `test/mapGuard.test.mjs`,
    `test/sceneFollow.test.mjs` (lights).
  - *The audit of modes*: no window's mode reaches another. The mode is the
    window's own (`railState.ts`; written on its Excalidraw root for its CSS
    and its key judge, remembered for the game master in this browser);
    presence carries the pointer, the ruler, a bring, a ping and the
    selection, never a mode; no element's `locked` is written by a mode.
    Desenho's *Travar* of tokens is the window's own guard (`view.tsx`,
    `useTokenGuard({ runs: false })`).
  - *No fade* (`visionDraw.ts drawMask`, `useVision.tsx`): the 140 ms fade
    between two pictures of sight is gone, and so is its frame loop; the
    token's view and the players' fog are asked at once for one change, and
    `[PROPOSED]` while changes keep coming (a drag's live places, a key
    held) once they stop for 300 ms (30 ms in solo play), never per pointer
    move. At a table the sight is the server's answer, so it lands when the
    answer does. Lighting and the fog's reveal had no delay of their own.
    Test: `e2e/board-camera.spec.mjs` *a key step in solo play with Modo
    névoa* (the sight never ahead of the token, never a glide behind),
    `test/sightEdge.test.mjs`.
  - *W A S D* (`railModel.ts stepKey`, `STEP_LETTERS`; `useMoves.ts`): they
    had stepped a selected token since T10. A key steps a token only in
    **Tokens** (judged like a drag; a group is judged too) and in
    **Desenho** (free there, as before; the letters reach Excalidraw, D its
    diamond, and only the arrows step). In an editor's mode (Paredes,
    Iluminação, Medir, Névoa, Teleporte…) the arrows move that editor's own
    cursor and step no token (`railModel.ts stepIn`). A
    hex grid's slanted neighbours **Q E Z** pass in Tokens mode as well
    (the rail had kept them from the token); **C** stays the sheet
    (decided 2026-11-19). ~~so on a hex grid the south-east neighbour is S or
    D with Shift `[PROPOSED]`~~ — **DECIDED 2026-11-21 by the maintainer**:
    on a hex grid, flat-top and pointy-top alike, a slanted neighbour is
    reached by **two direction keys pressed together** — W+D the
    north-east, S+D the south-east, W+A and S+A the other side, the arrows
    likewise (Up+Right); Shift no longer picks a neighbour. *As built*
    (`tokenMove.ts` `stepOf` over the keys held, `HexChord`; `useMoves.ts`):
    the first key waits 90 ms for a second (`CHORD_MS`, `[PROPOSED]`
    *chosen in the code*), a key pressed while another is held steps by
    both at once, a key held repeats with what is still held, and a quick
    tap steps on its release; a lone key keeps its nearest neighbour (of two
    as near, the clockwise one: W alone on a pointy-top grid is the
    north-east). A key whose key-up the board never heard (the focus gone
    before it was let go, ⌘ pressed while it was down) is forgotten when the
    focus leaves the board, at any key with ⌘ or Ctrl, and once it has not
    gone down nor repeated for 1.5 s (`HELD_STALE_MS`, `[PROPOSED]` *chosen
    in the code*; review of 2026-11-22, I4). Q E Z are kept as they were. A square grid has no chord
    (the last key counts). Tests: `test/tokenMove.test.mjs`,
    `e2e/board-token-moves.spec.mjs` (the hex chord, both grids). The letters collide with no mode's, the
    ping's, Meu token's nor the sheet's (`test/rail.test.mjs`). Test:
    `e2e/board-token-moves.spec.mjs` (W A S D in Tokens; D in Desenho is
    Excalidraw's diamond and the token stays; an arrow still steps).
  - *A reader's Desenho* (`railModel.ts READER_TOOLS`, `drawKey`;
    `railLayer.tsx`; `rail.css`; `boardRoom.ts`): her rail is a player's,
    Tokens · Desenho · Medir · Notas; Desenho dimmed with *Nenhuma cena aqui
    deixa os jogadores anotarem* where no scene does, and a window in a mode
    that becomes dimmed goes back to Tokens `[PROPOSED]`. In it Excalidraw's
    toolbar and its shape panel are hidden and her sub-rail holds **Caneta**
    (a thin stroke), **Marcador** `[PROPOSED]` (a free stroke 4 wide at 40 %
    opacity: Excalidraw has no highlighter) and **Borracha**; any other of
    Excalidraw's tools (its Esc's selection tool, a letter) is taken back to
    the one she chose, and her letters, Delete and Backspace reach no
    Excalidraw tool. *Her own strokes* `[PROPOSED]`: her window does not
    send the deletion of an annotation it did not put itself (the room's
    version comes back on her board), so her eraser takes only what she
    drew from this window; ~~the server's rule is unchanged (T10c: the
    players' annotations are free among the players, and the author it
    stamps is never served, so a window cannot tell hers after a reload —
    a server-judged "only her own" would be a server change, his to ask)~~
    — **DECIDED 2026-11-21 by the maintainer (*"Sim"*): judged on the server too.**
    *As built* (`board_annotate.rs` `NOT_HER_OWN`, `Annotator::own_only`;
    `collab_players_moves.rs`, set from her read-only shadow): a reader's
    room edit inside a scene that changes, moves or deletes an annotation
    whose stamped author is not her account is refused whole, *Você só vê
    este quadro: muda ou apaga só o que você pôs* (`annotateStrings.ts
    onlyOwn`, both languages, in the board's status line as every refusal
    inside a scene). Nothing new is recorded: the author the server
    already stamps on each annotation it takes (T10b, `canvas_keys::
    AUTHOR`, never served) is what it judges by; a new annotation has no
    entry yet and is hers once taken. Who edits the board keeps T10c's
    rule (any player's annotation); the game master and a co-game-master
    are not judged; an area keeps its own rule (each changes only her
    own, for every player). Her file (`lay_annotations`) takes only what
    the room took. No schema change, no contract change: **deploy the
    server first** (an older server lets a reader's crafted edit change
    another's stroke; her window does not send it either way). Tests,
    each seen failing with the check turned off: `board_annotate_tests.rs`
    (`one_who_only_sees_the_board_changes_or_deletes_only_her_own`: Ana's
    stroke moved, deleted or its entry removed by the reader refused, her
    own moved and deleted, a new one taken, the game master's still
    `NOT_PLAYERS`, Bia editing the board free) and, against a real server,
    `tests_board_annotations_free.rs` (the reader's move and deletion of
    Ana's stroke and Ana's text card refused and the room unchanged, her
    own moved, deleted and back with her as author, Ana changing hers);
    `test/annotations.test.mjs` (the refusal's line).
    *As built (her own after a reload)*, `[PROPOSED]`, chosen 2026-11-21 (the recommended default, built when the maintainer asked to finish the implementations; awaiting his confirmation): her window knew her strokes only from what it
    put itself, so after a reload her eraser took none of her older ones.
    Now her **read-only shadow is told which annotations are hers**: a fact
    of the shadow's own, `mine` (`collab_players_facts.rs` `mine_told`),
    the ids, one a line, of the elements her sight shows whose stamped
    author is her account — made per shadow when it is made and each time
    it follows the room, never in the room's facts, never told to one who
    edits the board (T10c leaves any player's annotation hers to change).
    Never another's id, never an account, never the author key: no
    element she is served carries whose it is. Her window's eraser takes
    what it put or what `mine` names (`boardRoom.ts` `hers`); the server
    still judges (`NOT_HER_OWN`). No schema change, no contract change
    (a shadow's fact): **deploy the server first** (an older server tells
    no `mine`; her window then keeps the old behaviour). Leak canary,
    seen failing with the fact off: `tests_board_annotations_free.rs`
    (`one_who_only_sees_the_board_is_told_her_own_annotations_and_never_
    whose_another_is`: empty, then `r1` live, `r1` and `r2` after a
    reload, never Ana's `a1`/`a2` nor the game master's; no account and no
    `"by":` in any frame she receives; her older stroke deleted after the
    reload taken). `e2e-server/board-annotations.spec.mjs` erases her
    own after a reload (written, not run on the Mac).
    Tests: `e2e/board-annotations.spec.mjs` (desktop and 390 × 844, the
    painted tools, her pen's stroke in the room),
    `e2e-server/board-annotations.spec.mjs` (against a real server: her
    pen's stroke held by the game master with her as its author, nothing
    outside the scene, another reader's stroke kept, hers erased, the
    switch off dims her Desenho), `test/rail.test.mjs`.
  - *The merge's loose ends*: `board-teleport`'s rectangle is sent as
    `[x, y, width, height]`, as the contract documents `TableSummon.rect`
    (`board_far.rs`; its corners before), and the window's conversion is
    gone — **deploy the server first**: an old server's corners would be
    read as a size. Teleport points draw **under the tokens**: the scene's
    canvas lies over the cards, so the points keep off each drawn token's
    round face (the tokens a window draws: no hidden one in a window that
    does not run the table); tested on the painted token's very middle at
    its landing (`e2e/board-teleport-far.spec.mjs`). Removed as dead:
    `useVision`'s `board-play-vision-said` (Jogar's) and `useMapGuard`'s
    question on opening Jogar on a scene. A phone at a low zoom, a token
    near the left edge with its plate wider than it: its two columns of
    buttons were pushed to one place; the outer one now goes a button
    further, else to the other side (`panelPlace.ts`,
    `test/tokenHud.test.mjs`, `e2e/board-hud-crowd.spec.mjs`).
- **One header line** `[DECIDED 2026-11-20]` (the maintainer: two rows above
  the canvas waste the screen, *"muito espaço, pouca utilidade na tela,
  quando redimensionar a tela"*): off a phone the top bar is part of the
  tab's own header row (`leaves/board.ts`'s `headBar`, a React portal from
  `tableLayer.tsx`), in this order: the folder's path, the scene chip, the
  where line, the toggles, the session (Desfazer · Trazer todos aqui ·
  Janela do jogador · ⋯), then Board | Texto and who is here. The row never
  wraps: `[PROPOSED]` the path gives way first, under its fade, down to a
  few letters; then the where line takes its shorter forms and the icons go
  behind ⋯ in the same order (the bar measures the whole row, not its own
  place). A board with no scene keeps its row as before, the text face
  shows no bar, and a phone, whose tab row is hidden on a board, keeps the
  bar docked above the canvas. Tested on the painted pixels at 1440, 1180
  and 900 px, a tablet, 390 × 844, light and dark, and a split view
  (`e2e/board-head-line.spec.mjs`).
- **Another person's cursor where a player cannot see**
  `[DECIDED 2026-11-20]` (the maintainer, after the real-server QA's F2:
  the game master's live cursor and name went to every player in each
  presence frame and were drawn over her fog, so she could follow where he
  hovered in hidden rooms): hidden where the viewer cannot see. Built on
  the server, as the ping's filter: `presence::for_player` tells a
  player's shadow the `pointer` (its point and tool alone) and its
  `button` only where `Fogs::shows_cursor` (`board_fog.rs`) says she sees
  — off every fogged scene; in a scene with vision on a square in her
  sight **now** (explored keeps the map, never what moves there); in one
  without, on a square not covered; a point in a scene but off its
  squares is not (fails closed). The coordinates never reach her frames;
  the window draws a person with no `pointer` without a cursor, so it
  needed no change. The game master, whose windows see the whole board,
  still hears every player's cursor. Pings keep B4 (ring and name over
  the fog). Tests: `presence.rs` (unit) and `tests_board_cursor.rs`
  (rooms: painted fog, vision, the game master's side), seen failing
  before. No contract change; **deploy the server first**: an old server
  keeps relaying the cursor.
- **What is put on the board outside Desenho** `[PROPOSED]` (the
  real-server QA's F14, 2026-11-20: a picture dropped in Tokens mode
  arrived selected, with Excalidraw's transform handles and its panel of
  properties, though Tokens mode is Excalidraw off): what a drop, a
  pasted file or a picked picture puts on the board is selected only in
  Desenho; in the other modes only the tokens among it are (their square
  box), so a picture lands where it was dropped, unselected, and is
  arranged in Desenho (`tokenSelection.ts newSelection`, from `view.tsx
  add`). The mode is not changed by a drop. And while the grid aligner's
  strip is open, Excalidraw's panel of the selection's properties steps
  aside (`display: none`, as its bottom bar), which the strip lay over in
  Desenho. Test: `e2e/board-drop-mode.spec.mjs` (painted pixels where the
  panel was), seen failing before.
- **Medir's second tool, *Área*** (2026-11-20; ADR 0121 item 3's
  amendment, the maintainer's ten answers of 2026-11-19): Medir's
  sub-rail begins with **Régua · Área**; with *Área*, its tools are the
  four shapes (*Redonda · Quadrada · Cone · Linha*), *Ajustes da área* (a
  pop-out: origin — cruzamento, centro da casa, um token —, size in the
  scene's units, a line's width, a cone's opening, colour, *Apagar
  todas* / *minhas*) and *Apagar a área*; on a phone the same icons in a
  row above the bar, a tap places. A player's and a reader's Medir have
  it too (answer 1). The keys of item 8 are untouched: R, + −, 1–4,
  arrows, Enter and Delete act only while the area's layer has the focus,
  and none is a mode's letter (`test/rail.test.mjs`'s collision list
  unchanged). `[PROPOSED]` the choice *Régua · Área* is the first group of
  both tools' sub-rails, so the mode keeps one column. (The merge into
  `feat/after-beta3`, 2026-11-20: with the rail always on, R7, the
  sub-rail is the only place of the choice; the areas are drawn on the
  board only, Jogar being gone.)
- **The merge of `feat/lighting` into `feat/after-beta3`** (2026-11-20;
  the stack beta-signing → area → frame-scene → board-teleport →
  lighting, built while Jogar still stood): what it did in Jogar is on the
  board now, and 0121's "As built" notes that name Jogar read "the board".
  A teleport to another board (0121 item 21) opens the far board in
  **Tokens** mode with the view centred on the token, as a call lands a
  player (R4): the game master's and solo play's own move asks it of the
  far board (`teleportFarMove.ts followFar`; `[PROPOSED]` the rail's mode
  remembered for that board set to Tokens, and a request that is no call
  and names no token landing on its place as on a token, centred at
  play's zoom, never fitted, `useWhere.tsx`), a player's window told by
  `board-teleport` lands on her token there. The drawn scene's tiles and
  the areas are drawn on the board only; the drawing's elements of a scene
  (once Jogar's `drawingsIn`) moved to `drawnMap.ts`, the bake's one user.
  Iluminação and Área are the rail's only ways in (no table bar's tool).
  Tests that asserted Jogar were ported to the board (`e2e/board-area`,
  `board-drawn-scene`, `board-teleport-far`, `board-fog`;
  `e2e-server/board-drawn-scene`, `board-teleport-far`), each with its
  board twin or a written reason.
- **Not yet:** dragging cards and pins in Notas. (T as *target*: built
  2026-11-21, see *As built: Targets*.)


**As built: Iluminação (0121 T13, 2026-11-20, `feat/lighting`).** The
mode is offered once the board has a scene and its lights' editor
(`railLayer.tsx`'s editors: Medir, Paredes, Névoa, Teleporte, Iluminação),
in its place after Teleporte, the sun, `L`. Its sub-rail: the scene's
darkness **Dia · Penumbra · Escuro** (`Segmented`, icons there); a light's
radii, colour and *Remover* in its balloon beside it, not in the column.
With nine modes and the foot a phone's bar at 390 px holds seven modes
and ⋯ (item 9), Iluminação, Som and *Trazer todos aqui* behind it in that
order (R5's `phoneBar`; `e2e/board-rail.spec.mjs` and
`e2e/board-rail-phone.spec.mjs` read ⋯ too). Since the merge into
`feat/after-beta3` (2026-11-20, R7) the rail's Iluminação is the only way
in: the table bar's tool of the rail off went with Jogar.
What it does: 0121 item 11's "As built (T13)".


**As built: Som (R9, 2026-11-20, `feat/after-beta3`).** Item 11 with the
maintainer's answers 3, 4 and 6 (*Ambiente* in V1, each window hears its own
scene, positional sources with it). On 0116's own stack: the same playback
state, clock, `<audio>` element and gain path as the music — no second
audio stack. **Contract: additive (N/N-1); deploy the server first.** No
schema change (the state is in memory, 0116 item 8).

- **The record** (`verso.scene.sound`, `verso.scene.sounds`; the core's
  `board_sound.rs`, mirrored by `app/ui/src/board/sounds.ts` on the shared
  `board_sound_vectors.json`). The ambience as item 11 says, `{src, loop,
  volume, call}`, only what differs from the defaults written (loop and
  *tocar ao chamar* on, volume 100). A source is `{id, x, y, radius, src,
  volume}`: its place from the scene's corner, its reach in the grid's units
  as a light's (`[PROPOSED]`: a new one reaches 6 cells). **Neither key is
  served** (`canvas_scene`'s allowlist does not hold them; the canary
  `the_scene_sound_and_its_sources_are_never_served`); a player's edit that
  brings them is refused as any key outside it.
- **The ambience on the server** (`table_sound.rs`): the channel `ambience`
  is a slot per (table, board, scene) beside `music`. New command
  `table_play_scene(path, at: SceneAt, looping, ask, table)` (the game
  master's, `may(Play)`; `table_play` could take no more arguments);
  `table_sound` and `table_cannot_play` gain `at`; `TablePlayback` gains
  `board` and `scene`. **A player's window is told only the ambience of the
  scene its place says** (`table_here`, `table_where::place_of`), and told
  again when its place changes (`table_sound::moved`) — never that another
  scene has one, nor its file; a board she does not see she cannot say she
  is on. Who runs the play (whose place stays in the window) is told every
  scene's. The file's veil is the music's: unseen, she is told that
  something plays and nothing of it; the game master is told who does not
  hear (*Bruno não ouve: não vê o arquivo*).
- **Positional sources** `[PROPOSED]` (the ADR said Foundry's *a point and a
  radius, optionally blocked by walls*; the how is the author's):
  - heard within the reach, the gain `volume · (1 − d / r)`, **halved by
    each wall between that stops sight and by each shut door** (the table's
    state, else the file's) — muffled, never cut; a `move` or `light` wall
    does not muffle; rounded to hundredths, below 0.01 not heard. The
    gain falls with the distance, so a player who moves her token hears
    how far a source is, and a few places of it could tell where: the
    distance is audible by design, never the place in an answer
    (`[PROPOSED]`, Fable 2026-11-21 server M2: said, not coarsened);
  - **the server is the judge**: `table_hear(board, scene)` (`table_hear.rs`)
    reads the room's elements now, her own tokens in the scene (those whose
    note she moves) as listeners, and answers each file **she sees** with
    its gain, one per file by the loudest. Never a source's place, reach, id
    or name; a source out of her reach or of a file she does not see is not
    told at all, so nothing says it exists; a secret scene is no scene to
    her. **Sound passes the fog** (a source in a place she does not see is
    heard, attenuated, with nothing of where). No token in the scene, no
    source heard. Paced on its own key; her window asks when its place
    changes and every 2 s while it plays a scene at a table (one read of
    the room, a few distances and segment tests per source);
  - who runs the scene and solo play work it out in the window from the
    record, **from the middle of the view** (at most 4 times a second as it
    moves); the server answers them nothing.
- **The window** (`table/sound/ambience.ts`): one `Player` (0116's) for the
  ambience of the scene this window is in (`play/where.ts`'s place, now told
  to subscribers: `onPlace`), one looping element per file heard of the
  sources, each through the dice's audio context where it can (iOS) — the
  table's music mixes over it. A note as `src` is walked as a playlist by
  the game master's window (its sound links, 0116 item 15), looped when
  *Repetir*; the panel offers only a sound file (`[PROPOSED]`: a note is
  read when written in the record). Solo: the window's own states, nothing
  sent.
- **Som** (`soundLayer.tsx`, `useSounds.tsx`, as Iluminação's editor): the
  sub-rail's **Som da cena** pop-out — the file (*Escolher arquivo…*),
  **Tocar / Parar** (the game master's; a co-game-master chooses the file
  and puts sources, and is told *Só o mestre toca e para o som*), Volume,
  Repetir, Tocar ao chamar, Tirar o som, who does not hear it, and **Meu
  volume do ambiente**; the scene is the picked source's, else the one in
  the view's middle. A click puts a source (the file asked once, then the
  last one), a press drags it, its balloon: the file, *Alcance* in the
  grid's units, Volume, Remover; keys as the lights' editor. Drawn for who
  runs it only while Som is open: a blue disc with a speaker and its reach
  dashed. **Trazer todos aqui** and **Chamar todos** start the scene's
  sound when its *Tocar ao chamar* is on and it does not play.
- **Each person's volume** `[PROPOSED]`: *Ambiente* (`verso:table-sound`'s
  `ambience`, 80 to start) in the Music tab, shown while something of the
  scenes' sound is heard, and in Som's pop-out; the music's mute and *Seguir
  a mesa* apply to it too. Not in the Table tab's mini-player.
- **Tests**: `board_sound` (vectors, unreadable sources), the canary above,
  `tests_table_ambience.rs` (each window its own scene's ambience and no
  other's, moved and told again, a hidden file told as unseen, a player
  who does not see the board told nothing; `table_hear`'s gains and the
  leak canary: no id, place, radius, hidden or out-of-reach file, her copy
  of the board holding no `sounds`), `test/sounds.test.mjs` (the vectors in
  the window, the record's edits), `e2e/board-sound.spec.mjs` (painted
  pixels at desktop and 390 × 844, light and dark), `e2e-server/board-sound.spec.mjs`
  (two players in two scenes hear two ambiences; a source's data never
  reaches a player who is not served it).
- **Not yet**: the Music tab's library offering a playlist note as a
  scene's sound; who does not hear a *source* told to the game master; the
  game master hearing from a selected token instead of the view's middle.


**As built: Targets (T, 2026-11-21, `feat/after-beta3`).** The "T marks a
token as a target (later)" of 2026-11-19, asked for today. Foundry's
*Select Targets* (its public Basic Controls and Tokens articles) is the
reference; none of its code was read. What the code chose where nothing was
said is marked `[PROPOSED]` (chosen in the code), his to confirm.

- **The key.** In **Tokens** mode, **T** with the pointer over a token
  toggles this person's target on it; **Shift + T** toggles it keeping her
  other targets, plain **T** on another token makes it her only target
  (`targets.ts retarget`). `[PROPOSED]` plain T on a token already targeted
  lets that one go and keeps the others. **T** over the empty board lets go
  of them all; so does **Esc** once nothing else is let go (the drag, the
  HUD, then the selection, then the targets; never the mode). Outside
  Tokens mode T chooses Tokens, as before (`targetForKey`, read before the
  mode's letter in `railLayer.tsx`); never with ⌘, Ctrl or Alt. The hit is
  the Tokens mode's (`playHit.ts hitToken`, 28 px at least with a mouse).
- **The keyboard's way** `[PROPOSED]`: with the pointer off the board, T
  acts on the selected token. **The HUD's way**: the token's right column
  ends with **Marcar como alvo** / **Target**, after the ⋯ (a crosshair, `aria-pressed`,
  its name *Desmarcar alvo* / *Untarget* while on), for every seat;
  `[PROPOSED]` it keeps her other targets, as Foundry's HUD button.
- **The marks** (`targetMarks.tsx`, on the marks' layer over the fog,
  `tokenPlate.tsx TokenMarks`, so only on the tokens the viewer may see):
  per person a 12 px ring with a dot in that person's colour on the token's
  top edge, from its right corner leftwards, mine first; `[PROPOSED]` at
  most four, then *+n*; a token **I** target also gets a dashed ring round
  it in my colour (the theme's accent solo). Not colour alone: the shape
  says it. Each mark is `role="img"` named *Alvo de Ana: Goblin 2* /
  *Ana's target: Goblin 2* (*Seu alvo: …* / *Your target: …* for mine);
  a change is said politely (*Alvo: Heroína.*, *Seus alvos foram
  desmarcados.*). Strings in both languages (`targetStrings.ts`).
- **A presence, never written.** `targets`: the tokens' ids, set by the
  board's session (`boardRoom.ts targets`, told again when the room's state
  is new); `null` when none. **The server judges** (`presence.rs`):
  `bring_checked` keeps it only as a list of at most `TARGETS_MOST` (32)
  ids of 1 to 128 bytes, each once — anything else is dropped (fails
  closed); `for_player` tells a player only the ids her shadow is served
  (`Open` or `Locked`, as a selection), and **no list at all** when none is
  left (an empty one would say that something is targeted). The game
  master's windows hear every target. A token hidden later keeps no mark for
  her: her window does not hold it, and the next presence frame (at most
  y-protocols' renewal, about 15 s) is cut again.
- **Solo** `[PROPOSED]`: the window keeps its targets per board while it
  lives (`myTargets`), nothing sent, lost on a reload.
- **Contract: none** (a presence field). **Deploy the server first**: an
  old server's allowlist drops `targets` from what it tells a player (no
  leak; she sees nobody's marks), while the game master's windows hear them.
- **Tests**: `presence.rs` (unit: told only on served tokens, no empty
  list, malformed dropped, the bound), `tests_board_targets.rs` (a real
  room under the fog: the game master's target on the orc never reaches Ana,
  his on her own token does; a player's reaches him whole) — both seen
  failing with the filter taken out; `test/targets.test.mjs` (the toggle,
  the key, the presence's form and the server's bound, the marks, the
  store, the words); `e2e/board-targets.spec.mjs` (written for the battery).
- **Not yet**: the target's use by anything else (a roll against it, a
  line from the token to its targets); the marks in the game master's token
  view drawn as that player is told them.

**As built: Verso's own sounds (2026-11-21, `feat/lighting-visual`).** The
maintainer approved a built-in pack after listening (54 sounds, the
recommended option): a scene's sound or a source's may be one of them
instead of a file of the folder.

- **What ships**: 54 mono MP3s (5.4 MB), all CC0 (OpenGameArt, Kenney's
  pack there, two from Freesound; each checked against the survey of
  2026-11-20, then each of the 24 OpenGameArt pages read on 2026-11-21 and
  found CC0 only, the two Freesound originals read on their pages), in
  `app/ui/sounds/`, copied to `dist/sounds/` by the build: the window's own
  static files, served by the desktop app (Tauri's assets, the APK's
  `ui_files`) and the web server alike, **never inside the JS bundle**.
  Each is fetched only when a scene plays it; the service worker does not
  keep them (`build-sw.mjs onDemand`). The list — id, pt-BR and English
  names, ambience or effect, loops, author, page — is
  `app/ui/src/table/sound/builtinSounds.json`; credits, licence and every
  file's SHA-256: `docs/reference/built-in-sounds.md`, Settings › Credits
  (`credits.ts`, `built-in-sounds`).
- **How a record names one** (*chosen in the code*, `[PROPOSED]`):
  `verso:sound/<id>` in `src` — no extension, so never a track of the
  folder (whose name must end with an audio extension); the record is
  otherwise unchanged and an older window reads it as a file it cannot
  find. **The server lets only the ids of its list through**
  (`table_sound_builtin.rs`, mirrored from the window's list by a test):
  `table_play_scene` takes one by its name (`table_play`, the music, does
  not), keeps it, and tells it as `PlaybackSource { kind: "builtin", path:
  "verso:sound/<id>" }` — the `kind` the contract kept for what is not a
  file; no veil (nothing of the folder is behind it), nobody unheard;
  `table_hear` answers a source of one by its name. A window plays it
  from `fromRoot("sounds/<id>.mp3")` (`builtin.ts builtinUrl`, used by
  `ambience.ts urlOf`).
- **Ambiences loop, effects play once** (the maintainer's brief): the
  picker (*Escolher som…*, `ask.ts pickSound`) lists *Sons do Verso ·
  Ambientes (repetem)*, *· Efeitos (tocam uma vez)*, then the folder's
  files; choosing one writes its `loop` (an effect `false`), and
  *Repetir* turns an effect into a loop. No one-shot channel: an effect is
  the scene's sound with loop off (0116 item 23's one-shots, for a scene).
  A source loops, so its picker offers the ambiences only. Some approved
  ambiences do not close as loops (the storm and the sea's single wave
  play once; the wind's gusts loop as they are).
- **No schema change; the contract's shape unchanged** (a new value of
  `PlaybackSource.kind`): **deploy the server first** — an older server
  refuses `verso:sound/<id>` (*a sound file inside the folder*).
- **Tests**: `test/builtinSounds.test.mjs` (58, both names, ambiences
  first, effects never loop by default, every file an MP3 and nothing
  else in `sounds/`, under 12 MB (raised from 6 by the maintainer on
  2026-11-22), the build copies them and the worker
  skips them, every credits row with its author, page, CC0 and the file's
  hash; the name's rules); `table_sound_builtin.rs` (the list mirrors the
  window's; only a name of the list); `tests_table_ambience.rs` (a scene
  plays one, told to the player as kind `builtin`, unseen false, nobody
  unheard; an unknown name or a path through the prefix refused; the
  music refuses one; a source of one heard by its name, an unknown one not
  at all); `e2e/board-sound.spec.mjs` (an effect chosen, `loop: false`,
  played from the window's files; written, not run on the Mac); listening
  on each platform is a manual check.

## After the real-app test of 2026-11-21

Built after the real-app test and its UX critique of 2026-11-21 (report
`realapp-2026-11-21`, the maintainer's kit). Each item is `[PROPOSED]`
*(built after the real-app UX critique, 2026-11-21)* unless it is a fix
of what was already decided; the maintainer decides.

- **Every refusal says one status line** (I5, UX 1) — a fix: a player's
  drag of a token she does not move pans the map as before and says
  *Esse token não é seu.* (`tokensMode.tsx` `notMine`); the eraser of one
  who only sees the board over a stroke not hers takes it back and says
  *Esse traço não é seu.* (`boardRoom.ts` `readerSplit`), a token of
  another's dragged back says the token's line. Never whose it is. Both
  languages (`moveStrings.ts`, `annotateStrings.ts`); `test/refusals.test.mjs`;
  `e2e/board-token-moves.spec.mjs`.
- **The scene chip's light levels as one choice** (UX 5, M1) `[PROPOSED]`:
  **Dia · Penumbra · Escuro** as radio items of the chip's menu, the
  scene's level checked (was *Anoitecer*/*Amanhecer* and *Penumbra*: in
  Penumbra it offered no way to Escuro and marked nothing).
- **Clima ›** in the scene chip (UX 4) `[PROPOSED]`: a submenu of the
  chip's menu (`playBar.tsx` `sub`; ← or *‹ Clima* goes back) with
  **Nenhum** and each effect at each strength, the scene's own checked;
  it writes the scene's `weather` as its settings do (ADR 0121 item 11).
  The settings keep their *Clima* too.
- **The board takes the keys; a quiet focus ring** (UX 10, M2)
  `[PROPOSED]`: the Tokens layer takes the focus when a player lands on
  her token or a call lands her, when the game master picks a scene on
  the chip, on *Ir ao seu token em …* and on closing the first help —
  never away from a field being typed in or a dialog — so her first T
  needs no click. Its focus ring is a 2 px neutral line (the ink at 38 %),
  not the seal's red, which read as an error.
- **The empty board's right click in Tokens mode** (UX 6) `[PROPOSED]`:
  for who runs the scenes, a small menu where the click was —
  *Importar mapa do Watabou…* (the same verb as Desenho's menu and
  Inserir), *Colar* (Excalidraw's own paste at that point: the pointer
  told first, the clipboard's text handed as a paste; a browser that will
  not let it be read is told to use Ctrl+V) and, inside a scene, *Marcar
  ponto* (a ping, as a held press). A player's right click still does
  nothing on the empty board.
- **Target marks that read** (UX 8) `[PROPOSED]`: each mark is an 18 px
  disc in the marker's colour with the marker's initial in white, ringed
  in white (was a 12 px dot); the people's eight colours are far apart in
  hue (two browns and an olive looked alike), each with a white letter at
  4.5:1 or more and at least 3:1 on the light paper (`collab.ts`
  `presenceColor`; the cursors and the table's roster use the same).
- **Scene sound in fewer steps** (UX 9, M9) `[PROPOSED]`: *Som da cena*'s
  pop-out stays open while *Escolher som…* asks (a dialog it opened is not
  "elsewhere"), and after a choice the focus is on **Tocar**; the status
  says *tocando* only once the sound starts in this window (`ambience.ts`
  `whenAmbienceStarts`), never before a broken file fails (its failure is
  said instead); a window that does not hear that scene is told after 4 s,
  as before. An ambience that plays once says *toca uma vez* in its name.
- **Quieter cursors** (UX 7) `[PROPOSED]`: on the board a cursor's name
  shows while it moves and fades after 2 s still (`cursorLabels.ts`); the
  cursor of one's own other window or device (the same name) is not drawn.
  Who is at the board, their targets and pings are unchanged. The game
  master's cursor (I6 of the same test) was left `[OPEN]` here; decided
  below.
- **The game master's cursor per scene** (I6) `[DECIDED 2026-11-21]` by
  the maintainer: his live cursor with his name was shown to a player
  right over a hidden goblin, giving his intent away. Each scene has a
  switch in *Ajustes da cena…*, **Mostrar meu cursor aos jogadores** /
  *Show my cursor to players*, **off by default**, its hint naming the
  ping (hold the click or K, `ping.ts`, unchanged) as the way to point on
  purpose. Off, the **server** never sends the cursor of who runs the
  board (the game master, a co-game-master: the `Run` right) to a player
  inside that scene — not hidden by her window, never told her
  (`collab_players::presence`, `board_sight::Sight::tells_masters_cursor`,
  the scene boxes kept with each shadow's sight); off every scene, the F2
  rule alone. The players still see each other's cursors; the game master
  still sees everyone's. On, the F2 rule of 2026-11-20 as before (told
  only where she sees). Written `verso.scene.cursor: true`, off leaves the
  key out; not a public scene key, so the switch never reaches a player.
  Leak canary: `tests_board_cursor.rs`
  (`with_the_scenes_switch_off_the_game_masters_cursor_never_reaches_a_player`),
  seen failing with the rule disabled; `e2e-server/board-cursor.spec.mjs`.
