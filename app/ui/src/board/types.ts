// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { DoorPlay, DoorsChange, FogTile, FogTileAt, FogTilesState, FogUpload, MapInfo, SightRoute, SoloClear, SoloSight, TableSight } from "../bindings";
import { type CanvasDoc, type El } from "./model";
import type { FogMap } from "./fogTiles";
import type { Layouts } from "./roomModel";
import { type BoardStrings } from "./strings";
import type { BoardPreview } from "./hooks";
import type { Bring } from "./play";
import type { Ruler } from "./ruler";
import type { Ping } from "./ping";
import type { NotAdded } from "../table/notAdded";

/** One of the others on a board edited together, as Excalidraw draws a
 *  collaborator: pointer, selection, name and colour (ADR 0082 item 12). */
export type BoardPerson = {
  username: string;
  color: { background: string; stroke: string };
  pointer?: { x: number; y: number; tool: "pointer" | "laser" };
  button?: "up" | "down";
  /** The ruler this person is measuring with (ADR 0121 item 3). */
  ruler?: Ruler;
  /** "Bring everyone here" (ADR 0121 item 13): a rectangle of the board
   *  this person moved everyone's view to, and the call's number. */
  bring?: Bring;
  /** A ping (ADR 0124): a point in a scene, shown a moment. */
  ping?: Ping;
  /** The tokens this person targets (ADR 0124's T): only those the server
   *  serves this viewer. */
  targets?: string[];
  selectedElementIds?: Record<string, true>;
  id: string;
};

/** What the board's pane gives a room. */
export type BoardPane = {
  /** The room's elements came in (and its background, when it changed),
   *  and the ones it took away whole, each deleted at its rank (`gone`):
   *  the ids the board took in — not the ones it kept, its own or busy. */
  apply: (remote: El[], background?: string | null, gone?: ReadonlyMap<string, import("./roomModel").Rank>) => string[];
  /** The others on the board now. */
  people: (people: Map<string, BoardPerson>) => void;
  /** The elements a canvas draws, as this board draws a file. */
  draw?: (doc: import("./model").CanvasDoc) => El[];
};

/** A board edited by several people at once (ADR 0082 item 12): the way
 *  between the board and its room (boardRoom.ts). The board sends what it
 *  changed and takes in what the others did; it saves nothing itself —
 *  the room writes the file. */
