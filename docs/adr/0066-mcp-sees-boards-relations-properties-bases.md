# ADR 0066 — The MCP sees boards, relations, properties and bases

- Date: 2026-10-07
- Source: the maintainer, in session: "o mcp ta certinho ainda? estamos
  contemplando tudo que faz sentido?" (is the MCP still right? are we
  covering everything that makes sense?). Shown that its seven tools work
  and stopped at what Phase 1 had, and asked what it should come to see,
  they chose all four options put to them: typed relations, boards,
  properties and tags, bases.
- Revises: the MCP surface decided in [0045](0045-server-and-mcp-security.md)
  on 2026-09-22 (stdio, seven read-only tools,
  `docs/reference/mcp-decision.md`); [0018](0018-llm-native-mcp-in-core.md)
  stands.
- Status in the briefing: not present

## Context

`verso mcp` was built in Phase 1 (feature 6): search, read a note, its
links and backlinks, the unresolved targets, the list of notes, a reindex.
Phase 2 gave the folder structures the agent could not see: a typed
relation is a link held by a frontmatter property (ADR 0057 point 4), and
the agent saw only "a link at line 9"; a board is a `.canvas`, which
`read_note` handed over as raw JSON lines (1942 of them for the tutorial's
Tour) and `list_notes` did not list; properties and tags came only as
frontmatter text; a `.base` could not be read at all — the error named
`Projetos.base.md`. ADR 0018 point 2 asks for structured query before
similarity.

## Decision

Written by the author from the maintainer's choice above, and accepted by
it (Status). Every tool stays read-only: nothing here writes the folder.

1. **Typed relations.** A link that `links` or `backlinks` returns carries
   `relation`: the key of the frontmatter property that holds it
   (`aliado`, `inimigos`), or null for a link of the body. The index kept
   the key already (ADR 0057 point 4); the answers now say it.
2. **Boards.** `list_notes` lists the boards (`.canvas`) with the notes, in
   path order. A new tool, `read_board`, reads a board from its file now
   and answers its structure: each card — its id, kind (`text`, `file`,
   `link`, `group`), its text, file, address or label, its box, and the
   group it sits in — each edge — its ends, the sides it meets, its label
   and its relation (`verso.relation`) — and the texts written in the
   board's drawing — at most 2000 cards and 2000 texts, as every tool caps
   its answer. `read_note` on a board keeps answering its lines, to cite by
   line.
3. **Properties and tags.** `read_note` answers the note's properties,
   typed as the properties panel reads them (text, number, checkbox, list,
   empty, nested as written), and its tags, from the frontmatter and the
   body, as a base counts them. `list_notes` takes an optional `tag` — a
   tag matches its nested tags (`projeto` matches `projeto/ativo`), case
   ignored, as `file.hasTag` — and an optional `property`, with an
   optional `value`: a note matches a property it has, or the value it
   holds (a list holds each of its items), case ignored.
4. **Bases.** A new tool, `query_base`, evaluates a `.base` as the app
   evaluates it ([0053](0053-views-bases.md)): its views, the view it
   evaluated (the first, or the one named), the columns, the rows — each
   file's path and one value per column — in their groups, and the total
   before the view's limit, at most 1000 rows. Dates are given in UTC; a
   base's problems come with the answer. Like `search`, it answers from the
   index, and so do `list_notes`'s filters; `read_note`'s properties and
   tags come from the text it reads.
5. **A path that is not a note** — a `.base`, a picture — is refused by
   `read_note` with `not_a_note`, naming the tool that reads it, instead of
   `not_found` for a `.md` that was never asked for.
6. **What does not change:** query by type waits for the typed note
   (Phase 2 item 2.6, [0052](0052-typed-note.md)); an agent's writes, with
   a diff, still have no phase ([0018](0018-llm-native-mcp-in-core.md));
   the transport, the protocol version and the path as identifier stand.

## Amended 2026-12-23: the table, the calendar and the secrets

