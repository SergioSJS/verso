# ADR 0121 — A virtual tabletop layer on the board: scenes, grid, tokens, walls, fog and vision, initiative

- Date: 2026-11-15; revised in place the same day (unfinished: rewritten, not
  superseded) after the reading
  [`docs/review/2026-11-15-adr-0121-review.md`](../review/2026-11-15-adr-0121-review.md)
  (7 BLOCKING, 12 IMPORTANT, 9 MINOR) and the maintainer's framing of the
  same day (Q0). Where each finding is answered: "Revision of 2026-11-15" at
  the end. Rewritten in place again the same day with **the maintainer's
  answer to every question** (Q0, Q1 and Q3 first; Q2 and Q4–Q20 in his note
  *decisoes-2026-11-15-vtt*, quoted in each `[DECIDED 2026-11-15]` line).
  Rewritten in place a third time the same day after the second reading
  [`docs/review/2026-11-15-adr-0121-second-review.md`](../review/2026-11-15-adr-0121-second-review.md)
  (`76c46135`; 5 BLOCKING, 13 IMPORTANT, 10 MINOR): each rule is written
  into the item or step it governs; where each finding is answered: "Second
  revision of 2026-11-15" at the end.
- Source: the maintainer, 2026-11-15: *"olhar a extensão Atlas VTT (plugin do
  Obsidian), o estado atual dela, para puxar as features como inspiração. Eu
  lembro que a gente tinha mapeado algumas: mapas com paredes, controle de
  tokens, grid de movimento em hexágono ou quadrado, visão dos tokens, fog of
  war, esse tipo de coisa, para fazer depois — mas não está no nosso roadmap,
  não entendi por quê"*. The survey of that day:
  [`docs/reference/atlas-vtt-survey-2026-11-15.md`](../reference/atlas-vtt-survey-2026-11-15.md)
  (Atlas VTT 0.16.0). Then, after the first draft (as relayed by the
  coordinating session, in English): *"for RPG maps maybe we need two
  strategies: either a new scene format separate from the board, or, inside
  the board, an element with fog — everything inside it gets the fog, and the
  tokens show inside that element. That element would be the scene. Either a
  scene component, or a new format for scenes that need these controls."*
  Written by Opus 5.5; read by a Fable session (the review above) and read
  again before building (the second reading above,
  [0032](0032-author-and-reviewer-roles.md)).
- Status in the briefing: not present.
- **Pointer (2026-11-20, ADR 0124 step R7):** item 13's play view (*Jogar*,
  ▶ Jogar / Preparar / *Ver o board*), its decided (a) *a table player opens
  straight into Jogar*, and the as-built table bar's *mode* and *tools*
  groups are superseded in part by
  [0124](0124-the-vtt-mode-rail.md) (Proposed; its maintainer's decisions of
  2026-11-19 removed Jogar): one board for everyone with the mode rail
  always on; the player window (T7b') shows the board itself. Built on
  `feat/after-beta3`; the text of item 13 below is kept as the record of
  what was decided and built before.
- Builds on: [0057](0057-board-json-canvas.md) (the board),
  [0090](0090-maps-on-the-board.md) (maps, pins, `secret`, tiles),
  [0120](0120-maps-from-watabous-generators.md) (`verso.walls`, one frame per
  floor, the hex board "later"), [0107](0107-the-table-a-shared-roll-and-chat-log.md)
  (the log, secret rolls), [0110](0110-a-table-is-a-campaign-folder.md)
  (item 16: "initiative tracker, fog of war on maps … each in its own ADR when
  asked for"; item 18: every read path filtered),
  [0113](0113-one-access-model-for-a-table.md) (section B's one table, H the
  per-account shadow of a board's room, K.6 what *Edits* covers),
  [0099](0099-visual-markdown-statblocks-and-cards.md) (trackers),
  [0117](0117-this-app-is-a-universo-server.md),
  [0011](0011-config-outside-tree-index-as-cache.md),
  [0012](0012-files-are-source-of-truth.md), [0026](0026-core-ui-contract-inviolable-rules.md),
  [0035](0035-cross-cutting-requirements.md), [0036](0036-tabletop-rpg-support.md)
  (0036.b viewports after V1), [0083](0083-security-hardening-of-universo.md).

## Context

**Why it was not on the roadmap.** Each time it came up it was written as
"later" inside another ADR, and "later" items get no roadmap row:
[0090](0090-maps-on-the-board.md) Consequences (*fog of war, tokens and
combat … are not in this ADR*, 2026-10-14); [0110](0110-a-table-is-a-campaign-folder.md)
item 16 (*later, not now … each in its own ADR when asked for*, accepted as
built 2026-10-28); [0120](0120-maps-from-watabous-generators.md) items 3 and
11 (walls stored "though nothing reads them yet; the table's vision and fog
come later"; the region's hex board later). The notes of the first Atlas
reading (2026-10-14) lived in a scratchpad and were lost; the survey is now a
reference file.

**Atlas VTT** (`atlas-vtt/atlas-vtt`, **AGPL-3.0-only**; Verso is MPL-2.0,
[0005](0005-license.md)) is a desktop-only Obsidian plugin, 0.16.0 on
2026-11-14, 33 releases in eight weeks. It is inspiration only (item 17 says
what may be read and what may not be taken). How it solves the five things
asked for, in one line each (detail in the survey):

| Asked for | Atlas VTT |
|---|---|
| Grid, hex or square | square / hex pointy / hex flat per scene, auto-detected from the picture or aligned by clicks; units, diagonals, cell numbers, a note per hex |
| Token control | GM assigns tokens to players; players move only theirs, optionally only on their turn; the GM's side refuses a move through a wall |
| Walls | segments with kinds (sight, light, movement only, limited, one-way), doors open/closed/locked/secret, rooms placed at once |
| Token vision | per token a switch, range, angle, senses (darkvision…); the players' picture is the **shared sight of every visible vision token**; explored areas remembered as a PNG mask |
| Fog of war | GM-painted operations (brush, rectangle, polygon, lasso, cells, room-from-walls) replayed in order, stored in the scene file; things under fog hidden from players |

Two facts shape what Verso can take. **Where Atlas computes sight**: the GM's
computer decides what is sent, but a player's page is sent the walls, the
vision tokens (positions of unseen ones that see or shine included) and the
fog operations, and draws sight itself; the map picture reaches the player
whole, hidden only on screen. A leak through a second path was reported
(issue #640: the world-map view showed a fogged map whole). Verso's rule is
stricter: a player is never served what is not theirs, on every path
([0110](0110-a-table-is-a-campaign-folder.md) item 18; a visibility leak is
blocking). **What Verso already has**: a map is a board (0090 item 1); a
Watabou building is written as one frame — the canvas's `group` node — per
floor (0120); `secret` on any node is left out by the server; a player who
edits a board joins a shadow of its room made of what the account sees, and
the server refuses edits to what they do not see (`board_sight.rs`, 0113 H);
`verso.walls` exist for Watabou dungeons; presence carries pointers and a
laser, cut per player to an allowlist (0113 S7); trackers hold HP in notes;
the Table has rolls, secret rolls, a log in the server's database, and its
members. The full mapping is the survey's last table.

**A leak that existed until 2026-11-15, found by the review (B1, "a fact for
the maintainer").** The projection (`board_sight::shape_canvas_seen`)
filtered `nodes`, `edges` and `verso.drawing` and served every other key
under the top-level `verso` as it was; so `verso.walls`, with Watabou's
secret-door kinds, reached every player of a table (0120 as built; the
drawing also showed a secret door as a dashed line to everyone). It was
**fixed on 2026-11-15** by another session (`942359ac`): both cuts now keep an
**allowlist** of top-level keys (`nodes`, `edges`, and of `verso` only
`version`, `drawing`, `background`), and a secret drawn element is Gone. This
ADR builds on that allowlist (item 1); the fix was the code's and the
maintainer's, not this ADR's.

## Decision

**Every question, Q0–Q20, was answered by the maintainer on 2026-11-15**
(each `[DECIDED 2026-11-15]` line quotes his answer). Where a part of a
decided line is the author's reading of his answer, not his words, it is
marked `[PROPOSED]` inside the line (Q4's storage, the painted fog's scope,
Q13's two added rules, Q20's "nor translated"). The items marked
`[PROPOSED]` are the author's design (field names, wall kinds, tools, the
ruler, the tracker's details, the token maker, the tile format, the ghosts'
rules, the lighting's fields); each is confirmed in the PR of its step, as
0110 did for its phase 2 — **except those listed under Status, "His to
confirm before the step"**, which need his word before their step starts.
The items marked `[OPEN]` are questions for him that no answer of his
covers.

### Q0. What a scene is — the central structural question

`[DECIDED 2026-11-15] Q0` — **(a)**, a scene element (a `group` with `verso.scene`) plus its play view; (b) stays the fallback (the maintainer, note *decisoes-2026-11-15*, 1.1: *"A"*). The fog, the grid, the walls and the tokens need a *place*: a
region whose contents follow one fog and one sight. Three shapes were
considered; the first two are the maintainer's, the third is this ADR's
first draft.

- **(a) A scene element inside the board.** A scene is a JSON Canvas
  `group` node carrying `verso.scene` (its grid, its fog, its walls, its
  vision settings), with every coordinate **relative to the group's box**.
  Everything whose box lies inside the group's bounds belongs to the scene
  and follows its fog and sight (the edge rule is Q13); everything outside
  any scene keeps today's board rules. A board may hold several scenes (each
  floor of a Watabou building is already one group, 0120). Play has **its own
  screen**: "Open the scene", a focused renderer of the scene's map, tokens,
  fog and sight — no Excalidraw editing, light enough for a phone and a TV —
  reading the same projected data as the board.
- **(b) A scene file of its own.** A new file type (name and extension
  `[OPEN]`) holding a map picture reference, grid, walls, fog and tokens, with
  a renderer made for it from the start.
- **(c) The whole board is the scene** (the first draft). Top-level
  `verso.grid`, `verso.fog`, `verso.walls`: one scene per board, in board
  coordinates.

| | (a) scene element + play view | (b) scene file | (c) board-wide layer |
|---|---|---|---|
| Reuse of the board's pictures, cards, pins (0090), handouts, drawings | as they are, inside the group | linked or copied in; pins and cards learn a second home | as they are |
| Watabou (0120) | each floor's frame becomes a scene by adding `verso.scene`; 0120 item 3's top-level `walls` move into the scene (an amendment to 0120, recorded) | the import writes a scene file (or both) | as built today, one map per board only |
| Live room, shadow, history (0091), export, sync, share | the board's, as they are (0113 H) | each path learns a new file type; a new room kind merging by element | the board's |
| Obsidian opens the file | yes: a group with its children; `verso` keys ignored (O4 to re-observe) | **no**: an unknown file to Obsidian; contradicts 0090 item 1 *"a map is a board"* (an amendment, recorded) | yes |
| Secrecy model | the same server-side projection, plus a geometric rule per scene | the same server-side projection; the schema is Verso's own, so its allowlist is exhaustive by construction | the same projection; board coordinates (the anchoring problem, I8) |
| Phone performance | editing on the board stays heavy (today's risk); **playing** in the focused view is light | lightest: no Excalidraw at all | heavy: play happens on the full board |
| Complexity | geometry inside groups in the projection; two renderers over the same data must agree | a file type end to end (core, contract, fs, sync, index, room, view, spec, lesson); the largest first step | smallest storage; one map per board; a building with floors cannot have one fog per floor |
| Room for later (floors, heavy dynamic light, animation) | floors as several scenes; heavy light and animation fit a board badly | room for all of it | none |

The recommendation (the coordinator's, which the maintainer had seen) was
(a), and he took it: a scene is a `group` node carrying `verso.scene` (grid,
fog, walls, anchored to the scene and its map); everything inside its bounds
follows the scene's fog and sight; several scenes per board; and a dedicated
play view ("Open the scene") for phone and TV, so **the data stays in the
board while play has its own screen**. A separate scene file (b) remains the
fallback if scenes later need what a board holds badly (animation; dynamic
light, now planned, is measured in its step T13 first). (c) was not taken:
one map per board, and secrecy resting on board coordinates that move
without it.

Rules that follow from (a):

- The scene node and its `verso.scene` are the game master's: a player's
  edit to the scene node (moving, resizing, ungrouping, writing its keys) is
  refused by `board_sight::check`, whatever their right on the board.
- **Nobody but the game master makes a scene, a token, a wall or a teleport
  point** (N-I3): `check` refuses any put by a non-game-master that carries
  or changes a key outside the allowlist of item 1, on any node, edge or
  drawn element — a new group with `verso.scene`, a card with
  `verso.token`, a pin with `verso.teleport` included, not only edits to an
  existing scene node (T0).
- **Inside a scene's box a non-game-master changes nothing** (Q3; N-I4),
  from T1 on; T10 adds the one exception, `MoveToken` (item 5).
- **The scene names its map** (N-B5): `verso.scene.map` holds the id of the
  scene's map node (the file card of its picture), born with the scene in
  T1. The map node is the game master's like the scene node (a player's
  edit to it is refused).
- **Fail closed on drift** (I8, N-B5): the scene records what its fog and
  walls were made on — **the group's box, the map node's id and box, and the
  picture's content hash**, compared in the scene's own coordinates (so
  moving the whole group with its contents is not drift). On any mismatch —
  the group resized (in Obsidian, by another program, by a merge), the map
  card moved or resized inside the group, its `file` pointed at another
  picture, the picture's bytes replaced — or when a scene the server's
  record knows as fogged has lost its `fog` key, a player is served the
  scene **fully covered** and the game master is told. So is a scene whose
  map card is turned or flipped while anything of it is covered (its tiles
  lie upright in the card's box; 2026-12-06); a cropped map card is served
  as its crop's part (item 9, *A map card's crop hides*). Map tiles are keyed
  by (board, scene, picture hash — and the card's crop, 2026-12-06), so tiles
  of an old picture or an old crop are never masked by a new outline. Moving the group moves its contents with it in
  Verso and in Obsidian; the fog, relative to the group, follows.
  Observation for the step: move and resize a scene in Obsidian, **move and
  resize the picture inside the group**, reopen in Verso.

### The items

**Standing rule: every algorithm the lightest and fastest.**
`[DECIDED 2026-11-17]` (the maintainer, deciding Status item 18: *Verso must
be lighter and faster than Foundry VTT and Roll20*). In every step of this
layer, of two designs that serve, the one that sends fewer bytes, does less
work per event and holds less in memory is built: a change of play state is
a tiny message, not the document it belongs to; a drag is judged on release,
not per pointer move; what is drawn is only what is in view; what is
projected is projected again only when its input changed. A step that
measures a cost it could have avoided records the measure and the cheaper
design (item 7, "Measured" and "As built (T8)", is the first; "Measured (T9)" the second).

1. **Storage, and the projection as an allowlist** (B1). A map stays a board
   (Q0 (a)). Everything the layer adds is a field under a node's `verso`
   key (the scene's, a token's) or under the top-level `verso` key, on node
   types Obsidian knows; session state (explored areas, ghosts, the pause,
   the initiative list) lives outside the file (0012). **Rule, valid from the
   first step that writes any of these fields: no key of this layer is
   served to anyone but the game master on any path, except as the table
   says; the projection is an allowlist of keys, not a denylist.** It extends
   the top-level allowlist built on 2026-11-15 (`942359ac`, Context) to **the
   `verso` key of nodes**: today an Open node is served whole, so a scene
   group served Open would carry its fog and walls with it. What a player is
   given instead:

   | Key | A player is served |
   |---|---|
   | `verso.scene.grid` | whole |
   | `verso.scene` settings that shape only the player's own view (`[PROPOSED]`: the fog scope, Q4; when sight updates, Q5b; ghosts on or off, Q18) | whole |
   | `verso.scene.annotate`, the game master's switch "Players may annotate here" (T10b, Status 17) | only as `"off"` (absent: on) |
   | an annotation's author, `verso.by` of a card and `customData.verso.by` of a drawn element (T10b) | nothing (never "yours" either) |
   | `verso.scene.walls` (and 0120's top-level `walls`) | nothing (a move check, item 7, never sends them) |
   | `verso.scene.fog` | before the scene has vision: the present covered area as one merged outline, never the shapes, their order or their history. **Once the scene has vision** (T12): **one outline only — the area this player may see** (painted fog, sight and explored memory already combined on the server), **never the painted fog's own outline** (N-B4) |
   | `verso.scene.map` and the drift record (Q0) | nothing (the map reaches a player only as tiles, item 9) |
   | `verso.scene.lights`, a token's `light`, the scene's darkness and time of day (item 11) | nothing; only their effect, inside the player's own sight outline |
   | `verso.scene.vision`, explored state, ghosts | only the player's own sight outline, explored area and ghosts (items 10, 15) |
   | `verso.token` | the public face (Q12) of a token they see; nothing else |
   | teleport points (item 21) | nothing, unless the game master shows one |
   | `verso.scene.drawn`, the mark of a drawn scene (built 2026-11-20, "As built: a drawn frame made a scene" under item 9) | nothing (her window learns that a scene's tiles are a drawing from `table_fog_map`'s `drawn`) |
   | any key the projection does not know | nothing |

   `[PROPOSED]` **How painted fog and sight combine** (N-B4; his to confirm
   before T12): a cell or element is shown to a player when it is **not
   covered by the painted fog and (in sight or explored)**. **DECIDED 2026-11-18 by the maintainer, replacing 2026-11-17** (the maintainer: *"a névoa pintada vencer a visão não faz sentido"*):
   **shown = in sight now, or explored, or what his painted fog leaves
   revealed** — painted cover does not hide what a token sees; it covers
   only what no token sees nor explored (Status 11; item 10).

   **An equal projection sends nothing** (N-I5): a change that leaves an
   element's projection equal produces **no message, no new version and no
   revision** to a player — the projected element's version is derived from
   its projected content, not from the source's `version`/`versionNonce`.
   Otherwise every wall drawn, door toggled or fog stroke on the scene's
   group node (which players see) would be a new entry of the same visible
   content in each player's shadow: the count and rhythm of the game
   master's hidden work, the activity oracle 0113's review of S7, (1)
   forbids (Q14b's exception is for a refused move only). The same rule
   covers `revision_of` (item 14). Canary in T8's acceptance: fifty wall
   edits, zero messages to a player's shadow. Built in T1, the first step
   that puts hidden keys on a node players see.

   The allowlist, with its canary test, is step **T0**: its top level is
   built (`942359ac`); its nodes' part comes before any step writes walls,
   fog or tokens. **T0's first task is an inventory** (N-I3): every key the
   code writes today under a node's, an edge's and a drawn element's
   `verso` (`customData.verso` for drawn elements) — 0090's pins and maps
   and whatever else the UI writes — each classified served / not served,
   with **a test that fails when the UI writes a key the projection does not
   classify**, so the allowlist cannot drift from what is written. Node keys
   **outside** `verso` that JSON Canvas does not define (another program's):
   `[DECIDED 2026-11-16]` not served — the maintainer's answer, an
   allowlist everywhere failing closed: a key of a node's, an edge's or a
   drawn element's `verso` the inventory does not class is not served
   either, and a non-game-master's edit that brings either kind is refused.

2. **Grid per scene.** `[PROPOSED]` `verso.scene.grid`: `type` (`square`,
   `hex-pointy`, `hex-flat`), `size` (board units per cell), `origin`
   (relative to the scene), `unit` and `distance` per cell, `diagonals`
   (square: `5-10-5`, `equal`, `euclid`), `numbers` (hex `0101`, square
   `A1`, off). Aligned by clicking two corners of one cell on the map
   (auto-detection later, if asked). Drawn by Verso under Excalidraw's
   canvas, as the map tiles are (0090 item 4). Inside a scene with a grid,
   Excalidraw's own grid mode (`gridModeEnabled`) is turned off and snapping
   follows Verso's grid, so two grids are never shown (M4). Tokens, pins and
   the ruler snap to cells. A pin can stand for a hex (hexcrawl, 0120
   item 11).

   **As built (T1, 2026-11-15).** The fields above as proposed, with
   `numbers` a switch (`true`: `A1` on a square grid, `0101` on a hex one,
   counted from the first cell whose centre lies in the scene) and the
   grid's look beside them: `snap`, `shown`, `color` (`auto` — dark over a
   light edge, for the 3:1 floor over any map —, `dark`, `light` or a
   colour), `opacity`, `width`. `size` is the distance between the centres
   of two neighbouring cells (a square's side, a hex's width across its
   flats); `origin` is a corner of cell (0, 0) on a square grid and its
   centre on a hex one, relative to the group's corner. The scene names its
   map node (`verso.scene.map`) and keeps its drift record
   (`verso.scene.anchor`: the group's `size`, the map card's `box` inside
   it, the picture's SHA-256 `hash`); any mismatch hides the grid and the
   scene says it needs aligning again, with "Follow the map" (the grid
   moved and scaled with the map card) and "Keep the grid where it is"
   (N-B5). Made from a selected group, or from a loose picture (a group
   made round it), in the selection's tools; set in the scene's dialog by
   fields (keyboard and screen reader), by "Cells across the map", or by
   two clicks on the map (opposite corners of one square cell; the centres
   of two neighbouring hexes). Drawn on one canvas over the cards (cleared
   where a card of the scene lies above its map), only the cells in view,
   nothing below 6 px a cell or past 30,000 cells in view; measured in the
   e2e harness (Docker, WebKit and Chromium) on a scene of 200 × 200
   hexes, numbered: at most 11 ms a draw at 1500 px and 8 ms at 390 px
   over two runs (`e2e/board-scene.spec.mjs`; not yet on the maintainer's
   phone). Excalidraw's grid mode is turned off on a board
   while a scene shows its grid. A card let go (dragged, or added
   selected) inside a scene with `snap` snaps: its corner to a cell's
   corner on a square grid, its centre to a cell's centre on a hex one;
   pins do not snap yet (tokens, T4). In the board's exported picture the
   grid is drawn above the scene's map. A Watabou dungeon's frame and each
   floor's frame of a house are imported as scenes, the grid on the
   generator's cells and aligned on the picture (a map exported turned:
   a scene with no grid). Hex keyboard neighbours stay T10's; nothing in
   T1 moves, so reduced motion has nothing to stop. Code:
   `app/ui/src/board/scene*.ts(x)`, `app/ui/src/watabou/scenes.ts`;
   `verso_core::canvas_scene` (a player is served `verso.scene` only as
   `version` and `grid`, cut to its keys; never `map`, `anchor` or any
   other key), `verso_core::canvas_keys` (the inventory of N-I3: every
   key the board writes under a node's, an edge's and a drawn element's
   `verso`, classed, checked by `app/ui/test/scene.test.mjs` against the
   window's own); `verso-server/src/board_scene.rs` (N-I4: inside a scene's
   box a player changes nothing — the room's `check` and the file a
   player's window makes, `lay_over`; the scene node itself the game
   master's; N-I5: an equal projection is not told, `keep_told`, the
   shadow keeping the entry it was told); canaries in
   `tests_board_scene.rs`. Chosen in the code: the units' default by the
   interface's language (1.5 m in Portuguese, 5 ft in English); an element
   crossing a scene's border, or with no place, counts as inside (fail
   closed); a player's window that sends a scene node back is answered
   with the disk's. T0's second half is built after T1 (decided
   2026-11-16, N-I3): of every node, edge and drawn element a player or a
   reader is served only the keys `verso_core::canvas_keys` classes —
   under `verso` (`customData.verso` for a drawn element) the inventory's
   lists, outside it JSON Canvas 1.0's own (`NODE_CANVAS`, `EDGE_CANVAS`;
   Verso writes nothing else there; a drawn element's own keys are
   Excalidraw's and served) — by the same lists in the reader's projection
   (`canvas_secret`) and the player's (`board_sight::see`, `shape_canvas`);
   a non-game-master's put that brings or changes a key outside them is
   refused (`board_sight::check`, "a key of the board only the game master
   writes"; the file their window makes, `lay_over`), a key carried back
   as the room or the disk holds it is none, and what they were never
   shown is laid back on their honest edit, from the room or the file
   (`canvas_keys::lay_back`, `board_sight::lay_back_puts`, `lay_over`). Tests: `canvas_keys` and `canvas_secret`
   (`a_reader_is_served_only_the_keys_the_inventory_knows`),
   `board_keys_tests.rs`, the canaries of `tests_board_keys.rs` (a player
   who edits, one who only sees, `/f/`, a reader of the folder, a read
   link's visitor, a share's reader, every command swept; the refusals and
   the honest edit against a real room), and `app/ui/test/scene.test.mjs`
   (every key the board writes outside `verso` is JSON Canvas's own).
   Share windows' whole-file writes (`write_text`, `sync_put` through a
   share, `share_board::text_in`) are a writer's and were not changed. Not
   built: T0b (the projection's move to `verso-core`).

   **As built (polish on a real map, 2026-11-17).** The maintainer's first
   real map (2048 × 1536, square grid of 64) showed the `auto` look as a
   thick double white line. Now the grid is one line, no halo
   (`app/ui/src/board/gridInk.ts`): `auto` is white over a dark map and
   near-black over a light one, the map's mean relative luminance read once
   per picture at 24 × 24 from its bytes (`mapLight.ts`; a map a window
   cannot read, a player's served as tiles, counts as dark), at the least
   opacity that keeps the line at 3:1 against that mean, never under the
   scene's own `opacity`. *Chosen in the code* — a reading of item 16's
   "grid contrast over any map at the 3:1 floor": the floor is held against
   the map's **mean** colour, not against every pixel of it (which only a
   halo could do, and the halo is what was refused); `[PROPOSED]` for the
   maintainer. `width` counts the screen's pixels on a screen of up to two
   pixels a point (scaled past it), 1 being one device pixel; straight
   lines are put on a pixel's middle, crisp at any zoom; a new grid's
   `opacity` is 0.35. The scene's dialog is ordered by what a game master
   changes most (shown, *Fina / Média / Grossa*, opacity, colour, then the
   cell and aligning by clicks, the type and start, measures, snapping and
   numbers), and a **scene bar** (*Cena e grade…*, *Paredes*) sits above
   the scene's corner after its name for who runs it, under the board's
   toolbars when that edge is out of view; *Cena e grade…* is also a
   toolbar button whenever the board has a scene, and a phone's sheet verb.
   The drift check: the picture's SHA-256 is computed in plain code where
   `crypto.subtle` is missing (a window over plain HTTP; the same digest),
   and a hash that could not be computed (null) no longer counts as
   another picture — it hid the grid of an untouched scene (*Chosen in the
   code*, reverses T1's "fails closed" for that one case).

   **Decided 2026-11-19: one concept, the scene, for a game map and a
   reference map.** Testing the installed Mac app, the maintainer could not
   find how to turn a dropped map picture into a scene: he looked in the
   right-click menu, then clicked 0090's *Usar como mapa*, which only locks
   the picture (*"tá, é confuso agora"*); a two-way chooser (*Cena de
   jogo* / *Mapa de consulta*) was proposed and dropped the same day (the
   maintainer: *"deveria ser uma solução só, VTTs fazem isso juntos"*). A
   world, region or city map is a scene with **no grid**; note pins work
   inside any scene. So: one action on a picture or a frame, *Fazer uma
   cena* / *Make a scene*, with its name visible, in the board's corner, the
   right-click menu and a phone's selection bar; the grid gains *Sem grade*
   / *No grid*, which is neither drawn nor snapped to but keeps the scale
   (cell size and distance) for the ruler and vision ranges; 0090's *Usar
   como mapa* is no separate button any more. A map marked by an earlier
   version (`verso.map`, outside any scene) opens and is kept as the file
   has it (invariant 7) and offers one action, *Transformar em cena* / *Turn
   into a scene*, which converts it by the user's act, visibly and as one
   undo step.

   **As built (the polish round, 2026-11-19).** *The entry*
   (`board/sceneEntry.ts`, pure): one element selected — a frame not yet a
   scene, a picture card whose file is here outside any scene and frame, or
   such a picture marked a map — offers *Fazer uma cena* (the first two) or
   *Transformar em cena* (the third); anything inside a scene offers
   nothing (its scene's settings are its way). The corner button
   (`board-tool-scene`) shows its name always; the right-click menu's item
   (`board/sceneMenu.ts`) comes first in Excalidraw's menu, and on a locked
   map (never selected) a right-click over it offers the turn; the outline's
   maps panel offers *Transformar em cena* in place of *Deixar de usar como
   mapa*; on a phone the button is in the selection bar, in the same place
   in the order. *No grid*: a grid with `shown: false` and `snap: false`
   (no new key, the core's allowlist unchanged); the dialog shows *Sem grade*
   for such a grid and for an older scene with no grid at all (read as it
   is, never rewritten), hides the look, the origin, snapping and numbers,
   and keeps the cell's size, aligning by clicks, the distance, the unit and
   the diagonals under *Escala*; a new *Sem grade* measures straight
   (`euclid`). Leaving it for a grid turns drawing and snapping back on.
   Fog, vision, walls, tokens and the ruler read the grid's scale as with a
   hidden grid before (nothing of theirs changed). *Pins*: a note is pinned
   on a map or on the picture any scene names as its map (`pinMaps`,
   `pinMapAt` in `maps.ts`): *Fixar uma nota aqui…* and the drop's
   *Alfinete* take that path. *The turn*: the map is wrapped in a new frame
   of its box, the cards inside it (its pins) put in the frame as the file
   reads them, made a *Sem grade* scene anchored on the map; the map keeps
   its mark and its lock (its tiles); one undo step with the scene's first
   record (the undo round's `705b3ec4`); the dialog opens on it.
   *Chosen in the code* (`[PROPOSED]` for the maintainer): *Fazer uma cena*
   on a plain picture does not lock it nor mark it a map (as before); a
   village's or a city's Watabou import (0120) now writes its map inside a
   *Sem grade* scene of the map's box, named after the settlement, with the
   usual scale (1.5 m or 5 ft a 50-unit cell) until the game master sets
   it — a region's import writes a note only, unchanged.

   **Decided 2026-11-19 (the maintainer's answers to the grid aligner's
   memo, `~/.cache/verso-kit/grid-align-2026-11-19.md`; A1–A13).** Testing
   the installed app he judged the alignment flow (a modal over a dimmed
   map, two clicks on one cell) of no use (*"como vou ver se o grid está
   alinhado certo?"*). Answered, each `[DECIDED 2026-11-19]`:
   A1 a scene's map card is moved and resized in Preparar with the grid,
   the tokens and everything of the scene following (*"sim, junto com
   tokens e tudo mais"*); A2 the grid is guessed from the picture, but the
   analysis is optional — a setting, on by default on a computer, on
   request on a phone; A3 the grid's look (line, colour, opacity) is set in
   the strip; A4 the aligning ink is two-tone; A5 a drag anywhere moves the
   grid while the strip is open; A6 *Cantos* behind one button; A7 the
   corners not shown by default; A8 the file's name is read; A9 the
   picture's size only ever suggested, never applied by itself; A10 the
   analysis may read full-resolution windows; A11 stretched and turned
   grids now, not later; A12 nobody else sees the nudges live; A13 *Medir N
   casas* replaces the one-cell clicks. And every new piece works on every
   size, in the same order (*"TEM QUE TER RESPONSIVIDADE"*).

   **As built (the grid aligner and the map that moves with its scene,
   2026-11-19/20).** *The data* (A11): `verso.scene.grid` gains `sizeY`
   (the cell along the grid's own y axis) and `angle` (degrees, about the
   origin), written only when they differ from `size` and from 0, so a
   plain grid reads and writes back byte for byte; read as the window reads
   them, in `verso_core::board_teleport` too (a token's landing box is
   `cells × size` wide and `cells × sizeY` high, centred on its cell on a
   turned grid); `PUBLIC_GRID_KEYS` serves them (14 keys), anything else
   still cut. The window's grid is an affine frame (`scene.ts`,
   `toGridSpace` / `fromGridSpace`): cells, corners, snapping, numbers, the
   drawing, the exported picture, the ruler, walls, tokens, teleports and
   fog honour it; `scaleGrid` lays a grid on a picture resized unevenly.
   *The guess* (`gridGuess.ts`, `gridDetect.ts`, a worker
   `grid-detect-worker.js` built beside the bundle): UVTT, the name
   (`NNpx|ppi|dpi`, `[CxR]` checked against the size within 1 %,
   `gridless`, `gridded`), the analysis (the memo's bench ported: six
   oriented projections, harmonic autocorrelation, the type by the angles
   that agree, full-resolution windows, a sub-pixel least-squares refine;
   stretched squares; turns from 0.3° to 5° by the edges' dominant angle
   when nothing is seen at 0°), and the size's whole multiples of
   70, 100, 140, 200, 256, 50, 72, 150, 300 only as chips. *Measured* (one
   M3 Max thread, 6000 × 4000 synthetic maps, median of 3): a clean square
   0.45 s, stretched 0.43 s, 1 px lines through four windows 1.36–1.42 s,
   pointy hex 0.65 s, flat hex 1.69 s, no grid 1.1 s (an honest "none"),
   a turn 1.1–1.3 s; cell errors ≤ 0.1 px, origins ≤ 0.6 px. The live count
   of the map's lines the grid lies on takes 4–6 ms in the worker at
   2048 px. On the maintainer's two maps (2048 × 1536, read only) it says
   "none" in 0.3 s: neither picture has a drawn grid (the 64 is his).
   *Stretched a third and turned* (the real-server QA's F6, 2026-11-20: an
   80 × 60 grid turned 3° said "none"): the two periods of a square grid
   may differ past 6 % (to 1.6×) only when both are strong (0.3, three
   times "no grid") and the grid then lies on the map's lines at full
   resolution (half of them; else "none": the bench's false grids of two
   periods of the art do not); and a square grid's refinement is made
   again at the residual turn it measures (at most three passes, kept the
   one whose lines lie best), as such a map is first seen at 0° with half
   its turn measured. *Measured* (node, one thread): the QA's 1440 × 900
   map found 80.03 × 60.01 at 2.99° (support 1) in 0.13 s (was "none" in
   0.06 s); a synthetic 2400 × 1600 at 80 × 60 and 3° in 0.98 s (was
   "none" in 0.86 s); the existing cases and "no grid" unchanged
   (`gridDetect.test.mjs`). *The
   strip* (`useGridAlign.tsx`, `gridAlignStrip.tsx`, `gridAlignModel.ts`):
   opened by the bar's *Grade* (also from Jogar, coming back after), by
   *Fazer uma cena* and *Transformar em cena* (with the guess run), and by
   the drift's badge (with *Seguir o mapa* / *Manter* in it); the map at
   full opacity, the preview drawn by the scene layer in the aligning ink
   (`sceneDraw.ts` `align`: black and white dashes of 4 device pixels, one
   pixel wide) or, on *Aparência*, in its own look; the type (with *Sem
   grade*), the cell in the picture's pixels with − and +, width and height
   linked or apart, the turn, four nudges, *Detectar*, *Medir N casas* (two
   crossings, the columns and rows guessed as editable fields), *Cantos*,
   the look, *Mais da cena…* (the dialog, which keeps the type, units,
   diagonals, numbers, snapping, vision and annotations), *Cancelar*,
   *Pronto*; the status says the guess's reason, the count and the size's
   chips. Keys: arrows 1 px (Shift 10, Alt 0.1), + and − 0.1 (Shift 1),
   [ and ] turn 0.1° (Shift 1°), Enter, Esc. A drag anywhere moves the
   grid; Space, the middle button and two fingers move the view
   (`boardNav.ts`); a phone's finger moves the view off the handles. The
   size handle and every size change pivot on the last point placed. A ×4
   loupe of the map's own pixels follows a drag (above the finger on a
   touch). Nothing is written until *Pronto*: one write with the anchor
   refreshed, one undo step; Esc leaves the file untouched. On a phone (a
   container under 640 px) the strip is a bottom sheet of at most 34 % of
   the height with 44 px targets, and the view is moved so the map's middle
   lies above it. *The map that moves with its scene* (A1;
   `sceneFollow.ts`, `useMapFollow.ts`): a map card dragged or resized by
   its handles, when the press began with the scene lying as aligned, is
   followed in the drag's own history step: the grid by `scaleGrid`, the
   anchor rewritten, the tokens at their size in cells of the new cell,
   walls and doors, teleport points, fog strokes, pins (their centres),
   note cards and drawings moved and scaled, the frame grown to hold them
   (never shrunk); never for another window's change, an undo or a reader.
   The guard of 2026-11-18 (`tokenGuard.ts`: a map never dragged, the
   maintainer's map moved while he moved a token) keeps its accidents
   away: an arrow never nudges a map and a selection's drag leaves it
   behind; a first press selects it alone; who runs the scene then drags
   it, or resizes it by Excalidraw's handles, which it now shows him (a
   player's window still never drags it). A locked map is unlocked for the
   drag by the right-click's *Mover ou redimensionar o mapa* and locked
   again by the follow. *What the players
   are served* (BLOCKING if wrong): `table_fog_tiles.rs` covers every tile
   of a withheld map whose anchor does not match its card or group (a card
   dragged ahead of its scene had shown, mid-drag, tiles masked by the
   fog of its old place: a leak since T11b, closed here, its canary
   `a_map_card_dragged_ahead_of_its_scene_serves_no_tile_until_the_scene_follows`);
   the players' explored areas and ghosts hold only on the shape they were
   made on (schema 33, `table_shapes`: the group's size and the card's box
   in it), another and they are not served and are forgotten at the next
   sight (`her_memory_goes_when_the_map_card_is_resized_inside_its_group`);
   a scene with no shape kept adopts its present one, so the upgrade
   forgets nobody's memory. *Chosen in the code* (`[PROPOSED]` for the
   maintainer): a just-made scene whose picture shows no grid opens on *Sem
   grade*; the bar never lays a guess over a grid already set (the name's
   and size's cells come as chips); vision's range uses the cell's
   geometric mean on a stretched grid; a turned grid's keys step its own
   columns and rows; a pin keeps its size when its map is resized; a text
   scales by √(kx·ky); the players' memory of a scene is forgotten, not
   carried, when its map is resized inside it; stretched hexes are not
   detected (set by hand). Tests: `gridFrame`, `gridAlign`, `gridDetect`,
   `sceneFollow` (app/ui/test), the core's teleport vectors and
   `canvas_secret`, the server's fog-tile and vision canaries and
   `db::tests`; `e2e/board-grid-align.spec.mjs` reads the painted pixels in
   Chromium, WebKit and at a phone's and a tablet's size.

   **As built (the strip redesigned, 2026-11-26).** The maintainer: "essa
   tela tá ruim demais" (two crowded rows, a thickness with no name, an
   unexplained "47/118 linhas"). The same functions, in three groups with
   a visible title each (`gridAlignStrip.tsx`, `css/scene.css`): **Alinhar**
   (the type; *Célula* with − and +, *Esticar* for width and height apart;
   *Giro*; *Mover* ← ↑ ↓ →; *Detectar*, *Medir N casas*, *Cantos*; the
   picture's sizes as chips, *Pelo tamanho da imagem, a célula pode ter*;
   the guess's reason and the count in words, *A grade passa em 47 de 118
   linhas do mapa*), **Escala** (*Cada célula vale* a number and a unit, and
   on a square grid *Diagonais*: the scene's own `distance`, `unit` and
   `diagonals`, the values *Mais da cena…* edits, written with the grid by
   *Pronto*) and **Aparência** (*Espessura* in three samples, *Cor*,
   *Opacidade* with its percentage, *Ver como fica* for the preview);
   *Mais da cena…*, *Cancelar*, *Pronto* at the foot, sticky in a phone's
   sheet (the sheet scrolls inside its 34 %; every target 44 px; the titles
   over their controls under 640 px, in a column of their own above it).
   `[PROPOSED]` *chosen in the code*: **Alinhar opens folded** to one line
   that says the grid (*Quadrada, célula de 70 px, giro 0°*) when the bar
   opens a scene whose grid already lies on its map (a grid, an anchor,
   no drift: a Watabou or Universal VTT import, or a scene aligned before);
   folded, the handles are not shown and a drag on the map moves the view,
   never the grid (the keys still step it); *Fazer uma cena*, a drift's
   badge, *Sem grade* and a scene never aligned open it unfolded. Esc and
   Enter unchanged. Tests: `e2e/board-grid-align.spec.mjs` (the order of
   the three groups, the folded line, a drag that moves the view, Escala
   written and seen in the dialog, the phone's sheet at 390 and 320 wide,
   light and dark, `@layout`), the specs that drive the strip updated.

3. **Ruler.** `[PROPOSED]` Measure in the grid's units around corners,
   shared live as a presence (as the laser is), never written; kept
   measurements and area templates (line, cone, circle) later, as drawn
   elements. Relayed to an account only under Q14's rule.

   **As built (T3, 2026-11-16).** A **Ruler** for everyone who sees a scene
   with a grid whose drift check is clean (`ok`): a toolbar button, and on a
   phone a verb of the ⋯ sheet's Board section (`phoneVerbs.ts`), a reader's
   and a player's included. While it is on, a layer over the board
   (`rulerLayer.tsx`) takes the gestures: press and drag measures from where
   it began; a tap on a ruler already there adds a corner; a drag over one
   starts another; two fingers are the board's pinch; the wheel pans. The
   keyboard: Tab to the layer, arrows move the last point one cell (Shift:
   five; a hex grid's six directions, Alt for the other three), Enter fixes a
   point, Backspace takes the last away, Esc clears, with a status line that
   says the reading. The arithmetic is `ruler.ts` (pure, `test/scene.test.mjs`).
   Told as a **presence field** `ruler` — `{ scene: <group id>, points:
   [[x, y], …] }` in board units, at most 32 points —, through the room's
   awareness beside the pointer (`boardRoom.ts`), thinned to the pointer's
   40 ms and put down (`null`) with the button, the Esc, or the board's
   going; nothing is written to the file. **Q14 as built**: `presence::for_player`
   keeps a `ruler` only when it is of that form and `keep(scene)` is true,
   the same test as a selected id (the scene's group is `Open` or `Locked` in
   that account's sight, `collab_players::presence`); otherwise nothing of
   it is told, not the scene's id either. With no fog yet (T10), "what it
   shows is something that player may see" is the scene as a whole; when fog
   and sight land the points will be fed to the sight function as a drag's
   are (item 10). The game master's own window and the others of the
   main room hear it whole; a reader in a note's shadow hears names only
   (`named_only`). Drawn on the scene canvas over the grid (`rulerDraw.ts`),
   each person's in their presence colour, yours in a dark orange, with the
   label by the end point; a screen reader is told the others' readings once
   they pause (1.2 s). Canaries: `presence.rs` (a ruler on a seen scene is
   told with scene and points only; on one not seen nothing, the scene's id
   included; a ruler that is not one is dropped) and
   `tests_board_players::a_ruler_of_the_game_master_reaches_her_only_on_a_scene_she_sees`
   (a real room, a real shadow). **Fog, sight and the cursor switch**
   `[DECIDED 2026-12-06]` by the maintainer: a ruler is told a player only
   when every one of its points is where she sees (the fog and sight test
   per point, as the pointer's F2; one point under the fog or out of her
   sight and none of it is told — the leak fix of 2026-12-03); and the game
   master's ruler is a deliberate act, not a cursor, so the scene's *Show my
   cursor to players* (ADR 0124 I6) does not hold it back — off, his cursor
   is still never told, his ruler is where every point of it is seen
   (`presence::for_player`'s `ruler_at`; canary
   `tests_board_ruler::a_ruler_starting_under_the_fog_never_reaches_a_player`,
   both switch states). Chosen in the code, `[PROPOSED]` details he
   confirms: (1) points are the **centres of cells** (the ruler always snaps,
   whatever the scene's *snap*), and a leg counts cell to cell; (2) square
   `5-10-5` is the longer side plus half the shorter, rounded down, **per leg**
   (the alternation does not carry from one leg to the next); `euclid` is the
   straight line between centres, in cells; (3) a hex grid counts hexes
   (cube distance) whatever `diagonals` says; (4) the ruler belongs to the
   scene the first point lies in, and its later points may lie outside that
   scene's box; (5) a ruler is told only while the mode is on and a point is
   placed — there is no separate "hide my ruler" switch; (6) the ruler is
   available to everyone, not only whoever may edit. Not built: kept
   measurements and area templates (line, cone, circle), as drawn elements;
   fog and sight in the presence rule (T10); the server's own measure of a
   ruler's points against a wall or fog.

   **As built (the triage of 2026-11-19, item 3).** The ruler's gestures
   simplified as VTT users expect (the maintainer's order): a **drag
   measures a straight line**; **while dragging**, a click (another mouse
   button: a chorded press, its context menu suppressed), a second
   finger's tap or Space adds a waypoint where the line has got to;
   **releasing ends** that measurement, which stays shown until the next
   drag, Esc or *Pronto*. A press with no drag changes nothing; the hidden
   "a tap after a drag adds a corner" is gone (a click to finish, or on
   the floor, bent the line). A second finger on the ruler waits to be a
   tap or a pinch (`boardNav.ts`: it moves past 6 px or stays past 350 ms,
   a pinch as before; lifted sooner, `board-second-tap` to the layer); on
   the other tools a second finger is the pinch at once, unchanged. The
   keyboard is unchanged (Enter or Space with no drag fixes a point). The
   hint line's words changed in both languages. Pure parts in `ruler.ts`
   (`withWaypoint`, `released`; `test/scene.test.mjs`); e2e `board-ruler`
   (mouse, Space, a second finger's tap, a click after a measure;
   Chromium and WebKit). The token view's own handling of an open tool
   (Esc's order, its tip over the ruler's bar) is the fog round's.

   **Area templates, *Área* — amendment, as built (2026-11-20).** The
   maintainer asked on 2026-11-19 for *"uma ferramenta de posicionar réguas
   para avaliar área, por exemplo pra medir área de efeito de uma bola de
   fogo … controlado e apagado por quem criou ou pelo mestre … áreas
   quadradas, redondas, cone, linha"*. The research and design memo
   (`~/.cache/verso-kit/area-templates-2026-11-19.md`: Foundry, Roll20,
   Atlas VTT, D&D 2014/2024, PF2e) put ten forks; **his answers of
   2026-11-19 are decided** and win over the memo where they differ:

   1. `[DECIDED 2026-11-19]` A player who only sees the board places areas
      too; each person changes or deletes **only her own**; the game master
      (and a co-game-master) any.
   2. `[DECIDED 2026-11-19]` The origin is chosen: a **grid intersection**,
      a **cell's centre** or **a token**; it works on square, hex and
      gridless scenes, stretched and turned grids included.
   3. `[DECIDED 2026-11-19]` **No rule of cells hit**: *"o gabarito é só
      pra marcar"* — no cell is computed or tinted, no token is listed.
   4. `[DECIDED 2026-11-19]` Walls never cut an area; it is drawn over
      everything.
   5. `[DECIDED 2026-11-19]` It is **painted over the fog and outside
      sight** (*"é gabarito, não vai estar fisicamente no mapa"*): served
      to everyone at the table the scene is served to, whatever the fog
      and the sight. **This differs from the cursor's rule** (0124's
      *Another person's cursor where a player cannot see*, 2026-11-20) and
      from Q13's for the game master's items: an area is not an object of
      the map. It is never served with a scene the viewer is not served (a
      secret scene, one the room does not hold): it is Gone with it.
   6. `[DECIDED 2026-11-19]` **Only the pause** stops placing or changing
      one; the switch *Jogadores podem anotar aqui* does not.
   7. `[DECIDED 2026-11-19]` Who placed it is shown simply, **on hover over
      its origin**.
   8. `[DECIDED 2026-11-19]` Auras and areas attached to a token: later.
      (Amended 2026-11-21: the maintainer asked for **auras** today; built,
      see *As built: auras* below. Areas attached to a token stay later.)
   9. `[DECIDED 2026-11-19]` No live aiming broadcast: only the placed area
      is shared.
   10. `[DECIDED 2026-11-19]` Its name in the interface: **Área** / **Area**.

   **The element.** An area is a drawn element of the board (an entry of
   the room, an element of the file's `verso.drawing`) that no one sees as
   drawn — a rectangle, `opacity` 0, `locked`, in its scene's frame
   (`frameId`), its box the area's outline's — carrying
   `customData.verso.area`:
   `{ of, shape: "circle"|"square"|"cone"|"line", at: [x, y], size, width?,
   dir?, angle?, from?: "corner"|"centre"|"token"|"free", color?, who? }`.
   `at` is relative to the scene's corner (as the fog items' places);
   `size` and `width` in cells of the scene's grid, said in its units
   (*20 ft*, *6 m*); `dir` in degrees in the grid's own axes; `angle` a
   cone's opening; `who` the placer's name. The core's
   `verso_core::board_area` holds the allowlist (`KEYS`) and the bounds
   (`check`: 60 cells, a line 20 wide, a name of 64 letters); the window's
   twin is `board/area.ts` (`test/area.test.mjs` reads the core's lists).

   **Served** (item 1, amended): `canvas_keys::DRAWN_SERVED` gains `area`,
   **cut through its own allowlist** (a key of it outside `KEYS` is not
   served, and a player's put that brings one is refused, `GM_KEYS`).
   **Q0's N-I3 widened**: a player now writes one key outside what she was
   served before, `verso.area`, judged. The author's account stays
   `customData.verso.by`, stamped by the server and **never served**
   (`stamp_puts`, as T10b's); the **name** `who` is served (answer 7) —
   names are what every window at the table already shows in its
   presence. `board_sight::see_as` (core) never hides an area for the fog
   or the sight (answer 5) and makes it Gone when its scene `of` is not
   shown (fails closed).

   **Judged** (`board_annotate::judge_area`, from the room's check, before
   the annotations' rule): the pause first (as every edit inside a scene);
   then, for a table player, a change or deletion of an area only when the
   room's latest entry of it is hers (`by`, *Só quem pôs esta área, ou o
   mestre, a muda.*); what she puts an area in its bounds, of a drawn
   element, lying in the scene it names (*not an area*), in her own name
   (`who` is the name the server knows her account by, read from its
   database only when an edit puts an area; *an area in another's name*).
   No fog, sight or switch is asked. The file a player's window makes, one
   who only sees the board and an offline queue go through the same judge
   (T10b's table: `file_annotations`, `reader_annotates`); `write_text`,
   `sync_put`, `history_restore` stay refused whole. The game master is not
   judged. **The server changes what it accepts and serves: deploy the
   server first** (an old server refuses a player's area as an unserved
   key and serves none).

   **The window.** A tool of the **Medir** mode (ADR 0124's sub-rail:
   *Régua · Área* first, then the four shapes, *Ajustes da área* — origin,
   size, a line's width, a cone's opening, five colours, *Apagar todas* /
   *minhas* — and *Apagar a área*); without the rail, the same choice
   opens it from the ruler's bar. A press takes the origin as the settings
   say (Alt or a scene with no snap: the point itself); a token's origin is
   its centre for a circle or a square, and for a cone or a line the point
   of its edge the aim leaves by; a drag aims (eight directions on a square
   grid, twelve on a hex one, fifteen degrees with no snap, Alt free); a
   tap places with the last aim; **one write on release**, nothing while
   aiming (answer 9). A press on the origin of one's own chooses it
   (framed by a square in the theme's accent), a drag moves it (the origin
   snapped again), arrows step it a cell, R / Shift+R turn it, + / −
   resize it, Delete deletes it, Enter places one at the view's middle,
   1–4 pick the shape, Esc lets go (never leaves the mode on the rail);
   each a step of the window's own history, so ⌘Z undoes only what this
   window did. The pointer over an origin names its placer (*Área de Ana*;
   *Área do mestre* when unnamed); on touch, a tap on another's origin says
   it at the foot. Drawn on the scene canvas over the grid, the fog, the
   sight and the walls, under the rulers (`areaDraw.ts`): a light fill, a
   dashed outline on a pale edge, a dot at the origin; only the areas in
   view, once a frame at most. A scene follows its map card with its areas
   (`sceneFollow.ts`); a copy or a paste of a scene carries its areas,
   pointed at the copy, author and name not carried (`sceneCopy.ts`); an
   area pasted alone is refused. An area is no annotation: *Limpar
   anotações dos jogadores* does not count it, it cannot be hidden
   (`hidden.ts`). One who only sees the board sends her areas in every
   scene (`annotations.ts readerSendsArea`, `boardRoom.ts areasIn`; the
   tool hands her writes to the room itself, `areaLayer.tsx told`, so her
   board sends nothing else where she may not annotate), and a
   player's window sends an area though it is `locked` (a shadow's locked
   markers are never sent; an area is no marker, `boardRoom.ts mute`).
   Refusals are said in both languages (`areaStrings.ts`).

   **Chosen in the code**, `[PROPOSED]`, his to confirm:
   - a square from an **intersection** lies in the quarter its aim points
     to (Foundry's rectangle from its corner); from a cell's centre or a
     token it is centred there;
   - a cone's end is **round** (the arc at its length); its opening
     **53.13°** by default (D&D's: its width its length), 90° offered;
   - the size comes from the settings (first 20 ft round, 15 ft square and
     cone, 30 ft × 5 ft line, at 5 ft a cell), the drag only aims; the
     last size per shape, the origin and the colour are this window's
     memory, never written;
   - `who` is the placer's name, written by her window and checked by the
     server; the game master's window writes his when it knows it (in a
     room), else none (*Área do mestre*);
   - areas are drawn over the rulers' layer's ground but **under the
     rulers**; the Excalidraw element is invisible (`opacity` 0), so a
     program that knows nothing of `verso.area` shows nothing (the memo's
     derived outline was not taken: it would draw twice in Verso);
   - *Apagar todas as áreas* (the game master) / *Apagar minhas áreas* (a
     player) is in the settings, one history step, said with its count; no
     question asked (⌘Z brings them back).

   Tests: `board_area` (core: bounds, the projection over the fog and
   without its scene, canaries `zqarea`, `zqaccount`), `canvas_keys`
   (the allowlist's cut), `board_annotate_tests` (her own only, in her
   name, the bounds, the pause only, never the switch or the fog, the
   stamp), `tests_board_areas` (a real room: Ana places, Bia sees it over
   the game master's fog and cannot change it, her account never served,
   the pause), `test/area.test.mjs` and `test/sceneCopy.test.mjs` (the
   window), `e2e/board-area.spec.mjs` (painted pixels over the fog at the
   desktop and at 390 × 844, light and dark; the cone's aim; chosen,
   resized, deleted, ⌘Z; the settings; the old bar) and
   `e2e-server/board-areas.spec.mjs` (players at a real table: placed in
   the fog with the switch off, the game master's area in a secret scene
   never reaching her, Bia refused, the pause). **Measured** (the standing
   rule; `measured_area_at_four_thousand_walls`, release, on the Mac while
   a Docker suite ran): at 4,000 walls, 500 strokes and 200 areas, an
   area's put costs the room's whole check 14.6 ms (the projection of the
   room, as an annotation's), of it the area's own judge 21 µs; an area
   sends about 290 bytes. In the window, 200 areas' outlines on a turned,
   stretched grid take 0.45 ms, and are kept between frames (a pan
   computes nothing); reading the board's areas, 0.09 ms, only when its
   elements change. Not built: a label typed on an area, a scene menu's
   *Apagar todas as áreas…*. (Auras, answer 8: built 2026-11-21, below.)

   **As built: auras (2026-11-21, `feat/after-beta3`; answer 8 amended).**
   What the code chose where nothing was said is marked `[PROPOSED]`
   (chosen in the code), his to confirm.

   - **The record**: with the token on the board, its node's
     `verso.token.auras` (scene data, never the note's frontmatter), a list
     of `{radius, color, seen}`. `[PROPOSED]` **two at most** (`MOST`);
     `radius` in **cells of the scene's grid from the token's edge** (a
     cell being the token's box over its size in cells; said in the scene's
     units in the dialog, *= 3 m*), above 0 and at most 60 (an area's
     `MOST_CELLS`), written in quarters of a cell; `color` a `#rrggbb`, one
     of five offered (the areas' green, blue, orange, purple and a gold);
     `seen` **`all`**, **`owner`** (the token's owner — a player who moves
     it, the one whose note it is — and the game master) or **`gm`**.
   - **The server is the judge** (`verso_core::token_aura`,
     `canvas_token::JUDGED_TOKEN_KEYS`): an aura is served per viewer, by
     its own allowlist — an object of `radius`, `color` and `seen` alone,
     each of its type and bounds, `seen` by her (`all`; `owner` when she
     owns the token, `Sight::owns`, from `board_sight`'s `own`); anything
     else, or no `seen`, is never served (fails closed), and an `auras`
     with none left is not served at all. A reader's projection (read as
     written, `canvas_secret`) and a token's public face (`Locked`) are
     served `all` alone. A token not served (fog, sight, secret) takes its
     auras with it. A player's edit that brings or changes an aura is
     refused as any change of a token (the game master's).
   - **Found by its test, fixed** (`tests_board_auras.rs`): a player's move
     of her own token in the room dropped every key of the token she is not
     served — its sight, its own hit points, the auras she does not see —
     because only the canvas keys were laid back. Now the room's
     `verso.token` stands whole when hers is the token as she was served it
     (`canvas_token::lay_back`, called by the server's `laid_back`); the
     judge's `token_move` reads it so.
   - **Drawn** (`auras.ts`, `auraLayer.tsx`): a disc per aura on the cards'
     plane, after the maps and cards and before the tokens — under every
     token, over its scene's map, and under the fog's veil and the sight's
     shade, so a player sees it only where she sees the floor —, never cut by
     a wall (as an area); a see-through fill and a ring in its colour. The
     window draws what it holds: the game master everything, a player what
     she was served. `[PROPOSED]` the game master's token view (*seeing
     as*) still draws every aura.
   - **Edited** (`auraDialog.tsx`): the game master's **⋯ › Auras** of the
     token's HUD, a dialog: *Adicionar aura*, the radius (a value that
     does not read is said on its field and keeps *Aplicar* off), a radio
     group of the colours (each named; the arrows walk it), *Quem vê* (a
     select, not a radio group: *Todos* · *O dono do token e o
     mestre* · *Só o mestre*), *Remover esta aura*, *Aplicar* (one step of
     the history). Strings in both languages (`auraStrings.ts`).
   - **Light**: 50 tokens with two auras each, laid out in 48 µs in Node
     (`test/auras.test.mjs`, bounded at 1 ms); laid out only with the
     cards, never per frame (a pan moves the plane). The e2e spec logs a
     pan's frames over them.
   - **Contract: none.** **Deploy the server first**: an old server serves
     no aura to a player (`auras` is outside its allowlist, fails closed),
     and still drops the hidden keys on a player's move.
   - **Tests**: `token_aura.rs` and `canvas_token.rs` (both readings, per
     viewer, the face, the lay-back), `tests_board_auras.rs` (every path a
     player has — her shadow, its base, the file read — for an owner and a
     reader; the move keeping every aura and the sight; her added aura
     refused) — the canaries seen failing with the cut taken out and the
     move's test with the lay-back taken out; `test/auras.test.mjs`,
     `test/token.test.mjs` (the key classed); `e2e/board-auras.spec.mjs`
     (written for the battery).

4. **Tokens.** `[DECIDED 2026-11-15] Q2` — **(a), a token is a note's file
   card** (the maintainer: *"A, a gente pode usar parametros do frontmatter
   pra imagem de token por exemplo, podemos até propor um griador de tokens
   como tem no atlas att, pense a respeito"*): a file card for a note (a
   character, a creature, a typed note) inside a scene, marked
   `"verso": {"token": {"size": 1}}`, drawn round, its size in cells, snapped
   to cell centres. In Obsidian it is a file card. Several tokens may name
   one note.
   - **The picture from the note's frontmatter.** `[PROPOSED]` a property of
     the note naming a picture is the token's picture **for whoever sees the
     note** (the game master, a player whose sheet it is). Its name is
     confirmed in T4's PR, preferring one less likely to be taken in
     existing notes than `token:` (an access token, a game's token count —
     N-M3), for example `token-image: "[[Goblin.webp]]"`. The picture is
     resolved **by the client, through ordinary reads (`may()`)**, never by
     the server into the projection. Verso reads it;
     reading never rewrites the note (invariant 7); in Obsidian it is an
     ordinary property. Order: a picture set on the token itself, then the
     note's property, then the note's initials. The picture file keeps its
     own access (`may()`). It is **never** a player's view of a note they do
     not see: that is the public face below (Q12), which the game master may
     set to the same picture by his own act.
   - **The token maker** (his request): item 19.

   `[DECIDED 2026-11-15] Q12` **what a player sees of a token whose note
   they do not see** (B5) — **as recommended** (the maintainer: *"sua
   sugestão"*). By 0113 H a card of a hidden file is Locked — no name, no
   picture, no colour — so the token would be a grey box, or else it would
   serve parts of a hidden note (a new exception to 0110 item 18 nobody
   decided). Decided:
   - The token carries its **own public face** in the board:
     `verso.token.name` and `verso.token.image` (a picture file whose access
     is its own), both optional, set by the game master. A player is served
     only that face, as a marker with the token's id (as 0113 H's locked
     marker keeps the id) — never the note's path, name, picture (its
     frontmatter one included) or text.
   - A token of a hidden note **with no public face is Gone** for a player,
     not Locked (a Locked marker still says *"its place and its size"*).
     "Hidden token" is then two cases: no face, or `secret` (which exists).
   - **The bar**: the note's tracker (HP or any, 0099 item 5) is drawn as a
     bar for those who see the note; for a player who does not, only if the
     game master switches it on per token (off by default), and then as a
     coarse state of four steps (unhurt, hurt, badly hurt, down), never the
     number. The bar has a text value (item 16).
   - **Numbering** (goblin 1, 2, 3) — `[DECIDED 2026-12-06]` by the
     maintainer: **everyone at the table reads one number per token**, the
     one **stored on the token**, `verso.token.number`: the game master's
     board, his other windows, a reload, a player's board, the token's HUD,
     the lines that name it and the table's initiative list. It is written
     only with a write of his that touches the token — placing it, a copy
     or a paste (the next free number of its note, never its source's), a
     move, a change of its settings, adding it to the initiative list —,
     never on opening the board or looking at it (invariant 7); a token of
     an older board keeps the number his window derives until then (the
     numbers stored, then in the board's order the lowest no token of its
     name holds), and that is the number stored, so nothing visibly
     renumbers; taking a token off renumbers nobody. A player is served
     that number as the board gives it (`verso_core::token_number`): the
     one stored, or for a token with none the one his window derives,
     counted over **every** token of its name, a hidden one too, never over
     the ones she sees. **The no-gap rule is withdrawn** (2026-12-06): a
     player's numbers were her own, counted over what she sees so that a
     hidden goblin left her no gap (N-I2), and so his "Goblin 3" was her
     "Goblin 2" and the table could not name a goblin aloud; a gap in her
     numbers (a hidden or a dead goblin) is accepted. What stays: a hidden
     token itself is never served (only the visible tokens' own numbers
     are), and a face that says another name than its hidden note is served
     no number (it would count a name she is not served): she numbers such
     faces herself over what she sees.
   - A click on the bar edits the note's tracker (0099 item 5) with the
     concurrency check of invariant 11; the write is refused for an account
     without *Edits* on the note (M7).

   `[DECIDED 2026-11-18]` **A player character's token is made with its
   public name** (the maintainer, 2026-11-18, as relayed: *"when a token is
   created — by a drop, ＋ Token, or Board › Token — from a note that a
   player can edit (a player character's sheet), its public name
   (`verso.token.name`) is filled with the note's name. The GM can clear it
   in Ajustes do token, and an emptied name stays empty; never refill it. A
   note no player edits gets no prefill (monsters stay hidden as today)."*).
   Where the window cannot know who edits the note it uses the table's
   roles if it sees them, otherwise it fills nothing. The rest of Q12
   stands: a token with no face is still Gone for whoever does not see its
   note.

   **As built (T4, 2026-11-16).** A token is a note's file card whose
   `verso.token` holds `size` (cells, 1 to 8; ¼ and ½ too since the
   revision of 2026-11-26, *Tokens smaller than one cell*), the public face `name` and
   `image` (a picture's path from the root), `bar` (the players who do not
   see the note are shown the bar) and `state` (the bar's coarse state,
   written only with `bar`). Made from a selected note's card in the
   selection's tools (*Make a token*), set in its dialog (*Token*: size,
   face, the players' bar, *Make it a card again*), by fields a keyboard
   and a screen reader use. Drawn round over its box (`board/tokenCard.tsx`;
   the box itself shows nothing round the circle and keeps no colour):
   its picture in the decided order — its own, then the note's property
   for whoever sees the note, then the initials —, its name as this viewer
   reads it, and its bar: the note's first tracker for whoever sees the
   note, its value as text (*7/12*), the colour a second sign; for whoever
   does not, the state's word, only while `bar` is on. Entered (a second
   click on it), the bar's − and + write that one value into the note
   (`board/tokenBar.ts`, the tracker's own plan: nothing else of the note
   touched), refused without *Edits* on it (`may()`) and not written when
   the note changed since it was read (its revision, invariant 11). Listed
   in the outline under *Tokens*, each named as the viewer reads it, with
   its size and state; the game master's rows also say the players' name
   and *no face*, and open its dialog (the way to it on a phone). Numbered
   (`board/token.ts`, `labelsOf`): the game master's window by the number
   stored on the token (`board/tokenNumbers.ts` writes it), a player's by
   the number the board serves her, even on a token she sees alone of its
   name (Q12 as decided 2026-12-06: one number for everyone,
   `verso_core::token_number`, given back after the cut by `board_sight`
   and `canvas_secret`). **The projection** (`verso_core::canvas_token`,
   T4's cut beside `canvas_scene`; the inventory classes `token` as cut):
   a player is served `verso.token` only as those five keys, each of its
   own type (`state` only with `bar` on and one of the four words); a
   token of a note the player does not see is served as its face alone —
   a locked text node with the token's id, place and size, the face's name
   as its text, and the cut `verso.token` — and with no face it is
   **Gone**, with its edges and what is bound to it; by the same function
   for a reader (`canvas_secret`) and a player (`board_sight::see`,
   `shape_canvas`), by the veil of a player who only sees a board
   (`campaign_serve::veil_board`), and at a share's boundary
   (`share_board`: a token of a file beside the share is its face or
   nothing, its edges kept in the file on the window's save, the face's
   picture re-rooted or taken off). **A token is the game master's**: a
   non-game-master's put or file that makes a token (*"a key of the board
   only the game master writes"*), or changes, moves or deletes one (*"a
   token is the game master's"*), is refused (`board_sight::check`,
   `lay_over`), inside a scene or not, until T10's `MoveToken`. Canaries
   seen failing first: `board_token_tests.rs` (a faceless token of a hidden
   note was served Locked, with its id, place and size; a player's move of
   a token was taken) and `tests_board_tokens.rs` against a real server
   (the faceless token's id in the room's snapshot, `read_text`, the
   read-only veil and a share's reader) — Ana who edits (room snapshot and
   base, the game master's later changes, his selection, `read_text`,
   history, every command), Bia who only sees (`read_text`, her read-only
   room, sync bytes and hash, `/f/`, history, every command), a reader of
   the folder, a read link's visitor, a share's reader; the note released,
   the token whole —; with the core's `canvas_token` and `canvas_secret`
   tests, `share_board`'s, `test/token.test.mjs`, `e2e/board-token.spec.mjs`
   (desktop and 390 × 844) and `e2e-server/board-tokens.spec.mjs` (the game
   master places a token of a hidden note, the player sees only its face;
   the note released, the token whole). **Chosen in the code**,
   `[PROPOSED]` details he confirms: (1) the note's property is
   `token-image`, a wikilink (`"[[Goblin.webp]]"`, `![[a.png|x]]`) or a
   path, resolved from the note as an embed is; Verso reads it, never
   writes it in T4; (2) the coarse states: *unhurt* at the maximum, *hurt*
   above half, *badly* at half or below, *down* at nothing; (3) the state
   players are served is kept in the board (`verso.token.state`), written
   by the game master's window when he applies the dialog with the bar on
   and when the note's tracker changes while the board is open in his
   window — never on opening the board (invariant 7) —, so a change made
   while it is closed reaches the players with the next one made while it
   is open; (4) the bar is the first `tracker` block of the layout of the
   note's first statblock, and − and + move it one step; (5) a face-only
   token is Locked (its id kept, as 0113 H's marker), so a selection of it
   is relayed; (6) a token is the game master's outside a scene too; (7)
   its box is `size` cells of the scene's grid (70 units a cell with none),
   snapped by the scene's own rule (a square grid's corner to a corner —
   the centre on a cell's centre for an odd size —, a hex grid's centre to
   a centre); (8) numbering counts by the name the game master's window
   reads (the note's), only when two or more share it, one number for
   everyone at the table (2026-12-06; the per-viewer, no-gap numbering
   withdrawn): the one stored on the token, else in the board's order the
   lowest no token of that name holds, over every token, a hidden one too;
   a face that says another name than its hidden note is served none, and
   its player numbers such faces over the ones she sees; the game master's
   "players:" figure says what they read: a face that says its note's
   name by his number, the others by face name over the tokens not hidden
   that have one; (9) the game master's
   window is the table's game master's seat or, outside a table, whoever
   may edit the board; (10) the bar's buttons are there only while the
   token is entered. **Not built**: a touch target that keeps its size at
   low zoom (item 16; a token is its cells' size at any zoom); the token
   maker (T4b, built the same day, item 19); players moving their own tokens (T10); a tracker kept in
   an inherited sheet (the note's own statblock is read).

   **As built (the token's panel, 2026-11-17).** A selected token no longer
   shows Excalidraw's shape properties (stroke, fill, line width: nothing a
   token has); `app/ui/src/board/tokenPanel.tsx` stands in their place (at
   the board's foot on the left, a sheet at a phone's foot): the name and
   *Abrir a nota*, the bar (labelled *PV* / *HP* when its key is a hit
   points key, else the sheet's label) with − and +, and for who runs the
   scene the size in cells (− +), the name for who does not see the note
   with *Definir…*, *Pôr na iniciativa*, hiding it from the players (the
   card's secret mark), *Ajustes do token…*, the token maker and *Tirar do
   board*; a player is shown her note, her bar and how she moves it. Every
   write is judged by the server as before.

   `[DECIDED 2026-11-17]` **(b) a token's bar is changed in its panel and a
   token is never "entered"** (the maintainer, answering the redesign's
   question (b), item 13's "Prepare and Play"): the decided "a click on the
   bar edits the note's tracker" stands, through the panel; T4's chosen (10)
   "the bar's buttons are there only while the token is entered" is
   replaced.

   **As built (the maintainer's requests of 2026-11-18).** (A) *A hidden
   token* shows the game master an eye-slash badge and a dimmed dashed ring,
   on the board and in Jogar. (C) *The token settings' buttons* carry an
   icon and their words (`tokenDialog.tsx`). (F) *Which tracker a token's
   bar shows* is chosen in its settings: `verso.token.tracker` and
   `verso.token.tracker2` (absent = the sheet's first tracker, `false` =
   none; the second bar is display only, small); both keys are the game
   master's (`canvas_token::HELD_TOKEN_KEYS`, never served to a player);
   *Nenhuma* turns off the players' coarse bar too; the bar shows the
   tracker's name in the token's buttons and in Jogar. The token's move
   *glides* from cell to cell (keys, other players' moves, a refused step
   coming back; `glide.ts`), instant with reduced motion.

   **As built (the outline ahead of the token, 2026-11-19).** The
   maintainer's report on the installed app (f2af5ca), the board in
   Preparar: "a borda do Tolkien moveu primeiro do que o Tolkien". On the
   board the token's card glided (`cards.tsx`, since a8916199) while the
   HUD's ring and round buttons (`tokenLayer.tsx` `placeAt`) and
   Excalidraw's selection box were drawn from the element's place, so all
   three landed on the new cell 140 ms before the card; the fix of
   2026-11-18 (ba3add5a) covered the sight and the fog only. In Jogar the
   ring and plate glided with the token but the HUD's buttons
   (`playView.tsx`, `applyHud` from the token's place) did not. *Chosen:*
   the board draws its token cards where the board has them, with no glide
   — Excalidraw's selection box is drawn on its canvas from the element
   alone and could follow a glide only by moving the element itself every
   frame (the scene, its room, its save), which is neither light nor exact;
   card, ring, HUD, the hidden token's dashed ring (part of the card) and
   the selection box now land in the same frame, by a key, another
   viewer's move or a drag let go. Jogar keeps its glide, and its HUD
   moves with it by the same `translate` as the ring and plate
   (`playTokens.tsx` `glideHud`; only while the HUD is round the token,
   never the strip at the foot, `token.css`): one property per element,
   nothing computed again per frame. A refused step on the board (a
   player's, judged by the room) is drawn on its cell and back, as before
   the glide. *Held by* `e2e/board-token-outline.spec.mjs`, every painted
   frame sampled for 420 ms in WebKit and Chromium: before, the board's
   ring a whole cell (52 px) ahead of its card from the first frame after
   the key, and Jogar's HUD a cell ahead of its token; after, every frame
   within 1.5 px (Jogar's glide sampled mid-way, the board's card on its
   cell in the first frame).
   *The map nudged by the arrows* (the same session: the scene's map card
   went from 0,0 to 1,1 while he only moved a token). The guard
   (`tokenGuard.ts`, `pressHit.ts` `isMapInScene`) knew a scene's map only
   as the card the scene names or a card marked a map; a scene that names
   none takes its largest picture as its map in Jogar (`play.ts`), and that
   picture, selected, was nudged by Excalidraw one unit an arrow (five with
   ⇧). Now one definition (`play.ts` `sceneMapCard`) serves Jogar and the
   guard, so such a picture is never dragged nor nudged either; and the
   board's step key counts the selection without its maps (`useMoves.ts`,
   `lessMaps`): with the map and a token selected, an arrow steps the token
   one cell and Excalidraw's nudge never runs. Before, the same e2e found
   the map at 6,1 after →, ↓ and ⇧→; after, at 0,0, saved so. Still open:
   Excalidraw's own align and distribute buttons on a selection that holds
   the map are not guarded.

   **As built (the HUD's layout and the undo, 2026-11-18).** The HP pill
   goes above the token and every column under its span, else below them, so
   it never lies over a button (it did when the token was smaller than its
   column: half of it on a desktop, nearly all on a phone); a bar lying on
   the pane's top (the table bar where it floats, a tool's bar and hint,
   Vendo como, Excalidraw's tools) keeps the columns under it and the pill
   below the token. The bars' places are read at most every 400 ms, never
   per frame. A token taken away within 1.5 s of an undo (its key, Jogar's
   ⌘Z, Excalidraw's button) says "Desfeito", with no *Desfazer*.

   **As built (the public name of a player's token, 2026-11-18).** Q12's
   decision of 2026-11-18: a token made by a drop on a scene (in Preparar or
   Jogar), by Jogar's ＋ Token or by *Tornar token* on a note's card is
   given `verso.token.name` = the note's name when a player of the table
   edits the note (`board/token.ts`, `newToken`); the game master's window
   knows it from what the server told it of the note (`campaign_status`:
   the players who edit it; `host.tokens.playerEdits`,
   `leaves/boardTokens.ts`; an older server's grant alone fills nothing
   since the gate of 2026-11-18, below). Any other
   window (a co-game-master's, a player's, a folder with no table) fills
   nothing. Only when the token is made: *Ajustes do token* with the name
   cleared writes no `name` (as before), and nothing fills it again.
   `test/tokenGone.test.mjs` and `e2e/board-token-name.spec.mjs` (Ana's
   sheet, which Bia edits, dropped: "Ana"; the goblin: none; cleared, still
   clear applied again and with the board read again).

   **As built (the gate's fixes, 2026-11-18).** *Only who edits.* The
   prefill counted a note's grant (`group`, `player`, the ADR 0110 store)
   as "a player edits it"; a grant can be stale or an older server's, and a
   note the table merely reads would have its file name made public by
   accident. Now only `CampaignNote.edits` fills it (`playerEditsNote`,
   `board/token.ts`); no `edits`, no name. *The public picture.* Ana saw
   Bia's token as "B" though `Bia token.png` was in her tree (f07): the
   token's public face had the prefilled name and no `image`, and the
   picture lived only in Bia's sheet's `token-image`, which a player who
   does not see the sheet is rightly never served (Q12). *Chosen in the
   code*, `[PROPOSED]`, his to confirm: a token made with its public name
   (a note a player edits) is also given the note's `token-image` picture
   as its public `image` (`board/tokenFace.ts`); the picture keeps its own
   access, and the game master clears it in *Ajustes do token* as he clears
   the name. Nothing of a hidden note is served. `test/tokenGone.test.mjs`,
   `e2e/board-token-name.spec.mjs`.

   **As built (the token's face and its one ring, the triage of
   2026-11-19, item 2, and the maintainer's shots of the same day).** *The
   face.* A token was laid out at its element's own box and scaled with CSS
   `zoom`: on the "pantano" scene (grid 10 units) Ana was 13 px wide, her
   name at 13 % of that (1.7 px) was raised by WebKit's smallest font to
   about 9 px before the zoom, the bar's 6 px floor took half the token, and
   at 1600 % the name's "A" and the value's "8/2" covered the portrait. The
   face is now laid out at 96 px whatever its units and scaled to its box
   with a transform (`board/tokenFaceBox.tsx`, `faceStyle`/`TokenFace`; the
   board's card in `cards.tsx` and Jogar's token in `playTokens.tsx`): the
   name, the bar, its floor and the badge keep their proportions at any
   grid and zoom, and a transform is drawn at the size seen. *No text on
   the face* (his shot 27.png: a giant "A.." over Ana's portrait and a
   giant "3/2" in a band of it): the face is the picture, or the initials
   when there is none, and the eye-slash badge; the name and the bars are
   on a plate under the token at one size on the screen (11 px), on the
   board as in Jogar (`board/tokenPlate.tsx`, on the cards' plane over
   every card, shown from 20 px across, its bar from 34 px or selected,
   as Jogar's `plateShown`/`barShown`). (*Superseded* by the [Revision
   of 2026-11-24](#revision-of-2026-11-24-a-token-is-pure-on-the-map): no
   plate; a token is pure at rest, its name optional and inside it, its
   bars in its HUD.) *One ring*
   (his shots: a white line, an amber one, a thick dashed one and the
   HUD's round one portrait — "Quem pensou que isso seria uma boa
   ideia?"). The token's own frame is the only ring: an inset line of a
   fixed width on the screen (2.5 px; `--face-k` and Jogar's
   `--world-zoom` undo the face's scale, `css/token.css`), where the
   3-px frame had been scaled with the map (51 px round a 13-unit token
   at 1600 %). Selected (superseded the same day: a square box round its
   cell, "The selected token's mark" below), the same ring is 4 px in the accent
   (`.board-token.is-selected`; the board passes its selection to
   `CardLayer`, Jogar its `sel`): the board's `.board-token-ring` and
   Jogar's `.board-play-ring` are gone, and Jogar's focus outline on a
   selected token too (a focused token is the selected one). Hidden from
   the players: the eye-slash badge alone, no dashed ring, the face not
   dimmed. *Sob névoa*: no dashed ring, no "· sob névoa" on the plate and
   no badge in the HUD — under *Modo névoa* the game master sees
   everything, so it said nothing; the plate is the name and the bar.
   *Chosen in the code*, his to confirm: the unselected ring's colour is a
   neutral ink (a token has no colour of its own in the format; the token
   maker's ring is in its picture). Canaries: `test/pictureCut.test.mjs`
   (the face's box) and e2e `board-token-ring`: a selected token, shown or
   hidden, on the board and in Jogar, grid 10 and 64, has exactly one
   element drawing a ring round it, 2 to 5 px wide on the screen (failed
   first on the old code: the frame, the board's ring and its halo); a
   token with a picture shows no text on its face at 50, 300 and 1800 %,
   and its plate's name is 12 to 20 px tall on the screen at each; shots
   before and after in both engines.

   **As built (a token's size is in cells wherever it lands, 2026-11-19).**
   The maintainer's report on the installed app: in a scene of his own
   map and grid a dropped token was the right size; through a teleport
   into a pasted copy of the Torre, whose cells are much bigger, it
   arrived at its old size in units, tiny (*"tem que dar uma adaptada
   nesse tamanho"*, grid or no grid). The rule, as he gave it: a token's
   size is `verso.token.size` **cells**, never units; wherever it lands
   in a scene its box becomes that many cells of that scene's cell — the
   grid's `size`, a *Sem grade* scene's kept scale, 70 units with no grid
   at all (chosen (7) above) — and its place snaps as that scene snaps.
   *The teleport* (`verso_core::board_teleport`: `cell_of`, `token_cells`,
   `box_in`; `landing` now takes the token's cells; the window's mirror
   `teleports.ts` on the same vectors, three cases added): the box lands
   centred on the far point, a square grid that snaps holding its corner
   to a cell's corner (a hex grid and an unsnapped one centred). The room
   writes `width` and `height` with `x` and `y` through the same judged
   path (`collab_players_moves::landed`, `teleported`; nothing else of
   the token, nothing new served). A player's move may change her token's
   `width` and `height` only to its size in cells of the scene its box
   ends in (`board_moves::sized_right`, asked once the move is judged and
   refused with the judge's plain word, so no size tells a scene she does
   not see, or its cell, apart), so her undo of a teleport brings it back
   at the first scene's size and no other resize is taken. *The
   window* (`board/tokenFit.ts`): the game master's and solo moves land a
   teleport so (`useMoves.ts`), an undo across scenes puts the token on
   the very square it left at that scene's size, and a token let go on
   the board — dragged from one scene into another, pasted, dropped — is
   sized and snapped by the scene it lands in (`sceneLayer.tsx`, the
   snap on release; a scene that needs aligning again sizes but does not
   snap). The harness's room teleports as the server does. "Trazer todos"
   moves views, not tokens, and needs nothing. Canaries: the core's
   `a_teleport_into_bigger_cells_lands_the_token_bigger_centred_on_the_point`
   and the vectors (seen failing on the old same-size landing), the
   server's `a_teleport_into_bigger_cells_lands_her_token_at_its_size_in_cells_there`
   (the room, her window, Bia's; a resize of her own refused; a move
   into the secret vault answered byte for byte alike at any size) and
   `her_undo_from_bigger_cells_brings_her_back_at_her_size_in_cells`,
   `test/tokenFit.test.mjs`, and e2e `board-token-cells` (WebKit and
   Chromium: his case in Jogar with ⌘Z, a drag between the scenes, a
   drop and a paste into the Torre).

   **As built (the gate of 2026-11-19, second reading: B1, B2, I1, I2 and
   the minor items).** *The ring over the picture* (B1): the ring was an
   inset shadow of `.board-token` and its picture (`position: absolute;
   inset: 0`) was painted over it, so a token with a portrait showed no
   ring and no selection (the gold rim seen was the portrait's own). It is
   now `.board-token::after`, above the picture, 2.5 px on the screen,
   laid out in the screen's pixels and scaled back by `--ring-k` (WebKit
   snaps a shadow's width to whole pixels of the face before its scale:
   at 1800 % a ring of 2.5 / 6.5 face px was none). The computed-style
   canary could not see this; e2e `board-token-ring` now also reads the
   PAINTED pixels on the rim of a token with a flat picture, selected and
   not, on the board and in Jogar at 50, 300 and 1800 % (failed first in
   both engines).

   **The selected token's mark.** `[DECIDED 2026-11-19]` — the
   maintainer, after the gate: a selected token is marked as Foundry marks
   a controlled one, a **square** box round its cell, not a ring, in the
   active theme's accent (*"pode ser alguma cor padrão do tema, pode ser
   até massa absorvermos os temas nisso"*): `--seal` (ADR 0109), never a
   fixed colour. The token's ring stays its thin neutral frame, selected
   or not. *As built:* `.board-token.is-selected::before`, a 2.5 px inset
   box over the picture at the token's cell (on the board the face covers
   the stroke round the cell: `--cell-in-x`, `--cell-in-y` from
   `cards.tsx`), laid out in the screen's pixels as the ring; on the
   board Excalidraw's own selection box is not drawn while the selection
   is of tokens alone (`tokenSelection.ts` from `view.tsx`'s
   `onChange`, `--color-selection: transparent`, set
   in the commit before its canvas is drawn), so there is one box, ours.
   Canary: e2e `board-token-ring`'s painted pixels, the box in the light
   default palette's accent and in Ardósia dark's, board and Jogar, 50,
   300 and 1800 %, both engines. *A copy of a scene painted
   before its mark* (B2, a visibility leak): a scene painted before the
   `fogged` mark has items but no mark, and a copy of its node made
   outside the window has neither. Two rules: the core, with no change to
   the file (`board_fog_items`), covers whole a scene with no item of its
   own that names the map of another scene with fog items (an outside
   copy keeps its record verbatim; the window's own copy names its own
   map card, `sceneCopy.ts`); and the window's converter
   (`model.ts fromElements`) writes the mark on every scene with a live
   fog item in the next write it makes anyway, never on opening
   (invariant 7), so a mapless scene is covered too once the game master
   has changed the board. Canaries: core `board_scene_copy`, server
   `tests_board_fog`, `test/scene.test.mjs` (each failed first). *A
   notched wheel* (I1): when the system names a mouse's notched wheel
   (`wheel.rs`), a notch zooms a fixed 1.1×, times its lines (40 px, one
   at least, five at most), about the pointer (`boardNav.ts notchFactor`;
   a slow notch zoomed 0.64 %). *A token of the wrong size* (I2): the
   judge has a resizing form (`board_move::judge_move_resized`, mirrored
   in `moveJudge.ts`, shared vectors): a player's plain move that sets a
   mis-sized token down at its cells is judged as any move and then
   `sized_right`; her undo goes back to her record's own box at its own
   size (the record is the proof; `sized_right` is not asked of an undo),
   and her window's move order keeps the box's size for it (a free-sized
   token's teleport undo failed). *Chosen in the code*, his to confirm:
   the selected token's HUD never lies over another token
   (`panelPlace.ts`): a column goes to the other side, the pill slides or
   goes below, and with tokens on every side it is the strip at the
   pane's foot; Jogar's most zoom is the board's 3000 % (`play.ts`,
   `ZOOM_MAX`; it stopped at 1600 %).

   **As built after the gate of 2026-11-19 (c).** *The band round a
   moving token* (M1, the maintainer's shots 32 and 33: Jogar, grid 10,
   a round band of the accent about 10 px thick, twice Ana's width, while
   she moved): not `--ring-k` (the ring and the box were right in every
   frame), but Jogar's own focus and drag outline,
   `.board-play-token:focus-visible` / `.is-mine:focus-visible` /
   `.is-dragged` (`outline: 3px` and `outline-offset: 3px`), set on a
   token laid out in the world's units and so scaled by the stage's zoom
   (18 px at 300 % on a 10-unit cell). Gone: a focused token is the
   selected one, marked by its box (`token.css`); the dead
   `.is-fogged::after` dashed ring went with it. The same canary found a
   second fault: a token placed by fractional `left`/`top` in the scaled
   world is painted snapped to a whole world unit, up to a cell's 18 px
   off its box at 1800 % (a drag, a free move); Jogar's tokens are now
   placed by `transform: translate()` (`playTokens.tsx placed`), the
   glide's own `translate` on top, and a dragged token is no longer faded
   (an opacity group was snapped the same way). Canary: e2e
   `board-token-ring-moving`, the PAINTED pixels on the rim, between the
   rim and the box, past the box, and of the box, still, mid-drag,
   mid-glide of a key's step and of another viewer's move, board and
   Jogar, grid 10 at 50, 300 and 1800 %, grid 64 at 50 and 300 % (at
   1800 % a 64-unit token is larger than the window), Chromium and WebKit
   (failed first in Jogar mid-drag in both).

   *The grid's opacity* (M2, "zero é zero"): item 2's ink is the scene's
   opacity, linear, 0 to 1, with no floor (`gridInk.ts`): the slider
   starts at 0 (`sceneDialog.tsx`, it started at 0.1), the record is read
   as written (`scene.ts`, it raised anything under 0.1), `auto` chooses
   the colour only (it lifted the line to the 3:1 floor of item 16,
   about a third over a dark map, whatever the slider said; `autoInk`
   still works that floor out, offered, never imposed), and at 0 no line
   is stroked on the board, in Jogar (the same `drawGrids`) or in the
   board's picture (`sceneExport.ts`). This overrides item 16's floor for
   the grid's lines at the maintainer's word; a player's view and the
   game master's draw the same lines. Canaries: `test/gridInk.test.mjs`,
   `test/scene.test.mjs`, e2e `board-grid-opacity` (painted pixels across
   the lines at 0, 35 and 100 %, board and Jogar, both engines; the
   slider's minimum), each failed first.

   *Copies of an unmarked painted scene made in Obsidian* (B2 a, the
   gate's IMPORTANT, a visibility leak by the maintainer's rule). Obsidian
   gives a pasted node a new id and keeps its `verso` record verbatim.
   Three more rules in `Fogs::of_seen`, all fail-closed, none writing the
   file (invariant 7), each for a scene with no live fog item of its own:
   (1) its record names a map that is not a live element of the board —
   a copy pasted into another board, or cut and pasted (the map went with
   the cut): covered whole; (2) with no map named, while live fog items
   name a scene that is not on the board (a cut scene's items stay):
   covered whole; (3) with no map named, its record (without `fogged`)
   equal to a painted mapless scene's: covered whole. The reader's
   projection (`canvas_secret::fog_of`) reads the board's fog when a scene
   names a map not among its nodes. What (1) also covers: a scene whose
   map card was deleted, for the players, until he aligns it again (the
   window shows that scene drifted, "gone", already); the way out of any
   of the three is to paint the scene, which gives it items of its own.
   *Residual risk, said:* a copy of an unmarked painted scene with **no
   map**, pasted into **another** board, carries no evidence in its record
   (no map to name, no items there, its record not compared across boards):
   it is served uncovered until the game master paints it. Only a
   development build of 2026-11-17 to 2026-11-19 made such a scene (no
   release has fog items without the mark), and a mapless scene is offered
   fog only by its largest picture. Closing it needs knowledge across
   boards (a folder-wide list of painted scenes' records) or a write; not
   done. Canaries: core `board_scene_copy` (another board; cut and pasted,
   with and without a map; a mapless copy beside its original; the rules
   narrow: a plain scene beside stray items, a mapless scene of another
   record) and server `tests_board_fog` (another board's file read by
   every path; cut and pasted in the room, with and without a map; a
   mapless copy), each failed first. Two fixtures gained the map card
   their scene names (`board_fog_tests` `of_items`, `tests_board_scene`'s
   room): a scene naming a map not there is now covered.

   *The players' picture by a copy's map card* (B2 b): `withheld` (item 9)
   named the original's map node by id, so a copy's map card (a new id)
   served the game master's picture with the secret rooms. `Fogs` now
   keeps `withheld_files`, the picture files of those map nodes, and
   `hides` withholds any card naming one, whatever its id; in another
   board the copy's record names a map not there, and rule (1) covers it.
   Canaries: core `board_scene_copy` and server `tests_board_fog` (the
   picture a file the player may see; same board and another), failed
   first. The window's own fog drawing (`useFog`, `playFog`) does not
   mirror rules (1)–(3): the players are served by the core; at a table
   the game master's fog mode shows the server's union.

   **As built after the gate of 2026-11-19 (d).** *A token a few pixels
   wide* (I-A: the pantano, grid 10, at 50 %, a token 5 px on the screen,
   its 2.5 px ring a grey dot and its 2.5 px box a solid accent square):
   the picture stays visible at any zoom. The ring's width follows the
   token's side on the screen (`token.css`, `--tok-s`): 2.5 px from 16 px
   up, thinning to 1 px below; the selected box goes outside the cell
   below 16 px (`--box-o`), never deeper into the face than the ring. A
   token's card slot is not cut (`cards.tsx`, `is-token`), so the box
   outside is seen. *The face is the cell on the board* (I-B: a 10-unit
   token's face covered its stroke, 13 units over 10, and the box, the
   cell, cut across the portrait): a token's stroke is transparent, so
   its face is laid at its element's box, as in Jogar; its plate under
   the cell. *The face laid out at the size it is seen* when that is
   larger than its 96 px (`tokenFaceBox.tsx` `faceSide`): WebKit draws a
   moving layer from its pixels as laid out, and a portrait stretched
   from 96 px was coarse mid-drag. Canaries: e2e `board-token-small`
   (painted pixels: the picture in the middle of a 5 and a 12 px token,
   selected or not, the box in the theme's accent, board and Jogar, light
   and dark; the face over the cell at 300 and 1800 %; the face's layout
   width), both engines, failed first.

   *The HUD* (I-C, the maintainer's B3 of 2026-11-19 applied: where there
   is no room the buttons go over a neighbouring token, never to the
   strip at the foot for that). In Jogar at 50 % Bia's plate, wider than
   her, moved her left column out past it, and her ⋯, over Ana 2, went
   left at that column's first place, over the eye and the note
   (`panelPlace.ts`). A column moved to the other side now goes beyond the
   other column where it stands and past its own plate, and only where
   that place is clear of the neighbours, the other column and the plate;
   else it stays, over the neighbour. With tokens on every side, the
   columns stay round the token; a pill with no clear place stays where it
   was. The strip remains only where the ring does not fit in the pane.
   The board's HUD now keeps clear of its token's own plate as Jogar's
   did (`tokenPanel.tsx` `boardPlate`; c-12x: a note button touched
   "Esqueleto"); the plates went on 2026-11-24 (its Revision), and with
   them the HUD's keeping clear of them: it keeps clear of the other
   tokens. Canaries: `test/tokenHud.test.mjs` (the gate's layout,
   tokens on every side), e2e `board-hud-neighbours` (no part over
   another, none within 3 px of the plate, board and Jogar at 50 and
   100 %), failed first.

   *The wheel on the plain board* (I-D): the decided model ("como Figma",
   2026-11-18; "a roda do mouse deveria dar zoom") on the whole board that
   holds a scene, over its drawing (Excalidraw's canvas and the cards),
   not only over a table tool's layer (`boardNav.ts` `onDrawing`,
   `holdsScene`): a mouse's notch zooms about the pointer (`wheelSense`,
   the system's word), two fingers pan, a pinch and Ctrl or ⌘ zoom. A
   board with no scene keeps Excalidraw's own wheel; an entered card
   keeps its scroll. Canary: e2e `board-wheel-notch` (a notch ×1.1 about
   the pointer, fingers pan; a board with no scene pans), failed first.

   *Handles* (I-E): a selection of tokens alone shows only their boxes.
   Excalidraw draws its resize and rotate handles filled white, stroked
   in the selection colour (already transparent for tokens alone); on its
   interactive canvas a fill made under that transparent stroke is not
   drawn (`tokenSelection.ts` `quietHandles`). Canary: e2e
   `board-token-handles` (the painted pixels of Excalidraw's selection
   layer round two tokens: none; a token with a card: its handles),
   failed first.

   *Minor items.* Esc lets a selected token go on the board
   (`useMoves.ts`, a selection of tokens alone) and in Jogar wherever the
   focus is (`playView.tsx`: the gate clicked the window's tab strip
   first). A held token is drawn above the walls, the grid and the sight's
   shade: on the board its face drawn again in a layer over the scene's
   canvas while it is dragged (`cards.tsx`, `tokenSelection.ts`
   `heldTokens`); in Jogar the tokens' world lifted over the walls'
   canvas while one is held (`sceneplay.css` `is-holding`; the other
   tokens with it for that moment). A token of the wrong size let go by
   a drag on the board is set down about the pointer, so in the cell
   under it (`tokenFit.ts` `dropCentre`). Canaries: e2e
   `board-token-escape`, `board-token-held` (painted pixels across the
   held token's middle, over a wall), `test/tokenFit.test.mjs`, failed
   first.

5. **Who moves a token.** `[DECIDED 2026-11-15] Q3` — the maintainer,
   rejecting the contradiction reading: *"elementos dentro de uma cena têm
   permissões restritas, não faz sentido ficar tudo liberado; o objetivo é
   restringir e a pessoa mexer apenas o seu token referente à sua
   ficha/nota; não é contradição, é adequação a essa nova necessidade"* —
   inside a scene, permissions are restricted; K.6 is not contradicted but
   adapted for scenes (a scene's own rule, stated in 0113 as an amendment).
   **The rule, once** (N-I4): **inside a scene a non-game-master writes only
   the position of their own tokens.** Nothing else inside a scene's box —
   no other token, the map card, a drawing, a deletion — whatever their
   right on the board. Built in two halves: **the refusal in T1** (inside a
   scene's box a non-game-master changes nothing: a few lines in `check`,
   no new right), **the exception in T10** (`MoveToken`). Players drawing
   inside a scene is not granted by his answer: `[OPEN]` for him, if wanted
   (**decided 2026-11-17, Status 17: wanted; built in T10b**, "As built
   (T10b)" below).
   - `[PROPOSED]` **how "their own token" is told**: the account that may
     edit the token's note (the character sheet granted to its player, 0110
     item 12 as amended; 0113 grants), with no owner field and no new store
     — **as an amendment to 0113 section B**: a new action `MoveToken` with
     its row in the one table, answered by `may()`, shown in the Access
     dialog. Two players who both edit a note both move its tokens. A device
     with a capped role (a paired phone, 0117) counts as its capped role,
     never as the owner; the other roles: item 22. A player with only *Sees*
     on the board who moves their token **writes the board** without
     *Edits* on it: that is what `MoveToken` grants. (Background: the
     question was put as (i) K.6 kept inside a scene, or (ii) *Edits*
     narrowed there; his answer is the rule above, and the "and drawing" of
     the old (ii) is not part of it. The first draft's per-board "draws only
     if the board allows" switch is withdrawn.)
   - **What a move is** (N-B2): **a `MoveToken` changes only `x` and `y` of
     a token the account may move** — never its `file`, its `verso.token`,
     its size or its id; it **ends inside the box of the scene it started
     in**; it is judged along the straight segment from the token's last
     accepted position (walls, the scene's bounds, the pause); coalesced key
     presses are judged **one cell at a time and stop at the first refused**;
     **only the server moves a token between scenes** (the teleport,
     item 21). **Tokens never block tokens** (N-M6): a refusal because a
     cell is taken would tell of a hidden token.
   - **Every write path of a token's position ends in one judge** (N-B2):
     one function in `verso-core` (`[PROPOSED]` `judge_move`) that every
     path below calls, so no path writes a position the room's drop would
     refuse. A canary per row is T10's acceptance.

     | Write path of a token's position | Judged by |
     |---|---|
     | The board's room: a drop, a key press (`MoveToken`) | `judge_move` |
     | The board file laid over from a player's device (file sync, `lay_over` under `board_sight::check`) | `check` calls `judge_move` for each token whose position changed; anything else inside a scene refused (the rule above) |
     | An offline device's queued move, arriving later | the same, judged at arrival against the walls, doors and pause of that moment |
     | `write_text` of the board by a player | the same as the file laid over |
     | A player's `verso mcp` writing the board | the same (it reaches the server only as one of the paths above) |
     | History restore (0091) by a player | the same: a restored version is a write, its moved tokens judged; refused inside a scene but for their own tokens' positions |
     | A conflict copy of a board | not a move: a new file, with the original's access and fog (item 14) |

   `[DECIDED 2026-11-15] Q3b` — **no turn rule; a pause instead** (the
   maintainer: *"cara, não quero amarrar em turnos, mas quero ser possível
   pausar para que ninguem mova nada além do mestre"*): moving is never tied
   to turns; the game master can **pause the scene**, and while it is
   paused nobody but the game master moves anything (item 20).
   **Moving by keys** (Q5b's answer): a token moves by the arrow keys or by
   `W A S D`, one cell a press (hex keys: item 16). `[PROPOSED]` where the
   keys act (N-M5): in the play view; on the board only while a token is
   selected and no text field has focus (the letters are, or may be,
   Excalidraw's tool shortcuts, and they type). A player's drag is a
   presence (Q14); the drop, or a key press, is the edit the server accepts
   or refuses (walls, Q14b; the pause, item 20).

   **As built (T10, 2026-11-17).** **The one judge** is
   `verso_core::board_move::judge_move` (pure, no IO; the same code in the
   app-as-server): a token's box goes from its last accepted place to a new
   one of the same size; taken when the token's centre lies in a scene (the
   smallest, if scenes overlap), the scene is not paused, the new box lies
   inside that scene's box (half a unit of slack) and the straight segment
   between the two centres touches **no wall** of any scene it passes over —
   every wall of whatever kind (`sight+light`, `sight`, `light`, `move`, a
   kind this build does not know), seen or not; a door blocks while it is
   shut as the table keeps it (`table_doors`, item 7), else as its file
   starts it. Touching a wall's end counts (the joints leave no gap); the
   start point does not, so a token the game master left on a wall's line
   can step off it. A refusal is one of two words, `blocked: the token cannot
   go there` or `paused: the game master paused the scene` — no place, no
   wall id. **Tokens never block tokens**: the judge is not told of tokens.
   A move to where the token already is is no move. Every write path of the
   table, with its canary (`tests_board_moves.rs` against a real server,
   `board_moves_tests.rs` pure, `crates/verso-core/tests/board_move.rs`):

   | Write path | As built | Canary |
   |---|---|---|
   | The room: a drop, a key press | `board_sight::check_with` reads a put as a move (`board_moves::token_move`: only `x`/`y` and Excalidraw's versions changed, the keys she was never served laid back, the older entries it outranks taken away with it), asks `MoveToken` of the token's note, then `judge_move`; anything else of a token stays *"a token is the game master's"* | one cell taken; through the wall and the shut door *blocked*; the door opened by the game master, taken; out of the scene, a token outside any scene *blocked*; another's note's token, more than the place: refused |
   | The file a player's window made of its shadow (`collab_canvas`, the game master away) | `lay_over_with` judges each token whose place the file changed **from the place the room last accepted** (`file_move`); refused, the disk's place; `changes_inside_but` lets only judged moves through | a place the room never accepted (back through a shut door) not written; the place the room accepted written |
   | A window that only sees the board | its room edits pass `reader_may` only when every change is a token's place (no seeding, no removal but the outranked entries, no fact but its count of edits) and are then judged as above; taken, the move is put into the room **at a version above the room's** (her shadow counts versions of its own, item 6's `renumber`) and removes nothing of the room's (`outrank`); its file is the disk's with the tokens' places laid on, judged (`lay_moves`) | her token moved and the room's winner though the game master's hidden edits ran the room's versions ahead; another's refused; her move with a scene's change refused whole; her file changes nothing but her token's place |
   | An offline device's queued move | the room's path, judged when it arrives, against the doors and pause of that moment | a move made with the door shut and sent once it was opened: taken; the other way: *blocked* |
   | `write_text`, `write_board`, a device's `sync_put` of a board, `history_restore` by a player | refused whole, as before T10 (ADR 0113 H: a board is never written whole by a player), so no place reaches the file unjudged | each answers an error |
   | A player's `verso mcp` | it writes the device's folder, which reaches the server only as `sync_put` (refused) | — (the row above) |
   | A conflict copy | not a move (a new file, the game master's) | — |

   **Who moves** (`Action::MoveToken`, 0113 section B amended): asked of the
   token's **note**, it is the note's *Edits* with a credential that writes;
   a capped device (a phone paired as a reader, a read token) and a visitor
   move nothing. Only a table player's shadow is judged so: a share's window
   at no table moves no token (item 22). The game master and a
   co-game-master are in the board's whole room and are not judged. The
   connection lets a table player who only sees the board send
   `collab_update` and `collab_canvas` (`rpc_collab.rs`); her room refuses
   all but her moves.

   **The window** (`board/tokenMove.ts` pure, `board/useMoves.ts`,
   `board/moveStrings.ts`, `boardRoom.ts` `moveToken`): in the play view a
   token the viewer moves is a button (Tab, *Move …*), the arrows or
   `W A S D` move it one cell, a drag drops it snapped as T4 snaps it, Esc
   gives the keys back to the map; on the board the same keys move a token
   while exactly one is selected and no text field has the focus
   (Excalidraw's own nudge is not used for it). A key press is one cell;
   presses go **one at a time** (the next waits for the room's answer) and a
   refusal drops those waiting (at most eight wait). A player's drag of a
   token on the board is **held until the drop** (the room is sent only the
   drop; no drag is relayed), and the play view's drag is the window's own.
   A refusal comes back with the room's words and is said politely (*Blocked:
   the token cannot go there.*); the token returns to the room's place. The
   play view shows a moved token where it went at once, before the board's
   elements (drawn a moment later) have it there. End-to-end:
   `e2e/board-token-moves.spec.mjs` (the harness, desktop and 390 × 844, a
   refusal played by the harness's room as a player's shadow) and
   `e2e-server/board-token-moves.spec.mjs` (a game master and a player who
   only sees the board, against a real server).

   **Measured (2026-11-17, a Mac, release builds).** The judge at the
   scene's bound of **4,000 walls** (`board_move.rs`,
   `measured_judge_at_four_thousand_walls`): **a one-cell move 4.2 µs** (a
   bounded scan: every wall's box rejected before the exact test, nothing
   allocated), a long drop refused at the first wall 55 ns; reading the
   scene's 4,000 walls into the judge 0.37 ms, parsing the scene's 208 KB of
   JSON 1.35 ms. The room's whole check of one move, 4,000 walls and 300
   other cards (`board_moves_tests.rs`, `measured_move_at_four_thousand_walls`):
   **5.7 ms**, of which reading the scene's walls from its entry (the 208 KB
   parsed) is **1.4 ms** and the judge 4 µs; the rest (about 4.3 ms) is
   what every player's edit taken already costs, before T10 too: the room's
   entries read and the projection compared after the edit (`see`). So the
   walls' scan is not the cost; reading the scene's JSON is, and only an
   edit that moves a token reads it. A spatial index (a grid of buckets) would bring the scan from
   4 µs to well under one, and is not built: it would have to be built per
   move or cached per scene version, for a saving of microseconds against a
   millisecond. Not measured: VM 107 and the phone (manual checks).

   **Chosen in the code**, `[PROPOSED]` details his to change: (1) a token
   moves only while its centre is in a scene; outside every scene a token
   stays the game master's (item 4's (6)); (2) its new box must lie inside
   the scene's box (not only its centre); (3) on a hex grid the arrows and
   `W A S D` go to the neighbour nearest the key's direction, and of two as
   near the one clockwise (Shift: the other), `Q E Z C` the slanted ones;
   on a square grid `Q E Z C` do nothing (item 16 named the keys as
   `[PROPOSED]`) *(replaced 2026-11-21: Shift picks no neighbour and C is
   the sheet; two direction keys pressed together reach a slanted one,
   Q E Z kept — ADR 0124, the hex chords, DECIDED by the maintainer)*; (4) a player who only sees the board moves her token in the
   play view (the board is in Excalidraw's view mode for her: nothing is
   selected there); (5) a room no window drew in yet (the game master has
   not opened the board) holds no token to move: her move is refused until
   one does (**accepted by the maintainer 2026-11-17**: *"ta ok assim"*, the game master opens the board in play anyway); (6) the pause is checked in the window too, so a player's move
   in a paused scene is said at once and not sent; (7) a co-game-master is
   not refused by the pause (the decided text says *the game master moves
   anything* and that she *moves any token*; **DECIDED 2026-11-17: the pause does not stop her**, the maintainer: *"sim"*, so she helps run the scene); (8) on the board the game master's arrow keys also move a
   selected token by a cell rather than Excalidraw's pixel nudge.

   **As built (T10b, 2026-11-17): players' annotations inside a scene**
   (Status 17, decided by the maintainer 2026-11-17, *"sim"*). The rule of
   this item now reads: **inside a scene a non-game-master writes only the
   position of their own tokens, and — while the game master lets players
   annotate there — what they added**. `crates/verso-server/src/board_annotate.rs`
   (pure), called by `board_sight::check_with` where T1's refusal stood:

   - **What a player may add** inside a scene: a drawn stroke, shape or
     text (`freedraw`, `rectangle`, `ellipse`, `diamond`, `arrow`, `line`,
     `text`), a text card, and a card of a note (a `.md` file). Anything
     else put there — a picture's card, a link, an embed, a group, an edge,
     a pin, a map, a token, a scene — is refused *not an annotation*. A card
     of a note she does not see is refused as anywhere on the board.
   - **The author** is the account id, **stamped by the server from the
     session** on what the room's check took as hers (`stamp_puts`, after
     `lay_back_puts`; the check records the ids it took, so the stamp reads
     nothing of the room): `verso.by` of a card's node, `customData.verso.by`
     of a drawn element (`canvas_keys::AUTHOR`). It is classed **never
     served** (in no list of `canvas_keys`, so every cut leaves it out): a
     player is told neither whose an annotation is nor that one is hers;
     the game master and a co-game-master, served the board whole, read it
     (and so does a folder's editor outside a table, served the folder
     whole, as today). A window that writes it is refused (*a key of the
     board only the game master writes*), and her honest edit has it laid
     back from the room.
   - **Who changes it**: what lies in a scene (any of its entries in the
     room) is changed or deleted only by the account its latest entry names
     as author; the game master's items (no author) and another player's
     are refused with **one** answer, *not yours: inside a scene a player
     changes only what she added* — never whose. An element of hers brought
     into a scene from outside is hers there (she could change it outside
     already, K.6). The game master and a co-game-master are in the board's
     whole room and are not judged.
   - **The pause** (item 20) is said first, as for a move; **the switch**
     `verso.scene.annotate` (one of the scene's public keys,
     `canvas_scene::PUBLIC_SCENE_KEYS`; absent is on, `"off"` is off, any
     other value off and not served) off answers T10's words, *inside a
     scene only the game master changes anything*, her own annotation
     included. `"off"` and not `false`: the projection takes a `false` for
     an absent key (Excalidraw's `locked: false`), so a player's window
     would never have been told the switch went off (found by the canary).
   - **Who annotates** (*Chosen in the code*, `[PROPOSED]`, his to change):
     a **table player who edits the board** (a shadow that edits). A player
     who only *sees* it annotates nothing — her board is in Excalidraw's
     view mode, and T10 gave her `MoveToken` alone, through the play view;
     annotating is an edit of the board, which *Sees* does not grant. A
     share's editor (no table) annotates nothing, as item 22's table says.

   | Write path | As built | Canary (`tests_board_annotations.rs` against a real server; `board_annotate_tests.rs` pure) |
   |---|---|---|
   | The room: a put or a deletion inside a scene | `check_with` → `board_annotate::judge` (the pause first), then the rest of the check as anywhere; taken puts stamped | her stroke and her note's card taken, the game master holding her account as author; another's stroke changed or deleted, the map moved: *not yours*; a picture's card: *not an annotation*; her own forged author: refused; paused: *paused*; the switch off: T10's words, her own stroke too; on again: taken |
   | The file a player's window made (`collab_canvas`, the game master away) | `lay_over_with` → `file_annotations`: for each card or drawn element the file changed inside a scene whose room entry has an author, **the room's version** (with its author) — or none, when the room's is deleted — never the window's; `changes_inside_but` refuses anything else | her and Bia's strokes written with their authors; Bia's stroke as the room took it, though Ana's file moved it; the map moved in her file: the file refused |
   | A window that only sees the board | `reader_may` (only token moves) and `lay_moves` (only tokens' places), as in T10 | her stroke: *you only see this board*; her file with a stroke: nothing written |
   | An offline device's queued edit | the room's path, judged at arrival | a stroke made before the pause and sent during it: *paused*; made while the switch was off, sent once on: taken |
   | `write_text`, `write_board`, `sync_put`, `history_restore` by a player | refused whole (0113 H) | each answers an error |
   | A player's `verso mcp` | reaches the server only as `sync_put` (refused) | — |

   **A note's card is served each viewer only if she reads the note** —
   checked, not built: the room's projection (`board_sight::see` with the
   viewer's lock), a read-only shadow's and `read_text`'s already serve a
   card of a note hidden from the viewer as the locked card (*the words
   every veiled card has*: same id, place and size, never the path, the
   name or the text). Canary (`a_card_is_served_each_viewer_only_if_she_reads_its_note_on_every_read_path`):
   Ana lays a card of a note only she reads; Bia, editing and then only
   seeing the board, is never told its name or text, by the room, by her
   read-only shadow or by `read_text`; Ana reads the note on the card but
   not her own author. Not new and left as is: a text card's own words (a
   `[[link]]` typed in it) are shown whole to who edits the board, as
   anywhere (ADR 0087 item 5).

   **The window** (`board/annotations.ts` pure, `board/annotateStrings.ts`,
   `sceneDialog.tsx`, `sceneLayer.tsx`): the scene's dialog (**Scene and
   grid…**) shows who runs the scene (the game master, a co-game-master; the
   folder's owner outside a table) **Players may annotate here** (a checkbox,
   on by default, its hint read as its description; applied with the grid)
   and **Clear the players' annotations**, which counts the scene's elements
   with an author (and the text bound to one), asks first in the dialog
   (*Delete the players' N annotations from this scene?* — Keep / Delete),
   deletes only those in one step of the history, and says how many went;
   with none it is greyed and says so. A refused change inside a scene is
   said politely in the tab's status: *Inside the scene you change only what
   you put there yourself.*, *Inside the scene players put only drawings,
   text and note cards.*, *Inside this scene only the game master changes
   anything now.* End-to-end: `e2e/board-annotations.spec.mjs` (the
   harness, desktop and 390 × 844) and `e2e-server/board-annotations.spec.mjs`
   (a game master and a player who edits the board against a real server:
   Excalidraw's own rectangle tool, his card refused, the pause, the switch,
   the clearing).

   **Measured (2026-11-17, a Mac, release builds;
   `board_annotate_tests.rs`, `measured_annotation_at_four_thousand_walls`).**
   A scene of **4,000 walls**, 300 cards outside it and 500 players'
   strokes inside it: the room's whole check of a 60-point stroke **12.0
   ms**, against **11.7 ms** for the same check of a stroke outside every
   scene (what every player's edit costs, before T10b too: the room's
   entries read and the projection compared); of it **the annotation's
   judge 58 µs** and **the stamp 12 µs**. The first build re-read the
   scenes for the stamp and parsed the scene's 208 KB entry for the switch
   (2 ms and 1.4 ms more); the built one stamps the ids the check already
   took and parses the scene only when one of its entries says `annotate`.
   **Message size**: a player is sent nothing more (the author is cut); the
   game master's update of a stroke carries the author, **+40 bytes** for a
   7-character id and +49 for the server's 16-character ids (574 → 614
   bytes for a 60-point stroke). Not measured: VM 107 and the phone (manual
   checks).

   **Guards seen failing** (each turned off once, the tests then failing):
   the stamp (four tests), the author check (three), the switch (two), the
   kinds (two), the file taking the window's version instead of the room's
   (two), the pause for annotations (three); the window's author reading
   (`test/annotations.test.mjs`).

   **Chosen in the code**, `[PROPOSED]` details his to change: (1) who
   annotates: a table player who edits the board, not one who only sees it
   (above); (2) the author is served to nobody but those served the board
   whole — a player's window does not know which annotations are hers and
   learns it only by a refusal (the lightest: nothing new is revealed); (3)
   the kinds: no picture's card or image (a picture dropped in a scene
   would read as a map), no link or embed, no edge between cards; (4) an
   arrow bound to an element not hers changes that element too (Excalidraw
   writes the binding on both) and is refused whole — the lesson says to
   hold Ctrl (⌘) while drawing it, which Excalidraw takes as "do not bind";
   (5) an element of hers brought into a scene from outside becomes hers
   there; (6) the switch off refuses her own annotations too (*"off = T10's
   refusal"*), they stay on the map; (7) the switch's value is `"off"`, not
   `false` (above); (8) the clearing is in the scene's dialog only (no
   toolbar button), and on a phone where that dialog is; (9) the window
   does not check the pause or the switch before sending a stroke (T10's
   moves do, chosen (6)): a stroke begun while paused is refused at its
   first frame and taken back, and what she drew during that round trip is
   sent again once the room's state is in, judged then — taken if the game
   master went on meanwhile (seen in the server's end-to-end test, which
   waits for her board to settle).

   **As built (T10b, the refusal's reason, 2026-11-18).** A player's
   annotation that lies, even in part, under the fog or outside her sight
   was refused with the room's generic words. `board_sight::check_with` now
   gives the reason `OUTSIDE_SIGHT` ("outside your sight") for an element of
   hers that only the fog or her sight hides, and her window says (pt-BR /
   EN) *"Você só pode desenhar onde enxerga: o que saía da sua visão foi
   descartado."* / *"You can only draw where you can see: what reached
   outside your sight was dropped."* (`board/annotateStrings.ts`). The words
   name no position and no element, and nothing of what lies there: they say
   only what her view already shows her. Every other refusal keeps its
   words. Tests: `board_annotate_tests.rs` (fog over half the scene: a
   stroke inside, one in the fog, one reaching into it), `tests_board_fog.rs`
   (the real server's reason), `test/annotations.test.mjs`,
   `e2e/board-annotations.spec.mjs`.

   **As built (T10c, 2026-11-17): a player who only sees the board
   annotates, and the players' annotations are free among them** (Status
   17's two answers of 2026-11-17: *"aceito sua recomendação"*, and *"os
   desenhos pode deixar liberado, é um saco só o dono conseguir ajustar"*).
   The rule of this item now reads: **inside a scene a non-game-master
   writes only the position of their own tokens, and — while the game
   master lets players annotate there — the players' annotations**. This
   replaces T10b's *Chosen in the code* (1) (a player who only sees does not
   annotate) and its "only the author changes it".

   - **Free among the players** (`board_annotate::judge`): what lies in a
     scene is changed, moved or deleted by any table player when its latest
     entry has an author (a player's annotation); the game master's items
     (no author), the map, the scene (its walls) and tokens (beyond T10's
     own-token move) are refused with one answer, `NOT_PLAYERS`, *not the
     players': inside a scene players change only what players added* —
     said in the window *Inside the scene players change only what players
     put there.* (the refusal tells only what the rule already says: inside
     a scene what is not the players' is the game master's). The pause is
     said first, the switch second, as in T10b. **The stamp stays** and is
     still never served to a player: it now tells a player's annotation from
     the game master's item, not who may change it; a changed annotation
     keeps the author who added it (laid back from the room, never
     re-stamped). **No marker is served**: a player's window does not need
     to know which items are the players' — it learns it by a refusal, as
     T10b's *Chosen* (2) — so nothing new, not even a boolean, reaches her.
   - **A player who only sees the board** annotates through her read-only
     shadow. `board_moves::reader_edit` (was `only_moves`, `reader_may`'s
     test) lets through only an edit each put of which is a token's move or
     **a put lying in a scene of an element new to the room or whose latest
     entry lies in a scene** (`board_annotate::reader_annotates`); nothing
     outside every scene becomes writable for her (an element brought in
     from outside, or taken out, or drawn outside: *you only see this
     board*). Then the room's one check judges it as anyone's (the pause,
     the switch, `NOT_PLAYERS`, `NOT_AN_ANNOTATION`, the card of a note she
     does not see, a key she is not served), and her taken puts are stamped
     (a new one with her account), laid back, and put into the room
     **above the room's versions** with nothing of the room's removed
     (T10's `outrank`).
   - **Her shadow is a projection — what she writes carries nothing
     hidden, and removes nothing hidden.** Every key she is not served is
     laid back from the room (`lay_back_puts`, as for every player); an
     element she is not served (a hidden drawing, a locked card) is refused
     before anything (`unseen`); a group holding one is refused by the
     net. New in T10c: **a text card is served her cut** (`read_cards`: a
     secret block, a link to a note hidden from her), so her put of it would
     write the cut words over the whole: `collab_players_read::reader_texts`
     lays the room's words back when her words are the ones she was told
     (she moved, resized, recoloured it) and refuses a change of them with
     `HELD_WORDS`, *a text card holds words you are not shown: you move it,
     its words stay* (the window: *This card holds words you are not shown:
     you move it, its words stay.*). A card whose words she was shown whole
     is hers to change.
   - **Her file** (`collab_canvas`, the game master away): `lay_moves` now
     also lays the annotations her file changed inside a scene **as the room
     has them** (`board_annotate::lay_annotations`, the T10b
     `file_annotations` split into finding and laying), on the disk's file;
     nothing else of hers is taken.
   - **The window** (`board/annotations.ts` `openScenes`, `readerSends`,
     `readerAnnotating`; `boardRoom.ts`; `board/view.tsx`): while a scene of
     the board lets players annotate, the board of a table player who only
     sees it leaves Excalidraw's view mode (the rest of the board's tools —
     the insert menu, the scene's, tokens' and hidden items' controls —
     stays a reader's); her window sends only a person's edit, and of it
     only an annotation's kind lying in such a scene as the room's version
     lay, or a token's move; what else her board changed takes the room's
     version again, and a new element outside goes from her board at once,
     said *You only see this board: outside a scene where players may
     annotate, you change nothing.* (no round trip; the room would refuse
     it the same). The switch off, her board is in view mode again.

   | Write path | As built (T10c) | Canary (`tests_board_annotations_free.rs`, `tests_board_annotations.rs` against a real server; `board_annotate_tests.rs`, `board_moves_tests.rs` pure) |
   |---|---|---|
   | The room, by one who only sees the board | `reader_edit`, then `check_with` → `judge`; stamped, laid back, outranked | her stroke and her note's card taken, the game master holding her as author; Ana's stroke moved and deleted by her (Ana's still); the map, his drawing, the scene's walls, a token, a picture's card refused; a stroke outside, his drawing brought in, an annotation taken out: *you only see this board*; paused: *paused*; the switch off: T10's words, her own too; on again: taken |
   | The room, by one who edits | `judge`: any player's annotation | Bia moves and deletes Ana's (Ana's still); his drawing changed or deleted: `NOT_PLAYERS`, by each; paused: *paused* |
   | A text card cut for her | `reader_texts` | moved: the room keeps the words whole (the secret block, never sent to her); its words changed: `HELD_WORDS` |
   | Her file (`collab_canvas`, the game master away) | `lay_moves` → `lay_annotations` | her stroke written with her author; one the room never took not written |
   | An offline device's queued edit, `write_text`, `write_board`, `sync_put`, `history_restore`, `verso mcp` | as T10b | as T10b |

   **Measured (2026-11-17, a Mac, release builds;
   `measured_annotation_at_four_thousand_walls`).** The same scene of 4,000
   walls, 300 cards and 500 players' strokes: the room's whole check of a
   60-point stroke **10.4 ms** (a stroke outside every scene 10.3 ms), of
   it the judge 51 µs and the stamp 10 µs; **one who only sees the board
   pays her edit's shape first, 1.1 ms** (the scene's 208 KB entry read for
   its box). Measured first at 12.3 ms and 2.1 ms: reading the scenes parsed
   **every** entry of the room, the check's own reading too; now an entry
   that does not say `"scene"` is not parsed (`board_scene::scenes_of_room`),
   which every player's edit gains, T10b's 12.0 ms included. Not measured:
   VM 107 and the phone (manual checks).

   **Guards seen failing** (each turned off once, the tests then failing):
   the player's-annotation check (`judge` taking anything inside: five
   tests), the reader's put lying in a scene (two), the element lying in a
   scene before (one: brought in), the text card's words laid back (one),
   her file's annotations (one); in the window, `readerSends`' room version
   and its kinds (`test/annotations.test.mjs`, one each).

   **Chosen in the code**, `[PROPOSED]` details his to change: (1) one who
   only sees the board changes a player's annotation only while it lies in
   a scene, and never takes it out (outside a scene she changes nothing);
   (2) a text card she was served cut moves and keeps its words, its words
   are hers only when she was shown them whole; (3) her board leaves view
   mode only while some scene of it lets players annotate, and then
   Excalidraw's own tools are hers (the insert menu stays a reader's: no
   text card or note card from the menu; a drawn text and Excalidraw's
   shapes do); (4) what she draws outside such a scene is taken off her
   board in the window, with the room's words, without a round trip; (5)
   her edits go only on a person's action — what her board changes by
   itself (a text laid out again) is never sent from a reader's window; (6)
   the author is still served to nobody but those served the board whole,
   and no "is a player's" marker is served (above); (7) the refusal of a
   game master's item reads *not the players'* (the old *not yours* still
   read by the window, for a server of T10b).

   `[DECIDED 2026-11-18]` **The game master's own moves in Jogar are judged
   by the walls** (the maintainer's report of 2026-11-18). In Jogar the game
   master's key moves and plain drags are judged by the walls like a
   player's (doors as played, the scene's bounds), refused with the same
   notice; holding Alt/⌥ while dragging, or the switch *Mover livre* (the
   token's ⋯ in Jogar, this window's), lets him pass walls. On the board
   (Preparar) his Excalidraw drags stay free. Players are unchanged: the
   server judges every move of theirs. *As built*: `board/moveJudge.ts`
   mirrors `judge_move` (27 µs a move); it applies to a co-game-master, solo
   play and a folder with no table.

6. **Readers follow the board live.** `[DECIDED 2026-11-15] Q8` — **(a)**
   (the maintainer: *"A"*): table players who only *see* a board join a
   **read-only shadow** of its room (0113 H's shadow, every edit refused but
   `MoveToken` of their own token, Q3), so tokens do not jump only on save.
   **This amends two accepted sentences, as decided**: 0090's revision of
   2026-10-15, pick 2 (*"a reader is refused a board's room and follows the
   saved file"*), and 0113 H (*"A player who only sees a board is served the
   projection, as today"*), for table players. Share readers (0081, 0087)
   keep the saved file, as today; the fog of item 8 applies to them all the
   same. **A contradiction recorded, not resolved** (N-I7): a share's
   **editor** has been live in a shadow since V.49 (`c36fa5e4`, built the
   same day as his answer), which Q8's *"share readers keep the saved file"*
   does not name; inside a scene that account follows the roles table
   (item 22).
   - **Measuring first** (N-I6): T2 opens with a measurement — six shadows
     of a large board on VM 107 (1 core, 1 GB), and the phone joining one —
     since T2 gives a shadow to every player of a table on every open board,
     where today only players who edit have one.
   - **Preparing in front of live readers** (N-I6): a reader used to follow
     the saved file; now they follow each stroke, so a pin, a drawn element
     or a token placed and *then* marked secret is on every player's screen
     in between (not a new path — players who edit see it today — but a
     wider audience). `[DECIDED 2026-11-16]` (the maintainer, answering the
     open question with T2 built): **a toggle, "New items hidden"**, for the
     game master — off by default, per person and per window, never written
     to the file, remembered per board on the device, its state always
     visible in the toolbar — and while it is on what he places (a drawn
     element, a card, a pin, what he pastes or drops) is `secret` from birth
     until he shows it (T5, "As built" below).
   - **As built (T2, 2026-11-15).** `rpc_collab.rs` sends a table player
     whose right on a board is *Sees* to `collab_players::join_shadow` with a
     read-only seat; the join answers `read_only: true` and the window
     (`boardRoom.ts`, already a reader's: no seeding, no sending, Excalidraw's
     view mode) follows the room, its status saying *reading only* on the
     web too (`textLive.ts`). The shadow is 0113 H's, keyed apart from one
     the same account edits in (a capped device of an editor never shares
     it), and made by the same `board_sight::see` on the join and on every
     change; on top of it, for one who only reads
     (`collab_players_read.rs`): **a text card's text as their read of the
     file serves it** — the note's projection (no secret block, ADR 0087
     item 5: only whoever edits sees them) and the veil's links
     (`campaign_serve::reader_card_text`, what `veil_board` does to the
     file); **the board they draw from** is the room's base as `read_text`
     serves them a board; and **an equal projection sends nothing** (item 1,
     N-I5): one entry per element, at a version of the shadow's own that
     moves only when what they are shown of it moves (`renumber`; the
     nonce made of the shown substance), and a revision that is a hash of
     the file as they are shown it — so an edit of a secret block, of a
     hidden note's card, of a secret pin, and the save of it, reach them as
     no message at all. Every edit is refused twice: by the connection
     (*typing* needs *Edit*) and by the room (`READS_ONLY`, in
     `collab_players::update` and `canvas`); **the seam for T10** is
     `reader_may` in `collab_players_read.rs`, where an own token's
     `MoveToken` is let through (built in T10, item 5's "As built (T10)"). A rule change re-judges
     the windows (`collab_readers::veil_changed`): given *Edits*, the window
     is closed and joins a shadow it edits; taken back to *Sees*, a
     read-only one. Unchanged, as Q8 said and the second reading asked
     (N-I7): **a share's reader** and **a read link** follow the saved file
     (refused the room, `rpc_collab.rs`; `make` refuses a read-only seat
     with no veil); **a share's editor** stays live in its V.49 shadow
     (`c36fa5e4`); **a capped device** (0117) counts as its capped role — a
     table player's phone capped to reading, whose account edits the board,
     joins the read-only shadow; the game master's capped phone and
     read-only credential are in the whole room, read-only, as before. Not changed and noted: a roll made on a board
     is told to every window in its room and to the table's log, as before
     T2. Tests (`tests_board_readers.rs`, each failing before: the join was
     refused): live moves of what she sees and none of what she does not
     (pin, secret drawn element, secret block, a link to a hidden folder,
     the game master's selection cut); every edit refused — `collab_update`
     (a move, a shape, seeding), `collab_canvas`, `collab_save`,
     `collab_resolve`, `write_text`, the same as binary frames, `sync_put`,
     and the room's own functions called past the connection — then
     `tests_board_leaks::sweep` over every command with the reader's
     canaries; ten hidden edits and their save send her nothing, and a
     later visible move arrives at her version 2 (fails without
     `renumber`); *Sees* → *Edits* → *Sees* moves her between the shadows; a
     board nobody drew in yet is followed from the file as she reads it; thirty strokes sent fast reach her whole in at most one message per 250 ms.
     Changed tests: `tests_board_walls.rs` and `tests_board_players.rs`
     (a reader joins read-only now), `e2e-server/board-players.spec.mjs`
     (Bruno follows live and cannot draw).
   - **Measured (T2, N-I6), and the bound it set.** By the hand-run
     `tests_board_readers::measure_read_only_shadows` (release build, an
     M-series Mac; **not yet on VM 107**: that needs a Linux build of this
     branch, a heavy job left to the round's coordinator): three boards of
     600 elements (300 cards, 300 strokes of 40 points; 249 KB of elements),
     two players who only see them, so **six read-only shadows**. Memory:
     **8.9 MB for the six, 1.5 MB each** (about six times the board: the
     shadow's document and its copies `now`, `told`, `sight`), a floor of
     the heap. Join: **24 ms** on average, 31 ms the slowest. The game
     master's stroke: **4 µs with no reader**, **37 ms with two readers on
     its board** before the bound — the cost is the whole board judged per
     shadow on every change (`board_sight::see`, about 18 ms per shadow
     here, the same for a player who edits, unchanged by T2), so a game
     master drawing stroke by stroke would have kept the 1-core server busy.
     **The bound, chosen in the code**: a room's read-only shadows follow it
     **at most every 250 ms** (`READERS_EVERY`, `read::Pace`), the last
     change always delivered by a task of its own; players who edit are
     still told at once (their edits are judged against what they were
     told). With it: **0.37 ms per stroke** for 200 strokes sent as fast as
     possible, and one reader heard **11 updates (178 KB)** for those and 40
     more drawn one every 50 ms over 2.4 s. On the 1-core VM the per-shadow
     judging is expected several times slower; to measure there, with the
     phone joining, before T4 makes boards heavier. Making `see` incremental
     (judge only the changed entries, share the parse across shadows) is
     the way to go further, for editors too; not done.
   - **As built (T5, 2026-11-16).** What the server and the core already
     held (a drawn element with `customData.verso.secret` reaches no
     player, even in the first update; shown and hidden again), is now
     tested as such (`tests_board_hidden.rs`, the core's and `board_sight`'s
     projection tests); the window side is `app/ui/src/board/hidden.ts` (the
     pure parts), `hiddenLayer.tsx` and `hiddenStrings.ts`. **Hiding**: the
     toolbar's "Hidden from players" button (pressed while the whole
     selection is hidden; a single card keeps the lock button it had) and
     an item at the end of the right-click menu, "Hide from players" / "Show
     to players" (checked while hidden), write or take off the flag as one
     step of the history: `customData.verso.secret` on a drawn element,
     `verso.secret` of its canvas data on a card, a pin or an edge (the
     place the core reads for each). A hidden drawn element is shown to the
     game master with a dashed outline and a lock at its corner and an
     accessible name ("Hidden from players: drawing"), never by colour
     alone. The rule of who may is the secret card's (the board writable,
     `host.secret` present): no new right. **The mode**: "New items
     hidden" (a lock with a plus), a toggle button with `aria-pressed` and
     the pressed look, in the toolbar while on and, on a phone, the ⋯
     sheet's Board verb (the canvas keeps its button only while the mode is
     on, so its state is never out of sight and its way back is one tap).
     **Born hidden in the same update**: every scene the window sends (the
     room's update, the file's save, the debounced flush) goes through one
     function that, for an id the window has never held (the file's, the
     room's and its own are all "held"), makes the copy it sends hidden
     *before* it is sent; the board's own element gets the flag in the next
     task, once nothing is being drawn (an element in progress is
     Excalidraw's, held by reference, and is not swapped under it). Shown
     again, an element is no longer held hidden (a redo does not hide it
     anew). A player's window never needs the mode: what comes from the room
     is never "born". **Show everything hidden**: a button (a verb of the
     sheet on a phone) that appears while anything is hidden, and asks first
     — "Show the players N hidden items?" — with the count, in a small
     dialog (Escape or Cancel: nothing changes; focus returns to the board).
     Tests: unit (`test/hidden.test.mjs`: the flag, the count, the mode —
     first appearance, every frame of a stroke, a redo, what the room
     brought in, a frame), `e2e/board-hidden.spec.mjs` (button, menu,
     keyboard, the mode and its memory, the writes that never carry a new
     drawing un-hidden, show-all and its confirmation, and 390 × 844),
     `e2e-server/board-hidden.spec.mjs` (a game master with the mode on
     draws and a player's window never holds the element at any moment;
     shown it appears; hidden again it goes). **Chosen in the code, for him
     to confirm**: (1) the mode is per board *per device* (the board's own
     view key), not per account; (2) it hides nothing a player's room sent
     in; (3) a scene's group (a frame) cannot be hidden by it or by the
     button; (4) bound text of a hidden shape is not flagged itself (the
     core hides it with its container); (5) "show everything" counts and
     shows only what Verso's own flag marks (the import's unmarked secret
     doors of 0.9.0-beta.2 and before are drawn with a lock but not
     counted); (6) the button for a single card stays the existing lock.

   - **As built (the polish round, 2026-11-19).** The maintainer read the
     lock of *Escondido dos jogadores* as "locked". Hidden from the players
     is now the eye struck through, as the token panel's *Esconder*, in every
     place that action had a lock: the selection's button, *Novos itens
     escondidos* (the eye with a plus) on the canvas and in a phone's ⋯
     sheet, the mark drawn on a hidden drawn element, and a single card's
     *Oculto dos leitores* with its badge (amending (6) above; 0090's secret
     card is the same act for a card). A lock stays only where it means
     locked: a door, a token's free movement. Every button of the board's
     top-right island also says its name (`ToolButton`, `board-tool-name`):
     beside the icon while the top row has room, folded to the icon before
     the island has to go to the footer (`useToolsBelow` measures both), and
     always the table bar's quick tip (`barTip.tsx`, 200 ms, at once on the
     keyboard's focus) in place of the browser's slow `title`; *Fazer uma
     cena* keeps its name even folded.

   **As built (the real-app test of 2026-11-21, I4).** The game master's
   two strokes inside a scene never reached a player who only sees the
   board while she had it open (one only after a reload). A read-only
   shadow tells each element at a version of its own that moves only when
   what she is shown of it moves (`collab_players_read::renumber`); an
   element hidden a moment (under the fog, out of sight, while he drew)
   was deleted on her board one version above what she was told
   (`boardRoom.ts` `pullNow`), and shown again *as it was* it came back at
   that same old version — below her deletion, which won: on her board it
   stayed deleted. Now an element not shown counts as gone in the shadow's
   versions, so that it comes back two versions on, above the deletion.
   *Canaries*, seen failing without it: `renumber_tests` (the version) and
   `tests_board_readers_scene.rs` (his strokes live in a fogged scene she
   annotated, covered and revealed again: back at a version above her
   deletion's). No contract change; deploy the server.

7. **Walls and doors.** `[PROPOSED]` Generalise 0120's `verso.walls` (format
   versioned) into `verso.scene.walls`, relative to the scene: segments drawn
   with a wall tool, joined at ends; per wall `blocks` (`sight+light`,
   `sight`, `light`, `move`); doors with `open`, `locked`, `secret`. Never
   served to a player (item 1). **Every wall blocks a player's token on a
   move, seen or not** (server check, pure geometry; Q14b). The editor is its
   own step (T8), before players move tokens.
   `[DECIDED 2026-11-17]` **A door's open and locked state is play state,
   kept in the server's database per table** (Status item 18 (b); the
   maintainer's rule: every algorithm the lightest and fastest, "The items"
   above), like the initiative list (item 12) and the explored area: a toggle
   is one small message (the scene, the wall, open, locked), the scene's node
   is not sent for it, and `open` and `locked` of the file's door are only
   how the door **starts** (the default for a door the table has no state
   for). The walls' geometry, each wall's `blocks`, a door's `secret` mark
   and the door's existence stay in `verso.scene.walls` in the scene's node,
   edited in preparation: while the game master draws or drags, the board
   sends the scene **only on release** (a click, a key, the end of a drag),
   never per pointer move. ~~Only the game master toggles (a co-game-master,
   built as T9c, the same); a player is never told a door's state,
   locked or not, and a secret door is in no answer.~~ **Replaced, DECIDED
   2026-11-22 by the maintainer** (relayed in the real-device test of that
   night): doors **appear to players** — a door icon where a door is in her
   sight, with its open or shut state; the game master sets each door
   **locked** or **openable**; a player opens or shuts an **unlocked** door
   by clicking or tapping its icon, the server judging it (the door in her
   sight and within reach of her token: the reach is `[PROPOSED]`, chosen
   in the code when built); a **locked** door tells her *Trancada* and stays
   shut; a **secret** door stays invisible to players until the game master
   reveals it. The walls themselves still never reach a player: only door
   icons and the open or shut state of the doors in her sight. The game
   master's change of a wall into a door reaches the players live. Not
   built yet (2026-11-22). Outside a table (a
   folder with no accounts) there is no server's table to keep the state, so
   it lives in the file's door as it would have.
   **Universal VTT import.** `[DECIDED 2026-11-15] Q11` — **yes** (the
   maintainer: *"Simmmm por favor! seria foda!"*), after the format's terms
   are checked (the format's source and terms are recorded here when
   checked, `[OPEN]` if none are published). `.dd2vtt`, `.uvtt`, `.df2vtt`
   are JSON exports of other products (Dungeondraft, DungeonFog, Dungeon
   Alchemist): the map picture is embedded as base64 (tens of megabytes) and
   is **written out as a picture file**, placed as a file card in a new
   scene (0063: a picture is never data in the board); walls and portals
   become walls and doors; **lights are dropped**, with a line telling the
   user, as offered — `[PROPOSED]` whether T13 (lighting, now planned) later
   imports them as light sources is that step's to say; the parse has a size
   bound (0083), and on a phone or the web the import runs where memory is
   small, so the bound is the phone's; the source file is kept beside the
   board as 0120 keeps Watabou's (or not: the same question 0120 answered
   - **As built (the triage of 2026-11-19, items 1 and 7).** The names
     beside the island's icons are withdrawn (the maintainer: *"barra de
     botões cagada"*). At his window (the top row's room 932 px, the island
     395 px folded, the names estimated at 530 px and really 941 px
     unfolded) the fold looped at every frame: the estimate fell about
     16 px short, nothing held the decision, and the island's own resize
     re-ran it, so the tools flickered and pushed Excalidraw's toolbar side
     to side on every scene map selected. The island is now icons only,
     each with the quick tip; *Fazer uma cena* keeps its name in the
     right-click menu and, in Excalidraw's phone layout, in the selection
     bar. `useToolsBelow`'s one decision left, top row or footer, is
     `board/toolsFold.ts`'s: measured widths, a 24 px margin to come back
     up, and at most one change for one key (the board's width, the
     toolbar's, the island's buttons), so its own echo is refused. Canaries:
     `test/toolsFold.test.mjs` (the triage's numbers; a layout answering
     each state with the other's width changes once) and e2e
     `board-scene-entry` (that geometry rebuilt in the harness and watched
     1.5 s: 83 changes on the old code in Chromium, none now; Chromium and
     WebKit).

   for Watabou). It is the first step to write secret-bearing walls in bulk,
   so it needs T0.
   **The import hides the picture first** (N-I8): the picture takes the
   access of where it is put (0113), so in a table's folder it would sync to
   every player's device before any fog exists. T9's import dialog (and
   0120's) offers *"players do not see this picture yet"*, set through the
   one model **before the file is written** — Q6b's own act, done while it
   still works. **On by default** (decided 2026-11-17, Status item 14). (The token
   maker's picture written beside a hidden note already fails closed: the
   picture is hidden and the public face shows initials; the dialog says so.)
   **Measuring the node's size first** (N-I10): walls live in the scene's
   node, one entry of the room; a wall edit, a door toggle or a fog stroke
   sends the whole node — up to 4,000 segments, hundreds of kilobytes — to
   the server and every device of the game master, and the server projects
   it again per shadow. **T8 and T9 open with that measurement** (a
   4,000-segment import; a door toggled; on VM 107 and the phone). If it
   fails, storage per wall group or outside the node is the alternative — a
   format question found in T8, before T11 builds on it.

   **Measured (T8, 2026-11-17; a Mac, `tests_board_scene_walls.rs`,
   `measured_walls_four_thousand_segments`, run with `--ignored
   --nocapture`).** A scene of 4,000 segments in the shape `walls.ts`
   writes (an id and a four-number line each, every tenth a door), the
   scene's group in a room with 300 other cards:

   | What | At 4,000 segments |
   |---|---|
   | The scene node's JSON (`customData.canvas`) | 209,335 bytes (about 52 per segment) |
   | The room's update for **one door toggled** (the whole element is one entry of the room, so the whole node travels) | 209,516 bytes; **279,356 bytes** as the `collab_update` frame (base64, no compression on the socket) |
   | The same toggle at 200 / 500 / 1,000 / 2,000 segments (by the per-segment size) | about 14 / 35 / 70 / 140 KB as a frame |
   | The server's projection of the room, **per player shadow**, on every update | 6.3 ms in a release build (30 ms in debug), 300 cards included |
   | What a player is told of the toggle | nothing (an equal projection sends nothing, N-I5); the scene they are served is 347 bytes |

   So a toggle costs one whole node to the server and to every other device
   of the game master, about 0.28 MB at the cap, and about 6 ms of server
   time for each player shadow, no byte of it to a player. A Watabou
   dungeon is a few hundred segments (tens of KB per toggle). Not measured:
   VM 107 and the phone (listed in `docs/reference/manual-checks.md`).
   **The cap's case is hundreds of KB per toggle, the figure that sent the
   format back to him**, and he chose (b) on 2026-11-17 (Status item 18).
   The alternatives, as he had them: (a) keep the node and lower
   `WALLS_MOST` (1,000 segments is about 70 KB a toggle); (b) a door's open
   and locked state is session state, like the initiative and the explored
   area (item 1, 0012): kept outside the file (the server's database, a tiny
   message per toggle), the geometry staying in the node, edited rarely and
   in preparation — **chosen**; (c) the walls in several entries of the room
   (one per room or per 250 segments, a toggle sending about 13 KB), which
   needs an element of the room that is not a node Obsidian shows. (b) moved
   `verso.scene.walls`' shape only in what a door's `open` and `locked`
   mean (a start, not the play); the cap stays 4,000 segments, because
   walls are edited rarely and the editor sends the scene on release only.

   **Measured again, after (T8 built, 2026-11-17; the same Mac, `tests_board_scene_walls.rs`,
   `measured_door_toggle_at_four_thousand_segments`, `--ignored --nocapture`, a
   debug build), the same 4,000-segment scene in a table's folder.** A door
   toggled is `table_doors_edit`:

   | What | Before (the node travels) | After (the table keeps it) |
   |---|---|---|
   | What the game master's window sends | 209,516 bytes of update | **149 bytes** (the request frame) |
   | The answer | — | **62 bytes** |
   | What the game master's other windows are sent | 279,356 bytes (`collab_update` frame) | **149 bytes** (the event, the change itself) |
   | A player's shadow is re-projected | 6.3 ms release (30 ms debug) per shadow per toggle | **never**: the room is not touched |
   | The round trip to the server and back | — | **0.43 ms** (mean of 200, debug) |
   | What a player is told | nothing | nothing (no event, no frame: `tests_table_doors.rs`) |

   About 1,400 times fewer bytes on the wire, no projection, no file
   write. Not measured: VM 107 and the phone (`docs/reference/manual-checks.md`).

   **As built (T8, 2026-11-17).** The game master's **Walls and doors**
   editor (`app/ui/src/board/walls.ts` the pure format and edits,
   `wallsLayer.tsx` the editor, `wallsDraw.ts` its drawing, `wallsStrings.ts`
   the words in both languages, `useWalls.tsx` its place on the board): draw
   walls (a chain of points, snapped to the grid's half cells, or whole units
   with no grid), place a door (two ends), select and move (a wall, or one of
   its ends), open and shut doors; for the picked wall its kind (`blocks`),
   door or wall, open, locked, secret, and delete. Every act has a keyboard
   form (arrows move a crosshair, Shift a whole cell, Enter acts, Alt with the
   arrows moves the picked wall, E the end, O/L/S/Delete) and a labelled
   button; on a phone it is a verb of the ⋯ sheet and the buttons are 44 px.
   Only the game master (the seat the window was told; outside a table,
   whoever may edit the board) has the button; a player has none. The walls
   are drawn on the grid's canvas, once a frame, only what is in view, and
   only while the editor is open. **A change is written once, when a click, a
   key or a drag ends** (a dragged wall is a ghost until release), and where
   it belongs (`walls.ts` `split`, a pure function with its tests): the walls'
   geometry, kinds and a door's `secret` mark to the scene's `verso.scene.walls`
   in the file; a door's open and locked state, at a table of a server, to the
   server (below), the file's door left exactly as it was. Outside a table
   the state is the file's door, as the item first said.

   The table's keeping, as the initiative list's (item 12): schema **28**,
   `table_doors` (folder, table root, board, scene, wall, open, locked), one
   row per door ever toggled, a door with no row as its file starts it; at
   most 20,000 rows per table; the paths follow a rename or a move and go
   with a deletion or the bin, and the rows go when the table is undone. Two
   commands through the contract (`crates/verso-contract/src/table_doors.rs`,
   `crates/verso-server/src/table_doors.rs`): `table_doors` (the board's kept
   doors) and `table_doors_edit` (`set` a door's open and locked, `forget` one,
   `reset` the board's), **both the game master's alone** (`ManageTable`): a
   player's read and change are refused, so no door's state, locked above all,
   is told to one, and a phone's paired window is refused too. The event
   `table-doors` carries the change itself to the game master's **other**
   windows only (a window's seat, not a list of who is a player; never the
   asker, never a share, never a player), so they show it as it comes without
   asking. The window side: `app/ui/src/play/doors.ts` (the host), the
   harness's `tableDoors.ts`, the commands' permissions in `build.rs` and
   `capabilities/default.json`. *Start like this* writes a door's current
   state to the file as its start and forgets the table's; *Doors as in the
   file* forgets every door of the board.

   **Generalising 0120's `verso.walls`** (the amendment to 0120 item 3 that
   this item records): a Watabou import now writes each scene's own
   `verso.scene.walls` (`app/ui/src/watabou/sceneWalls.ts`): a dungeon's
   lines and doors, a house's per floor, relative to the scene's corner, in
   the editor's format; a door's generator number read as before (a door, a
   portcullis and a special door shut, an arch or an opening open, a locked
   and a secret one marked, stairs left out; a house's door and entrance shut,
   a doorway and an opening open). The import's own record (the top-level
   `verso.walls`: the generator's numbers, the windows, the floors' boxes,
   the turned picture's matrix) is **kept as it was** and nothing reads it,
   so the existing tests and the import's metadata stand. An old board opens
   as it was and is **not rewritten**: its top-level `verso.walls` stays as
   read, and its scenes simply have no walls in the editor.

   **Canaries** (a visibility leak is BLOCKING), each seen failing with its
   check removed: `tests_board_scene_walls.rs`, **fifty wall edits and fifty
   door toggles by the game master send a player's shadow, and a player who
   only reads, no message at all**; **a player's wall put or door toggle in
   the room is refused**, at the room's check and in a real room (the check
   removed at its four layers: the edit goes through); `tests_table_doors.rs`,
   **a locked or secret door is in no answer a player gets** (the dashboard,
   the initiative list, the pins, the log, `read_text`, `read_file_text`,
   `sync_read`, `table_doors`; the wall ids are the canaries), only the game
   master reads or changes the doors (the check removed: a player reads a
   locked door), fifty toggles tell the game master's other window each and
   a player none (the event to every window: a player hears it), the board's
   file is not written, the rows follow a renamed board and go with a deleted
   one, and the table's bound. The window's `walls.test.mjs` shows a toggle
   never reaching the file (the split removed: the file takes the toggle),
   and `e2e/board-walls.spec.mjs` the same in the window against the harness
   (the file written at a table: the spec fails).

   **Chosen in the code**, `[PROPOSED]` details taken as proposed, his to
   change: (1) the read `table_doors` is refused to a player, not answered
   empty; (2) the hot path of a toggle reads no file of the folder (the board
   is judged by the table's veil and its extension), so a row for a board that
   does not exist is harmless and bounded; (3) opening a locked door unlocks
   it (the game master's own hand), and locking one shuts it; (4) the walls'
   cap stays 4,000 segments, since walls are edited rarely and sent on release
   only; (5) a scene whose `walls` is a later version or not an object is not
   offered to the editor and is never overwritten; (6) the editor's bar is at
   the foot of the board, at the top on a phone (whose own tools sit at the
   foot) — replaced by the redesign of 2026-11-17 below; (7) *Start like this* and *Doors as in the file* are mine, the way
   the file's start is edited at a table; (8) a window of a kind that is not a
   game master's (a co-game-master, built as T9c, is one) is not
   sent `table-doors` by default; (9) the windows of a table with no server
   have no table, so the harness and the host answer *no table* and the
   editor keeps the state in the file. `[OPEN]` (Status item 19): whether the
   editor offers, by an act of the user with a visible result, to bring an
   old board's top-level `verso.walls` into its scenes.

   **Redesigned 2026-11-17** (the maintainer's approved plan, `editBar.tsx`):
   the editor's box became a thin bar docked under the board's toolbar — its
   name, the four modes as one segmented control, a plain count, "⋯" (*Doors
   as in the file*) and *Done* — with a line under it that says what to do
   now and shows only the buttons that apply now, a picked wall's or door's
   own controls in a balloon beside it, and on a phone the same bar in the
   same order as a sheet at the foot; every key, gesture and write is as
   before.

   **Universal VTT: the source and the terms** (T9, 2026-11-17). The format
   is described on Arkenforge's page *Universal VTT files*
   (`arkenforge.com/universal-vtt-files/`): a JSON with `format`,
   `resolution` (`map_origin`, `map_size` in squares, `pixels_per_grid`),
   `line_of_sight` and `objects_line_of_sight` (lists of polylines),
   `portals` (`position`, `bounds`, `rotation`, `closed`, `freestanding`),
   `environment`, `lights` and `image` (base64, PNG or WebP). Roll20's help
   page says it was made by the maker of Wonderdraft and Dungeondraft and
   that `.dd2vtt`, `.df2vtt` and `.uvtt` are one format named after the tool
   that wrote them. **No licence, terms of use or permission to implement is
   published** on that page, and no repository of the specification was
   found (a search on 2026-11-17). `[OPEN]` for the maintainer: whether
   reading a format that is publicly described and has no stated terms is
   accepted. As built it is a reader only: written from the page's field
   list, **no code, no sample file and no text of any program copied**, the
   format never written back, and no third-party file in the repository (the
   tests make their own).

   **Measured (T9, 2026-11-17; a Mac, Node 24, `app/ui/test/uvtt.test.mjs`,
   "Measured: a large file", run with `--test-reporter=spec`).** A file of
   38.8 MB (a 29 MiB picture, 3,800 wall segments and 200 portals, the cap
   of 4,000):

   | What | At 38.8 MB, 4,000 walls |
   |---|---|
   | Reading it as built (the picture cut out of the text as a substring, only the rest parsed) | **4.7 ms, no memory taken beyond the file's own text** |
   | The same file with the whole text parsed (the fallback, for a picture with an escape in it) | about 20 ms, about 44 MB more |
   | Reading the file's text from disk | about 20 to 26 ms |
   | The segments after joining the straight pieces | 4,000, the same number the walls' editor holds |

   So the walls are not the cost; the picture is: 40 MB of text in the page,
   and the same base64 string sent through the contract to be written. The
   window holds the picture's base64 once and lets it go when the dialog
   closes. **The bound is a file of 40 MiB** (about a 30 MiB picture, under
   the 32 MiB that `MAX_IMAGE_BYTES` lets a window send of one file), refused
   **before** it is read, with the size and the limit in the message; and
   **4,000 wall segments**, the scene's own bound (Q19), refused with a message
   rather than cut, because a cut wall is a gap a player's token walks
   through. (Superseded `[DECIDED 2026-11-20]`: Q19 caps no walls; a file of
   more than 10,000 is imported whole, with the warning that it may be slow
   on a phone.) Not measured: the phone and VM 107 (`docs/reference/manual-checks.md`);
   a phone's WebView may hold less than Node does, which is why the bound is
   a number to lower if the phone says so.

   **As built (T9, 2026-11-17).** *Importar mapa Universal VTT…* (the
   palette, and a folder's *New* menu beside *Import Watabou map…*; `app/ui/src/uvtt/`:
   `read.ts` the pure reading, `board.ts` the board, `importUvtt.ts` the
   import with its commands passed in, `realOps.ts`, `dialog.ts`, `words.ts`
   both languages). One file, chosen or dropped on the dialog; the dialog
   says what it is (squares, pixels a square, walls, doors), that its lights
   are not imported, and what it will make, in which folder, before anything
   is written. It makes a folder named after the file with **the picture as
   a file** (`<name>.png` or `.webp`, the bytes as they came, never base64 in
   the board, 0063) and **a board**: one scene, a group the size of the
   picture, **its grid on the file's squares** (square, `pixels_per_grid`
   board units a cell, from the picture's corner) aligned on the picture as
   the scene's map card, and the sight lines and portals in the scene's own
   `verso.scene.walls` in the editor's format (a portal a door that starts
   shut or open as the file says). The picture's hash is kept in the scene's
   anchor as the Watabou import does.

   **Hidden first** (Status item 14, N-I8). For the game master at a table the
   dialog shows *Players do not see this picture yet*, **ticked**, and the
   import, **before it writes any file**, makes the new folder hidden from
   the table through the one access model (`access_set` on the folder, the
   whole table *does not see*): a new file takes its folder's access, so the
   picture is born hidden and no byte of it, no name of it, reaches a
   player's device, window or the file route until the game master shows the
   folder in *Access*. If the folder cannot be hidden, **nothing is written**
   (it fails closed, and the empty folder is left). Unticked, or outside a
   table, no access is asked. Canaries: `tests_import_hidden.rs` (the server's
   half: a picture put in a released folder without hiding it first reaches
   the player by the sync's state and log, its bytes, the listing and the
   route, the control; hidden first, by none of them nor by an event, until
   shown; seen failing with the hiding left out), `test/uvtt.test.mjs` (the
   order folder, hide, picture, board; a failure to hide writes nothing; seen
   failing with the call removed and with the failure ignored) and
   `e2e/uvtt-import.spec.mjs` (the same order in the window, the box
   unticked, a phone).

   **Chosen in the code**, `[PROPOSED]` details taken as proposed, his to
   change: (1) **the original file is not kept** beside the board (the picture
   is 3/4 of it, and a second copy of tens of megabytes is the heavier design;
   0120 keeps Watabou's exports because they are small and its note reads
   them); (2) the folder holds the picture and the board, no note; (3)
   hiding is **the folder's**, not the picture's file alone: an access set
   needs a path that exists, and a file's own set cannot come before the
   file, so the whole new folder, the board with it, starts hidden and the
   game master shows it once; (4) the box is offered to the game master at a
   table only (a player's import is not given a way to hide, since only the
   game master changes access, and T10 has not given players creation);
   (5) ~~more than 4,000 segments are refused~~ (none is, since 2026-11-20: a warning past 10,000), never cut; (6) lights are
   counted, dropped and said, as offered; (7) `objects_line_of_sight` is
   imported as walls of the usual kind (`sight+light`) like `line_of_sight`;
   the difference between an object's outline and a wall is for the move rule
   (T10) to make; (8) straight pieces of one polyline are joined and repeated
   points dropped, so a file's walls take fewer of the 4,000; (9) a portal is
   the door across its `bounds`, `closed` its starting state (the table's
   play state is the server's, item 7 above), never locked or secret; its
   `position`, `rotation` and `freestanding` are not read, and a portal
   with no two ends is left out and counted; (10) a point is read as `{x, y}`
   or `[x, y]`; (11) **`map_origin` is not applied** (the format's page does
   not say whether the walls' squares are counted from it); a non-zero one is
   said in the dialog so the game master checks the walls in the editor,
   `[OPEN]` until a real Dungeondraft export with one is seen; (12) the grid's
   unit is the language's usual (5 ft, 1.5 m), since the format has no unit;
   the picture's own pixel size is not read, the card is `map_size` times
   `pixels_per_grid`; (13) only PNG and WebP pictures are accepted, as the
   format says; (14) the folder's name is the file's, made fit, then "Name
   2"; the board is opened after the import.

   **As built (the walls outside the editor, 2026-11-17).** The game
   master's window (who may open the editor) draws the walls and doors
   outside it too (`wallsDraw.ts` `drawWallsSeen`: thin cyan walls, a door
   thicker in its state's colour, dotted or dashed as in the editor), with a
   round button on each door's middle (`doorButtons.tsx`: its state as an
   icon and as words — shut, open, locked, secret) that opens a shut door
   (a locked one is unlocked, as the editor's toggle) or shuts an open one,
   through the same write as the editor (the table's server at a table, the
   file elsewhere). On by default; *Paredes* on the scene's bar (a phone:
   *Mostrar paredes*) hides them in this window only, never written.
   Nothing a player is served changed. A wall is said by its kind, state
   and length in cells, never by coordinates.

8. **Manual fog.** `[PROPOSED]` tools: the game master covers and reveals
   with rectangle, polygon, brush and cells (room-from-walls once walls
   exist), "cover all", "reveal all"; half-transparent to the game master,
   solid to players, "view as a player" (0110 item 13). **Fog applies to
   every reader who is not the game master**: table players, share readers
   and editors, link readers (every role: item 22). **In a scene with
   vision** (item 10), **DECIDED 2026-11-18 by the maintainer, replacing 2026-11-17** (the maintainer: *"a névoa pintada vencer a visão não faz sentido"*): a reader is shown what is in sight now,
   what was explored, and what the painted fog leaves revealed — painted
   cover never hides what a token sees; it matters only where no token sees
   nor explored. A scene with vision he never painted is covered out of
   sight: a consequence of that rule (shown = in sight now, or explored, or
   what he painted revealed; unpainted, unexplored and out of sight =
   hidden), not a separate choice. In a scene without vision the painted
   fog works as before.
   `[DECIDED 2026-11-15] Q13` **what "under fog" means for an element** (B2)
   — **as recommended** (the maintainer: *"sua sugestão"*). The first
   draft's *"wholly under fog is Gone"* served whole everything only partly
   under fog (a corridor running into the dark, a card across the edge, an
   arrow pointing at a hidden room). Decided: an element of a scene is
   served to a player **only if it lies wholly outside the fog** (touching
   fog = Gone), tested on its shape, not its bounding box (a diagonal line's
   box is far larger than the line); an edge is Gone when either end is;
   exceptions: the map picture (item 9's rule), the player's own tokens
   (always Open to them, I3), and elements the game master marks "always
   shown". Two rules the option he accepted did not contain, the author's
   (N-I2): `[PROPOSED]` an element whose box crosses the scene's border
   belongs to the scene (fail closed); and `[PROPOSED]`, **his to confirm
   before T11**: a drawn dungeon (0120 is *Verso's own drawing*, not a
   picture) must be cut by room for fog to work on it, so fog on a drawn
   dungeon is not offered until its import writes one group per room — it
   withholds fog from the Watabou dungeons he built; the cost of lifting it
   (the author's estimate) is 0120's importer writing one group per room,
   S–M, in or before T11. **Reversed 2026-11-19 by the maintainer** (*"pq não
   posso transformar um quadro da ferramenta de quadro em uma cena? deveria
   ser possível"*): a drawn frame made a scene has fog and vision, its
   drawing served to a player only as tiles; no group per room is needed
   (built 2026-11-20: "As built: a drawn frame made a scene", item 9). (Watabou's *picture* of a dungeon is a map like
   any other, under item 9.)
   A player may move their own token into fog (only walls and the pause
   refuse a move, Q14b, item 20); being their own, it stays shown to them.
   `[DECIDED 2026-11-15] Q4` **where fog lives** — **three additions of his,
   on a storage read from his answer** (the maintainer: *"e deve ser
   possivel resetar nevoa e a nevoa é por jogador ou por grupo ou ainda por
   token controlado, configurável na cena, se um mestre clicanum token,
   mostra a visao apenas do token"*). He wrote neither "A" nor "sugestão":
   that the recommended storage stands is inferred from the "e" that opens
   his sentence (N-I1). `[PROPOSED]` **the storage, as recommended — decided
   as read from his answer, his to confirm before T11**: **painted fog in the scene node**
   (`verso.scene.fog`): the game master's preparation, kept with the map, in
   its history; **compacted to its merged outline on save** (a list of
   strokes grows without bound and says more than the outline does,
   I7/B1); Obsidian ignores it. **What was explored** (Q18) is session state
   that changes on every move, so it lives outside the file (0012; never a
   file rewritten every few seconds), in the server's database per (folder,
   board, scene) — as the Table's log does, 0107 item 5 as decided (kept in
   the server's database, no expiry) — for a board in a table folder or not.
   **For a local folder with no server** (I6): outside the tree, where the
   folder's config lives (0011), same shape. Said plainly: that database (or
   the app-as-server's own, `VERSO_DATA_DIR`) then holds the only copy of a
   campaign's exploration; backup and moving the folder to another server
   must carry it, and "Add to note"/export exists for it as for initiative.
   The additions (his):
   - **The fog's scope, chosen per scene**: **per player** (each player's
     explored area and sight from their own tokens — Q7's default), **per
     party** (one shared explored area and sight for the table's players —
     what Q7 called "the party shares sight"), or **per controlled token**
     (each token keeps its own explored memory and sight). `[PROPOSED]` the
     scope governs what tokens reveal (sight, explored memory, ghosts) and
     **the game master's painted fog is one per scene** — the author's
     reading of *"a névoa é por jogador ou por grupo ou por token"*, **his to
     confirm before T11** (N-I1): if he meant the painted fog too (the game
     master uncovers a room for Ana only), T11's storage differs, since an
     outline per account cannot live in the board file as one key. Under
     *per token* the server serves the union of the account's tokens'
     sight and memory; which token is selected is the page's filter only
     (N-M9).
   - **Changing the scope** (N-B3): `[PROPOSED]` the game master's act, in a
     dialog that says who gains what: *per player* → *per party* is the
     union of the players' memories (and ghosts); *per party* → *per player*
     copies the party's memory to each player, since each was already served
     it; to and from *per token* by the same rules over the tokens' owners.
     `[OPEN]` for him: what a later grant of a sheet inherits under *per
     token* — the token's memory (stated in the Access dialog's wording) or
     nothing. Either way a ghost never carries more than its frozen public
     face (item 15).
   - **Reset**: "Reset fog" exists (his). `[PROPOSED]`, **his to confirm
     before T11** (N-I1) — what it restores: the painted fog back to fully
     covered (erasing his preparation), or back to **how he prepared it**
     (the painted fog as last saved by him, only the exploration cleared);
     either way it clears the explored memory and the ghosts — of the whole
     scene, or of one player, the party or one token, by the scope.
     "Forget explored" clears the memory only. Neither takes back what a
     device already holds, and the dialog says so.
   - **The game master's token view**: when the game master clicks a token,
     his view shows **only that token's sight** (item 10).

   **As built (T11a, 2026-11-17): the fine raster, the painted fog, the
   projection on every read path, the explored store and its reset.** The
   map picture's tiles (cut, uploaded, masked; Watabou's two pictures) are
   T11b, not built.

   *The fine raster* (`crates/verso-core/src/board_fog.rs`, pure, no IO): a
   scene is cut from its group's corner into squares of 8 board units,
   whatever its grid; a side holds at most 1,024 of them, so a scene longer
   than 8,192 units takes larger squares (16,000 units: 1,000 squares of
   16). One bit per square, a row a few machine words.

   *The painted fog* (Q4, Status 2 and 3): one per scene, the same for every
   player (**its storage replaced by T11a′**, "As built (T11a′)" below: each
   stroke an item of its own; what follows is T11a's), in the scene's node, every place relative to the group's corner:
   `{"v":1, "base":"covered"|"clear", "ops":[["rect", sense, x, y, w, h],
   ["poly", sense, [x1, y1, …]], ["brush", sense, r, [x1, y1, …]]],
   "mask":{step, cols, rows, runs}}`. A cover covers every square it touches
   with any area; a reveal clears only the squares it holds whole (an
   edge's square, a brush's rim stay covered); later strokes win. A fog this
   build cannot read, a stroke it does not know, more than 40,000 numbers
   (item 15's 20,000 vertices): the scene covered whole. The game master's
   window writes one stroke when it ends (one undo step); a rectangle drops
   the earlier strokes it wholly covers; "Cover all" and "Reveal all" set
   `base` and drop every stroke; past the bound the window refuses the
   stroke and says so. *Compacted*, in Q4's sense, as that dropping and the
   core's reading of a flattened `mask`; no merged outline is written (no
   polygon boolean in the tree; the strokes are the game master's own data,
   never served).

   *What a player is served* (item 1's row, before vision): the scene's node
   with its fog replaced by the covered squares —
   `{"v":1, "step", "cols", "rows", "bits"}`, the bits packed eight to a
   byte, deflated (zlib, `miniz_oxide`, already in the tree) in base64 —
   never a stroke, its kind, order or history; the core reads that form
   back as a mask, so the projection of a projection is itself. An element
   of a scene that touches a covered square **by its shape** (a box turned
   by its angle; a line, an arrow, a pen's stroke by its points thickened
   by its stroke, an arrow by its head) is Gone, and what belongs to it with
   it (an edge whose end is Gone, a bound text, an arrow bound to it); the
   map node a fogged scene names is Gone while any square is covered (item
   9: only as tiles, not made yet — fails closed; a scene revealed whole
   serves its map); a scene's own node is never Gone; **a player's own
   token** — a token of a note her view edits, `Veil::moves_token` — is
   never Gone, and she moves it into the fog (item 5's judge unchanged). The
   same pass in `verso_core::board_sight::see_as` serves every path that
   projects: the room's shadow and the read-only shadow, the base and
   revision they are told, a player's `read_text` and `read_file_text`,
   device sync, the saved revision, the player window (T7b'); and
   `canvas_secret::project` (share readers, link readers, `board_preview`,
   the game master's "view as a reader") and its `index_split` (search,
   backlinks: a word under the fog is not found) run the same pass (a board
   that writes a key twice and holds a fog is served empty). The tracker
   follows the fog: a shown entry whose token lies under its scene's fog is
   not in a player's list, but her own (as the board's file has the fog when
   the list is told; a reveal alone re-tells nothing — *chosen in the
   code*).

   *A change by the fog alone is a change of the room* (item 1, N-I5): an
   element hidden or shown by the fog goes from or comes into her shadow in
   the next update (`collab_players_fog::beyond_fog`); any other change of
   what an element is to her still closes the shadow (0113 H). An equal
   projection sends nothing: strokes that cover the same squares serve the
   same node.

   *The compiled scene* (the fog research's first recommendation; the T10
   finding): `verso_core::scene_cache` keeps a big element's JSON (16 KiB and
   up: a scene with walls) parsed once per text and its walls read once
   (`scene_of_entry`), 24 texts at most, the least recently used dropped;
   the move's judge (`board_moves::scenes_of_room`) and every projection use
   it; a scene's raster and its served squares are kept by the fog's text
   and the box (32 at most). The bucket grid the research names pays only
   for sight (T12); the judge's own scan is 4 µs.

   *Explored state* (Q4, Q18, Status 3; schema **31**, `table_explored`):
   per (table, board, scene, unit) — the unit of the fog's scope, `""` until
   T12 — one bit per fine square, run-length in LEB128 (a room of 40 × 61
   squares: under 200 bytes); what is added is told as the squares new to
   it, each the gap from the one before (a token's step of eight squares: 17
   bytes); rows follow a rename and go with a deletion or an undone table.
   In T11a nothing writes it (no sight: the painted fog is what is served).
   **Reset fog** (`table_fog_reset`, Status 4: back to how he prepared it —
   the explored memory cleared, the painted fog kept) and **Forget
   explored** (`table_fog_forget`) clear the scene's rows; both the game
   master's alone, asked as the pause (`Action::Pause`; a co-game-master is
   refused). Server commands only: their contract, Tauri command and button
   come with T12, when anything is explored.

   *The window* (`app/ui/src/board/useFog.tsx`, `fog.ts`, `fogDraw.ts`,
   `fogStrings.ts`): **Névoa** / **Fog** (toolbar; the phone's ⋯ sheet), the
   game master's as **Paredes e portas** is: **Cobrir** / **Revelar**;
   **Retângulo**, **Polígono**, **Pincel** (its size), **Células** (with a
   grid; the arrows move the cell and Enter paints it, item 16's "by cells
   without a pointer"); **Cobrir tudo**, **Revelar tudo**; the bar's text
   equivalent (*starts covered; 3 areas revealed, 1 covered*), each stroke
   announced politely. His fog is drawn half transparent in its exact
   shapes; a player's squares are decoded once (`DecompressionStream`) into a
   picture of a pixel a square, drawn solid with one `drawImage`, her own
   tokens left drawn; only on a view or fog change. Fog is offered only on a
   scene whose map is a picture (Status 5; reversed 2026-11-19, built
   2026-11-20: every scene, a drawn one's drawing its map, item 9). The first stroke on a scene asks
   to set the map picture to *Does not see* through the one access model
   (Q6b; the dialog says a device that holds it keeps it). Not built: *room
   from walls* (later: a flood over the fine raster bounded by the walls,
   cheap in the core, but its exact shape in the window needs the same flood
   there), the "always shown" mark (Q13's exception), the "already on Ana's
   device" warning by name.

   *Measured* (release build, Apple M3 Max, one core; VM 107 and the phone
   not measured: manual checks): an 8,192-unit scene (1,024 × 1,024 squares)
   prepared as a dungeon — all covered, 300 rooms revealed, 60 polygons, 60
   brush strokes of 40 points, 420 strokes — painted cold in 6.7 ms, again
   with a stroke more 4.2 ms, one stroke alone 45 µs; stored 84,763 bytes;
   served **5,380 bytes deflated** (as 23,064 runs it was 67,003 bytes; with
   each row XOR'd on the one above 22,819), made in 2.1 ms once per fog; 800
   elements tested against it in 1.3 ms. At 4,000 walls, 300 cards and 500
   strokes: a player's projection 4.2 ms with that fog, 3.6 ms without; the
   first after a stroke (a new text, parsed and painted) 5.2 ms; a move's
   whole check 4.6 ms; the game master's stroke sends the scene's node,
   216,505 bytes (the walls ride along: Q4's storage; a fog in a node of its
   own would be cheaper; **DECIDED 2026-11-17: (b)**, the maintainer: *"B"* — each fog stroke becomes a small item of its own in the board file, grouped under its scene, so a stroke sends a few hundred bytes; the fog stays in the file, as Q4 decided, only its shape of storage changes; built as T11a′); a player is served the scene in 986
   bytes; **a reveal reaches a player as one update of 1,780 bytes** (the
   small board of `tests_board_fog.rs`). The compiled scene, before → after
   (`measured_move`, `measured_walls`, `measured_annotation`): a move's whole
   check 6.28 → 3.70 ms, of it the scenes' walls read 1.49 ms → 56 µs; a
   projection per shadow 7.9 → 7.2 ms; an annotation's check 11.7 → 9.5 ms.
   What remains of a move's check is the whole projection it compares
   against (`check_with`'s `see`), the next cost to take down.

   *Guards seen failing*, each turned off once: the room's fog pass (the
   server's three canaries, the core's two), the reader's projection (two
   core canaries), the squares served in place of the strokes (two), a
   player's own token (her move, her join), the change by the fog alone (her
   shadow closed on a reveal), the map withheld (the core's unit test), a
   reveal clearing only whole squares (three unit tests), the compiled scene
   told by its text (a moved scene of the same length), the reset the game
   master's alone and clearing (the server's test), the tracker (its test).

   *Chosen in the code*, `[PROPOSED]`, his to confirm: the square grows past
   8 units beyond an 8,192-unit scene (1,024 a side, 128 KiB a bitset; item
   15's 512 × 512 was in grid cells); the map picture withheld whole while
   any square is covered, until T11b's tiles; fog offered only on a scene
   whose map is a picture; reset and forget asked as the pause; the tracker
   as the file has the fog; a player's stroke that touches the fog refused
   (*an element they would not see*); the strokes kept as strokes, a
   rectangle dropping those it covers. (The map withheld whole is replaced
   by T11b's tiles, item 9's "As built (T11b)".)

   **As built (T11a′, 2026-11-17): each fog stroke an item of its own** (the
   maintainer's (b) above). *The item*: a drawn element of the board — in
   the room an entry, in the file an element of `verso.drawing`, which
   Obsidian ignores — an Excalidraw rectangle, locked, transparent, opacity
   0 (drawn by nobody; the game master's window draws the fog from it),
   carrying `customData.verso.fog = {"of": <the scene's id>, "n": <its
   order>, "op": <the stroke>}`, the stroke one of T11a's (`rect`, `poly`,
   `brush`, every place relative to the scene's corner) or `["all",
   "cover"|"reveal"]` for **Cover all** / **Reveal all** (no `base` any
   more). The scene is named `of`, not `scene`: the room's scans for a
   scene's node look for that word before they parse, and parsed every item
   (1.2 ms each scan at the dungeon below). *Order*: `n`, one more than the
   scene's highest (deleted ones counted); equal `n` (two windows at once,
   a co-game-master's) by the item's id, the same everywhere; of an id held
   twice in the room, the room's rule (the higher `version`, on a tie the
   lower `versionNonce`). *Compaction*: a rectangle deletes the scene's live
   items whose bounds it holds whole, "all" every one before it, in the
   same update as the new item (one undo step; a tombstone is the item
   again, a few hundred bytes); the file keeps no deleted item. *The bound*:
   40,000 numbers summed over a scene's live items (`all` counts one, a
   rectangle four), past it the scene covered whole and the stroke refused
   by the window; item 15's other bounds unchanged.
   *Never served* (item 14): an item is Gone to every reader who is not the
   game master, on every path, as a secret drawn element is — `fog` joins
   `secret` in `canvas_keys::DRAWN_GONE`; `canvas_secret::drawn_is_fog`
   (every value of a key written twice counted) inside `drawn_is_secret`,
   so the reader's projection (share and link readers, `board_preview`,
   "view as a reader", the index) leaves it out; the room's `is_secret` and
   `secret_as_the_file_reads_it` (now looking for `fog` too) do the same for
   the room's shadow, the read-only shadow, the player's file, the sync,
   the saved revision and the player window. A player is served only the
   scene's covered squares on its node, as in T11a. The CLI's MCP reads the
   game master's own folder, served whole. Canaries: the core's on the
   room, the player's file, the reader's projection, the index and a key
   written twice (`tests/board_fog.rs`); the server's on the room's shadow,
   the read-only shadow, `read_text`, `read_file_text`, the sync and the
   history (`tests_board_fog.rs`), the player window (`tests_lens_play.rs`),
   and a fog item in the players' board every test of `LEAKS` reads
   (`tests_board_players.rs`, `tests_board_readers.rs`).
   *Written by no player*: making one (inside a scene where she annotates
   or outside), changing or deleting one of the game master's (by its id,
   a tombstone) is refused in her room's edit (`check`: an id she does not
   see; a secret element; the net, *an element they would not see*) and
   through her window's file (`lay_over`: her item refused, the game
   master's kept as the disk has it); the reader's shadow refuses every
   edit; T10c's annotation rules never take an item (it is the game
   master's, and refused before). In the window a fog item is never
   hidden, counted or born hidden (`hidden.ts`).
   *Fails closed*: an item this build cannot read covers its scene whole;
   one that names no scene covers every scene of the board; T11a's
   `verso.scene.fog` left in a scene's node (not read any more; no
   migration, the app was not announced) **starts the scene covered**, the
   items painted over it, and the window draws it so — a choice recorded
   here; the served form on a player's node still reads as its squares
   (the projection of a projection is itself).
   *The compiled scene*: a scene's squares are kept with the items they
   were painted of (32 kept); the same items are the kept squares; items
   that only add strokes at the end are laid on a copy of the kept squares
   (one stroke, not the 421); anything else (an undo, a rectangle that
   dropped strokes) is painted again. Small entries holding `"fog"` are
   kept parsed by their text (`scene_cache`, 8,192 at most). The bits are
   packed a word at a time (the square-by-square loop was 1.5 ms of every
   change of the fog at 1,024 a side).
   *Measured* (release build, Apple M3 Max, one core): the dungeon of T11a
   as 421 items (all covered, 300 rooms revealed, 60 polygons of 20 points,
   60 brushes of 40 points) on an 8,192-unit scene: painted cold 3.0 ms
   (T11a 6.7 ms), **a stroke more laid on the kept squares 0.86 ms**, of it
   the served squares deflated 0.56 ms (T11a: 4.2 ms painted again and
   2.1 ms served), painted again from the start 2.9 ms; the items read and
   found kept on a projection 0.31 ms; an item is 529 bytes (a rectangle),
   756 (a polygon of 20 points), 982 (a brush of 40 points) as Excalidraw
   writes it, the 421 stored 271 KB; served 5,380 bytes. At 4,000 walls,
   300 cards, 500 strokes and the dungeon's 421 items (a 7,000-unit scene):
   **the game master's stroke sends 555 bytes** (a rectangle; 782 a
   polygon, 848 a brush; the room's update of its one item) where it sent
   the scene's node, 205,766 bytes; a player's projection 4.1 ms with the
   fog (3.2 ms without); the first after a stroke 5.4 ms; the first after a
   rectangle that drops a stroke 7.6 ms (painted again); a move's whole
   check 5.6 ms; a player is served the scene in 9,526 bytes. In the
   server's test room a reveal is one item of 321 bytes, told a player in
   one update of 1,148 bytes.
   *Guards seen failing*, each turned off once: an item Gone in the room
   (`is_secret`, its unit test), in the reader's projection (`drawn_is_fog`:
   the reader's canary and the key written twice), the room's word check
   (`fog` in `secret_as_the_file_reads_it`: the key written twice), both at
   once (the server's canaries: every read path, the reveal, her own
   token, no player's item; `lay_over` and `check`; the readers'), the
   items painted (eight unit tests), T11a's node fog covered, an item
   unread, an item of no scene, the bound, a deleted item, the stroke laid
   on the kept squares, the parse kept by its text, and the window's
   `canHide`.
   *Chosen in the code*, `[PROPOSED]`, his to confirm: the item an
   Excalidraw rectangle locked and transparent (the room's and the file's
   way for a drawn element; its box the stroke's bounds, never read by the
   core); the key `of` for the scene; T11a's node fog read as covered whole
   rather than dropped; an item of no scene covering every scene; the
   window's "Unlock" on a fog item (Excalidraw's context menu) left as it is
   — unlocked, it can be moved (its box only) or deleted (the stroke undone)
   like any element of his.

   **Redesigned 2026-11-17** (the maintainer's approved plan, the walls'
   `editBar.tsx`): the fog's box became the same docked bar — *Cover |
   Reveal* as a two-state segmented control with a dark and a light swatch,
   the shapes as icon buttons, the brush's size only while the brush is on,
   the count, the map's preparing as a small status, "⋯" (*Cover all*,
   *Reveal all*, the players' picture) and *Done* — with the line saying
   what to do now (a phone: a sheet at the foot, the same order); the
   strokes and what they write are unchanged.

   **As built (fix, 2026-11-17): a player's own token on every read path**
   (found by QA on a real `verso serve`: after a reload her own token at
   the fog's edge was gone). The room judged the fog with her tokens
   exempt (I3), but a player who only *reads* the board was served
   everything else through the reader's projection
   (`canvas_secret::project`), which judged the fog for nobody. The core's
   reader projection now takes the same `own` predicate
   (`canvas_secret::project_own`, `Workspace::reader_read_text_own`,
   `reader_read_file_own`, `reader_view_own`), and every such path passes
   `Veil::moves_token`: `read_text` and `read_file_text`
   (`campaign_serve::read_veiled`), her read-only shadow's base and
   revision (`collab_players_read::reader_file`), the file synced to her
   device and the hash its log tells (`readers::reader_view_in`,
   `readers::read`), and the search's excerpt. A note the whole table
   edits (`whole: "edit"`, no row) counts as hers, as item 5 says
   (`NodeSet::of`: her row, else the whole table's). Canaries against a
   real server (`tests_board_fog.rs`), each seen failing first:
   `a_players_own_token_touching_the_fog_stays_served_in_her_read_only_shadow`,
   `…_in_the_board_she_reads`, `…_in_the_board_she_syncs`, and
   `a_note_the_whole_table_edits_makes_its_token_every_players_own_under_the_fog`.

9. **The map picture under fog.** `[DECIDED 2026-11-15] Q6` — **(b) with
   (b2), as recommended** (the maintainer: *"concordo com sua sugestão, so
   nao sei se png seria o melhor formato, ja que fica grande"*). (a), served
   whole with fog drawn on screen (Atlas's way; a player's device holds the
   unexplored art), was a visibility leak by Verso's rule. Decided: while a
   scene has fog, a player is served its map **only as tiles, with the
   pixels under fog blanked on the server, at every level of the pyramid**
   (B3): a tile wholly under fog is not served, a tile partly under it is
   served masked; the coarse top levels, which always cover fog somewhere,
   are masked like the rest. Masked tiles are made per request or cached per
   fog state; their cost is measured first (Q19). The same masking serves
   sight (item 10).
   **The amendment to 0090, decided**: 0090's revision of 2026-10-15,
   pick 1, says *"only a PNG is cut into tiles"*, because a JPEG or a WebP is
   decoded whole (a 16,000-pixel JPEG is about 1 GB decoded, the server's
   whole memory). For a fogged map, a JPEG or WebP (under Q19's pixel bound)
   is **converted once by the game master's device, never on the server**
   (b2); fog only on PNG maps (b1) was not taken.
   `[PROPOSED]` **the converted form — his to confirm before T11** (his doubt
   about PNG's size): not one big PNG, but **the tiles themselves, cut once
   by the game master's device** into a pyramid of small tiles (for example
   256 × 256 px) in a compact format — WebP, lossless for drawn maps, lossy
   at a stated quality for painted art — and kept in the tile cache 0090
   item 4 already keeps outside the folder (on a server, in its data
   directory). The server then **decodes one small tile at a time** to mask
   it, so its memory per request is bounded by the tile, whatever the map's
   size. This answers 0090 pick 1's memory concern differently: not by a
   rule on the picture's format, but by the server never decoding the whole
   picture; a PNG map may take the same path. If the tiles are missing (a
   cache lost, a scene opened first on a player's device), a player is
   served the scene fully covered (fail closed) and the game master is asked
   to open the scene to make them. To measure in the step: whether the
   webview encodes WebP (WebKit's canvas may not; then the encoding is done
   in Rust on the device, or the tiles are PNG), and the game master's phone
   decoding an 8,192-pixel picture once.
   **The edge of what is served** (DECIDED 2026-11-17, the maintainer: *"por linha de visão, nem sempre vai ter grid"*): masking follows the line of sight, not the grid's cells. Built on a **fine internal raster** (about 8 px of the map picture, independent of any grid, never shown): a player is served only fine squares wholly uncovered (fog painted over any part of a square covers it; in T12 a square wholly in sight), and her window draws the exact outline over them, so no pixel past the line leaves the server and no tile is re-cut per move beyond its own changed squares. A vision range per token stays (T12).
   **The tile upload, the masking and the caches** (N-I9), part of T11 and
   of its measuring task:
   - **Who uploads**: `[PROPOSED]` the game master only, from a device
     acting as him (never a capped device, item 22); each tile's bytes and
     **exact pixel size checked from its header before it is decoded**; the
     tile count bounded (an 8,192-pixel map is about 1,400 tiles of 256 px;
     a 16,000-pixel PNG about 5,300), and the cache's size on disk bounded,
     figures `[PROPOSED]` in the step.
   - **The server-side encoder**: a partly masked tile is **re-encoded on
     the server**. Lossy WebP is, as far as known, not in the pure-Rust
     `image` stack (it encodes lossless only) — to check; otherwise a C
     dependency (CLAUDE.md §4, `cargo-deny`) or masked tiles go out as PNG or
     lossless WebP, larger. **The encoder is named and its licence checked
     before the tile format goes to him for confirmation.**
   - **The right on the board is fenced**: the masked tiles served by the
     board's right, not the picture's, are only those of **the scene's named
     map node** (Q0), only tiles **the game master's device cut**, keyed by
     (board, scene, picture hash) — never a path around `may()` for any
     other picture.
   - **Masking cost**: masks change with every explored cell and, live
     (Q5b), up to five times a second, so the cache is per scope unit per
     sight state; a tile is re-requested **only where its own mask
     changed**; a figure for maskings per second per account `[PROPOSED]`,
     measured first (Q19's list has none). At the coarse levels a mask's
     edge **rounds toward covered**.
   - **The client's caches** (0090 item 4's tile cache, the browser's) are
     per device, not per account: they are **keyed by account and dropped at
     sign-out**, so the game master's unmasked tiles are never there for the
     next account on a shared laptop (a row in item 14).
   - **Link readers** (0087, unsigned): `[PROPOSED]` served a fogged scene
     only from masks already cached, or fully covered — never masking per
     request for them (unbounded work on the 1 GB server, 0083).
   **Watabou's two pictures** (the maintainer, note *decisoes-2026-11-15*,
   2.3: *"B"*, *"junto com a névoa da ADR 0121"*): Watabou exports the same
   picture with and without the secret rooms (*View › Secret rooms*); a
   scene may hold both, the game master's (with) and the players' (without),
   of the same size and placement, and a player is served the players'
   picture's tiles, masked like any map. It is the same mechanism as the
   fog — a different picture per viewer — built in **T11**; 0120's `[OPEN]`
   on it now points here. How the two pictures are told apart (the person
   says which, or a name convention) stays 0120's `[OPEN]`.
   `[DECIDED 2026-11-15] Q6b` **the picture file itself while it is a fogged
   map** (B4) — **(a)** (the maintainer: *"vamos de A para avaliar o
   fluxo"*: taken to evaluate the flow in use). The same picture can be on
   another board, in a note, or a copy; a device that synced it before the
   fog; the browser's cache; its version history (0091); `board_preview`;
   hover preview (0085); "show to the table" (0110 item 9); the board
   exported as a picture (0090 item 6) by anyone; share links
   (`share_board.rs`). Decided: painting fog on a scene **asks the game
   master to set the map picture to "Does not see"** through the one model
   (so `may()` stays the only answer and the Access dialog shows it), and
   **warns when the picture was already served or synced** ("already on
   Ana's device"); the masked tiles are then served by the right on the
   board, not on the picture (a rule of its own, named here). **Not
   reversible**: covering again does not take back what was already served
   or synced; the dialog says so.
   `[DECIDED 2026-12-06]` **A map card's crop hides** (the maintainer: what
   the game master cropped away must never reach a player's device, with
   fog or without). A scene's map card that carries a crop (`verso.crop`,
   0057 point 10) is withheld from every player and reader on every path
   that projects the board, fog or none (`Fogs::cropped`, as a players'
   picture's map node is), with every other *cropped* card of its picture
   (a copy of the scene); so the board no longer releases the picture
   (`campaign_serve::opened` reads the board as she is served it), and its
   file is hers only by another right — an access of its own or its
   folder's, a note she reads that links it, an uncropped card of it she is
   served (the game master showing it whole). She is served the crop's part
   **as tiles, fog or none**: his window cuts the decoded picture's crop
   into a bitmap of those pixels alone (no smoothing reaches past its edge)
   and cuts that, naming the crop in the upload (`FogUpload.crop`, the crop
   `table_fog_tiles` named, `FogTilesState.crop`); the tiles are kept by
   the picture's hash **and the crop**, laid in the card's box as a picture
   of the part's size is (`object-fit: contain`, as the card draws its
   crop), so the fog's squares land on the pixels he sees there. An upload
   that names no crop (a window from before 2026-12-06, which cuts the whole
   picture) or another crop is refused; a crop changed makes the tiles
   missing until cut again, never the old crop's; a crop that does not read
   (a field missing, not a finite number, a negative place, an empty part,
   one past the picture) serves nothing and his window is told. A turned or
   flipped card still serves nothing while anything is covered, nor while it
   is cropped (its tiles would lie upright). A window from before the change
   against this server cuts nothing for a cropped card (it took it for
   "cropped or turned"); this window against an older server, whose state
   names no crop, cuts nothing for a cropped card and says the server is to
   be updated (that server serves the picture whole when nothing is
   covered: the server goes first). Not reversible either: a crop made
   after the picture was served takes nothing back, and the board's file
   releases the picture until the room writes the crop to it.
   Built 2026-12-06; canaries `tests_board_crop.rs` and
   `a_cropped_map_card_serves_only_its_crop_under_fog_and_a_turned_one_nothing`,
   the end-to-end `e2e-server/board-crop-hides.spec.mjs`.

   **As built (T11b, 2026-11-17): the map picture under fog, as tiles.**
   *Measured first* (release build, Apple M3 Max, one core; `fog_tiles_tests.rs`
   `measured_masking`): a tile's whole serving in part — its mask from the
   squares, decode, mask, lossless WebP — **0.48 ms for a drawn tile (2,095 a
   second), 1.18 ms for a painted one (849 a second)**; of it the mask from
   the squares 0.11 ms, the decode 0.08 / 0.69 ms; a drawn tile kept 452
   bytes (its PNG 883), masked 462; a painted one kept 64 KB lossless,
   masked 39 KB; the top level of an 8,192-pixel map on an 8,192-unit
   scene (1,024 × 1,024 squares) masked in 1.4 ms. VM 107 and the phone:
   manual checks. *The figure for maskings* (`[PROPOSED]` above): **120 a
   second per account** (`table_fog_tiles::MASKINGS_PER_SECOND`), a tile past
   it answered "later" and asked again in a second; masked tiles kept by
   (folder, board, scene, picture, tile, the mask's SHA-256) in 24 MB, so the
   same mask asked again decodes nothing.
   *The core* (`verso_core::fog_tiles`, pure): a tile's header read before
   anything is decoded (PNG or WebP, not animated, at most 320 KiB, exactly
   the pixel size of its place in the pyramid); the picture fitted in its map
   node as the window draws it (`object-fit: contain`); per tile pixel, the
   fine squares its footprint touches (a square past the scene's raster
   counts covered; at a coarse level a pixel's footprint is larger, so the
   edge rounds toward covered); **Clear** — no covered square: served as kept,
   never decoded; **Covered** — every pixel: not served; **Part** — decoded,
   the covered pixels made transparent, encoded again as lossless WebP
   (`image-webp` 0.2.4, pure Rust, MIT OR Apache-2.0, `cargo deny` licences
   ok; Status 1). A codec that panics on a hostile tile fails closed.
   *Kept* (`fog_tiles_store`): beside the index, outside the folder (on a
   server its data directory), a store of its own (`.fogtiles`, the same
   schema as 0090's tiles) so a board's own map tiles never push them out;
   keyed by (board, scene) with the picture's SHA-256 as the stamp, 48 scenes
   kept (the least recently asked go), at most 96 MB a picture (per 8,192 ×
   8,192 pixels of it since 2026-12-06, and 4.5 GB for all of them, item
   15); the picture's hash kept by its length and time.
   *The server* (`table_fog_tiles.rs`): `table_fog_map` (how a scene's map
   stands for the asker: none, whole — no covered square and no players'
   picture, or the asker is the game master or a co-game-master —, ready,
   missing; its fitted box; a name of the tiles made of the picture's hash
   **and the account**), `table_fog_tiles_get` (at most 32 a call), and the
   game master's `table_fog_tiles` / `table_fog_tiles_put`
   (`Action::FogTiles`: his alone, **never a phone**, item 22 — the rule and
   its vector now refuse a phone; at most 64 tiles a call, the picture at
   most 16,384 pixels a side — 8,192 until 2026-12-06, item 15 — and its
   hash the picture's as it is now). The
   squares are **the room's** when the board is open — the room's base file
   with the elements its windows put laid over it by id — else the file's:
   a cover not yet written is honoured at once. **The right is the board's,
   fenced**: only the scene's own map node's picture (or its players'
   picture), only tiles uploaded for that scene, only of that picture's hash
   now; missing tiles, or tiles of another picture, serve nothing (fails
   closed). The picture file itself stays the access model's (Q6b): the
   first stroke's dialog hides the map's picture and, now, the players'
   picture too.
   *The game master's device* (`fogTiles.ts`, `fogMapView.tsx`): his window,
   seeing a scene with a picture and fog (or a players' picture) whose tiles
   the server lacks, fetches the picture, decodes it once with the browser's
   decoder (at most 16,384 pixels a side on a computer, 8,192 on a phone or
   tablet, item 15), draws each tile of the pyramid and
   encodes it: **lossy WebP at quality 0.82 for painted art (a JPEG, WebP or
   AVIF) where the webview encodes WebP, else PNG**, which the server keeps
   as lossless WebP (one small tile decoded, never the picture); uploads in
   batches of 48 or 3 MB; the fog bar says *Preparing … n of N tiles* and
   when it is ready. Rust on the device (the ADR's first wish) is not taken:
   a lossy WebP encoder in Rust is AGPL (`zenwebp`, never) or C (`libwebp`),
   and the desktop's window on a server's folder holds no copy of the
   picture for its host; the browser's own decoder and encoder serve the
   desktop, the web and the phone alike (*chosen in the code*).
   *The player's window*: on the board the tiles are drawn **beneath every
   card** (her token over the map), the fog's squares over them as in T11a;
   the level is the zoom's, the coarsest beneath it; a tile is asked again
   **only when its own squares change** (`tileSig`: the covered squares its
   box reaches); a scene whose tiles are missing is said (*the map is not
   prepared by the game master yet: the scene shows covered*) and asked
   again every 5 seconds. **The client's caches** (item 14's row): tiles
   are kept only in memory, keyed by the server's name of them, which is
   made of the picture and the account, and dropped at sign-out (desktop and
   web) and with the page; the game master is never served tiles (his map is
   whole). A folder's file over `/f/` carries no validator nor freshness, so
   a browser asks the server, whose `may()` answers for the account.
   *The play view* (item 13; the gap the screenshots found): it now draws
   the fog — her squares solid, his strokes half transparent — over the
   map, and her map's tiles as the board does, desktop and phone
   (`playFog.ts`).
   *Her own drawing over the tiles* (found after T11b, fixed 2026-11-17):
   the tiles lie above Excalidraw's canvas, so what a player drew on the map
   was drawn beneath them; what lies in a fogged map's box (anything drawn
   but a card; a fog item never) is now drawn again over its tiles, as over
   a card (`overlays.ts`, the overlay `fog:<scene>`, asked again when a
   map's tiles come or go), the end-to-end seen failing first
   (`e2e/board-fog.spec.mjs`, "a player's own drawing in a fogged scene is
   drawn over the map's tiles").
   *Watabou's two pictures* (his answer 2.3; 0120's `[OPEN]` on how the two
   are told apart answered *the person says which*, *chosen in the code*):
   `verso.scene.players`, the players' picture's path, set in the fog bar
   (**Players' picture…**, **No players' picture**); never served (not a
   public scene key); while it is set the map node is withheld from every
   player and reader, fog or none (`Fogs::withheld`, the reader's projection
   too), and the players are served that picture's tiles, masked like any.
   *Canaries* (item 14): the server's (`tests_board_fog_tiles.rs`): Ana, who
   edits the board, and Bia, who only sees it, are served no red pixel of
   the covered half at any level, the clear half served, a wholly covered
   tile not served; the game master's reveal served at once from the room,
   his cover taken back at once; the upload refused to a player and to a co-game-master (seen failing), and bounded
   (another picture's hash, too large, a tile of another size, outside the
   pyramid, not a picture, too many); the players' picture served in place
   of his. The core's (`tests/board_fog.rs`): a scene with a players'
   picture serves its map node to no player and no reader (room, file,
   projection). The end-to-end (`e2e-server/board-fog-tiles.spec.mjs`): his
   window cuts and uploads by itself; her board and play view hold no red
   pixel; the picture's file refused. Other paths need no tile canary of
   their own: the map node is Gone on every path that projects (T11a's
   canaries), and tiles are served only by these commands, to an account at
   the table who sees the board — a share's or a link's reader without one
   is served the scene covered, never a masking (the `[PROPOSED]` above).
   *Guards seen failing*, each turned off once: the masking (a red pixel
   served), the room's squares (the reveal not served; the players'
   picture), the header's size check (a tile of another size kept), the
   upload's right (a player asked the state), the map node withheld for a
   players' picture (core: the room's `Fogs::withheld`, the reader's
   `players` word), the room's base read (the end-to-end found no scene).
   *Chosen in the code*, `[PROPOSED]`, his to confirm: 120 maskings a second
   per account and 24 MB of masked tiles; 48 scenes and 96 MB a picture kept;
   the window's cutting with the browser's codecs (painted art lossy at 0.82
   where the webview encodes WebP, else PNG kept as lossless WebP) instead of
   Rust on the device; painted told from drawn by the picture's format; the
   picture's pixels past its scene's box covered; the players' picture named
   by the game master (no name convention); the play view's and board's
   refused move said in a short visible line as well as politely.

   **As built (a drawn frame made a scene, 2026-11-20; the maintainer's
   decision of 2026-11-19, reversing Status 5).** *"pq não posso transformar
   um quadro da ferramenta de quadro em uma cena? deveria ser possível"*: a
   frame drawn with the board's frame tool, walls, rooms and shapes drawn
   inside it, becomes a scene **with fog and vision**. Design memo:
   `~/.cache/verso-kit/frame-scene-2026-11-20.md`.

   *What a drawn scene is* (`verso_core::scene_drawing`): a scene **marked**
   `verso.scene.drawn: true` that names no map picture. The game master's
   window writes the mark when it makes a frame with no picture a scene
   (*Fazer uma cena*, whose status then says *o desenho dentro dela é o
   mapa*), when the scene dialog is saved, and with the first fog stroke on
   a scene with no picture (an older scene); a map named wins over the
   mark. The mark is never read from a missing `map` alone: a player's
   projection cuts `map` (and the mark), and the projection of a projection
   must be itself (`canvas_secret`'s rule; the core test
   `a_players_projection_of_a_drawn_scene_projected_again_is_itself`). A
   scene with no mark is judged element by element as before (Q13) — never
   served more. The mark is outside `PUBLIC_SCENE_KEYS`: no player is
   served it (item 1's table).

   *The no-leak rule* (`Fogs::hides`, every path that projects: the room's
   shadow and its frames, the file read, sync, readers, Jogar): in a drawn
   scene that has fog for the viewer (some square covered, or vision on),
   **every element of its drawing meeting the scene's box is Gone for a
   player — lit or not**: strokes, shapes, lines, arrows, drawn text, an
   element of an unknown kind (fails closed); not a card, a token, a pin, an
   edge, a fog item, an area (its own rule, item 3) nor a player's
   annotation (Q13 as before; the room's check now judges a taken
   annotation as the room will keep it, stamped with her account, so her
   stroke in a lit part of a drawn scene is taken and one reaching into the
   dark is refused as outside her sight). An element crossing the box
   belongs to it (N-I2's border rule). With nothing covered, the drawing is
   served as vectors and `table_fog_map` answers *whole*, as for a picture.

   *Its map, as tiles* (`table_fog_tiles.rs`, `Source::Drawing`): the
   scene's tiles lie in its frame's box, cut by the game master's window and
   masked by the server exactly as a picture's (item 9's T11b, unchanged).
   They are named by the **stamp the server reads of the drawing now** — the
   frame's box and every live drawing element within 64 units of it, its
   look without the per-edit noise (`version`, `versionNonce`, `updated`,
   `index`), each element a 64-bit digest, the digests SHA-256 —, the room's
   elements over the file's as for the squares. The window never computes
   it: `table_fog_tiles` gives it as `hash` (with `picture` empty), the
   upload must carry it, and tiles of any other stamp are never served. So
   an edit inside the frame makes the old tiles stale at once: the players
   see the scene covered there until his window cuts the drawing again —
   never a thing he moved out of a lit room shown where it was (the
   server's canary). The file and the room read one drawing alike (no
   re-cut when a room closes). `FogMap` gains `drawn` (additive, absent:
   false): a player's window draws a drawing's tiles with Excalidraw's dark
   filter on a dark board, as the drawing itself is drawn, and Jogar no
   longer says *Esta cena não tem imagem de mapa* over a drawing.

   *The game master's window* (`drawnMap.ts`, `drawnRender.ts`,
   `useDrawnMap.ts`): what is baked is only what a player would be served of
   the drawing with no fog — Jogar's drawings (no card, token, pin, fog item
   or tracing; nothing hidden, nor the bound text of a hidden shape), and
   neither an area, a player's annotation, nor what is bound to or grouped
   with a hidden card — rendered by Excalidraw's own `exportToCanvas`, the
   frame as the export's frame (its exact box, no outline, no name), at
   **two pixels a board unit** (fewer past 8,192 pixels a side), transparent,
   light colours, and handed to the cutter (`cutPicture`, lossless). It
   cuts when the server says the players need tiles (fog or vision), and
   asks again once the drawing has been **still for 1.2 s** after an edit,
   never per frame of a drag; a refusal because the drawing changed while it
   was cut is not said (its newer signature asks again). Fog and vision are
   offered on every scene; the fog bar's *Figura dos jogadores…* only on a
   picture's. Obsidian sees a plain group (the keys under `verso`).

   *Measured* (the standing rule). Core, release, the Mac (`scene_drawing_tests.rs`
   `measured_drawn_scene`, a 2,000 × 1,500 frame of 4,000 walls and 400
   rooms): the stamp first took **11.8 ms** (each element copied into sorted
   JSON), then 6.5 ms streamed, then **2.5 ms** — each element streamed into
   one buffer and digested with a 64-bit SipHash, the digests by SHA-256
   (the Mac's `sha2` has no hardware path; SHA-256 over every element's
   bytes was 4 ms of the 5); the projection's rule over every element first
   3.1 ms, then **1.3 ms** (the shape made once for both tests, plain
   lookups). Window, Chromium in Docker (4 CPUs, software rendering;
   `e2e/board-drawn-scene.spec.mjs`, "measured"): a 2,000 × 1,500 dungeon
   of 1,300 elements rendered in **83 ms** and cut into 257 tiles (688 KB)
   in **300 ms**, encoding 229 of them. Nothing is written to the folder,
   synced or kept in history for the drawing's map: its tiles are a cache
   outside the folder, as a picture's. *Residual, said*: the per-element
   digest is std's `DefaultHasher`, deterministic within a Rust release, so
   a server built with another Rust may name the same drawing anew: the
   players see a drawn scene covered until the game master's window cuts it
   once more (a cache, never a leak).

   *Canaries* (each seen failing, the rule turned off once): the server's
   `tests_board_drawn_scene.rs` — Ana, who edits the board, and Bia, who only
   sees it, are served no stroke of the drawing, not even the lit room's, on
   the room's shadow, its base, `read_text`, `read_file_text` and
   `sync_read`; her tiles hold no red pixel of the covered half; an edit
   inside the frame makes her map *missing* at once and the upload of the
   older stamp is refused (seen failing with the stamp blind to the
   drawing); a player never uploads; with nothing covered the drawing is
   served as before; her annotation in the lit half is taken and served
   back. The core's `scene_drawing_tests.rs` (what is the drawing; a picture
   scene unchanged; the stamp's stability and changes; the file and the room
   alike; the idempotent projection). The end-to-end
   `e2e-server/board-drawn-scene.spec.mjs` (a real server: his window cuts
   by itself; her board and Jogar hold no red pixel, no element of the
   drawing, nor `drawn` in the file she reads) and the harness's
   `e2e/board-drawn-scene.spec.mjs` (the mark, fog offered, the tiles hold
   the red room and never the hidden blue one; her board and Jogar at
   1500 × 1000 and 390 × 844 paint the tiles' pixels on the screen).

   *Chosen in the code*, `[PROPOSED]`, his to confirm (the memo's forks):
   tiles only, outside the folder, over the candidate of a picture file
   written into the folder and the drawn elements hidden (each edit would
   rewrite a 1–5 MB picture into history and every device, the file's hide
   would come after its first byte could be synced, and stale tiles could
   not be told); the mark (not a missing map) as what makes a scene drawn;
   every drawing element of a fogged drawn scene withheld, lit or not; the
   drawing served as vectors while nothing is covered; two pixels a unit;
   1.2 s of stillness before a new cut; the dark filter over a drawing's
   tiles. *Not built*: ~~the game master's "view as a player" fetches no
   tiles (a drawn scene shows there without its drawing)~~ — **DECIDED
   2026-11-21 by the maintainer** (*ver como jogador* shows the drawn
   scene's drawing exactly as a player would see it, built now; *As built
   (the token view of a drawn scene)* below); a picture scene's
   extra drawing is not baked into its tiles (still element by element,
   Q13); a frame with a picture dropped in after it was made a scene is a
   drawn scene until the dialog names the picture.

   **As built (the token view of a drawn scene, 2026-11-21).** The
   maintainer's answer. The game master's token view (`seeingAs`, a token
   picked with fog mode on: "solid, as its player sees it", item 10) of a
   drawn scene lays over the scene, beneath every card and under the
   view's mask, **the very bake her tiles are cut from**
   (`drawnPreview.tsx`: `drawDrawing`, i.e. `bakeable` — never a hidden
   shape, a card, an area, a player's annotation, nor what is bound to or
   grouped with a hidden card), on the board's own ground and in the
   board's theme as her tiles are drawn (`is-drawn-dark`), so his raw
   drawing beneath is not seen; the server's mask of her tiles is her
   squares, which the view's mask is (`table_sight_view`). No server call:
   the bake is his window's own, made once per settled drawing
   (`useDrawnSigs`, 1.2 s still), never per frame; fog mode off, or no
   token picked, his own drawing as before. `[PROPOSED]` *chosen in the
   code*: the bake rather than asking the server for her masked tiles (no
   command serves the game master a player's tiles; the bake and her
   squares are what the server masks with, so the result is the same
   pixels); the players' fog mode with no token picked keeps his drawing
   (it is the party's fog, not one player's view); note cards and tokens
   keep the token view's own rules (a card hidden from the players still
   dimmed for him). Test: `e2e/board-drawn-scene.spec.mjs` (*his token
   view of a drawn scene…*: the red room in the preview, never the hidden
   blue shape), written, not run on the Mac. Lesson 20, both vaults.

 The game master's window sent
   every tile of the test map (65, PNG) in one `table_fog_tiles_put` of
   3.1 MB, which the server refuses past 1 MB a message
   (`inflight::SMALL`), and a player saw black. `cutPicture` now hands a
   part over before the tile that would carry it past 880 kB of base64;
   measured against a real `verso serve`: 16 parts, the largest 795 kB,
   ready 2.2 s after the game master opened the board; the player's map
   drawn from its tiles 1.2 s after she opened it. Only the game master's
   own window cuts (a co-game-master's was refused, item 22, and showed
   the server's English words; a failure now says what to do, the server's
   words go to the log). A player whose map's tiles are missing is told so
   on the scene and in the play view; her own token under fog is cut out
   round. The game master's fog is hatched with a light edge. The scene's
   canvas (grid, fog, walls) stays above the map card while a card is
   entered (the cards' layer rose over it).

   **As built (the tiles for a vision scene, one download a picture,
   2026-11-18).** The game master's window cuts tiles for every scene the
   server says `needed` (`table_fog_tiles`; one predicate, the server's: a
   scene with vision that was never painted is included, which the window's
   own reading of the fog it drew had left out, so its players saw no map);
   the scene's fog, vision and players' picture only say when to ask again,
   and a change while it works is looked at again once done. One download
   per picture is shared by the card's copy, the anchor's hash, the grid
   ink's brightness and the cut (`pictureBlob.ts`: one read per address,
   shared while held, let go 20 s after the last ask and at sign-out, a
   failed read not held). *Measured* on the first open of the test map:
   22.83 MB in 6 downloads before, 7.61 MB in 2 after. `Cache-Control:
   no-store` on `/f/` is left as it is (the maintainer's call). The fog
   tool's first stroke asks to hide the map's picture only when it is not
   already *Does not see* for every player (read through `access_get`;
   unknown is asked). The map's loading notice is a readable notice in the
   middle of its card at the screen's size, whatever the zoom.

   **As built (a board's first open, 2026-11-18).** *Measured* on a real
   server (`verso serve --web`, release build, a copy of the test world;
   Chromium on VM 104 over a link of about 5 MB/s; two maps of 2048 × 1536
   PNG, 4.8 and 2.8 MB), seconds after Enter in the quick open, before →
   after: game master, first visit, grid 2.7–2.9 → 2.8–2.9, maps 4.6–4.7 →
   3.3–3.5; game master, module cached, grid 2.5–2.8 → 2.2–2.3, maps
   4.8–5.1 → 2.7–3.6. *Where the time went:* the board's module (Excalidraw,
   4.6 MB) was asked for only after the file was read, laid out and its room
   joined, and its pt-BR words only after it had run (0.3 s more); no map
   was asked for until the board was drawn and its card mounted (2.7 s); the
   anchor's hash over plain HTTP held the window 0.5–0.7 s per map; each map
   was decoded a second time for the grid's ink; the copy was a PNG (75–120
   ms to make, 50–60 to decode, against 20 and 15 for a JPEG, a seventh of
   the size); and the second map's download waited for a window busy
   drawing the board (0.6–1.3 s after the first). *Built:* the module is
   asked for as the board starts to load, its words beside it
   (`boardLocale.ts`, out of `view.tsx`); `mapsEarly.ts` asks the core how
   to draw each map as the file is read and keeps the answer for the card's
   first ask, begins the copy of a map drawn whole once the module has come
   (beside it, the two shared the line), the smallest first, and never for a
   map the core cuts into tiles nor a file the folder does not list for
   this window (a player's hidden map), so what a player is served is
   unchanged; `pictureCopy.ts` (out of `leaves/board.ts`): the copy's worker
   downloads a picture of the window's own server itself, one at a time, and
   makes its copy at once, hands the bytes to the window for the hash
   (`pictureBlobBy`: still one download; one it could not download is
   downloaded by the window), keeps a 24 × 24 sample for the grid's ink
   brightness (`mapLight.ts`) and makes an opaque picture's copy a JPEG; the
   anchor's hash is read once the map's copy is made, without
   `crypto.subtle`, in idle parts of 128 KB (an unknown hash still says
   nothing: no false "realign"); the grid is painted as soon as the scenes
   are read; `__VERSO_TEST__.boardOpen` (`openTimes.ts`) says when each step
   happened, for tests and measures, never read by the app. A player's
   fogged maps: her window asked the server for each scene's map one after
   another and asked for no tile until every answer had come; every scene is
   now asked at once and a scene's tiles are asked for as its answer comes
   (`fogMapView.tsx`): her first tiles 3.6 → 3.2–3.4 s on a first visit,
   3.1–3.6 → 2.7–3.0 s with the module cached; what she is served is the
   server's answer, as before. *Remaining:* about 1.9–2.5 s to the board's
   elements, which is the 4.6 MB module and the mount. `Cache-Control:
   no-store` on `/f/` is left to the maintainer: a revalidating ETag with
   `no-cache` would let a returning game master skip 7.6 MB.

   **As built (the gate's B1, 2026-11-18): the picture of a scene with
   vision.** The question "hide the map's picture?" was asked only by the
   fog tool's first stroke; since vision alone covers a scene (Status 11,
   2026-11-18) nobody paints fog, so a table made from a folder whose maps
   the table sees left the whole picture readable in her tree while the
   board served her masked tiles. Checked first on the QA server
   (`192.168.3.150:7344`, read only): there the player's `GET
   /f/<folder>/Mapas/Cripta dos Sussurros.png` answered 404, the picture's
   own access being "Does not see" already (set earlier) though the scene
   has `vision: {}` and no fog; a fresh table would not have been. The
   same mechanism, no second server rule (one `may()` answer): the
   picture's access is set "Does not see" for the table through
   `host.fogPicture` (`board/mapPicture.tsx`, `mapPictureModel.ts`). The
   game master at a table on a server is asked when any change of the board
   gives a scene vision (the quick switch, the scene's dialog) and when he
   opens Jogar on a scene with vision or painted fog whose map picture (or
   players' picture) the table can still open (*Agora não* keeps it, not
   asked again on opening it until the board is opened again); in Preparar
   a chip stays while one is readable, with *Esconder a figura*. Who sees a
   picture is asked again when the access changes (`access-changed`,
   `campaign-changed`). `test/mapPicture.test.mjs`,
   `e2e/board-map-picture.spec.mjs`.

   **As built (the UX review of 2026-11-19, I8).** The fog tool's first
   stroke also asked it in a folder of this computer, speaking of a
   server and players there are not. It is asked only at a table
   (`useFog.tsx`, as `mapPicture.tsx` already was): a solo folder never
   asks and shows no chip. The recommended default, applied as such.

   **As built (a video map, 2026-11-21; the maintainer's request of
   2026-11-19 and 2026-11-21, *"mapas animados … névoa que se move, luz de
   tocha tremulando natural, outros efeitos de ambiente"*).** A scene's map
   may be a **video file** (`mp4`, `m4v`, `webm`, `mov`;
   `verso_core::video_map`): its card is drawn as the video alone, as a
   picture card is (`videoCard.tsx`), **muted, looping, inline**, fitted as a
   picture (`object-fit: contain`, so its poster's tiles lie where it does).
   *Light*: it plays only while the window is shown, the card is on the
   screen (an `IntersectionObserver`) and "reduce motion" is off — then its
   first frame stays, paused (`videoPlay.ts`); a video map is never
   downloaded whole to be hashed for its anchor (its anchor names no hash)
   nor sampled for its brightness (a dark map).
   *Visibility — the server is the judge.* A video cannot be masked a tile
   at a time, so while its scene **hides anything** from a player (it is
   among the projection's fogged scenes, `Fogs::scenes`: painted fog that
   covers a square, or vision on, which starts covered out of sight), or
   names a players' picture, she is served **neither the video's bytes nor
   its path**: (1) the projection withholds the map node, as for any picture
   map, and now **every card naming the same video, and its poster, by
   file** (`Fogs::withheld_files`, `board_fog_items.rs`); (2) **every file
   path a table's file is judged on** (`campaign_serve::is_hidden_in`: the
   file route `/f/`, a link's reader, her device's listing and sync,
   `sync_read`) refuses the video and its poster to a player of the table —
   inside the table's root or not, **whatever else releases it** (a released
   note that links it) — read from the boards' files once per veil of the
   folder's state (`campaign_videos.rs`, `Veil::videos_with`); only a
   co-game-master of the board's table is served it; the game master is
   never judged by a veil. Where the scene hides nothing (no fog covering
   anything, no vision, no players' picture) the video is served as any
   card's file and plays for her too. *(Changed 2026-11-21: by the scene's
   own address, never its path — "As built (the real-app test of
   2026-11-21, B1 and I1)" below.)*
   *The poster* `[PROPOSED]` *chosen in the code* (the brief's default):
   the player is served a **still frame** through the masked tiles of T11b,
   unchanged: `table_fog_tiles` names the poster as the picture to cut
   (`table_fog_tiles.rs`, `scene_of`), a picture file **beside the video,
   `<name>.poster.jpg`**, its video's whole name (`Mapas/caverna.mp4` →
   `Mapas/caverna.mp4.poster.jpg`, so `caverna.webm` has its own; Fable
   2026-11-21 board-ui M12; a poster made before by the stem,
   `Mapas/caverna.poster.jpg`, is still read when the new one is not
   there and withheld with it, no file renamed;
   `video_map::poster_of`, its TypeScript twin `videoMap.ts`), **JPEG at
   0.9** (every web view encodes it; the longest side at most 8,192 pixels).
   **The game master's window makes it** when the server says the players
   need tiles and the poster is not there (`fogMapView.tsx`,
   `videoPoster.ts`): the video loaded, its first frame drawn on a canvas,
   written as a new file (never over another; `BoardHost.videoPoster`,
   `leaves/boardPoster.ts`), then cut and uploaded as any picture map. With
   no poster yet the scene's map stands *missing* for her — covered, fails
   closed — and an upload with no picture hash is refused. A replaced video
   keeps its old poster until the poster is deleted (`[PROPOSED]`: made
   once). The map-picture guard (`mapPicture.tsx`) is unchanged: it asks
   the game master to set the video "Does not see" as any map picture; the
   poster, which nothing links, is kept from the players by the rule above.
   *The desktop* `[PROPOSED]` *chosen in the code*: its own scheme
   (`verso://`, `http://verso.localhost`) answers no byte range, which a
   `<video>` asks; a video is read there once into memory (at most 256 MB)
   and played from that copy. A server's file route streams with `Range`.
   *(Changed 2026-11-21, the real-app test's I3: in the Mac app the game
   master's video map stayed on its first frame, while a browser played
   it. WebKit's media player (AVFoundation) loads a custom scheme's media
   by byte ranges — a probe of two bytes, then a piece at a time — and the
   copy in memory was the workaround for a scheme that answered none. The
   scheme now answers them: a single `Range` is `206` with only its bytes,
   at most 4 MB read from the disk (`verso_service::files::serve_range`,
   `protocol.rs`), a server's folder's file forwarded with the range closed
   at one piece (`remote.rs`, `capped_range`); `m4v` and `mov` carry their
   type. Every view plays the video straight from its address, no copy in
   memory and no 256 MB limit. Not seen on the Mac in this round (the app
   was not opened): a row of `manual-checks.md`.)*
   *Formats per platform*, as known, **not checked on the devices in this
   step** (each a row of `manual-checks.md`): **MP4 with H.264** plays in
   every view Verso runs in (WebKit on macOS and iOS, WebView2 on Windows,
   Chrome, Firefox, Edge, Safari); **WebM (VP8/VP9)** plays in WebView2,
   Chrome, Firefox and Edge, in recent WebKit on macOS (Safari 14.1 and
   later, as WebKit's notes tell), unevenly on iOS (recent versions only),
   and on Linux's WebKitGTK only with GStreamer's VP8/VP9 decoders
   (`gst-plugins-good`), where H.264 in turn needs `gst-libav` (or
   `-bad`/`-ugly`), not always installed. **MP4 with H.264 is the
   recommended format** (the lesson says so). `mov` is QuickTime: WebKit
   plays it, other views often not.
   *Canary* (`tests_board_video.rs`, seen failing with each rule turned off
   once: the file rule — the video listed to her device and served by the
   file route through a released note that links it; the withheld files —
   the projection named the copy card's video): a player of a fogged scene
   whose released note links its video is served no byte of it nor of its
   poster on the file route, her listing and her reads hold neither path,
   the map's answer names neither; the open scene's video beside it is
   served her; the game master is served all three files and the poster
   named as the picture to cut. The core's (`board_fog_tests.rs`): every
   card naming a fogged scene's video, and its poster, is withheld; with
   nothing hidden none is. No schema change; no contract change.

   **As built (the real-app test of 2026-11-21, I2).** A player's map
   went white mid-game after **Trazer todos** and a change of scene, no
   tile for more than 15 s, until a reload. Two causes in her window
   (`fogMapView.tsx`), none on the server: a tile answered *later* (the
   server's pace, [`MASKINGS_PER_SECOND`]) was to be asked again on a
   re-render, but the asking ran only when the view or the map changed, so
   with the view still it was never asked again; and a tile answered
   *none* while the server's fog or sight for her was a moment behind (her
   token's move landing, a reveal) was kept as none, keyed by her squares,
   which had not changed. Now a tick re-runs the asking; a tile is kept as
   none only when every square it reaches is covered in what she was
   served (`fogTiles.ts` `tileCovered`), else it is *missed* and asked again
   after 1, 2, 4, 8, then every 15 s (`missTile`); a call with no answer in
   20 s frees its tiles. While no tile is drawn yet she reads *Carregando o
   mapa…* (UX 2), never blank paper. The words of a scene whose tiles are
   not made yet no longer say the game master must open it (M15: he had it
   open, cutting): *O mapa desta cena está sendo preparado no computador do
   mestre, com a cena aberta lá.*

   **As built (the real-app test of 2026-11-21, B1 and I1).** A new video
   scene with no fog sent the player the video's path (a card "not found
   in the folder"), and once revealed the video appeared in her tree, a
   file never shared with her. *The scene's own address* `[PROPOSED]`
   *(the route chosen in the code; the maintainer decides)*: **the video's
   path never reaches a player, fog or none.** The core withholds every
   scene's video map node, every card naming the same video and its
   poster from every player (`Fogs::videos`, `board_fog_items.rs`), so the
   file rule above (`campaign_videos`) keeps the video from her listings,
   her device's sync, a link's reader and the file route whatever the
   fog. Where the scene hides nothing from her, `table_fog_map` answers a
   new state, **`video`**, with the map card's box and `video`, a path of
   the scene's own, `.verso-scene/<token>` (`scene_video.rs`): read as any
   file of the folder (`/f/` in a browser; `verso://` on the desktop,
   which asks the server's `/f/`), it names (account, folder, table,
   board, scene) — nothing of the video — one per account and scene for
   the server's life. **Every request is judged again** as the map's
   answer is (`table_fog_tiles::scene_video`): the account it was made
   for, its window still at the table, a board of the table she sees, the
   scene's map a video, nothing of the scene hidden from her (no fog that
   covers a square, no vision, no players' picture); else "not found". It
   is sent a piece at a time with a single `Range`, as the file route
   sends. Her window draws it where the tiles go (`sceneLayer.tsx`), and
   asks the map again when the scene's fog comes or goes, so **Revelar
   tudo** shows the video in her open window with no reload. *A new video
   scene starts covered* `[PROPOSED]` (UX 3 of the same test, built after
   the real-app UX critique, 2026-11-21): **Fazer uma cena** on a video
   covers it whole with one fog item, as a Watabou import is
   (`useFog.cover`), and says so. *Canaries* (`tests_board_video_open.rs`,
   seen failing with each rule turned off once — the core's rule: her
   board's data named the video; the route's judgement: the address served
   under fog): an open video scene names its video in none of her
   `read_text`, `read_file_text`, `list_files`, `list_entries`,
   `sync_state`; the file route refuses its path; the scene's address
   serves it with ranges; another player with her address, a made-up
   address, and the same address once the game master covers half the
   scene are refused. The core's (`board_fog_tests.rs`): the video map,
   its copy and its poster withheld with fog and without. **Contract
   change** (additive: `FogMapState::Video`, `FogMap.video`): deploy the
   server first; an older window reads the new state as no map it knows.

10. **Token vision.** `[PROPOSED]` per token `vision` (`range` in units or
    unlimited, `angle`; darkvision, item 11); walls stop it. *(Since
    2026-11-21 the dialog offers one field, darkvision, and no range: item
    11, "As built (one field, darkvision)".)*
    `[DECIDED 2026-11-15] Q5` where sight is computed — **(a), on the
    server** (the maintainer: *"A"*): a pure function in `verso-core` (no
    IO; the same code in the app-as-server, 0117). With it, **the projection
    itself (`see`, `shape_canvas`) moves from `verso-server` to
    `verso-core`** (I6) — **first, as its own step T0b** (N-I12) (built 2026-11-16:
    `verso_core::board_sight`): a pure
    move before T1, same tests, `board_sight_tests.rs` unchanged as the
    proof, so the steps that change the projection (T1, T4, T5 …) change it
    in one place — so the desktop's play view and player window show,
    through the contract (invariant 1), exactly what the server would serve,
    with or without a server. The player's shadow receives only the elements
    in sight, the explored map (Q18) and the sight outline to draw; nothing
    unseen is sent (Atlas sends walls and unseen vision tokens to the page).
    `[DECIDED 2026-11-15] Q5b` **when** — **both, configurable** (the
    maintainer: *"ambos, configurável, ah, deveria ser possível mover ou com
    as setas ou com wasd"*): a scene setting chooses **on drop** or **live
    during the drag** (**on drop by default, DECIDED 2026-11-17**; unlimited sight allowed with no forced range, measured on VM 107, a warning to the game master if heavy — decided the same day). Live, the drag's
    positions (a presence, Q14) are fed to the sight function at most 5
    times a second per account (Q19), and the drop is still the one edit.
    **Only judged positions feed sight** (N-B1): a drag position is fed to
    the sight function **only if the move from the last accepted position to
    it passes the same check as a drop** (walls, the scene's bounds, the
    pause; `judge_move`, item 5); a position that does not pass is ignored
    and sight stays at the last one that did; **explored memory and ghosts
    change only on positions that passed**. In a paused scene a drag is
    neither relayed nor fed (item 20). Said plainly: in live mode a token's
    sight stopping at a wall shows where the wall is, at 5 Hz — covered by
    the oracle he accepted (Q14b); the `[PROPOSED]` *"never says where along
    the path the wall stands"* holds for *on drop* only. Canary (T12): a
    drag through a wall serves nothing beyond it.
    A key press (arrows or `W A S D`, item 5) is a one-cell move judged as a
    drop; `[PROPOSED]` presses beyond the pace coalesce into one move,
    judged one cell at a time and stopped at the first refused (item 5).
    `[DECIDED 2026-11-15] Q7` whose sight — **(a)** (the maintainer: *"A"*):
    each player sees by their own tokens; the scene's switch "the party
    shares sight" is the *per party* value of the fog scope (Q4), beside
    *per player* (the default) and *per token*. The game master sees all,
    with the players' sight outlined.
    **The game master's token view** (Q4's answer): a click on a token shows
    the game master **only that token's sight** — its sight, and under the
    scope its explored memory and ghosts, as the projection would serve its
    player — until he clicks the ground, presses Escape or "See all". It is a
    view only, built on the projection in `verso-core`; nothing is served to
    anyone. `[PROPOSED]` (N-M9): he also sees each scope unit's ghosts and
    may remove one ghost (not only "Forget explored").

    **Fog and sight stay light** `[DECIDED 2026-11-16]` (the maintainer:
    *"essa parte da névoa tem que ficar esperto pra não pesar demais, usar
    algoritmos otimizados"*): a requirement on T11–T13, measured before each
    is accepted (the 1-core, 1 GB VM 107 and the phone). `[PROPOSED]` how:
    sight as a visibility polygon by an angular sweep over the wall segments
    (O(n log n)), only the segments in range taken from a spatial index of the
    scene's walls; computed again only when a token changes cell, a door
    opens or shuts or a wall is edited, cached by (token, cell, walls'
    version); explored memory a bitset of whole cells; what a player is sent
    the change of its outline and of its explored cells, never the whole map
    again; the fog drawn by the player's window from that mask on a layer of
    its own, only the part in view.

    **As built (T12, 2026-11-17): token vision.** *Measured first*
    (release build, Apple M3 Max, one core; `crates/verso-core/tests/board_vision.rs`,
    ignored tests run by hand; a dungeon of 100 × 100 cells of 70 units —
    rooms walled cell by cell, 180 doors, a pillar of 16 sides in each room,
    4,000 segments — and an outdoor scene of 4,000 short segments, one token
    stepping a cell at a time, 200 steps): the walls read into sight's
    buckets once per walls' text, **0.58 ms** (dungeon) and 0.66 ms
    (outdoor); **a sight at 6, 12 and 24 cells 17, 32 and 72 µs** in the
    dungeon (worst 36, 71, 121 µs), 32, 70 and 152 µs outdoors; **unlimited
    0.66 ms** in the dungeon and **1.16 ms** outdoors (worst 1.34 ms); the
    squares a step adds to explored written as a delta of 372–383 bytes in
    the dungeon, 423–868 outdoors; **the served squares the scene's node
    carries 1.4–1.6 KB** in the dungeon, 5–19 KB outdoors (19 KB unlimited,
    the fragmented worst case); **tiles masked again per step 1.7–2.2** in
    the dungeon, 4.7–16.4 outdoors (256-unit tiles). **A door toggled with
    20 tokens**: 2 of the 20 sights computed again, in **61 µs** at 12
    cells and 1.3 ms unlimited; their 20 sights cold 0.66 ms (12 cells) and
    12.5 ms (unlimited), put together and served 0.85 ms (6 KB); all kept,
    1–2 µs. Against a real server (`tests_board_vision.rs`, debug build): a
    player's one-cell move told her **1,376 bytes**, a door opened 1,912
    bytes. VM 107 and the phone: manual checks.

    *The core* (`verso_core::board_vision`, `board_vision_sweep.rs`, pure):
    a scene has vision when its `verso.scene.vision` is set (`{"scope":
    "player"|"party"|"token", "live": true, "ghosts": "off"}`; absent keys:
    per player, on drop, ghosts on); a token's vision is its
    `verso.token.vision` (`range` in the grid's units — `distance` units a
    cell of `size` — absent for unlimited; `angle`, 360 when absent;
    `facing`, 0 east, 90 south). The walls that stop sight are read once
    per walls' text, cut where they cross, put in buckets (at most 64 a
    side); the sight is an **angular sweep** over the walls in range and
    the range's box, the nearest wall found once per interval between two
    ends' angles, at its middle (no wall compared at an end); **the squares
    wholly in sight** are those of the fine raster (T11a's) whose centre is
    inside the polygon and that no edge of it touches, then inside the
    range's disc and the cone (N-B4). A sight is **kept** by the walls'
    hash, the raster, the place and the vision, and **the state of the doors
    that matter to it** — a shut door its outline lies on, an open door some
    of which is in sight — so a door toggled computes again only the sights
    it touches (512 kept, 24 MB at most). Triangular expansion stays in
    reserve. `darkvision` is T13's seam: read there, ignored here.

    *The projection* (Status 11 as decided 2026-11-17: shown = not
    painted-covered and (in sight or explored); DECIDED 2026-11-18 by the maintainer, replacing 2026-11-17 (the maintainer: *"a névoa pintada vencer a visão não faz sentido"*): shown = in sight now, or explored, or
    not painted-covered; built the same day, `board_vision::covered_of`):
    `Fogs::of_seen` lays a viewer's `Eyes` (per
    scene: the squares in sight now, in sight or explored, her ghosts) on
    the painted fog: the scene's node is served the squares covered to her
    (painted and neither in sight nor explored — her map's tiles masked by
    the same, item 9; a scene with vision never painted starts covered, item
    8), with `"sight"` (her squares in sight now, the same
    encoding) and `"ghosts"`; **a token** (not her own) is served only while
    its centre's square is in sight now, painted or not (an area he
    revealed, like explored, shows the map, never a token);
    **his other items** only while they lie wholly in sight now, painted or
    not; **a players'
    annotation** (T10b's author stamp) while it lies wholly in what she is
    shown. The scene's `vision` is served cut to its three settings
    (`canvas_scene::PUBLIC_VISION_KEYS`); a token's never. **With no eyes**
    — every path that does not ask the server for them — a scene with
    vision is covered whole but its node and her own tokens (fails closed),
    the reader's projection too (`canvas_secret`'s fog pass now holds a
    scene with vision).

    *The server* (`table_sight.rs`, `table_sight_cmds.rs`, schema **32**
    `table_ghosts`): each viewer's eyes are made from the room's entries by
    the scope's units — `p:<account>` (her tokens: those of notes she
    edits), `party` (the tokens of notes any player edits), `t:<token>` (each
    of her tokens; **a sheet granted later inherits its token's memory**,
    Status 12, the Access dialog says so) — their explored areas
    (`table_explored`) and ghosts. Memory is written only as a room's
    shadows are made or follow a change (never on a read path), a square
    only when wholly in sight. **A ghost** is made when a token served to a
    unit (centre in sight, painted or not since 2026-11-18, not secret, with a face)
    leaves that sight while it exists and is not secret: its id, its box
    then and its face then (name, picture, size); it goes when its place is
    in sight again, by *Reset fog*, or by the game master's hand. Every path
    with eyes: the room's shadow and the read-only shadow (so the player
    window, item 13), her edit's check (judged with the eyes her sight was
    made with: a move changes what she sees once taken), and the tiles. **The
    shadows follow** a door toggled, a live drag's place, a reset, a
    forgetting, a change of scope, a ghost removed (`collab::sight_changed`).
    **Live** (Q5b): `table_sight_drag`, at most 5 a second per account,
    feeds a place only when the move from the room's accepted place to it
    passes `judge_move` (walls, bounds, the pause; N-B1), answered only
    `taken`; a place stands 3 seconds without another, or until the drag
    ends. Commands, all through the contract
    (`verso_contract::table_sight`), Tauri commands, permissions, the
    harness: `table_fog_reset` (now clears the ghosts too) and
    `table_fog_forget`, `table_sight_scope` (the memories merged as the
    dialog says: to per party the union of all; to per player each player
    every memory she was served; to per token each token its own and its
    players'; nothing taken away), `table_ghost_remove` — **the game
    master's alone** (`Action::Pause`; a co-game-master refused, item 22) —
    and `table_sight_view` (his token view, or every player's sight; the
    game master's and a co-game-master's).

    *The window* (`board/vision.ts`, `visionDraw.ts`, `useVision.tsx`,
    `visionFields.tsx`, `visionStrings.ts`, `play/sightHost.ts`): a player's
    covered squares solid, her explored squares dimmed and hatched (not by
    colour alone), her ghosts faded with a clock and *Last seen*, drawn from
    one small picture of the served squares on the fog's own layer, only the
    part in view, again only on a fog message or a view change, on the
    board and in the play view, desktop and phone; her scene's sentence made
    only of what was served (*in sight A and B. Last seen: Orc*). The game
    master's *Token vision* in the scene's settings (who shares sight —
    asked first, saying who gains what, the table told before the setting is
    written — live, ghosts), a token's range, angle and facing (a note, never
    a refusal, for unlimited sight on a scene of 1,000 walls or more), *Reset
    fog* and *Forget explored* in the fog bar's ⋯ (asked first: devices keep
    what they hold), the players' sight outlined (hidden and shown again),
    and **his token view**: a token clicked shows only its sight as its
    player is served it, its ghosts each removable, until Esc, the ground or
    *See all*. A live scene's drag sends its place at most 5 a second. Lesson
    20 in both vaults; `e2e/board-vision.spec.mjs` (desktop and 390 × 844).

    *Canaries* (item 14's rows; `tests_board_vision.rs` against a real
    server, `board_vision_tests.rs` in the core): a token, a card and the map
    behind a wall are in no room message, base, `read_text`,
    `read_file_text`, sync, read-only shadow, nor served whole as a map;
    opened, only what is in the gap's cone comes, as a change of the room;
    shut, the token goes and **its ghost carries only its face then** —
    moved, renamed and given a bar after, nothing of it reaches her; **explored
    keeps the map, not the token**; **a live drag through a shut door or past
    a wall is never taken** and serves nothing beyond it, and another's token
    is never hers to drag; under per party a ghost of a hidden note's token
    carries no name of the note; her own move is taken and her sight and
    memory follow; reset, forget, scope and a ghost's removal refused to a
    player and to a co-game-master; no eyes, nothing but the node (the
    reader's projection too).
    *Guards seen failing*, each turned off once: a token's centre in sight,
    explored never showing a token, his items wholly in sight, the reader's
    projection holding a scene with vision, the live drag judged, a door
    toggled making the shadows follow, her edit judged with her eyes, the
    ghost's face cut, the doors that matter in a kept sight, and the scope
    and ghost removal the game master's.

    *Chosen in the code*, `[PROPOSED]`, his to confirm: (1) **the outline is
    served as squares** (her squares in sight, 8 units), not as a polygon: a
    polygon would carry the walls' shape under his painted fog and weighs up
    to 30 KB unlimited; (2) **the scene's node carries her whole served
    squares** at each change (1.4 KB a step in the dungeon, up to 19 KB
    outdoors unlimited), the explored delta kept only on the server's side
    (372–868 bytes a step written); a delta channel to the window is not
    built; (3) a token shown by its centre's square (a token against a wall
    would never be wholly in sight), his items only wholly in sight now
    (item 15: nothing that may have changed), a players' annotation in
    explored too; (4) a token with no `vision` sees all around without
    limit, a range of 0 nothing, a vision it cannot read nothing; a
    `vision` of a scene it cannot read is per player, on drop, ghosts off for
    anything but absent; (5) walls of kind `light` and `move` do not stop
    sight, an unknown kind does; a wall through a token's centre stops
    nothing; (6) a ghost is always served its frozen face, never the note's
    present face to one who reads the note; which tokens a unit was served
    is kept in memory, so after a restart the first departure leaves no
    ghost; (7) the token view of a token per player shows the memory of the
    first player who moves it; (8) the read paths that ask no eyes —
    `read_text`, `read_file_text`, sync, history, share and link readers,
    the index, `board_preview` — serve a scene with vision covered whole,
    and a player's file laid over while the game master is away (her
    window's `collab_canvas`) is judged without eyes, so an annotation of
    hers in a scene with vision is refused on that path (the room's path
    takes it); (9) a change of scope merges by union and keeps the old
    units' rows; (10) reset, forget, scope and a ghost's removal asked as the
    pause; a live place stands 3 seconds; (11) the window's heavy-sight note
    from 1,000 walls with unlimited range (VM 107 not measured yet).

    **Who sees through a token.** `[DECIDED 2026-11-18]` (the maintainer,
    testing as game master: token vision configurable on the token by the
    game master): the token's `verso.token.vision.who` — absent, the note's
    editors (the rule until now); `"players"`, every player of the table;
    `"gm"`, no player; an array of account ids, those players only. Kept in
    the token's `vision`, never served (`canvas_token`'s allowlist). **As
    built (2026-11-18)**: `board_vision::through_of` reads it (anything it
    cannot read is the game master's alone, fails closed); the server's
    sight per viewer, the players' outline and the token view's memory
    follow it; under *per party* a token of chosen players keeps a memory of
    its own, seen only by them, never merged into the party's by a change of
    scope. The token's dialog: *Este token dá visão* (off is `range: 0`,
    which the core already reads as seeing nothing; on again gives 12 cells
    in the grid's units) and *Quem vê por este token* (Quem edita a nota /
    Todos os jogadores da mesa / Jogadores escolhidos, a checkbox per player
    of the table / Só o mestre). Canaries (`tests_board_vision_who.rs`, the
    three scopes): a player not in the list never receives that token's
    sight, the card in it, a token in it nor a ghost it makes; `"gm"` gives
    no player sight and his token view still works; `"players"` gives every
    player its sight. Guards seen failing: the old rule, the outline by the
    old rule, a chosen token's sight given to the party. Sight per step
    measured unchanged (12 cells 26 µs, unlimited 0.63 ms in the dungeon).

    **As built (2026-11-18): vision turned on while sessions are open.** On
    the QA server a scene given vision answered *"no scene with vision on
    this board"* until both sessions signed in again. Cause: a room no
    window of the whole board had drawn into (players first, the game
    master's window on a folder synced from his Mac, or the room made again
    after the file changed on disk) held no elements, and every sight path
    read only the room. Now an unseeded room's scenes are read from the file
    it was made from with what the room took since laid over it
    (`collab_players_fog::vision_entries`), for a player's join, her view
    following the room and `collab::board_entries`. Canaries
    (`tests_board_vision_turned.rs`): vision turned on through the room and
    by a device's `sync_put`, nobody joining again — the token view, the
    outline and her sight answer. Two leaks found on the same real server
    and closed: a player's board kept drawing elements the room took away
    whole (`boardRoom.pullNow` returned early; now the board deletes them,
    nothing sent back), and her server-side copy kept her own echoed
    versions of an element no longer shown (now every key of it goes,
    `collab_players_fog::dels_of`); each canary seen failing.

    **The token view in Jogar** (2026-11-18, the maintainer: as game master
    in Jogar a click on Bia showed only her panel): T12 built the token
    view on the board only, and P0 made Jogar the table. Now a click on a
    token in Jogar shows its sight there with its chip *Vendo como Bia ·
    Ver tudo* in Jogar's own layer (the board's lay under the hidden
    canvas); the painted veil is not drawn under a token view (its squares
    hold the painted fog already); the chip says why a view shows nothing —
    the token sees nothing (its range); its second reason, *what it sees
    lies under the fog he painted, which wins over sight* (the QA world's
    *cover all* did exactly that), went with Status 11 as DECIDED 2026-11-18 by the maintainer, replacing 2026-11-17 (the maintainer: *"a névoa pintada vencer a visão não faz sentido"*): his painted fog no longer hides what a token sees. *Visão dos jogadores*, the players' sight
    outlined, is a switch on the table's bar in both modes.

    **Solo and local play.** `[DECIDED 2026-11-18]` (the maintainer:
    *"Deveria funcionar sem servidor. E se eu tiver jogando solo?"*; and
    *"mesmo se tiver servidor, eu como mestre vou usar o app local enquanto
    os jogadores batem no servidor"*, *"pra mim tem que funcionar local
    TAMBÉM"*): token vision works in a folder of this computer with no
    table — the same pure sight in the app's host (Q5's *"the same code in
    the app-as-server"*), the explored squares and ghosts kept outside the
    folder as item 8 says for a local folder; at a table, whether the game
    master's window is on the server's folder, on a folder of his computer
    synced with it, or on the web, the server judges and the window shows
    what it serves (the host's solo commands are never asked there). No
    accepted decision is contradicted: the player is the game master, so
    the window holding the whole scene shows him no more than he has.
    **As built (2026-11-18).** *The core* (`verso_core::board_solo`, pure):
    from the scene's elements as the window holds them (its frame, tokens
    and fog strokes — nothing else of the board is sent), a scene id, an
    optional token and a memory: *explore* (the party's sight, the memory
    written), a token's view, or the party's outline (nothing written). The
    rules are the server's (Status 11 as decided 2026-11-18: covered is painted and neither in sight nor explored; ghosts as item 10; doors as the file
    starts them, a local folder keeping a door's state in its file).
    *The store*: `verso_index::play`, a key→blob SQLite beside the index
    (`<index>.play`, 0600, as the fog's tiles), keyed (board, scene); not a
    cache — written synchronously, not excluded from backup, since it holds
    the only copy of what was explored. *The host*: `board_solo_sight`
    (path, scene, elements, token, explore) and `board_solo_clear` (reset,
    forget, one ghost), in `app/src-tauri/src/solo.rs`, `build.rs` and the
    capability; refused on a window on a server's folder, never forwarded
    to a server, refused to a paired phone (`local::allow`); bounded at 4 MB
    and 20,000 elements. *The window*: in Jogar a scene with vision opens in
    **Explorar** — only what the party sees, the rest covered, explored
    dimmed and hatched, the tokens out of sight not drawn, asked of the host
    a moment after the scene's tokens or fog change — and *Explorar* off
    shows everything, to prepare; the token view, the outline, reset,
    forget and a ghost removed as at a table. **The quick switch**:
    *Visão dos tokens* on the table's bar of a scene with tokens and no
    vision writes, as one step of the board's history, the scene's vision
    and, for the party's tokens with none, a range of 12 cells in the grid's
    units (18 m at 1.5 m), the party marked. *Measured* (release, M3 Max,
    one core, a call end to end — the elements read, sight, memory, the
    answer): the test world (2048 × 1536, 40 walls, 5 tokens) 0.12 ms a
    call (worst 0.38 ms, first 0.99 ms); T12's dungeon of 4,000 walls 1.30
    ms at 12 cells and 1.59 ms unlimited (worst 2.42 ms); the answer 112 B
    and 2.2 KB, the memory 716 B. VM 107 and the phone: manual checks.
    *Chosen in the code*, `[PROPOSED]`, his to change: (1) **the party** is
    the scene's tokens marked `verso.token.party: true` (*Do grupo* in the
    token's dialog, solo play only), and when none is marked every token
    with no public name (a game master names publicly what players must not
    know by its note: the monsters); a server ignores the mark (`who`
    decides there); (2) a token outside the party is drawn in Explorar
    while its centre's square is in sight, painted or not (2026-11-18), and
    not secret — no public face needed — and a ghost's face is its public
    face, else its note's file name; (3) Explorar is on by default when a
    scene has vision, per window, not kept; (4) a scene whose size changed
    drops its explored squares; a board renamed starts with no memory; (5)
    reset forgets the tokens last seen too; (6) a folder synced with a
    server but at no table plays solo.

    **As built (2026-11-18): the outline smooth, the edge soft** (the
    maintainer: *"o raio de visão está todo quadriculado"*). (1) *The game
    master's outline of the players' sight* is drawn along the line of sight
    (`app/ui/src/board/sightShape.ts`, a port of the core's sweep, line for
    line: the walls read as the core reads them, the doors as played; the
    shape cut by the range's disc and the cone). Which tokens are the
    players' is the server's to say, so the squares served choose them (a
    token whose squares wholly in sight lie in the players' served sight;
    at a table a token whose `who` is `gm` never; in solo play only the
    party's); **a served square no shape holds is still drawn as a square**,
    so the outline never shows less than the players are served. Players
    still see exactly the squares they are served. *Measured* (node, M3 Max,
    4,000 walls and six tokens): 1.5 ms a redraw when one token moved a
    cell, 5.9–6.7 ms with nothing kept. (2) *The soft edge* is drawn only
    (`softMask.ts`): a player's fog, the token view and solo Explorar grow
    each kind's squares and blur them by about a fine square on the clear
    side only; **every pixel of a served covered square, and the pixel
    round it, stays solid** (nothing covered is drawn lighter), what is
    served is unchanged. *Measured*: 0.4–2.3 ms per mask build.

    **As built (the UX review of 2026-11-19, I7): the players' sight seen
    along the walls.** In solo Preparar *Visão dos jogadores* was on and
    looked dead. The outline was drawn (its faint tint, and its edge where
    the range's circle cuts a room), but its edge runs mostly along walls,
    and the walls' own lines were drawn over it and hid it. The board now
    draws the players' sight outlined after the walls (`sceneLayer.tsx`,
    `useVision.tsx` `over`), so its edge lies over the wall's line; a token
    view's mask stays under them. An e2e reads the orange edge on a wall's
    own line; the real Cripta in the harness shows it along every wall of
    the party's rooms.

    **As built (the teleport view fixes, 2026-11-18).** "Vendo como" a token
    in Jogar draws only the tokens that token sees (its centre's square in
    the sight shown, never a hidden one, the token itself always;
    `seeingAs.ts`, the server's rule). A token the game master has just put
    on the board is selected but does not take his view. *The soft edge* is
    a bell blur on both sides of each kind's squares, a square wide, read
    through a soft step, so the edge runs along the middle of the staircase
    and a round one (a token's range, a wall's shadow) no longer steps a
    whole fine square at a time (0.05 of a square, 4 pixels a square, where
    it was 0.28); every pixel of a covered or explored square, and the pixel
    round it, is still solid.

    **As built (the camera, the map locked, the straight edge, the sight
    with the token, 2026-11-18;** items 9, 10 and 13; the maintainer's four
    reports from the Mac app in solo play, the Torre at x = 2304**).**
    *(1) Pan anywhere.* A table tool's layer took the press, so Excalidraw's
    pans (Space held, the middle button, its hand tool) never reached the
    board over a scene, and Jogar panned only with a plain drag off a token.
    Now Space held with a drag, and the middle button, pan in Jogar wherever
    the press is, a token too (`playView.tsx`); over every tool's layer
    (walls, ruler, fog, teleports, the grid's alignment) Space, the middle
    button and Excalidraw's hand tool pan the board (`boardNav.ts`), a pin
    never takes a press while Space is held; Space as a tool's key (act at
    the keyboard's cursor) is told to the layer on its release, when no pan
    was made, so holding it never places a wall. `[DECIDED 2026-11-18]`
    (the maintainer, "como Figma") **the wheel**: in Jogar and over every
    table tool a trackpad's two fingers pan; a pinch (Ctrl with the wheel,
    as macOS sends it), a mouse's wheel and Ctrl/⌘ with any wheel zoom about
    the pointer. One function, `boardNav.ts` `wheelView`; a trackpad is told
    from a wheel by the event's own fields (`fromTrackpad`: a sideways part,
    `wheelDeltaY` = −3 × `deltaY` in WebKit and Chromium against a multiple
    of 120 a notch, Firefox's lines, a fraction with no older field), unit
    tested over written sequences of each browser's events (no device was
    recorded: a manual check). Off a tool the board's wheel stays
    Excalidraw's.
    *(2) The map locked to its walls at every zoom.* The cause on the board:
    a picture alone was laid out over its element's box grown by the
    stroke's cover (half the stroke and a unit each side, `cards.tsx`), so
    a map stood up to a unit and a half off its walls, grid and fog — 30
    pixels at 2000 %, the maintainer's shot; it grew with the zoom and went
    away zooming out. Now the picture is laid out at its element's own box
    and the cover round it is the card's paper. And WebKit (the Mac app's
    engine; Chromium never did it) drew a picture card under a large CSS
    `zoom` squeezed across: at 800 % the map's drawn wall across showed 34
    pixels thick, crisp, where it is 96 — the pixel test found it before and
    after the box fix, its layout boxes all exact. A picture alone is now
    laid out at the size it is seen, in the screen's pixels with no CSS
    zoom (it has no text to keep sharp), and a card past 4,096 pixels is no
    layer of its own (`is-huge`). In Jogar the canvases (grid,
    fog, walls, teleport discs) were drawn on the next animation frame while
    the map, tokens, cards and plates moved with the commit: they are drawn
    in the same commit now, before paint (the door buttons with them); and
    the map and a player's tiles are placed in the stage's own pixels, not
    scaled by a transform (WebKit paints a scaled layer once and stretches
    it), with `object-fit: contain` as the board draws it. The board lays the
    original over a picture's 800-pixel copy once the copy would be
    stretched by the card's own width (a 1,400-wide map from 57 %, where it
    was 190 % for every card). Pixel test (`e2e/board-camera.spec.mjs`,
    WebKit and Chromium in Docker): the map's drawn wall against the cyan
    wall line at 100, 300 and 800 % in Jogar and 100, 300, 800 and 2000 %
    on the board, within 1.5 px, along both walls, and the drawn wall as
    wide as the zoom makes it, near the map's corner (x = 100 of 1,400):
    before, the board failed from 300 % in WebKit and Chromium (the drawn
    wall 3.5 px off its wall line; 1.3 units, growing with the zoom), and
    the copy was drawn at 100 %; after, every zoom passes in both.
    **As built (the map drawn for the view, the triage of 2026-11-19,
    item 5).** In the real Mac app (WKWebView, the page at
    devicePixelRatio 0.9) the map stood off its walls from 1400 % on the
    board (160 units off at 1600 %, another room at 1800 %) and at 1585 %
    in Jogar part of it was not painted, while its `<img>` box was right to
    0.02 px: WebKit paints the wrong pixels of a picture laid out at about
    25,800 × 19,400 device pixels or more (right at 23,962 wide, wrong at
    25,805). The harness's WebKit never showed it. *Chosen:* a picture is
    never laid out larger than the view. Once a picture card would be
    laid out wider or taller than the view, and always for Jogar's map,
    the part in view is drawn into a canvas that size, in device pixels,
    from the picture's own pixels (`drawImage` with a source and a
    destination rectangle; `board/pictureCut.ts`, pure, and
    `board/pictureView.tsx` on the board). The canvas sits in the card,
    on the cards' plane, under the same transform as every card, and is
    drawn again in the very call that moves the plane (`ViewWatch`), at
    most once a frame; a picture wholly in view, only moved, gives the same
    cut and is not drawn again. The `<img>`s stay, unpainted
    (`visibility: hidden`), for their loading, name and menu, and are
    decoded before the first draw. The original replaces the 800-px copy
    as before (`close`). An SVG keeps its own path (`Sharp`), and a cropped
    picture its box (not changed: a crop laid out past the view at a high
    zoom is still a risk). The tiles (a large map's, ADR 0090, and a
    player's under fog) drew their coarsest level as one tile the size of
    the whole map: the level beneath is now the coarsest whose tiles are
    laid out no larger than 8,192 device px (`coarseLevel`). *Measured*
    (Docker, e2e `board-map-view`, Chromium and WebKit): at 300, 800 and
    1800 % on the board and 300, 800 and 1600 % in Jogar the canvas is no
    larger than the view and its pixels, and the screen's, are the
    source's at the camera (a mosaic of 8-px blocks, each its own colour);
    a pan at 1800 % draws in a median under 1 ms in the harness. The
    real app is the judge: `~/.cache/verso-kit/zoom-check/zoom-check.sh`
    measures the painted map against the camera (and so the walls) in
    window shots, and where in the map its pixels come from.

    *(3) The straight edge of sight* (`sightEdge.ts`; "essa visão de escada
    não dá pra ser linha reta?"). A player's picture may show nothing her
    squares in sight do not hold (her tiles are masked by squares, as
    before), so her edge runs along **chords** of the squares' staircase:
    each run replaced by the longest line that stays in her squares (a
    closed region) within 1.5 squares of every corner it skips (a corridor
    seen through a door is never cut off), the corners cut twice; between a
    chord and the staircase she is drawn what lies beyond (solid next to
    covered, dimmed next to explored), and every pixel of a covered square
    and the pixel round it stays solid, nothing outside her squares in
    sight changes (unit tested over random layers). No contract or server
    change: the served outline the gate asked about was weighed and not
    built — with tiles masked by squares a served polygon could only be
    drawn shrunk inside her squares, which the chords already are, so it
    would add a contract field for no straighter line. The game master's
    token view and solo Explorar draw the edge along the true sight swept
    in the window (`sightShape.ts` `edgeShapesOf`, the core's sweep, cut by
    the range's disc and the cone) over the squares answered; a square in
    sight no polygon holds keeps the chords. *Measured* (node, M3 Max, the
    picture's build, before → after): a room of 50 × 50 squares and a sight
    of 11, 0.34 → 3.3 ms; 200 × 200 and 60, 2.2 → 9.7 ms; 512 × 512 and 105,
    9.3 → 23.9 ms — once per change of the served squares, never per
    frame. Straightness (the edge's farthest point from a line, at four
    levels of its fade): a run-and-step staircase (slope 0.15) 0.33 → 0.07
    of a square, slope 0.4 0.14 → 0.09, slope 0.75 0.19 → 0.18. Per frame nothing changes: one
    picture, one `drawImage`.
    **As built (every edge of the dark straight, the phone test of
    2026-11-22).** The maintainer, on a player's phone in a dark scene:
    "faz a luz bonita em linha reta e a porra da escuridão quadriculada".
    The chords above straightened the edge of her sight alone; the edge of
    what she never explored, her light's edge along a wall's shadow and
    her sight's lift of the darkness were still drawn from squares (her
    light one pixel a square, scaled). *Chosen in the code* `[PROPOSED]`:
    the same chords for each — what is covered is solid outside the chords
    of the squares not covered (`sightEdge.ts` `straightRegion`, in
    `visionDraw.ts` `layerImage`, so the game master's views of her squares
    too); her light and her sight's lift are pictures of a few pixels a
    square cut along the chords of her lit (or seen) squares, the falloff
    read smoothly between lit squares alone (`lightEdge.ts`; at most about
    1.5 million pixels, fewer pixels a square on a large scene). Nothing is
    served differently and nothing is drawn wider: a pixel is lit or
    cleared only inside her squares' chords (the light's old smoothing had
    spread it half a square out). Measured: a diagonal shadow's edge on the
    page strays 0.7–0.9 px from one line (7 px before, a staircase of
    16-px squares; `e2e/board-dark-edges.spec.mjs`, Chromium and WebKit,
    computer and phone); `test/darkEdge.test.mjs`. The fog drawn before a
    move stays until the new squares are decoded, and each map tile until
    its new one comes (`useFog.tsx`, `fogMapView.tsx`; a frame of the
    board's paper flashed where she never looked, held by
    `e2e/board-move-flash.spec.mjs`); her decoded pictures are no longer
    kept one a move.
    *(4) The sight lands with the token* ("o contorno vai na frente, depois
    o token"). A new sight picture fades in from the one before over the
    tokens' glide (`visionDraw.ts` `drawMask` with a key, `glide.ts`
    `glidingUntil` and `ease`): the two mixed exactly (each at its share,
    added), ending when the last token on its way lands, at least a glide's
    140 ms, never computed again per frame; with reduced motion at once.
    The same path draws a player's fog, the game master's token view and
    solo Explorar, on the board and in Jogar, so a player's own step and a
    remote viewer's move fade alike. Solo play asks the host at once, one
    ask at a time with the last change asked next (it waited 120 ms), and
    writes each element's JSON once per version (a frame of 4,000 walls was
    written again at every step). Sampled every 20 ms on the page's clock
    (solo, a key step, the token's way done against the sight's): before,
    0.33 against 0 at 60 ms, 0.93 against 0 at 120 ms (the sight came
    after a 120 ms wait and then all at once); after, 0.26/0.26, 0.60/0.60,
    0.89/0.89, both whole at 160 ms (WebKit and Chromium). A frame of
    Jogar's canvases (Chromium in Docker, 1156 × 855, software drawing):
    0.2 ms at rest, 2.3 ms while a sight fades (two pictures and their mix,
    for a glide's 140 ms).
    *(5) Gate B2 in solo Explorar.* Explorar drew the teleport points over
    the veil as the game master sees them; now the party is drawn what a
    player is served (`SceneFog::shows_point`): a point shown to the
    players, on a square not covered — in sight or explored — under the
    fog, never a hidden one (`solo.ts` `explorePoints`, from the squares
    the host answered; a canary over every square, `test/solo.test.mjs`).

    **`[DECIDED 2026-11-19]` The game master's view: fog mode, no hatch**
    (the maintainer, from his test of 2026-11-19: *"que ideia brilhante
    essa de fazer tudo ficar ruim de enxergar e ter essas linhas
    diagonais"*; *"essas linhas diagonais infernais, tira essa porra"*;
    *"eu como mestre vejo tudo… não deveria ter botão de Explorar, nem
    névoa cobrindo tudo, nem linhas diagonais; está lotado de botões
    redundantes"*). It replaces, for the game master and a co-game-master
    only, the GM veil always shown (P0-7's 0.62, hatched; item 8), solo
    *Explorar* and its "on by default" (chosen in the code (3) above), and
    the *Visão dos jogadores* switch (I7 above). What a player is served and
    drawn is unchanged: covered stays solid in her window; no served data
    path changed.

    | | No token picked | A token picked (his or a player's) |
    |---|---|---|
    | **Fog mode off** (the default) | The whole map, clear, no fog at all. | The whole map, a translucent shade outside what that token sees: how far it sees. |
    | **Fog mode on** | The fog as the players have it, translucent: at a table every player's put together (painted fog and sight, Status 11), in solo play the party's (sight, explored, revealed). | Solid, exactly as that token's player sees it ("como se eu estivesse controlando o token selecionado"): covered opaque, explored dimmed, in sight clear. |

    - **One switch, *Modo névoa* / *Fog mode***, an icon on the table's bar
      in Preparar and Jogar, solo and at a table, in the same place and
      order on every size; offered where a scene has vision or painted fog.
      *Explorar* and *Visão dos jogadores* are gone from the bar, and the
      fog bar's ⋯ has no "show/hide the players' sight".
    - **No diagonal hatch anywhere** in his views, nor in a player's
      explored squares: plain tints, told apart by how dark they are, not
      by colour. A test fails on any pattern, hatch value or diagonal pixel
      rule in the painters (`test/fogLook.test.mjs`).
    - **His painted strokes** are drawn only while he paints them (the
      *Névoa* tool: a light tint and the amber edge, the map read through)
      or in fog mode (as the players are served them, translucent; in a
      scene with vision the players' fog is drawn from their sight instead).
      The rule that a never-painted scene with vision starts covered stays
      true for the players; he sees it only in fog mode.
    - **A token picked is the view, with nothing written** (the
      maintainer, of the chip: *"por que tem tudo isso escrito?"*): no
      *Vendo como … · Nenhum fantasma · Ver tudo* bar and no tip under it,
      on the board and in Jogar, on every size; the token's ring says whose
      view it is. Esc, a click on the ground or another token ends it. A
      screen reader is told once, politely, *Visão de Ana* / *Ana's view*;
      a token that sees nothing is said on the status line. A ghost is no
      longer removed one by one (the bar held that button): *Recomeçar a
      exploração* forgets them. **Any table tool opened** (Régua, Paredes, Névoa, Grade,
      Teleporte) puts the token view away, so the ruler never darkens or
      fades the tokens; Esc then closes the tool, and the view's tip never
      covers a tool's hint bar.
    - **In a scene with vision "Cobrir tudo" did nothing to see** (*"não
      faz porra nenhuma"*: painted cover never hides sight). The bar's ⋯
      offers there *Recomeçar a exploração* / *Reset exploration* instead,
      asked first: the explored squares and the ghosts forgotten, everything
      covered again but what the tokens see now (the server's
      `table_fog_reset` at a table, `board_solo_clear` in solo play; the
      fog bar's *Reiniciar a névoa* renamed to it). In a scene without
      vision *Cobrir tudo* stays. Only the action that does something is
      shown.

    **As built (2026-11-19).** *The hatch removed first*, on its own
    (6d446ad9): the veil one plain tint and the explored squares one plain
    half tint. *The tints* (`softMask.ts` `Look`, chosen on the swamp and
    crypt maps of his test folder so that a typical map stays readable):
    a player's own and the fog-mode token view `SOLID` (covered 255,
    explored 128); fog mode with no token `SHADE` (covered 153, explored
    77); fog mode off with a token `REACH` (102 outside its sight); his
    strokes while painting 0.35, in fog mode 0.6 (`fogDraw.ts`). *The
    players' fog at a table* is every player's token's view asked of the
    server (`table_sight_view`, one call a token, a moment after the room
    changes): covered where every one is covered, in sight where any sees;
    with no player's token in the scene, all covered. In solo play it is
    the party's, asked with `explore` (the memory written, as Explorar
    did); Jogar draws it through token vision, the party's teleport
    points and ghosts kept from the host's answer, every token drawn (the
    fog is translucent to him) unless a token is picked. Its sight's edge
    is one thin line along the line of sight; the amber tint over the sight
    is gone (what they see is clear). *The token view*: `useVision.tsx`
    puts it away when `editing` turns on, which now counts the ruler, the
    scene's settings and the teleport tool (`sceneLayer.tsx`).

11. **Dynamic lighting** (light sources, darkness, darkvision, time of day).
    `[DECIDED 2026-11-15] Q10` — **(b), planned together** (the maintainer:
    *"B"*); it is step T13, after vision. `[PROPOSED]` design:
    - **Light sources**: a light carried by a token (`verso.token.light`:
      bright and dim radius in units, angle, colour) or placed in the scene
      (`verso.scene.lights`, relative to the scene); walls whose `blocks`
      include `light` stop it (item 7). A light carried by a token withheld
      from every player (secret, or under the painted fog of a scene with
      no vision) lights nothing a player is served — no square of her
      sight, no glow, no bright core — the game master's window still
      draws it: `[PROPOSED]` *chosen in the fix* (Fable 2026-11-21 server
      B1), as its glow's core, centred on the token, gave its place away.
    - **Darkness and time of day**: per scene a light level the game master
      sets (`verso.scene.light`: daylight, dim, dark, or a time of day).
    - **Darkvision and other senses**: per token a range within which
      darkness does not hide (`vision.darkvision`). **One field,
      darkvision**, **DECIDED 2026-11-21** (the recommended default, built when the maintainer asked to finish the implementations; he accepted it on his question page, item 68) — the token's dialog
      offers *Visão no escuro* / *Darkvision* in its Vision section in place
      of the range, and no range (*As built (one field)*).
    - **What a player sees**: ~~their sight (item 10) narrowed to what is
      lit or within their token's darkvision~~ — **replaced, DECIDED
      2026-11-20 by the maintainer (A)**: *the only thing that hides a lit
      place is a wall*, and only in a scene with character vision; a light
      shows what it lights to a token that has it in line of sight, **even
      beyond that token's own range** (a torch-lit room seen down a
      corridor, as Foundry); an unlit place is seen only within darkvision;
      in a scene without character vision lighting is visual only
      (darkness and glow) and hides nothing. **By day, DECIDED 2026-11-21
      by the maintainer**: a token sees everything in its line of sight,
      no range; only a wall hides, in a scene with character vision
      (*As built (daylight)*). Computed on the server by the
      same pure function in `verso-core` (Q5), the server the judge.
    - **Secrecy: lights are like walls, never served raw.** A player is
      served only the outline of what their tokens see, lit or dim, as part
      of their sight outline; never a light source's position, radius or
      colour, a light outside their sight, another token's light or senses
      — only its effect on what they are served. (~~or the scene's darkness
      setting~~: **DECIDED 2026-11-20 (B), the level is not a secret**: a
      player is served how dark the scene is, as a number, to draw it; never
      the level's own key or words.) Rows in items 1 and 14. Said plainly (N-M7): a lit outline
      implies its source — the arc of a light spilling through a door tells
      where the unseen light stands. Fiction allows it; whether it is
      accepted is `[OPEN]` for him, with T13. Fallback if lit sight is too
      costly live: lighting recomputed on drop only.
    - **Bounds**: a bound on light sources per scene and on the cost of the
      lit sight, figures proposed and measured in T13 (Q19's list carries
      none); measuring first, on VM 107 and the maintainer's phone.

    **As built (T13, 2026-11-20): dynamic lighting.** Branch
    `feat/lighting`. No schema change, no contract change (no new command):
    the server judges, so **deploy the server first** — an app against an
    old server shows a dark scene as daylight (nothing leaks: the old
    allowlist already serves none of the new keys).

    *Measured first* (release build, Apple M3 Max, one core;
    `crates/verso-core/tests/board_light.rs`, ignored tests run by hand).
    The sizes were set from real maps (research of 2026-11-20, sources
    below): a Dungeondraft/Universal VTT export holds 30–350 walls and
    0–40 lights (Evermist's `cave-map.dd2vtt`, 65 × 39 cells: 351 walls, 40
    lights); a large Foundry scene 1,632 walls and 53 lights (the Map
    Splitter example); Atlas VTT's own cost scene 1,000 walls and 40 lights;
    an unsimplified cave 10,000–20,000. A move is a party of six tokens of
    12 cells, one carrying a torch of 8 cells, stepping one cell: the lit
    squares made again (the placed lights kept, the torch computed) and the
    six sights narrowed.

    | Scene | Walls | Lights | Light walls read | All lit, cold | A move, mean (worst) |
    |---|---|---|---|---|---|
    | typical, 4 × 4 rooms | 400 | 30 | 0.06 ms | 0.34 ms | **19 µs** (104 µs) |
    | large, 7 × 7 rooms | 2,000 | 60 | 0.29 ms | 1.19 ms | **44 µs** (189 µs) |
    | stress dungeon (T12's) | 4,000 | 30 | 0.63 ms | 0.59 ms | **35 µs** (172 µs) |
    | stress dungeon | 4,000 | 100 | 0.61 ms | 2.21 ms | **74 µs** (102 µs) |
    | stress outdoor | 4,000 | 30 | 0.63 ms | 1.34 ms | **56 µs** (437 µs) |
    | cave | 20,000 | 60 | 4.58 ms | 2.85 ms | **79 µs** (385 µs) |

    A door toggled with 100 lights in 100 rooms (4,000 walls): the lit
    squares again in 62 µs (kept, 45 µs: only the lights the door touches
    are computed). Most of a move is putting the kept lights together
    (70 µs of 74 at 100 lights); a sight narrowed is one word-wise `and`.
    Against T12's per-step sight (26 µs at 12 cells) lighting at most
    triples a move's cost at real sizes and stays under 0.1 ms; at a
    phone-class core 5–10 times slower, under 1 ms. **The algorithm chosen
    by the measure**: each light is a sight of its own — T12's angular sweep
    (`sight_of`, kept by its place, reach, walls and the doors that matter)
    over the walls that stop light — so no new geometry is built and a
    torch carried one cell computes only itself; the lit squares are the
    lights' squares put together once a round (`VisionScene::lit`), and a
    token's sight is narrowed to them (or its darkvision) in its own window
    (`VisionScene::lit_sight`, `board_light::narrow`). The fallback the
    item names (*lighting recomputed on drop only*) was not needed. VM 107
    and the phone: manual checks.

    *Compared* (the maintainer, 2026-11-20: compare with Atlas VTT and
    Foundry VTT; Atlas's code read, none copied; Foundry's public
    documentation only, ADR 0009):

    | | Where and how | Cost and limits | What Verso does lighter |
    |---|---|---|---|
    | **Atlas VTT** (Obsidian plugin, AGPL-3.0 since 0.1.7; [repo](https://github.com/atlas-vtt/atlas-vtt), commit 6faf59e9) | in the window only, no server; a light's polygon by rays cast at every wall end (`src/app/vision/visibility.ts`, a culled sweep in `culledSweep.ts`), walls in a uniform grid (`wallGrid.ts`); each light kept until it moves or the walls near it change; lights put together on the GPU into a light map (`pixi/lighting/engine/PolygonLightMap.ts`) | light-map textures of 100–270 MB on large maps (`engine/LightingEngine.ts`); its cost scene 1,000 walls, 40 lights (`engine/__tests__/costScene.ts`) | no GPU and no texture: squares of 8 units as bits (a light's window, kilobytes); computed once on the server for every viewer, the phone draws only what it is served; walls and lights never reach a player (Atlas's player window holds the whole scene) |
    | **Foundry VTT** (proprietary; [lighting](https://foundryvtt.com/article/lighting/), [walls](https://foundryvtt.com/article/walls/), [`ClockwiseSweepPolygon`](https://foundryvtt.com/api/v13/classes/foundry.canvas.geometry.ClockwiseSweepPolygon.html), [v9 notes](https://foundryvtt.com/releases/9.231)) | on each user's machine: a clockwise sweep over wall ends with a quadtree, per light and per token, then the canvas composites light and vision; bright and dim radii, an emission angle, a darkness level synced to all, wall restrictions per sense (sight, light, move, sound) | "most calculations under a millisecond" (v9 notes); no official wall count, the advice is fewer, longer walls ([content guide](https://foundryvtt.com/article/content-creation-guide/)); Performance Mode lowers the canvas | the same sweep family, but once on the server and kept per light; every client is sent its outcome only, so a phone does no geometry and a player's client never holds a wall or a light (Foundry sends the whole scene to every client) |
    | **Roll20** ([blog](https://bloghub.roll20.net/posts/a-new-light/), [help](https://help.roll20.net/hc/articles/360051768974)) | WebGL in the browser; barriers, one-way walls, doors, windows; bright and dim light, night vision, Daylight Mode; paid accounts | no published figure; its help says every segment counts at each update (freehand walls were turned off for it) | as above: the server's squares, no GPU, nothing of the lighting in the browser |

    Real-map sources: [Hinnful/Evermist](https://github.com/Hinnful/Evermist), [ByteBard97/foundry_to_uvtt](https://github.com/ByteBard97/foundry_to_uvtt), [mixtli/dungeon-lab](https://github.com/mixtli/dungeon-lab), [pdbethke/kirby-terrain](https://github.com/pdbethke/kirby-terrain), [MasterCoookie/DND_Dreams](https://github.com/MasterCoookie/DND_Dreams) (`.dd2vtt`/`.uvtt` counted), [Map Splitter](https://foundryvtt.com/packages/map-splitter), [dd-import](https://www.foundryvtt-hub.com/package/dd-import) (a cave's wall count by a fidelity slider), [MergeWalls](https://foundryvtt.com/packages/mergewalls).

    *The core* (`verso_core::board_light`, pure): a scene's level
    `verso.scene.light` (`"daylight"` absent, `"dim"`, `"dark"`); its lights
    `verso.scene.lights` (`{id, x, y, bright, dim, angle, facing, color}`,
    the place from the scene's corner in board units, the radii in the
    grid's units as a token's range); a token's `verso.token.light`
    (`{bright, dim, angle, color}`) and `vision.darkvision` (grid units).
    A wall's `blocks` read once more: `light` true for `sight+light`
    (absent), `light` and a kind this build does not know; the walls that
    stop light read only when a scene is dark (`light_walls_of`, kept by
    scene like the sight's). Every path that makes a sight narrows it: the
    server's (`table_sight::Vision::sight`, the lit squares once a round per
    scene, a live drag's judged place carrying its torch), solo play's
    (`board_solo`), so the game master's token view and *Visão dos
    jogadores* show the dark as the player is served it.

    *The window*: **Iluminação** on the mode rail (ADR 0124; the sun, `L`),
    for who runs the scene (`useLights.tsx`, `lightLayer.tsx`, `lights.ts`,
    `lightDraw.ts`, `lightStrings.ts`): its sub-rail holds the scene's
    darkness **Dia · Penumbra · Escuro** (the picked light's scene, else the
    one in the view's middle); a click puts a torch at its cell's centre, a
    click picks, a drag moves (written on release), a balloon sets the two
    radii and the colour or removes it; arrows, Enter, Delete and Esc do the
    same; each change one step of the board's history. The lights are drawn
    for him only: an amber disc with a sun at one size, and with the editor
    open the bright radius filled and the dim one fainter with a dashed
    edge (not colour alone). The token's dialog: *Luz que carrega* (bright,
    dim) and *Visão no escuro* (`lightFields.tsx`); a range written keeps a
    token's other vision keys (`vision.ts`, a fix: it dropped them). The
    harness's solo sight learned the dark (discs, as its sight is). Lesson
    20 in both vaults; `e2e/board-lighting.spec.mjs` (painted pixels,
    desktop and 390 × 844, light and dark, chromium and WebKit),
    `test/lights.test.mjs`.

    *Canaries* (item 14's row): `board_light_tests.rs` (daylight and dim
    change nothing; dark with no light nothing; a placed light only inside
    sight; a torch; darkvision within its range, never past the sight's; a
    *Só luz* wall stops light not sight, *Só visão* the other way, *Só
    movimento* neither; an unreadable light none; radii in the grid's
    units); against a real server `tests_board_light.rs` — dark, a lamp
    moved, a torch on the orc behind the shut door: her sight narrows and
    her unlit card goes, the lamp's id, colour, `lights`, `light`,
    `bright`, `dim` and `darkvision` in no message nor base; the token view
    equals her squares; the door opened shows the orc in its torch's light
    with its `light` cut, his unlit card never; darkvision near her only —
    **seen failing** with the narrowing turned off; and
    `e2e-server/board-lighting.spec.mjs` (her browser: the lit card shown,
    the unlit one and every word of the lighting absent from the page and
    every websocket frame).

    *Chosen in the code*, `[PROPOSED]`, his to confirm: (1) the level's
    words `daylight`, `dim`, `dark`, absent daylight, an unknown word dark
    (fails closed); (2) **dim shows what daylight shows** (dim light lets
    one see; chosen 2026-11-21 (the recommended default, built when the maintainer asked to finish the implementations; awaiting his confirmation): kept — in dim, as by
    day, a token's sight has no range) ~~and is drawn for nobody — serving the players a shade would
    serve the level~~ (the drawing **replaced by B, DECIDED 2026-11-20**:
    Penumbra and Escuro are drawn dark for everyone; the visibility rule
    of dim is kept); (3) **time of day is not built**: he sets the level
    (a clock mapped to the levels later, if wanted); (4) bright and dim
    both light what they reach (~~the difference is drawn for him only~~:
    drawn for everyone since C, the bright core of the glow);
    `dim` is the outer radius (Foundry's convention), raised to `bright`
    when smaller; (5) ~~a square is lit only when wholly inside a light's
    reach among the walls that stop light (N-B4's rule, as sight's)~~ —
    **DECIDED 2026-11-21 by the maintainer**: a square counts as lit when
    its **centre** is inside the light's exact radius and its line of sight
    among the walls that stop light (and inside its cone); see *As built
    (lit by the centre, 2026-11-21)* below. *(Note of 2026-11-24: the
    radius part was changed on 2026-11-23 — a light now holds every square
    its disc touches, the centre still judging the line of sight and the
    cone; see "Revision of 2026-11-23: a light drawn round from its
    radius".)* (6) a
    token's light is turned with its vision's `facing`, its darkvision has
    its vision's cone and never passes its range; (7) a light outside its
    scene, or one it cannot read, lights nothing; (8) ~~lighting acts only in
    a scene with vision~~ — **DECIDED 2026-11-20 (A)**: lighting *hides*
    only in a scene with vision; without vision it is drawn (darkness and
    glow) and hides nothing; (9) **no bound on lights** (the maintainer,
    2026-11-20: Verso caps neither walls nor lights; Q19's 4,000 walls,
    kept until he said otherwise, went the same day: no cap, a warning past
    10,000 — the measure above runs 20,000); (10) a new light is a torch, 4 and 8 cells in the grid's units
    (200 and 400 board units with no grid); (11) his drawing of a light's
    radii in the editor is not cut by walls (his token view shows the true
    lit sight; the glow, C, is cut);
    (12) Q16 (*a lit outline implies its source*) is built as the item
    describes, still `[OPEN]` for him; (13) ~~a Universal VTT import still
    drops its lights (T9's `[PROPOSED]`): importing them as placed lights
    is left for him to ask~~ — **DECIDED 2026-11-21 by the maintainer**:
    the import brings the file's lights in as the scene's (*As built
    (Universal VTT lights)* below); (14) **Iluminação** is also a tool of the
    table's bar beside *Teleporte* (`extraTools`), which goes with that bar
    (ADR 0124 R7).

    **DECIDED 2026-11-20 by the maintainer (the light's look and its
    rule), replacing the conflicting `[PROPOSED]` items above:**
    - **A. The visibility rule.** The only thing that hides a lit place is
      a wall, and only when character vision is on in that scene. A light
      reveals what is inside it to a token that has it in line of sight,
      even beyond that token's own vision range (Foundry-like: a distant
      torch-lit room seen down a corridor). Unlit places are seen only
      within darkvision. In a scene without character vision lighting is
      visual only (darkness and glow) and hides nothing. The server stays
      the judge; the canaries stay (a player never receives a light's id,
      radius, colour or the level's key, nor anything behind walls).
    - **B. Real darkness on screen.** In Penumbra and Escuro the map is
      darkened for players (Penumbra a little, Escuro a lot); the game
      master sees a translucent darkness, so he still sees everything. The
      old `[PROPOSED]` *dim drawn for nobody* is dropped: the level is not
      a secret.
    - **C. A warm glow per light**: a radial glow over the map (bright
      core, soft falloff to the dim radius) in the light's colour, clipped
      by the walls that stop light, so lit areas show the map clearly and
      the darkness lifts there. For players drawn only where she sees,
      from what the server serves her (never the light object). Good on
      light and dark themes and on any map.
    - **D. Torch flicker**: a subtle animated flicker of strength and
      reach (a few %), per light (*Tremula* in the light's balloon, on for
      new torches), cheap on a phone (a few frames a second of compositing,
      no per-frame geometry), stopped under `prefers-reduced-motion`,
      paused while the tab is hidden. For players it animates the glow they
      already have; no new data.
    - **E. Dia ↔ Noite**: a quick control in the scene chip's menu (and
      the Iluminação sub-rail) switching Dia ↔ Escuro, Penumbra between,
      with a smooth ~1 s transition for everyone in the scene.
    - **Vision per scene, off by default** (the maintainer, the same day):
      *Visão dos tokens* (`verso.scene.vision`) is per scene; on, a player
      sees only where her own tokens see (walls block, lit places by A).
      Off by default on every path that makes a scene. Lighting with
      vision off is visual only (A).

    **As built (A–E, 2026-11-20, branch `feat/lighting-visual`).** No
    schema change, no contract change (no command, no binding): the served
    board carries two new keys, so **deploy the server first** — an app
    against an older server draws a dark scene as daylight with no glow
    (nothing leaks: the older server serves neither key).
    - *A, the core* (`board_light.rs`): in a dark scene a token's sight is
      its line of sight with **no range** (walls and its cone only),
      narrowed to the lit squares, joined with its darkvision (still never
      past its range); with nothing lit, only the darkvision is swept.
      ~~Daylight and dim keep T12's sight (its range still bounds it there:
      A speaks of lit places in the dark; `[OPEN]` for him whether
      daylight too should see past a token's range, as Foundry's global
      light does — the build keeps T12's behaviour, which a scene never
      set to dark shows unchanged)~~ — **DECIDED 2026-11-21 by the
      maintainer**: *"Ver tudo, mas se tiver com visão de tokens ativo e
      tiver uma parede, aí tampa"*: by day a token sees everything in its
      line of sight, **no range**; only a wall hides, and only in a scene
      whose character vision is on (off: no sight rule at all, as before).
      See *As built (daylight, 2026-11-21)* below. Tests seen failing with the old
      narrowing: `board_light_tests.rs`
      (`a_lit_place_beyond_her_range_is_seen_down_the_line_of_sight`,
      `unlit_past_her_darkvision_is_not_seen_and_lit_past_it_is`) and,
      against a real server, `tests_board_light.rs`
      (`a_lit_card_beyond_her_range_is_served_with_its_glow`: a token of 40
      units' sight is served a card lit 160 units off; a lamp behind the
      shut door gives her nothing and no glow).
    - *What is served* (`canvas_scene.rs`, `board_sight.rs`,
      `board_light_glow.rs`): `verso.scene.gloom`, a number (1 dim, 2
      dark; absent by day; an unknown word dark), in place of the level's
      `light` key (still cut); `verso.scene.glow` `{v, step, cols, rows,
      lit, core?, waver?}` — her lit squares and those within a bright
      core, packed as a served fog's, and whether any of them flickers —
      cut to her sight in a scene with vision (`SceneView::with_glow`),
      and in a scene without vision the scene's lit squares the painted
      fog leaves her (`lit_scenes_of`, made once a round on the server,
      `Eyes::glows`). Never a light's id, place, radius, colour, `light`,
      `bright`, `dim` or `flicker` (canaries: `the_darkness_is_served_as_a_
      number_never_the_level_nor_a_light`, `the_lit_squares_carry_a_bright_
      core_and_the_flicker`, `a_scene_without_vision_draws_its_light_and_
      hides_nothing`, and every frame of her websocket in
      `e2e-server/board-lighting.spec.mjs`). A bright core is cut from each
      light's reach by its whole squares inside the bright radius
      (`within`), no second sweep.
    - *The window* (`lightGlow.ts`, `useLightGlow.ts`, `lightSweep.ts`): a
      canvas of its own under the grid's (`board-scene-light`), so a
      flicker paints it alone. The darkness: a night blue at 0.42 (dim) and
      0.86 (dark) for a player, 0.20 and 0.46 for who runs the scene; her
      sight and her own tokens lift half of it. The glow lifts the darkness
      (`destination-out`) and warms the map in its colour (0.3). For him
      each light is a radial picture (at most 256 px, scaled) clipped to its
      polygon — rays to the ends of the walls near it that stop light, the
      doors as played, and 64 round the edge (`lightPolygon`), kept by the
      light's place, reach and walls; for her, a picture of her served
      squares, one pixel a square scaled smoothly, its falloff from the
      distances to the core's and the lit edge's squares (chamfer, two
      passes; `glowAlpha`). Flicker: three sines by a phase from the
      light's id, ±7 % of strength and half that of reach, 12 frames a
      second, only while something flickers, never under reduced motion
      nor in a hidden tab. A level eases in over 1 s (smoothstep), each
      window easing its own when the level it is served changes. *Tremula*
      in the light's balloon and in the token's dialog (`flicker: true`,
      off leaves the key out; a new placed or carried torch flickers). The
      scene chip's menu: *Anoitecer* / *Amanhecer* and *Penumbra*
      (`tableLayer.tsx`'s `sceneActs`, `useLights`' `daylight`).
    - *Measured* (release build, Apple M3 Max, one core;
      `tests/board_light.rs`, ignored, by hand; a move is the party of six
      stepping a cell, one carrying a torch, the lit squares with their
      cores, the six sights by A, her glow served):

      | Scene | Walls | Lights | A move, mean (worst) | of which: lit again · sights by A · her glow served |
      |---|---|---|---|---|
      | typical, 4 × 4 rooms | 400 | 30 | 0.19 ms (1.2 ms) | 43 µs · 18 µs · 128 µs |
      | large, 7 × 7 rooms | 2,000 | 60 | 0.49 ms (2.3 ms) | 88 µs · 70 µs · 332 µs |
      | stress dungeon | 4,000 | 30 | 0.74 ms (4.6 ms) | 52 µs · 147 µs · 539 µs |
      | stress dungeon | 4,000 | 100 | 0.71 ms (0.78 ms) | 160 µs · 7 µs · 546 µs |
      | stress outdoor | 4,000 | 30 | 1.06 ms (8.0 ms) | 89 µs · 273 µs · 700 µs |
      | cave | 20,000 | 60 | 5.8 ms (76 ms) | 109 µs · 5.1 ms · 569 µs |

      Against T13's narrowing (19–79 µs a move) A costs what T12's sight
      with no range costs (decided 2026-11-17: allowed, a warning to the
      game master past 1,000 walls, `vision.ts`'s `HEAVY_WALLS`): under
      1 ms a move at real sizes, 5.8 ms in an unsimplified cave whose first
      sweep with no limit takes 76 ms (kept afterwards). Serving her glow
      (two whole rasters packed, made only when her view changes) is most
      of a move at real sizes. A frame's compositing in the window
      (`data-light-ms`, which since 2026-11-21 counts the making of the
      lit scenes with the drawing; `data-lit-ms` is that making alone; the harness in Docker, software rendering, 30
      flickering torches in view, `e2e/board-light-look.spec.mjs`'s
      `@perf`): Chromium **0.2 ms** a frame (worst 0.3 ms) at 1440 × 900 and at 390 × 844; WebKit under its timer's 1 ms resolution (median 0, worst 1–5 ms across runs); at 12 frames a second, under 0.5 % of a core. The GPU's share is not in that figure: the
      phone is a manual check.
    - *Tests* (each seen failing before its change): Rust above; `test/
      lights.test.mjs` (the polygon stops at a wall and a cone starts at
      the light; her glow strong in the core and fading to the lit edge;
      the flicker a few percent, two torches apart; *Tremula* written as
      `true` or left out, a new torch flickering); `e2e/board-light-look.
      spec.mjs` (painted pixels of the light's canvas at the desktop and
      390 × 844, light and dark themes, chromium and WebKit: no darkness
      by day, Penumbra a little and Escuro more; the lamp's glow lifts and
      warms the darkness, fading out, the darkness whole behind the wall;
      the flicker changes pixels over time and stops under reduced motion
      and with *Tremula* off; Anoitecer eases in over frames);
      `e2e-server/board-lighting.spec.mjs` (her map drawn dark, lifted at
      the lamp she sees lit, the unlit corner dark; no light word on any
      frame) — written, **not yet seen green**: on this branch's base the
      web page did not start (f3d13049's static import of the toast into
      `web.ts` crashed it before its sign-in; fixed here, e57f98a6 and
      6f95765b, after which the window's settings still read undefined on
      start, `loadSettings`, a fault of the base outside this step); the
      server's side is proven by `tests_board_light.rs`. Vision per scene: every path that makes a scene leaves it
      off (*Fazer uma cena* from a picture, with no grid, from a drawn
      frame; Watabou's; a Universal VTT import; the demo vaults), a copy
      (paste, ⌘D) keeps its source's (`test/sceneVisionOff.test.mjs`; no
      path turned it on); the stale rule *vision needs a picture as the
      map* and its string are gone (a drawn scene has vision as it has
      fog; the switch was never disabled in practice).
    - *Chosen in the code*, `[PROPOSED]`, his to confirm: (1) the numbers
      of the darkness, the lift and the tint above (the darkness's: **DECIDED
      2026-11-21 by the maintainer** — the tones stay the defaults and are
      configurable per scene in *Ajustes da cena*; *As built (the darkness
      per scene)* below); (2) a player's glow is
      warm, not in each light's colour (a colour per square would be a
      light's colour served) — **DECIDED 2026-11-21 by the maintainer**:
      warm by default, and a per-scene option shows each light in its own
      colour, its words saying that the players then see it; with the
      option off no light's colour is served (*As built (each light in its
      own colour)* below); (3) her flicker is one for her whole glow,
      served as one bit (`waver`) when any square of it is lit by a light
      that flickers; (4) the level eases in each window on its own (no
      shared clock: each window starts its second when it is served the
      change) — **DECIDED 2026-11-21 by the maintainer, as built**; (5) the token view and the players' fog mode do not draw the
      players' darkness for him (he keeps his translucent one); (6) ~~the
      daylight question in A's build above~~ (decided 2026-11-21, below).

    **As built (daylight, 2026-11-21, branch `feat/lighting-visual`).** The
    maintainer's answer to (6). No schema change, no contract change: the
    server judges, so **deploy the server first** — an app against an
    older server is served the sight bounded by the range, as before
    (nothing leaks either way: the older server serves less).
    - *The core* (`board_light.rs`, `VisionScene::lit_sight`, the one
      function of the server, the app-as-server and solo play): in
      daylight a token's sight is its line of sight with **no range** —
      the walls that stop sight and its cone only. Dim keeps showing what
      daylight shows (T13's (2), `[PROPOSED]`, chosen 2026-11-21 (the recommended default, built when the maintainer asked to finish the implementations; awaiting his confirmation):
      kept, sight with no range in dim): past the range too. Dark is rule A, unchanged. A token that sees nothing — a
      range of 0, a vision the build cannot read (`Vision::BLIND`) — sees
      nothing in any light `[PROPOSED]` (fails closed; rule A's unlimited
      sweep had let a blind token see what is lit, seen failing:
      `a_blind_token_sees_nothing_lit_in_the_dark_either`). So a token's
      range bounds only its darkvision now, and 0 still blinds it.
    - *Served* (`table_sight.rs`, unchanged: every sight is `lit_sight`):
      her sight squares, her fog, the cards and tokens in it, the tiles
      under painted fog, the game master's token view — all of them by the
      new sight. Leak canary against a real server, `tests_board_light.rs`
      (`by_day_she_is_served_everything_in_her_line_of_sight_and_nothing_
      behind_a_wall`, seen failing with the old core): her token of 40
      units' sight is served her card 160 units off in the open, by day
      and in dim; the orc, his card and the wall's words behind the shut
      door never; his token view the same squares; the door opened, the
      orc comes through it. Core: `in_daylight_and_dim_she_sees_past_her_
      range_and_never_behind_a_wall` (the doorway, the wall, her cone, a
      blind token). The tiles' test (`tests_board_fog_tiles.rs`) bounds
      her sight by a room of walls now, not by her range.
    - *The window* (`sightShape.ts seesByDay`): the game master's smooth
      outline and solo play's edge sweep a token by day or in dim with no
      range, as the core does (in the dark its range is kept, rule A's
      squares beyond it drawn as squares, as before); the heavy-scene note
      (`vision.ts heavy`) shows for any range but 0 past 1,000 walls, and
      its words and the range's hint say that by day only walls bound
      sight (`visionStrings.ts`, both languages). Tests:
      `test/vision.test.mjs`. The harness's solo and table sight (a disc,
      no walls) are its own model and unchanged.

    **As built (Universal VTT lights, 2026-11-21).** The maintainer's
    answer to T13's (13). *The reading* (`uvtt/read.ts` `lightsOf`,
    `colourOf`): each of the file's `lights` with a place (`position`, in
    squares) and a `range` above 0, its `color` as the exporters write it
    (`AARRGGBB`, Dungeondraft's, or `RRGGBB`, with or without `#`) as
    `#rrggbb` (anything else: none, warm), its `intensity` when it is a
    number; one with no place or range is left out and counted
    (*1 luz do arquivo sem lugar ou sem alcance foi ignorada.*). *The
    scene* (`uvtt/board.ts` `uvttLights`): `verso.scene.lights`, lights.ts's
    record, ids `uv-l1`…; the place in board units from the picture's
    corner, as the walls are (the file's `map_origin` warned as before);
    the **dim radius the file's range in the grid's units** (squares times
    the grid's `distance`: 6 squares are 9 m on Portuguese's 1,5 m grid, 30
    ft on English's 5 ft); `[PROPOSED]` *chosen in the code*: the bright
    radius half of it (a Verso torch's share, 4 of 8 cells), the file's
    `intensity` kept in the light's record as `intensity` and not yet drawn
    (his to say whether it should scale the glow), the file's `shadows`
    ignored (Verso's walls that stop light stop every light), the scene's
    level left at daylight (the lights show once he sets Penumbra or
    Escuro, as the dialog says). Lights are never served (item 1's
    allowlist, unchanged). The dialog: *1 luz do arquivo entra como luz da
    cena, com o raio e a cor do arquivo: aparecem quando a cena está na
    Penumbra ou no Escuro (Iluminação).* Tests: `test/uvtt.test.mjs`,
    `e2e/uvtt-import.spec.mjs` (written, not run on the Mac). Lesson 24.

    **As built (the square's worth asked, 2026-11-26).** The maintainer's
    Dungeondraft map had squares of 3 m; the file gives `pixels_per_grid`
    and no real distance, the import took the language's 1,5 m, and since
    lights are kept in the grid's units every light (and a token's
    darkvision, measured the same way) came in half its reach in squares,
    and changing the cell's worth afterwards does not bring it back. The
    dialog now asks **Cada quadrado vale** / *Each square is*: *1,5 m*,
    *3 m*, *5 ft* or *Outro* (a number above zero and a unit), real radios
    in a fieldset with its legend (arrows move between them), the
    language's usual checked first; the *Cria a pasta…* line ends *Cada
    quadrado vale 3 m.*, and *Importar* waits while *Outro* holds no
    number. The scene's grid `distance` and `unit` and every light's radii
    are in the chosen scale (`uvttBoard(…, scale)`, `sceneFor(…, scale)`):
    at 3 m a range of 6 is 18 m dim, 9 m bright. Tests:
    `test/uvtt.test.mjs`, `e2e/uvtt-import.spec.mjs` (also the phone at 390
    and 320 wide). Lesson 24.

 The
    maintainer's answer to A–E's (2). *The switch*: *Ajustes da cena… ›
    Luz › Cada luz na sua cor* / *Each light in its own colour*, off by
    default, its hint *Ligado, os jogadores passam a ver a cor de cada luz
    no brilho dela. Desligado (o padrão), eles veem um brilho quente e
    nunca recebem a cor de uma luz.*; written as `verso.scene.hues: true`
    (off leaves the key out). The switch is **not** a public key: no player
    is served it. *The core* (`board_light.rs` `HUES`, `hue_of`,
    `lit_hued`, `Nearest`; `board_light_glow.rs`; `board_vision.rs`): with
    the switch on, each lit square takes the colour of its **nearest** light
    (`[PROPOSED]` *chosen in the code*: the nearest by centre, an uncoloured
    nearest light leaves it warm; at most 16 colours a scene, a further
    colour warm), and her served glow gains `tint`, `[{c: "#rrggbb", on:
    <her squares of that colour, packed>}]`, cut to what she sees, as the
    rest of her glow is — so a light she sees no square of gives her no
    colour, and a withheld bearer lights nothing (B1, unchanged). A colour
    not written `#rrggbb` is none. Off, the glow is served exactly as
    before (no `tint`). *The window* (`lightGlow.ts` `squareColours`,
    `alphaImage`; `useLightGlow.ts`): her glow's picture in each square's
    served colour, warm elsewhere; his drawing unchanged (he always saw each
    light's colour). No contract change; **the server first** (an older
    server serves no `tint`: warm). *Canaries* (seen failing with the
    switch ignored): core `each_light_in_its_colour_only_when_the_scene_
    says_so_and_only_where_she_sees`, `a_secret_tokens_light_gives_no_
    colour_even_with_the_colours_on`; server `tests_board_light.rs`
    `a_lights_colour_is_served_only_with_the_scenes_switch_and_only_where_
    she_sees` (off: no colour, no `tint`, no `hues` in any message nor her
    base; on: her lamp's colour served, the lamp behind the shut door's
    never). Tests: `test/lights.test.mjs`; e2e `e2e/board-light-look.spec.
    mjs` (the switch), `e2e-server/board-lighting.spec.mjs` (her glow blue
    under a blue lamp) — written, not run on the Mac. Lesson 20.

 The maintainer's
    answer to A–E's (1): the tones (a player's 0.42 dim and 0.86 dark, the
    game master's 0.20 and 0.46) stay the defaults and are configurable per
    scene. **One control** (the simpler of his two forks, *chosen in the
    code*): *Ajustes da cena… › Luz › Escuridão para os jogadores* /
    *Scene settings… › Light › Darkness for the players*, a slider of 20 to
    100 % (86 % by default), written as `verso.scene.darkness` (a number
    from 0 to 1; the default leaves the key out); Penumbra and the game
    master's translucent tones follow it in proportion (`lightLook.ts`
    `toneOf`: each default tone times darkness / 0.86). Not secret, as the
    level is not (B): a public key of the scene served only as a number
    from 0 to 1 (`canvas_scene::DARKNESS`, both cuts; any other value cut;
    the core's test `the_darkness_of_a_scene_is_served_only_as_a_number_
    from_0_to_1`). No contract change; **the server first** for the
    players (an older server cuts the key: they see the default tone).
    Tests: `test/lights.test.mjs`, `e2e/board-light-look.spec.mjs` (written,
    not run on the Mac). Lesson 20, both vaults.

    **As built (lit by the centre, 2026-11-21).** The maintainer's answer
    to T13's (5). No schema change, no contract change: the server judges,
    so **deploy the server first** (an older server lights a little less,
    never more). *The core* (`board_vision_sweep.rs` `squares_lit`,
    `light_of`; `board_light.rs` `lit`, `lit_of`, `within`): a light's
    squares are the raster's squares (8 units; the squares item 11 speaks
    of — lighting is not computed per grid cell) whose centre is inside
    the light's polygon among the walls that stop light, within its exact
    radius and inside its cone; the bright core likewise by the centre. A
    token's own sight keeps N-B4 (wholly in), and what it sees in the dark
    is that sight narrowed to the lit squares, so a wall crossing a square
    still keeps the floor beyond it from her (the core's test asserts the
    square a wall runs along is lit and not hers). Lights are kept with
    sights, the rule in the key. Tests: `board_light_tests.rs`
    (`a_square_is_lit_when_its_centre_is_inside_the_lights_radius`, seen
    failing with the old rule; `a_bright_core_is_a_square_whose_centre_is_
    inside_its_radius`, rewritten); `tests_board_light.rs` passes
    unchanged. Lesson 20, both vaults. *(Note of 2026-11-24: the reach's
    radius is judged by the disc's touch since 2026-11-23, the bright core
    still by the centre — see "Revision of 2026-11-23: a light drawn round
    from its radius"; the first test is now
    `a_square_is_lit_when_the_lights_disc_touches_it`, which also asserts
    a square whose centre lies outside the radius and that the disc
    touches is lit.)*


    `feat/lighting-visual`).** `[PROPOSED]`, chosen 2026-11-21 (the recommended default, built when the maintainer asked to finish the implementations; awaiting his confirmation) (his request was to
    rename the range to *Visão no escuro*; option (a), one field, is the
    author's recommendation): one field.
    No schema change, no contract change, no change in the core or the
    server.
    - *The dialog* (`visionFields.tsx`): the token's **Visão** section holds
      **Visão no escuro** / **Darkvision** (grid units, empty for none),
      writing `vision.darkvision`, then the angle and facing; the range
      field is no longer offered, and the Light section's own darkvision
      field is gone (`lightFields.tsx`: the light it carries only). Blind
      stays the switch **Este token dá visão**: off writes `range: 0`; on
      again takes the 0 away and gives no range (it was 12 cells), so in
      light the token sees its whole line of sight. The cone is written by
      `vision.ts withTokenCone`, which keeps every other key as the file
      holds it.
    - *Files keep working*: an old `vision.range` in a file is still read by
      the core as a cap on sight in the dark (with `vision.darkvision`, the
      smaller of the two; 0 blinds), and nothing is rewritten on read. When
      the dialog is applied to a token whose file holds an old range and no
      darkvision, the range is **kept as it is** — never dropped, never
      moved into darkvision — and the dialog says it is there (*Este token
      tem no arquivo um alcance antigo de …*). *Chosen in the code*, as the
      maintainer's brief said: no migration.
    - *The quick switch* (`solo.ts quickVision`): the party's tokens with no
      vision yet are given a darkvision of 12 cells in the grid's units
      (none with no grid) instead of a range; its tip and message say so.
    - *The rule checked* for a token with darkvision and no range: in the
      dark it sees the unlit squares within its darkvision and the lit ones
      in its line of sight without limit (core:
      `unlit_past_her_darkvision_is_not_seen_and_lit_past_it_is`, already
      there); by day and in dim its whole line of sight (core, new:
      `with_darkvision_and_no_range_she_sees_her_whole_line_of_sight_by_day`);
      served at a table, a lamp-lit card past her darkvision comes
      (`tests_board_light.rs darkvision_shows_her_the_dark_near_her_token_only`,
      extended).
    - *Words* (`visionStrings.ts`, both languages): the switch's hint, the
      darkvision's hint, the token view's *não vê nada* (it pointed at the
      range), the quick switch's tip and message. Tests:
      `test/visionWho.test.mjs`, `test/vision.test.mjs`,
      `test/solo.test.mjs`; e2e (`board-token-vision`, `board-vision`,
      `board-solo`) updated, not run on the Mac.
    **As built (weather, 2026-11-21; the same request: *"névoa que se
    move … outros efeitos de ambiente"*).** A scene may have **weather**:
    rain, snow or drifting mist, **light, medium or strong**, off by
    default, set by who runs the scene in its settings (*Clima*: an effect
    and its intensity, two fields a keyboard and a screen reader work;
    `weatherFields.tsx`), written in the scene's record as
    `verso.scene.weather` `{ kind, strength }` (`weather.ts`). **It is not
    secret**: a public key of the scene, served to every reader cut to its
    two keys (`canvas_scene::PUBLIC_WEATHER_KEYS`, both cuts, the core's
    test), so it reaches the players as any setting of the scene does
    (the room, the file, the projection) and a screen reader is told it on
    the scene (*Clima de “Cripta”: chuva, forte.*).
    *Drawn* (`weatherDraw.ts`, `weatherLayer.tsx`): **one canvas over the
    map and the tokens, under the grid, the fog and the bars**
    (`[PROPOSED]` *chosen in the code*: rain falls over the figures as it
    would; the fog still covers it where she sees nothing), clipped to each
    scene's box. At the merge with the lighting (2026-11-21, `[PROPOSED]`
    *chosen in the merge*) the weather's canvas lies **under the light's**
    (`board-scene-light`, A–E above), which lies under the grid's: the
    darkness dims the rain as it dims the map, a light's glow lifts both,
    and the fog's veil still covers all of it; the auras stay on the
    cards' plane, under the tokens and so under the weather. Each scene's field is a few hundred numbers in typed
    arrays in the scene's unit square (rain 120/260/520 streaks, snow
    80/180/360 flakes, mist 3/5/8 clouds by strength), moved in place and
    drawn as **one path a scene** (rain one stroke, snow one fill) or a
    handful of copies of one soft sprite (mist) — no gradient nor
    allocation a frame — at **30 frames a second** ~~(`[PROPOSED]` *chosen in
    the code*)~~ — **DECIDED 2026-11-21 by the maintainer**: the frame rate
    is configurable, 30 by default, a performance setting of the device
    (Settings › Board, *Quadros por segundo do clima* / *Weather frame
    rate*: 12, 24, 30 or 60; `settings.boardWeatherFps`, the window's own
    storage), never in the board's file. *As built*: `weatherDraw.ts`
    `weatherFps`, `WEATHER_FPS_CHOICES`; read at each frame
    (`BoardPrefs.weatherFps`), so a change applies to the board already
    open; the canvas says its rate in `data-fps`. Tests:
    `test/ambience.test.mjs`, `e2e/board-ambience.spec.mjs` (written, not
    run on the Mac). It moves only while a scene with weather is on the screen,
    the window is shown and "reduce motion" is off; otherwise **a still tint
    of the weather's colour** is drawn once for the view and nothing runs.
    *Measured* (`test/ambience.test.mjs`, Node 24 on the Apple M3 Max, a
    scene 1,500 device pixels a side, strong): the window's own work a
    frame — moving the field and building its path — **rain 0.008 ms, snow
    0.011 ms, mist 0.001 ms** (target under 1 ms). The canvas's own drawing
    of that path is the browser's and is not in that figure: the board
    keeps a frame's whole cost in `data-draw-ms` for the end-to-end
    (`e2e/board-ambience.spec.mjs`, written, not run on the Mac) and the
    phone's figure is a manual check. Not in the play view nor the player
    window's other surfaces than the board (`[PROPOSED]`: the board only,
    for now). No schema change; no contract change; the server first only
    for the projection's new key (an older server cuts `weather` from what
    players are served: they see no weather until it is updated).
    The torch's flicker is item 11's lighting, not this.

12. **Initiative in the Table panel.** `[DECIDED 2026-11-15] Q9` — **much
    simpler than proposed** (the maintainer: *"essa parada de iniciativa ta
    com uma complexidade que acho que não precisa, seria basicamente. uma
    ordem de personagens com check de já agiu ou não"*): the tracker is **an
    ordered list of characters, each with an "already acted" check**. No
    rounds engine, no turns, no delay, no roll built in. `[PROPOSED]`
    details: entries from the tokens of the scene shown (or notes with no
    token); the game master orders the list by hand (drag, or keys);
    "clear the checks" starts the list again; rolling initiative stays the
    Table's ordinary dice (0088, 0107); ticking an entry writes nothing to
    the log. Where the list is kept: `[DECIDED 2026-11-16]` (*"No servidor, por mesa"*) as recommended under Q9
    when it was asked — the server's database per table, as the log (0107
    item 5 as decided); for a local folder, outside the tree (0011), as item
    8; "Add to note" for a record — his answer reshaped the tracker and did
    not take up the place, so T6's PR confirms it.
    `[DECIDED 2026-11-15] Q15` **what players see of it** (B7) — **(a)**
    (the maintainer: *"A"*):
    - each entry has a **shown to players** state, default **hidden** for
      anything that is not a player's own character (a note the player
      edits);
    - the name a player sees is the token's public face (Q12), never the
      note's; an entry with no token and a hidden note is hidden; a hidden
      entry's check is not shown either; a "shown" entry of a hidden note
      with no public face stays hidden (N-M4);
    - a player's list is **only its shown entries, in their order**, with no
      positions, gaps or count of the others (N-M4); a token's number is
      the board's, a gap in it accepted (Q12 as decided 2026-12-06);
    - the rolls of hidden entries are **secret rolls** (0107), and a hidden
      entry's turn is not written to the players' log — or, a game-master
      option, appears as "a hidden creature acts". With a tracker that rolls
      nothing and writes nothing to the log, these two clauses hold for any
      later step that adds either;
    - the fog step (T11) and the vision step (T12) each include "the tracker
      follows fog / sight" as part of the step.
    Said, not solved: the time the game master spends on hidden creatures
    is an oracle no filter removes.

    - **As built (T6, 2026-11-16).** The list is kept **in the server's
      database per table** (schema 27, `table_initiative`: folder, table,
      the entry's own id, its place, its note, its board and token, *shown*,
      *acted*), never in a note's file; the paths follow a rename and go with
      a deletion or the bin, and the list goes when the table is undone. Two
      commands through the contract: `table_initiative` (read) and
      `table_initiative_edit` (add, show, check, move, remove, clear: the game
      master's, `ManageTable`; a player's is refused). The tracker is the
      Table panel's section (`app/ui/src/table/initiative.ts`): an ordered
      list, each entry a real checkbox with the character's name, reordered by
      the up/down buttons or Alt with the arrow keys (announced politely with
      its place), shown/hidden by an eye toggle (`aria-pressed`), removed;
      "Clear the checks" starts again; a token of the board is added from the
      board's tokens panel (*Add to initiative*), a note by its name. A folder
      only on this computer has no table, so no list: the host's commands say
      so, as the table's others do. Ticking, ordering and clearing write
      nothing to the table's log. Q15 as built: a player's list is **only the
      shown entries, in order, numbered afresh** (1, 2, 3: never the game
      master's ids, so no position, gap or count of the others is told), each
      as `(place, name, check)`, with no path, board or token; the name is the
      token's public face (`verso_core::canvas_token::face_value`, on a board
      the player sees), else the note's file name only when the player sees
      the note, and a shown entry with neither stays hidden. The event
      `table-initiative` carries only the table and is sent to a player **only
      when that player's own list changed** (before and after are compared per
      account), so a change to a hidden entry pings no one; the game master's
      windows hear every change. Canaries (`tests_table_initiative.rs`): a
      hidden entry's name, check, position and count never reach a player; a
      shown entry of a hidden note shows only the token's face, and with no
      face stays hidden; the live event is cut the same; a player's changes
      are refused; another table's list is its own.
      **Chosen in the code** (`[PROPOSED]` details taken as proposed, and the
      choices the text left open), his to change: an entry is a **note** with
      an optional token (board path and token id), at most 100 per table, the
      same token or note-with-no-token only once; an entry is shown by default
      only when its note is **one player's own sheet** (edited by exactly one
      player and not by the whole table), else hidden; the game master's list
      shows each entry by its note's name with *players see: face* beside it
      (or that nobody without the note would see it); a player who sees the
      note and has no face is told the note's file name; a face with a picture
      and no name is not enough (the name is what is told); a player's list is
      not asked by a "see as player" lens page (the lens's allowlist is
      unchanged); a player cannot tick their own entry (the check is the game
      master's); the rolls-and-log clauses of Q15 hold for any later step
      that adds either, as the item says, and nothing here rolls or logs. The
      "tracker follows fog / sight" parts are T11's and T12's.

13. **The play view and a player window.** `[DECIDED 2026-11-15] Q16` —
    **as recommended, plus the game master bringing everyone's view to a
    place** (the maintainer: *"pode ser recomendado, mas o mestre deveria
    conseguir mover todos para uma parte na cena ou board para dar foco ou
    mostrar algo"*). The play view is "Open the scene" (Q0): the scene's
    map, tokens, fog and sight in a focused renderer, for the game master
    and for players (each served their projection), and on the desktop a
    **second window** showing a scene as a chosen player — or "the table",
    the party's shared sight (Q7) — sees it, full screen on a TV, the camera
    following the party or paused. Built on "see as player" (0110 item 13,
    V.43) and on the projection in `verso-core` (item 10, moved in T0b), so
    it works with no server. **Two steps** (N-I12): the play view is
    **T7a** (needs T1, T4, T2, not V.43); the player window is **T7b'**,
    which **waits for V.43's "see as player"**, whose design in 0110 is still
    `[PROPOSED]`. `[PROPOSED]` in a local folder with no accounts, "a chosen
    player" is not offered: the window shows "the table" as a player with
    no token sees it (the painted fog and what is shown). Named framing
    shortcuts (viewports, Atlas's "saved frames") stay 0036.b, after V1
    ((b), not taken). Every later step (fog, sight) includes the play view
    as a read path.
    **Bring everyone here.** `[PROPOSED]` design: a game-master action, in
    the play view and on the board, that moves the camera of every viewer
    of that scene or board (players, the TV window) to the game master's
    present frame or to an element he picks. It is a one-off message the
    server sends only to viewers who see the board; **the message carries a
    rectangle in board coordinates, never an element's id** (an id the
    viewer may not see would be told, N-I11); at a fogged place it shows the
    fog there and nothing else; the viewers keep their camera after it (no
    lock); a viewer's drag in progress is not dropped by the camera move
    (N-M10); with reduced motion it jumps instead of gliding; it is
    announced politely without naming the place ("The game master moved
    your view"), so no name under fog is told.

    **As built (T7a, T7b, 2026-11-16).** *The play view (T7a).* **Open the
    scene** is a button in the board's toolbar (anyone who sees a scene), a
    verb of the phone's ⋯ sheet, and a **Scenes** list in the outline
    panel. It opens `board/playView.tsx` over the board: the scene's map
    picture, its grid (the same `drawGrids` as the board's) and its tokens
    (the same `TokenCard`), in a camera of its own (`board/play.ts`, pure:
    pan, zoom, fit, in the board's own convention so the grid and Excalidraw
    take the same numbers). It reads **only the elements the window already
    holds** — what the server served this viewer, or the game master's whole
    board — so a player is shown exactly what the board shows them, with no
    path of its own (item 14's row: the play view is the projection);
    nothing is fetched and the file is never written. It is moved by drag,
    wheel, pinch, the arrows (Shift: farther), + / − and 0 (the whole scene),
    and the bar's buttons (44 px); Esc or Close gives the board back; a menu
    switches scene when there are several; a screen reader is told how many
    tokens the scene has. Chosen in the code (not decided by the maintainer):
    (a) **the play view is a layer over the board's own window, not a leaf or
    a window** (the second window stays T7b'); (b) it shows the **map, grid and
    tokens only** — pins, cards, drawings and the ruler of others are not drawn
    (the board has them); fog and sight are later steps' and will be added
    here; (c) the map picture is drawn **whole** (`<img>`), not by tiles, so a
    very large map is better played on the board; (d) the game master's window
    draws a **hidden token dimmed with a dashed outline and says "hidden from
    the players"** (not by colour alone); (e) it **opens fitted to the
    scene** and a scene with no map picture shows its box blank with a note;
    (f) the scene it opens on is the one the board's view lies in (else the one
    it meets most, else the first).
    *Bring everyone here (T7b).* A game-master action in the board's
    toolbar, the play view's bar and the phone sheet (only in a room: on a
    folder with no server there is no one to bring). It sets a presence field
    `bring: { rect: [x, y, w, h], n }` — **a rectangle in board units and a
    number, never an id** — that the window puts down again after four seconds
    (so a window that comes later is not moved by an old call). **The server
    keeps `bring` only from the folder's owner writing in that board** and only
    in that form (`presence::bring_checked`, in `collab::awareness` before
    anything is relayed): from anyone else, or malformed (not four finite
    numbers, a width or height of zero or less, a number that is not a whole
    number), it is dropped whole, so a player cannot move the others' cameras
    and whatever else the field carried (an element's id) is not relayed;
    `for_player` allows the field in the same form. It reaches only the
    windows in that board's room (a player of another board or table is in no
    such room). On the viewer: the camera **glides** to the rectangle (380 ms,
    eased) and **jumps** with reduced motion; the move **waits for a drag in
    progress** (Excalidraw's drag, resize, new element, or the play view's
    own drag; at most five seconds) so it is not dropped; it is **announced
    politely** (`role=status`, "The game master moved your view", no place
    named); the viewer keeps their camera (no lock) and gets **Back to where I
    was** (and Dismiss). In the play view, the camera goes to the rectangle
    when it lies on the open scene, else the play view gives way and the board
    goes there. Chosen in the code: (g) the place is the **one selected
    element's box with a quarter of its size and 20 units of margin**, else the
    view as it is; **a hidden element is never the place** (its box would tell
    where it is — the view is used instead); (h) **Back** returns to where the
    viewer was before the **first** of a run of calls, until used or
    dismissed; (i) the same call number from the same person is not applied
    twice, and a call already in the presence when a window joins is ignored;
    (j) a second window of the game master is moved too ("every viewer"); (k) a
    rectangle larger than 10⁸ units or beyond ±10⁹ is refused by the server and
    the viewer alike. Canaries: `tests_board_bring.rs` (the game master's
    bring reaches a player as the rectangle and number alone, an id sent with
    it never told; a player's bring is relayed to nobody; a player not on the
    board hears nothing), seen failing with the master check turned off;
    `e2e-server/board-play.spec.mjs` (a real server: the player's camera moves,
    nothing hidden in the scene, the presence or the words, no button for the
    player, a forged bring moves the game master nowhere).

    **As built (T7b', 2026-11-16).** *The player window.* On a table on a server
    the game master's **Player window** (a button in the board's toolbar and
    in the play view's bar, a verb of the phone's ⋯ sheet; it needs the table
    and his seat) asks for a player in a menu and opens, in another browser
    window or tab, the page of V.43's "see as player" (`/v/<token>`, 0110 item
    13) **with a fragment naming the board and the scene he is looking at**
    (`#play=<board>&scene=<id>`, kept by the browser, never sent). The page
    (`play/lensPage.ts`) opens that board and puts the **play view** over the
    whole page: the scene's map, grid and tokens, saying whose eyes it shows
    (*Seeing as Bruno*), with **no way back to a board** (no Close, Esc gives
    nothing back), a **Full screen** button (and the key F), zoom, fit and
    scene menu as the play view has; it waits, saying *Waiting for the game
    master to show a scene…*, until the viewer is served one, and opens it
    when it comes. **What it shows is what the chosen player is served,
    never worked out in the page**: the lens connects as the player's
    account through a credential that only reads, and the window's board is
    the player's **read-only shadow of the board's room** (`board_sight`, item
    6; Q8), so it holds exactly the elements, faces and scene keys that
    player's own window holds — the same code, not a copy. For that the
    lens's socket may do two things more than a read link's (at first only one
    opened with `?play=1`; every lens since 2026-12-22, as *Ver como jogador*
    showed a board that was not the player's): **join and leave the room of a board** (never a note's) and so
    follow its changes live and the game master's **bring**; the server
    answers its `capabilities` with `collab` for it. It still cannot write
    (`collab_update`, `collab_canvas`, `collab_save` and `collab_resolve`
    are refused: the shadow is read-only), roll, send a presence (it is no
    one at the board: nothing of it is relayed to the game master's window or
    the table's), or join the table. The window never draws a hidden token
    even if its board held one (it is not the game master's). It **follows
    "Bring everyone here"** as a player does (item 13, T7b): the camera
    glides (jumps with reduced motion), a polite line, **Back to where I was**;
    a place on another scene of the board opens that scene there, a place on
    no scene moves nothing (there is no board to hand it to), and no lock.
    Chosen in the code (not decided by the maintainer): (l) **the window is
    a browser window of the system, not a Tauri window of its own**: from the
    desktop the page opens as "See as player" already does (the system's
    browser), from the web as a new tab, so no new window label,
    capability or `build.rs` entry; full screen is the page's own (Fullscreen
    API: the button, F); (m) **"a chosen player" only on a table on a server**
    — the lens is the server's, so in a local folder with no accounts the
    button is not offered: **the `[PROPOSED]` "the table" window with no token
    (the painted fog and what is shown) is not built here** (there is no
    server projection in a local folder to build it on, and a window's own
    filtering of the game master's scene is the thing this item forbids); it
    waits for the maintainer's word and for T12's "the table" sight (Q7), as
    does "the camera following the party or paused"; (n) the window is
    given its scene by the address and shows one at a time (the menu
    switches); (o) the address names the board by the path in the
    game master's window (a share's window of another root would name the
    wrong path and the window would wait: not handled); (p) the lens is valid
    for **an hour** as V.43's is, then the window says the view ended. Also: **Back to where I was** now stops a glide still under way (it could carry the camera on after Back), for every viewer.
    Canaries: `tests_lens_play.rs` (a hidden note's token — its name, colour,
    bar, picture —, a token with no face, a hidden card, a secret pin, a
    scene's fog, walls, map and alignment never reach the window, on its
    join, on what the game master changes after, and over every command of
    the contract; the window holds exactly the elements Ana's own room does;
    the bring reaches it as a rectangle and a number; nothing it can send
    writes, rolls, saves or is seen; a plain lens joins no room), seen failing
    with the board-only check and the `play` gate turned off;
    `e2e/board-play-window.spec.mjs` (the window opens the scene by itself, no
    way back, whose eyes, full screen, hidden token not drawn, follows a bring,
    waits for a scene) and `e2e-server/board-play-window.spec.mjs` (a real
    server: the game master opens the window for Bruno, it shows his scene
    with nothing hidden anywhere in the page, a bring moves it).

    **Prepare and Play (the table's redesign, 2026-11-17).** A design review
    (`~/.cache/verso-kit/fable-vtt-direction-2026-11-17.md`, after the
    real-server QA of the same day) found that playing happened inside a
    drawing editor: a token is an Excalidraw embeddable, so a click opened
    shape properties, a selection drew resize handles, a second click
    "entered" it and lifted the cards over the grid, the fog and the walls.
    Its direction: **two named modes of the same board** — *Preparar*, the
    board as it is (build the scene, its grid, walls, fog, tokens), and
    *Jogar*, this play view made the table, where only game objects answer
    the pointer (tokens, door buttons, the empty map) — and one fixed order
    of layers on both. Four questions were the maintainer's, **answered on
    2026-11-17**:
    - **(a) A table player opens a board with a scene straight into Jogar.**
      `[DECIDED 2026-11-17]` (the maintainer: *"sim"*).
    - **(b) A token's bar is changed in its panel, and a token is never
      "entered".** `[DECIDED 2026-11-17]` (*"sim"*); item 4's decided text,
      "a click on the bar edits the note's tracker", is kept by the panel;
      only the mechanism of item 4's "As built (T4)" (10) changes.
    - **(c) A note dropped inside a scene: Verso asks each time "token or
      card?"** (a small choice at the drop, remembered for that drop only).
      `[DECIDED 2026-11-17]` (not the review's "a token at once").
    - **(d) No initiative strip in Jogar.** `[DECIDED 2026-11-17]` (the
      maintainer: initiative is of low priority; nothing is added to it or
      polished now). The list stays in the Table panel (Q9).
    Also changed, as-built text rather than a decision: *"Esc gives the
    board back"* (T7a) becomes *"Esc lets go of the tool, then the
    selection, and never leaves Jogar"* (a stray key lost the table).

    **As built (P0, 2026-11-17).** *P0-1, nothing of Excalidraw on a
    token or a map* (`board/tokenGuard.ts`): a token, a map card and a bare
    picture are never entered (an entered one is let go at once and the
    board never takes it as entered, so the card layer's z flip no longer
    happens for them); a selected token, and a map or picture card inside a
    scene, show no resize or rotation handle and cannot be resized or
    rotated. The mechanism is Excalidraw's own and was confirmed in its
    source: while `appState.croppingElementId` names an element that is not
    an Excalidraw image, the interactive renderer draws no transform handles
    and `maybeHandleResize` returns before any resize or rotation, while a
    drag still moves the element; the guard keeps it naming the one
    selected token (its "leave the crop" hint hidden). It is held by
    `e2e/board-play-mode.spec.mjs` (the state named, a second click not
    entering, a drag from the south-east handle's place changing nothing),
    which fails if a later Excalidraw changes it. The bar's − and + left
    the token card (they lived only in the entered state); a double click
    on a token opens its note beside the board. *Chosen in the code*: (q)
    for a window that does not run the scene (a player, a reader) a press on
    a token on the board selects it (its panel) and **never drags it** — the
    lightest of the QA's two ways (M1: a player's drag on the board sent
    nothing and left her window wrong): she moves it in Jogar, or by the
    arrows with it selected, both judged by the server as before; (r) a map
    card outside a scene keeps its handles (ADR 0090's maps are arranged on
    the board), one inside a scene does not (its grid is aligned on it).
    *P0-2 and P0-3, Jogar runs a turn* (`board/playView.tsx`,
    `playTokens.tsx`, `playHit.ts`): one handler on the stage hits a token
    by its circle padded to 28 px with a mouse and 44 px with a finger at
    any zoom, the nearest centre winning; a click selects (a ring in the
    accent and, not by colour alone, the name plate made solid) and shows
    the board's own `TokenPanel` beside the token (a sheet with × at a
    phone's foot); a drag of a token this viewer moves moves it without
    selecting, a press on anything else pans; a second click within 380 ms
    or Enter opens the note beside the table (`openFile` aside); Esc lets go
    of the selection and never leaves Jogar. Name plate and bar are drawn
    at one screen size under each token, hidden under 34 px of token. The
    selection is told to the board (the game master's token view of T12
    follows it). *P0-4, doors and walls in Jogar* for the game master and a
    co-game-master: `useWalls` hands Jogar the walls as played, the door
    toggle and the same "Walls" switch; the walls are drawn on a canvas over
    the tokens, `DoorButtons` follow Jogar's camera; nothing of it is
    mounted for a player (the canary in `e2e/board-play-mode.spec.mjs`: her
    Jogar has no door element, no switch, and no word of a wall, a secret
    door or a hidden token). *P0-5, named entry* (`board/sceneBar.tsx`,
    `playBar.tsx`): the scene's bar reads *▶ Jogar · Grade… · Paredes ·
    (show walls) · Névoa · Pausar · Régua* (bring and player window as
    icons), an icon and a word each (`board/vttUi.tsx`, the app's icon set,
    at the maintainer's word *"cadê ícones?"*); the play, pause, bring,
    window, walls, fog, ruler, scene and token-settings icons left the
    board's top-right toolbar (*Fazer uma cena* and *Tornar token* stay
    there: they act on a selection). Jogar's bar: *Preparar* (a player:
    *Ver o board*) · *Paredes* · *Névoa* · *Grade…* · *Pausar* · *Trazer
    todos* · *Janela dos jogadores* · zoom; on a phone the first five as
    icons, the rest behind *Mais* in the same order. Jogar opens at the
    board's camera (the same middle and zoom) when the scene is in view,
    else fitted, and *Preparar* hands its camera back. *P0-6* the decided
    (a): a table player (`tokens.seat()` is "player" at a table) opening a
    board with a scene lands in Jogar on the scene of a token she moves,
    else the first, once per board opened, the camera on her token (at
    least 44 px across, held on the scene); one line of help the first time
    (this browser's memory only). Found and fixed on the real server: a
    fogged map's tile that came after the wanted list was worked out again
    was dropped (`fogMapView.tsx`), so a player's Play showed her revealed
    room blank until the camera moved. *P0-7*: the game master's veil at one
    fixed strength (0.62) with a stronger hatch, on the board and in Jogar;
    in Jogar a token under his painted fog is dimmed, outlined dashed and
    said *sob névoa* (plate, panel, screen reader), the bar says the count
    (*3 áreas cobertas*) beside *Névoa*, whose menu reveals or covers it
    all (P1-1's shapes in Jogar are not built). Also: a co-game-master is
    told by a seat flag (`tokens.seat()`), no longer by `pause.can()`; the
    fog's invisible strokes are no longer drawn into the copies of drawings
    laid over each card (the QA's M7: a player's stroke drawn in the wrong
    place on the game master's phone). Not built (P1): Jogar's ruler,
    quick fog shapes, the card plane split, the note-dropped question of (c).

    **As built (the acceptance gate's fixes, 2026-11-17).** The gate
    (`~/.cache/verso-kit/fable-vtt-gate-2026-11-17.md`) found P0 not ready
    for the maintainer's test; its must-fix list D1–D10 and the minors
    D11–D19 (but the initiative) were built as it prescribed, checked on a
    real `verso serve` over plain HTTP with a game master and a player on a
    desktop and a 390 × 844 phone, light and dark. *D1*: in Jogar the stage
    decides what a press hits — a token by its padded circle first, then a
    door by its button's radius (never under 11 px; 14 mouse, 22 touch;
    `playHit.ts` `hitDoor`/`hitPlay`), else the map; the door buttons take
    no pointer there (they stay for the keyboard) and are sized
    `clamp(12, 0.55 × cell × zoom, 22 mouse / 34 touch)` px on the board and
    in Jogar alike (`doorButtons.tsx`). *D2*: Jogar never opens with a cell
    under 32 px (`playCam.ts` `openCam`); when that raises the zoom it
    centres on the tokens players move — *chosen in the code*: the game
    master's window does not know whose token a note is, so it takes the
    tokens that are not hidden and not under his painted fog, else every
    token, else the scene — held on the scene. *D3*: the token's panel is
    placed beside its token on the board as in Jogar (`panelPlace.ts`), on
    the board by the board's view watcher without a React render; a phone
    keeps the sheet. *D4*: the plate names a token from 20 px of token, its
    bar from 34 px or when selected. *D5*: one table bar (`playBar.tsx`,
    `sceneBar.tsx` gone) docked as a row above the canvas and the stage, in
    both modes, its first verb ▶ Jogar or Preparar, never wrapping: from
    900 px of pane an icon and a word, from 560 px icons only, under it the
    first four and *Mais* (a bar whose words still overflow steps down a
    form); the zoom left it for three buttons at the stage's bottom right
    (behind *Mais* on a narrow pane); the fog count stays only in the
    *Névoa* menu; Jogar and Preparar hand each other the same scroll and
    zoom (measured: a token 0.25 px apart). *D6*: *Pintar a névoa…*, *Cobrir
    tudo*, a separator, *Revelar tudo…* asked through the app's question
    (Cancel focused). *D7*: a fogged token at 0.9 opacity, no grey. *D8*:
    `useFog`'s `edit` takes a callback told when the editor closes; Jogar
    opens again on that scene at the board's camera. *D9*: the leaf's
    read-only line is not shown in Jogar and has padding on a board; a
    player's bar on a phone floats at the stage's top right (44 px
    buttons). *D10*: *Meu token* (a player's second verb) glides to her
    token at no less than 44 px; a drop within 48 px of the stage's edge
    glides the camera so the token sits 96 px inside (held on the scene);
    she lands on her tokens' box grown by four cells, her token 36 to 96 px.
    Minors: a refused move's line goes at the next drag or step (D11); the
    board's pause note is lifted by the pane's width, read from the board's
    view (D12; a CSS container query was not used: it would make the board
    a containing block for the player window's fixed layer); the help line
    is one wide box (D13; no arrows hint on touch); opening a sheet drops
    the panel and keeps the token in view when the stage narrows (D14); a
    picture not decoded after 400 ms says *Carregando o mapa…* at screen
    size (D15); no walls canvas is mounted for a player (D16); a locked
    door's button unlocks first and opens on the second click (D17); the
    bar's steps are named by the visible label (*PV: menos um*, D18); a
    selected token on the board has a 2 px accent ring (D19). Found on the
    way: Excalidraw's own narrow-layout buttons set themselves visible
    through Jogar in a split (now hidden), and the board's panel for the
    token Jogar selected was mounted under Jogar too (now hidden). Not
    done: Q1 (tokens of one note sharing HP) waits for the maintainer.

    **As built (the maintainer's test of 2026-11-18).** The installed app
    on a local folder, then the QA server, as game master:
    - *A note dropped on a scene* asks **Token ou cartão?** (P1-6, decided
      (c), as asked): Token (focused), Cartão, Alfinete (offered only when a
      map card lies under the drop), Cancelar; a real dialog (focus kept
      inside, Esc cancels, focus back where it was); asked once for several
      notes, added as one undo step; a choice leaves the focus on the board,
      so one ⌘Z takes it back. Asked for a drag from the file tree, the
      folder page, the table's files and Inserir › Nota ou arquivo (the
      phone's Arquivo). Only a game master's window asks; outside every
      scene a note is pinned on a map, else a card, as before.
    - *A scene's map is never dragged* in Preparar: a press whose topmost
      hit is the scene's map (or a map card inside a scene) selects it with
      no handles and starts no drag; the arrows never nudge it; taken out of
      a multi-selection before a drag. It moves only through the scene
      dialog's alignment.
    - *A token taken off the board says so*: "Ana saiu do board ·
      Desfazer" (gender-neutral; several: "N tokens saíram do board"), over
      Jogar too, 8 s, held while hovered; Desfazer puts it back as one step.
      Any deletion counts (the HUD, Delete, a cut, another window). In Jogar
      Delete, Backspace and ⌘X delete nothing.
    - *Several tokens of one note* (Q1 of the gate; he did not answer, so the
      gate's recommendation is the default, **chosen in the code, his to
      change**): one token of a note reads and writes the note's tracker;
      each further one keeps its own `verso.token.hp: {current}` (from the
      tracker's maximum, bounded by it), written as a board edit; the HP
      pill says *PV da ficha* or *PV deste token*; the coarse state served
      to players follows each token's own HP; `hp` is never served (the
      allowlist). The one that reads the note is, of its tokens holding no
      `hp`, the one of lowest number (Q12's, stored on the token), never
      the first in the board's order (`token.ts` `readerOf`). The game
      master's window gives every other token of the note that holds none
      its own `hp` (at the maximum) with any write of his that touches the
      note's tokens — a second one placed, a copy or a paste, a move,
      bringing one to the front, taking one off, a change of hit points by
      a token's − or + — and never on opening the board or looking at it
      (invariant 7; `board/tokenNumbers.ts`); taking off the one that reads
      the note leaves none reading it. So whatever writes the note's hit
      points (the token's − and +, the statblock's tracker in the note, a
      hand edit), taking a token off or bringing one to the front passes
      the note's value to no other (the bug hunt of 2026-12-03; the fix
      round of 2026-12-06). A token holding `hp` never reads the note.
    - *The token's HUD* (his words: *"fazer igual no Foundry: quando clica
      no token aparecem botões flutuantes em volta"*, after *"um card
      gigante ocupando a tela"*): the panel became round buttons around the
      token — left Esconder/Mostrar and Ficha, right ⋯ (Ajustes, Imagem,
      Tamanho, Iniciativa where offered, then Tirar do board, asked first),
      the HP pill (− value +) above or below — 32 px (44 px on touch), each
      with its title and label, the token's centre left free to drag,
      flipped at the pane's edges, a one-row strip at the foot when the ring
      cannot fit; a player sees Ficha and her own HP. Our own design from
      the pattern's public description; nothing of Foundry's.
    - *Keys*: once a token is selected by a click, on the board or in Jogar,
      the arrows and W A S D move it a cell a press through the judged move,
      wherever the focus is in the board or Jogar (never in a text field);
      a click on a HUD button leaves the keys working.
    - *Painting fog* shows the shape under the pointer during the drag
      (rectangle, brush, polygon) and writes on release; the committed fog
      is composed once per view, so a pointer move costs 0.2 ms of frame
      work instead of 13 ms (150 strokes, Docker Chromium).

    **As built (2026-11-18): where everyone is, and the call** (the
    maintainer: *"tem que ser possivel invocar o jogador pra ver o mapa
    certo"*). A window at a server's table says which board and scene it
    plays (`table_here`, kept in memory, gone with the window); the game
    master and a co-game-master are told live (`table_where`, the event
    `table-where`): in the Table panel and as one line in Play's bar ("Nesta
    cena: Ana, Bia - Em outra: Bruno (Torre)"); a click on a name goes to
    that board and scene. **Call** (a named player), **Chamar todos** and a
    token's **Chamar para cá** (`table_summon`, the event `table-summon`)
    bring players to the scene the game master is playing, whichever board
    they are on; a called window opens it on its own token, says *"O mestre
    te chamou para <cena>"* and offers *Voltar*. *Chosen in the code*, not
    decided by the maintainer: the game master and a co-game-master never
    report their place; one entry per account; *go there* centres on the
    tokens whose note that player edits (`campaign_status` edits), else on
    Play's opening; *Chamar para cá* calls the note's editors, else everyone
    who sees the board, and says so; the Table panel's Call needs a scene
    open in Jogar; a call waits up to 8 s for its scene to load; the player
    window (the lens) refuses all three commands.
    **The table bar as icons** (the maintainer: *"faz mais sentido serem
    apenas ícones com hover rápido mostrando o que é"*): one row, the same
    order in Prepare and Play, icons only, in four groups — the mode
    (Jogar · Preparar), the tools (Régua, Paredes, Névoa, Grade, Teleporte),
    the switches (walls and doors shown, the players' sight, the pause,
    Explorar; the state is the icon pressed) and the session (Meu token,
    Trazer todos, Chamar todos, Janela do jogador, ⋯) — each named by a
    tooltip of ours after 200 ms (at once for the keyboard; Esc puts it
    away); where the row is short the rest go behind ⋯ in the same order,
    a sheet on a phone. **One tool is open at a time**; a tool clicked in
    Jogar (Régua, Paredes, Névoa) opens on the board and returns to Jogar on
    Done; the wheel, Ctrl/⌘ with the wheel and a pinch zoom in every tool and
    in Jogar; the ruler's bar is one line.
    **Short of room (the real round of 2026-11-18, final shots).** The game
    master's where line never ends in an ellipsis that hides every name: its
    words *Nesta cena:* / *Em outra:* give way to an icon each, then the line
    becomes one chip (*2 aqui · 1 fora*) that opens the list of names, each
    a way there; only then do the bar's icons go behind ⋯. A phone's bar
    starts as the chip (no longer the names behind ⋯), and has no chip while
    nobody is listed. The player window hides the pane's tabs and its board
    host does not isolate its layers, so no chrome of the app paints over
    Jogar's bar. A selected token's HP pill keeps clear of the other tokens
    and their name plates (it slides along its token, else goes below it and
    below its own plate), and its columns keep a gap from its own plate. On
    a phone, the game master's *Vendo como* keeps the token's name on its
    bar beside *Ver tudo* (*Vendo como* gives way first, the name is
    shortened last); the ghost count stays on the line under it.
    **The player window and the map**: *Ver como jogador* and the lens are
    served the map as that player is (`table_fog_map`, `table_fog_tiles_get`,
    `table_pauses`, the initiative), with its fog; a map that cannot be
    loaded is said ("The map could not be loaded"), no longer told as "this
    scene has no map picture".

    *As built (as requested by the maintainer 2026-11-18).* "Por que as
    notas somem ao entrar em Jogar?": for who runs the scene (the game
    master, a co-game-master) Jogar draws the board's note cards that lie in
    the open scene or overlap it, read-only, as the board draws a note's
    card, over the map, the grid and the fog's veil and under the tokens;
    never dragged (a press pans) or edited; a click, or Enter or Space,
    opens the note beside and Jogar stays; one hidden from the players is
    dimmed, dashed and said (`board/playCards.ts`, `playNotes.tsx`). A
    player is drawn the note cards her board holds (a note she may not read
    reaches her as the locked card, never drawn in Jogar; a hidden one
    never). A note opened while a board is in Jogar (the quick switcher,
    the search, the tree, Jogar's own open beside) goes to the pane beside
    it, never over it; a board still takes the place (a call). Jogar's keys
    pass the app's hotkeys on, and ⌘Z / ⇧⌘Z are the board's history for who
    runs the scene. Tokens without leaving Jogar: a note dragged from the
    file tree onto the stage is asked "Token ou cartão?" as on the board
    (decided (c)), at the point under Jogar's camera, snapped; "＋ Token"
    (Adicionar token), last of the bar's session group, picks a note and
    puts its token at the view's middle, held inside the scene, on the
    nearest cell no token stands on, snapped — each one step of the history
    (`board/playAdd.tsx`). Chosen in the code: cards for who runs the scene
    only; ＋ Token in the session group, last; a further ＋ Token goes to the
    nearest free cell; a board opened while in Jogar still replaces it;
    Jogar's ⌘Z is the board's whole history; only `.md` notes are drawn, not
    text cards. Tests: `test/playCards.test.mjs`,
    `e2e/board-play-notes.spec.mjs` (desktop, a player, 390 × 844).

    *As built (P1-3, 2026-11-18).* Jogar draws the drawn elements inside the
    open scene — the players' annotations (T10b, T10c) and the game
    master's drawings: strokes, shapes, lines, arrows, text, with the text
    bound to one — read-only, as one picture (`exportToSvg`, as
    `overlays.ts`) between the grid and the fog, so a player's fog covers
    what lies under it. It is made again only when an element's id or
    version, the theme or a dimming changes, never for a pan or zoom. It
    takes no pointer (a drag pans). Never a card's element, an edge or its
    label, a fog stroke, a tracing, an invisible element. A hidden drawing
    is the game master's alone, dimmed (not in his token view). A player's
    window draws only what its board holds. Chosen in the code: not clipped
    to the scene's box; pictures and text cards not drawn; drawing in Jogar
    stays P2 (P2-1) (`board/playDrawings.tsx`, `playCards.ts` `drawingsIn`;
    `test/playCards.test.mjs`, `e2e/board-play-drawings.spec.mjs`). One
    Ctrl/⌘ wheel notch zooms at most one plain notch (≈1.21×, `boardNav.ts`
    `wheelFactor`), on the board and in Jogar.

    **As built (the fix wave, 2026-11-18).** *Where everyone is*: out of Jogar
    a player's window says the scene its bar names, so a player in *Ver o
    board* counts for the game master's line as in that scene, not *Em
    outra*; a player called to a scene while her token stands in another is
    told *Seu token está em <cena>: aqui você só vê o que o mestre mostrar*,
    the name as she is served it. *The player window* (396731bb) asks for its
    own files (the board's styles and fonts, PDF maps and fonts, dice
    textures and sounds) from the site's root (`fromRoot` in `version.ts`;
    at `/v/<token>` the relative name had come back as the page, so the board
    drew with no styles), the server answers 404, never the page, to a name
    with a file's extension that names no file, and the window hides the
    app's frame so the play view covers the whole page. *The wheel* (63f2c365)
    with Régua, Paredes, Névoa or Teleporte on: the plain wheel, Ctrl or ⌘
    with it and a pinch zoom the board about the pointer at Jogar's rate;
    with none on, the wheel stays Excalidraw's own. The board's search island
    stays out of the map's way while the right panel is open (⌘F brings it
    back). Every built-in statblock layout labels its fields in Portuguese,
    with a test.

    **As built (the gate's fixes, 2026-11-18).** *Onde estão* said "Bruno
    Cripta dos Sussurros › C…": the board came first and the ellipsis cut
    the scene, the one useful word. A place is now the scene first, then
    its board only when it is not the board the game master is on
    (`placeWords`, the panel's list and Jogar's line alike). The drop's
    question names the choices it shows (*Token, cartão ou alfinete?* on a
    map, *Token ou cartão?* elsewhere), and its choices and *Cancelar*, the
    call's and the bring's *Voltar* and close, and the removed token's
    *Desfazer* carry the app's icons (`vttUi.tsx`'s `Ico`), never a bare ×.
    A door's line (*Porta aberta.*, *Porta fechada.*, unlocked) is said as a
    finished action's (`doneLine.ts`): the next press or key puts it away.

    **As built (the UX review of 2026-11-19, I6).** *A player with
    no token in the scene she plays* landed on a dark box with no word (the
    screen reader alone was told "0 tokens"). A line on the stage now says
    *"Você não tem token nesta cena: você vê o que o mestre mostra."* /
    *"You have no token in this scene: you see what the game master
    shows."*, with *Ver o board* and, when a token of hers stands in
    another scene, *Ir ao seu token em Torre* (that scene opens, the camera
    on it); the first-use help about moving her token is not shown with
    it, and *Meu token* stays hidden as before.

    **As built (the UX review of 2026-11-19, I9).** *One tool looks
    active*: while a table tool (Régua, Paredes, Névoa, Teleporte) is on,
    Excalidraw's own pressed tool is drawn as its others are
    (`sceneLayer.tsx` marks the board, `board.css`); its state is kept.

14. **Every read path** (I12, B4). Replaces the first draft's parenthesis. A
    row per path, as 0110 item 18; **a canary per row** (a token, a card and
    a drawn element under fog and out of sight; a secret door; a hidden
    note's token; a light outside sight; a token's later moves after it left
    sight) is the acceptance of T11 (and of T12, T13, T14 for their rows),
    and the rows marked T0/T4 are accepted in those steps. Every **write**
    path of a token's position is in item 5's table, each ending in one
    judge; the roles each row applies to: item 22.

    | Path a non-game-master reader has | Who filters | Test |
    |---|---|---|
    | The board file's bytes (read, `read_text`) | the projection, key allowlist (item 1) + scene geometry | canary absent from the bytes (T0, T11) |
    | Sync to a player's device; the projected file's revision (`revision_of`) | the projection; sync of a fogged board debounced (Q19) | canary absent on the device; no revision change for a move out of sight, nor for a change whose projection is equal (item 1) |
    | The board's room and the shadow (0113 H), the read-only shadow (Q8) | `board_sight` (join, updates, `lay_over`) | canary never in a room message; an edit to an unseen id refused |
    | Presence: pointer, laser, selection, drag, ruler | `presence::for_player` (Q14) | a drag and a ruler under fog never relayed |
    | Map tiles at every level | the tile server, masked by fog and sight (item 9), one small tile decoded at a time | top level and edge tiles blanked under fog; missing tiles serve the scene covered |
    | The map picture's own file and URL; the same picture on another board, in a note, as a copy | `may()` with the picture set to "Does not see" (Q6b) | the file refused to a player |
    | A token's picture from its note's frontmatter (item 4) | the note's access, then the picture's `may()` | a hidden note's frontmatter picture never served as a token's face |
    | Ghosts (Q18) | the server, from what it served: frozen at the moment the token left sight; the record holds only id, cell and frozen public face (item 15) | a token's moves, bar, name and deletion after it left sight never reach the player; under *per party*, a ghost of a hidden note's token never carries the note's name to the account that does not see the note |
    | Lights, darkness, darkvision (item 11) | the sight function on the server; only the lit sight outline served | a light outside sight absent; no light's position or radius in any message |
    | Teleport points and where they lead (item 21) | the projection (Gone unless shown) | a hidden point and its destination absent; the destination's scene served only by the token's arrival |
    | A refused move's answer (Q14b, item 20) | the move check (`judge_move`, item 5): one answer, no position | the answer says "blocked" or "paused", never where the wall is (on drop; live sight: item 10) |
    | Live sight during a drag (Q5b) | sight fed only from positions that passed the move check (item 10) | a drag through a wall serves nothing beyond it |
    | The client's tile and picture caches (0090 item 4; the browser) | keyed by account, dropped at sign-out (item 9) | after the game master signs out of a shared device, no unmasked tile for the next account |
    | "Bring everyone here" (item 13) | sent only to viewers who see the board, as a rectangle, never an id; the camera shows each viewer's projection | nothing under fog shown at the target; no name or id in the message or the announcement |
    | History and `history_copy` (0091) | the same projection over every version, with today's fog | an old version never served unfogged |
    | Conflict copies of a board | a `(conflict)` copy keeps the original's access and fog | canary absent in the copy |
    | `board_preview` (`reader.rs`), hover preview (0085), thumbnails | the projection | canary absent in the preview |
    | "Show to the table" (0110 item 9) | the projection of each viewer | canary absent |
    | Export of a board as a picture (0090 item 6), by anyone not the game master | the projection | canary absent in the picture |
    | Share links and their readers (`share_board.rs`, 0081, 0087) | the same projection (fog applies to every non-owner reader) | canary absent for a share reader |
    | Search and the index (a card's text, a file card under fog) | the query, with the fog state (the index is per folder, not per viewer) | a word under fog not found |
    | Backlinks, unlinked mentions (0089), the graph | the query, with the fog state | no link from a fogged card |
    | "New" notices (0084) | the notice's audience, with the fog state | no notice naming a fogged card's note |
    | The Table log and initiative (0107, item 12) | the entry's shown state, secret rolls (Q15) | a hidden entry's name and check absent |
    | Side panel lists (pins, tokens) and the board's outline; the player's "in sight" list (item 16) | built only from what the server served | canary absent from the list |
    | The play view and the player window (item 13) | the projection in `verso-core` | the TV shows no canary |
    | `verso mcp` on a player's device | reads the projected copy only; no server-side MCP path without the projection | canary absent through MCP |
    | An agent's write to fog, walls or lights (the game master's MCP) | invariant 8: a write to secrets, with a visible diff | — |
    | What a device or browser already holds | **nothing can filter it**: covering again or resetting does not take back what was served (Q6b, Q4) | the warning shown |

15. **Bounds** (0083; I7). `[DECIDED 2026-11-15] Q19` — **(a), the figures
    as a starting point, measured before they are fixed** (the maintainer:
    *"A"*): per scene ~~at most 4,000 wall segments~~ (`[DECIDED
    2026-11-20]` the maintainer: **no limit on walls**; past about 10,000 a
    warning, *Este mapa tem N paredes; pode ficar lento no celular*, in the
    walls editor's foot line and the Universal VTT import's dialog,
    `walls.ts WALLS_WARN`; the server never capped them), 300 tokens, a fog outline
    of 20,000 vertices after merging; at most 16 scenes per board; sight
    computed at most 5 times a second per account (through `pace.rs`);
    explored state at most 512 × 512 cells per scene; a fogged map's
    picture at most **16,384 pixels on its longest side when the game
    master's computer cuts it, 8,192 when his phone or tablet does**
    (`[DECIDED 2026-12-06]` the maintainer: raise the limit, rather than
    scale the picture down or refuse it; it was 8,192 for every device; for
    a cropped map card, item 9, the limit is the whole picture's on his
    device, which decodes it whole, and the crop's part's on the server,
    which keeps only that part's tiles). The
    reason: the picture is decoded whole once on his device and cut into
    256-pixel tiles there (item 9); 16,384 × 16,384 (268 megapixels) is the
    most a computer's web view holds as one picture on a canvas (Chromium,
    Edge, Safari on a Mac: the web views of the Windows and Mac apps),
    while a phone's or tablet's holds far less (Safari on iOS and iPadOS:
    16 megapixels) and a larger cut there is not measured. Players are served
    only the tiles, so no device of theirs ever holds the picture; the
    server holds one message of tiles per upload whatever the picture's
    size, and keeps a picture's tiles in at most 96 MB per 8,192 × 8,192
    pixels of it, all scenes' in at most 4.5 GB (the 48 × 96 MB of before).
    Measured on 2026-12-06 (headless Chromium in Docker, 4 cores, no GPU; a
    synthetic painted JPEG): 8,192 a side, 1,365 tiles in 8.4 s, +371 MB;
    12,288, 3,074 tiles in 20 s, +769 MB; 16,384, 5,461 tiles in 26 to
    43 s, +1.2 to 1.4 GB at its peak, gone once cut. WebKit (Playwright's
    Linux build, as the Linux app's web view; the Mac app's WKWebView is
    not measured) cuts 8,192² in 18 s at +1.7 GB and 11,000² (121
    megapixels) in 20 s at +3.3 GB, but decodes 11,585² (134 megapixels)
    and more into a bitmap of the right size with every pixel blank. So a
    picture past 8,192² is looked at in nine points once decoded, and one
    decoded blank (its middle not blank when decoded alone) is refused on
    that device, never cut blank; the game master is told it is more than
    his device opens at once and that the Windows app or a Chrome or Edge
    browser cuts it. Cutting such a picture in bands of rows decoded one at
    a time worked there but held +4 to +6.8 GB, and in Chromium a band
    costs a whole decode: not taken. A picture past the limit is refused
    once, before its pixels are decoded, the game master told its size and
    the limit, and an older server's lower limit is said the same way, as
    is the server's refusal of its tiles' bytes (a PNG's tiles are kept
    lossless: a synthetic 16,384² PNG's came to 512 MB, past its 384); the
    players are told only that the scene's map has not reached them. Device
    sync of a fogged board debounced to one
    change every 2 seconds. Per-move cost: with vision, a drop recomputes
    sight for each player and changes each player's projection, so live play
    goes through the room and the file sync is debounced; live sight during
    a drag (Q5b) and lighting (item 11) add to it. **A measuring task is the
    first item of T11, T12 and T13**, on VM 107 (1 core, 1 GB) and on the
    maintainer's phone, as 0090 item 4 did.
    `[DECIDED 2026-11-15] Q18` **explored memory** (I3) — **(a) and (b):
    explored areas and ghosts** (the maintainer: *"A e B, essa parte do
    fantasma é bem maneira"*). Explored memory is **per grid cell** (bounded
    by the grid, cheap on the 1 GB server; a scene with vision needs a grid,
    or an implicit one), kept per unit of the fog's scope (Q4: player, party
    or token). **A cell is remembered as explored only when the whole cell
    was in sight** (N-B4): a cell seen in part is served only inside the
    live sight outline and goes back to covered when sight leaves it, so
    explored is always a subset of what was seen — a wall crossing a cell
    never lets the strip of floor beyond it be served. Canary (T12): a
    secret room one wall away from an explored corridor has no pixel served.
    An explored area serves **the map, what the game master marks
    static, and the ghosts**, never a live token or anything that changed
    since it was last seen (the monster that moved behind the party stays
    unseen; its ghost stays where it was seen). "Forget explored" and "Reset
    fog" (Q4) exist, and cannot take back what a device holds.
    **Ghosts** (last-seen positions of tokens). `[PROPOSED]` rules, so that
    **a ghost never tells more than was seen** (0110 item 18):
    - a ghost is made by the server when a token it served to that account
      (or scope unit) leaves its sight. **A ghost stores only the token's
      id, the cell where it was last served, and the token's public face
      (Q12) frozen at that moment** (N-B3) — never the note's path, name or
      picture, whoever it was served to. When it is drawn, a viewer who may
      see the note is drawn the note's present face by their own right (it
      is theirs to read); every other viewer, the frozen public face. So
      under *per party* or *per token* (Q4) a ghost shared by several
      accounts carries to none of them more than the public face. A token
      with no public face leaves no ghost (below);
    - it is **frozen**: the token's later moves, its bar, a changed name or
      picture, its deletion or its being made `secret` are never reflected;
      the ghost goes only when its cell comes into sight again (the viewer
      then sees what is there now), or by "Forget explored" or a reset;
    - a token never served to the account leaves no ghost; nor does one
      with no public face (Gone, Q12), one already `secret`, or one the game
      master hides while it is in sight (his hiding wins);
    - kept with the explored state (outside the file), at most one ghost per
      token per scope unit (bounded by Q19's 300 tokens);
    - drawn faded with a "last seen" mark, not told by colour alone; listed
      as "last seen" in the player's text equivalent (item 16);
    - the game master may turn ghosts off per scene.

16. **Accessibility and languages** (0035; I11). Requirements per step:
    - **T1** grid: hex keys — six neighbours, mapped to the keys; **DECIDED
      2026-11-21** (ADR 0124's *W A S D*): a slanted neighbour is two
      direction keys pressed together (W+D, S+D, Up+Right…) on a flat-top
      and a pointy-top grid, no modifier; grid contrast over any map at the
      3:1 floor of 0109.
    - **T4** tokens: listed in the side panel as the pins are (0090 item 7),
      each named after its public face (or its note, for the game master); a
      touch target that keeps its size at low zoom; the bar's value as text
      and its state not by colour alone. **T10**: moved by the arrow keys or
      `W A S D` one cell at a time (Q5b); on a hex grid by T1's keys.
    - **T4b** token maker: the crop and the border set by keys and fields,
      not by pointer only.
    - **T6** initiative: the tracker is a list operable by keyboard (order,
      check), each check a real checkbox with its name.
    - **T7b**: the moved view announced politely, with no place named.
    - **T10** the pause: shown as text and icon (not colour alone),
      announced politely; a refused move announced.
    - **T11** fog: painting by cells and by room without a pointer; fog vs
      explored vs seen vs ghost not told by colour alone; the game master's
      text equivalent ("3 areas hidden"); the **player's** text equivalent —
      what is in sight and what was last seen, as a list made only from what
      the server served.
    - **Phone** (0076; the game master's device too, the maintainer tests
      there): drag-a-token vs pan vs paint-fog on one finger by an explicit
      mode switch; the tracker, the pause and the fog tools reachable at
      390 × 844 and in landscape, every hide with a way back.
    - Reduced motion honoured for token glide, camera follow and "bring
      everyone here"; pt-BR and English.

17. **Atlas VTT: what may be read, what may not be taken** (I10).
    `[DECIDED 2026-11-15] Q20` — **another rule than the fence proposed**
    (the maintainer: *"não vejo problema algum abrir o código do atlas vtt,
    nosso sistemas é em outra linguagem e outro paradígma"*): **reading
    Atlas VTT's source is allowed**, to learn how a feature behaves. The
    survey's reading of UI strings and doc comments is thereby admissible.
    What his answer does not say, and rests elsewhere (N-I13):
    - **Copying its code is not allowed** — not by this answer but by the
      licences: Atlas is AGPL-3.0-only and Verso is MPL-2.0
      ([0005](0005-license.md)), and 0090 already left Atlas's code out
      (*"not copied"*). Names and structures stay Verso's own (0120's
      `walls` format, the board's vocabulary).
    - `[PROPOSED]` **nor translated** into Rust or TypeScript — the author's
      legal caution, **his to confirm**: a line-by-line port of AGPL code is
      the risk that matters, though "another language and paradigm" may make
      it look like none.
    - `[PROPOSED]` **a record of what is read**: a PR whose author read
      Atlas's source says **which files, for which behaviour**; the
      algorithm it implements cites a public description (a paper, an
      article), not Atlas; no Atlas file is open while the code is written. Any
    geometry library for sight or collision is a new dependency (CLAUDE.md
    §4): `[PROPOSED]` none, pure code in `verso-core`.

18. **What is not taken now.** `[DECIDED 2026-11-15] Q17` (the maintainer:
    *"gerador de masmorras pode vir para o roadmap, seria massa, bem como
    geração procedural de mapas hexagonal ou geradores de mapas de
    pointcrawl. Mapas animados para depois, sobre andares e telhados,
    poderia ser apenas um mecanismo de teletransporte de tokenentre cenas
    ondeo mostre liga dois pontos. Seriamaneiro"*). Of the list offered:
    - **levels and roofs**: answered by **a teleport of tokens between
      scenes**, the game master linking two points (item 21, step T14);
    - **a dungeon generator of our own**: to the roadmap (it was "Watabou
      covers it, 0120"); with it, his additions **procedural hexagonal map
      generation** and **pointcrawl map generators** — three roadmap rows
      (After V1, items 12–14), phase to be decided;
    - **animated maps**: later (After V1, item 15); **asked for by the
      maintainer on 2026-11-19 and 2026-11-21** and built on 2026-11-21: a
      video map (item 9, "As built (a video map)") and a scene's weather
      (item 11, "As built (weather)");
    - the rest stands as not taken, each needing its own request (his answer
      named only the above): TrueScale, spell-effect animations, ~~auras~~
      (asked for by the maintainer and built 2026-11-21, item 3's *As built:
      auras*), encounters, ~~kept area templates~~ (asked for by the
      maintainer 2026-11-19, built 2026-11-20, item 3's *Area templates*),
      game-system presets beyond 0015, sound moods (0116's later items).

19. **The token maker** (Q2, his request; `[DECIDED 2026-11-16]` as
    proposed, *"Como proposto"*). As Atlas has (*"Tokens from images, with a ring, crop,
    default size"*, the survey): from a picture of the folder (or one
    dropped in), the game master — or a player for their own note — places
    a **round crop** (pan and zoom inside a circle) and a **border** (a ring:
    width and colour, from the theme's tokens or picked), and Verso writes a
    **new picture file** (WebP, or PNG where WebP cannot be encoded) beside
    the note or in a folder he picks — never over the source picture — and,
    by the same action, sets the note's token property (item 4) to it. It is
    a user action with the written result shown (invariant 8's spirit); the
    property write goes through the ordinary property edit, with the
    concurrency check (invariant 11) and nothing else in the note touched
    (invariant 7). Made on the device, in the page; nothing new on the
    server. Starter token packs are not part of it.

    **As built (T4b, 2026-11-16).** In the token's dialog (*Token*, so also
    from its row in the outline, the way to it on a phone), *Make a token
    picture…* opens the maker (`board/tokenMakerDialog.tsx`; its pure parts,
    `board/tokenMaker.ts`): the source is a picture of the folder (the
    window's file picker), or one chosen from the computer (a file input;
    a drop onto the dialog too), only read. The crop is a point of the
    picture and a zoom (1 to 8; 1 = the shorter side across the circle), held
    so the circle's square stays inside the picture; moved by the arrow keys
    (a twentieth of what the circle shows; Shift a quarter), zoomed by `+`
    and `-` (a tenth), by a slider with its own − and + buttons and by the
    wheel, moved by the pointer's drag; the preview canvas takes the focus
    and is the keys' target, every control is a labelled field or button.
    The ring is a width (0 to 20 % of the diameter, 6 by default) and a
    colour: three swatches that are the theme's own tokens (`--seal`,
    `--ink`, `--paper`, resolved to `#rrggbb` at the dialog's opening) or a
    colour input. The preview is the very drawing that is written
    (`drawToken`: the crop's square clipped to the circle, the ring inside
    its edge, the corners transparent), with the file's name and the words
    "the source is left as it is and nothing else in the note changes"
    before *Make*. *Make* encodes the picture with the browser's own canvas
    (`toBlob("image/webp", 0.92)`, PNG when the browser answers anything
    else; no library, no new dependency) and the window
    (`leaves/boardTokens.ts`, `tokens.maker`) writes it through
    `create_file` **beside the note**, named `<note> token.webp` (`… token
    2.webp`, … while a name, in any letter case, is taken; also when it was
    taken between the choice and the write), never over the source; then
    sets the note's `token-image` to a wikilink by name
    (`"[[Goblin token.webp]]"`) by the ordinary property edit
    (`setNoteProperty`: the note's open tabs saved first, the text read
    with its revision, written with it — invariant 11 —, only that key's
    lines changed — invariant 7). Refused with a word (and nothing made)
    when the person lacks *Edits* on the note or the right to put a new
    image into it (`may(note, "edit")` and `may(note, "attachImage")`); a
    property that cannot be written (a `token-image` that is a list) leaves
    the new picture and says so. Made in the page: nothing is sent to the
    server. **Chosen in the code**, `[PROPOSED]` details he confirms: (1)
    the output's side is the crop's source pixels within 128 to 512; (2)
    the file goes beside the note, not "in a folder he picks" (the
    alternative of item 19's text is not built); (3) a token's own
    `image` (the public face's picture, item 4) still comes before the
    note's property, so the new picture shows for whoever sees the note
    only while the token has no face picture of its own; (4) the entry
    points are the token's dialog and its row; the note's properties panel
    has no natural place for it (a property is a value there) and gets
    none; (5) only the game master's window offers it, since a token is
    the game master's until T10 — "a player for their own note" waits
    for T10, the maker itself already writes only what `may()` allows;
    (6) the board's round box still draws its own thin ring over the
    picture's. The reader's keyboard path: no pointer is needed for any
    step. Tests: `test/tokenMaker.test.mjs` (geometry, drawing, name,
    link, words), `e2e/board-token-maker.spec.mjs` (desktop and 390 × 844,
    both browsers: open, keys, ring, a new file beside the note, the
    property, the source's bytes unchanged, a second make taking a free
    name, the picture shown; a picture chosen from the computer and Escape;
    refused when the right is taken away).

20. **Pausing a scene** (Q3b). `[DECIDED 2026-11-17]` design (the maintainer: *"sim, mas deverá ser possível ler as coisas, notas, propria ficha, etc..."*: reading notes, a player's own sheet and everything outside the scene's moves and edits stays open while paused; the bar click below: *"sim"*): a switch of the game
    master's on the scene, in the play view and on the board ("Pause the
    scene"). While a scene is paused the server refuses **every player's
    move and edit inside the scene** (`MoveToken`, key moves, a drop) with
    one answer ("the game master paused the scene"), and **neither relays
    nor feeds to sight** any player drag of it (item 10); the game master
    moves anything. The pause is session state,
    kept beside the explored state (item 8), never written to the board
    file (0012); every viewer is told the scene is paused (item 16). The
    Table's dice and chat are not paused. `[DECIDED 2026-11-17]` (N-M8): a click on a
    token's bar (a write to the note, not the board) is not refused by the
    pause; the module gets a name other than `pause.rs`, which already
    exists in `verso-server` as a test hook.

    **As built (T10, 2026-11-17).** `crates/verso-server/src/table_pause.rs`
    and `db/table_pause.rs` (schema **30**, `table_pauses`: folder, table root,
    board, scene; one row per paused scene, at most 2,000 per table; the paths
    follow a rename or a move and go with a deletion, the bin and an undone
    table, as the doors' do). Two commands through the contract
    (`crates/verso-contract/src/table_pause.rs`): `table_pauses` (the board's
    paused scenes) for **anyone at the table who sees the board**, and
    `table_pause_set` for **the game master alone** (`Action::Pause`; a
    co-game-master and a phone are refused, a paired phone not even offered
    it). The event `table-pause` carries the board's paused scenes to every
    other window at the table whose person sees the board (the game master's
    every window, a co-game-master's, a player's while the table is open to
    them; the board's path as a share's window names it), and to no window of
    a person who does not see the board. The room's judge reads the paused
    scenes from the database at each player's edit that touches a token or a
    scene; a read that fails takes every scene for paused (fails closed).
    While paused, a player's move is refused with `paused: …`, and so is any
    other edit of theirs inside the scene (instead of *"inside a scene only
    the game master changes anything"*): one answer. Dice, chat, notes, a
    player's own sheet and a token's bar (a write to the note) go through
    other doors and are not touched. A player's drag of a token is held in
    her window until the drop (`boardRoom.ts`), so no drag of hers is relayed,
    paused or not, and nothing feeds sight (T12) but a judged drop.

    **Every viewer is told** (item 16): in the play view, a line at its foot
    with the two bars and *Scene paused by the game master* (*Scene paused:
    only you move* to him), the token marked `aria-disabled`; on the board, a
    note at the top with the icon and the paused scenes' names; a change
    announced politely (*The game master paused the scene Cripta.* / *The
    scene Cripta goes on: tokens move again.*); a refused move announced. The
    game master's switch (*Pause the scene* / *Go on with the scene*,
    `aria-pressed`) is in the play view's bar, in the board's toolbar for the
    scene in view, and in the phone's ⋯ sheet. Outside a server's table there
    is no pause (the host's stub answers *no table*) — **but solo play's**,
    since 2026-11-20 (the maintainer's answer B2; see ADR 0124's *As built*). Canaries
    (`tests_board_moves.rs`): the pause told to the game master's player and
    to one who only sees the board (event and read), her move refused as
    paused, her own `table_pause_set` refused, the game master's move taken
    while paused, her move taken again once it goes on; the vectors refuse
    `pause` to everyone but the game master.

21. **Teleport between scenes** (Q17's answer to levels and roofs).
    `[PROPOSED]` design: the game master places two points and links them —
    in two scenes of the board (two floors, a cave and its exit), or two
    places of one scene; `[PROPOSED]` a pin node carrying
    `verso.teleport: {"to": <the other point's id>}`, both ways or one way.
    A token whose accepted move ends on a point is moved by the server to
    the linked point (it stays the same token of the same note); the
    player's play view follows it to the other scene. A point is Gone for
    players unless the game master shows it (a hidden trapdoor), and where it
    leads is never served: a player learns the destination only by arriving,
    and then sees what the token sees there. Its rows in items 1 and 14.
    Rules (N-I11):
    - **A teleport fires only on a move that ends on a point, never on an
      arrival by teleport**, so a two-way link, or an arrival cell that is
      itself a point, never loops.
    - **The far end paused**: a refusal saying "paused" in a scene that is
      not would tell the player a hidden point is under that cell. `[OPEN]`
      for him: the answer is the plain "blocked", or the move is accepted
      without the teleport. A paused scene at the near end refuses the move
      itself, as any move (item 20).
    - **The destination**: an occupied cell does not refuse (tokens never
      block tokens, item 5); `[PROPOSED]` the editor refuses a point placed
      on a wall; a destination scene whose tiles are missing is served
      covered on arrival (item 9's fail-closed rule).
    - `[PROPOSED]` **both points are on one board**: scenes of two boards
      are not linked (his words were *"entre cenas"*; two boards would be a
      new request); "two places of one scene" and one-way links are the
      author's, as above.
    - Where vision is on, the arrival computes sight there (T12), so T14
      needs T12 for such scenes.

    **As built (T14, 2026-11-18).** *The data* is not the pin node above
    (`[PROPOSED]`) but a list in the scene's own record,
    `verso.scene.teleports` = `[{id, at, to?, shown?}]` (*chosen in the
    code*): the judge reads it in the same cached pass as the walls, and the
    scene allowlist keeps it from players. *The landing rule*
    (`board_teleport.rs`): a move whose end box holds a point that has a
    `to` lands at the pair (the nearest to the box's centre, then the
    smaller id); at most 200 points a scene; an ambiguous `to` or one to
    itself is none; never on an arrival, so no loop. *On the server*: a far
    end whose scene is paused was a plain "blocked" (Status 15, then
    *chosen in the code*; decided otherwise 2026-11-18, below); a far end in a scene she does not see is blocked; the room is
    told the destination as a new entry, and her window and her sight follow
    through the sync; a file never teleports. A player is served only the
    points shown to her, `{id, at, shown}`, never `to`. The game master's
    and solo windows teleport their own moves (`teleports.ts` mirrors the
    core, with shared test vectors). *Measured*: 0.39 ms to read the points
    at 4,000 walls and 200 points, 0.18 µs a landing, 3.9 µs judge and
    landing together. Across boards: later.
    *The words in the window.* The game master's tool *Teleporte*, a tool of
    Prepare on the table bar (one tool at a time), opens a one-line bar. A
    click in a scene puts the first point, at its cell's centre when the grid
    snaps. A second click puts its pair in the same scene or another; the
    board pans and zooms freely between the clicks. Both scenes are written
    in one change, one step of the history. A link is two-way unless *Só
    ida* is on, and its points are shown to the players when *Visível aos
    jogadores* is on. A point nearer than a quarter cell to a wall or door
    segment is refused in words, as is one on another point or in a scene
    holding 200. Esc gives up a half-made link. A picked point can be shown
    or hidden, made one-way or both ways, linked again, or removed. The
    points are drawn at one screen size, on the board and in Jogar, under the
    tokens and never answering the pointer; hidden ones dimmed with a dashed
    ring and a struck eye for who runs the scene; pairs named (→, ↔, ←).
    Other windows draw only the points served, as discs under their fog. In
    Jogar, when a viewer's own token (or the token that window moved in the
    last few seconds) arrives in another scene, that scene opens and the
    camera glides to the token; a polite line says "Ana chegou a Torre".
    *Chosen in the code*: the co-game-master has the tool; Prepare only; a
    point is put on release, never under a second finger; the game master's
    view follows only his own moves.

    `[DECIDED 2026-11-18]` (the maintainer: *"no teleporte o token deve mover
    e a tela tb centralizada no token"*): on a teleport the token is drawn at
    the landing, and the view of whoever controls it opens the other scene
    centred on the token there; so does the game master's view when it is
    "Vendo como" that token, its selection kept. A landing from the room
    always wins over the place the move asked for, even at the same version
    (a player's shadow numbers versions itself).

    **As built (the gate's B2, 2026-11-18): a shown point only where she is
    shown the floor.** The scene allowlist kept every `"shown": true` point
    for every reader, wherever it stood: a player could read where the
    stairs are in rooms she never saw. Now the per-viewer projection keeps a
    shown point only while its square is in sight or explored (a scene with
    vision), or not covered (a scene with painted fog and no vision); a
    scene with neither keeps them all. One rule in `verso-core`
    (`SceneFog::shows_point`), applied where a scene node is given its fog:
    the room and the file read with her eyes (`board_sight::serve_fog`) and
    the plain projection (`canvas_secret`, no eyes: a scene with vision
    keeps none). Canaries in the core (painted cover; sight, explored, no
    eyes, a door opened) and on the server (her shadow, both file reads,
    Bia's read-only shadow).

    **As built (Status 15 and the gate's fixes, 2026-11-18): a paused far
    end, and only a judged move teleports.** A move onto a point whose far
    end's scene is paused: a **shown** point refuses it with
    `board_move::PAUSED_THERE` followed by that scene's id (the server finds
    it again from the refused edit, `collab_players_moves::paused_there`;
    the window names it as its own scenes name it, *"Torre está pausada
    pelo mestre."*; an older window reads it as its plain "paused"); a
    **hidden** point is taken as a plain move, the room does not teleport it
    (`landed`), and nothing in the answer names a point or a pause. **A
    hidden point whose teleport cannot happen for any reason** (its far end
    paused, or in a scene she does not see; the coordinator's word of
    2026-11-18: a "blocked" there told her a hidden point was there) is a
    plain move onto its square: no refusal, no word, and her answer byte
    for byte an ordinary square's (`landed` takes the check's `unseen`; the
    window's `farEnd` answers null, as for a plain move). Only a shown
    point explains a refusal: ~~its far end unseen, "blocked"~~ (since
    2026-12-22 a plain move too, see that revision); paused, the
    scene named; no room there, said so. The core's
    `Landing` carries whether its point is shown (the shared vectors too);
    the window's judge (`teleports.ts`, `moveFar`) gives the same three
    answers for the game master's and solo play's moves. The game master's
    window teleports **only a judged move** (a Jogar move under walls): a
    nudge in Preparar, an Alt-drag or *Mover livre* sets the token down on
    the point (`useMoves.ts`; it applied the landing to every move of his).
    Canaries: the server (hidden point: the token stands, no "paused" in the
    answer; shown point: the scene named, the token stays) and the window's
    unit tests.

    **As built (the UX review of 2026-11-19, I5): a teleport lands in one
    frame.** In the Mac app a step down the stairs drew, for a frame, the
    Cripta whole and the Torre as a white sight disc with no map under it,
    then the camera glided across. Three causes: the board hands Play its
    elements 300 ms after a change (`view.tsx`), so the scene opened late
    while the sight (asked of the live board) was already there; the view
    followed by a glide across the board, through the other scene; and the
    new map picture was not yet drawn. Now (1) the board hands Play its
    elements at once when a token changed scene (`play.ts` `tokenHomes`);
    (2) the follow runs before the page is painted
    (`teleportFollow.tsx`, a layout effect) and cuts, in that frame, to
    the new scene with the camera on the token at the same zoom, no glide
    (`playLayer.tsx`; this replaces the glide of "the view follows",
    2026-11-18); (3) Play covers a scene it arrived at with a curtain of the
    stage's colour until its map is drawn (the picture loaded, or a player's
    tiles' coarse level here) and the sight shown of it has come (her
    served squares decoded, solo Explorar's answer for that scene, his
    "Vendo como" view of it), then fades it out in 0.14 s (none with
    reduced motion), and never longer than 1.5 s (`playView.tsx`). The same
    path serves solo, a player's Play, the player window and his "Vendo
    como". An e2e (`board-teleport-frames`) reads every frame after the
    step, with the Torre's picture held back 700 ms.

    **As built (the real table of 2026-11-19, after I5).** Run on a local
    UniVerso with a player in Chromium: her tiles' answer was taken as
    ready for the squares before her new sight came (a tile "not served"
    under the old squares), so one frame showed her sight with no map; and
    the squares' record is made again at every render, so the cover waited
    for its 1.5 s last resort. Now the tiles' answer counts only for the
    scene and the decoded squares it was given, and the selected token's
    HUD waits with the scene. Measured on that table: the cut in one frame,
    covered 0.5–0.8 s while her squares and tiles come, then the fade. A
    shown point into a paused scene now shows its line on the stage
    (*"Torre está pausada pelo mestre."*); it was told to a screen reader
    only (`moveNotice.tsx` took only the plain refusals).

    **As built (the copy and paste of a scene, 2026-11-19).** The
    maintainer: copying and pasting a **whole** scene — in the same board,
    into another board, or by duplicating it (⌘D, Alt-drag) — must work; his
    case, two Watabou imports joined in one board. Excalidraw makes the
    copy (new ids, every `customData` verbatim) and left it broken: its grid
    named the original's map card (*"precisa ser alinhada de novo"*), or,
    between two imported boards, the destination's own (both `wb-map`); its
    teleport points kept their ids, so pairs became ambiguous and stopped
    landing **in the original too**; and its fog items (locked, not the
    frame's children) stayed behind, so a player was served the copy's map,
    cards and unhidden tokens — a visibility leak, BLOCKING (the audit of
    2026-11-19, §2.1). Now one pass runs inside the duplication itself
    (Excalidraw's `onDuplicate`, called for a paste, ⌘D, an Alt-drag and the
    menu's Duplicate: the same undo step, the same change sent to the room;
    no version of the copy without its fog leaves the window). The copy's
    `verso.scene.map` names the copy of the map card (or none, the anchor
    dropped, when the card was not copied). Every teleport point gets a
    fresh `tp-` id; a pair copied whole stays linked; a point whose pair
    stayed behind loses its `to`, and the window counts them in words. The
    fog comes with the copy, pointed at it (`of`): the window's copy makes
    Excalidraw's clipboard write carry the copied scenes' live fog items,
    the frame marked for the paste only (`versoCarried`, never kept), and a
    duplicate takes the original's items on the same board. A fog item
    copied alone is refused, so the original's fog never changes. A
    duplicate, or a paste that lands over another frame, moves to its
    right (an Alt-drag lands where the pointer lets go; a paste on the
    desktop at the pointer). A map card pasted alone into another scene
    offers *Usar como mapa desta cena* / *Use as this scene's map*, which
    names it and anchors the grid as it lies. A line over the board says
    what happened, in both languages. The importers (Watabou's dungeon,
    house and village; Universal VTT) end every id of a new board with a
    tag of their own (`wb-scene-k3x9qa`), its references changed alike, so
    two imports never share ids again; boards imported before keep theirs,
    and the pass never trusts them to differ. Code:
    `app/ui/src/board/sceneCopy.ts` (pure, `test/sceneCopy.test.mjs`),
    `sceneCopyLayer.tsx`, `freshIds.ts`; e2e `board-scene-copy`.
    A Watabou map imported **into an open board** (0120, "Into a board
    that is open", 2026-11-21) is laid in by these rules: ids of its own
    (its groups too), beside the content, each scene covered whole.
    *Defence in depth, kept* (*chosen in the code*, `[PROPOSED]`, his to
    confirm): a scene must never be pasted less covered than its original,
    whatever made the copy (an older window, another app, a cut, a bug of
    the pass). The game master's first fog item of a scene writes
    `verso.scene.fogged: true` in the same change; the core
    (`board_fog_items`, `FOGGED`) and his window cover **whole** a scene so
    marked while no live item names it — a copy whose items stayed behind.
    Never served (outside `PUBLIC_SCENE_KEYS`). A paste whose clipboard did
    not carry the fog (a cut, an older window) is born with an `["all",
    "cover"]` item of its own and says so (*"Cena colada coberta de
    névoa: “Cripta”. Revele o que os jogadores podem ver."*). Not covered by the mark: a
    scene painted before this build and never painted since, copied by
    something other than this pass (an older window, Obsidian). Canaries:
    the core (`tests/board_scene_copy.rs`: the room, her file, the plain
    file, a reader; covered, revealed, never painted, items deleted) and
    the server (`tests_board_fog.rs`: her shadow, `read_text`,
    `read_file_text`, then served as the original once the items come).

    **As built (undo of a token's move, decided 2026-11-19).**
    `[DECIDED 2026-11-19]` The maintainer: *"ctrl+z deveria desfazer
    movimento de token também, mesmo no modo Jogar"*. Each window's
    ⌘Z/Ctrl+Z (⇧⌘Z, ⌃Y to redo) undoes **its own** last token move — by
    keys, drag or Alt-drag, in Preparar and in Jogar — and never another
    person's. At a table a player's undo is a move back to the previous
    square, judged by the room like any move: refused, with words, if a door
    shut since or the scene is paused. The explored memory is not taken
    back (an undo is a move; it only adds). A teleport's undo brings the
    token back across scenes. Built so: the window keeps its accepted moves
    (the room's "ok", or at once where the window judges) **out of
    Excalidraw's history**, in one order with the board's own steps
    (`app/ui/src/board/undoOrder.ts`, pure, `test/undoOrder.test.mjs`); ⌘Z
    takes the newest step back. A move whose token is no longer where this
    window left it (someone else moved it since) is dropped, so an undo
    never writes a mixed square (the audit's case: the game master's x on
    her y). A token's drag on the board leaves Excalidraw's history as a
    move of its own, its snap folded into the same step
    (`boardHistory.ts` reaches Excalidraw's `history` and `actionManager`
    through its App, every read checked; nothing found, the board's own
    keys run as before). The game master's judged Jogar move is judged back
    in his window (from the point square for a teleport); his free moves
    (Preparar, Alt, *Mover livre*) go back freely; an undo never fires a
    point. A player's undo goes to the room as her move plus the fact
    `back:<client>` (`boardRoom.ts`); the server
    (`crates/verso-server/src/board_undo.rs`) keeps, in memory per room,
    each table player's last accepted move of a token and takes a flagged
    move as its undo only when it is hers, the token's version is unchanged
    and the move is its exact reverse: same-scene, judged by `judge_move`;
    after a teleport, refused BLOCKED if she no longer sees the scene left,
    PAUSED if either scene is paused, else judged from the point square;
    never fires a point. Any other flagged move is a plain move; every
    refusal carries a plain move's words (no leak of a hidden point, scene
    or another's move); the fact never reaches the room's document. Lost on
    a restart (then refused as a plain move). The keys work on the board,
    under the tools (Paredes, Névoa, Teleporte: the tool's last act),
    in Jogar's stage and with the focus left on the page; Excalidraw's
    undo and redo buttons run the same order. A player has **Desfazer** in
    her Play bar (`board-play-undo`), on a phone too, in the same place.
    Polish with it: making a scene and a drag with its snap are one step
    each; a token removed just after an undo is said removed. Canaries:
    `tests_board_undo.rs` (her teleport undone; refused after another's
    move, with a door shut since, either scene paused — each byte for byte
    a plain refusal; a flagged move onto a point never fires; no record, a
    plain move; a reader undoes too); e2e `board-undo` (harness and
    server, Chromium and WebKit). **As built (the triage of 2026-11-19,
    item 6):** with several tokens selected on the board and nothing else
    (maps left out, as for one), an arrow or W A S D steps each token one
    cell of its scene, snapped (`dropAt`), each sent and judged as one
    token's move is (the game master's free on the board), in one queued
    press; their entries share a `group` and ⌘Z takes the press back as one
    step (`UndoOrder.nextUndoGroup`, a token moved since by another person
    dropped from it). It fell through to Excalidraw's 1-unit nudge before.
    Canaries: `test/undoOrder.test.mjs`, e2e `board-undo` (two tokens, one
    off the grid). Not built: an undo of a multi-token drag
    stays the board's own step; the game master's Jogar on a phone has no
    undo button.

    **As built (the polish round, 2026-11-19).** The game master's teleport
    names are laid out together (`teleportLabels.ts`, pure, screen pixels):
    right of the point, else left, else a row up or down, else under all,
    never over another name and off other discs where there is room, a moved
    name joined to its point by a line. A finger's press on the board
    (Prepare) follows Play's rule (`touchHit` in `pressHit.ts`, reusing
    `hitPlay`, applied in `tokenGuard.ts`): a token, then a door button, each
    44 px across at any zoom, nearest first, a token always before a door, a
    press on another card staying that card's; a token grabbed off its box is
    handed to Excalidraw as a press inside it with the gesture shifted by the
    same offset. In the teleport editor a finger reaches a point 44 px across
    (`hitReach`, shared with `hitDoor`). Drawing sizes and mouse behaviour
    are unchanged.

    **As built (across boards, 2026-11-20).** `[DECIDED 2026-11-19]` (the
    maintainer: *"ambos!"* — between scenes of one board and between
    boards), replacing for this the `[PROPOSED]` "both points are on one
    board" above; the decisions of 2026-11-18 (the token moves and the view
    of whoever controls it centres on it; a paused far end: shown, refused by
    name, hidden, the token stands) and 2026-11-19 (a token's size is in
    cells wherever it lands; the player's window follows her token to the
    other board as a call lands her, the TV too) hold across boards as
    within one. What the code chose where nothing was decided is
    `[PROPOSED]`, his to confirm:
    - *How a point names the far end* `[PROPOSED]`: the point keeps `to`
      (the far point's id) and gains `"board": "<path>"`, the other board's
      path from the folder's root, as a card's `file` names a note; the
      scene is not written (the far point is found by its id in whatever
      scene of that board holds it). A `board` that is not a `.canvas`,
      climbs (`..`), starts at `/` or holds `\`, `:` or a control character
      leaves the point leading nowhere — never to this board
      (`verso_core::board_teleport_far::path_ok`). Such a point never lands
      on its own board, whatever ids that board holds. Core
      `board_teleport_far.rs` (`far_after`, `landing_there`), window
      `teleportFar.ts`, shared vectors `board_teleport_far_vectors.json`.
    - *How he picks it* `[PROPOSED]`: in *Teleporte* a picked point's balloon
      offers *Outro quadro…* / *Another board…*: three lists, the folder's
      other boards, then that board's scenes, then that scene's points
      (*Ponto 1 de 2*), and *Ligar*. The link is **one way**; the other board
      is read, never written, but for the point he may have made there
      (2026-12-22, see that revision) (to come back he links a point there to
      this one the same way). *Desligar do outro quadro* unlinks. On the board the
      point is named *⇒ Torre*. `teleportFarPicker.tsx`, `setFar` in
      `teleportEdit.ts`.
    - *Orphans* `[PROPOSED]` (as B5's pair left behind): the other board
      ~~renamed, moved,~~ deleted, or without the point — the point leads
      nowhere (a plain move on the server and in the window), *⇒ Torre ?* on
      the board, and the editor says *1 ponto leva a um quadro ou ponto que
      não existe mais: ligue-o de novo ou remova-o.* Nothing is rewritten
      (invariant 7); ~~a rename does not follow the link~~
      (`teleportFarOrphans.ts`). **DECIDED 2026-11-21 by the maintainer**:
      a point to another board **follows that board's rename or move like
      every link in Verso**; a delete leaves it an orphan with the warning
      above, nothing else rewritten. *As built*: the core's rename path
      (`rename.rs`: `examine`, `plan_canvas`; `canvas.rs`
      `teleport_boards`, `set_teleport_board`) reads a teleport point's
      `board` as a link of its board (`SeenPlace::Teleport`), reached by its
      exact path as a card's `file` is, and points it at the board's new
      path from the root in the same list of rewrites as every other link
      (the rename is the user's action; its rewrites are written as every
      link's are, over the revision read, the rest of the file keeping its
      bytes). The index does not hold these links (a far end is never a
      reader's backlink: where a point leads is never served), so when a
      board moves every board of the folder is read for its points
      (`[PROPOSED]` *chosen in the code*); a board read so whose points need
      nothing is not rewritten at all (`plan_canvas` returns none when no
      link of it changes — before, a board read for a link that already
      reached was laid out anew). A rename outside Verso still leaves the
      point an orphan (nothing is rewritten on read, invariant 7). Tests:
      `crates/verso-core/tests/board.rs`
      (`a_teleport_point_follows_its_far_board_renamed_or_moved`: a rename,
      a move into a folder, the folder renamed;
      `a_teleport_point_to_another_board_is_left_alone_by_other_moves`).
    - *A player's move, on the server* (`crates/verso-server/src/board_far.rs`,
      a child of `collab_players_moves`): judged before the room takes
      anything (`Judge::of` reads the far end, `far::end_of`): the far board
      must be a board of her table (the same root), served to her
      (`is_hidden_in`), the far point found there in a scene she sees (the
      far file's projection with her locks, `classes_of_own`), and not
      paused (`table_pause`). A shown point that cannot teleport refuses as a
      point of this board does — ~~unseen, the plain *blocked*~~ (2026-12-22:
      unseen, a plain move); paused,
      `PAUSED_THERE` + the scene's id + a line break + its name (she sees
      that scene), named by the window from the name when its own scenes do
      not hold the id. A hidden one is a plain move onto its square, and so is,
      since 2026-12-22, a shown one whose far end she does not see. Then,
      **the far board first**: a row in the server's database holds the
      token's card (schema 34, `board_far_moves`, one per token), then the
      card goes into the far board's room when one is open (an entry above
      every version of it there, no frame or group of the board it left,
      counted as an edit `edit:verso-far` so its windows write it), else into
      its file (read, laid in, written over the revision read by the core's
      board writer: atomic, Obsidian's layout). Only then is her put made the
      token's tombstone here (`isDeleted`). Her windows (her account's, at
      this folder, no share's — her TV, a lens of her account, among them)
      hear `board-teleport` with the call's payload (`TableSummon`: the
      board, the scene, her box): they open that board on its scene, the
      camera on her token (`hearTeleport`, `play/where.ts`). **No contract
      change**; a new event. (2026-11-20: her box is sent as `[x, y, width,
      height]`, as the contract documents `TableSummon.rect`; it had been
      sent as its corners and turned round in the window — deploy the
      server first.)
    - *Never a token lost* `[PROPOSED]`: the order alone keeps it (given
      before let go); a crash between leaves it on both boards. Each far
      teleport of the folder first sweeps the rows older than 30 s
      (`far::sweep`): on both files, the copy on the board it left goes (by
      that file, when its room is not open); on neither file (the far room
      had not written it), it is given to the far board's file again from
      the row; a row is dropped once the far file holds it and the near one
      does not. The far room is only tried (`try_lock`, 150 ms), never waited
      for while this room is held: busy, the teleport does not happen and the
      token stands on the point. Her undo does not cross boards (the token
      left). Not built: a sweep at the server's start (only at the next far
      teleport of that folder).
    - *The game master's and solo play's move* `[PROPOSED]`: only a judged
      move (his Jogar), as within a board; the window reads the far board,
      lays the card in and writes it through `write_board` over the revision
      read, then deletes the token here and opens the far board on it
      (`teleportFarMove.ts`); a write refused gives nothing (a shown point
      says *blocked*, a hidden one sets the token down on its square). His
      own move is not stopped by a pause (as his moves never are). At a
      table, the players who move that token are called to the far board
      (`table_summon`), so their windows and a TV follow.
    Canaries: core `board_teleport_far_tests.rs` (a served point keeps no
    `board`, no `to`); server `board_far_tests.rs` (her token lands on the
    Torre's file at 210 × 210 and is gone from the hall's room; her windows
    told; a paused far scene refused by name; a board she is not served,
    hidden point a plain move and shown point *blocked*, with every frame
    checked for its name, scenes and points; a token on both files after a
    crash loses the copy it left; one on neither is given again; a teleport
    in flight left alone; a busy far room gives nothing); window
    `test/teleportFar.test.mjs`; e2e `board-teleport-far` (harness, the
    painted token at the desktop and at 390 × 844) and
    `e2e-server/board-teleport-far` (a real server, a player). **The server
    first**: an old server takes such a move as a plain one.

22. **Roles inside a scene** (N-I7; before T4, the first step that serves a
    player something a share editor is not served). The rules above are
    written for a table; `[DECIDED 2026-11-16]` (as proposed) where he has
    not spoken, fail closed: **everyone who is not the game master is
    treated as a player with no token**.

    | Role | Sees fog and walls | Edits inside a scene | Moves a token | Uploads tiles | Pauses |
    |---|---|---|---|---|---|
    | The table's game master (the folder's owner, 0110) | yes | yes | any | yes | yes |
    | A co-game-master — `[DECIDED 2026-11-16]` **a role the game master marks at a table**, beside player (a folder editor at a table stays a player, as 0113's seats say; the first reading, "an editor of the folder", contradicted them and is withdrawn); **built, T9c** | yes (as today, served the folder whole) | `[DECIDED 2026-11-16]` yes | `[DECIDED 2026-11-16]` any | `[DECIDED 2026-11-16]` no | `[DECIDED 2026-11-16]` no |
    | A table player | no (item 1) | no (item 5) | their own (`MoveToken`) | no | no |
    | The folder's owner, on a board outside any table | `[DECIDED 2026-11-16]` the game master of its scenes | yes | any | yes | yes |
    | A capped device (the owner's paired phone, 0117) | as its capped role | as its capped role | as its capped role | no | as its capped role |
    | A share's editor (live in a shadow since V.49, `c36fa5e4`) | no | no | none (no table, no sheet) | no | no |
    | A share's reader (0081) | no | no | none | no | no |
    | A link reader (0087, unsigned) | no; a fogged scene from cached masks only, or fully covered (item 9) | no | none | no | no |

    **As built (T4, 2026-11-16).** The table's cells were decided by the
    maintainer on 2026-11-16 as proposed. **A contradiction recorded, not
    resolved** (rule zero 3): the co-game-master row's premise, *"an editor
    of the folder, served it whole: 0110, 0113 C3"*, reads 0113's C3 (a
    problem that review listed), while 0113's seat table (item 6) decided
    that an editor of the folder **at a table is a player** who edits what
    they see, and the server serves them so (`tests_board_walls.rs`, *"not
    even a folder's editor"*). T4 changes no seat: inside a table a folder
    editor is a player (served a hidden note's token as its face, refused
    any token's change); outside a table a folder's editor is served the
    folder whole, as today, and edits and moves any token there. Which
    reading the row means is his to say before T10 (moves) and T11 (tiles,
    pause).

    **As built (T9c, 2026-11-17).** The co-game-master row is built as the
    maintainer decided it on 2026-11-16: **a role the game master marks at a
    table**, a seat beside player; a folder editor at a table stays a player.
    The contradiction recorded under T4 is resolved by his decision, not by
    a side picked here. Through the one model of 0113 (its seat table, item 3's
    "Amended 2026-11-17" and "As built, T9c") and its one access screen (the
    table's players' list, a switch *Co-mestre* / *Co-game master* beside the
    four rights and not counted among them): the mark is a row of the table's
    rights (`co_master`, schema **29**, the CHECK widened), `may()` answers a
    new action `Run` (the play on a board: edit inside a scene, move any
    token, walls and doors, hidden elements, initiative, "Bring everyone
    here") and level `edit` / `SeeSecretBlocks` at the table while it is open.
    Row by row against the table above: **sees fog and walls — yes** (she is
    served the table whole, the board's whole room, the veil's per-account
    view); **edits inside a scene — yes**; **moves a token — any**;
    **uploads tiles — no** and **pauses — no**, recorded as the actions
    `FogTiles` and `Pause` (the game master's alone) for T11 and T10 to ask,
    the vectors refusing her both now. She does **not** change the table's
    roles or access, delete the table or its folder, move or delete a note,
    see the secret rolls, run the session, or mint a *See as player* link;
    unmarked, a window of hers in the board's room is closed at once and she
    joins as a player (`still_admitted`). A closed table shuts her out as it
    shuts a player out. *Chosen in the code, not asked:* she needs the
    rights of K.6 (files, creating) as a player does, the game master giving
    her them; the secret rolls stay the game master's (the maintainer's list of what she
    sees does not name them); the pins' reveal and the session stay the game
    master's. T10's judge asks `Run`, not the room's kind.

    **As built (T10, 2026-11-17).** The room a window joins is decided by the
    rules (`Door::co_master_at`, `Run`): a co-game-master is in the board's
    whole room, as the game master is, and her moves are not judged; a player
    is in a shadow, and every move of hers is (`MoveToken` asked of the note,
    then `judge_move`). `table_pause_set` asks `Pause`: she is refused it, and
    is offered no switch. Whether the pause also stops **her** moves is not
    decided (item 20 says *"the game master moves anything"*, this item that
    she *"moves any token"*): built as not stopping her, item 5's "Chosen in
    the code" (7), his to say.

### Order and size

Sizes are the author's estimate (S days, M about a week, L two to three
weeks, XL more), grown where the review's fixes and the answers of
2026-11-15 add work; they are not a plan. The order fixes the review's I4
and I5: the allowlist first; readers in a read-only shadow before anything
is called "shared"; the wall editor before players move tokens; the player
window after the fog it must honour. The second reading added T0b (the
projection moved first) and split T7 into the play view (T7a) and the
player window (T7b'). (The columns for Q0 (b) and (c) were dropped once (a)
was decided.)

| # | Step | Size | Needs |
|---|---|---|---|
| T0 | Key allowlist in the projection: top level (built), then nodes', edges' and drawn elements' `verso`; **first the inventory of every key the code writes there, with a test that fails on an unclassified key** (item 1); `check` refuses a non-game-master's put carrying or changing a key outside the allowlist (Q0's rules); canary test | S–M | — (built: top level `942359ac`; nodes', edges' and drawn elements' keys and the refusal 2026-11-16, item 1) |
| T0b | The projection (`see`, `shape_canvas`) moves from `verso-server` to `verso-core`: a pure move, same tests, `board_sight_tests.rs` unchanged as the proof (item 10); **built 2026-11-16 (`db1461ae`)** | S | T0 |
| T1 | Scenes (a group with `verso.scene`, naming its map node) and their grid: square and hex, alignment, snap, numbers; fail-closed drift record (group box, map node's id and box, picture hash); **inside a scene's box a non-game-master changes nothing** (Q3's refusal half); an equal projection sends nothing (item 1) | M | T0, T0b |
| T2 | Table players who only see a board in a read-only shadow (Q8; the first reading's T7a): **measuring first** (six shadows on VM 107; the phone joining) | M | — |
| T3 | Ruler in units, live; Q14's presence rule; **built 2026-11-16** (item 3, "As built") | S | T1; shared with readers after T2 |
| T4 | Tokens: note cards, the picture from the note's frontmatter, public face, size, snap, bar, numbering (one number for everyone since 2026-12-06); **built 2026-11-16** (item 4, "As built (T4)") | L | T1; shared after T2; the roles table (item 22) written (decided 2026-11-16) |
| T4b | The token maker: round crop and border, a new picture file, the note's property set (item 19); **built 2026-11-16** (item 19, "As built (T4b)") | S–M | T4; his confirmation |
| T5 | Hide a drawn element from players: the flag in `customData.verso.secret` (which `is_secret` already reads), its menu, spec §5.11, tests; with the game master's "New items hidden" toggle (item 6, decided 2026-11-16) and "Show everything hidden"; **built 2026-11-16** (item 6, "As built (T5)") | S–M | T0 |
| T6 | Initiative: an ordered list with "already acted" checks, shown/hidden entries, public names (Q9, Q15); **built 2026-11-16** (item 12, "As built (T6)"; server schema 27) | S–M | T4 (public face); where it is kept decided 2026-11-16 |
| T7a | The play view ("Open the scene"); **built 2026-11-16** (item 13, "As built (T7a, T7b)") | M | T1, T4, T2 |
| T7b' | The player window (second screen / TV); **built 2026-11-16** (item 13, "As built (T7b')"): on a table on a server, in a browser window of the system; the local-folder "the table" window is not built | S–M | T7a; V.43's "see as player" confirmed and built |
| T7b | "Bring everyone here": the game master moves every viewer's camera to a rectangle of the scene or board; **built 2026-11-16** (item 13, "As built (T7a, T7b)"; no schema change) | S | T7a |
| T8 | Wall and door editor: **measuring the node's size first** (4,000 segments; a door toggled; VM 107 and the phone); canary: fifty wall edits, zero messages to a player's shadow | S–M | T1, T0 |
| T9 | Universal VTT import into a new scene with walls (lights dropped; brought in as the scene's since 2026-11-21, item 11): **measuring the node's size first**; the dialog offers "players do not see this picture yet" before the file is written | S–M | T1, T0 |
| T9c | The co-game-master: a role the game master marks at a table (item 22, decided 2026-11-16) — sees the board whole, edits inside a scene, moves any token; no tiles, no pause; through the one access model (0113) and its one dialog; **built 2026-11-17** (item 22, "As built (T9c)"; server schema 29) | M | T4; before T10 |
| T10 | Players move only their tokens (`MoveToken`, only `x`/`y`, inside the scene it started in), by drag or by arrows / `W A S D`; every wall blocks; **every write path ends in one judge in `verso-core`** (item 5's table, a canary per row); the pause; **built 2026-11-17** (item 5, "As built (T10)"; item 20, "As built (T10)"; server schema 30); players drawing inside a scene stays refused (Status 17, T10b) | M | T2, T4, T8 |
| T10b | Players' annotations inside a scene (Status 17, decided 2026-11-17): drawings, text and a note's card, author kept, only author and game master change them, every viewer sees them, a card only to who may read its note, refused while paused, the per-scene switch (on by default) and the clear action; **built 2026-11-17** (item 5, "As built (T10b)": the author stamped by the server and never served to a player, one judge `board_annotate` on the room's check and the file laid over, a canary per write path, the switch `verso.scene.annotate`, the check measured at 4,000 walls) | M | T10 |
| T10c | Status 17's two answers of 2026-11-17: a table player who only sees the board annotates too (switch on), and players' annotations are free among the table's players (any player changes or deletes any player's annotation; the game master's items stay refused); **built 2026-11-17** (item 5, "As built (T10c)": `reader_edit` and the one judge for her read-only shadow, `NOT_PLAYERS`, a text card cut for her keeps its words, her file as the room has it, her board draws while a scene lets players annotate, the check measured at 4,000 walls) | S | T10b |
| T11 | Manual fog: **measuring first** (with the tile upload's bounds and maskings per second); painting; reset; the projection on every path (item 14); map tiles cut by the game master's device, uploaded within bounds, masked one at a time, keyed by (board, scene, picture hash); client caches keyed by account; the picture's access; **Watabou's two pictures (with and without secret rooms, his answer 2.3)**; tracker and play view follow fog | XL | T10, T7a; his confirmations before the step (Status) |
| T11a | The fine raster, the painted fog (cover and reveal by rectangle, polygon, brush, cells), the projection on every read path (item 14) and its canaries, the explored store and its reset, the compiled scene, the tracker and the player window following the fog; **built 2026-11-17** (item 8, "As built (T11a)"; server schema 31) | L | T10, T7a; Status 1–5 decided 2026-11-17 |
| T11a′ | Each fog stroke an item of its own in the board file under its scene (the maintainer's (b), item 8), never served, written by no player, the squares painted from the items and a stroke more laid on the kept ones; **built 2026-11-17** (item 8, "As built (T11a′)"; no schema change) | M | T11a |
| T11b | Map tiles cut by the game master's device, uploaded within bounds, masked one at a time on the fine raster, keyed by (board, scene, picture hash); client caches keyed by account; **Watabou's two pictures**; maskings per second measured first; **built 2026-11-17** (item 9, "As built (T11b)": a masked tile 0.5–1.2 ms, 120 maskings a second per account, lossless WebP from `image-webp`; the play view draws the fog; no schema change) | L | T11a |
| T12 | Token vision on the server, on drop or live (only judged positions feed sight); the fog's scope (player, party, token) and its changes; explored memory (whole cells only) and ghosts (id, cell, frozen public face); one outline served; the game master's token view; **measuring first**; tracker and play view follow sight; **built 2026-11-17** (item 10, "As built (T12)": a sight 17–72 µs at 6–24 cells and 0.66–1.16 ms unlimited at 4,000 walls, a door recomputing only the sights it touches; server schema 32) | XL | T11; his confirmation of the combination rule and the ghosts' rules (Status 11, 12: decided 2026-11-17) |
| T13 | Dynamic lighting: light sources, darkness, darkvision, time of day; never served raw; **measuring first**; **built 2026-11-20** (item 11, "As built (T13)"; no schema change; the Dia ↔ Noite switch built (E), only a clock mapped to the levels not built, `[PROPOSED]`) | L–XL | T12 |
| T14 | Teleport of tokens between scenes, two points linked by the game master (item 21's rules); **built 2026-11-18** (item 21, "As built (T14)": the points in the scene's record, the landing on the core and the server, the Teleporte tool, the drawing, the view following; no schema change; across boards built 2026-11-20, item 21's "As built (across boards)", server schema 34) | M | T10, T11; T12 where vision is on |

T0 to T9 can each ship alone (T0b right after T0; T4b, T7b' and T7b after
the step they extend); none is free of secrecy work: T3 and T4 depend on
Q14 and Q12, T6 on Q15, T9 on T0. **T0 first, complete; nothing else merges
before it.** T10 to T14 are the big block, in that order because each one's
secrecy rests on the one before.

`[DECIDED 2026-11-15] Q1` **when** — **inside V1** (the maintainer, 1.2: *"B"*; roadmap row V.55). The recommendation was after V1, as its own phase, T0–T7
first. The top-level part of T0 was a fix of a leak and did not wait for
this ADR (Context). V1 already carries its blockers and V.43, on which
T7b' depends. The V1 release waits for all of V.55, T0–T14 (decided by the
maintainer 2026-11-17, Status item 10).

### The presence and wall rules

`[DECIDED 2026-11-15] Q14` **presence under fog and sight** (B6) — **as
recommended** (the maintainer: *"sua sugestão"*). Today a player's presence
is an allowlist (`user`, `pointer`, `button`, `selected` cut to what it sees
— 0113 S7). Decided: a drag or a ruler is relayed to an account only while
**both ends and the dragged element** are in what that account sees (the
element's class and its fog and sight), decided by the server in
`presence::for_player`; the game master's pointer and laser are cut inside
fog for players; a canary test for presence under fog. (A "hide my pointer
while preparing" switch, on by default, was not taken.)
`[DECIDED 2026-11-15] Q14b` **the wall check as an oracle** — **(b): every
wall always blocks, and the player discovers it by trying** (the
maintainer: *"B - acho que todo vtt faz assim"*). A move is checked against
every wall along its path, seen or not, move-only walls and closed or
locked doors included, and a move into fog is allowed (Q13). A refused
drop tells the player a wall is there — in fog too, and for a move-only
wall, which is invisible by definition — and probing drops would map the
walls: **this oracle is accepted**, as every VTT has it. It is the one
exception, for walls, to 0113's review of S7, (1) *"No activity oracle"*.
`[PROPOSED]` to tell no more than the wall's existence: the move is refused
whole (the token stays where it was), with one answer ("blocked") that
never says where along the path the wall stands.

## Consequences

- Spec §5.11 (the v0.43 note: a canvas has no dialect fixture) gains
  `scene` (`grid`, `fog`, `walls`, `vision`, `lights`, the settings),
  `token` (with `light`), `teleport`, the note's token property, and the
  drawn element's `secret`, with the core's property tests as the guardrail;
  Obsidian's keeping of the fields observed again (O4), including a scene
  moved and resized in Obsidian.
- Contract: initiative commands, the explored state and ghosts, the pause,
  "bring everyone here", the teleport, a token's sight (lit) in the shadow,
  the projection reachable from the desktop through `verso-core`, the tile
  upload from the game master's device; server first, then apps
  (contract-change rule). Bindings generated.
- Server and core: the projection becomes a key allowlist (T0) and moves to
  `verso-core` (item 10); `board_sight` learns scenes, fog, sight and light;
  a property test with canaries under fog and out of sight, on every row of
  item 14 (as `board_sight_tests.rs`); bounds per
  [0083](0083-security-hardening-of-universo.md) (Q19), measured on the
  1-core 1 GB VM.
- **Amendments decided by the answers of 2026-11-15**, recorded here; each
  amended ADR carries a one-line pointer to this ADR **now** (N-M2: 0090,
  0113, 0120), and its text is amended when the step that builds it is
  merged: 0113 section B (`MoveToken`) and K.6 (inside a scene a
  non-game-master writes only the position of their own tokens, Q3); 0090's revision of 2026-10-15, pick 2, and 0113 H (table players
  who only see a board follow it live, Q8); 0090's revision, pick 1 (a
  fogged JPEG/WebP converted on the game master's device, never the server,
  Q6; the tile form `[PROPOSED]`); 0113's review of S7, (1) *"No activity
  oracle"* (walls, Q14b); 0120 item 3 (walls move into the scene, Q0 (a));
  0120's `[OPEN]` on the players' picture without secret rooms, answered
  in its timing (note *decisoes-2026-11-15*, 2.3: with this ADR's fog, T11).
  0090 item 1 (*"a map is a board"*) stands: Q0 (b) was not taken.
- Risks: drawing grid, fog and sight over Excalidraw on a phone (one canvas
  in the card layer, redrawn on camera change, measured on the maintainer's
  phone) — only while editing, since play has its own view; drag traffic
  through the room (presence during the drag, one edit on drop), more of it
  with live sight (Q5b); lit sight's cost (T13); WebP encoding in WebKit
  (item 9); the game master's own phone as the host (0118) for sight compute
  and for cutting tiles.
- Each step: strings in both languages, changelog, a lesson in the demo
  vaults' board training, walkthrough steps, e2e in the harness and
  `e2e-server` (CLAUDE.md §5).

## Discarded alternatives

What was offered on 2026-11-15 and not taken (Q1 (a), after V1, and Q3's
reading (i) are in their lines above):

- **Q0 (c)**, the whole board as the scene: one map per board, secrecy on
  board coordinates. (Q0 (b), a scene file, is the fallback, not
  discarded.)
- **Q2 (b)**, a token as a drawing with no note behind it.
- **Q3b (a) and (b)**, "only on their turn" as a scene option or always:
  replaced by the pause.
- **Q4 (b)** everything in the board file (rewritten on every step);
  **Q4 (c)** everything on the server (the preparation lost when the folder
  changes server).
- **Q5 (b)**, sight computed on the player's device (a leak).
- **Q6 (a)**, the whole picture served and fog drawn on screen (a leak);
  **Q6 (b1)**, fog on PNG maps only.
- **Q6b (b)**, the picture hidden automatically while it is a fogged map (a
  second access rule).
- **Q7 (b)**, always the party's summed sight (it remains one value of the
  scope, *per party*, not the only one).
- **Q8 (b)**, readers following the saved file only.
- **The full tracker of the first proposal** (rounds, turns, delay, a roll
  with the statblock's `init`, the turn written to the log): Q9's answer.
- **Q10 (a)**, lighting not planned.
- **Q11 (b)**, no Universal VTT import.
- **Q12 (b)** a locked grey box (tells something is hidden); **Q12 (c)** the
  note's name and picture shown (a leak).
- **Q13 (b)**, an element shown when only partly outside the fog.
- **Q14 (b)**, a "hide my pointer while preparing" switch.
- **Q14b (a)**, moves judged only against seen walls, moves into fog
  refused, move-only walls not blocking players by default.
- **Q15 (b)**, everything shown and the game master hiding what he wants.
- **Q16 (b)**, viewports now (they stay 0036.b, after V1).
- **Q18**'s "no ghosts for now".
- **Q19 (b)**, changing a figure now.
- **Q20 (a)**, the fence "the build never opens Atlas VTT's repository":
  replaced by item 17's rule (read allowed, copy and translation not).
- **Running Atlas VTT inside Verso**: AGPL-3.0, and third-party plugin
  execution is out of scope until after V1 (invariant 16).

## Status

**Accepted (2026-11-15).** The maintainer answered every question, Q0–Q20,
on 2026-11-15: Q0, Q1 and Q3 first; Q2 and Q4–Q20 in his note
*decisoes-2026-11-15-vtt*. The second reading before building
([0032](0032-author-and-reviewer-roles.md)) is done and applied in place
(`docs/review/2026-11-15-adr-0121-second-review.md`): **T0–T9 may start,
T0 first and complete**; T10–T14 wait for the list below. Every other
`[PROPOSED]` item is confirmed in the PR of its step. Built: T0 (its
top level `942359ac`; its second half, decided 2026-11-16, in item 2's
"As built"), T2 (readers live, item 6's "As built"), T1 (scenes and
their grid, item 2's "As built") T3 (the ruler, item 3's "As built"), T5 (hide a drawn element, and item 6's "new items hidden" toggle, item 6's "As built (T5)") and T4 (tokens, item 4's "As built (T4)"; item 22's roles decided 2026-11-16) and T8 (the walls and doors editor and a door's state kept on the server, item 7's "As built (T8)"; Status item 18 decided 2026-11-17) and T9 (the Universal VTT import, hidden first, item 7's "As built (T9)"; its terms `[OPEN]`) and T9c (the co-game-master, item 22's "As built (T9c)"; server schema 29) and T10 (players move their own tokens, one judge on every write path, and the pause; item 5's and item 20's "As built (T10)"; server schema 30) and T10b (players' annotations inside a scene, Status 17; item 5's "As built (T10b)"; no schema change; *chosen in the code*, `[PROPOSED]`: the author is served to nobody but those served the board whole; its "a player who only sees the board does not annotate" answered otherwise by the maintainer, T10c) and T10c (a player who only sees the board annotates, the players' annotations free among them, Status 17's two answers; item 5's "As built (T10c)"; no schema change) and T11a (the fine raster, the painted fog, the projection on every read path, the explored store and its reset, the compiled scene; item 8's "As built (T11a)"; server schema 31) and T11a′ (each fog stroke an item of its own in the board file, the maintainer's (b); item 8's "As built (T11a′)"; no schema change) and T11b (the map picture under fog as tiles, masked on the server, Watabou's two pictures, the play view's fog; item 9's "As built (T11b)"; no schema change; Status 1 built as taken) and T12 (token vision: sight on the server per viewer, the fog's scope, explored memory and ghosts, live sight, the game master's token view, reset and forget in the window; item 10's "As built (T12)"; server schema 32; T13, lighting, next) and T14 (teleport of tokens between scenes: the points in the scene's record, the landing on the core and the server, the game master's Teleporte tool, the points drawn, a view following a teleported token; item 21's "As built (T14)"; no schema change; Status 15 decided 2026-11-18 and built). Built meanwhile, 2026-11-18: the smooth outline and the soft edge (item 10), where everyone is and the call, the icon bar and the lens map (item 13), the token's hidden badge, dialog icons and tracker choice (item 4), the game master's moves judged by the walls in Jogar (item 5, decided) and the rule that vision beats painted fog (Status 11). Built 2026-11-20: area templates, *Área* (item 3's amendment; the maintainer's ten answers of 2026-11-19; no schema change; the server first). Built 2026-11-20: T13 (dynamic lighting: lights placed and carried, the scene's darkness, darkvision, a token's sight narrowed to what is lit on the server; item 11's "As built (T13)"; no schema change; the server first). Built 2026-11-20: the light's look and rule A (the maintainer's A–E: a lit place hidden only by a wall and seen past a token's range, the darkness drawn, the glow clipped by walls, the flicker, Dia ↔ Noite; vision per scene, off by default; item 11's "As built (A–E)"; no schema change; the server first). Built 2026-11-21: daylight sight (the maintainer's answer: by day a token sees its whole line of sight, no range, only walls hide; item 11's "As built (daylight)"; no schema change; the server first). Built 2026-11-21: one field, darkvision (`[PROPOSED]`, chosen 2026-11-21: the recommended option (a), built when the maintainer asked to finish the implementations, awaiting his confirmation: the token's dialog offers darkvision in place of the range, an old range kept as the file holds it; item 11's "As built (one field, darkvision)"; no schema change). Built 2026-11-21: animated maps, the maintainer's request of 2026-11-19 and 2026-11-21 — a scene's map may be a video, never served to a player while its scene hides anything (its poster's masked tiles instead; item 9's "As built (a video map)"), and a scene's weather, rain, snow or mist (item 11's "As built (weather)"); no schema change; the server first (the file rule and the weather's public key).

**His to confirm before the step** (one list; each `[PROPOSED]` or `[OPEN]`
in its item; nothing here is decided until he answers):

| # | To confirm | Where | Before |
|---|---|---|---|
| 1 | **The tile format** of a fogged map: tiles cut by the game master's device, WebP lossless / lossy (his doubt about PNG's size), after the server-side encoder is named and its licence checked **2026-11-17**: the maintainer *"não sei"*; the technical default taken (fog research memo `~/.cache/verso-kit/fog-research-2026-11-17.md`): 256-px tiles (a scene may have no grid), the device's lossy/lossless WebP as item 9, the server's partly masked tiles **lossless WebP** (pure-Rust encoder, no C dependency) | item 9 | T11 |
| 2 | **The painted fog's scope**: one per scene (the author's reading), or per player / party / token like sight **DECIDED 2026-11-17: one painted fog per scene, the same for every player** (the maintainer: *"todos recomendado"*); sight per token is T12's | item 8, Q4 | T11 |
| 3 | **Q4's storage as read from his answer** (painted fog in the scene node, compacted; explored state on the server) — he wrote neither "A" nor "sugestão" **DECIDED 2026-11-17: as read** — painted fog in the scene node, compacted; the explored state on the server (1 bit per fine square, run-length compressed) | item 8, Q4 | T11 |
| 4 | **What "Reset fog" restores**: fully covered, or back to how he prepared it **DECIDED 2026-11-17: back to how he prepared it** — the explored memory cleared, his painted fog kept | item 8, Q4 | T11 |
| 5 | **The drawn-dungeon rule**: no fog on a drawn dungeon until its import writes one group per room (cost: 0120's importer, S–M) **DECIDED 2026-11-17: as proposed** — a drawn dungeon has no fog for now; to play with fog, import it as a picture (Watabou's two pictures). **Reversed 2026-11-19 by the maintainer** (*"pq não posso transformar um quadro da ferramenta de quadro em uma cena? deveria ser possível"*; one map concept, the scene); **built 2026-11-20** ("As built: a drawn frame made a scene", item 9) | item 8, Q13 | T11 |
| 6 | ~~Readers' "new things start hidden" mode: wanted or not~~ **decided 2026-11-16**: a toggle for the game master, built in T5 | item 6 | — |
| 7 | **Q20's "nor translated"** and the record of which Atlas files a PR read | item 17 | the first PR that reads Atlas's source |
| 8 | ~~The token maker's visuals~~ **Decided 2026-11-16**: as proposed (round crop, ring, a new file beside the note) | item 19 | T4b |
| 9 | ~~Where the initiative list is kept~~ **Decided 2026-11-16**: the server's database per table; outside the tree locally | item 12 | T6 |
| 10 | ~~Whether T11–T13 gate the V1 release~~ **DECIDED 2026-11-17**: the V1 release waits for every step, T8–T14 (the maintainer: *"precisam sim, todas as tarefas relacionadas tem que estar prontas"*) | Order and size; roadmap V.55 | — |
| 11 | How painted fog and sight combine (shown = not painted-covered and (in sight or explored)) and the ghosts' rules (id, cell, frozen public face; scope changes) **DECIDED 2026-11-17 as written** (the maintainer: *"vamos de recomendado"*): shown = not painted-covered and (in sight or explored) — the combination since replaced, below; ghosts on by default with a per-scene switch, frozen at the moment a token left sight (id, cell, frozen public face), the game master may remove one ghost (N-M9). **The combination DECIDED 2026-11-18 by the maintainer, replacing 2026-11-17** (the maintainer: *"a névoa pintada vencer a visão não faz sentido"*): in a scene with vision **shown = in sight now, or explored, or what the painted fog leaves revealed**; painted cover does not hide what a token sees, it covers only what no token sees nor explored; a scene without vision unchanged. A scene with vision he never painted starts covered out of sight: a consequence of the 2026-11-18 rule (shown = in sight now, or explored, or what he painted revealed; unpainted, unexplored and out of sight = hidden), not a separate choice. *Chosen in the code*, `[PROPOSED]`, his to confirm: a token and his items are still shown only by sight now (explored and revealed areas show the map). **Built 2026-11-17** (item 10, "As built (T12)"); **the 2026-11-18 rule built the same day** (`board_vision::covered_of`; item 10, "The projection") | items 1, 8, 15 | T12 |
| 12 | What a later grant of a sheet inherits under *per token* (the token's memory, or nothing) (`[OPEN]`) **DECIDED 2026-11-17: the token's memory is inherited** (the memory is the character's; the Access dialog says so). **Built 2026-11-17** (the unit `t:<token>`; item 10, "As built (T12)") | item 8 | T12 |
| 13 | ~~Unknown non-`verso` node keys (another program's) not served to players — a visible change~~ **Decided 2026-11-16**: not served, an allowlist everywhere failing closed; built (item 1, T0) | item 1 | T0 merges |
| 14 | ~~The import's "players do not see this picture yet" on by default or not~~ **DECIDED 2026-11-17: on by default** (the maintainer: *"sim, escondido"*); built in T9 | item 7 | T9 |
| 15 | A teleport whose far end is paused: plain "blocked", or the move accepted without the teleport. Built meanwhile (T14, 2026-11-18), chosen in the code: plain "blocked" ("paused" would tell her a hidden point is there). **DECIDED 2026-11-18 by the maintainer**: a **shown** point whose far end's scene is paused does not teleport; the token stays where it was and the player is told *"<cena> está pausada pelo mestre"* / *"<scene> is paused by the game master"*; a **hidden** point lets the token stand on its square, no teleport and no word that reveals the point. On the server, in solo play and in the game master's window judge. **Built 2026-11-18** (item 21, "As built (the gate's fixes)") | item 21 | T14 |
| 16 | Lit outlines implying where an unseen light stands: accepted or not (`[OPEN]`) | item 11 | T13 |
| 17 | Players drawing inside a scene: wanted or not (`[OPEN]`; not granted by Q3). **2026-11-17 the maintainer**: *"pode ser interessante o jogador escrever ou desenhar pra lembrar ou arrastar uma nota pra cima, pense a respeito"* **DECIDED 2026-11-17: wanted, as proposed** (his answer *"sim"*): inside a scene a player may add drawings, text and a note's card; each keeps its author, and only the author and the game master (and a co-game-master) change or delete it; every viewer of the scene sees it; a note's card is shown to each viewer only if that viewer may read the note (title included); refused while the scene is paused; a game master's per-scene switch "Players may annotate here", on by default, and a "clear the players' annotations" action; the map, walls, tokens and the game master's items stay refused to players. **Built 2026-11-17** (item 5, "As built (T10b)"); **DECIDED 2026-11-17 (the maintainer, *"aceito sua recomendação"*): a table player who only sees the board annotates too, inside a scene whose switch is on** (the switch is the game master's grant; she only adds and changes her own); **DECIDED 2026-11-17 (the maintainer, *"os desenhos pode deixar liberado, é um saco só o dono conseguir ajustar, às vezes a pessoa até esquece que fez"*): players' annotations are free among the table's players** — any table player changes, moves or deletes any player's annotation (drawings, text, a note's card) inside a scene whose switch is on; the game master's own items, the map, walls and tokens stay refused; the pause and the switch still apply; the server's stamp now tells a player's annotation from the game master's item, not who may change it; so no "which are hers" marker is needed. **Both built 2026-11-17** (item 5, "As built (T10c)"; no marker served); **amended DECIDED 2026-11-21 (the maintainer, with ADR 0124 fork 3's reduced Desenho)**: one who only sees the board changes or deletes only her own annotations, judged on the server by the author it stamps (`board_annotate::NOT_HER_OWN`; ADR 0124, *A reader's Desenho*); who edits the board keeps the free rule | item 5 | T10b, T10c |
| 18 | ~~**The walls' format at the cap**: a door toggle sends the whole scene node, 0.28 MB at 4,000 segments~~ **Decided 2026-11-17: (b)** — a door's open and locked state is play state kept in the server's database per table, a tiny message per toggle; the walls' geometry stays in `verso.scene.walls`, sent on release only (the maintainer, with the rule *every algorithm the lightest and fastest*: "The items", item 7) | item 7 | T8 built |
| 19 | ~~An old board's top-level `verso.walls`: whether the editor offers to bring it into the scenes~~ **DECIDED 2026-11-17: no** — not worth the work, the app has not been announced yet (the maintainer); an old board keeps its record and its scenes show no walls | item 7 | — |
| 20 | **The Universal VTT format has no published terms** (Arkenforge's page describes it, states no licence; no repository found): reading it from the page's field list is built (T9); ~~accepted or not~~ **DECIDED 2026-11-17: accepted** (the maintainer: *"sim"*). Still `[OPEN]`: whether `map_origin` shifts the walls (not applied; said in the dialog when it is not 0, 0) | item 7 | — |

Items 1–10 are the ones the coordinating session named; 11–20 are the
second reading's other questions for him.

- **Q0** a scene — a `group` with `verso.scene` plus its play view; a scene
  file the fallback.
- **Q1** when — inside V1 (roadmap V.55).
- **Q2** a token — a note's file card; its picture may come from the note's
  frontmatter; a token maker proposed (item 19).
- **Q3** who moves it — only the player's own token, tied to their
  sheet/note (`MoveToken`; K.6 adapted inside scenes). **Q3b** — no turn
  rule; the game master pauses the scene (item 20).
- **Q4** fog — a reset; the scope per scene: per player, per party or per
  token; the game master's token view (his). The storage (painted fog in the
  scene, compacted; explored in the server's database, outside the tree
  locally), the painted fog's own scope and what reset restores are read
  from his answer, `[PROPOSED]`, his to confirm (list above).
- **Q5** sight — on the server, in `verso-core`, the projection moved
  there. **Q5b** — on drop or live, per scene; moves by arrows or `W A S D`.
- **Q6** the picture under fog — masked tiles at every level; JPEG/WebP
  converted on the game master's device (0090 pick 1 amended); tiles in a
  compact format cut by that device proposed. **Q6b** — set to "Does not
  see" with a warning, to evaluate the flow.
- **Q7** whose sight — each player's own tokens; the party's shared sight a
  value of the scope.
- **Q8** readers live — a read-only shadow for table players (0090 pick 2
  and 0113 H amended); share readers as today; a share's editor live since
  V.49 (the roles table, item 22).
- **Q9** initiative — an ordered list with "already acted" checks; where it
  is kept `[PROPOSED]` as recommended.
- **Q10** lighting — planned together (T13); lights never served raw.
- **Q11** Universal VTT — yes; pictures written out, lights dropped.
- **Q12** a hidden note's token — its public face; no face = Gone; coarse
  bar off by default; one number per token for everyone at the table, the
  one stored on it (decided 2026-12-06: the per-viewer, no-gap numbering
  withdrawn, a gap accepted; a face that says another name than its note
  is served none). **2026-11-18**: a new token of a
  note a player edits is made with the note's name as its public name;
  cleared by the game master, it stays clear.
- **Q13** under fog — wholly outside the fog to be served; the scene-border
  rule and the drawn-dungeon rule `[PROPOSED]`.
- **Q14** presence — relayed only while both ends and the element are seen.
  **Q14b** — every wall blocks; the oracle accepted.
- **Q15** players and initiative — hidden by default but their own
  characters; public names; secret rolls.
- **Q16** the play view and player window — as recommended, plus "bring
  everyone here"; viewports stay 0036.b.
- **Q17** not taken — the dungeon generator, procedural hex maps and
  pointcrawl generators to the roadmap; animated maps later; levels and
  roofs as a teleport between scenes (item 21); the rest stands.
- **Q18** explored memory — per cell, and ghosts that never tell more than
  was seen.
- **Q19** bounds — the figures as a start, measured before fixed.
- **Q20** Atlas VTT — its source may be read (his); its code is never
  copied (0005, 0090); "nor translated" and the record of what was read
  `[PROPOSED]`, his to confirm.

Roadmap: V1, row V.55 (steps T0–T14, with T0b and T7a / T7b'); After V1, items 12–15 (the three
generators and animated maps, the maintainer's requests of 2026-11-15).

## Revision of 2026-11-15

What the review found and where this text answers it.

| Finding | Answered in |
|---|---|
| B1 top-level keys served whole | Context (the leak, fixed with an allowlist, `942359ac`); item 1 (allowlist of keys, nodes' `verso` too, per-key table); T0 |
| B2 "wholly under fog" | Q13 (wholly outside to be served, shape not box, edges, drawn dungeons cut by room) |
| B3 coarse and partly covered tiles | item 9 (b): pixels blanked at every level |
| B4 the picture's other paths | Q6b (the one model, the warning, not reversible); item 14 rows |
| B5 tokens of hidden notes, bar, numbering | Q12 (public face, Gone without one, coarse bar, one number for everyone, stored on the token, 2026-12-06) |
| B6 presence and the wall oracle | Q14, Q14b |
| B7 initiative and the log | Q15; T11/T12 include the tracker |
| I1 choices written as statements | Decision preamble (`[PROPOSED]` marks); Q12–Q20 |
| I2 the change to 0113 | item 5 (`MoveToken` in 0113 B; K.6 adapted, Q3; the per-board draw switch withdrawn) |
| I3 own token in fog, explored | Q13 (own tokens always Open), Q14b (moves into fog allowed, walls block), Q18 |
| I4 readers live amends two decisions; order | item 6 (the two sentences named and amended; share readers); T2 before T3/T4 |
| I5 the order | the step table (wall editor T8 before T10; T7a play view before T11; T6 needs T4 and Q15) |
| I6 a local folder; projection in the core | items 8, 10, 12; T0b (since the second revision) |
| I7 JPEG/WebP tiling, unbounded work | item 9 (0090 pick 1 amended; tiles cut on the game master's device); Q19 figures; measuring first in T11, T12, T13 |
| I8 fog and walls move without the map | Q0's fail-closed rule (relative to the scene, drift check, Obsidian observation) |
| I9 Universal VTT described | item 7 |
| I10 Atlas fence | item 17, Q20 |
| I11 accessibility | item 16 |
| I12 paths left out | item 14 table |
| M1 0107 citation | items 8, 12: "0107 item 5 as decided (kept in the server's database, no expiry)" |
| M2 spec version | Consequences: "§5.11 (the v0.43 note)" |
| M3 0036.b viewports | item 13 |
| M4 two grids | item 2 |
| M5 `secret` on drawn elements | T5 (`customData.verso.secret`, already read by `is_secret`; size S–M; built 2026-11-16) |
| M6 sizes | the step table's preamble; T4, T6, T11 grown (T6 shrunk again by Q9's answer) |
| M7 tracker edit citation | item 4 (0099 item 5, invariant 11, refused without *Edits*) |
| M8 roadmap | roadmap item 11 updated in the same change |
| M9 survey wording | the survey, same change |

## Second revision of 2026-11-15

What the second reading
([`2026-11-15-adr-0121-second-review.md`](../review/2026-11-15-adr-0121-second-review.md),
`76c46135`) found and where this text answers it.

| Finding | Answered in |
|---|---|
| N-B1 live sight from unjudged drag positions | item 10 (only positions passing the drop's check feed sight; memory and ghosts only from them; the pause stops the feed); item 20; item 14 row |
| N-B2 one write path named; moves leaving the scene | item 5 (what a move is: only `x`/`y`, inside its scene, judged along the segment, key presses cell by cell, only the server moves between scenes; the write-path table ending in one `verso-core` judge); T10 |
| N-B3 ghosts per scope unit carrying a served face | item 15 (a ghost stores only id, cell and the frozen public face); item 8 (changing the scope; a later grant `[OPEN]`); item 14 row |
| N-B4 the painted fog's outline; a cell crossed by a wall | item 1 (one combined outline served once a scene has vision; the combination rule `[PROPOSED]`); item 15 (a cell remembered only when wholly seen) |
| N-B5 the map moving inside the scene | Q0's rules (`verso.scene.map`; drift record = group box + map node's id and box + picture hash; mismatch ⇒ fully covered; tiles keyed by picture hash; the Obsidian observation); T1 |
| N-I1 Q4 inferred; items for his word | item 8 (Q4's storage, the painted fog's scope, reset `[PROPOSED]`); Decision preamble; Status, "His to confirm before the step" |
| N-I2 numbering reopened; two unmarked rules; 2.3 missing | item 4 (the alternative removed); item 8 (the scene-border and drawn-dungeon rules `[PROPOSED]`, the latter's cost); item 9 and T11 (Watabou's two pictures); 0120's `[OPEN]` points here |
| N-I3 T0's node half without inventory | item 1 (the inventory and its test, edges and drawn elements, unknown keys `[PROPOSED]`); Q0's rules (`check` refuses keys outside the allowlist); T0 |
| N-I4 Q3 not in force T1–T9; "and drawing" | item 5 (the rule once; the refusal in T1, the exception in T10; drawing `[OPEN]`; "their token" `[PROPOSED]`; the old analysis moved to a background note); Q0's rules |
| N-I5 hidden keys as an activity oracle | item 1 (an equal projection sends nothing); T8's canary; item 14's `revision_of` row |
| N-I6 readers' shadows' cost; preparing in front of them | item 6 (measuring first in T2; "new things start hidden" decided 2026-11-16, built in T5) |
| N-I7 roles other than table game master and player | item 22 (the roles table, fail closed); item 6 (the share editor, V.49 `c36fa5e4`, a contradiction recorded) |
| N-I8 the import puts the map on devices before fog | item 7 (T9's dialog offers to hide the picture first, on by default; built, "As built (T9)") |
| N-I9 tiles from the game master's device | item 9 (who uploads, header checks, counts, the server's encoder and licence, the right fenced, maskings per second, rounding toward covered, client caches by account, link readers); item 14 row |
| N-I10 the scene node's size | item 7 (T8 and T9 measure first) |
| N-I11 teleport and "bring everyone here" | item 21 (fires only on a move ending on a point; paused far end `[OPEN]`; destination; one board); item 13 (a rectangle, never an id) |
| N-I12 the projection's move hidden in T7; T7 on V.43 | item 10 and the step table (T0b); item 13 and the step table (T7a play view, T7b' player window waiting for V.43) |
| N-I13 Q20 recorded with more than it said | item 17 (copying banned by 0005/0090; "nor translated" `[PROPOSED]`; the record of files read `[PROPOSED]`) |
| N-M1 roadmap states | roadmap V.55's step table (states for `[PROPOSED]` designs; a Needs column) |
| N-M2 amended ADRs carry no pointer | a one-line pointer added now to 0090, 0113 and 0120; Consequences |
| N-M3 the property's name | item 4 (a name less taken; resolved by the client) |
| N-M4 the tracker's order | item 12 |
| N-M5 `W A S D` | item 5 (where the keys act) |
| N-M6 tokens do not block tokens | item 5; item 21 |
| N-M7 lit outlines imply their source | item 11 (`[OPEN]`; the fallback) |
| N-M8 the pause | item 20 (the bar click; the module's name) |
| N-M9 the game master and ghosts | item 8 (*per token* serves the union); item 10 (he sees and removes ghosts, `[PROPOSED]`) |
| N-M10 "bring everyone here" during a drag | item 13 |

## Revision of 2026-11-23: a light drawn round from its radius

Decided by the maintainer on 2026-11-23, after a torch's reach was drawn
with corners on a player's board (*"círculo, a gente precisa de raio só"*;
asked whether a player may be told a light's centre and radii, he chose
yes). This replaces item 11's *"never a light, its place, radius"* for the
lights that light what she sees.

- A player's glow (`verso.scene.glow`) carries `rings`: for each light that
  lights a square she sees, `[x, y, b, d, a, f]` in the raster's squares —
  its centre, bright and dim radii, its cone and the cone's middle. A light
  that lights nothing she sees is not told; a light's id, colour and the
  scene's lights list are still never served; a secret token's light is
  still none of hers.
- Her window draws the light from the rings: bright to the bright radius,
  falling to the dim radius and gone exactly at it; her sight in the
  squares a light holds and the veil beyond it follow the same circle. The
  walls' shadows stay the served squares'.
- A light holds every square its disc touches, its centre still in the
  light's line of sight (`squares_lit`): the square at the edge of the
  circle is lit, never one across a wall. *(Stated whole on 2026-11-24,
  from the code:)* a square of the fog's raster (8 units, not a grid
  cell) is lit by a light when the light's disc touches it — its nearest
  point strictly within the exact radius, so a square the circle only
  meets at an edge is not — and its **centre** is inside the light's
  polygon among the walls that stop light and inside its cone (the
  cone's edges included). This replaces item 11's *lit by the centre*
  (2026-11-21) for the radius only. The bright core (`within`) is still
  the lit squares whose centre is within the bright radius, and a
  token's own sight still keeps N-B4 (wholly in), narrowed to the lit
  squares in the dark.
- *2026-11-24, the maintainer's request:* the game master's masks (a
  token's view, the players' fog put together, solo play's) are drawn
  round from the same served rule, not from one the window worked out
  again from the lights and walls it holds (`gmLights.ts` `heldRound`,
  removed: two implementations of one rule could disagree). Their answers
  carry it: `table_sight_view` and `board_solo_sight` answer an optional
  `glow` (`SightGlow`: the served glow's `lit` and `rings`, by the same
  encoders) — for one token, the glow its player is served; for every
  player's sight, `Lit::seen_by` over that union, from the lit squares the
  sight was already narrowed by (no second sweep). Absent when nothing in
  sight is lit; an older server's answer without it draws his masks
  square-edged.

Canaries: `board_light_tests.rs` (ids quoted), `tests_board_light.rs`
(nothing of a light's record but its reach; the game master's view
answers the glow she is served); the server suite's dark scenes;
`e2e-server/board-torch-wall.spec.mjs`.

## Revision of 2026-11-23: a token's light shown and put out

Decided by the maintainer on 2026-11-23: a goblin's torch lit a room and
nothing on the board said the token carried a light (*"não tinha nada
indicando que ele estava segurando uma tocha … deveria ter algum tipo de
ícone, nem que seja um dos botões flutuantes, para ativar e desativar"*).
A hidden token's light still lights nothing a player is served (item 11's
rule stands, his answer the same day: the torch was taken off the goblin).

- The game master sees a flame at the top right of every token that
  carries a light, scaled with the map: filled when lit, an outline when
  put out. A click puts it out or lights it again, one step of the history.
  On a token under 30 px on the screen the flame is a sign and takes no
  press: its 16 px stood over the token and took its drag (2026-12-22).
- Put out is `verso.token.light.off: true`: the radii stay, the light
  lights nothing (`board_light::carried` reads no light); lit again, the
  key goes.
- The token selected shows its light's reach as a placed light's: a dashed
  circle at its dim radius, the bright one inside.
- A player is shown no flame and no reach.

Canaries: `board_light_tests.rs`
(`a_tokens_light_put_out_lights_nothing_and_keeps_its_radii`);
`e2e/board-token-flame.spec.mjs`.

## Revision of 2026-11-23: the table drawn as one picture

Decided by the maintainer on 2026-11-23, after the first real three-device
session: the game master's map stood about 5 % off its walls after a zoom
(a band of it missing at the bottom), went black, and a player's fogged
map showed blurred patches. Each came from the table being drawn by four
paths with their own zoom: the grid, walls, light and fog on canvases from
the camera of the frame; the map and the tokens as cards of the board,
laid out again 150 ms after a zoom (CSS `zoom`), a large map past the
screen's size cut to the view on a canvas of its own (`pictureCut.ts`),
and a player's tiles as pictures with a level per zoom. His words: the
table "has zero requirement to work or render in Obsidian"; it is new,
built for another problem, and need not ride on the cards.

- **One camera.** A scene's map (a plain picture, upright, uncut:
  `sceneMaps.ts`), a player's fog tiles (`fogMapView.tsx`), the tokens'
  faces, rings, selected boxes and hidden badges, and their auras
  (`tokenDraw.ts`) are drawn on canvases in the same frame, from the same
  numbers, as the grid, the walls, the light and the fog
  (`sceneLayer.tsx`'s `paint`). A zoom or a pan is a new rectangle for
  each; nothing is laid out again, and nothing waits for the view to
  settle.
- **Sharp at every zoom.** A map's picture is read once, and its halves
  are made once (a pyramid); each frame draws, from the level its size on
  the screen asks, only the part in view.
- **What stays a card.** Notes, pages, PDFs, pictures that are no scene's
  map, a video map, a cut or turned map, and a map the core tiles
  (`isMap`) keep the cards' path. A token keeps its card, unpainted, for a
  screen reader and the tests; the plates (name and bar) stay HTML on the
  marks' layer for now (gone on 2026-11-24: the Revision of that day).
- **Unchanged.** What a player is served (the tiles of what she may see,
  never the picture of what she may not) and every rule of items 9–11.

Canaries: `test/sceneMaps.test.mjs` (the map's corners where the grid's
arithmetic puts them at zooms 0.1 to 14, both pixel ratios);
`e2e/board-map-view.spec.mjs` (the picture's pixels where the camera has
them, on the canvas and on the screen, at 300, 800 and 1800 %).

## Revision of 2026-11-22: players open doors

Decided by the maintainer on 2026-11-22, after the first real play session
("É PRA PORTA APARECER PARA JOGADOR ABRIR SIM! … o mestre pode deixar
travado ou possível de abrir com um click em cima do icone de porta, COMO
TODO VTT"). It replaces item 7's "only the game master opens a door" and
`table_doors`' "a player is never sent a door's state":

- A player is told of the doors she **sees now** (`table_doors_seen`):
  where the icon goes (its wall's middle), open or shut, locked or not. In
  a scene with vision, a door is seen when a square within three of its
  middle is in her sight; in a scene without vision, when the scene has no
  painted fog (fails closed). A secret door is never told; no wall ever is.
- She turns an unlocked one (`table_door_turn`); a locked one is refused
  with words. The turn is the table's play state, as the game master's;
  his windows hear it as a change of his (`table-doors`), every window of
  the table hears `table-doors-seen` (no state in it) and asks again, and
  the players' sight follows.
- The game master locks, unlocks and opens as before.

Canaries: `tests_table_doors_seen.rs` (in sight, past the light, locked,
a wall, secret); `e2e/board-player-doors.spec.mjs`.

## Revision of 2026-11-24: a token is pure on the map

Amendment, as decided by the maintainer on 2026-11-24 (his words,
paraphrased: the name and hit points plate under every token is wrong, it
ruins the view of the map; the model is Foundry's default, where a token is
pure and shows its buttons and indicators only when it is acted on). It
supersedes item 4's plate (*No text on the face*, the name and the bars "on
a plate under the token at one size on the screen", `board/tokenPlate.tsx`,
`plateShown`/`barShown`), item 13's HUD that "keeps clear of its token's
own plate", and the plates' placement off one another (`plateStack.ts`, the
real-server round of 2026-11-20's F9 and the phone at the table of
2026-11-22).

- **At rest a token is its own square.** Its picture (or its initials), its
  ring, the game master's eye-slash badge, its selected square box: nothing
  of a token's label is drawn outside the square, no name, no bar.
- **The name is optional and inside.** The game master's switch *Mostrar o
  nome no token* / *Show the name on the token* in the token's settings,
  written `verso.token.label: true` — a public key (`canvas_token::
  PUBLIC_TOKEN_KEYS`, a boolean): it tells only whether the name a viewer
  already reads is written, never a name she is not served. When on, the
  name is written inside the token, on a strip along the foot of its box,
  over a scrim of the theme's paper, cut with an ellipsis to the token's
  width; its size is 14 % of the token's side on the screen, never under
  9 px, so it scales with the map; a token under 30 px on the screen
  writes none (`board/tokenName.ts`). Drawn on the table's canvas with the
  face (`tokenDraw.ts`); the card, unpainted, lays out the same strip for
  the held token's copy, a screen reader and the tests.
- **Acted on, the HUD shows it.** A right click, the token picked, the
  phone's second tap: the HUD carries the token's **name** — always, the
  strip on or not (the maintainer's addition of the same day: "important")
  —, its hit points and its other indicators (the second bar, and the
  coarse state a player is served of a token whose numbers she does not
  read), on the pill with its buttons round it. Let go, nothing stays.
- **Who reads what is unchanged.** The name a viewer reads is the one she
  was served (`labelsOf`): a face with no name gives her none, on the map
  or in the HUD; a player reads the numbers only of the tokens she moves;
  hidden tokens and the *last seen* ghosts as before.
- **A token keeps its accessible name** (its name, or "token" where the
  viewer reads none, and the bars she reads), drawn or not.
- **The server first.** `label` is a new public key: a server built before
  it cuts it (its allowlist fails closed), so a player of such a server
  sees no strip until it is redeployed; nothing leaks.
- **The ghost.** A token last seen keeps its clock at its corner, inside
  its square; *Visto por último* / *Last seen* is its accessible name and
  tip, no longer written under it.
- **Removed.** `board/plateStack.ts` and its test, the plates of
  `board/tokenPlate.tsx` (its marks layer is `board/tokenMarks.tsx`), the
  `.board-play-plate*` rules, `PLATE_FROM`/`BAR_FROM`/`plateShown`/
  `barShown`, and the HUD's keeping clear of plates (`panelPlace.ts`
  `HudAvoid.own`/`others`; it still keeps clear of the other tokens).
- *Chosen in the code*, his to change: the name off by default; the strip's
  share (14 %), floor (9 px) and least token (30 px); the scrim of the
  theme's paper at 82 %; the second bar and the coarse state in the HUD's
  pill, on its one row.
- Still drawn outside a token's square at rest, left for his decision: the
  game master's flame of a token carrying a light (`tokenFlames.tsx`, at the
  token's corner, half outside), the target marks along a token's top edge
  and the dashed ring of a token targeted (`targetMarks.tsx`), a token's
  auras (`auraLayer.tsx`, by design round it), and the selected box of a
  token under 16 px on the screen (outside its cell by design).

Canaries: `test/tokenName.test.mjs` (the strip inside the box at 50, 100
and 200 %, the ellipsis, the key); `e2e/board-token-labels.spec.mjs` (a
player and the game master, a token on every side, on a computer and a
phone: nothing of a token outside its square at rest, the name's box inside
its square at 50, 100 and 200 %, painted on the canvas only when on; the
HUD's name and hit points only when acted on; a player never reads another
player's hit points, nor a name she was not served);
`crates/verso-core/src/canvas_token.rs` (`label` served, a boolean only).

## Revision of 2026-11-26: half walls, and many walls at once

Asked by the maintainer on 2026-11-26, after importing a Dungeondraft map
(874 segments): a *meia parede* (a wall that stops movement, not sight),
which Verso had only as *Só movimento* in the balloon, one segment at a
time; Foundry has a button per wall type. Approved:

- **A *Meia parede* tool** in the Paredes sub-rail, between *Desenhar* and
  *Porta*: it draws as *Desenhar* does (a chain of points, the same chips),
  each segment born `blocks: "move"`. The format is unchanged (item 7's
  `blocks`), so the server, the sight and the light already read it: the
  core's `board_move.rs` (`sight` false for `light` and `move`, `light`
  false for `sight` and `move`, every wall blocks a move), the client's
  `sightShape.ts` (`light` and `move` skipped), `gmLights.ts` (only
  `sight+light` and `light` stop light) and `sounds.ts` agree — checked,
  nothing changed there. The option in the balloon reads *Só movimento
  (meia parede)*.
- **Each kind drawn apart, never by colour alone** (`wallsDraw.ts` `DASH`,
  in screen pixels, on an unbroken light edge, the same in the editor and
  outside it): solid for `sight+light`, long dashes for `move`, dots for
  `sight`, a dash and a dot for `light`. Before, the editor drew the three
  partial kinds alike (dotted, `move` blue like the picked wall) and the
  view outside it told `move` alone. A picked wall keeps its pattern in blue.
- **The tools' keys**: with the editor's layer focused, **1** to **5**
  choose *Desenhar · Meia parede · Porta · Selecionar · Abrir e fechar* (as
  Medir's *Área* takes 1 to 4, ADR 0124's 2026-11-19 amendment); no mode's
  letter is a digit, and the layer keeps them (`data-keys`). Each tool's
  tip names its key.
- **Many picked** in *Selecionar*: a box dragged from empty ground (a mouse,
  or one finger on a touch screen, as Névoa's *Retângulo*; it may begin off
  every scene and picks in the one it began in, else the one it covers
  most) picks every segment it touches (`walls.ts` `lineTouches`, exact:
  the segment's ends or its line across the box); Shift and a click adds or
  takes one, Shift and a box adds, Shift and Enter adds or takes the one at
  the keyboard's crosshair; Esc or a press on empty ground lets go;
  dragging one wall picks it alone (moving a group is not built). The
  balloon of several says how many (*12 escolhidas*, and *x paredes, y
  portas*; its accessible name and the polite status say the same), sets
  **Bloqueia** for all their walls (a select showing *Misto* while they
  differ) and **Apagar** deletes them all (Delete too). Each is **one write,
  one undo step**. What belongs to one segment (Virar porta, the door's
  state) is offered only for one.
- *Chosen in the code*, his to change: **doors in a set keep their kind** —
  a door blocks by its state, so *Bloqueia* changes only the set's walls (a
  note in the balloon says the doors do not change; a set of doors only has
  no *Bloqueia*) — while *Apagar* deletes the doors with the walls.

Canaries: `test/walls.test.mjs` (the box's touch, the kind for a set, the
patterns in both drawings, the words); `e2e/board-walls-half.spec.mjs` (the
tool, its keys and file, the box, Shift, Shift+Enter, mixed, one ⌘Z,
Apagar, doors only; the phone's row at 320, 360 and 390 px `@layout`, a
finger's box in Chromium).

## Revision of 2026-11-26: tokens smaller than one cell

Decided by the maintainer on 2026-11-26: a token may be **½** or **¼** of a
cell, beside 1 to 8 — a swarm of rats, a familiar, four goblins in one
square. It extends item 4's `size` (cells, 1 to 8) and T4's snapping:

- **The stored value is the number**: `"size": 0.5` or `0.25`. Read (the
  window's `token.ts` `sizeOf`, the core's `board_teleport::cells_of`, the
  same rule): under one cell, the nearest of ¼, ½ and 1, halfway going up
  (under ⅜ a quarter, under ¾ a half, from ¾ one); from one cell rounded
  (halves up) and held to 8; no number, zero or below, 1 — as before, so
  every file reads as it did. *Chosen in the code*: a fraction under a cell
  that is no quarter nor half is never offered and never rewritten; it is
  read as the nearest. An older build's `Math.round` and clamp shows a ½
  token at one cell; opening never rewrites it (invariant 7): neither the
  server, nor the core, nor the window writes a size on reading, and the
  core's allowlist (`canvas_token`, `size` a number) serves 0.5 as it is.
- **A finer grid inside the cell**: on a square grid a token of ½ snaps to
  one of the cell's 4 quarters (four fit side by side), one of ¼ to one of
  its 16 spots — the same grid cut finer, its origin, stretch and turn kept
  (`scene.ts` `snapGrid`, the core's `board_teleport::snap_cell`): a corner
  on a quarter's corner on a grid not turned, the centre on a quarter's
  centre on a turned one. The same wherever a token lands: a drop, a drag's
  end (`tokenMove.ts` `dropAt`), a key press, a scene's map resized
  (`sceneFollow.ts`), *Tornar token* and the HUD's size (`tokenPlace.ts`),
  a teleport on this board or another (`box_in`, mirrored in
  `teleports.ts`; the shared vectors gained six cases). On a **hex grid** a
  small token only shrinks and sits at its hex's centre: no parts of a hex.
- **Moves count cells**: the arrows and W A S D move a small token one whole
  cell, its place inside the cell kept; the ruler and the drag's distance
  count cells (`ruler.ts` counts the cells holding the two centres).
- **The judge**: a sub-cell place is a move as any other (the judge reads
  boxes and walls, never the grid's snap); `sized_right` asks the token's
  share of the cell — `size` × the cell across and × `sizeY` down (*fixed
  in passing*: it compared the height with the cell's width, so a stretched
  grid's resize was refused) — so a ½ token's box is never refused and a
  teleport or a resized scene keeps the fraction. The sight serves a token
  by its centre's square (unchanged): a ¼ token beyond a shut door is never
  served (`tests_board_small_tokens.rs`, a leak canary).
- **The UI**: the dialog's *Tamanho (células)* is a list ¼, ½, 1 … 8 (each
  option said in words); the HUD's − and + step through the same list (the
  − from 1 goes to ½, then ¼). Text shows ½ and ¼ (*½ célula*, *¼ de
  célula*; *½ cell*, *¼ cell*), a screen reader hears *meia célula* / *um
  quarto de célula* (*half a cell* / *a quarter cell*).
- **Legible and pure at ¼** (*chosen in the code*, his to change): the ring,
  the initials or picture, the selected square and the hidden badge scale
  with the token's side on the screen as before (`tokenDraw.ts`); the
  **name strip is never drawn on a ¼ token** (`tokenName.ts`
  `NAME_LEAST_CELLS`): wherever it would be legible it would cover a third
  of the token, and nothing of a token is drawn outside its square. Its
  name stays in its HUD and its accessible name. A ½ token keeps the rule
  of 2026-11-24 (no strip under 30 px across on the screen).

- **The file's whole numbers — DECIDED 2026-11-26 by the maintainer
  (option a, corrected on read)**: the window writes a moved card's box in
  whole numbers (decided 2026-10-01, `model.ts` `fromElements`, unchanged),
  so a ¼ token in a cell of 70 (17.5 across, on multiples of 17.5) is
  written 18 across at 193. When the board **reads** a token under one cell
  on a snapping square grid (`tokenRead.ts` `shownBox`, called from
  `toElements`), it shows it at its exact sub-grid spot with its exact size
  (cell × size): 17.5 across at 192.5. Display only: opening a file never
  rewrites it (invariant 7). The file keeps its numbers until the user
  moves the token, and `fromElements` takes the box shown
  (`customData.shownAt`) for the box read, so an unmoved token writes
  nothing, and a moved one writes its new place in whole numbers and its
  size as the file has it. Only a box that is the rounding of the exact one
  (each number within 1) is corrected: a token put elsewhere on purpose is
  never moved. A hex grid, a scene that does not snap and a token outside
  every scene are shown as the file has them. The server needs no change: a
  move keeps the box's size (`sized_right`'s first clause, the window
  sending the file's width, 18 against 18), so the rounded box is accepted;
  the 1e-6 of its second clause (a size change) was never meant to cover
  18 against 17.5. Discarded alternative: writing a token under one cell to
  the hundredth (keeps the 16 spots in the file too; would change the 2026-10-01
  rule) — considered, not chosen.

The server and the apps agree without an order: an older server reads a
½ token as one cell and refuses a newer window's ½ box on a resize (the
token stays where it was); deploy the server before the apps so that a
player's small token moves at once.

Canaries: `test/smallTokens.test.mjs` (the sizes and their reading, the
steps, the exact spot read from the file's whole numbers, the words, the 4 and 16 spots, the hex, a key's step keeping the
quarter, the teleport's box, no name at ¼, the auras' cell);
`board_teleport_vectors.json` (read by both sides); the core's
`a_token_under_one_cell_is_a_half_or_a_quarter`; the server's
`a_small_tokens_moves_inside_a_cell_are_judged_as_any_move`,
`tests_board_small_tokens.rs` (the moves, the wall, the teleport into cells
of 210, the disk's 0.5, the ¼ token beyond a door);
`e2e/board-small-tokens.spec.mjs` (½ from the HUD, four in one cell, the
arrows, the 16 spots of ¼, a ¼ token read back at its exact spot with the
file untouched by the open, the phone's HUD and dialog `@layout`).

## Revision of 2026-12-22: the play-test round

The maintainer asked on 2026-12-22 for the whole tabletop to be tried as real
sessions, with leave to correct it, to better how it is used and to add what
was missing. What follows is what the code does since then where this ADR said
otherwise or nothing. **All of it is *chosen in the code*, his to change**; what
waits for his word is at the end.

**What a player is sent**

- **A scene hidden from the players** (`verso.secret` on the scene) takes with
  it, in the file and the search index too, everything that stands in it: its
  map's path, its tokens, its cards (`verso-core/src/secret_scene.rs`). The room
  already did; the file did not. The index went to version 16.
- **An element taken off the board** stays in the room as a tombstone: it
  neither sees, lights, hides nor stops anything, and it is told only to who
  had been told of it.
- **A token shown or hidden** no longer closes the player's room: that one
  element is told, or taken away (`0113`, section H, corrected in place).
- **A creature's picture** the player does not see as a file is told by a name
  that says nothing (`.verso-face/` and a keyed hash of the folder and path,
  `verso-server/src/faces.rs`), never by its path; the game master's window and
  the file keep the path.
- **A map hidden from the players** in a scene with neither vision nor fog is
  sent to nobody, and both sides are told, the game master with *Mostrar o
  mapa*. With vision or fog its tiles are served, as the parts she sees; *Revelar
  tudo* on such a scene serves it whole, as tiles. The event `table-fog-map`
  (table and board, nothing else) says that tiles came.
- **A board renamed or moved keeps its tiles**: they are kept by the board's
  path, so they follow the rename (`fog_tiles_follow`), the folder's too. Without
  it the map was covered for every player until the game master's device cut it
  again.
- **A file gone from her window** says that the game master deleted it or stopped
  sharing it: she is not told which, and it said "stopped sharing" of a deletion.
- **The pin of a note she does not see** is a lock with *ainda não revelado*:
  its place and that it is a pin, nothing else.
- **Doors**: a door is hers to see or turn when the floor straight before it, up
  to three squares of the sight's raster (24 units), is in her sight with no
  wall between (`board_vision::faces`): with small cells the squares round a door
  reached the next room. A window that sees a door is told that its doors
  changed, never which.
- **What a scene in a hidden group has** is told to nobody, as the scene's own
  mark does: neither its doors nor the event that its map's tiles came. Both
  asked for the scene's mark alone (`table_scene_seen::served_kept` answers for
  the two now). The game master's chip *Mostrar o mapa* names no such scene, for
  its one press gives the players the map's picture.
- **See as player** (item 13's window and 0110 item 13's): both follow the rooms
  of the boards that player sees, read only, with her own projection.

**How a token moves**

- **Landing** (`verso-core/src/board_landing.rs`, mirrored in the window's
  `landing.ts`, one list of vectors): a token lands at the free place nearest the
  point where it fits whole in the scene and across no wall; two tokens on one
  stair stand side by side. A token she is not served never pushes hers aside,
  for that would tell its place. With no room, a shown point refuses in its own
  words, a hidden one is a plain move.
- **A far end she does not see** (a hidden scene, a board that is not hers) is a
  plain square for her token, the point shown or not: "blocked" read as a wall.
  The game master's window says it to him.
- **A token that took the stairs to another board** is said to have gone there,
  with no *Desfazer*, which put a second one back.
- **A board only players have open is written by the server itself**
  (`verso-server/src/collab_players_own.rs`). A board's file is made by its
  windows, and a player's window carries only what it is shown. With no game
  master's window on the board, a token come from another board was in the
  server's memory alone, its old board having let it go, and a restart lost it;
  a step taken in the dark could be missing from the file too. Every token's
  place and every player's annotation, as the room took them, now go on the
  file seconds after, whoever's window is there; both files of a teleport are
  written at once, looked at again until they agree, and once more when the
  first board is opened after a start. A game master's own edits still wait for
  a window that sees the whole board.
- **Linking to another board** offers *No meio da cena (um ponto novo)*: an
  arrival, hidden from the players, at the free cell nearest the middle, written
  in the other board over the revision read. It is the one case in which linking
  writes there.
- **Walking**: a key's step is drawn at once and the room's answer awaited
  behind it; a held key goes on; the walk stops at a wall and at a teleport.
- **A card's marker** (`https://verso.invalid/board-node`) says nothing: a window
  drops it once the card is drawn without a new version, so the judge compares
  elements without it (`board_sight::unmarked`).

**The scene and its tools**

- **Vision turned on in a scene's settings** is the quick switch of item 9: at a
  table the players' own tokens are given sight with it.
- **Turning vision off**, and *Deixar de ser cena*, ask first when the players
  would then see what is covered, and offer to cover or to hide.
- **A whole scene is hidden or shown** in its own menu. *Mostrar tudo que está
  escondido* leaves hidden scenes as they are.
- **A scene duplicated from its menu** (*Duplicar a cena*) is, at a table, made
  hidden from the players; by ⌘D, Alt-drag or a paste it is as visible as its
  original, as before. Every copy whose name is taken on the board gets the next
  number (*Cripta 2*).
- **A copy of a scene leaves out a player's character whose token stays on the
  board** (a note a player edits), and says so by name. Copied, its number
  appeared on every screen (*Bia 1*), the second token kept hit points apart
  from the sheet's, and the player would have seen from both places. A scene cut,
  or pasted into another board, takes the character along.
- **An access that changes is followed file by file** (`accessFollow.ts`): each
  window reads an open file again only when what the person may do with it
  changed. Every open file was read again on any change, so a note revealed took
  every window's board off the screen for up to a second, with the token picked,
  what could be undone and the seat in its room; and a person joining within
  those seconds was not announced.
- **Tiles are shared by picture**: a scene whose picture another scene of the
  same table has whole takes a copy of those tiles (`fog_tiles_row_of`), so a
  copied scene is never covered for want of them. Never across tables of one
  folder: who prepares one does not vouch for the other's.
- **A scene that leaves the board** (cut, deleted) is what the line says, and its
  *Desfazer* puts back every element that went in that change.
- **A door drawn over a wall** takes the wall's place there.
- **Several tokens picked** have one menu, for who runs the scene: the right
  button, the menu key, or a finger's tap on one of them.
- **A door's menu in Tokens mode**, for who runs the scene (a right click, a
  finger held, the menu key on its button): open or shut, lock or unlock (an open
  one is shut and locked in one act), and a secret one shown to the players,
  which takes `secret` off it in the file.
- **Lights that stand together** each lift the darkness in full and share the
  warmth laid over the map, so that a party's torches in one room tint it as one
  does (`lightGlow.ts` `tintShares`).
- **A token's light** has presets in its menu (candle, torch, lantern).
- **The explored map in a dark scene** is drawn at 0.6 of the lift of what is in
  sight, so that it reads darker than the sight and lighter than the fog.
- **"Está escuro"**: a player whose token sees nothing for want of light is told
  so on the board.
- **What an editor has picked has one menu** (`board/pickedMenu.tsx`): a wall's,
  a door's, several walls', a light's, a sound source's and a teleport point's
  are the same narrow column, one thing on each line, what removes it last. It
  stands on the first side that fits and covers neither the thing nor a token
  (`pickedPlace.ts`). They were strips of buttons that grew sideways and wrapped,
  each tool with its own, and the maintainer refused them that day. The rule
  for every menu of the window, and what holds it, is
  [0126](0126-one-look-for-menus-and-floating-boxes.md).
- **The grid aligner is a panel at the board's right**, where the mode rail
  stands and steps aside, no longer a strip under the scene's bar (item 2): the
  strip hid the map being aligned. The order and a phone's sheet are as they were;
  the map's middle is brought out from under the panel when it would stand there.
- **A wall, a half wall and a door are also drawn by a drag**, from end to end,
  each one of its own; clicks go on from the last point as before. A finger puts
  its first point when it lifts or moves, so a pinch puts none.
- **The colour of a light, and who sees it**: the scene's switch *Cada luz na sua
  cor* (item 11) is also in the menu of a light that has a colour (*Jogadores
  veem cores*), for all of the scene's lights; it is still off by default.
- **A door put, revealed or taken away by an edit of the board** is told to the
  windows of the players who face it (`table-doors-seen`, as a lock's change):
  what they are served does not change by it, so they never asked again. Who does
  not face it hears nothing.
- **Notes mode opens a pin's note beside**, as it does a card's, so that what is
  done with the pin picked (*Esconder*, *Revelar…*, *Liberar*) can be pressed; the
  note took the board's own tab. What a board opens beside goes to one pane kept
  for it, not to one more split each time. What is picked and in sight stays in
  sight when the board's pane gets narrower.
- **A map moved with its scene keeps what was explored.** The memories hold on
  the scene's shape (`table_shapes`: the group's size, the card's box in it),
  and the map card went to the room ahead of its group: another shape for an
  instant, on which they were forgotten for good. The window now keeps the card
  back until its scene follows (`keepBack`), and the server forgets only after
  the other shape stood for ten seconds (`MISFIT_FOR`); until then the memories
  are not served, as before, and come back with the shape.
- **A window older than its server.** The server updated with the same contract
  (ADR 0073), an open window goes on with pieces of the old build that the
  server no longer has. The hello's `commit` tells: the first one a page hears
  is the build that served it, and another one later is said once, as
  information with *Recarregar* (`notify/serverUpdate.ts`), never by reloading
  under the person. A piece that does not come reloads the window by itself,
  after saving what is open (`web/staleBuild.ts`), and a board that could not
  load says so and is tried again.
- **A press is a pin's only on the board itself:** an editor's tool, a pen or a
  button that stands over a pin keeps its press. With the hand tool a click opens
  the pin and a drag moves the board.
- **A sound is heard before it is chosen:** the lists of sounds play one in this
  window alone, at the person's own volume of the scenes' sound (nothing is
  sent), and find one by its name.
- **A token with no name served** is said *Token sem nome* to a screen reader and
  in the outline, not *Token token*.
- **Exportar imagem** draws the map, the tokens round and a video's still; a
  player's has only what she is served.

**Asked of the maintainer, and decided on 2026-12-23.** Two he answered with a
plain yes (3 and 4). Of 1, 2 and 5 he first said he had not understood them;
they were put to him again with pictures and a recommendation each, beside
other things, and he answered *"por mim tá aprovado"*. That this covered the
three is the author's reading, told to him as such; if it was not what he
meant, they are to be taken back.

1. `[DECIDED 2026-12-23]` **A token feels the shut door it touches.** Beside a
   door in the dark she had no sight, her own square included, and nothing told
   her the door was there. A door against a side of her token is told to her, as
   one she sees is, and nothing around it. A corner is no touch.
2. `[DECIDED 2026-12-23]` **Vision, the fog mode and the pause stay a table's.**
   For the owner of a server's folder that is not a table, the scene's settings
   say so and offer to make the folder a table, as built.
3. `[DECIDED 2026-12-23]` **Deleting a scene that has fog or vision asks first**
   (*"SIM"*), whatever deletes it: the key, a cut, a menu, an undo. It says what
   the players would come to see, and that what a device received is not taken
   back.
4. `[DECIDED 2026-12-23]` **A player is told that a scene's grid left its map**
   (*"Sim"*, to a new public key): the scene she is served says `adrift`, and her
   window draws no grid until the two match again, as the game master's does. It
   says nothing of how or by how much. The key is never written in a file
   (`scene_anchor.rs`).
5. `[DECIDED 2026-12-23]` **A card dropped over a group hidden from her is taken,
   is hers to see, and is left out of the group.** The server stamps it with
   where it stood and what it said (`verso.over`, never served); the group's
   hiding does not reach it while both hold, and does again once somebody else
   moves or rewords it. She is not told that anything is there
   (`canvas_over.rs`).

Of the same day, and asked by him: **a player lights and puts out the torch of
her own token** (*"Sim"*). She is told whether it is lit, never what it
reaches; the room judges it as a move that stays in place, so a paused scene
refuses it.
