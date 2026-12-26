# ADR 0113 — One access model for a table: a seat, per-path access, per-player rights

- Date: 2026-10-24
- Amended in part by [0121](0121-a-virtual-tabletop-layer-on-the-board.md) (Accepted 2026-11-15): section B (a
  `MoveToken` action), H (table players who only see a board follow it
  live; **built 2026-11-15**, step T2), K.6 (inside a scene a non-game-master writes only the position of
  their own tokens) and the review of S7, (1) (the wall oracle accepted).
  This text is amended when the step that builds each is merged.
  **Amended 2026-11-17 (0121 T9c):** item 3's "no co-master seat" and the
  seat table: the game master may mark a player a **co-game-master** at one
  table, a seat beside player (item 3's "Amended 2026-11-17", the seat table
  and "As built, T9c" below).
  **Amended 2026-11-17 (0121 T10):** section B gains the action
  **`MoveToken`** (a token's place, inside a scene, asked of the token's
  note: the note's *Edits*), its row in the table, and "As built, T10" below.
- Source: the maintainer's live test of a table on 2026-10-24 (his report is
  quoted in Context), the read-only audit made the same day at his request
  ([review 2026-10-24](../review/2026-10-24-permissions-audit.md), on
  `feat/rpg-tools` at `210dab16`), and his answers to that audit's proposal
  the same day, quoted under each item of the Decision. Written by Opus 5.5;
  to be read by the other model before it is built
  ([0032](0032-author-and-reviewer-roles.md)).
- Supersedes in part: [0110](0110-a-table-is-a-campaign-folder.md) items 4,
  5 and 12 as amended on 2026-10-23 (a note's audience, per-note edit grants,
  the journal as a released and granted note), its "Chosen in the code" (2)
  (editors are game masters), its "As built" sections on grants, the
  audience and who may send images; and
  [0107](0107-the-table-a-shared-roll-and-chat-log.md) item 3's amendment of
  2026-10-24 (the right to send images). Revises the reader's mark of
  [0076](0076-the-window-on-every-screen.md) item 11 (2026-10-23) inside a
  table. History is kept in those ADRs; each carries a dated line pointing
  here.
- Related: [0074](0074-accounts-and-access-on-the-server.md) (roles per
  folder, tokens), [0081](0081-sharing-between-people-on-one-universo.md)
  (shares, the highest covering grant),
  [0087](0087-secret-blocks-hidden-from-readers.md) (item 5: whoever edits
  sees the secret blocks), [0082](0082-live-co-editing-of-a-synced-folder.md)
  (item 12: a board's room merges by element),
  [0090](0090-maps-on-the-board.md) (secret pins),
  [0096](archive/0096-this-app-is-a-server.md) (a phone paired as reader or editor),
  [0105](0105-read-links-without-an-account.md) (read links),
  [0079](0079-sync-a-local-folder-with-a-server.md) (a synced folder),
  [0092](0092-the-phone-offline.md) (shared test vectors),
  [0026](0026-core-ui-contract-inviolable-rules.md) (the contract; rule 3,
  generated types), [0029](0029-guardrails-in-ci.md),
  [0035](0035-cross-cutting-requirements.md),
  [0067](0067-source-files-stay-small.md).
- Status in the briefing: not present.

## Context

**The live test.** On 2026-10-24 the maintainer ran a table as game master
with players on other devices. His report, verbatim:

> *"Cara, tá com fluxo péssimo. Você criou menus diferentes, um para liberar
> acesso e o outro para liberar edição. Um tá num canto, o outro tá no outro
> canto... Sem falar que eu não estou achando um lugar onde eu libero um
> board para edição... quando eu solto ele fala que você só lê esta pasta
> mesmo eu tendo permissão de edição na minha nota... Você precisa sentar,
> repensar todo esse fluxo de permissionamento... um macarrão de código de
> permissões, em vez de fazer um negócio inteiro, sólido, que faz sentido
> para o fluxo que a gente quer na aplicação."*

(The flow is terrible: two menus, one to release access and another to
release editing, each in a different corner; no place to release a board for
editing; dropping onto a note he may edit says "you only read this folder";
the permissions must be rethought as one solid whole instead of a tangle of
permission code.)

**What the audit found** ([review 2026-10-24](../review/2026-10-24-permissions-audit.md),
part 1, with `file:line` for every claim). "May I change this?" is answered
today by two dimensions mixed together — the folder role, which says at once
*what I see* and *whether I write*, and the table, which adds an audience and
an edit grant per note — and by about 115 places in the window reading seven
different sources (the capabilities, a sync flag kept three times, the
campaign status, the share list's success, the table join, the folder layer).
The contradictions:

- **C1** — "May Ana write in her sheet?" has four answers: the server's window
  command and room say yes, a device's sync says no unless the grant is the
  group's, the editor says yes, drag and drop, paste and the image menu say no
  (the "Você só lê esta pasta" of the report: a folder-level check runs before
  the drop asks about the note).
- **C2** — "Is Bia a game master?": owner and editors for the veil, the owner
  only for running the table, secret rolls and deleting rolls, owner or editor
  for images, and the status tells an editor `"none"`.
- **C3** — A board cannot be made editable for a player anywhere (menu, server
  command, write path, board room, board leaf); the only way, making the
  player an editor of the folder, silently makes them a co-game-master who sees
  every hidden note and secret block.
- **C4** — "Who sees" is a set, "who edits" is one player or the group.
- **C5** — The two lists change each other unsaid.
- **C6** — "Is this a player?" is decided by the credential: the owner's own
  phone paired as reader, or a read token, is a player of his own table.
- **C7** — A synced desktop reader can type but cannot drop.
- **C8** — "Owner" in the window is inferred from an error.
- **C9** — The phone's narrowing is written in four places.
- **C10** — The e2e harness is a fourth implementation of the rules.

The audit lists fourteen bugs (B1–B14) that follow from these; they are in the
review, each with its root cause and the step of this ADR that removes it.

**What was proposed.** The same review's proposal (now this ADR): one answer on
the server, `may(who, action, target)`; one "Access…" dialog; three things kept
apart — the **seat** (who the person is at a table), the **access of each file**
per player (does not see / sees / edits), and the **rights** per player at a
table (sending images, and whatever comes later) — under a **credential cap**
that can only take writing away, never change who the person is.

## Decision

Accepted on 2026-10-24: items 1–5 are the maintainer's answers to the
proposal, item 6 is the proposal's recommendation taken with his general
approval. Sections A–J below are the design that follows from them: the
proposal as he approved it, adjusted to his answers. The five points those
answers left to him were answered the same day (section K). Where the author had
to choose a detail no answer reaches, it is marked `[PROPOSED]`; what the code
chose where the maintainer was not asked is marked *chosen in the code*.

1. **One model, one dialog, any path.** `[DECIDED 2026-10-24]` The maintainer:
   *"Aprovo, mas deveria ser por qualquer arquivo (nota, board, etc) e pasta,
   a pasta sobrescrevendo o que tem dentro"* (I approve, but it should be for
   any file — note, board, etc. — and folder, the folder overriding what is
   inside). So:
   - The server answers every "may this person do this here?" with **one
     function**, `may(who, action, target)` (section A).
   - **One "Access…" dialog** — *Does not see | Sees | Edits* per player, and a
     *Whole table* row — opened from the title icon of **any** file, from
     **one** row of the tree's right-click, from a multiple selection, and from
     the Table window (section F).
   - Rights of a **person** are set only in the Table window; access to a
     **file** only in the dialog. The rule to keep in mind: *"arquivo → diálogo
     Acesso; pessoa → janela da Mesa"* (file → Access dialog; person → Table
     window).
   - Access applies to **any path inside a table**: notes, boards, bases,
     attachments and images, any other file, and **folders**.

2. **A folder's access, then exceptions.** `[DECIDED 2026-10-24]` The
   maintainer: *"Aplica e depois permite exceção"* (apply, then allow
   exceptions). Setting a folder's access **replaces** the access of everything
   inside it — files and subfolders, earlier exceptions included — and the
   dialog says, before applying, how many files change. Afterwards a single
   file (or subfolder) may be changed alone; it becomes an **exception**, listed
   in the folder's dialog with a way back, *↺ Follow the folder*. A new file
   takes the access of its folder: the nearest folder above it with an access
   set, else the table's default, **hidden** (0110 item 4, MC.2 = A, unchanged).

3. **A folder editor inside a table is a player.** `[DECIDED 2026-10-24]` The
   maintainer: *"Jogador que edita tudo"* (a player who edits everything). An
   account whose folder role (or share) is *editor*, inside a table, **stays a
   player**: it does not see hidden files nor others' secret rolls, and has no
   table controls. There is **no co-master seat**: the folder's owner is the
   only game master (two owners are two game masters, 0110 item 15). The
   proposal recommended a co-master seat (an editor seeing everything and
   running the rolls); that recommendation **was not taken**. What "edits
   everything" covers was answered the same day: **every file he sees** (K.1).
   **Amended 2026-11-17 (0121 T9c, the maintainer, decided 2026-11-16):**
   *a folder editor stays a player at a table*, as above — but the game
   master may now **mark a player a co-game-master of one table**, a seat
   beside player and never a consequence of a folder role (the first reading
   of 0121 item 22, "an editor of the folder", is withdrawn). Only the
   person marked sees what the game master sees at that table and runs its
   play; section A's seat table and "As built, T9c" say what exactly.

4. **Boards a player edits: a room by element.** `[DECIDED 2026-10-24]` The
   maintainer: *"Sala por elemento"* (a room by element). A player who edits a
   board joins its live room receiving **only the elements they see**; the
   server **refuses** any change to an element they do not see or that is
   locked, and **never accepts a whole-file write of a board from a player**
   (section H).

5. **Images: one right, the chat and the notes.** `[DECIDED 2026-10-24]` The
   maintainer: *"Sim, chat e notas"* (yes, chat and notes). One per-player
   right, **Images**, covers sending an image to the table's chat **and** putting
   a **new** image into a note or board the player edits (the server writes the
   file, as for the chat). Dragging an image **already in the folder** — from the
   chat, from the tree — into a note the player edits needs only **Edits**: it
   links the existing file, nothing is uploaded. Widened the same day to every
   kind of file and renamed **Send files** (K.4). **Amended 2026-10-28 (K.6):**
   a new image in a note or board needs only *Edits*; the chat's image right
   is *Images* again, apart from *Files*. **Amended 2026-10-28 (where the
   file goes):** the maintainer: *"A imagem que o jogador põe no board deve ir
   para a pasta de assets referente àquele board. Se o board está dentro de uma
   pasta, dentro daquela pasta vai ter uma pasta assets, onde vai ter a imagem
   que ele colou. Essa é a regra geral da aplicação, não deveria ser diferente
   aqui."* `[DECIDED 2026-10-28]` A new file a player puts into a note or board
   goes where the app puts any attachment of that file — the file's own folder,
   then the person's attachments subfolder (Settings, `assets` by default) — as
   the game master's own paste does; only the chat keeps the table's
   attachments place. The server checks the subfolder it is given (relative,
   no `..`, no hidden segment; `assets` otherwise) and a name taken by a file
   the player does not see gets the silent suffix (S1–S3 review).
   `[DECIDED 2026-10-29]` (the maintainer: *"a nota deveria receber o acesso
   de onde ele ta colocando uai"*, the image takes the access of where it is
   put): the new file takes, as its own set, the access of the file it was
   put into, so the players who see
   that board see its image and no one else — a folder's set over `assets/`
   would otherwise hide the image of a board that is an exception. A player's
   *Export to folder* of a board still goes to the table's attachments
   (the maintainer, 2026-10-28: *"sim"*).

6. **The game master's own read-only credential; exceptions downwards.**
   Taken as recommended, with the maintainer's general approval of the
   proposal (not an explicit answer of his):
   - The game master's own read-only credential — his phone paired as reader,
     a read token — **stays game master**: sees everything, a closed table does
     not shut him out; it only cannot write.
   - **Exceptions below the default** are allowed: *"toda a mesa vê, menos o
     Caio"* (the whole table sees, except Caio) is a *Whole table: Sees* row
     with Caio's row at *Does not see*, and a player who joins later sees.

### A. The model: `may(facts, who, action, target)`

A pure function in `verso-server` (a new `access::may`, no IO), fed a snapshot,
`AccessFacts`, that the server builds once per request.

```
may(facts, who, action, target) -> Allow | Deny(reason)

who    = { account, role: Owner | Editor | Reader | None   // folder or share, the highest covering grant (0081 item 14)
           cap: Write | Read                               // token, phone pairing, read link
           phone: bool }
target = { path, kind: Note | Board | Base | Attachment | OtherFile | Folder | Table }
action = See | Edit | Attach | Create | Move | Delete
       | Rename | Say | Roll | RollSecret | SeeSecretRolls | DeleteEntry | Clear | SendFile
       | ManageAccess | ManageTable | Share | Invite
       | Run | Pause | FogTiles                         // 0121 T9c: the play on a board; the game master's alone: pause, tiles
       | MoveToken                                      // 0121 T10: a token's place, asked of its note
```

**The seat** (`seat(who, table)`), derived from the role, never from the
credential (item 6):

| Role at the table's path | Seat |
|---|---|
| owner | **game master** |
| editor (of the folder, or of a share covering the table) | **player** who edits every file they see (item 3, K.1) |
| reader | **player** |
| a reader or an editor the game master **marked a co-game-master of this table** (2026-11-17, 0121 T9c) | **co-game-master** at that table only: a player in every other, and for the folder's role |
| the account `link:<id>` of a read link (0105) | **visitor** — a player with no name: only the *Whole table* rows |

Outside any table, the folder role of 0074 and 0081 holds as today; this ADR
changes nothing there.

**The level of a path for a player** (`level(path, account)` ∈
{`none`, `see`, `edit`}):

1. Take the nearest node with an access set: the path itself, else its folder,
   else each folder above it, up to the table's root.
2. At that node, the player's own row if there is one, else the node's *Whole
   table* row.