export type BoardRoomLink = {
  /** The pane is up; `drawn`: what it drew, for a room no one drew yet. */
  attach: (pane: BoardPane, drawn: readonly El[]) => void;
  detach: (pane: BoardPane) => void;
  /** The scene changed; `user`: a person's edit is in it; `dragging`: the
   *  elements being dragged now (a player's token goes only on its drop,
   *  ADR 0121 T10). */
  scene: (elements: readonly El[], background: string, user: boolean, dragging?: Readonly<Record<string, true>>) => void;
  /** What waits to go out, now. */
  push: () => void;
  /** Elements this window is moving that go to the room only with what
   *  follows them, in one step (a scene's map, `useMapFollow.ts`); null: go. */
  keepBack?: (ids: readonly string[] | null) => void;
  /** What the board changed so far goes out now, and was answered: a
   *  question to the server about it is asked after this. */
  settled?: () => Promise<void>;
  /** Whether this window's version of an element is still on its way. */
  mine: (e: El) => boolean;
  /** The texts this window laid out: the only ones it measures again. */
  readonly layouts: Layouts;
  pointer: (x: number, y: number, tool: "pointer" | "laser", button: "up" | "down") => void;
  selected: (ids: readonly string[]) => void;
  /** This window's ruler, for the others (null: put down). A presence,
   *  never written to the file (ADR 0121 item 3). */
  ruler: (r: Ruler | null) => void;
  /** A token of the person's own moved to `e`'s place (ADR 0121 T10): put
   *  into the room at once, even by one who only sees the board, and judged
   *  there; the answer once the room has it. */
  moveToken?: (e: El, back?: boolean) => Promise<import("./tokenMove").MoveAnswer>;
  /** Whether this window only sees the board (a read-only shadow). */
  readonly reader?: boolean;
  /** This person's name in the room (the server's, as its presence says it):
   *  an area she places is in it (ADR 0121 item 3, `area.ts`). */
  readonly me?: string;
  /** The scenes one who only sees the board may annotate in now (ADR 0121
   *  T10c; null or empty: none): her board draws there, and her window
   *  sends only those annotations (`annotations.ts`, `readerSends`). */
  annotateIn?: (open: readonly { id: string; box: import("./scene").Box }[] | null) => void;
  /** The scenes one who only sees the board places areas in (ADR 0121
   *  item 3: every scene, whatever the annotation switch). */
  areasIn?: (scenes: readonly { id: string; box: import("./scene").Box }[] | null) => void;
  /** Bring everyone here (the game master's; the server relays it from no
   *  one else): everyone's view to this rectangle `[x, y, width, height]`
   *  of the board. A presence for a few seconds, never written. */
  bring: (rect: [number, number, number, number]) => void;
  /** A ping at a point of a scene (ADR 0124), anyone's: a presence for a
   *  moment, never written; the server tells a player only one on a scene
   *  she sees. */
  ping?: (scene: string, at: [number, number]) => void;
  /** This window's targets (ADR 0124's T), for the others: a presence,
   *  never written; the server tells a player only those on tokens she is
   *  served. */
  targets?: (ids: readonly string[]) => void;
  /** This person's colour in the room (her marks are drawn in it). */
  readonly color?: string;
  /** The others on the board now. */
  people: () => Map<string, BoardPerson>;
  /** `cb` is called when the others on the board change; the way to stop. */
  watchPeople: (cb: () => void) => () => void;
  /** Everything the room holds, into the board again. */
  resync: () => void;
  /** The window's link to the room dropped and the room has not taken it
   *  back yet: the board reads only meanwhile (leaves/boardDown.ts). */
  readonly down?: boolean;
  /** `cb` told when the link drops, comes back, or an edit is tried
   *  meanwhile; the way to stop. */
  watchDown?: (cb: (news: "down" | "up" | "tried") => void) => () => void;
  /** An edit was tried while down: not made, and the window says so. */
  downTried?: () => void;
};