The maintainer asked for it in the review round of 2026-12-22 (*"tem que ver se
nao precisa atualizar nada no cli e mcp, ja que tem tempo que nao mexemos"*:
see whether anything in the CLI and the MCP needs updating, since it has been a
while). What was found stale, and how it is answered, is the author's, not yet
read by the maintainer. The tools stay read-only and none was removed.

7. **What is secret is said.** The MCP reads the folder of its owner, so it
   hands over secret blocks ([0087](0087-secret-blocks-hidden-from-readers.md))
   and the hidden things of a board
   ([0121](0121-a-virtual-tabletop-layer-on-the-board.md)), as it did; nothing
   in the answer told them apart, and an agent asked for a summary for the
   players could not know. `read_note` gives `secrets`, the lines of the secret
   blocks; `read_board` marks a card `hidden`, one that stands in a hidden
   scene too, and gives the drawn texts kept from the players apart, in
   `hidden_annotations`. The server's instructions say what the marks mean. It
   is information, not a guard: the folder's copy on a player's device never
   held them.
8. **A scene and a token are more than a group and a card.** `read_board`
   gives a scene's grid, light, weather, map, doors, teleports and sounds, and
   how many walls and lights it has; a token's number, size, marks, its own hit
   points and whether its light is lit; and of every card its colour and the
   part of the file it shows. As the file starts them: what the table keeps
   while it is played (a door opened, what a player explored) is on the server
   and not here. A field a card does not have is left out of the answer, which
   is shorter for it.
9. **What has a date.** `list_dates` answers the dates of the notes between
   two days, by the names [0127](0127-the-calendar.md) item 2 reads. A repeated
   thing comes with its rule as written, never worked out: the calendar has
   the one reading of it. The calendars of other services are not in it: their
   address is the person's, in the keychain (0127 item 8).
10. **A link to a file that is there is not unresolved.** `unresolved`, and
    `verso backlinks --unresolved`, asked the index, which knows notes alone;
    a picture, a PDF or a base was listed as missing. They follow the graph's
    rule now.
11. **Every tool says that it only reads** (the protocol's `readOnlyHint`),
    but `index`, which writes the index file outside the folder; and
    `list_folders` with no folder visible says where the person marks one.
12. **The command line looks before it answers:** `search` and `backlinks`
    make the incremental pass `mcp` makes at its start.
13. **An index of a newer Verso is not opened** by the command line nor by an
    agent's server, which a client may keep running through an update: opening
    it would make it anew in the old shape under the running app. It says so
    and touches nothing. The app itself opens it, so that a version put back
    on purpose works.

## Consequences

- `verso-index`: a link and a backlink read their `relation`.
- `verso-core`: a board read for an agent, a note's tags, and the notes
  that have a tag or a property, from the facts the bases already keep.
- `verso-cli` (`mcp.rs`): nine tools; the instructions and the
  descriptions say what each answers. The end-to-end test checks every new
  answer against its declared schema, as it checks the others.
- The tutorial's note on the terminal and agents, the walkthrough, the
  changelog and the reference memo `docs/reference/mcp-decision.md` follow.
- 2026-10-07, later the same day: the typed note (Phase 2 item 2.6) was
  built, and with it the query by type of point 6 — `read_note` gives a
  typed note's `note_type`, and `list_notes` takes a `type`
  ([0052](0052-typed-note.md)).
- Authorship: Opus 5.5 — core code by
  [ADR 0032](0032-author-and-reviewer-roles.md) is Fable 5.1's, and the
  maintainer asked on 2026-10-06 that Fable not be used: a deviation, with
  the reading before the merge the maintainer's to assign.

## Discarded alternatives

None recorded: the four options were chosen together.

## Status

Accepted (2026-10-07): the maintainer, in session, choosing all four
options put to them. The amendment of 2026-12-23 was asked for by the
maintainer and built; its points 7 to 13 are `PROPOSED` until they read them.