3. With no node set anywhere: the table's default, `none` (hidden, MC.2 = A).

A player whose role is *editor* edits wherever their level is at least `see`
(K.1): for them *Sees* in the dialog already means editing, and their row
says so (*edits all they see*). `[DECIDED 2026-10-31]` (the author's reading of K.1 with K.5, accepted; Status): a folder they see
counts as a folder they edit, so they create and rename inside it.

`[DECIDED 2026-10-31]` (the author's reading of item 2, accepted; Status): a node's access is **one whole
set** — a *Whole table* row and the per-player rows that differ from it. Changing
a file alone writes its whole set, so the file stops consulting its folder
entirely; *↺ Follow the folder* deletes the file's set. A node never mixes its
own rows with its folder's per player.

An **attachment** (any file that is not a note, board or base) follows K.3,
*chosen in the code* and decided 2026-10-31: an explicit access wins; with none, it keeps today's
derived rule — seen by a player when a file that player sees links or embeds
it, or when the table shows it (0110 "Chosen in the code" (5)).

### B. The rules (one table)

| Action | Outside a table | Game master | Player | Visitor (read link) |
|---|---|---|---|---|
| See a file or folder | role ≥ reader | yes | table open ∧ level ≥ see | table open ∧ *Whole table* ≥ see |
| See an attachment | role ≥ reader | yes | table open ∧ the attachment's level ≥ see (K.3) | same, by the *Whole table* rows |
| See secret blocks (0087) | role ≥ editor | yes | Edit(file) (0087 item 5; the dialog warns, F) | no |
| Edit (a note's text, a board's elements, a base's rows, a file's bytes) | role ≥ editor ∧ cap Write | cap Write | cap Write ∧ (level = edit, or role editor ∧ level ≥ see, K.1) | no |
| Attach (a **new** file into a file the person edits) | role ≥ editor ∧ cap Write | cap Write | image: Edit(target) ∧ cap Write; other: Edit(target) ∧ right *Files* ∧ cap Write (K.6) | no |
| Link something already seen (drag from the chat, the tree) | = Edit(target) | = Edit(target) | = Edit(target), no further right (item 5) | no |
| Create (inside a folder) | role ≥ editor ∧ cap Write | cap Write | Edit(folder) ∧ right *Creates notes* or *Creates boards* by kind ∧ cap Write (K.6); a new file takes the folder's access | no |
| Rename (same folder) | role ≥ editor ∧ cap Write | cap Write | Edit(file) ∧ cap Write (K.6) | no |
| Move (into or out of a folder) | role ≥ editor ∧ cap Write; out of a shared folder: **owner** ∧ cap Write (amended 2026-10-31, below) | cap Write | no (K.5) | no |
| Delete | **owner** ∧ cap Write (amended 2026-10-31, below; was role ≥ editor) | cap Write | no (K.5) | no |
| Say, Roll, RollSecret | — | yes | yes (table open) | no |
| See others' secret rolls | — | yes | no (an editor neither, item 3) | no |
| Delete an entry, clear the table | — | yes | only their own message or file | no |
| SendFile (chat) | — | cap Write | image: right *Images*; other: right *Files*; ∧ cap Write (K.6) | no |
| ManageAccess, ManageTable | — | cap Write ∧ not a phone (as built) | no | no |
| Move a token (its place only, inside a scene; asked of the token's **note**; amended 2026-11-17, 0121 T10) | = Edit(note) | cap Write | Edit(note) ∧ cap Write (a player who only sees the board included; the room then judges the walls, the scene's bounds and the pause) | no |
| Share, Invite | owner ∧ cap Write (Invite of a person with no account: the admin, 0081 item 4; *2026-11-14:* or, on a UniVerso, an owner the admin lets make folders, to read — [0117](0117-this-app-is-a-universo-server.md) D7 (e), `access::invites_new`) | owner | no | no |

**Amended 2026-10-31: outside a table, only the folder's owner deletes.**
`[DECIDED 2026-10-31, to be built]` Put to the maintainer as B8 of the list of
2026-10-31 — in a common shared folder, outside a table, whoever edits may
delete (the file goes to the trash), while at a table a player may not; a)
keep it, b) make them equal; the recommendation was a — he answered
otherwise: *"apenas o dono da pasta pode apagar"* (only the folder's owner
may delete). In a folder or share outside a table, **Delete** needs the
folder's **owner** role; an editor edits, creates, renames and moves, and
does not delete. Inside a table the rows above are unchanged. The two cases
his answer did not reach were put to him with the build, each with a
recommendation, and he answered *"Seguir sua recomendação"* (follow your
recommendation), 2026-10-31:

- `[DECIDED 2026-10-31]` **A deletion an editor's synced device sends**
  ([0079](0079-sync-a-local-folder-with-a-server.md)) is refused by the
  server, and the file comes back to that device: nothing is lost.
- `[DECIDED 2026-10-31]` **A move that takes a file out of a shared folder**
  counts as deleting it for that share, so only the folder's owner makes it.

The trash's own rules ([0080](0080-the-trash-with-expiry-and-restore.md)
item 7: any writer restores; "delete now" and emptying are the owner's) are
unchanged.

*As built (2026-10-31, B8).*

- **The one answer.** `access::may` (`rules.rs`) answers `Delete` outside a
  table with the owner alone (`Deny(NotMaster)` to an editor); `Move` stays
  an editor's there. The shared vectors (`app/ui/test/access-vectors.json`,
  regenerated) carry it, so the window's `accessCore.decide` and the harness
  agree: `delete` needs the owner (or a folder of this computer alone).
- **The doors.** `delete_note`, `delete_entry` and a device's `sync_delete`
  ask `may(Delete)`; an editor's refusal outside a table is worded
  `"only the folder's owner deletes here"` (`NO_DELETE_OWNER`). A move — a
  rename into another folder, each entry of `move_entries`, a device's
  `sync_rename` — that takes a path out of a shared folder (inside it, not
  the shared folder itself, whose share goes with it; to a place outside it)
  is asked as `may(Delete)` of that path as well (`Door::out_of_share`),
  refused as `"only the folder's owner moves files out of a shared folder"`
  (`NO_MOVE_OUT_OF_SHARE`). The folder's shared folders are read for a
  door only when the person may move and is not the owner; a failed read
  judges every move out of a folder as one out of a share (closed).
- **The bin.** Its door asks `may(Edit)` of the folder instead of
  `may(Delete)`: any writer still sees it and restores (item 7 of 0080,
  unchanged); purging, emptying and the days stay the owner's.
- **The window.** No delete is offered to such an editor: the tree's and the
  folder page's menus, the selection's menu and bar (the bar's *Move* now
  asks `move`, its bin `delete`), the palette's *Delete*; a key (Delete,
  ⌘⌫) says why in the notice and the status line (`errOwnerDeletes`, pt-BR
  and EN). The bin's entries (menu, palette, Settings) ask the new window
  action `trash`, the old rule. A move out of a share refused by the server
  is said as `errOwnerMovesOut`.
- **A synced device** (`sync/transfer.rs`). A deletion the memo does not
  allow (`delete: false` from `access_get` brief) for a file the device may
  put is not sent: the server's copy is downloaded back at once and the file
  is listed once as `owner_deletes`. The same when the server refuses a
  `sync_delete` with `NO_DELETE_OWNER` (a memo from before the rule). A
  `sync_rename` refused with `NO_MOVE_OUT_OF_SHARE` puts the file back where
  it was here (`owner_moves_out`). Neither is a conflict copy nor a retry.
- **Provisional, for the maintainer** (forced by the code, chosen to lose
  nothing, `PROPOSED`):
  1. `remove_folder_data` (a layout or bundle of `.verso/`, through the bin)
     was already asked as `Delete`: it is now the owner's too, outside a
     table. An editor still writes over one; renaming a layout (write the
     new, remove the old) leaves the old one and says why.
  2. **A contradiction with [0096](archive/0096-this-app-is-a-server.md) item 12**,
     not settled here: a phone paired to "This app is a server" is an
     *editor*, never an owner. On a folder served whole it sits as the
     owner's session (the game master's seat) and still deletes; on a folder
     served in part it is an editor of a share, and no longer deletes (nor
     moves out of a nested shared folder). Its owner deletes from the
     computer.
  3. The desktop window of a folder synced here offers delete as before (its
     files carry no server answer, section C "not done" (1)); the deletion
     then comes back on the next pass, said as `owner_deletes`.

The credential cap is one line: **every writing action needs `cap = Write`**. A
phone paired as reader, a read token and a read link are `cap = Read`; that is
the only place a phone is narrowed (C9 ends). The game master's closed-table and
hidden-file rows do not depend on the cap (item 6).

**What collapses into what:**

| Today | Becomes |
|---|---|
| `campaign_notes.released` + `campaign_audience` + `grant_kind`/`grant_account` | one table of rows per **path**: `campaign_access (folder, path, account NULL = whole table, level)`, where `path` may be a folder |
| "Liberar para…" + "Editável por" + "Alterar quem vê…" + "Liberar/Ocultar tudo daqui" | one **Access…** dialog |
| a grant to one player or the group | Edit for any set of players |
| a board that cannot be edited | a board like any file (item 4, H) |
| `campaign_images` | `campaign_rights (folder, root, account, right)` with `right = 'files'` (*Send files*, K.4) |
| `granted_write`, `group_put`, `may_send_images`, `acting`, `game_master`, the repeated `role.writes() && token_writes` | calls to `may` |
| the window's `viewer` owner/player/none + `mayShare` + `can("write")` + three synced-reader flags | `FolderAccess` + `FileAccess` (C) |
| `campaign_notes.secret_name` | a column of `campaign_files (folder, path, secret_name)` |

The `Veil` (public, union, per account) of 0110 "As built (a note's audience)"
stays inside the server, computed from the new rows; every read path it covers
keeps its test.

### C. The contract — the window never re-derives

Types generated from Rust (0026 rule 3):