/** What the window gives the board: its contract calls and its dialogs. */
export type BoardHost = {
  strings: BoardStrings;
  /** `pt-BR` or `en`: the interface's language. */
  lang: string;
  dark: () => boolean;
  /** The canvas as the board holds it, to be saved (the core lays it over
   *  the file as read). */
  save: (json: string) => Promise<void> | void;
  /** The person only reads the folder (a reader on a server, ADR 0076
   *  item 11): the board is shown and never written. */
  readOnly?: () => boolean;
  /** The tab's own header row, where the table's top bar goes off a phone
   *  (ADR 0124, the maintainer's one header line of 2026-11-20): between
   *  the folder's path and Board | Texto. Absent: the bar stays docked
   *  above the canvas. */
  headBar?: HTMLElement | undefined;
  /** The user changed the board: the tab has unsaved work from now on,
   *  before the save's delay runs out. */
  changed?: () => void;
  /** The change was undone before it was saved: the board holds what was
   *  last sent, and the tab has nothing unsaved of the board's. */
  settled?: () => void;
  /** Open a file in a tab; `view` is the way a data file's card shows it
   *  (text or diagram), which the tab then opens in; `part` is the part of
   *  it to go to (a heading, `^id`, a PDF's `page=3`). */
  openFile: (path: string, aside: boolean, view?: "text" | "diagram", part?: string) => void;
  /** Draw a note into `el` as the reading view draws it (sanitized, its
   *  images and embeds resolved, its links live); `part`: that heading's
   *  section, or that `^id`'s block, alone. */
  renderNote: (el: HTMLElement, path: string, part?: string) => Promise<void>;
  /** Draw a text card's Markdown the same way, from the board's folder. */
  renderText: (el: HTMLElement, text: string) => Promise<void>;
  /** A text file's whole text, as the window holds it (an open tab's first,
   *  typing not yet saved included); null when it cannot be read. */
  fileText: (path: string) => Promise<string | null>;
  /** Draw `text` into `el` as source code, coloured by what `path`'s name
   *  says it is (the source editor's own language data, loaded when needed). */
  renderCode: (el: HTMLElement, text: string, path: string) => Promise<void>;
  /** The data diagram of a data file (ADR 0106), when the window has it:
   *  `available` is false for a file it cannot read and when its switch
   *  (ADR 0103) is off. Absent where the window has no diagram. */
  data?: DataHost;
  /** A note's text, for the board's search. */
  noteText: (path: string) => Promise<string>;
  fileSrc: (path: string) => string;
  /** A copy of a picture at the size a card shows it (null: none made). */
  pictureCopy: (src: string) => Promise<string | null>;
  exists: (path: string) => boolean;
  /** Choose a file of the folder; `query` fills the search first; `only`:
   *  its notes or its pictures alone, and what is asked, in words. */
  pickFile: (query?: string, only?: { notes?: boolean; pictures?: boolean; title?: string; near?: string }) => Promise<string | null>;
  /** A note made beside the board (its folder) by its name, or the one of
   *  that name already there: its path; null when not made (said). */
  newNote?: (name: string) => Promise<string | null>;
  /** The notes the table's players do not see yet, for who runs it (absent
   *  outside a table): whether a note is one, releasing it, and hearing any
   *  released or hidden. */
  unreleased?: { is: (path: string) => boolean; release: (path: string) => Promise<boolean>; changed: (then: () => void) => () => void } | undefined;
  /** Show the PDF at `path` inside `el` (ADR 0057 point 3), at the page
   *  `part` names; the function returned takes it down. */
  renderPdf: (el: HTMLElement, path: string, part?: string) => () => void;
  /** The player of the sound file at `path` inside `el` (ADR 0116,
   *  amendment of 2026-11-01); the function returned takes it down. */
  renderAudio?: (el: HTMLElement, path: string) => () => void;
  prompt: (label: string, initial: string, multiline: boolean) => Promise<string | null>;
  /** Write the relation into the source note, after showing the diff;
   *  true when it was written. */
  promote: (from: string, to: string, key: string) => Promise<boolean>;
  openUrl: (url: string) => void;
  /** Run the window's command a key is bound to; true when one ran. */
  appKey: (e: KeyboardEvent) => boolean;
  status: (text: string) => void;
  /** Take back words said by `status`, if they are still the last said. */
  unsay?: (text: string) => void;
  /** Edit a note inside `el`, in the window's note editor; `onExit` is
   *  asked for by Escape. */
  editNote: (el: HTMLElement, path: string, onExit: () => void) => CardEditing;
  /** A card's editor was left with a history this board keeps. */
  edited: (path: string) => boolean;
  /** The board's settings (ADR 0057, 2026-09-30). */
  prefs: BoardPrefs;
  /** Where this board was last looked at, kept in this window's storage. */
  lastView: () => SavedView | null;
  rememberView: (v: SavedView) => void;
  /** Where this window looks at this board now, while it is open here: a
   *  board drawn again in this window (its room closed and joined again, as
   *  a reveal does) opens where it was, landed on nothing (the real-Mac
   *  review of 2026-11-23). Null before it was ever looked at here. */
  shownView?: () => SavedView | null;
  /** Whether this window shows this board's tracing (ADR 0120): kept in
   *  this window's storage, never in the file nor in a room. */
  tracingShown?: () => boolean;
  rememberTracing?: (shown: boolean) => void;
  /** The game master's "new items hidden" mode of this board (ADR 0121
   *  item 6): kept in this window's storage, never in the file nor in a
   *  room; off until turned on. */
  newHidden?: () => boolean;
  rememberNewHidden?: (on: boolean) => void;
  /** The board's name, for an exported picture's. */
  name: () => string;
  /** The board's path in the folder: what is kept per board in this window
   *  (its targets, the rail's mode) is kept by it, never by the name two
   *  boards in two folders share (Fable 2026-11-21 board-ui M3). */
  path: () => string;
  /** "Import Watabou map…" into this board (ADR 0120, "Into a board that
   *  is open"): the window's import, which writes the note and the files
   *  in a folder of their own and hands `place` the board it would have
   *  made; `place` lays it in and answers the line to say. Absent where
   *  the window cannot import. */
  importMap?: (place: (doc: CanvasDoc, folder: string) => string | null) => void;
  /** Write a picture of the board into the folder, beside the board; the
   *  path written, or null (said). */
  saveImage: (name: string, base64: string) => Promise<string | null>;
  /** The board is in a room: edited together, written by the room. */
  room?: BoardRoomLink;
  /** The window's hover preview: a card's note where the pointer rests
   *  on its name, or under a finger held still (ADR 0085 item 2). */
  preview?: BoardPreview;
  /** The tiles of a map's picture (ADR 0090 item 4): how they stand —
   *  asked again while the core cuts them — and one tile, a PNG as base64
   *  (null: not there). Where the host cuts none, a large picture is drawn
   *  whole, as any is. */
  maps?: {
    open: (path: string) => Promise<MapInfo>;
    tile: (path: string, level: number, x: number, y: number) => Promise<string | null>;
  };
  /** Secret cards (ADR 0090 item 5): whether a UniVerso serves the folder
   *  (a lock says "hidden from readers" there, "visible to anyone with the
   *  file" in a folder of this computer), and the board as one who may only
   *  read it is served it (the core's projection) for the writer's "view as
   *  a reader". */
  secret?: {
    served: () => boolean;
    project: (json: string) => Promise<string>;
  };
  /** A web page shown live in a link card (ADR 0057 point 10, decided
   *  2026-10-21; ADR 0056): the window's approvals and its frameability
   *  check. Absent where the window cannot show a page; a page card is
   *  then a link card. */
  web?: BoardWeb;
  /** Tokens (ADR 0121 T4): whether this window is the game master's, a
   *  note's picture property resolved from the note, and a note's tracker
   *  written by a token's bar — refused without *Edits* on the note, and
   *  not written when the note changed under it (invariant 11). */
  tokens?: {
    master: () => boolean;
    /** The seat itself (ADR 0121 item 22): the table's game master, a
     *  co-game-master he marked, a player; outside a table the folder's
     *  owner, or a player of it. What only the game master himself does (the
     *  pause, the map's tiles) asks this, never a stand-in. */
    seat?: () => "master" | "co-master" | "player" | "owner";
    /** Whether this person moves the token of the note `note` (ADR 0121
     *  T10, `MoveToken`): who runs the table moves any; a player the tokens
     *  of a note they edit. The server judges every move whatever this says. */
    movable?: (note: string) => boolean;
    /** Whether a player of the table edits the note `note` (a player
     *  character's sheet), as the table told the game master: a token made
     *  of it takes the note's name as its public face (ADR 0121 Q12,
     *  decided 2026-11-18). Absent, or false where the window cannot tell. */
    playerEdits?: (note: string) => boolean;
    /** Whether the note `note` is a creature's: at a table this window runs,
     *  one no player edits, whose tokens keep their damage on themselves
     *  (2026-12-22). Undefined where the window cannot tell. */
    creature?: (note: string) => boolean | undefined;
    /** Whether no player of the table sees the note `note`, as the table
     *  told the game master; false where the window cannot tell. */
    unseen?: (note: string) => boolean;
    /** The table's initiative list (ADR 0121 item 12, T6): the game master of a
     *  server's table adds this board's token to the end of it. Absent outside one. */
    initiative?: { add: (token: string) => Promise<"added" | NotAdded> };
    /** The player window (ADR 0121 T7b'): the game master of a table on a server
     *  chooses a player (a menu at `at`) and opens the scene `scene` of this board
     *  as that player is served it, in a window of its own. Absent outside one. */
    playWindow?: { can: () => boolean; open: (at: { x: number; y: number }, scene: string | null) => void };
    resolve: (target: string, from: string) => string | null;
    write: (path: string, edit: (text: string) => string | null) => Promise<"ok" | "refused" | "changed" | "none">;
    /** The token maker (item 19, T4b): whether this window may write a
     *  new picture for the note and set its `token-image`; the path the
     *  picture would get beside the note; and writing it — the picture
     *  first, then the one property, over the revision read. */
    maker?: {
      allowed: (note: string) => boolean;
      name: (note: string, ext: "webp" | "png") => string;
      make: (note: string, bytes: Uint8Array, ext: "webp" | "png") => Promise<{ status: "ok"; file: string; linked: boolean } | { status: "refused" | "failed" }>;
    };
  };
  /** This window is *See as player* (ADR 0110 item 13), only for looking:
   *  the board is the player's, live, and nothing on it acts. `said`: what
   *  is said when an act is tried; `hers`: whether the note `note` is one
   *  the player edits (her token's), which the page's own access never says;
   *  `known`: whether that was told yet; `changed`: told when it is; returns
   *  its undo. Absent in every other window. */
  looks?: { said: string; hers: (note: string) => boolean; known: () => boolean; changed: (run: () => void) => () => void } | undefined;
  /** The doors of the board's scenes as they are played (ADR 0121 item 7,
   *  T8; Status item 18 (b)): the game master of a server's table has them
   *  kept on the server, per table, a toggle one small message; the file's
   *  door says only how it starts. `list` is the doors whose state is kept
   *  (null: the table cannot be reached), `set` a change (false: not kept,
   *  said), `heard` the game master's other windows' changes, as they come.
   *  Where `can` says no (outside a table, for anyone else) the board keeps
   *  a door's state in its file. */
  doors?: {
    /** Whether the doors are the server's now: this window is the game
     *  master's at a table of a server. */
    can: () => boolean;
    list: () => Promise<DoorPlay[] | null>;
    set: (change: DoorsChange) => Promise<boolean>;
    heard: (run: (change: DoorsChange) => void) => () => void;
    /** A player at a table (decided 2026-11-22): she sees door icons and
     *  opens or shuts an unlocked door. `seen`: the doors she sees now
     *  (null: not reached); `turn`: one turned ("locked": refused, it is
     *  locked); `heardSeen`: the table's doors changed, ask again. */
    playing?: () => boolean;
    seen?: () => Promise<import("../bindings").DoorSeen[] | null>;
    turn?: (scene: string, wall: string) => Promise<import("../bindings").DoorSeen[] | "locked" | null>;
    heardSeen?: (run: () => void) => () => void;
  };
  /** The manual fog (ADR 0121 item 8, T11a, Q6b): the map's picture of a
   *  scene with fog set to "Does not see" for the table through the one
   *  access model (false: not done, said). Absent where nobody hides.
   *  `hidden`: whether the picture is "Does not see" for every player
   *  already (then the first stroke asks nothing); false when unknown.
   *  `changed`: told when the table's access may have changed (a hide, a
   *  release); returns its undo. */
  fogPicture?: {
    hide: (path: string) => Promise<boolean>;
    hidden?: (path: string) => Promise<boolean>;
    changed?: (then: () => void) => () => void;
    /** The picture "Sees" for the table. */
    show?: (path: string) => Promise<boolean>;
    /** Whether the board itself is shown to someone at the table. */
    boardShown?: () => Promise<boolean>;
  };
  /** Whether any player of the board's table sees it (null: not known, or no
   *  player yet), the access dialog that shows it to them, and word that the
   *  access may have changed (returns its undo). Absent where nobody sets it. */
  shownTo?: { anyone: () => Promise<boolean | null>; show: () => void; changed: (then: () => void) => () => void };
  /** A fogged map's tiles (ADR 0121 item 9, T11b): a table's on a server.
   *  A player's `map` and `tiles` (masked on the server); the game master's
   *  `state` and `put` (his device cuts and uploads). Each throws when the
   *  server refuses. Absent outside a table. */
  fogTiles?: {
    board: string;
    there: () => boolean;
    map: (scene: string) => Promise<FogMap>;
    tiles: (scene: string, at: FogTileAt[]) => Promise<FogTile[]>;
    state: (scene: string) => Promise<FogTilesState>;
    put: (scene: string, upload: FogUpload) => Promise<FogTilesState>;
    /** `run` when the server says the maps of this board stand otherwise:
     *  to the game master's window, a player lacks one; to a player's, one
     *  was made, or what she sees at the table changed. Returns its undo. */
    heard?: (run: () => void) => () => void;
  };
  /** A video map's poster (ADR 0121 item 9, "As built (a video map)"): the
   *  game master's window writes the still frame `bytes` (JPEG) beside the
   *  video, at `posterOf(video)`; true when it is there (made now, or
   *  already). Absent where nobody is served the scene as tiles. */
  videoPoster?: (video: string, bytes: Uint8Array) => Promise<boolean>;
  /** The paused scenes of the board (ADR 0121 item 20, T10): a table's on a
   *  server, or solo play's (answer B2, 2026-11-19: this app's own). `there`:
   *  the board is at one, or played solo; `can`: this person pauses (the game
   *  master; solo, the one who plays); `solo`: the pause is solo play's;
   *  `list` the paused scenes; `set` pause or go on (the scenes paused after
   *  it, null: not done, said); `heard` every change. */
  pause?: {
    there: () => boolean;
    can: () => boolean;
    solo?: () => boolean;
    list: () => Promise<string[]>;
    set: (scene: string, paused: boolean) => Promise<string[] | null>;
    heard: (run: (scenes: string[]) => void) => () => void;
  };
  /** Where everyone is at a table on a server, and the game master's call
   *  (ADR 0121 item 13). Absent outside one. */
  where?: BoardWhere;
  /** Token vision at a table on a server (ADR 0121 item 10, T12). `there`:
   *  the board is at one; `master`: the game master (reset, forget, the
   *  scope, a ghost removed — never a co-game-master); `runs`: who runs the
   *  table (the views). Each act answers null or false when refused or not
   *  reached (said by the caller). `drag` tells a player's live drag's place
   *  (the answer ignored). Absent outside a table. */
  sight?: {
    there: () => boolean;
    master: () => boolean;
    runs: () => boolean;
    reset: (scene: string) => Promise<number | null>;
    forget: (scene: string) => Promise<number | null>;
    scope: (scene: string, to: string) => Promise<boolean>;
    ghostRemove: (scene: string, token: string) => Promise<boolean>;
    view: (scene: string, token: string | null) => Promise<TableSight | null>;
    drag: (token: string, x: number, y: number, end: boolean) => void;
    /** The way of a token to a place tapped (item 5a), as the server finds
     *  it through what the token sees; null when it could not be asked. */
    route: (token: string, x: number, y: number) => Promise<SightRoute | null>;
  };
  /** Solo play (ADR 0121 item 10, "solo and local play", 2026-11-18): in a
   *  folder of this computer with no table, the host runs the same sight
   *  (`verso_core::board_solo`) and keeps the explored squares and ghosts
   *  outside the folder. `there`: this board is at no table and the window
   *  is not on a server's folder. `sight`: the party's view (`explore`,
   *  remembered), a token's view, or the party's outline; `elements` the
   *  scene's elements as the window holds them. Null when refused. */
  solo?: {
    there: () => boolean;
    sight: (scene: string, elements: string, token: string | null, explore: boolean) => Promise<SoloSight | null>;
    clear: (scene: string, clear: SoloClear) => Promise<number | null>;
    /** The way of a token to a place tapped, worked out by the app's host. */
    route: (elements: string, token: string, x: number, y: number) => Promise<SightRoute | null>;
  };
  /** A board of a server's folder that is no table, where token vision, the
   *  fog mode and the pause wait for one (`play/noTableHost.ts`): `there`
   *  while it is; `make` makes the folder a table, null for who may not. */
  noTable?: { there: () => boolean; make: () => (() => void) | null };
  /** A note's sticker drawn at `size`, for its pin; null for none. */
  sticker?: (path: string, size: number) => HTMLElement | null;
  /** The players of the board's table as its game master knows them, for
   *  who sees through a token (ADR 0121 item 10); none outside a table. */
  players?: () => { id: string; name: string }[];
  /** A table's secret pins (ADR 0110 item 14): to a player, the pins the
   *  game master revealed to them alone, drawn over the board (the server's
   *  answer, `table_pins`) and asked again when `heard` runs its callback; to
   *  the game master, `reveal` — to the whole table (`whole`, the board's own
   *  flag) or to chosen players (kept on the server). Absent outside a
   *  table. */
  pins?: {
    revealed: () => Promise<import("./model").CanvasNode[]>;
    heard: (run: () => void) => () => void;
    reveal?: (id: string, anchor: HTMLElement | null, whole: () => void) => void;
  };
};

/** A request to play a scene of a board (ADR 0121 item 13): the game
 *  master's call reaching a player, or his "go there". The board's play view
 *  takes it once, when it holds the scene (`focus`: "mine", the viewer's
 *  own token; an account, that player's token as this window knows it). */
export type PlayAt = {
  board: string;
  scene: string | null;
  focus: "mine" | { account: string } | null;
  rect: [number, number, number, number] | null;
  /** The game master called: the notice and its "Back". */
  called: boolean;
  back: { board: string; scene: string | null } | null;
  /** She has just come in (arrive.ts): `scene` is where the table plays, and
   *  the scene of this board that holds her own token comes before it. */
  arriving?: boolean;
  at: number;
};

/** What a board's play view asks of "Where everyone is" (ADR 0121 item 13). */
export type BoardWhere = {
  /** This window plays `scene` of the board (null: the board, no scene). */
  here: (scene: string | null) => void;
  /** The board's view went. */
  gone: () => void;
  /** The request for this board, if one waits; `take` puts it down. */
  peek: () => PlayAt | null;
  take: () => void;
  /** `run` when a request for this board comes; the way to stop. */
  heard: (run: () => void) => () => void;
  /** Opens a board's scene by the same way (the notice's "Back"). */
  request: (r: Omit<PlayAt, "at">) => void;
  /** Whether this window runs the table's play (the list and the calls). */
  runs: () => boolean;
  /** The players and where each is (null: not known yet). */
  people: () => import("../bindings").TablePlace[] | null;
  watch: (run: () => void) => () => void;
  /** A scene's name, as this window knows the board (null: not known). */
  sceneName: (board: string, scene: string) => string | null;
  /** The board's scenes as its view holds them, for the names in the lists. */
  learn: (scenes: readonly { id: string; name: string }[]) => void;
  /** Takes this window to a player's place. */
  go: (p: import("../bindings").TablePlace) => void;
  /** Calls players (`who`: accounts; null: every player) to `scene` of this
   *  board; the answer (null: refused or not reached, said). */
  summon: (scene: string, who: readonly string[] | null, rect: [number, number, number, number] | null) => Promise<import("../bindings").TableSummoned | null>;
  /** The players who edit the note (null: this window cannot know). */
  editors: (note: string) => string[] | null;
  /** The names of the players at the table who do not see the file — of
   *  `among` (accounts) only, when given (null: this window cannot know). */
  blind?: (file: string, among?: readonly string[] | null) => string[] | null;
  /** The board, as this window names it. */
  board: () => string;
};