- `FileAccess { level: "none" | "see" | "edit", attach: bool, why: AccessWhy }`
  comes with **every read answer** (`read_note`, `read_text`, `read_board`,
  `board_preview`, a file's metadata) and on each entry of
  `list_notes`/`list_entries`, so the tree and every drop target know it.
  `attach` is `may(Attach)`. `AccessWhy` says where the level comes from (game
  master, the file's own set, a folder's, the table's default, the credential)
  so the window can word it, never so it can recompute it.
- `FolderAccess { seat: "master" | "player" | "visitor" | "none", role, cap }` in
  the capabilities: the one source of "who am I here" (C8 ends).
- The event `access-changed { paths }`, made per player as today's
  `campaign-changed` is (a player is told only what it gained or lost). It
  replaces `campaign-changed`, `verso:role` and the use of `verso:sync-state`
  for permissions.
- Commands:
  - `access_get(paths)` — for the game master, per path: the whole-table row,
    each player's level and where it comes from; for a folder, also how many
    files are under it and its exceptions (the files and subfolders with a set
    of their own). For a player: only who sees, as `campaign_access` does today.
  - `access_set(paths, set | "follow", options)` — writes a whole set (A) on
    each path; on a folder it replaces everything inside and answers how many
    files changed; `"follow"` deletes the set (*↺ Follow the folder*); `options`
    carries the secret name (0110 item 7).
  - `table_rights_set(root, accounts, right, on)` — today `right` is only
    `files` (*Send files*, K.4); `TableJoin.files` says it at the join.
- **The rule for the window:** it shows, enables and guards from `FileAccess`
  and `FolderAccess` only, and asks again on `access-changed`; it never derives
  a permission from a role, a flag or an error. The server decides every write
  regardless of what the window showed.

In the window, one module `app/ui/src/access.ts` (`may(path, action)`, `seat()`)
feeds every guard: the editor's and the board's read-only state, each drop by
its target, paste, the image menu, a base's properties, the tree's menus, the
folder's lock and the reader's notice.

### D. Drag and drop

| Dragged | Onto | Rule | Today |
|---|---|---|---|
| A roll from the log | a file I edit | `may(Edit, target)` → the roll block is inserted | refused (B1) |
| An image from the chat | a file I edit | `may(Edit, target)` → `![[<root>/<place>/mesa-…]]`, **the file that exists**; nothing is uploaded | refused (B2) |
| A file from the computer, or a pasted screenshot | a file I edit | `may(Attach, target)` → the server writes it into the **table's** attachments place, with K.4's checks | refused (B3) |
| A tree row | a pane | always opens | refused for a reader (B8) |
| A tree row | a file I edit | a link or a card, if I see the file | refused |
| A tree row | a folder | `may(Move)` | as today |

The chat's thumbnail becomes an `armDrag` source of kind `file` carrying the
image's path, as the tree's rows are, instead of a native `<img>`.

### E. Defaults

- A new note, board, base, attachment or other file in a table: its folder's
  access, else **hidden** (item 2; MC.2 = A).
- A new player: every file's *Whole table* row applies to them; *Send files* **off**
  (as built).
- "Release to the table" is simply *Whole table: Sees*.

### F. The screens

**One dialog, four doors:** (1) the people icon in the title row of **any** file
(a click opens it; hover keeps showing the read-only summary); (2) **one** row
of the tree's right-click, *Access… · Ana edits · 2 see*, with no submenus — on
a file and on a folder; (3) a multiple selection, *Access for 5 files…*; (4) in
the Table window, a player's *Sees*/*Edits* count opens that player's list, with
the same control per file.

Desktop, a popover anchored on the icon, about 340 px:

```
┌ Access · Ana's sheet ──────────────────────────────── × ┐
│ Table: Ruins of Valdor                                   │
│                                                          │
│ Whole table   ( Does not see | ▣ Sees | Edits )          │
│ ──────────────────────────────────────────────────────── │
│ (A) Ana  ●    ( Does not see |  Sees  | ▣ Edits ) her own │
│ (B) Bruno     ( Does not see | ▣ Sees | Edits )  = table  │
│ (C) Caio      ( Does not see | ▣ Sees | Edits )  = table  │
│                                                          │
│ ⚠ This note has 2 secret blocks: whoever edits sees them.│
│ Follows the folder "Sheets" — ↺ Follow the folder        │
│ ▸ More options                                           │
│     [ ] Secret name — links to it show as ▒▒▒▒           │
│                                                          │
│ You, the game master, always see and edit.     Saved ✓   │
└──────────────────────────────────────────────────────────┘
```

- A segmented control per row (`role=radiogroup`; arrow keys change it): saves
  at once and answers beside itself (*Saved ✓* or the error in red), as the
  *Table open* switch does.
- *Whole table* is the default of the file: it changes the rows that read
  *= table* and holds for whoever joins later. A row that differs reads *their
  own* with a *↺* that returns it to the whole table's value (item 6).
- The line *Follows the folder "Sheets"* shows while the file has no set of its
  own; once changed alone it reads *Own access (exception of "Sheets")* with
  *↺ Follow the folder*.
- Choosing *Edits* on a file with secret blocks shows the warning before it
  saves (0087 item 5).
- On a **board**: the same, and when it has cards of files that player does not
  see, a line *Ana will see 3 locked cards* (H).

The folder's dialog — the same control, applied with a button because it
replaces what is inside (item 2):

```
┌ Access · folder "Places" ──────────────────────────── × ┐
│ Table: Ruins of Valdor                                   │
│                                                          │
│ Whole table   ( Does not see | ▣ Sees | Edits )          │
│ ──────────────────────────────────────────────────────── │
│ (A) Ana       ( Does not see | ▣ Sees | Edits )  = table  │
│ (B) Bruno     ( Does not see | ▣ Sees | Edits )  = table  │
│ (C) Caio      ( ▣ Does not see | Sees | Edits ) his own ↺ │
│                                                          │
│ Applying changes the access of 14 files,                 │
│ 2 exceptions included.                     [ Apply ]     │
│ ──────────────────────────────────────────────────────── │
│ Exceptions (2) — files with their own access             │
│   Crypt.md           Ana edits · 2 see  ↺ Follow the folder │
│   crypt-map.png      nobody sees        ↺ Follow the folder │
└──────────────────────────────────────────────────────────┘
```

A file moved into the folder from elsewhere keeps its own access (K.2) and is
listed among the exceptions with its *↺*, like a file changed alone.

Phone, a bottom sheet at 390 px, 44 px targets, the close button focused on
opening (as today's sheet):

```
┌───────────────────────────────┐
│ ▔▔▔                           │
│ Access · Ana's sheet      ✕   │
│ Table: Ruins of Valdor        │
│                               │
│ Whole table                   │
│ [ Not ][ ▣ Sees ][ Edits ]    │
│ ───────────────────────────── │
│ Ana ●               her own   │
│ [ Not ][  Sees  ][▣ Edits ]   │
│ Bruno               = table   │
│ [ Not ][ ▣ Sees ][ Edits ]    │
│ Caio                = table   │
│ [ Not ][ ▣ Sees ][ Edits ]    │
│                               │
│ ⚠ 2 secret blocks: whoever    │
│   edits sees them.            │
│ ↺ Follow the folder           │
│ ▸ More options                │
└───────────────────────────────┘
```

What a player sees — never the controls:

```
 Ana's sheet                          [✎ You edit]
 Lighthouse diary                     [👁 You read]
```

- In the title row a chip *You edit* or *You read*; hover or a tap shows who
  else sees ("You, Bruno and the game master"), as today.
- In the tree a small pencil on the files they edit; nothing on the ones they
  only read. In a folder they edit, *New note* and *Rename* are offered; never
  *Delete* nor a move (K.5).
- Inside a table the folder's lock is **not** shown to a player (they edit some
  files; the lock would lie); it stays for a reader outside a table (0076 item
  11).
- Trying to write where they only read: *You only read **this note**. The game
  master gives editing.* — near the attempt, as today.

The Table window — the rights per person:

```
 PLAYERS  3                                  Send files: [■ everyone]
 ┌───────────┬──────┬────────┬──────────────┐
 │ Player    │ Sees │ Edits  │ Send files   │
 ├───────────┼──────┼────────┼──────────────┤
 │ (A) Ana ● │  7 ▸ │  2 ▸   │ [■■□] Saved  │
 │ (B) Bruno │  5 ▸ │  1 ▸   │ [□□■]        │
 └───────────┴──────┴────────┴──────────────┘
 ▸ opens that player's list of files, each with
   ( Does not see | Sees | Edits ) — the dialog's own control.
```

*Send files* covers the chat **and** a new file in a file the player edits
(item 5, K.4). Rights live here; access to files lives in the dialog.

### G. The secret name

Stays (0110 item 7), as an option of the dialog (*More options*), kept in
`campaign_files`.

### H. A board a player edits (item 4)

Today's reason to refuse (`campaign_cmds.rs:487-488`) is real: a player is
served the board **projected** — cards of hidden files as locked text cards,
secret pins absent — and a whole-file write from them would write the
projection over the board. So:

- A player who **edits** a board joins the board's **room**, which already merges
  by element (0082 item 12), and receives **only the elements they see**: a card
  of a file they do not see as a locked marker with the **same id**, secret pins
  (0090) absent.
- The server **refuses** an update that touches an id the player does not see,
  a locked marker, or a secret pin, and **never** accepts a whole-file write of a
  board from a player (`write_text`, `sync_put` of a `.canvas`).
- New elements, and changes to elements they see, are accepted. A text element
  of the board follows 0087 item 5 as a note does: whoever edits sees its
  secret blocks, and the dialog warns.
- A player who only **sees** a board is served the projection, as today. *Amended by [0121](0121-a-virtual-tabletop-layer-on-the-board.md) step T2 (built 2026-11-15): that projection is also served live — such a player joins a read-only shadow of the board's room, made by the same function as this section's, with a text card's secret blocks left out (they only read it) and every edit refused (`collab_players.rs`, `collab_players_read.rs`).*
- Tests: a property "no hidden id or text reaches a player" and "an update to
  an id not seen is refused", in the manner of 0087's.

### I. Migration (nothing lost)

Schema 20, in one transaction:

- `released = 1` → `(path, NULL, 'see')`;
- each `campaign_audience (path, a)` → `(path, a, 'see')`;
- `grant_kind = 'group'` → `(path, NULL, 'edit')` (over the `see`);
- `grant_kind = 'player', a` → `(path, a, 'edit')`;
- `secret_name` → `campaign_files`;
- `campaign_images` → `campaign_rights (…, 'files')`.

No folder gets a set (today's "release everything here" wrote rows per note),
so after the migration every row is a file's own and the inheritance of item 2
changes nothing. The old tables stay one version, read-only (going back is
possible), and go in the next. An **equivalence test** is required: for
generated old states, today's `Veil` and the new `may(See | Edit)` give the same
answer for every player and every path — so the per-player sync logs
(`campaign_epoch`, `_viewer`, `_skip`, `_lost`, `_gone`) do not move and no
device gets a forced deletion at the upgrade. The differences decided here
are outside that test and tested on their own: an editor of the folder inside a
table becomes a player who edits what they see (item 3, K.1), and the game
master's read-only credential stays game master (item 6).

### J. The rebuild, step by step

| Step | What | Tests | Deletes |
|---|---|---|---|
| S0 | This ADR | — | — |
| S1 | `access::may` pure + `AccessFacts` | the **exhaustive table test** below; it writes `access-vectors.json` | — |
| S2 | Schema 20 + migration | old × new equivalence (I) | — |
| S3 | Every door of the server calls `may`: `folder_command` (`rpc.rs:906-915`), `rpc_collab` (`:64-72`), `sync_put` (`sync.rs:619-626`), `table_send_image`/`may_send_images`, `game_master`, the masking of secret rolls, deleting and clearing, `campaign_status`; a player's create and rename in a folder they edit (K.5); a move or rename carrying the file's set (K.2) | today's `tests_campaign*`, `tests_audience*`, `tests_table*` pass with unchanged expectations except the decided changes | `granted_write`, `group_put`, `acting`, the seat branch of `campaign::player`/`guard` |
| S4 | Contract: `FileAccess`, `FolderAccess`, `access-changed`, `access_get`, `access_set`, `table_rights_set`; folders and every kind of file | bindings checked; the harness answers from the vectors | `campaign_audience`, `campaign_grant`, `campaign_release*`, `campaign_secret_name`, `campaign_permission` (once the window has moved) |
| S5 | The window's `access.ts`; the ~115 places of the review's 1.1; drop by target; the chat's thumbnail as `armDrag`; `attachImage` through the server | `test/access.test.mjs` over the vectors; e2e | `canChange`, `readsSynced`, both `syncedReader`, `mayEditGranted`, `readable` (`files.ts`), the inference in `mayShare` |
| S6 | The **Access…** dialog (desktop and sheet) for any file, the folder's dialog with its exceptions (moved files included, K.2), one menu row, the multiple selection, the indicator on every file, the Table window's players re-wired | e2e at 1500, 820 and 390 px; screen reader | `audienceItems`, the "Editável por" submenu, "Alterar quem vê…", `campaignSelectionItems`, "Liberar/Ocultar tudo daqui" |
| S7 | The board a player edits (H) | the two properties | the refusals of `campaign_cmds.rs:489` and `collab.rs:444` for whoever edits |
| S8 | The synced desktop: the host asks `access_get` over the sync's link and keeps the last answer (offline the last one holds); `sync_put` by `may(Edit)` (closes B9); a player's board is never uploaded whole (H) | `tests_live_table.rs`, `tests_sync.rs` | — |
| S9 | The live test's scenarios as the server's e2e: Ana in the browser drops a roll on her sheet; drags the map from the chat onto her sheet; edits the group's board; Bruno does not; the game master gives *Edits* to Ana and Bruno together; a folder set, then an exception, then *↺*; Ana makes and renames a note in a folder she edits and cannot delete it; a file moved by the game master keeps its access; a PDF sent with *Send files* | `e2e-server/access.spec.mjs` | — |
| S10 | The tutorial (note 32 "Rodando uma Mesa", a card on the tour) and both CHANGELOGs | the walkthrough | — |

**The exhaustive table test** (S1): role {owner, editor, reader, none} ×
credential {write, read, phone as reader, phone as editor, read link} × table
{none, open, closed} × where the level comes from {nothing, the file's set, a
folder's set, an exception under a folder's set, a per-player row below the
whole table's, a file moved in with its own set} × level {none, see, edit} ×
kind {note, board, base, attachment, other file, folder} × right *Send files*
{off, on} × every action → the expected
answer, written by hand as a table in the test. It writes the shared vectors,
`app/ui/test/access-vectors.json` (as `sync-vectors.json` serves
[0092](0092-the-phone-offline.md)); the window's test and the harness read the
same vectors, so the harness stops being a fourth implementation (C10). A
guardrail of the feature, seen failing before the merge
([0029](0029-guardrails-in-ci.md)).

### K. Answered the same day

The points the first answers left open went back to the maintainer on
2026-10-24; four were answered, one (K.3) was not asked and is the code's
choice.

1. **What "edits everything" covers for a folder editor inside a table.**
   `[DECIDED 2026-10-24]` The maintainer: *"Tudo o que ele vê"* (everything he
   sees). A folder-role (or share) editor inside a table stays a player — does
   not see hidden files nor others' secret rolls, has no table controls — but
   **edits every file they see**, with no per-file *Edits* needed. By 0087 item
   5 they therefore see the secret blocks of every file they see; the share
   dialog says so when the path holds a table.
2. **A file moved or renamed into another folder.** `[DECIDED 2026-10-24]` The
   maintainer: *"Leva o próprio acesso"* (it takes its own access along). A
   moved or renamed file keeps its own set and becomes an **exception** in the
   new folder, listed in that folder's dialog with *↺ Follow the folder*.
   `[DECIDED 2026-10-31]` (the author's reading, accepted): a file that had no set of its own takes
   along the access it had — its old folder's, written as its own set — so a
   move never changes who sees it; a moved folder carries its set the same way,
   and the files that followed it keep following it. A rename inside the same
   folder changes nothing.
   `[DECIDED 2026-11-05]` **Outside Verso** (the audit of 2026-11-05; the
   maintainer: *"pode seguir as recomendações"*): a file renamed or deleted
   on the server's disk, by hand or by a program, found by the watcher or the
   walk (`crates/verso-server/src/campaign_outside.rs`). A rename the server
   is sure of — one file gone, one new of the same bytes — carries the
   file's access as a move does; a new file it cannot pair for sure, where a
   file gone with it (or gone outside in the last ten minutes) was kept from
   some players by a set of its own, is born hidden; a file deleted takes the
   set it had of its own with it. A file the folder's log does not keep yet
   is hidden from a player until a reconciliation has judged it. A file
   written through Verso carried its access in its own session and is not
   touched by these rules.
   `[DECIDED 2026-11-06]` **A copy outside Verso takes the original's
   access.** The maintainer: *"Cópia herda do original"* (a copy inherits
   from the original). A new file found on the server's disk, not written
   through Verso, with the bytes of a file still in a table, is a copy: it
   takes the original's set of its own — who sees it and who edits it —
   wherever it is put (born hidden only when the original is hidden). An
   original with no set of its own leaves the copy following its folder,
   as every new file does, unless the original's folder (or its table,
   closed) keeps it from more players than the copy's folder would: then
   the copy is given what the original has. The middle of a rename (both
   names there at once, as Windows renames) is such a copy, so the renamed
   file keeps its access once the old name goes. *Chosen in the code:* of
   several originals of different access, the copy takes the narrowest —
   each player, and the whole table, at the lowest level any of them gives
   (`copy_of`). This revises the 2026-11-05 rule above, where a new file of
   the bytes of a file still there was born hidden.
   *As built 2026-12-25:* **the same two rules for a file that a device or a
   window sends, or that is made by hand on the server's disk.** Found by the
   rehearsal of the jump from 0.9.0-beta.4: a hidden note renamed (or moved)
   and edited on the game master's computer before a pass reaches the server
   as a deletion and a new file
   ([0079](0079-sync-a-local-folder-with-a-server.md) item 10), and the new
   one followed its folder: the players read it. So did a conflict's copy of a
   hidden file, one deleted on the server that an edit made away from it
   brought back, and a *Duplicate* of a hidden note.

   **The rule: a new file says which files were touched on its device since
   both sides last agreed — edited, renamed, deleted or brought back — and if
   any of them is hidden from someone, or cannot be found, the new one is born
   with the narrowest access of them all.** Nothing is guessed. Six reviews of
   a rule that told the hidden file by its name, its kind or its words each
   found an order of ordinary actions that passed it by. **In doubt, hidden:**
   a note hidden by mistake is shown with one click, a secret told is told.

   `[DECIDED 2026-12-25]` (the maintainer) **At a table that hides anything,
   new words from the game master's device are born hidden, whatever the device
   says.** The shuffled orders kept finding, one by one, an order in which the
   rule above did not see what a new file was. So a file of words — a note, a
   board, a data file, a drawing in text — that a synced folder sends as new,
   or that a device moves into the table from a place of no table, waits with
   the padlock for the game master to show it, and so does a new folder it
   makes there; also when the device was never away
   (`Look::words_brought`, `campaign_came::brought`). A table hides something
   when any of its files, another table of the same folder, or an entry of the
   bin is kept from someone. It is not for:
   - **an edit** of a file already there, or its renaming alone: open, it stays
     open. Renamed *and* edited in one pass it crosses as a new file, and waits;
   - what is made **in a window** on the server, a browser's or the app's;
   - **a picture, a sound, a PDF**: told by their bytes and by what was touched
     on their pass, as below, so that a map dropped on the board from the app is
     seen at once;
   - **a player's device**, for nobody but the game master could show what it
     makes (iii);
   - **what is done by hand on the server's disk**, and a new file **outside
     every table**: the rules below are all there is.

   The rest of this item is what tells a hidden file's access *of its own*, a
   picture's, a file's made in a window, and what may leave a table.

   What is known for sure counts by itself, whatever was touched:
   - **what the device says the file is** (`of`,
     `verso_core::sync::came_of`; the others touched go in `like`): each file
     by its path **and the bytes it had**, kept in the sync's state until the
     new one has crossed, which may be passes later (a name the server
     refuses, no room, a link cut). Past 1,000 touched files, or in a folder
     just linked with files already in it, it says only that it cannot name
     them: then the new file is hidden when the table hides anything;
   - **the file its own name says it was made from**: a conflict's copy, a
     past version put beside its note, an entry restored beside another, in
     either language, so one sent by an older app is covered as well; and what
     a window makes of a file (the board of a drawing, the notes of a PDF);
   - **the file the bin keeps of that very path**, alone or in a folder
     deleted whole; and one renamed away from this very name, when the new one
     reads like it (*Save again* in a window that missed the rename);
   - **the file a duplicate is of**, by the name it gets, its own or that of a
     folder above it, or by its bytes;
   - **the file whose past it is**: a version restored, or copied as a new
     note, from the history, of a file that is gone too;
   - **the file that had its very bytes once**, written over since, by the
     folder's log (`Look::had_once`, `campaign_came::kept_once`): an old copy
     of a hidden note brought back from a backup; or a secret whose name an
     open note took, put on the desktop before the pass and back after it. Not
     counted while a file that everybody at the table reads has those bytes:
     they are no secret. While only one that its folder hides has them (iv),
     the ones hidden by their folder do not count, nor does a window's new
     note.

   Which file a name was is told by the bytes, in the folder's log
   (`changes`, asked by path since schema 35 and by bytes since 36), followed
   through its renames to where it is now or to the bin. Where the log does
   not know the bytes, every file that had the name counts; where it does, and
   that file is nowhere now, it is one nobody knows. So is one the bin keeps of
   a table that has another name since, or was taken off: what it kept no longer
   says who saw it.

   **A file put over another one's name** — a hidden note renamed to an open
   one's, two names swapped, away from the server — is an edit to the sync.
   Where its bytes are those of a file that is no longer as it was, or of one
   that waits to cross, the device names it; the server finds by itself the
   one whose bytes they are. The one in place takes the narrower access, and
   the players who saw the name are told it went (`campaign_came::put_over`,
   `access_cmds::narrowed`). Where both sides had changed the name, the device
   does **not** merge the two (`verso_core::sync::is_another`): they stay
   apart, as a conflict. A note made on both sides from one template is still
   joined, when it holds the whole template.

   **By hand on the server's disk** the same: any new file is hidden when a
   hidden one was changed, renamed or taken away in the same step of the
   watcher or in the ten minutes before (`campaign_outside.rs`). One found and
   hidden so is given its folder's access back only when it was made through
   Verso, with those bytes. Whoever may not see a file any more leaves its
   live room before the room hears the new text.

   **A hidden folder renamed on a device, or by hand,** crosses as its files:
   the new folder is given the access of the one they left
   (`campaign_folders.rs`), and so are the new ones above it, the lowest of them
   all when they left several,
   unless it had files before, more than ten minutes ago, and one of them
   follows it. An open note put in it meanwhile stays open, by itself. A
   folder somebody gave an access keeps it. **The old name stays hidden**,
   however the folder went, in a window too (`campaign_left.rs`): what a
   computer that was away sends there is hidden with it.

   **The table's own folder** renamed on a device or by hand takes the table
   along, with its shares and links, as a rename in a window does: left at the
   old name, every file of it was in no table, and read by whoever reads the
   server's folder. What a device sends to the old name of a table a window
   renamed or deleted is refused, and stays on the device.

   **A hidden file does not leave its table** to where someone it is kept from
   would read it: outside a table nothing is hidden. A window's move is
   refused, and so is a device's, which keeps the file and says why (*show it
   first, or leave it at the table*). To a place only the owner reads, it goes,
   and **what it had waits with it**: moved back it is hidden, and so is a new
   file that may be it, renamed and written in, or a copy. One written in on
   its way out is given an access that hides it from everyone, for when it
   comes back (`campaign_came::Out::Unread`, `Veil::set_aside`); outside, that
   is nothing to anybody. Whoever is given that folder later reads it there.

   **A new file outside the tables** can only be taken or refused: nothing
   hides it there. Refusing every one of a pass that touched a hidden note
   would hold back what has nothing to do with it, so it is refused when it is,
   or may be, what a table hides:
   - what counts for sure (above) names a hidden file, or one the server finds
     nowhere;
   - of the files touched on its pass, one that is hidden has **its name**, or
     **reads like it**, or cannot be read to be compared (a picture) and is not
     seen to be at its place still;
   - its **folder is new to both sides** — it may be a hidden folder taken out
     of the table, and this written in it since — and a hidden file was touched
     on its pass that is not at its place still, as it was or reading alike;
   - the device can name nothing (a folder just linked with files already in
     it: a second computer given a copy), and the tables hide anything.

   A file refused stays refused **by every name and every text it had while it
   waited** on the device: renamed, written in, copied, or put over another
   file, it does not go out as a new one; put into the table, it is hidden
   there by the same. **Taken out of the folder** — to the Trash, to the
   desktop — for however many passes, it is what it was when it comes back
   under its name, in any folder, or with its bytes (the device remembers the
   last thousand that went so). One made in a folder where a refused one waited
   stays refused after that one has gone back to its table. It stays on that
   computer, listed
   with its reason (`kept_at_table`), and nothing of it is lost. Put in the
   table's folder it goes, hidden; shown there to every player, a window takes
   it out.

   **The past of a file that is gone** is told to a player who edits its
   folder only if they saw it (`campaign_came::past_told`). A file a player
   makes there begins a past of its own, unless the one that went was one they
   saw to the end (`begins_anew`).

   Chosen in the code by the AI, the maintainer's to change:
   (i) **a new picture of a pass, or a new file of ten minutes by hand, in
   which a hidden one was touched waits hidden**, and so does a new file at
   the very name of a hidden one still in the bin, for the game master to
   show; what comes after follows its folder. So does **a new
   folder that receives a note taken out of a hidden one**: it cannot be told
   from the hidden folder renamed;
   (ii) a file named by the device, or by a name Verso gives a conflict's or a
   version's copy, that the server finds nowhere hides the new one; a
   duplicate's name, a restored entry's or the bin's, that may be anyone's,
   counts only when the file is known;
   (iii) for a file a **player** makes, only the files that player sees count:
   the others are as unknown, so that no answer tells there is a hidden one.
   The player keeps what the folder gives them of their own file. A
   **co-game-master** sees the table whole: every file of it counts;
   (iv) an original hidden only by its folder does not count by its bytes
   under another name — every note made from a template kept in a hidden
   folder would be hidden —, and a file with no word in it, or none but its
   own title, is a copy of nothing;
   (v) an attachment no set covers is seen through the notes that show it
   (item 3), and is given a set of its own only when that hides it from
   someone;
   (vi) **a picture sent to the table's chat is sent to be seen**, whatever
   file has its bytes;
   (vii) a file that takes a hidden one's own access keeps it as **its own**,
   even in a folder that hides it too, for when the folder is shown;
   (viii) a hidden file taken out of its table is refused, not shown nor
   hidden: outside a table there is nothing to hide it with;
   (ix) **in doubt outside a table, refused**: a new file that may be a hidden
   one waits on the device although it may be nobody's secret. A picture is
   compared by nothing: one made or changed outside on the pass in which a
   hidden picture was moved, deleted or changed waits;
   (x) **an app that names nothing at all** — not even that it touched nothing,
   which every app since this round says — makes its new pictures and sounds too
   hidden while the table hides anything: it cannot tell which they are. What it
   edits stays as open as it was, and a player's app is left as it was: nobody
   but the game master could show what it makes.

   What stays:
   - an app of before (0.9.0-beta.4) names no file: (x) hides what it makes at
     a table; outside one, its renamed and edited file goes out until the app is
     updated, and so does a player's own at a table, to the other players;
   - **a secret the server never had**: written away from it in an open note,
     or in one put in a hidden folder and taken out of it again before the
     pass;
   - a hidden note put over an open one's name *and* edited before the pass is
     an edit of the open one, to every side;
   - a copy of a hidden note that stays as it is, given a name of its own and
     written in: it is how a players' version is made, and is a new note;
   - a **picture** whose deletion had crossed in an earlier pass, brought back
     later under another name *and* changed; and one the bin no longer has,
     brought back at all: it is a new file, as open as its folder;
   - a browser's offline copy does not say when it first saw a file: one made
     there in the folder of a table a window has renamed since is refused only
     while no folder has that name;
   - a table renamed or deleted by a server of before (0.9.0-beta.4) left no
     mark of its old name: what a computer away since then sends there goes to
     an ordinary folder;
   - a hidden note taken out of its table away from the server **into a folder
     that was there before**, renamed *and* rewritten past recognition; and, by
     hand, any hidden file taken out of its table, or the table's files moved
     up into the folder's root;
   - a hidden file a folder alone hides, copied out of the table under another
     name with other words in it (iv); and what is written outside the tables
     in a window, which reads what the server has: a text pasted there is
     somebody's own act;
   - a hidden scene or a `[!secret]` block **inside an open file** that is
     moved out of its table: the file goes, whole;
   - by hand, the new name of a hidden note found, edited, in a step before
     the old one goes; and a file put over another, read directly in the
     moments before the watcher's step (a live room never hears it);
   - a hidden folder renamed away from the server with an open note put in it,
     when the pass is cut between the two for more than ten minutes: its files
     stay hidden, and what a window makes there later is open;
   - a board made from a hidden data file, whose name the person chooses, and
     a token's picture or a video's still made from a hidden file.

   **What a file kept goes with it through a place of no table**, where nothing
   is hidden and only its owner reads, however it comes back (found by the
   shuffled orders, 2026-12-25; *chosen in the code*, the maintainer's to
   change):
   - a file taken out of a table **closed to its players** is hidden from then
     on, in no table too: it was hidden only when it went straight into another
     table. Where it is the closed table's own folder that was renamed, its
     files go with the table and are seen as the table gives
     (`Db::access_shut`, `Db::access_shut_no_more`);
   - what waits with a **folder** a window took out goes with each file of it
     that is put back alone, and with the folder renamed back into a table, so
     that what is written there later is hidden too (`Veil::set_aside`);
   - the bin says whether what it keeps had an access **of its own**, or
     followed its folder (`Db::access_was_own`): a note hidden by itself, in a
     folder that hides it too, is known by its bytes. An entry from before this
     says it had one;
   - the bin knows a file by the name it had **where a table was**, too: put
     back there, written in, once the table's folder has another name, it waits.

   By hand on the server's disk, a folder renamed is known by the names of its
   files as well as by their bytes, those that went in the ten minutes before
   included, so that a hidden one is hidden still when another file had just
   taken the place of its only one; and a closed table is
   known by what its files say now, not by what they said minutes before.

   **What is hidden from one player alone** (the whole table sees it, one row
   gives that player less) **outlives their leaving.** An account that stops
   reading the folder — taken out of it, its share gone with the folder it
   named, or made to write in it — lost all its rows, so that it inherits
   nothing if it is let in again; and a row that kept something *from* it went
   too, so that it came back to read it. *As built 2026-12-25*, chosen in the
   code, the maintainer's to change: only the rows that give no less than
   everyone has are forgotten (`db::campaign::GIVEN`).

   `[PROPOSED]` **After 0.9.0-beta.5: the doubt kept by the server, not worked
   out again.** The half of this rule about files *outside* the tables compares
   names, words and folders, on the device and on the server, and most of the
   ways out found since the sixth review were in it; the half inside a table,
   which compares nothing and hides, was closed by the rule of 2026-12-25 above. The
   proposal of the review of the design
   (2026-12-25): the server keeps, for each folder and account, that something
   was refused, and while it does every new file is hidden at a table and waits
   outside one, whatever it says; it ends when the person answers for each file
   that waits — *send it, it is no secret*, or *forget it*. It would replace
   most of what a device remembers here. Costs: a new answer in the sync's
   window, and new files that wait for it. The maintainer's to decide.

   `[OPEN]` **What a note had while it was hidden.** A player who may edit a
   note is told every version of its past, those of the time it was hidden
   from them included: a secret written in a hidden note, erased, and the note
   shown, is in *Version history*. So is the text of a hidden note put over an
   open one and then mended. It is what was published before this round, and
   the maintainer's to decide; the author's proposal is that a player is told
   only the versions from when the note was last shown to them on.

   Tests seen failing first: `app/src-tauri/src/tests_sync_came.rs`,
   `tests_sync_came_from.rs`, `tests_sync_came_ways.rs`,
   `tests_sync_came_out.rs` and `tests_sync_came_back.rs`, against a real server; `tests_access_came.rs`, `tests_access_came_from.rs`,
   `tests_access_taken.rs`, `tests_access_outside.rs`,
   `tests_access_doubt.rs` and `tests_access_gaps.rs`; the browser's twin by
   the shared vectors (`app/ui/test/sync-vectors.json`, `came`) and
   `app/ui/test/offlineSync.test.mjs`.

   Each review found an order of ordinary actions nobody had thought of. So a
   generator thinks of them (`app/src-tauri/src/tests_sync_hidden.rs`):
   against a real server, files renamed, edited, swapped, copied, deleted, put
   over one another and taken out of the bin, folders renamed, a pass cut, on
   a computer away from the server with a window at the table and another
   computer meanwhile, and by hand on the server's disk; with the whole folder
   a table, and with a table, a closed one and common folders in it, which the
   players read or nobody but its owner does. Two computers in turn, one of them
   away for longer; files put out of the folder and back; the app opened again;
   a window that hides an open note and writes a secret in it, closes the table
   for a while, or empties the bin. Only the
   hidden files have a word, and no player's device may be told of a file with
   it; after a few passes the two sides are the same but for what waits, listed
   with its reason, and no line anybody wrote is lost. It runs
   a few orders in every check (`VERSO_SEEDS=from..to` runs others), and
   leaves out what "What stays" lists. An order that fails is kept as a test of
   its own.
3. **An attachment with an explicit access and a file that embeds it.** Not
   asked; *chosen in the code*, `[DECIDED 2026-10-31]`: an **explicit access on the
   attachment wins**; with none, it follows the notes and boards that embed or
   link it, today's rule. `[DECIDED 2026-10-31]` (the author's reading of "explicit", accepted): a
   folder's set covering the attachment counts as explicit, since applying a
   folder replaces what is inside (item 2); a note a player sees that embeds an
   attachment hidden from them shows "🔒 (not revealed yet)" there, and the
   note's dialog says *this note shows 2 files Ana does not see*.
4. **A new file that is not an image.** `[DECIDED 2026-10-24]` The maintainer:
   *"Sim, pelo mesmo direito 'Imagens'"* (yes, through the same "Images"
   right). The per-player right is renamed **Send files** (*Enviar arquivos*):
   images, PDF, audio and other files, with the same checks — the type by the
   bytes where it is known, the table's size limit, the folder's quota, never
   SVG, HTML or a script — and it covers the chat **and** a new file put into a
   note or board the player edits. This widens item 5 and 0107 item 3 (the chat
   carries files, not only images). `[DECIDED 2026-10-31]`: the chat shows a file that is
   not an image as a card with its name, kind and size; the table's limit keeps
   its value and is named *file size limit*. *As built (checked 2026-10-31,
   `app/ui/src/table/view.ts` `fileCard`):* the card shows the name and the
   kind — PDF or audio, the only kinds besides images that the server's
   `table_image.rs` takes — and a click opens the file; it does **not** show
   the size yet, a gap to build. The limit keeps its value; it is not yet
   named *file size limit* where it is shown (the refusal says "the table's
   most", the code calls it `image_limit` / `IMAGE_MAX`), a gap to build with
   the size. **Amended 2026-10-28 (K.6):**
   *Send files* is split into *Images* and *Files*.
5. **Edits on a folder for a player.** `[DECIDED 2026-10-24]` The maintainer:
   *"Cria e renomeia, não apaga"* (creates and renames, does not delete). A
   player with *Edits* on a folder **may create** files inside it — a new file
   takes the folder's access (item 2) — and **may rename** files inside it; a
   player **may not delete**, and **moving a file into or out of a folder stays
   the game master's**. This gives 0110 item 6 (MC.3 = A) its way: a folder the
   game master releases as *Edits* is the players' place for their own boards
   and notes. **Amended 2026-10-28 (K.6):** creating needs a right of its own,
   and renaming needs *Edits* on the file, not on the folder.

### K.6 Amended 2026-10-28: what Edits covers, and four rights per player

The maintainer, after the live test (2026-10-28): *"Editar tudo inserir
imagens, alterar o texto, apagar texto, renomear arquivo. Só não pode apagar.
Arquivo movido leva a permissão. Arquivos não imagem podem ser inseridos, mas
o mestre deve dar permissão, imagem separado de outros arquivos. Criação de
notas, boards deveriam ser permissões à parte."* His answers to the three
questions that followed, the same day, are quoted below.

1. **Edits covers the whole file but its deletion.** `[DECIDED 2026-10-28]` A
   player with *Edits* on a file changes its text or elements, puts a **new
   image** into it (the server writes the image, item 5, with the same checks
   as the chat), and **renames** it inside its folder. They never delete it.
2. **A move stays the game master's; a moved file takes its access.**
   `[DECIDED 2026-10-28]` *"Só o mestre"*: a rename into another folder is a
   move, and K.5 holds. K.2 holds.
3. **Four rights per player, all off for a new player.** `[DECIDED 2026-10-28]`
   They live in the Table window's players list (F), where *Send files* was:
   - **Images** (*Imagens*), *"Direito 'Imagens'"*: send an image to the
     table's chat.
   - **Files** (*Arquivos*): send a file that is not an image (PDF, audio,
     other kinds; the checks of K.4) to the chat **and** put one into a file the
     player edits.
   - **Creates notes** (*Cria notas*) and **Creates boards** (*Cria boards*),
     *"2 direitos por jogador"*: create a note, or a board, inside a folder the
     player has *Edits* on. Without the right, *Edits* on the folder lets them
     edit and rename what is in it, not add to it.
4. `[DECIDED 2026-10-28]` The maintainer: *"essa parte aí eu acho que tá ok"*. *Creates notes* also covers
   a base and a new folder; *Creates boards* also covers a drawing
   (`.excalidraw`). A folder-role editor inside a table (K.1) is a player for
   these rights too: the game master gives them.
5. `[DECIDED 2026-10-28]` The maintainer: *"Ganha (como está)"*. **Migration, nothing lost:** a player who had *Send files* gets
   *Images* and *Files*; a player who had *Edits* on any folder of the table
   gets *Creates notes* and *Creates boards*, so no one loses a power they used
   the day before.

In B: *Attach* of an image is `Edit(target) ∧ cap Write`; of another file
`Edit(target) ∧ right Files ∧ cap Write`. *Create* is `Edit(folder) ∧ right
Creates notes|boards (by kind) ∧ cap Write`. *Rename* is `Edit(file) ∧ cap
Write`, the same folder only. *SendFile* (chat) is right *Images* for an image,
*Files* otherwise.

## Consequences

- `verso-server` gains `access::may` and `AccessFacts`; every permission check
  of the table — commands, rooms, sync, the table's log, images, the status —
  calls it. The veil stays and is computed from the new rows.
- The database goes to schema 20 with `campaign_access`, `campaign_files` and
  `campaign_rights`; the old tables are read-only for one version.
- The contract gains `FileAccess`, `FolderAccess`, `access-changed`,
  `access_get`, `access_set` and `table_rights_set`; types generated; five
  campaign commands and `campaign-changed` go once the window has moved.
- The window gains `access.ts`, one dialog for any file and folder, the folder's
  exceptions, a player's *You edit* / *You read* chip, a pencil in the tree; it
  loses the two submenus, the bulk folder rows, the inference of the owner from
  an error and the three synced-reader flags.
- A folder editor inside a table **sees less than today** (item 3): it stops
  seeing hidden files and others' secret rolls, but edits every file it sees
  (K.1). A table that relied on an editor as a helper game master loses the
  hidden half; the change is said in both CHANGELOGs when built.
- Players create and rename inside a folder they edit, never delete nor move
  (K.5); a move keeps a file's access (K.2); *Send files* replaces the images
  right and covers any file the checks accept (K.4).
- The game master's own read-only phone or token **sees more than today**
  (item 6): it is served the folder whole, read-only.
- A player's synced desktop uploads the notes they edit (B9 closed) but never a
  board whole: a player edits a board only live, and the window says so
  offline.
- 0076 item 11's lock is not shown to a player inside a table; the notice
  names the note, not the folder.
- The e2e harness answers from the shared vectors instead of its own copy of
  the rules.
- The demo vault's note 32 and the tour's card are rewritten for the dialog.

**Risks.**
- The migration moves every per-player sync log's basis; the equivalence test
  is what keeps a device from being told a deletion it should not get. It must
  be seen failing (on a deliberately wrong mapping) before it counts.
- A folder's *Apply* replaces many files at once, and exceptions vanish with
  it; the count before applying is the only guard. It goes in the audit log
  (one row per apply, with the count).
- The board room by element is new code on a path that leaks if it is wrong;
  the two properties of H are the guard.
- About 115 call sites move in S5; the vectors and the e2e of S9 must pass
  before the old predicates are deleted, not after.

## Discarded alternatives

- **Fixing the current menus one by one.** The state the live test found; the
  maintainer rejected it in his report (*"um macarrão de código de permissões,
  em vez de fazer um negócio inteiro, sólido"*).
- **Access for notes, boards and bases only.** The proposal's scope; the
  maintainer widened it to any file and folder (item 1).
- **A co-master seat** for a folder editor inside a table (the proposal's
  recommendation for its Q1: sees and edits everything, sees secret rolls,
  deletes rolls). Not taken: *"Jogador que edita tudo"* (item 3). (A
  co-game-master the game master **marks** at one table, never made by a
  folder role, was decided 2026-11-16 and built as T9c: item 3's "Amended
  2026-11-17".)
- **Only boards with nothing hidden may be edited by a player** (the
  proposal's cheaper option B for its Q2). Not taken: *"Sala por elemento"*
  (item 4).

## Status

Accepted 2026-10-24; not built yet. Items 1–5 are the maintainer's answers of
2026-10-24; item 6 the proposal's recommendation taken with his general
approval; K.1, K.2, K.4 and K.5 are his answers of the same day, K.3 the
code's choice to confirm. Sections A–J are the approved proposal adjusted to
those answers; the details marked `[PROPOSED]` are the author's. Nothing is
`[OPEN]`. To be read by the other model before S1 starts
([0032](0032-author-and-reviewer-roles.md)).

**The author's readings and K.3 decided (2026-10-31).** Put to the maintainer
in the list of 2026-10-31 (the four `[PROPOSED]` readings — a folder a table
editor sees is one they create and rename in, a node's access is one whole set,
a moved file with no set of its own takes the access it had, a file that is not
an image is a card in the chat — and K.3's "explicit"), he answered *"O
restante ta aprovado"* (the rest is approved), keeping apart only five items of
other ADRs. Each is marked `[DECIDED 2026-10-31]` in place (A, K.2, K.3, K.4):
a folder's set covering an attachment counts as explicit, the note shows 🔒 and
its dialog warns. K.4's card was checked against the code before it was marked:
the size and the limit's name are not built yet (the as-built note in K.4).
Whether the 🔒 and the dialog's warning of K.3 are built was not checked in
this record. No `[PROPOSED]` stays in this record.

### As built, S1–S3 (2026-10-24, `feat/one-access-model`)

Server side only; the contract and the window are S4–S6.

- **S1.** `access::may(facts, asker, action, target)` in `verso-server`
  (`access/rules.rs`, no IO), `AccessFacts` (the tables, the sets by path,
  the rights), the seat from the role alone, `level` with folder
  inheritance and exceptions, the credential ceiling. The exhaustive matrix
  test (`access/vectors.rs`) compares it with a second statement of
  section B written by hand and writes `app/ui/test/access-vectors.json`
  (895 cases, checked in, checked to be up to date; seen failing on a wrong
  rule).
- **S2.** Schema 20: `campaign_access`, `campaign_files`, `campaign_rights`,
  the old rows carried over (a hidden note stays a note the table knows, as
  an explicit `none`); the old tables stay, never written. The veil is built
  from the sets. The equivalence test (`db/tests_access.rs`) generates every
  old state and checks the veil answers as the old one did for every player
  and path, and drives the new `campaign_audience` / `campaign_grant`
  against a model of the old writes; both were seen failing on a wrong
  mapping.
- **S3.** `access::Door` (the asker of a request and the facts) is what
  every door asks: `folder_command` (`check_write`), `rpc_collab`, the
  device's `sync_put` / `sync_delete` / `sync_rename` (`check_sync`), the
  table's log (`log_role`, `DeleteEntry`, `Clear`, `SendFile`), `game_master`
  (`ManageTable`, `ManageAccess`), the status, `files` over HTTP, history and
  the bin, the closed-table guard, the pushes (`readers::split`). Deleted:
  `granted_write`, `group_put`, `acting`, `images_allowed` and the repeated
  `role.writes() && token_writes`.
- **Read as the ADR is silent, to confirm.** (1) `Attachment` and `OtherFile`
  follow the same rules. (2) An editor outside a table keeps the folder's
  role (everything is theirs); inside, *Sees* already means editing (K.1)
  and a folder they see is one they create and rename in (K.5). (3) A board
  is never written whole by a player nor typed in by one until S7 (H): a
  folder editor loses the board's room at a table meanwhile. (4) A device's
  `sync_put` by a player still needs the note to be served whole (the whole
  group edits it), S8 lifts it. (5) The game master's read-only credential
  joins a room as a reader; it reads the notes whole, over the commands. (6)
  Making a file's set empty keeps an explicit `none` (the row an old hidden
  note had), so a later folder set does not decide for it.

### Review of S1–S3 (2026-10-24): what a player is shown of what it does not see

Anything of a file shown, named or answered to someone outside its access is
BLOCKING (the maintainer's rule). The review found five ways and the
maintainer decided two behaviours; all are tested (`tests_access_review.rs`).

- **A rename's answer** (the maintainer, 2026-10-24, *"Servidor corrige sem
  contar"*): the server still rewrites the links in the notes a player may not
  edit, as `share_links::apply` does for a share; the answer to a player keeps
  only the rewrites of notes it may *Edit*, the skipped and the moved of what
  it may *See*, and nothing of what is hidden.
- **A name taken by something hidden** (the maintainer, 2026-10-24, *"Sufixo
  automático"*): creating or renaming onto a name that something the player
  cannot see holds is never answered "exists"; the server uses the next free
  name (`Cripta 2.md`), as a duplicate does, and answers with the name used.
  A name taken by something the player sees is refused as ever.
- A file moved or renamed into a table by anyone but the game master is
  refused (K.5), and always needs *Create* on the new folder; a folder is not a
  non-master's to rename when it holds a table, or anything the person does not
  see; the bin is refused to a player at any table of the folder; a new file
  that is no note, board or base made by a player at a table is a file sent
  (the right, the bytes by their first bytes, the limit — never SVG, a page or a
  script) and a device's `sync_put` of one is refused until S8.
- One statement of "sees the secret blocks": `Player::sees_secrets` asks
  `may(SeeSecretBlocks)`; a room joins whole for whoever it allows, the game
  master's read-only credential included (typing stays the writers').
  `history_copy` asks *Create* on the folder; the pathless commands of a table's
  root are the game master's; the migration reads audience rows only of notes
  the old tables had; a paired phone's ceiling follows its pairing live.
- Left as built: *Say* and *Roll* with a read-only credential stay allowed
  (the chat is not a file write). The `none` the migration wrote for a note the
  table had hidden is marked (`migrated`) and is no exception in a folder's list.

### As built, S4–S6 and S10 (2026-10-25, `feat/one-access-model`)

The contract, the window, the dialog and the tutorial. The server side is
S1–S3 and the synced desktop is S8.

- **The contract (S4, `2beb63be`, `703f0159`).** `FileAccess` (`level`,
  `attach`, `why`) on every read answer and every listing entry; `FolderAccess`
  in the capabilities (the seat, the role, the credential's ceiling); the
  `access-changed` event with its paths (empty when a table or a right
  changed); `access_get`, `access_set` (`AccessChange::Set` replaces a folder's
  whole set and answers how many files changed; `Follow` deletes a path's own
  set) and `table_rights_set`. Types in `verso-contract/src/access.rs`, commands
  in `verso-server/src/access_cmds.rs` and `campaign_cmds.rs`, with the Tauri
  stubs, permissions, remote forwards and the phone's deny list. Bindings
  regenerated. `AccessInfo.master` is the owner's account name, never an
  e-mail (`master_name`; `62281f9c`). `703f0159` has the harness answer the new
  commands from the shared vectors.
- **One question in the window (S5, `1745f329`).** `access.ts` keeps what the
  server said and asks `accessCore.decide` through `may(path, action)`, which
  replaces `canChange`, `readsSynced`, `syncedReader`, `mayEditGranted`, the
  folder-wide `readable()` and the owner inferred from an error. The chip and
  the badge ask `tableViewer()` (`tableChip.ts`) instead of the campaign's
  `viewer`.
- **Chat drag (S5, `1745f329`, `f3a152af`).** Every chat entry is a drag
  source (`table/view.ts`): a roll, a draw, an oracle or a message is dragged as
  its block or line; an image or a file as a link to the file already in the
  folder, nothing uploaded. The drop needs `may(path, "edit")` on the target
  and nothing of the entry's author. A masked secret entry (kind `secret`) holds
  nothing to drag and is not draggable.
- **The Acesso… dialog (S6, `6672ee0a`, `d1a68806`).** `accessDialog.ts`, its
  strings in `accessStrings.ts`, its controls in `accessControl.ts`. It opens
  from a file's title icon, one row of the tree's menu and a multiple selection
  (`noteAccess.ts`, `menu.ts`); a folder shows how many files an *Apply* changes
  before it applies. The indicator is the table chip (`tableChip.ts`); the Table
  window keeps a per-file control and a per-player control (`campaign.ts`,
  `campaignPlayers.ts`).
- **Send files (K.4, merge `f96e403e`: `cde87295`, `4e636369`, `4f2a6ff0`,
  `084a699c`).** A player with *Send files* sends images, PDF and audio (MP3,
  Ogg, WAV, M4A) to the chat, and into the notes and boards they edit. The kind
  is judged by the first bytes, never by the name (`file_ext` in `table.rs`);
  an MP3 needs a real MPEG Layer II or III frame header (`084a699c`). The bytes
  are written under the table's attachments place (`table_image.rs`, `PLACE`).
  The window: `table/send.ts` (`sendable`), `table/compose.ts`, the file card
  in `table/view.ts`. A rename at a table keeps a file's kind (`door.rs`): a
  sent PNG is never renamed into a page, an SVG or a PDF, and a text write
  makes no non-note file.
- **Removed.** `campaign_permission`, its Tauri command, permission and the
  old access-menu strings in `campaignStrings.ts` (`c796555f`); `table_rights_set`
  replaces it.
- **Dialog tests (T6, merge `125845e4`: `d04ca6e3`, `ff320747`, `4beabaf8`,
  `fc5db141`, `edc74df5`, `449b6277`).** `app/ui/e2e/access-dialog.spec.mjs`
  drives the dialog by keyboard alone; at 1500, 820 and 390 px every control is
  reachable inside the dialog's width, and the spec checks fair targets on the
  phone's sheet (Apply, Follow the folder and More options are 44 px there); the
  dark theme keeps the words legible and a chosen level distinct. Focus returns
  to the opener's row after a save draws the tree again; the folder page redraws
  its table card when the seat arrives.
- **Tutorial and changelog (S10, merge `b83d201e`: `29b1b1e8`, `908b18f4`,
  `15f767aa`, `ba876279`, `e93a037d`).** Notes 31 (`31 - A Mesa.md`) and 32
  (`32 - Rodando uma Mesa.md`) describe the one model, `app/ui/src/demoVault.ts`
  is regenerated, walkthrough §18 ("Running a table (note 32)") holds the steps,
  and both CHANGELOGs carry the entries.
- **Read as the ADR is silent, to confirm.** (1) K.4's "other files" are images,
  PDF and audio only; any other kind is refused. (2) The file card shows the
  name and the kind (PDF or audio), with no size. (3) A non-player's note editor
  still takes images only (`leaves/note/editing.ts`); a player's takes PDF and
  audio too.

Not done, said: the Table window's *Liberar tudo* and *Ocultar tudo* buttons
stay, calling `campaign_release_all` and `campaign_release`; the commands
`campaign_audience`, `campaign_grant` and `campaign_secret_name` stay in the
server and the harness and are called by the tests, not by the window. The
secret name's database write (`db/access.rs`) is also what `access_set` runs
when `secret_name` is given in `AccessChange::Set` (`access_cmds.rs`), so
`campaign_secret_name` has an access_set path, while the command remains.

### As built, S7 (2026-10-25, `feat/access-s7`)

The board a player edits (H). Server side in `board_sight.rs` (pure) and
`collab_players.rs` (the room); the dialog follows.

- **A shadow of the room per account.** A player whose `may(Edit)` holds on a
  board joins a document of their own, made by the server of what the account
  sees (`board_sight::see`): an element is *Open* (as it is — a text card whole,
  secret blocks included, 0087 item 5), *Locked* (the card of a file the account
  does not see: the **same id**, the same place and size, the words every veiled
  card has, `locked: true` so that the board will not select it — never the
  file's path, colour or text) or *Gone* (a secret pin, 0090 item 5, and what
  belongs to it: the edges that touch it, the drawn elements bound to it,
  inside it or grouped only with secret pins; a tombstone of one is not told
  either). The snapshot at the join and every update after it are one
  function; a card's `boundElements` and a group are cut the same way, and the
  `base` of the room's facts is the file's projection (`shape_canvas`: the
  same pins left out, the same locked cards). A player who only *sees* the
  board still follows the file, as before (0090 item 5 revised 2026-10-15).
- **The room follows the shadow by element.** What a player's window sends is
  tried on a copy of the shadow and judged (`board_sight::check`): the edit is
  refused **whole**, with nothing of it in the room, when it puts or removes an
  entry of an id the account does not see (a marker, a pin, an id only the file
  holds), when an entry is not its key's element, when it makes a secret pin,
  when a card it makes or changes names a file the account does not see **or
  that is not there** (so a card is no way to ask whether a hidden file
  exists), or when it changes what any other element is to the account (a
  group opened, an edge to a pin). New elements and changes to the ones they see
  are taken into the room by the server as its own edits, merged by element
  as 0082 item 12 says, and told to the other windows; the facts of the
  board they may change are their count of edits and the background.
  `write_text`, `write_board` and `sync_put` of a board stay refused to a
  player, and so does `collab_resolve` (it closes the room for everyone).
- **Who writes the file.** The game master's window, when it is in the room: it
  makes the file of the whole room, as ever, and a player's file is dropped.
  With only players in it, the file a player's window made of its shadow
  (`collab_canvas`, at the shadow's state) is **laid over the file on disk**
  (`board_sight::lay_over`): what the account does not see is the disk's, byte
  for byte; what they see is theirs; what their window dropped, they deleted;
  and a canvas that would change what an element is to them is not taken at
  all. A board drawn in by a player alone (no game master yet) is drawn into
  the shadow only; the game master's window draws the whole when it comes, and
  the versions merge by rank.
- **When what an element is to an account changes** — a pin made secret, a
  card's file released or hidden — the account's shadow stays open and is told
  that element, or its going (since 2026-12-22: closed and joined anew, the
  player's whole board went black for one token shown). It is closed, its windows
  told so (`collab-closed`), only when the account's access to the board itself
  changes (`veil_changed`; a change inside the room by the game master is seen by
  `sync`). A game master demoted live leaves
  every room as before (`demoted`).
- **What else is cut.** The selection in a presence names an element only when
  the receiving account sees it (`presence::keep_selected`); `collab-saved`
  reaches a shadow without the file's hash; `access_get` counts the secret
  blocks of a board's text cards (not a pin's) and the dialog asks before
  giving *Edits* on a board that has some, and says what the player is shown.
  `campaign_grant` accepts a board. The refusals the step deletes are the
  board's of `rpc_collab` and `campaign_grant`; the one of `collab.rs` stays
  for a window that only reads.
- **Tests.** Two properties over rooms made at random (`board_sight_tests.rs`):
  *no hidden id or text reaches a player* and *an update to an id not seen is
  refused*, each seen failing on a wrong rule (a pin not hidden, the check
  skipped, the file left in a marker); and `tests_board_players.rs` against a
  real server (every frame Ana hears is checked for the canaries; her edits
  reach the game master; the refused ones leave no trace; the file keeps the
  pin, the hidden card and its edge byte for byte; the dialog; the closing of
  the shadow). The end-to-end test is `e2e-server/board-players.spec.mjs`.
- **Chosen where the ADR is silent, to confirm.** (1) A hidden file's card is
  *Locked*, never absent: the maintainer's wording (*a locked marker with the
  same id*). (2) A text
  card of the board is whole to whoever edits (H, 0087 item 5) — including its
  links to hidden notes, as a note they edit shows them. (3) A player cannot
  resolve a conflict between the room and the disk. (4) Presence of the game
  master (pointer) is told to the player; only the ids it selects are cut.
  (5) The desktop's synced board of a player (S8) is not touched.
- **Review of S7 (2026-10-25).** (1) *No activity oracle*: a shadow is told only
  `seeded` and `background` of the room's facts, never the others' edit
  counts; its `saved` is made for the account (its own count of edits, moved
  when the room writes), and the revision it is told of the file — at the join,
  in `read_text`, in `collab-saved` — is a hash of the text it is shown, so a
  save of what it does not see is none to it. (2) Presence told to a player is
  an allowlist of fields (`user`, `pointer`, `button`, `selected` cut to what
  it sees). (3) Her file is laid over the disk's when no window *that may
  type* and sees the whole board is in the room — a read-only one does not
  count. (4) And only when the file lacks nothing the whole board's windows
  left unsaved (`Board::whole_saved`): otherwise nothing is written, her work
  stays in the room, and the file is written when a whole window makes it —
  neither side is dropped. (5) A secret flag is read as the file's projection
  reads it, every duplicate key. (6) What a player draws into her shadow before
  the game master draws the room in (the seeding) stays in her shadow only; it
  never reaches the room, and the room's own versions of the same keys replace
  it when they come.

  Echoes and refusals of a board in a shadow (fix/board-loop, 2026-10-26):
  an element a window sends again, equal in substance to the latest version
  the room told the account (or the window drew when it seeded; `version`,
  `versionNonce`, `updated`, `seed` are noise, `index` is not), is no change
  and is never judged. A refusal does not close the board: the window joins
  once more, takes the room's state in place (view, selection and tool
  kept), keeps what the person did meanwhile, and a second refusal within 3 s
  with no change of hers stops it with a line. What the refused update
  carried, and what waited behind it, is never kept as done meanwhile: a
  later frame of the same element (her drag going on, the board taking in
  the version it had put) is the same refused change, and goes back to the
  room's version, or off her board (the battery of 2026-11-26: such a frame
  went again, and a room that refused only once took it). A card of a file that is not
  there is a locked card, with the one text every locked card has. Left as
  is: a card's id is not hidden from the player (the ids of locked cards are
  random, so an id says nothing of the file), so no oracle is added by it.

### As built, S8 (2026-10-25, `feat/access-s8`)

The synced desktop is one more door of the model; the host decides nothing of
its own.

- **What a device is served and may put.** A note is served to a device whole,
  and its `sync_put` accepted, exactly when the person edits it:
  `Veil::serves_whole` is the one statement (the whole group edits it, the
  person's own row says *edits*, or they are a folder's editor who sees it —
  K.1), asked by the reader pipeline (`reader_view_in`, `device_bytes`) and by
  `Door::check_sync`. This lifts S3's note (4): an editor's device writes the
  notes it edits again (closes B9). A note a person only sees is still served
  as the projection and its put refused. A board is never served whole to
  one who edits it alone, and never put whole (H). The folder's editor is read
  from the members **live** (never kept in the veil: a demoted editor is served
  the projection at once, the told-files cache is keyed by it); a read-only
  credential of the same account is not told apart in the per-player log
  (decided: the account's right decides what is served, the credential's
  ceiling still gates the put in `check_sync`).
- **What a device may do, asked.** `access_get` with `brief: true` answers
  `{path, see, put, delete, rename}` per path from the same judgement the
  writes meet (`check_sync`); a path the person does not see is answered as a
  free name is, never as an error. The host never derives it.
- **The host keeps the answer.** `State.access` (path → `Rights`, only the
  files the device may change) is saved with the sync's other per-folder state
  and holds while offline. A pass asks for the paths it is about to change; it
  asks for every file when the answer is stale (a connection made, the
  `access-changed` event, a change of role), and replaces the whole memo only
  once the server answered. A server or a cloud with no per-file answer leaves
  the role to decide (reader: nothing; editor: all, the server judging).
  Before, `role == "reader"` was the only gate.
- **What crosses.** `Gate` (`sync/transfer.rs`) replaces the `reader` flag: an
  upload, a remote deletion or a remote rename the memo does not allow stays
  here, said once as a file held apart (reason `reader`), never sent to be
  refused, never a conflict copy, no retry storm (a player's board lands here
  too: it is never put, H). The live note's catch-up pass asks the same gate.
- **Hidden files.** The listing and the log a device is given were already cut
  by the veil (`viewer_files`, `viewer_page`): a hidden file's bytes and name
  never reach it. A file that becomes hidden arrives as the server's forced
  deletion, which the engine carries out as `DeleteLocal` (to the system's bin,
  only the file the pass hashed); it is not a deletion by the device, the
  server's copy stays, and a local edit of it is kept and held apart, never
  re-uploaded.
- **The window.** `sync_rights(paths)` answers from the memo as a `FileAccess`
  per path the host was asked about (a path never asked is left out, `fresh` is
  false while the question is asked again). `access.ts` asks it for what the
  window lists or reads, once, and again at `access-changed` and after each
  pass; for a folder synced here that is not the person's own, `may(path, edit)`
  is that answer, so a reader edits the notes they have the right to and an
  editor leaves those they only see. A room's typing follows (`collab.reader`).

Not done, said: (1) creating, renaming, deleting and moving in the synced
window still follow the role alone (the host gate refuses what the server
would, the window does not show it yet); (2) a player's new non-note file
(a *Send files* upload) is not sent by a device; (3) the desktop board's room
keeps `reader` for a reader of the folder until S7's room answers for the
player's elements; (4) after a restart offline, an editor's see-only notes
show unlocked until the first online pass (the memo keeps only what may be
changed).

Review fixes (2026-10-25): `brief` answers one fixed tuple for a path that is
not seen or does not exist (`see`, `delete`, `rename` false; `put` is the
free-name rule, Create on the parent), so no answer tells a hidden file from a
free name; a device is served a note whole only with a credential that writes
(the pipeline and `check_sync` ask `view_for(account, editor, writes)`), as the
window is; only a folder with no table is "no answer" (the role decides), any
other failure keeps the last memo; the memo is looked up by the name as the
server compares names (case, NFC); a change held apart for a file no longer
shared says so (`unshared`); and the edit of a file the person may not send is
set aside as a conflict copy once (the same bytes are not copied again at each
change of the server).

### As built, S9 (2026-10-25, `test/access-s9`)

The maintainer's table scenarios as server end-to-end tests, through the real
window, with the game master, Ana and Bruno. Each step checks that a hidden
name never reaches the player's page.

- **The spec.** `app/ui/e2e-server/zz-access-scenarios.spec.mjs` (468 lines)
  with its helpers in `app/ui/e2e-server/access-helpers.mjs` (283 lines). The
  scenarios run last in the server suite (`b43f6e57`): their accounts crowd
  the admin console's first page, which `server.spec` reads. Their folders
  sort after the demo one and their e-mails are their own (`abb93fcb`).
- **Scenario a.** The chat's map onto a sheet one edits, refused to one who
  only sees it (`1ddac59e`).
- **Scenario b.** The group's board: Ana edits live, Bruno does not, then both
  with one change; each drawing gets a free spot (`e01fe658`, `923dc427`).
- **Scenario c.** Folder set, one exception, and the arrow back; what Ana sees
  at each step (`de95a666`).
- **Scenario d.** Ana creates and renames in a folder she edits and cannot
  delete; the silent suffix over a hidden name (`eb1d114b`).
- **Scenario e.** A file moved by the game master keeps its own access
  (`7ecf1967`).
- **Scenario f.** A PDF sent with *Send files*; without the right, none
  (`0c3f7e6d`).
- **Scenario g.** An open tab, the board and a picture drop: a file that is no
  longer shared is gone from each (`dc1f2060`).
- **Helpers.** Failure messages show where a hidden name stands; the board's
  text is read from its scene (`c5086131`). Bruno's list of what he sees is
  read from the core where the tree draws itself closed (`2a69e7af`). A folder
  of the tree looks again until it is open (`2568c6ea`). Notes are read through
  `list_entries`, because `list_files` lists only what is not a note
  (`94a1eb50`).
- **Product bugs found and fixed.** (1) The tree's prompts asked the folder's
  root instead of the chosen folder; `guardCreate` in
  `app/ui/src/readerNotice.ts` and `app/ui/src/tree/prompts.ts` (`a82cf4fe`).
  (2) A note's rename sent without `.md` was judged as a non-note, so it was
  refused and blind to the silent suffix; `Door::rename_target` in
  `crates/verso-server/src/access/door.rs` (`0ef9f3ce`, tests in
  `crates/verso-server/src/tests_access_review.rs`). (3) An open tab kept the
  text and name of a file no longer shared; `dropUnshared` in
  `app/ui/src/unshared.ts` and `Leaf.unshare` in `app/ui/src/leaves/leaf.ts`
  (`f33a3e12`). The same follows in recent files, closed tabs, back and
  forward, the switcher, the hover card and embeds (`f33a3e12`), in the
  outline, the history button and the switcher's list (`dc1f2060`), and in the
  failed-open line and the row's floating button (`f5f0c6a1`). The changelog
  records it (`03e086f0`).

Not done, said: (1) the scenarios skip the phone project; (2) the PDF leaf and
split panes are not exercised; (3) the desktop synced window is not checked
for the live unshare; (4) a tab unshared stays neutral if access returns; the
file must be reopened.

### As built, K.6 (2026-10-28, `feat/rights-split`)

- **Rules.** `Action::Attach { image }`, `Action::Create(Made)` (`Note`, `Board`,
  `Image`, `File`) and `Action::SendFile { image }` replace the three actions
  that took one right; `Rename` is `Edit` on the file. `Right` is the four
  rights (`images`, `files`, `create_notes`, `create_boards`); `AccessFacts`
  holds them by table root and account. The matrix of `vectors.rs` asks all
  sixteen combinations of the four rights against its hand-written
  expectation, and `app/ui/test/access-vectors.json` is generated from it; the
  window's `access.test.mjs` and the harness read the same file.
- **Database.** Schema 20 → 21 (`RIGHTS` in `db/access.rs`): `campaign_rights`
  is made again, because its `CHECK` could not change. Every `files` row stays
  and gains `images`; a player with *Edits* on a folder path of a table (their
  own row or the whole table's) and every folder-role editor get
  `create_notes` and `create_boards`. Test: `schema_21_splits_send_files_and_keeps_what_players_could_do`.
- **Contract.** `FileAccess` gains `attach_image`, `create_note`, `create_board`
  (the last two told of a folder only); `TableJoin`/`TableImages` gain `files`;
  `CampaignTable` gains `file_players`, `note_players`, `board_players` and
  `files`; `table_rights_set` takes any of the four words.
- **Window.** The players list has a *Direitos* count per player opening four
  labelled switches, and a box per right for everyone; refusals say which right
  is missing near the attempt.
- *Chosen in the code:* (1) a folder-role editor at the migration gets both
  creating rights on every table of its folder; (2) a path is a folder at the
  migration when it is the folder, a table's root, its last segment has no
  dot, or another stored path (access or file rows) lies under it, so
  `Mapas.v2` counts; the players it reaches are the folder's non-owner grants
  and the people of shares that cover the table or lie inside it; (3) creating an image or another file directly in a folder (`create_file`)
  needs *Images* or *Files* by its name; a text write never makes a file that
  is not a note; (4) `.excalidraw` counts as a drawing (*Creates boards*),
  `.excalidraw.md` as a note; (5) the rights are one count per player opening
  four switches, not four columns, so the list fits at 390 px.

### As built, where the file goes (2026-10-28, `fix/player-attach-beside`)

- **Contract.** `table_attach(base64, into, sub)`: `sub` is the window's
  attachments setting. The server (`table_image::attach`) takes the parent
  folder of `into` joined with `clean_sub(sub)`, so the file lands beside the
  note or board, in `assets` by default; the subfolder is made by
  `create_file`. The rules' `Attach` is still judged on `into`; the chat
  (`table_send_image`) and a board's *Export to folder* keep the table's
  attachments place. An old window that sends no `sub` gets `assets`.
- **The new file's access** (the `[PROPOSED]` of item 5, built): before the
  file is made, in the same server step, it is given as its own set the
  effective set of `into` (`keep_access`, `access_put`), only inside a table and
  only when it would not follow that set already; the file is then told to the
  players as any change of the table. If the write fails, the set is removed.
- **A name** taken by something the player does not see goes through
  `Door::guard_names` (the S1–S3 suffix), so `zqsegredo.png` becomes
  `zqsegredo 2.png` and nothing says why. Tested in `tests_attach_beside.rs`.
- *Chosen in the code:* (1) `clean_sub` accepts at most 120 bytes and 4
  segments, refuses an empty or dot-leading segment, a trailing space, a
  leading slash, a backslash, a control character and `<>:"|?*`, drops one
  trailing slash, and answers `assets` for anything refused (never an error);
  (2) the generated name stays `mesa-<stamp>-<id>.<ext>`; (3) a later change of
  the board's access does not move its images' sets, as for any file with a
  set of its own; (4) the window's status line ("copiado para <sub>") and its
  relative link are the game master's own.

**Review fixes (2026-10-28).** A folder name the player chooses would be a
probe: a create fails differently on a hidden twin, a hidden file or a hidden
folder, and the path of the answer shows where the file went. So for a table
player (anyone who is not the game master) the server **ignores `sub`** (the
contract still carries it, for the game master's own call and for old and new
windows) and uses the fixed name `assets` beside `into`, the maintainer's own
words. `Door::dir_clear` judges that folder: it must be new or the one folder
of that exact name the player sees (it holds something they see, or is a
table's root) — never a file, a hidden folder, or a twin by case or Unicode
form — and lie in the same table as `into`. If it is not clear the S1–S3
silent automatic suffix applies: `assets 2`, `assets 3`… (up to 50), the first
that is clear, created new; none clear is the one neutral refusal. There is no
fallback to the table's attachments place on this path. `into` must be an
existing file of the folder; an absent one or a folder is told with the message
of a file one may not touch. Any error of the create on this path is one
message ("the file could not be saved"). A path that already exists is not
given a set and none is rolled back. The window says the folder really used
("copiado para ...") from the returned path. The first As-built bullets above,
which say the file lands in the person's subfolder, hold for the game master
only.

### Amended 2026-10-31: delete outside a table

B8 of the list of 2026-10-31, answered against the recommendation: *"apenas o
dono da pasta pode apagar"* (only the folder's owner may delete). Section B's
*Delete* row now reads **owner** outside a table, and a move out of a
shared folder is the owner's too (the amendment under the table, with its
two cases decided the same day and how it was built). Recorded as an amendment; [the ADR index](README.md)
asks that a change to an Accepted decision be a new ADR superseding it, which
stays the maintainer's call.

### Amended 2026-11-01: the owner's phone deletes on a folder served in part

Provisional 2 of the B8 build above (a phone paired to "This app is a server"
on a folder served in part is an editor of a share and no longer deletes) was
put to the maintainer as item 7, with the recommendation *a* (accept it: a
folder served in part is a share). He answered, against the recommendation:
*"Se tiver logado com a conta do dono, deveria sim ser B"* (if it is signed in
with the owner's account, it should be b), b being *the owner's phone deletes
always*. So:

- The rule is **the owner's seat, not the share role**. `Asker` gains
  `owns_folder`: the account is the folder's owner **though the window holds a
  share's role**. `may(Delete)` outside a table allows it (with a credential
  that writes), exactly as it allows the owner's seat; **inside a table it does
  not** (the game master's seat is the role Owner, and a share-role window never
  gets it), and no other action changes.
- On a folder served in part (ADR 0096 item 2) the vault belongs to the
  computer's holder account and the phone holds a share of it, signed in as the
  computer's owner: the window records `owns` for that account when it opens
  the share (`rpc_open.rs`). A phone paired as a **reader** still deletes
  nothing (its credential only reads), an editor **who is not the owner** (a
  share given to another person) still does not, and ADR 0096 item 12's "never
  an owner" is unchanged for everything else: the phone has no owner's seat, no
  access dialog, no share, no invitation.
- The window is told with `FolderAccess.role = "owner"` beside a player's seat
  (no new field): `decide` offers the deletion outside a table, and the vectors
  (`app/ui/test/access-vectors.json`, regenerated, four new people "editor-owns")
  carry the rule for the server's matrix and the window's guard alike.
- Recorded as an amendment, not as a new ADR, for the reason of the section
  above (item 9 of the same list, answered *"Todas pode seguir sua
  recomendação"*: keep the amendment).

**Confirmed 2026-11-01 (the B8 build's provisional choices).** The maintainer,
asked with the recommendations (items 6, 7, 8 and 9 of the list of
2026-11-01): *"Todas pode seguir sua recomendação com exceção: Abas no celular vai ser mix de a com b, a) 34×44 px, as 8 cabem e o resto vai para …, imagino que celular um pouco mais estreito não vai caber tudo; 7. Se tiver logado com a conta do dono, deveria sim ser B; 11. deveria ser vc conferindo, B"* (follow your recommendation on all of them, except: tabs on the phone are a mix of a and b; 7: signed in as the owner it should be b; 11: it should be you checking, b). So, for the three provisional choices of the
B8 build above:

1. `remove_folder_data` is the owner's alone outside a table (item 6 = a): **confirmed**.
2. A phone paired to "This app is a server": **changed by item 7 = b**, see
   "Amended 2026-11-01" above (the owner's phone deletes always).
3. The desktop window of a synced folder: item 8 = a, **decided**: the window
   offers no delete to an editor (built: `access.ts` `may` reads the sync
   state's role, the same refusal as the server's window; the "comes back on
   the next pass" of the build is now only for a deletion made outside Verso).
4. B8 **stays recorded as an amendment** (item 9 = a), not a new ADR
   superseding this section.

### Amended 2026-11-15: what a player is served of a board is an allowlist

A fix, not a new decision (ADR 0120 "Fixed 2026-11-15"; the reading of ADR
0121, B1): H says a player is served "only the elements they see", and the
cut honoured that for `nodes`, `edges` and `verso.drawing` but let every
other key of the file through — `verso.walls`, an imported map's walls with
its secret doors named, reached every player and reader. The rule, as now
built in both cuts (`canvas_secret` for whoever reads, `board_sight` for
whoever edits): **a player or a reader is served a board's keys by an
allowlist** — `nodes`, `edges`, and of `verso` only `version`, `drawing`,
`background` — and any other key is the game master's (fails closed). A
drawn element marked secret (`"verso": {"secret": …}` on it or in its
`customData`) is *Gone* like a pin, without shutting its groups. The file
route (`/f/`) sends a board or a note to no player of a table, whatever
their role in the folder.

### Amended 2026-11-15: five more leaks of a board, each closed failing closed

Fixes, not new decisions: the audit that found the walls found five more
ways content reached someone outside its table, audience or share. What is
now enforced (tests: `tests_board_leaks.rs`, `tests_board_shares.rs`,
`board_sight_tests.rs`, and the canary `zqtwice` of `tests_secret_pins.rs`;
each seen failing on the code before):

1. **A board file that writes a key twice reaches no player who edits it**
   (`board_sight::player_reads`). Of `"verso":{"secret":true},"verso":{}`
   serde and the window's `JSON.parse` keep the last (an open card), a
   reader's projection counts both (a secret pin); the room is drawn by the
   game master's window, so it cannot be cut to agree with the projection.
   Such a file is served a player who edits it as an empty board, the join
   of its room is refused, and no file made of a player's window is laid
   over it (`lay_over_text`), until the file is written once without (any
   save of the game master's window does that). A reader and a player who
   only sees the board are served the projection, which already counted
   both.
2. **A board serde cannot read is served a player as an empty board**
   (`campaign_serve::veil_board`): one the canvas parser takes and serde
   does not (a number too large for a float), or whose `nodes` or `edges`
   are no list. It was served as it was: its secret pins were out by then,
   its cards of hidden notes and its text cards' links were not.
3. **A window of a share that is no player of a table is not let into a
   board's room** (`rpc_collab`): the room holds every card by the owner's
   paths, those beside the share too, and the only room cut to a share is a
   table player's shadow (section H). Its window follows the board by its
   file, re-rooted at the share, and writes it whole (`write_board`, laid
   over the disk), as a window with no room does; `collab_present` and
   `collab_leave` stay answered. *Built 2026-11-15 (V.49, ADR 0081 item
   11):* a window of the share that **edits** the board joins the room
   through the same **shadow** as a table player (section H), cut by the
   share alone (no veil: `collab_players::Locks` with none): every card
   re-rooted at the share, a card of a file beside it a locked marker with
   the same id, secret pins left out as for a player (they stay the
   file's), the presence it hears cut to the elements it sees, its edits
   judged by `board_sight::check` and the file it makes laid over the disk.
   A table made while such a shadow is open closes it (it joins again as a
   player); one of the share that only reads still follows the file. The
   shadow rule of section H is now shared by a player and a share's window.
4. **A past version of a board read through a share crosses as the board
   does live** (`history_read`, `share_board::text_out`): its cards
   re-rooted at the share, a card of a file beside it locked.
5. **An attachment only a secret pin or a secret callout names is not
   released with its note or board**: what a released note or board opens
   is read from what a reader is served of it (`reader_read_file`: a note's
   projection, a board without its secret pins and with its text cards'
   secret callouts out), not from the file. A player who edits the note
   and sees the callout is not shown that attachment either until the game
   master releases it (fails closed).

Found by the sweep of the same tests and closed with them: a board read as
a note (`read_note`) through a share is refused — its lines and HTML carried
the owner's paths as written; and a board that writes `nodes` (or any key)
twice crosses a share laid anew from the last of each key, never spliced
from the last list while the first crossed as written.

### As built, T9c: the co-game-master (2026-11-17, `feat/after-beta3`)

`[DECIDED 2026-11-16]` by the maintainer (0121 item 22): a co-game-master is
**a role the game master marks at a table**, a seat beside player. Built in
the one model; there is no second permission path.

- **The mark.** A row of `campaign_rights` with the word `co_master`
  (`Right::CoMaster`; schema **29** widens that table's `CHECK`), kept with
  the table's other rows, so a renamed, binned, restored or deleted table, or
  a person who leaves, carries or drops it with no code of its own. It is set
  by the game master only, through the command of the rights (`table_rights_set`,
  `right: "co_master"`, an account that plays at the table, audited), shown in
  the table's players' list as a switch beside the four rights and **never
  counted among them** (`Right::ALL` stays four). `AccessFacts::seat_at(who,
  root)` says the seat at one table: the role's, and `CoMaster` for a player
  marked there; never above the role's (a visitor, a stranger and the game
  master keep theirs), and `Seat::CoMaster` is told only by the facts, never by
  `Asker::seat()`, which stays the role's.
- **What `may()` answers for her.** At the table she is marked at, **while it
  is open**: level `edit` on every path of it (`Why::CoMaster`; a path no set
  covers, a hidden note, a board), **`SeeSecretBlocks`** with any credential
  (as the game master), and the new action **`Run`** — the play on a board:
  edit inside a scene, move any token, draw and toggle walls and doors,
  hide and show elements, the initiative, "Bring everyone here" — with a
  credential that writes and never a phone, as `ManageTable`. A **closed**
  table shuts her out as it shuts a player out (only the game master
  reopens it). Everything else she is a player: **`Move` and `Delete` are
  refused** (no deletion of a note either), a new file, an image in a file
  or a message to the chat still needs the right it needs (the game master
  may give her them like any player), **secret rolls and the log's clear
  are not hers** (the maintainer listed what she sees; secret rolls are not
  in it), and **`ManageAccess`, `ManageTable`, `Share`, `Invite`,
  `DeleteFolder`, `Play`, `Broadcast`** answer *not the game master*. Two
  new actions are recorded for the steps that will ask them: **`Pause`**
  (T10) and **`FogTiles`** (T11), the game master's alone, so that a
  co-game-master's refusal is a row of the vectors and not a check of its
  own.
- **The vectors** (`access/vectors.rs`, `app/ui/test/access-vectors.json`,
  regenerated): five new people (`reader-co` behind each of the four
  credentials, `editor-co`), Ana marked a co-game-master, and the three new
  actions. Each row's expectation is written by hand in `expected()`: a
  co-game-master has level `edit` at an open table and none at a closed one;
  sees the secret blocks at an open table; may `run` at an open table with a
  credential that writes and no phone; may `move`/`delete`/`pause`/
  `fog-tiles`/`manage-*` never; and is a player (and her role's) outside
  any table. The window's test (`access.test.mjs`) reads the same file.
- **Where she is served what the game master is served.** Through the veil
  and the rules, not through a second path: the veil's per-account view
  (`Veil::level`, `serves_whole`, `runs`) serves her the table whole — the
  file tree, the lists, the notes whole with their secret blocks, a board
  whole (`judge` gives a co-game-master a board as `Edits`, not the cut
  `Board`); the board's room (`rpc_collab`) is the **game master's whole
  room**, not a player's shadow (`Door::co_master_at`); her presence's
  `bring` is relayed (`may(Run)`); `table_doors` and `table_initiative`
  (the hidden entries, the order, the "already acted" checks) ask
  `At::runs`, and her other windows hear what the game master's hear
  (`may_client`). **Left to the game master**, by `master_only`: the
  session, the next-session line, *Show to the table*, *See as player* (a
  token minted for another account) and the secret pins' reveal.
- **The live session.** Marking and unmarking go through `changed()`, so the
  veil is made again and `veil_changed` runs: a window in the board's whole
  room that is no longer admitted (`still_admitted`) is told the room closed
  and joins again as what it is now — a player's shadow — and her next read
  is a player's. Her own windows are told to ask again (`campaign-changed`).
- **What she is told of her role.** `CampaignTable::co_master` (hers, per
  table) and `co_master_players` (to the game master). The window shows *Co-mestre* /
  *Co-game master* beside her name in the players' list and a line in the
  table's dashboard; the board's tools, doors and initiative controls ask
  `runsAt(path)` (`play/runs.ts`: the game master's seat, or the table's
  `co_master`), the server deciding every action whatever the window showed.
- **Guards for T10 and T11.** A co-game-master's board room is the game
  master's, so T10's single judge in `verso-core` must ask `Run` (not the
  room's kind) to tell a co-game-master from a player, and `Pause` /
  `FogTiles` must be asked before the tiles are accepted and the pause is
  set: the vectors already refuse her both.
- **Tests** (`tests_co_master.rs`, each seen failing with its check removed;
  `access::rules`, `access::vectors`).

### As built, T10: a player moves their own token (2026-11-17, `feat/after-beta3`)

The amendment 0121 recorded in this ADR's head (item 5, `[PROPOSED]` *how
"their own token" is told*, built as proposed): **`MoveToken`**, a new action
of the one table (section B's new row), answered by `may()`:

- **Asked of the token's note**, it is the note's *Edits* with a credential
  that writes (`rules.rs`: `Edit | MoveToken => edit(level)`): the account
  that may edit a character's sheet moves its tokens, whatever its right on
  the board — a player who only *sees* the board writes the token's place,
  and nothing else of it. Two players who both edit a note both move its
  tokens. A capped device counts as capped (a phone paired as a reader, a
  read token: `Credential`); a visitor never moves; the game master and a
  co-game-master have *Edits* on every note of an open table.
- **The vectors** (`access/vectors.rs`, `app/ui/test/access-vectors.json`,
  regenerated): the action `move-token`, its expectation written by hand in
  `expected()` as `edit`'s.
- **Where it is asked**: the board's room, for a table player's shadow, of
  each token a put moves (`collab_players_moves.rs`, `may_client_id`), then
  the judge (`verso_core::board_move`: walls, doors, the scene's bounds, the
  pause; 0121 item 5's "As built (T10)").
- **Shown in the Access dialog**: a note's dialog says *Whoever edits this
  note moves its tokens inside scenes, even on a board they only see: only
  the token's place, never through a wall nor while the scene is paused*
  (pt-BR and EN, `accessStrings.ts`).
- **Section H is unchanged for the whole file**: a player's `write_text`,
  `write_board`, `sync_put` and `history_restore` of a board are refused as
  before; the only new write of a player who only sees a board is the place
  of a token of theirs, in the room.


### Amended 2026-11-26: a pure hide may name a path the server has not seen

The maintainer's report of 2026-11-26, on the app and a UniVerso: importing a
Universal VTT map with *Os jogadores ainda não veem esta imagem* ticked always
failed (*"Não foi possível esconder a pasta dos jogadores, então nada foi
gravado"*; the log: `window refused: not a path of this folder`). The import
(0121 item 7) makes its folder on the device's own disk and hides it **before**
it writes the picture, so that the picture never takes a released folder's
access on its way in; an empty folder does not sync, and `access_set` refused
every path the server had no file or folder for. The fix, approved by the
maintainer the same day:

- **`access_set` takes a pure hide of a path it has not seen.** A pure hide is
  a `set` whose *Whole table* is `none`, with no row for anyone, no secret name
  and no *keep the exceptions* (`access_cmds.rs`, `pure_hide`): the most
  restrictive set there is, which can show nothing to anyone, so taking it on a
  path that does not exist yet can never release anything. The set is kept as
  that path's own (item 2) and holds for whatever arrives under it later, by
  the sync or a window's write: the nearest set above a new file is that hide.
  A row left below that path by an earlier file of the same name goes with it
  (the hide replaces everything inside, as on a folder), so nothing under it
  is shown on arrival.
- **Every other change of such a path is refused as before** (`not a path of
  this folder`): showing it, a row for a player (even `none`), *Edits*, the
  secret name, *keep the exceptions*, *Follow the folder*. The path is still
  confined, and still refused outside every table (`not inside a table`); only
  the game master runs `access_set`.
- **Tests**: `crates/verso-server/src/tests_import_hidden.rs` (a folder the
  server has not seen, hidden, then a picture synced into it and one written
  by the window: no player is sent either, by the sync, the file route, the
  listing or an event, until it is shown; the refusals; outside a table). The
  harness answers the same (`app/ui/src/harness/campaign.ts`: a synced
  folder's server has only the folders that hold a file), and
  `app/ui/e2e/uvtt-import.spec.mjs` imports at a table of a synced folder with
  the box ticked. The contract is unchanged.