/** A diagram drawn in a card. */
export type DataDiagramHandle = {
  /** The text again (the file changed); why no diagram can be drawn of it,
   *  if it cannot (the card then shows the text). */
  set: (text: string) => "tooBig" | "tooMany" | null;
  /** The keyboard goes into the diagram. */
  focus: () => void;
  destroy: () => void;
};

/** What a data card needs of the window (ADR 0106, ADR 0103). */
export type DataHost = {
  available: (path: string) => boolean;
  /** The size past which no diagram is drawn, in MB (for the reason said). */
  limitMb: number;
  diagram: (el: HTMLElement, path: string) => Promise<DataDiagramHandle | null>;
};

/** What a page card needs of the window (ADR 0056). */
export type BoardWeb = {
  /** Why the page may not load yet: its origin is not approved (`origin`),
   *  remote content is off (`remote`) or it is no web address (`invalid`);
   *  null when it may load. */
  gate: (url: string) => { why: "origin" | "remote"; origin: string } | { why: "invalid" } | null;
  /** The origin approved for good, the same list as the notes'. */
  approve: (origin: string) => Promise<boolean>;
  /** The warning to show before approving, if the site forbids framing
   *  (the host's one check, made on the click); null for none. */
  warn: (url: string) => Promise<string | null>;
  /** Whether the site allows being framed, once per origin. */
  frameable: (url: string) => Promise<boolean>;
  /** The sandboxed frame for `url`, titled `title`. */
  frame: (url: string, title: string) => HTMLIFrameElement;
  /** The words of the approval, those of the notes' gate. */
  words: { local: string; approve: string; approveAnyway: string };
  /** Whether a name is on the local network, for the stronger wording. */
  isLocal: (hostname: string) => boolean;
};

/** What the settings say of boards. */
export type BoardPrefs = {
  /** The stroke a new shape takes: clean lines or hand-drawn. */
  stroke: "clean" | "hand";
  /** The font of new text drawn on the board. */
  font: "hand" | "sans" | "mono";
  /** The grid, and snapping to it, when a board opens. */
  grid: boolean;
  /** A board opens with all of it in view, or where it was left. */
  open: "fit" | "last";
  /** What a double click on an empty spot creates: a Markdown text card, or Excalidraw's drawn text. */
  doubleClick: "card" | "drawn";
  /** When the grid aligner looks for the grid in a map's picture (decision
   *  A2 of 2026-11-19, optional): "auto" as it opens, "ask" only on
   *  *Detectar*; absent, the device's default (a computer "auto", a phone "ask"). */
  gridDetect?: "auto" | "ask" | undefined;
  /** The frames a second this device draws a scene's weather at (ADR 0121
   *  item 11, DECIDED 2026-11-21); absent, 30. */
  weatherFps?: number | undefined;
};

export type SavedView = { scrollX: number; scrollY: number; zoom: number };

/** A note being edited in its card. */
export type CardEditing = {
  /** Save now; true when nothing is left unsaved (false: a conflict waits). */
  flush: () => Promise<boolean>;
  /** The folder changed: meet the note on disk. */
  recheck: () => Promise<void>;
  /** The caret where the pointer is, and the keyboard in the editor. */
  focusAt: (x: number, y: number) => void;
  /** The caret at the heading or the block the card shows, brought to the
   *  top: the editor holds the whole note, and what lay under the pointer
   *  is elsewhere in it. */
  focusPart: (part: string) => void;
  /** Undo or redo in the editor, the keyboard in it. */
  run: (command: "undo" | "redo") => void;
  destroy: () => void;
  /** True when changes in the card editor are unsaved. */
  isDirty?: () => boolean;
  /** True when a conflict banner is active on the card editor. */
  isConflicted?: () => boolean;
  /** The note path being edited. */
  targetPath?: () => string;
};

export type BoardHandle = {
  /** Show a canvas's text; false when it is not JSON. */
  load: (text: string) => boolean;
  /** The folder changed: every card asks for its note again. */
  refresh: () => void;
  /** Go to the board's search (⌘F). */
  find: () => void;
  focus: () => void;
  /** Put a file of the folder on the board, at a point of the screen (the
   *  middle of the view without one). */
  addPath: (path: string, clientX?: number, clientY?: number) => void;
  /** Put a text card (Markdown) on the board, at a point of the screen. */
  addText: (text: string, clientX?: number, clientY?: number) => void;
  /** Save now what the board holds and has not saved: before its tab
   *  closes, the window quits or the folder changes. */
  flush: () => Promise<void>;
  /** The board's own verbs, for the phone's ⋯ sheet (board/phoneVerbs.ts). */
  verbs: () => BoardVerb[];
  destroy: () => void;
};

/** One of the board's verbs in the phone's ⋯ sheet: its name, its icon
 *  (a path of the board's 16-px icons, board/tools.tsx) and what it does;
 *  `pressed` for one that is on or off. */
export type BoardVerb = { id: string; label: string; icon: string; run: () => void; pressed?: boolean };
