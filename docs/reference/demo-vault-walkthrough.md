# The demo vault walkthrough

- Date: 2026-10-01
- Source: [ADR 0058](../adr/0058-demo-vault-as-tutorial.md), point 6; the
  maintainer, in session, on 2026-10-01: "registre os passos a passos de
  testes realizados para serem automatizados de alguma forma pra rodar
  localmente quando fizer sentido" (write down the tests' steps, to be
  automated somehow and run locally when it makes sense); and, the same day,
  the choice of how: the browser harness, driven by Playwright (ADR 0058,
  points 8 to 13).
- Status: the steps as followed on 2026-10-01, those marked E run by
  machine; each feature that changes what a user sees adds its own.

The tutorial is followed in the app before a pull request that changes what a
user sees, as a new user would follow it: from an empty folder, with the app's
log and the window's console open. This page is that walk, step by step: what
to do, what must happen, how it is checked, and how far it can run by machine.
A step that fails is a bug of the app or of the tutorial, fixed in the same
pull request; the last line of a step names the bug it caught the first time.

## How to run it

By machine first: `scripts/check-e2e.sh --ui` builds the window and runs
every step marked E, headless, in Playwright's Linux image in Docker
(`scripts/check.sh` runs it with the server's suite; on a Mac never
`npx playwright test` outside Docker, ADR 0069 item 8). One file:
`scripts/check-e2e.sh --ui e2e/notes.spec.mjs`. A failure leaves a
screenshot and a trace in `app/ui/e2e/results/`
(`npx playwright show-trace <trace.zip>`).

Then by hand, in the app, the steps with no E:

1. Build: `npm run build` in `app/ui`, then `cargo build -p verso-app` (a
   `tauri build` does not rebuild the window's bundle).
2. Make an empty folder and start the app on it:
   `target/debug/verso-app <folder>`.
3. Note where the log ends: `wc -l` of
   `~/Library/Application Support/verso/logs/verso.log`.
4. Open the console: ⌥⌘I (View › Open console).
5. Follow the sections below in order. The debug app shares its settings and
   its window storage with an installed Verso (same bundle id): what a step
   changes there — a panel's tab, the palette — is put back at the end.
6. At the end: no `ERROR` line in the log after the line noted, nothing on
   the app's stderr, nothing red in the console.

## How far each step runs by machine

Each step ends with its level:

- **S** — static, runs now: `node scripts/demo-vault.mjs check`, in
  `scripts/check.sh` and in CI. The boards are their modules', the embed is
  the folder; every link of a note or a board leads to a file of the vault and
  a `#heading` to one of its note's; the daily notes and the templates sit
  where the app looks by default; every numbered note is in the welcome note's
  map, on the tour, and links to the next one.
- **U** — a unit test, runs now: `npm test` in `app/ui` and `cargo test`,
  both in `scripts/check.sh` and in CI.
- **H** — the window's own behaviour, the core aside: it runs in the browser
  harness (`app/ui/src/harness.ts`, a core in TypeScript over the demo vault
  in memory).
- **E** — an H step that runs now by machine: the test named, in
  `app/ui/e2e/`. Every test also fails on an error on the console or of the
  page, a request that failed, an `ERROR` in the app's log, or the window's
  work area not filling the window.
- **A** — needs the real app: the native menu, the `verso:` protocol, the
  files on disk, the command line.

An H step with no E is followed by hand until its test is written; an A step
is followed in the app ([ADR 0058](../adr/0058-demo-vault-as-tutorial.md),
point 13).

## 1. Import into an empty folder

1. Palette (⌘⇧P) › "Importar cofre de exemplo" › confirm. Expect: every file
   of `demo-vault/`, byte for byte, in `Diário/`, `Templates/`, `Web/`,
   `assets/` and `projetos/` — no `daily/`, no `templates/`; the welcome note
   opens. Check: compare the folder's file list and bytes with `demo-vault/`.
   Level: S (the embed is the folder), H (the import); E:
   `import.spec.mjs`. Caught: the import
   created the folders the demo no longer has, and on a case-insensitive disk
   put `Templates/` into `templates/` (`bf12a4d`).
2. The welcome note shows the "Comece pelo tour" callout with its two links.
   Level: S (the links), H.
3. Import again into a folder that holds an earlier version's demo. Expect:
   what is missing is created, a file that is the untouched copy of an
   earlier version's demo (its bytes are one the demo carries the hash of)
   is replaced by the current one, the untouched old copy of a note the
   tutorial renamed (`24 - Dados e Tabelas Sorteadas.md`, now 22) goes to
   the folder's trash — restorable — once the current note is there, a
   file with other content — the
   person's edit — is kept as it is and named, the toast and the status
   bar say how many were created, updated and kept, and the app's log has
   `import demo:` lines saying how many were created, updated, kept and
   failed. Level: H; E: `import.spec.mjs`, `test/demoImport.test.mjs`.
   Caught: an import that wrote nothing said "imported" and left no trace;
   a folder imported from an older demo never got the tutorial's new
   sections ("0 created, 28 kept").
4. With the window in English, import into an empty folder. Expect: the
   English vault of `demo-vault-en/` (file names such as `00 - Welcome to
   Verso.md` and `Verso Tour.canvas`) plus the shared `assets/` of
   `demo-vault/` (the server lesson's three screenshots are English ones,
   `assets/server-*.png`, made by `node scripts/demo-vault.mjs shots`), no
   Portuguese note; the English welcome note opens, the
   tour opens with its stops in English, and a translated note opens from it.
   The palette's "Import the demo content in Portuguese (Português)" writes
   the Portuguese vault instead (and, in a Portuguese window, "Importar cofre
   de exemplo em inglês (English)" the English one). Level: S (`node
   scripts/demo-vault.mjs check` holds the two vaults as twins), H; E:
   `demo-vault-en.spec.mjs`.

## 2. The tour

1. In the welcome note, in Editar, ⌘-click "Tour do Verso" (a plain click
   puts the caret in the link). Expect: the board opens with every stop in
   rows of three, numbered at their top right, a dashed trail joining them in
   order; every drawn text whole. The file is unchanged. Check: the screen;
   `cmp` of the file before and after. Level: H; E: `board-tour.spec.mjs`
   (no board written, the text measured with its font) and
   `board-file.spec.mjs` (no board written after a press, a pan and a zoom
   right after opening). Caught: drawn text cut while its font loaded
   (`b1c5d58`); a press right after opening wrote the board (2026-10-01).
2. Sumário: the stops are listed in their numbers' order; a click on each
   shows it whole and legible, its notes live on their cards; closing the
   Sumário keeps the stop in view. Level: H; E: `board-tour.spec.mjs`.
   Caught: a group was only brought to the middle at 10% (`b1c5d58`); the
   stops were laid out in a snake while the outline lists them row by row
   (`ae5f6b2`); closing the Sumário brought the whole board back over the
   stop, and the window shrank while the notes' Mermaid diagrams were drawn,
   so a stop chosen then was shown off centre (2026-10-01).
3. ⌘W closes the tab and the app stays open; ⌘⇧T reopens it. Level: A (the
   native menu); E: `tabs.spec.mjs`, the keys and the menu's event as the
   host sends it. Caught: ⌘W closed the window, and with one window open
   quit the app (`bf12a4d`).
4. On a board, ⌘P opens "Abrir…". Level: H; E: `board-tour.spec.mjs`.
   Caught: Excalidraw kept the key (`b1c5d58`).
5. Note 10: ⌘R reloads the window with the note typed in saved first; with a
   note that cannot be saved (a conflict waiting), the window stays and says
   why. Level: H; E: `notes.spec.mjs`.
6. Windows (ADR 0065): File › New Window opens a window on the start page;
   it opens another folder, and each window lists and searches its own
   notes, its title the folder's name; File › Open Folder… switches only
   the window in focus; "Nova janela nesta pasta" opens one on the same
   folder, and a note written in one appears in the other; a note popped
   out keeps its window from switching while no other window shows its
   folder; closing a window leaves the others as they were; `verso
   <folder>` with every window on a folder opens a new window. Level: A;
   U: `cargo test -p verso-app` (`each_window_answers_from_its_own_folder`).
7. No title bar (ADR 0072, note 10), on macOS, Windows and Linux: the
   window's buttons — macOS's at the top left, the app's own at the top
   right on Windows and Linux — never cover a tab, a button or the folder's name, with the side
   bars open or closed, two panes, a narrow window; the empty part of the
   window's top row, of the tab bar, the side bar's head and the ribbon drag the window, and a double
   click there maximizes it (it no longer makes a new note); on Windows the
   buttons minimize, maximize and restore, and close with the tabs saved;
   a note's popout keeps its title bar. Level: H; E: `frame.spec.mjs`
   (forced frames); A (the app on macOS and on Windows: dragging, snapping
   to an edge, Win+arrows, full screen on the Mac).

## 3. Writing and reading notes

1. Note 01 in Leitura: the callout with its own title, the folded callout
   that opens on a click, the nested callout, the footnote, the hidden
   `%%` comment, the tag as a pill, KaTeX, the table. Level: H.
2. Note 04 in Editar: on an empty line, `/` opens the menu with Básico,
   Listas, Destaques and Inserir; typing `data` leaves "Data de hoje", and
   Enter writes today's date; ⌘Z takes it back. Level: H; E:
   `notes.spec.mjs` (the date written at the end, and gone after ⌘Z).
3. Note 02: every link leads to its note, a `#heading` to its heading; the
   embed shows "Editar ao lado". "Incorporar só um bloco": the embed
   `#^atomica` shows the third finding alone, not the whole note (spec Q3,
   Q21). Level: S (the links, `fixtures/block/`), H; E:
   `blocks-ids.spec.mjs`.
4. Note 18 in Leitura: `![Diagrama|320](assets/diagrama.svg)` is shown
   320 px wide, from the folder; dragging its corner writes the new size on
   that picture, and the example of it in the heading's code is left as it
   is. Level: H; E: `notes.spec.mjs`. Caught: the picture was asked of the
   window's own address before the folder's, drawn 0 px wide (the size after
   an alt text was not read), and its resize rewrote the example
   (2026-10-01). A right click on the picture — here, in its own tab
   (`assets/diagrama.svg`), on a card of the board — is Verso's menu:
   "Abrir em nova aba", "Abrir em nova janela", "Baixar imagem" (it lands in
   Downloads, the status line names it), "Copiar imagem", "Mostrar no
   Finder"; the board's export "Baixar" lands in Downloads too. Level: H, A
   (the download and the window); E: `menus.spec.mjs`. Caught: WebKit's own
   menu showed there, and its "Download Image" and "Open Image in New
   Window" did nothing (2026-10-06).
5. A picture whose file name has an accent (`assets/gráfico.svg`) shows from
   the folder. Level: H; E: `notes.spec.mjs`. Caught: the renderer
   percent-encodes the address, and the window asked the core for
   `gr%C3%A1fico` (2026-10-01).
6. A note changed on disk while text typed in its tab is unsaved: both
   versions are shown, and the disk's stays (invariant 11); *Guardar os
   dois* keeps the disk's under the name and the tab's text in a copy
   beside it, named as sync names a conflict's copy. Level: H; E:
   `notes.spec.mjs` (a text file's, `tabs.spec.mjs`).
7. A note embedded with `![[Note]]`, in Editar, looks as it does in Leitura:
   its headings, its paragraphs one step apart, its pictures within the
   pane, and the text around it wrapped at the pane. Level: H; E:
   `notes.spec.mjs`. Caught: the embed's line breaks drawn as empty lines,
   its headings in the editor's type, and a picture wider than the pane
   pushing every line of the note past the right edge (2026-10-02).
8. A long note scrolled in Leitura to a heading, then Editar, then Leitura:
   the heading stays at the top. Level: H; E: `notes.spec.mjs`. Caught: the
   switch kept the scroll offset, and the editor showed another part of the
   note (2026-10-02).
9. A note with a paragraph and a list, in Leitura and in Editar: the text
   starts and ends at the same place and the list has the same line height.
   Level: H; E: `notes.spec.mjs`. Caught: Editar's text 7.5 px further right,
   its lines 113 px longer in a wide window (`100ch` in the interface's
   font), its list looser (2026-10-02). With properties, the lines above
   and under them end at the text's right edge, at every **Largura do
   texto**; E: `chrome-polish.spec.mjs` (they stopped 40 px short,
   2026-12-10).
10. Note 05 in Editar (ADR 0061): the pointer over a paragraph shows `+`
    and ⋮⋮ in the margin, left of the text, and an outline round the whole
    paragraph; ⋮⋮ dragged below the lists moves the paragraph whole, and
    one ⌘Z puts it back; "Terceiro passo" dragged to the top renumbers the
    list 1, 2, 3; "Maçã" dragged to the right under "Fruta" nests there;
    Esc mid-drag drops nothing. ⋮⋮ clicked: Transformar em › Título 2,
    Duplicar, Copiar link do bloco (a `^id` written once), Excluir. ⌘⇧↓
    and ⌘⇧↑ move the block at the caret, past a whole list; ⌘D duplicates
    it; ⌘/ opens "Transformar em". `+` opens `/` on a new block, and Esc
    takes it back; on a list item, the new block is the next item. `[] `
    becomes `- [ ] `; `/recolh` offers "Recolhível". Settings › Editor:
    "Alças dos blocos" off hides them; "Enter começa um bloco novo" on
    makes Enter write a blank line and Shift-Enter a line break. In the
    search field, ⌘⇧↑ is the field's own. An empty line shows the `+`
    alone: it writes a `/` there, apart from its neighbours, and Esc takes
    it back. Level: H; E: `blocks.spec.mjs`; U: `test/blocks.test.mjs`.
11. Note 01, "Tabelas no Editor", in Editar (ADR 0064): a table is drawn as
    a table with the caret in it or not; `/tabela` makes one whose empty
    header takes the keys; Tab, Enter, the arrows and Esc as the note says;
    the `+` under and beside it add a row and a column; right click on a
    cell: insert, delete, align (`:-:`), and the same tools in the
    formatting bar while a cell has the focus, the column's alignment
    pressed; a `|` typed is written `\|`; ⌘Z in
    a cell undoes the last step. A table inside a list stays text. Level: H;
    E: `tables.spec.mjs`; U: `test/table.test.mjs`.
12. Same table: drag the right edge of a header cell wider, in Editar; Leitura
    shows the column as wide, and so does the note opened again; the file
    does not change (ADR 0064 point 6). Level: H; E: `tables.spec.mjs`, "a
    column dragged wider…" and "a column dragged in Reading…".
13. Note 02, "Prévia ao Passar o Mouse" ([ADR
    0085](../adr/0085-hover-preview.md)): in Leitura, the pointer resting
    half a second on "as fórmulas do Guia de Sintaxe" shows a card with
    note 01, its heading marked at the top; away from the link and the
    card, it goes; a click in it opens note 01. "a descoberta da escrita
    atômica" shows the research note with the block `^atomica` marked;
    "Nova Ideia de Projeto" says no note answers yet, and no note is made.
    In Editar a plain hover shows nothing, and ⌘ (Ctrl) pressed shows the
    card. "Ver a prévia do link sob o cursor" from the palette, the cursor
    in a link: the card is a dialog with the focus, and Esc gives the focus
    back. Settings › Editor › "Prévia ao passar o mouse" off: no card on a
    hover, the command still opens one. A row of the Links panel, a node of
    the graph and a card's name on "Board de Demonstração" show their
    notes. Level: H; E: `preview.spec.mjs`; U: `test/preview.test.mjs`.
14. Note 02, "Menções sem link" ([ADR 0089](../adr/0089-linking-unlinked-mentions.md)):
    open "Lia Torres" (⌘P), right panel › Links: under "Menções sem link",
    the row of note 02 with the words around the name; "Linkar" writes
    `[[Lia Torres]]` into the "Experimente" callout and the row goes, the
    note now among the backlinks. On a seeded folder: a mention in another
    case or an alias is written `[[Name|text]]`; "Linkar todas" shows the
    plan as a diff, a list a keyboard reaches, and skips by name a note
    changed meanwhile; a mention that moved is refused and the list drawn
    again; in a note open in a tab, ⌘Z undoes the link; a note live with
    someone else takes it through its room; a reader sees no button and no
    mention inside a secret block. Level: S (the tutorial note), U
    (`cargo test -p verso-core mentions`, `test/mentionLink.test.mjs`), H;
    E: `mentions.spec.mjs`. The same note's "Sugestões enquanto escrevo"
    (item 5, revised 2026-10-15): Settings › Editor › "Sugerir links
    enquanto escrevo" is off; turned on, in a note of your own typing a
    note's whole name (or an alias) shows "Ligar a [[Nome]]" at the cursor,
    Tab or Enter writes the link, Esc or typing on dismisses it and the name
    is not offered again in that paragraph; nothing shows inside code, a
    link or the properties header, nor for the note itself; on a phone the
    chip is tapped. Revised 2026-10-20: typing the start of a name (three
    letters, a capital first word: "Por", "Porto C") lists up to five notes
    and aliases that begin with it, arrows choose, Tab or Enter writes the
    link over the typed words, Esc dismisses the list for that word; the
    whole-name chip stays after a space or a comma until the next word
    starts, and Tab then links the name without the space. And, on by
    default (Settings › Editor › "Citar uma nota com @"), `@` at the start
    of a word opens the `[[` note list: choosing writes `[[Name]]` over the
    `@` and what was typed, Esc leaves the text, `fulano@mail` and code,
    links, math and tags never open it; the `[[` list wins over the `@`
    list, which wins over the partial list. Level: S, U
    (`test/linkSuggest.test.mjs`, `test/linkSuggestPartial.test.mjs`, with
    the 10,000-note benchmark), H; E: `typing-links.spec.mjs`.
15. Note 22 (ADR 0088): in Leitura each `dice:` code is a die button named
    "Rolar 1d20+5" and so on; a click, or Tab to it and Enter, shows the
    total, each die and what was added in a card beside it, with "Rolar de
    novo", and the status region says it (*1d20+5: 17 — 12 mais 5*);
    `dice: 1d20*2` stays code. "Quem aparece na estrada?" gives one row of
    the `d6` table, its link to Capitão Ruy opening with a click; "O tempo
    hoje" one item of the list. In Editar the dice off the caret's line are
    dice too. The note in Fonte afterwards: its text as before, nothing
    written. ⌘⇧P › "Rolar dados…": `2d6+1` and Enter rolls; `1d20*2` says
    Verso does not read it. `dice: 3d6!` rolls one more die for each 6,
    and `dice: d%` is a d100. Level: H; E: `dice.spec.mjs`; U:
    `test/dice.test.mjs`.
16. Note 22, "O segredo do mestre" ([ADR 0087](../adr/0087-secret-blocks-hidden-from-readers.md)):
    in Leitura the `[!secret]` callout has a lock and *Visível para quem
    tiver o arquivo* in its title (a folder of this computer hides
    nothing). *Ver como leitor*, beside Ler and Editar, shows the note
    without the block, a strip saying *Vendo como um leitor* with *Ver a
    nota inteira*, which brings it back; Editar leaves the reader's view.
    In Editar, `/` › Destaques › *Segredo* writes `> [!secret] ` and says
    it is no encryption. A note with no secret block offers no toggle.
    Opening and toggling write nothing. Level: H; E: `secret.spec.mjs`;
    U: `test/secret.test.mjs`.
17. Note 11 in Editar, dark theme ([ADR 0061](../adr/0061-blocks-in-edit-mode.md)
    item 9, revised 2026-11-07): ⌘A, then a drag from the top to the end:
    every line shows its Markdown (`>`, `#`, `**`, `[[ ]]`) and nothing
    moves up or down — the blank lines between blocks stay thin gaps, the
    headings keep their places, the paragraph under the pointer has no box
    inside the selection. The caret clicked into a heading, or onto a `---`
    divider, moves nothing either; the caret on a blank line makes it a
    full line. The selection is one even shade, light and dark, over gaps,
    spaces and line ends, and starts where the headings' text does though
    the first line is a quote; over a code block it shows on the code.
    Level: H; E: `selection-spacing.spec.mjs`. Caught: a select all made a
    400 px note 492 px tall, and painted two shades in WebKit (2026-11-07).

## 4. Organizing: properties, bases, daily notes

1. `Projetos.base`: the six views (table, kanban, Cards, list, calendar, map);
   only the notes of `projetos/`; the formula's column and the budget's sum;
   the kanban in a column per status; the calendar back in September 2026
   shows the three projects. Level: H. Caught: with no filter the base
   listed the whole vault (`ae5f6b2`).
2. Note 14: the embedded view and the `base` block listing the daily notes.
   Level: H.
3. ⌘⇧D (⌘D until 2026-10-06, ADR 0061): `Diário/<today>.md` is made from `Templates/Diário.md`, `{{title}}`
   and `{{date}}` filled. Level: S (the folders), H; E: `notes.spec.mjs`.
   Caught: the notes said `daily/` and `templates/`, which the app does not
   use by default (`ae5f6b2`).
4. Right panel (⌘⌥→) › Calendário: 24 and 25 September and today underlined,
   as days with a note; a click picks a day, and *Nota do dia* or *Criar a
   nota do dia* under the month opens or makes its note, as a double click
   does (ADR 0127). Level: H; E: `notes.spec.mjs`, `calendar.spec.mjs`.
5. The typed note (note 13, ADR 0052): `Personagens/Capitão Ruy` shows
   "Tipo: Personagem" above its properties, the schema's properties first
   under their labels, `nível: alto` underlined, "Primeira aparição" an
   empty date row; opening it writes nothing; a date picked there goes at
   the end of the frontmatter; "Abrir o schema" opens `Tipos/Personagem`.
   A property added to the schema shows, empty, in both notes, and no file
   changes. A copy of the schema's note makes both notes say the two
   schemas share the name; `type:personagem` in the search lists the two.
   In English, "Type: Character". Level: S (`crates/verso-core/tests/typed.rs`,
   `fixtures/schema/`), H; E: `typed.spec.mjs`.
6. Note 12, "Começar uma nota nova por um template" (ADR 0068): ⌘N shows
   "Começar com" under the title — Em branco, Diário, Nota de Reunião, Novo
   Projeto, Semanal; "Nota de Reunião" fills the note, `{{title}}` and `{{date}}`
   replaced; Em branco, Esc or typing put the list away and write nothing;
   the arrows move along the list. A folder whose note sets
   `items_template` makes the note from it, with no list. Level: H; E:
   `templates.spec.mjs`.
7. The infobox (note 13, "O Infobox", ADR 0086): `Lugares/Porto Cinzento`
   shows its properties as a card at the right of the text, in the
   reading view and in Edit mode — the harbour's picture at its head (a
   screen reader reads "O Porto Cinzento visto do farol", the link's
   alias), "Tipo: Lugar", Mapa, Região, Perigo, Habitantes and Governante
   in that order, "Outras propriedades (2)" folded below; opening it
   writes nothing. A habitant is a link that opens the person's note;
   "Adicionar link…" offers the folder's notes and writes the one picked
   as a quoted wikilink. A narrow window (or a split pane) puts the card
   above the text, folded to the picture and three properties, with
   "Mostrar todas as propriedades". In Edit mode a value changed in the
   card reaches the file. Level: S (`crates/verso-core/tests/typed.rs`,
   `fixtures/schema/infobox`), H; E: `infobox.spec.mjs`,
   `test/infobox.test.mjs`.
8. The map (note 14, "O Mapa", ADR 0094): *Projetos.base › Mapa* draws the
   world outline shipped with the app and three pins — São Paulo, Lisbon,
   Recife; a pin's click opens its project, resting on it shows the note;
   below, "Lugares do mapa" lists the three in the view's order with their
   coordinates, each reached by Tab and opened with Enter. Nothing is asked
   of the network. *Ajustes › Fundo dos mapas* offers OpenFreeMap by name,
   off; a base naming its own `mapTiles` says "Esta base pede o fundo do
   mapa a …" and fetches nothing until *Aprovar*. A right click on the map:
   "Copiar coordenadas", "Usar como centro da visão", "Usar este zoom na
   visão". Level: S (`crates/verso-core/tests/demo_base.rs`,
   `tests_map_tiles.rs` of the server), H; E: `base-map.spec.mjs`; U:
   `test/baseMap.test.mjs`.
9. Regular expressions (note 14, "Expressões Regulares nas Fórmulas"): the
   *Mês* column of *Todos os Projetos* shows `09/2026` for the three
   projects — evaluated by the core, not by the harness, which leaves a
   formula empty. Level: S (`crates/verso-core/src/bases/tests_regex.rs`,
   `crates/verso-core/tests/demo_base.rs`), A.
10. The embedded *Todos os Projetos* of note 14 has the view's tools; a
    sort added there is written to `Projetos.base` and the rest of the file
    is kept. `html()` in a base draws HTML, cleaned (no script, no
    `onerror`). Level: H; E: `base-map.spec.mjs`.
11. Periodic notes (note 12, "A Semana, o Mês, o Trimestre e o Ano", ADR
   0093): "Nota desta semana" in the palette makes `Diário/<gggg-[W]ww>.md`
   from `Templates/Semanal.md` — `{{date}}` the week's Sunday, the seven
   days by `{{date+Nd:…}}`, `{{saturday:DD/MM}}` — and "Nota deste mês"
   makes `Diário/<YYYY-MM>.md` with its name as a heading; the quarter and
   the year are not offered until turned on in Settings › Notas
   periódicas. In `2026-W42`, "Nota periódica anterior" goes to `2026-W39`,
   skipping the weeks with no note, and says when there is none before;
   the tab's menu has both. In the right panel's Calendário, the "Sem."
   column numbers the weeks — "Semana 42 de 2026" makes or opens its note,
   week 39 of September is marked —, the month's name makes or opens the
   month's note; ← from a week's first day reaches its number. Settings ›
   Notas periódicas says "Desta máquina" until the first change, which
   writes `periodic` into `.verso/settings.json` with the daily folder;
   a format with a token Verso does not read (`HH`) is refused, naming it,
   and nothing is written; a changed format says the notes of the earlier
   one are no longer found. A folder with `.obsidian/daily-notes.json` is
   offered "Usar os ajustes do Obsidian", which writes them into the
   folder's settings and leaves `.obsidian/` as it was. A reader opens
   week 39 and is told week 42 does not exist yet. Level: S
   (`crates/verso-core/tests/periodic.rs`, `crates/verso-fs/src/obsidian.rs`,
   `app/src-tauri/src/tests_periodic.rs`), U (`test/periodic.test.mjs`), H;
   E: `periodic.spec.mjs`. A in the app: the two Obsidian files read from
   disk, a placeholder of them, and two synced devices making the same week
   offline (`docs/reference/manual-checks.md`).

## 5. Finding

1. ⌘K `tag:projeto`: the two projects with the tag, and the template
   `Novo Projeto`, which carries it too. Level: A (the core's search).
2. With the focus outside the editor, ⌘⇧H: "Localizar e substituir no
   cofre…"; ✓ shows the plan, note by note; "Deixar como está" writes
   nothing. Level: A.
3. "Grafo do cofre": the graph and its controls as note 15 names them.
   Level: H.
4. ⌘K `busca navegação`: note 09 comes first, found by its file name,
   before the notes that only say the words; the × at the end of the field
   clears the words and the tree comes back, as Esc does. Level: A (the
   core's search); E: `search.spec.mjs`.

## 6. Files

1. Click the title of an open note and rename it: the plan lists every note
   and board that points to it; "Atualizar links" rewrites them — the boards'
   cards and a relation in a frontmatter included — and the backlinks panel
   shows them at once. Level: A (the core's rewrite); E: `notes.spec.mjs`,
   the window's side — the notes and the board rewritten, the panel at once;
   the relation in a frontmatter is followed by hand. Caught: the renamed
   note showed no backlinks until reopened (`bf12a4d`).
2. The PDF: its bar as note 18 names it; select a line, "Citar seleção nas
   anotações": `assets/manual-verso — Anotações.md` holds the quote, linked
   to its page. Then, in a longer PDF: leave it at some page with a zoom,
   close the tab and open it again (as it was left); the side panel's four
   tabs; follow a contents line and come back with the arrow; mark a passage
   in a colour, recolour it and erase it from its menu; bookmark a page; the
   note beside the PDF holds each, and the PDF's own file does not change.
   Level: A; E: `pdf-reader.spec.mjs` — all of the above, the search's list,
   the printed page numbers, scrolling modes and page colours, a password, a
   long file read by pieces, two PDFs side by side, and the one-row bar of a
   narrow pane and a phone.
3. F2 renames the open note — right after a click on its row in the tree
   too — and the row of the tree that has the keyboard focus; in an editor or
   a field, F2 is theirs. Level: H; E: `tabs.spec.mjs`, the open note after
   a click on its row; the row with the keyboard focus and a field by hand.
   Caught: after a click, F2 did nothing (2026-10-01). After a click on a
   row, ↓ and ↑ walk the tree from it, and F2 still renames the open note;
   a row reached by the arrows takes F2 itself, in place. E:
   `tabs.spec.mjs`, both engines. Caught: the arrows worked after a click
   in Chromium only (2026-10-08).
4. A click on a file of the tree opens it in a preview tab, its title in
   italics, which the next click replaces; a double click keeps it
   ([ADR 0059](../adr/0059-tabs-preview-pinned.md)). Level: H; E:
   `tabs.spec.mjs`.
5. The top row's ‹ and ⌘[ step back through the notes clicked in the tree, though one
   preview tab showed them all; ⌘] steps forward. Level: H; E:
   `tabs.spec.mjs`. A note renamed meanwhile is stepped back to by its new
   name; one deleted leaves the trail. Caught: the trail held tabs, and a
   replaced preview tab left no way back (2026-10-01).
6. With a question on screen (Settings, a plan), the menu's ⌘W closes
   nothing behind it; with no tab left, ⌘W closes the window. Level: H (the
   question); E: `tabs.spec.mjs`; A (the window).
7. Note 07, "Vários de uma vez" (ADR 0048, revised 2026-10-07): ⌘-click two
   notes of the tree and ⇧-click a third — the rows between are selected;
   Esc clears; a plain click opens. Drag the selection onto a folder: they
   move together, and a note linking to them by path shows in one plan. The
   selection's menu: "Mover para…", "Copiar caminhos relativos", "Mover para
   a lixeira" asked once. Level: H; E: `tree-selection.spec.mjs`; S:
   `crates/verso-core/tests/workspace/rename.rs`.
   Files only in iCloud (ADR 0043, decided 2026-11-11): a selection with
   evicted files dragged onto a folder says *Baixando N arquivos do
   iCloud…*, then moves all of them; one that cannot come down stops the
   move and is named (*Não foi possível baixar do iCloud: …*). Level: H for
   the window, A for real iCloud; E: `tree-cloud-files.spec.mjs`; by hand,
   the check in `manual-checks.md`.
8. Note 07, "Criar" (ADR 0070): a new note named `CON`, `Reunião: pauta`,
   `Ideia?` or `a\b` is not made (`nota.` is: its file is `nota..md`); the status bar says Windows cannot keep that name.
   A rename to such a name is refused the same way. Level: H; E:
   `prompts.spec.mjs`; S: `crates/verso-fs/tests/ops.rs`.
   Beside `Nota`, a new note `nota` is not made either, and the status
   bar says a Mac or Windows would keep only one of the two; renaming
   `Nota` to `nota` works (spec Q8, decided 2026-10-12). Level: A (the
   harness does not refuse it); U: `crates/verso-fs/tests/ops.rs`,
   `crates/verso-core/tests/workspace/rename.rs`.
9. Note 07, "A Visão de Pasta": open a folder with its chevron and close
   another; open the app again — the tree is as it was left. A folder of
   thousands of notes opens with its top-level folders closed. Level: H;
   E: `tree-big.spec.mjs` (`?vault=big`, both engines), which also pins
   the rows' cost: no inline SVG, four elements a row, a closed folder's
   rows let go, one row marked as the open note, and a long name ending in
   "…" inside its row. Tab into the tree: the focus ring shows on all four
   sides of a row, inside it (by eye, both engines; caught 2026-10-08: the
   folders' containment cut it).
10. Note 07, "Arrastar e Soltar", on a touch screen: a swipe over the tree
   scrolls it and moves nothing; a finger held on a row and lifted opens
   its menu; held and then moved, it drags the row into a folder. Level: H
   (touch moves only in Chromium); E: `touch.spec.mjs`.
   Drag a note, then a selection of two, into a folder, and press ⌘Z
   (or Edit › Undo) with the focus still in the tree: they go back where
   they were, together, and the status bar says *Movimento desfeito*;
   ⌘⇧Z moves them again. Click into a note's text and ⌘Z: the note's text
   is undone, the move stays. Level: H; E: `tree-selection.spec.mjs`.
11. Note 07, "A Lixeira" ([ADR 0080](../adr/0080-the-trash-with-expiry-and-restore.md)):
   delete a note, make another with its name, and open the trash from the
   palette ("Abrir a lixeira"), from the tree's right-click on empty space,
   or from *Ajustes › Arquivos e links*, where the trash shows beside the
   folder's space: the list has a header row, the note with when and where
   it was; "Restaurar" puts it beside the new one as `<nota> (restaurado
   <data>).md` and says so; *Manter arquivos apagados por* "7 dias" removes
   at once what was deleted longer ago; "Apagar agora" and "Esvaziar a
   lixeira" ask in the page with the size. Level: H; E: `trash.spec.mjs`
   (also at a phone's and a tablet's size); S:
   `crates/verso-core/tests/trash.rs` (the sweep's guardrail, the quota's
   guard), `crates/verso-fs/src/trashbin/tests.rs` (no symlink followed);
   A: the files on disk and the log's lines (`manual-checks.md`).
   Amendment 2026-11-01 (I5): on a server whose bin cap (`VERSO_TRASH_MAX`) a
   folder passes by itself, "Mover para a lixeira" adds *Atenção: isto tem …,
   mais que o limite da lixeira do servidor … sem poder ser restaurado*; it
   stays in the bin a day at least (E: `trash-cap-warning.spec.mjs`; S: the
   `due` and server-sweep tests).
12. Note 07, "O Histórico de Versões" ([ADR 0091](../adr/0091-version-history.md)):
   open a note, type a line, wait for its save, and open *Histórico de
   versões* from the palette, the tab's menu, the tree's menu or the clock
   in the status bar: the list has a header row, the edit named *(este
   computador)* at this computer's time, the note as it was below it;
   choose the older one — the diff shows the line typed as `- `; "a versão
   anterior" says the first has none; *Restaurar esta versão* asks, then
   says *Versão de … restaurada.*, and the editor shows the old text, a
   *restauração* on top of the list. Changed by another program while the
   diff is open, the restore writes nothing and says so. *Copiar como nova
   nota* makes `<nota> (versão <data> <hora>).md` beside it. Level: H; E:
   `history.spec.mjs` (also the reader without a history, a restore over a
   live note through its room, a synced folder with its server out of
   reach, and at a phone's and a tablet's size); U:
   `app/ui/test/history.test.mjs`; S: `crates/verso-core/tests/history.rs`
   (the guardrail: a restore writes exactly a version's bytes, thinning
   never removes the newest, nothing lands in the folder),
   `crates/verso-index/src/history_tests.rs` (thinning with a moved clock),
   `crates/verso-server/src/tests_history.rs` (the server's: roles, rooms,
   renames, the console); A: the history file outside the folder and a
   room's restore in two browsers (`manual-checks.md`).
13. The folder switcher (the button with the folder's name): each recent
    folder but the open one has a **×**, named "Ocultar “<name>” da lista"
    (a 44 px target on a phone); it takes the folder off the list, says so
    in a notice with the way back, and nothing is deleted. Closed and
    opened again it stays off. *Settings › Files and links › Show hidden
    folders* brings them all back. Level: H; E: `folder-switcher-hide.spec.mjs`
    (also at a phone's and a tablet's size); U: `hiddenFolders.test.mjs`;
    A (the real folder list of the app).
14. Drag a file from the Finder or Explorer onto the tree, a folder in it
    and its empty part: in the desktop app the folder under the pointer
    is marked while the drag is over it, the file is copied in by the app
    itself (up to *Settings › Files and links › Largest imported file*, a
    200 MB PDF with the limit raised) and the status line says it, a name
    taken getting `(2)`; a file past the limit is named there and in a
    notice that stays until closed, whose **Mudar o limite** opens the
    setting with its field focused. A file dropped on a
    note's text or on a board is taken in as before (32 MB). Level: A (the
    real drag on macOS and Windows: Tauri's drag-and-drop events replace
    the page's drop there); H for the window's side; E: `drop-host.spec.mjs`
    (the harness plays the host); S: `app/src-tauri/src/tests_pick.rs`
    (the host keeps the paths, the window gets names).

## 7. The web

1. `Web/jsoncanvas.org.md`: the bar (back, forward, reload, the address);
   "Ver página" and "Ver nota" switch. Level: A.
2. `Web/Cartão de visita.html`: the page with its own style, in Página;
   its source in Fonte. Level: A. Caught: the page was blank — served as
   bytes, which `nosniff` kept the frame from showing (`bf12a4d`).
3. "Desenho do Excalidraw" opens on its drawing, to look at — no tools —
   with "Converter em board" and "Ver o texto" over it; "Ver o texto" shows
   the note's text, "Ver o desenho" brings the drawing back, and the file is
   not written. "Converter em board" shows the board to be made, and "Criar
   o board" makes `Desenho do Excalidraw.canvas` beside it. Level: H, A; E:
   `board-drawing.spec.mjs`.
4. In `Web/jsoncanvas.org.md`'s page, and in a link opened in its own
   window: type in a field of the site, then ⌘A, ⌘Z and ⌘⇧Z act in that
   field, once each, and nothing in the note behind changes. Level: A (the
   site's web view is the host's; review `board.md`, second reading,
   finding 1).
5. With a note whose embedded site is on screen: ⌥⌘I opens the console,
   ⌘W closes the tab, and quitting asks the window to save first. Level: A
   (the window's child web views are the host's), U (`cargo test -p
   verso-app`). Caught: a window holding a site no longer counted as one
   of the app's — "current webview is not a WebviewWindow" — and its menu
   went deaf.
6. A page behind an overlay (ADR 0056, revision of 2026-11-12): with
   `Web/jsoncanvas.org.md` on *Ver página*, open the quick switcher (⌘P),
   the palette, a menu and the folder switcher in turn: the page stays in
   sight behind each, still — a picture of itself, which takes no click —
   and nothing flashes; closed, the live page is back where it was and
   scrolls and clicks again. The same with an embedded page of a site that
   refuses frames, half scrolled out of its pane. Level: H, A; E:
   `web-snapshot.spec.mjs`; U: `test/webSnapshot.test.mjs`, `cargo test -p
   verso-app tests_web`. Caught: the page vanished while any overlay
   showed (the maintainer, 2026-11-12).

## 8. The board's file

1. Opening a board writes nothing; moving a card changes only its `x` and
   `y`. Level: U (the model), A.
2. A card's sharp corners and an elbow arrow come back as they were after the
   board is opened again, the arrow bound to its cards. Level: U. Caught:
   the panel's style was not saved (`7335eb0`).
3. A drawing sent behind a card (⌘⌥[) stays behind it when the board is
   opened again: the file keeps its place among the cards (`under`).
   Level: U (the model), H; E: `board-practice.spec.mjs`. Caught: it came
   back over the cards (2026-10-01).
4. A card moved and the tab closed at once: the move is saved, not lost.
   Level: H; E: `board-file.spec.mjs`. Caught: the save waiting in its delay
   was dropped with the tab (2026-10-01).
5. The board's file changed on disk (by Obsidian) while nothing is unsaved:
   the board is drawn again from it; changed here too, both versions are
   shown and nothing is written over the disk; *Guardar os dois* puts this
   board in a copy beside it. Level: H; E:
   `board-file.spec.mjs`. Caught: an open board never followed its file
   (2026-10-01).
6. A canvas written in another layout (one line, or Windows line endings):
   the first edit shows the rewrite as a diff and asks; "Deixar como está"
   writes nothing. Level: H; E: `board-file.spec.mjs`.
7. A canvas saved by a later Verso (`verso.version` 2) opens to look at only:
   a drag writes nothing. Level: H; E: `board-file.spec.mjs`.
8. A card moved and the move undone (⌘Z) before the save: the tab closes
   clean, nothing written. Level: H; E: `board-file.spec.mjs`.
9. A Markdown text card (ADR 0057, 2026-10-23): the toolbar's *Text card*
   button, and a double click (a double tap on a phone) on an empty spot of
   the board, ask for a text and add a card there; a `dice:` code in it is a
   die. A double click on a card still edits that card; with *Settings ›
   Board › Double click on the board creates* on *Drawn text* an empty spot
   writes Excalidraw's drawn text; a reader's double click does nothing.
   Level: H; E: `board-text-card.spec.mjs`.

## 9. The practice board

1. The outline lists the lessons in order; each is legible when shown whole.
   Level: H.
2. Lesson 4: ⌘⌥C on the red balloon, ⌘⌥V on another: the style is pasted.
   Level: H.
3. Lesson 6: ⌘-drag round the robot, ⌘G, drag: it moves whole. Select the
   fruit, right click › "Envolver a seleção num quadro": a frame "Frame";
   double click its name, rename it: the outline says the new name; the file
   holds the group with it. Level: U (the outline), H; E:
   `board-practice.spec.mjs`, the frame and its name. Caught: the outline
   kept the old name (`bf12a4d`), and again for a name typed over the frame,
   which Excalidraw changes in place (2026-10-01).
4. Lesson 7: ⌘⌥] brings the circle to the front, ⌘⌥[ sends the square to the
   back; ⌘] and ⌘[ one step. Level: H; E: `board-practice.spec.mjs`, ⌘⌥]
   and ⌘⌥[. Caught: ⌘⌥] and ⌘⌥[ did nothing on a Mac (`bf12a4d`).
5. Lesson 8: "Nota ou arquivo" › the welcome note: its card, painted with
   Fundo; double click the text card: "Texto do cartão (Markdown)"; the
   edit is saved in the file. Level: H; E: `board-practice.spec.mjs`, the
   text card.
6. Lesson 9: ⌘⇧L locks the vase (a drag leaves it); ⌘' shows the grid.
   Level: H.
7. Lesson 10: the Flecha from Alpha to Beta binds both; "Promover a relação"
   › `inspira` › the diff › confirm: the arrow shows `inspira` at once;
   Projeto Alpha holds `inspira: "[[Projeto Beta]]"`; the edge keeps its
   label and relation. Level: H (the board), A (the note written); E:
   `board-practice.spec.mjs`. Caught: the label stayed invisible until the
   board was opened again (`bf12a4d`).
8. Lesson 11: ⌘F `tesouro` finds it, as typed; the view stays put while the
   board saves. Level: H; E: `board-practice.spec.mjs`. Caught: the field
   corrected the word, and every save moved the view back to the first match
   (`bf12a4d`).
9. Lesson 12: "Fundo da tela" in the ☰ menu; the board's JSON in Texto.
   Level: H.
10. Lesson 8, pictures: drop a picture on the board (or paste one): a card
    where it was dropped, the file copied into the attachments folder, no
    picture in the canvas JSON; drag a note from the tree onto the board: a
    card, no new tab; "Inserir" in Excalidraw's toolbar opens a menu whose
    "Imagem ou PDF do computador…" picks pictures from the computer; a `.zip`
    dropped says only pictures and PDFs. A picture card shows the picture
    alone, no frame or title. Selected, "Recortar" in the top-right tools
    opens the crop: a corner dragged, "Aplicar" shows that part, the card at
    its proportions, the node's `verso.crop` written and the picture's file
    untouched; "Restaurar original" takes it off. Right-click menus, the
    board's and the window's, never show two lines together. A note card
    selected and right-clicked a moment later shows the board's menu, and a
    picture card the window's picture menu
    (`menus.spec.mjs`; caught 2026-10-08: the entered card took the click
    and no menu opened). With the side bar open and the window not
    wide, the search and the Outline in the middle of the footer; on a
    narrower board — the outline open too, a tall narrow window, both side
    bars open — Excalidraw's toolbar at the foot of the board and Verso's
    tools at the top right, apart; every tool always whole. Level: H (drag from the tree and the system's
    chooser), A; E: `board-images.spec.mjs`.
11. Arrows: the arrow tool from a point of one card to a point of another:
    each end stays aimed at its point, on the card's outline (its head
    shows), under the cards, while a card is dragged and when the board
    opens again; from middle to middle, the sides that face each other. The
    file's edge holds the sides it meets and, under `verso`, the points;
    Obsidian draws it from those sides. A rectangle drawn, and an arrow
    from its middle to a picture's middle: the head at that point, over the
    picture; the board closed and opened again, the picture dragged, the
    arrow follows it. With "Setas soltas" on (the
    "Inserir" menu), the same drag leaves a free arrow attached to neither.
    The line tool across a card: one line, drawn over the card as it is
    drawn, never doubled. With the arrow tool held, the hint line under the
    toolbar names ⌘ and "Inserir › Setas soltas" (only the menu on a touch
    screen), and says when Setas soltas is on. Level: H; E:
    `board-arrows.spec.mjs`.

12. Lesson 13, maps (ADR 0090, amended by ADR 0121 item 2 on 2026-11-19):
    select the picture, "Fazer uma cena", "Sem grade" in the dialog: a
    scene round it, no grid drawn. (A map an earlier version marked with
    "Usar como mapa" — `"verso": {"map": true, "locked": true}` — is
    listed in the outline's "Mapas" with "Transformar em cena"; see the
    polish round's steps at the end.) Drag "Porto Cinzento" from the tree
    onto the picture: a pin, in the picture's group, never a card; "Fixar uma nota aqui…" does the same in the
    middle of the view. Zoom out and in: the pin keeps its size and stays on
    its point; a click opens the note; the pointer rested on it shows the
    note in a card, and a finger held still on a phone does too; Tab walks
    the pins and Enter opens one, Delete removes it (⌘Z brings it back); the
    outline lists them in reading order as links. "Enviar para trás" and "Trazer para a frente" on any card reorder
    it in the file. A PNG of 16,000 pixels a side as a map: "Preparando o
    mapa…", then the tiles in view, never the whole picture (the app's log
    open; the memory of the window stays small); a JPEG of that size is drawn
    whole, with the note that says to save it as a PNG. On a server: a
    secret pin shows the lock "Oculto para leitores", "Ver como leitor" draws
    the board without it and nothing is written, a reader account sees no
    secret pin in the board, the search, the backlinks of its note or the
    synced file, and an exported picture asks about the secret cards. Level:
    H (the pins, the tools, the tiles on the harness's tile answers, the
    reader's board on its projection), A (the real tiles, the real server,
    a phone); E: `maps.spec.mjs`.
13. Lesson 14, a web page on a card (ADR 0057 point 10, ADR 0056): the
    card of `example.com` asks first ("Permitir sempre"); the click checks
    the site, and a site that forbids framing says so in the card before it
    is approved ("Permitir mesmo assim" goes on). Approved, the page shows
    in a frame below a head with the origin; the board's drag and zoom keep
    the pointer until the card is entered (a click in its middle, or the
    "Interagir com a página" button), then the page scrolls and takes the
    clicks; "Sair da página", a click outside, or Esc with the focus on the
    head returns to the board. "Inserir › Página web…" asks for an address
    and adds a `link` node with `verso.page`; a plain link card is switched
    with "Mostrar página" / "Mostrar como link". A site that refuses shows
    "Este site não permite ser incorporado" and a link to a tab; the native
    clipped web view is never used in a board. The image export draws the
    card as its box with the origin. In a note: approving a site that
    forbids framing shows the warning first, worded for what this system
    does with it. Level: H (the card, the warning, the file), A (the frame
    inside the board's zoom and the card's clipping in WKWebView, WebView2
    and WebKitGTK; the real headers of a real site); E:
    `board-web-card.spec.mjs`, `web-embed.spec.mjs`.

14. Lesson 15, a data file on a card (ADR 0057 point 10, ADR 0106, ADR
    0103): the card of `npcs-da-campanha.json` shows the file's text, in the
    source editor's colours, scrollable once the card is entered; nothing
    is an empty box (a sound, an `.html`, a board or a base on a card says
    what it is). "Texto | Diagrama" in the head switches to the boxes and
    lines; the choice is `verso.view` on the node and survives closing the
    board, the data file is never written. The diagram takes the pointer
    only when entered ("Interagir com o diagrama"): a drag on its
    background pans it and the card stays; Esc, "Sair do diagrama" or a
    click outside returns to the board. "Abrir" opens the file's tab in the
    view the card shows. The card follows the file when it changes on disk.
    A file over 64 KB shows its first 64 KB and an ellipsis; over 20 MB or
    200,000 boxes the diagram says why and the text shows. With "Diagrama
    de dados" off the card is text only and has no toggle (the node keeps
    its view). The image export draws the card as its box with the name and
    the first lines of text. A `.yaml` has both views too. Level: H, A (the
    real drag in the board's zoom, WKWebView, WebView2 and WebKitGTK); E:
    `board-data-card.spec.mjs`; U: `board.test.mjs` (the mode, the 64 KB
    cut).

## 10. Settings, help, the command line

1. ⌘,: the sections as note 37 names them; Aparência's options; Terminal e
   agentes: the command's button (Instalar or Substituir; on Windows no
   button — verso.exe comes with the app) and the MCP snippets, which show
   the command the host would write; without Claude Desktop, "Baixar o
   Claude Desktop" opens its download page in the browser; Aparência's
   *Tom do escuro* (under *Temas*, beside the theme mode and above the cards) changes the dark theme's paper (Suave, Profundo,
   Penumbra), and the ribbon's buttons each have a switch, the gear none.
   Level: H; E: `settings.spec.mjs`, the sections and Aparência;
   `dark-tone.spec.mjs`, every palette and tone at 4.5:1 or more;
   `ribbon.spec.mjs`, a hidden button brought back. Aparência's
   *Temas* gallery (ADR 0100): four cards of Verso's (Papel, Sépia,
   Ardósia, Musgo), each a tiny page in that theme's own colours, the one in
   use marked; a click (or Tab and Space) uses a theme at once; *Copiar*
   makes "Cópia de …"; Verso's own have no *Editar*; *Editar* on one's own
   opens the *Construtor de tema* in a tab, the settings page stepping
   aside: a colour typed in changes the sample and the window at once, a
   low-contrast one warns, one under 3:1 is undone with a message,
   *Restaurar padrão* puts the draft back by keyboard; *Cancelar* (or
   closing the tab and *Descartar*) puts the look back, *Salvar tema* keeps
   it, and the settings page returns on the theme's card with the focus
   there; a theme exported from its card and imported again (the button, or
   the file dropped on the window) as it was; `assets/temas/Pergaminho.verso-theme`
   applies; a hostile file is refused with the reason; a folder's
   suggested theme is offered, shown as a card, and never applied by itself.
   Level: H, A (the real file save: the host's download; the builder's tab
   in the phone layout); E: `appearance-themes.spec.mjs`.
   Second step (ADR 0109): *Mais temas…*, under the gallery, opens a dialog
   with Verso's four and the catalogue's, a labelled search (name or author),
   filters by Modo and Superfície, each card drawn with the theme's own tokens
   and with its credit and link (Flexoki's names stephango.com/flexoki as a
   link); a click uses the theme (a theme of one side takes Verso's mode to it,
   said in the status), *Copiar* keeps the credit, Escape closes only the
   dialog, a full screen with *Voltar* on a phone; *Créditos e agradecimentos*
   lists the catalogue from the files' own credits; the *Construtor de tema*
   groups Base (open), Títulos, Código, Cores das callouts and Estrutura, one at
   a time on a phone, the sample page showing h1 to h6, code, a table, a tag and
   a callout of each colour; a heading colour under 3:1 is undone. A version 1
   theme looks exactly as before. E: `more-themes.spec.mjs`,
   `themes-v2-builder.spec.mjs`, `themes-v2.spec.mjs`.
2. "Relatar problema", in the status bar: the report, "Erros desta sessão:
   nenhum". Level: H; E: `settings.spec.mjs`.
3. The command line on the folder: `verso search <folder> reunião`;
   `verso backlinks <folder> "Projeto Alpha"` (its name, as a link names
   it, or its path); `--unresolved`; `--json`. Level: A. Caught: only a path
   was found (2026-10-01). With no `verso index` before, and after a note
   is changed, the search finds what is there now; `--unresolved` names no
   picture, PDF or base that is in the folder. Level: S
   (`crates/verso-cli/tests/commands.rs`). Caught: a folder never indexed
   had "no note found" (2026-12-23).
4. An agent on the folder through `verso mcp` (note 36): asked which notes
   have the tag `projeto` and what "Tour do Verso" shows, it lists them by
   tag and reads the board's cards and edges; `links` of a note with
   `relacionado: "[[…]]"` names the relation; `query_base` on
   `Projetos.base` gives the table's rows; what has a date in September
   2026 (`list_dates`) is what the calendar shows; on a board with a scene,
   it says the scene's doors, light and tokens and which cards are hidden
   from the players, and which lines of a note with `> [!secret]` are
   secret. Nothing in the folder changes.
   Level: S (`crates/verso-cli/tests/mcp.rs`), A (a client: Claude Desktop
   or Claude Code).
5. `verso <another folder>` with the app open (note 36): the folder opens
   in a window of its own, in the same app — one Verso in the Dock or the
   taskbar, never a second app. Level: S (`a_second_launch_hands_its_folder_to_the_running_app`,
   the host's tests), A (the installed app, on macOS and Windows). Caught
   2026-10-08: on macOS a second app started, with no window.
6. "Um servidor para todo o Verso" in Terminal e agentes (note 36): the
   switch "Esta pasta é visível para agentes" appears off; the snippets and
   the entry "Adicionar ao Claude Desktop" shows say `mcp --all`. With the
   folder marked, an agent's `list_folders` names it and its tools read it
   by `folder`; unmarked, it is gone from the list; with none marked, the
   agent says where to mark one. Level: H; E:
   `settings.spec.mjs`; S (`the_server_for_all_of_verso_reads_only_the_visible_folders`);
   A (Claude Desktop, with the app closed).
7. An update (note 38): from an installed version older than the newest
   release, Ajustes › Geral › Versão › "Verificar atualizações", then
   "Baixar e atualizar": the file's checksum and its signature are checked
   before anything is installed; a file whose signature is missing or does
   not verify installs nothing and says so. "Ver notas da versão" shows
   that release's news in the window's language, as plain lines — never
   the release page's download tables. A second folder of the same
   name added to Claude Desktop (note 36) gets `verso-<parent>-<name>`.
   Level: S (`an_update_installs_only_with_its_signature`,
   `a_folder_of_a_name_already_added_takes_its_parent_s_name`); U
   (`test/updateNews.test.mjs`); A (the first signed release, on macOS and
   Windows).
8. On Linux (note 36): the `.deb` installs `verso-app` and `verso` in
   /usr/bin, and Terminal e agentes says the command came with the
   package; an AppImage's "Instalar" puts `verso` in `~/.local/bin`; "Mostrar
   no gerenciador de arquivos" selects the file. Level: S
   (`scripts/check-linux-vm.sh --install`, the app opened on Ubuntu's
   desktop; `--webkit`, the suite on Linux's WebKit); A (Debian, Fedora,
   the AppImage).
9. The folder's settings (note 37, "Da pasta ou desta máquina"; [ADR
   0070](../adr/0070-what-travels-with-the-folder.md) items 1–2): in a
   folder just imported, Ajustes › Arquivos e links › "Ignorar pastas de
   build" says *Desta máquina*, and the folder holds no `.verso/`;
   turned off, it says *Da pasta* and `.verso/settings.json` appears with
   `"ignoreBuildDirs": false`; a star on a note adds it to `bookmarks`
   there; Organização › "Nome da nota da pasta" and "Favoritos" say *Da
   pasta* too. In a folder whose bookmarks this computer kept before, the
   first opening moves them into the file, once. Level: H; E:
   `folder-settings.spec.mjs`; U (`cargo test -p verso-core --test
   folder_settings`; the host's `tests_sync.rs`, "the folder's settings
   cross like a file and a conflict keeps both", against a real server;
   `npm test`'s `folderLayer.test.mjs`); A (two computers syncing one
   folder, by hand). A reader of a server's folder stars a note on this
   computer: "Favoritos" says *Desta máquina* for them, and the folder's
   file is not changed (decided 2026-10-12). Level: U (`npm test`'s
   `folderLayer.test.mjs`; `crates/verso-server/src/tests.rs`, "an
   invited reader"); A.
10. Notifications (note 38, "Notificações"; [ADR
    0084](../adr/0084-notifications-in-the-window.md)): a sync that fails
    is said once in a toast at the bottom right — "A sincronização
    falhou", its level a word and a mark — and again only when it is back,
    whose toast takes its place in the list; an error is announced at
    once, the rest politely. Level: H; E: `notify.spec.mjs`, "a sync that
    fails is said once".
11. The toasts: three at most, the newest on top; information leaves after
    6 s unless the pointer is over it; a warning stays; the keyboard
    reaches a toast and Escape closes it, the focus going back where it
    was; a toast never takes the focus. With Settings open a toast stays
    above it and its action works. On a phone the toasts are at the bottom,
    above the floating bar and the keyboard's bar, the whole width but the margins. Level: H; E: `notify.spec.mjs`, "the
    toasts" and "toasts sit above Settings" (phone and tablet too).
11a. Someone joining a note or text file (2026-10-27; amended 2026-10-28:
    the maintainer, "it should notify, but subtly"; a board's live line says
    who is there): Presença starts at "Só na lista", so no toast on any
    screen (it covered the table chat's box and last messages). The bell
    counts the join and the list says it; beside "ao vivo" in the note the
    newcomer's mark gets a ring for about 3 s (still and fading under
    reduced motion), and the status line says "Bia entrou na nota." once.
    Set Presença to "Aviso e lista" and the toast is back as before: in the
    window in front and on the tab that shows the file, at the top on a
    desktop (never over the chat's box nor the typing line), at the bottom
    above the keyboard's bar on a phone (T.6), and the system's notification
    when the window is behind and they are on. The same person back within
    ten minutes says nothing (no ring either); people already in the note
    when it opens say nothing. On 390x844 the bell does not cover the chat's
    composer. Level: H (unit: `presenceNews.test.mjs`, `whoRing.test.mjs`,
    `notify.test.mjs`); E: `notify.spec.mjs`, "presence".
12. The bell, before "Relatar problema" (on a phone, at the top of the
    pane): named "Notificações" or "n notificações não lidas"; it opens
    the centre, as the palette's "Notificações" does — newest first, each
    with its time in the computer's zone and its kind; opened, everything
    is read; "Limpar" empties it, and a cleared failure is not said again
    until it changes. Level: H; E: `notify.spec.mjs`, "the bell" (phone
    and tablet too).
13. Ajustes › Notificações: one row per kind, each "Aviso e lista" at
    first; "Só na lista" lists without a toast, "Desligado" neither, and
    the status bar still says the sync's state; the choice is kept in the
    window's settings, with the account on a server. Level: H; E:
    `notify.spec.mjs`, "each kind as chosen".
14. Each kind from its source: a window on a server's folder dropped and
    back once each, a revoked share said as a revocation and never as
    "A conexão com o servidor caiu", a session ended with "Ir para
    Servidores"; a conflict copy and a live room's conflict once; an
    update with "Baixar e atualizar" and "Ver nos Ajustes", once per
    version, checked again after 24 h; the quota at 90 % once, again only
    after a measure at the opening or a day later finds it under 90 %; the trash's "n itens saem da lixeira em até 3
    dias" at the folder's opening, once a day, with "Abrir a lixeira";
    someone joining the note, not leaving; a folder shared with you, with
    "Ver as pastas". Level: H; E: `notify.spec.mjs`, one test per kind;
    `sync.spec.mjs`, the revoked share. A (the real app, listed in
    [`manual-checks.md`](manual-checks.md)).
15. "Também nas notificações do sistema" starts off and asks nothing until
    turned on; on the desktop the row says where the system's own
    settings may block them; a browser's refusal turns it back off and
    says why; allowed, a
    notification of a kind on "Aviso e lista" also goes to the system only
    while the window is not in front, and a click on it (where the system
    tells the page: a browser; on the desktop it comes with the plugin 2.6)
    opens the centre on it. A list the browser's storage
    refuses lives in the window, and the centre says so. Level: H; E:
    `notify.spec.mjs`, "the system's notifications" and "a storage that
    refuses"; A (each system's own prompt and its notification).

## 11. Organizing: stickers, covers, folder pages, order

1. Note 11: its sticker and colour show on its tree row, in its tab and
   above its title. A row whose `sticker:` is no sticker keeps its own icon.
   Level: H; E: `labels.spec.mjs`, "sticker in frontmatter appears in tree
   row and tab" and "a sticker picked from the picker is written as make.md
   writes it, and an unknown one falls back".
2. The sticker beside the title opens the picker: "Ícones" switches tab, the
   search filters, a pick closes it and the file gains `sticker: emoji//…`
   or `sticker: lucide//…`; a swatch writes `color:`. Level: H; E:
   `labels.spec.mjs`, "sticker picker popover opens, switches tabs, searches,
   selects sticker and color".
3. "Adicionar capa", a path of the folder (`assets/diagrama.svg`): the cover
   shows. "Reposicionar", ↓ three times, Enter: `banner_y` changes; again
   with Esc: nothing changes. Level: H (the drag: E, `labels.spec.mjs`,
   "note cover banner displays and drag repositioning updates banner_y"; the
   keys: by hand).
4. A folder's page (opened from the button at the end of the folder's row): its folder note on top, a table of its items below. In
   a folder with no folder note, "Criar nota da pasta". The folder note is
   no row of the tree; the folder's menu, "Abrir nota da pasta", opens it
   (E: `order-pins.spec.mjs`, "a folder's note is not a row of the tree; the
   folder's menu opens it"). Level: H; E:
   `folder-pages.spec.mjs`, "folder page displays folder note, cover banner,
   sticker, and default table". A right click on the page's empty space
   shows the tree's menu — new note, folder, base, board, web page, Mostrar
   no Finder, the paths — every item with its icon (E: `folder-pages.spec.mjs`,
   "a folder page's right click…"). In `assets`, Miniaturas: the PDF shows
   its first page (E: `folder-pages.spec.mjs`, "a PDF shows its first
   page…").
5. Ajustes › Organização › "Nome da nota da pasta": `README` makes
   `Pasta/README.md` the folder's note — its sticker shows on the folder's
   row. Level: H; E: `labels.spec.mjs`, "the folder note name setting names
   the note a folder's labels come from".
6. Order and pins: "Organizar › Mover para cima" on a row writes the folder note's
   `order:`; "Fixar na pasta" writes `pinned:` and puts the row first;
   "Desafixar da pasta" takes it out; "Organizar › Ordem alfabética" in a folder's
   menu, or the button beside "Arquivos", sorts the whole tree by name and "Ordem personalizada" brings every
   `order:` back, untouched; dragging a root note writes the root's note, named
   after the open folder. In a folder with no folder note, the first of
   these makes it, with no question, and the status bar says so. Level: H;
   E: `order-pins.spec.mjs`, "pin and unpin via context menu updates folder
   note frontmatter", "pinning in a folder with no folder note creates it,
   with no question", "the menu switches the tree between alphabetical
   and custom order, keeping the custom one", and "the root's notes are ordered by dragging, in the
   root's note" (dragging a row, and ⇧ on the drop: by
   hand). Folders among folders: a folder dragged to the top edge of a
   sibling folder's row shows a line above it and lands before it; the
   bottom edge of a closed folder's row, after it; the row's middle
   highlights the folder and drops into it; below the tree's last row, a
   top-level row goes last — at the top level and inside a folder. In
   alphabetical order (the A→Z button) a row dragged beside a sibling, or
   below the last row, shows no line; let go, nothing moves and a toast (and
   the status bar) says the list is alphabetical and that *Ordem
   personalizada*, the A→Z button beside *Arquivos*, orders by dragging; on
   a sibling folder's middle it still moves into it. Level: H;
   E: `tree-folder-order.spec.mjs`.
7. Rename a note named in an `order:` (F2 on its row): the plan shows the
   folder note's line changed, and only it. Level: H (the core's rewrite: U,
   `cargo test -p verso-core`, the `order` tests of `workspace.rs`).
   Renaming a folder renames its folder note: `Team/Team.md` becomes
   `Crew/Crew.md`, and its open tab follows. Level: H; E:
   `order-pins.spec.mjs`, "renaming a folder renames its folder note, and
   its open tab follows".
8. "Organizar › Ocultar da árvore" takes the row away; Ajustes › Organização › "Itens
   ocultos da árvore" lists it, and "Mostrar" brings it back. Level: H; E:
   `order-pins.spec.mjs`, "hide from tree removes item from tree and unhide
   in settings restores it".
9. The embed in note 11: a click on its text edits it in place; what is
    typed goes to `projetos/Pesquisa e Descobertas.md`. With the file changed
    elsewhere, the conflict shows; switching mode then asks, and "Cancelar"
    keeps the text. Level: H; E: `flow.spec.mjs`, "typing inside an embed in
    reading view changes the embedded file only (ADR 0060 S4)", "conflict on
    the embedded file shows two versions" and "switching mode with an embed
    in conflict asks, and a no keeps the text typed".
10. `:foguete` in the editor suggests 🚀; Enter inserts it. Level: H; E:
    `flow.spec.mjs`, "emoji trigger with : opens completion and inserts emoji
    (ADR 0060 E4)" (the arrows and Esc: by hand).
11. Focuses (ADR 0062): the right panel's "Focos" tab lists every focus, with
    Início first. Choosing a focus shows the file tree from its paths, and the
    heading shows the active focus (e.g. `ARQUIVOS · Projetos`). The context menu
    on a tree item offers "Organizar › Criar foco aqui" and "Organizar › Adicionar ao foco…". "Trocar foco"
    in the command palette switches focuses. If `.space/waypoints.json` is present
    and sync is enabled, changes write back preserving untouched bytes; if disabled
    or unknown format, focuses stay read-only or in Verso settings. Level: H; E:
    `focuses.spec.mjs`.

## 12. On a phone and a tablet

From the tour's stop ⑱ "No celular" and note 29 ([ADR
0076](../adr/0076-the-window-on-every-screen.md)). By machine, the tests
tagged `@layout` run at 390 × 844 (WebKit), 412 × 915 (Chromium, touch) and
820 × 1180 (WebKit) besides the desktop's size (`playwright.config.mjs`); by
hand, on a phone and an iPad, the server's window in the browser.

1. Under 760 px: no ribbon, no status bar; a pill of five marks floats at
   the bottom — Arquivos, Buscar, Nova nota, Comandos, Painel — each a
   target of 44 px at least; Arquivos opens the drawer, Buscar the drawer
   with the search field, Comandos the palette. Level: H; E:
   `responsive.spec.mjs`, "the frame follows the screen" and "the phone's
   bar".
1p. The floating pill (the maintainer's variant B, 2026-12-07,
   `app/ui/css/pill.css`): at 390 × 844, open note 01 and scroll: the text
   passes under the pill, blurred behind light glass with a hairline and a
   soft warm shadow, 16 px above the window's foot and 14 px from each side;
   no words under the marks, each named by a screen reader (*Arquivos*,
   *Buscar*, *Nova nota*, *Comandos*, *Mostrar painel da direita*) and in the
   ⋯ sheet by its word. Scrolled to the end, the note's last line stands
   above the pill. A finger down on a mark washes it in the seal's colour.
   With the Table's unread count, the count sits on *Painel*'s mark. Tap
   *Arquivos*: the drawer reaches the foot and the pill steps aside; a tap
   on the page beside it closes it and the pill comes back. *Painel* opens
   the right panel the same way; it closes from its × at the top right as
   well. The Table's sheet takes the whole width and closes from its ×
   (its message field at the sheet's foot); a swipe or Back close any of
   them. Open `Dados de Exemplo/npcs-da-campanha.json` as its diagram: the
   hint's line and its × stand above the pill, and nothing pressable in
   any view lies under it.
   Tap into note 04 in Editar on a touch screen: the keyboard's bar comes,
   the pill goes; *Esconder o teclado* brings it back. A board you draw on
   has its tools at the foot and no pill. With the system's *reduce
   transparency* on, the pill is solid paper. On Android, Back with nothing
   open steps back to the pane's previous note before it leaves the app;
   ⋯ › Voltar and Avançar do the same everywhere. Level: H; U:
   `phonePill.test.mjs`; E: `phone-pill.spec.mjs`, `phone-pill-reach.spec.mjs`.
1a. One top bar (ADR 0076 item 6, revised 2026-11-14): with the bottom bar
   not always there (⋯ › *Esconder a barra ao rolar*; it is always there by
   default), open note 04: the pane's top is one row of 44 px —
   "04 - Escrevendo no Editor" over "demo-vault", the book (*Leitura. Tocar
   para editar*), ⋯, a box "1" (*1 aba aberta*) and the bell — and the text
   starts under it: no tab row, no row of folder and modes. The bottom bar
   goes as the note is scrolled down and comes back as it is scrolled up a
   little, from the middle of the note too, or with a tap on the text; a new
   note opens with it (E: `phone-pill-scroll.spec.mjs`, Chromium only).
   The book turns the note to Editar (a pencil now) and back. A tap on "1"
   or on the name drops the sheet: the tab (×closes it), the path's
   folders, Leitura / Editar / Fonte, Arquivos, Buscar, Nova nota,
   Comandos, Painel, and *Barra inferior sempre visível*; a tap outside,
   Escape or Android's Back closes it; Arquivos opens the drawer. The switch
   keeps the bottom bar always there, after a reload too; ⋯ has the same
   choice. With no tab open the row stays with the
   folder's name. On a wide window, the tabs and the note's row as before.
   Level: H; E: `phone-top-bar.spec.mjs` (three tests).
1b. The sideways swipe (2026-11-15, `app/ui/src/screen/swipe.ts`): at
   390 × 844, in note 04, draw a finger across the text from right to left:
   the right panel follows it and stays once let go past about a third (or
   flicked), *Painel* now says it is open; from left to right beside it, it
   goes. Left to right brings the files; right to left on the drawer takes
   them away. Back closes a panel a swipe opened. Nothing opens from the
   screen's edge (24 px), on an up-and-down scroll, on a short slow move, after
   a long press, on selected text, on a wide table or code block that scrolls
   sideways, on a board, a drawing, a map, the graph or the data graph. The
   sheet's *Deslizar para o lado abre os painéis* turns it off (the buttons
   still open the panels) and it stays off after a reload. With reduced
   motion the panel does not follow: it opens once the finger has gone far
   enough. Level: H; U: `swipePanels.test.mjs`; E: `phone-swipe.spec.mjs`
   (Chromium only: Playwright moves a finger there).
1c. A board on a phone (2026-11-15, `app/ui/css/boardphone.css`, note 29's
   board item): at 390 × 844, open *Board de Demonstração*: no row above the
   canvas (no Board | Texto, no ☰, no island of four buttons); at the foot one
   bar, in the desktop toolbar's order — mão, seleção, retângulo, seta, lápis,
   texto, borracha, ⋮ — where the bottom bar was; the top bar shows *Desfazer* and *Refazer*, off until a
   rectangle is drawn, then undoing and redoing it. Selecting a shape shows
   its colours and stroke over the bar's right end; nothing selected, they go.
   The sheet (tap the name) has a **Board** part, in the desktop's order:
   Board | Texto, Exportar, fundo e ajuda (Excalidraw's menu, on the board),
   Cartão de texto, Imagem ou PDF…, Nota ou arquivo…, Link…, Página web…,
   Setas soltas, Buscar no board (its field at the top right, counting),
   Sumário (over the board, × closes it); under *Barra inferior sempre visível*, *Num board, as ferramentas
   de desenho ficam no lugar dela.* Texto shows the JSON with its own row,
   whose Board comes back. At 844 × 390 on a touch screen: the eight tools are
   one column at the right edge, the board as tall as the screen under the top
   bar. A reader's board (`?side=server&role=reader`) keeps the bottom bar, floating over it, and
   its sheet's Board part has only Buscar, Sumário and the menu; no pencil at
   the top right. *Desenho do Excalidraw* has one row over it: *Desenho do
   Obsidian, só para ver*, Converter em board, Ver o texto. Level: H; U:
   `boardPhone.test.mjs`; E: `board-phone.spec.mjs`.
1d. The side panels' tabs over a canvas (2026-11-15,
   `app/ui/src/screen/edgeHandles.ts`): on that board at 390 × 844, a slim
   tab at the middle of each edge (*Abrir os arquivos*, *Abrir o painel da
   direita*); the left one opens the files, the right one the right panel,
   and both go while one is open; a tap beside the drawer closes it and they
   are back. A swipe that starts on the right tab, a few pixels in from the
   edge, drags the panel out. Sideways, the right tab stands at the left of
   the tools' column. They show on *Desenho do Excalidraw*, the graph, a
   data file's diagram and a base's map; not on a note; not while the
   board's Sumário is open. Level: H; U: `edgeHandles.test.mjs`; E:
   `board-phone.spec.mjs` ("the side panels' handles").
2. A layout split on a wide window, then narrowed: one pane at a time and a
   switcher "2/2" in the tab bar; the panes are listed and chosen from it, also
   when tapped the moment the window narrows (the closed file list takes no
   tap while it slides away); the
   split commands are absent from the palette and from a tab's menu; widened
   again, both panes are back. A pane's tools are in its "⋯" at every width,
   which reaches "Ações da aba…". Level: H; E: `responsive.spec.mjs`, "a
   split layout on a phone" and "a pane under 520 px".
   Two panes side by side, the divider dragged to make the left one narrow:
   closing the right one gives the left one the whole room; maximized, or
   alone in sight on a narrowed window, the narrow one fills it too, and
   restored it is narrow again. Level: E: `pane-share.spec.mjs`.
2a. The tree on a finger (ADR 0060, 2026-10-30): a tap on a folder's row —
   on its name, not only the arrow — opens or closes it; the row is 44 px
   tall; the small folder button at the row's end opens the folder's page
   (named "Abrir a página da pasta", a Tab stop of its own); a long press
   opens the row's menu, whose first item is the same. With a mouse
   (since 2026-10-31, B15): a click anywhere on the row, the name as much as
   the arrow, toggles it; the same button shows at the row's end on hover
   and on focus (a Tab stop that shows itself when reached) and opens the
   page. Level: H (a phone); E: `tree-folder-tap.spec.mjs` (both).
3. The graph on a phone: the controls closed behind "Ajustes do grafo"; the
   help speaks of the pinch; two fingers zoom it. Level: H; E:
   `responsive.spec.mjs`, "the graph" (two tests).
4. Note 02 in Editar, by touch: a tap on a link places the cursor and a card
   offers Abrir and Editar link; Abrir opens the note. Level: H; E:
   `responsive.spec.mjs`, "Edit mode on a touch screen".
5. Projetos.base, "Por Status": a column per screen with the next one's edge
   showing; a long press on a card opens its menu with "Mover para a
   coluna…"; a swipe scrolls and moves nothing. Level: H; E:
   `responsive.spec.mjs`, "the kanban by touch".
6. A note in Editar on a touch screen: the keyboard's bar above the
   keyboard; `[[` suggests notes, Desfazer takes it back, "Esconder o
   teclado" closes it; the `/` menu, a tab's menu and the cursor stay above
   the keyboard. Level: H; E: `responsive.spec.mjs`, "the keyboard's bar"
   and "the on-screen keyboard" (the system's keyboard stood in for: by
   hand on the phone).
   Note 05 in Editar on a touch screen: no `+` or ⋮⋮ and no wide margin to
   the left of the text; the bar scrolls sideways, "Mover bloco para baixo"
   and "para cima" reorder two paragraphs with the cursor staying in the
   block above the keyboard, "Transformar em…" opens its menu above the
   bar and "Título 1" makes a heading, "Excluir bloco" removes the block,
   "Menu do bloco" reaches "Duplicar". Level: H; E: `block-bar.spec.mjs`
   (the system's keyboard stood in for: by hand on the phone).
7. "Selecionar" in a row's menu: a box on each row, a bar with Mover para…,
   Copiar caminhos, Apagar and Concluir; "Manter aberta" keeps a preview
   tab; "Abrir" opens a note without preview; on a touch screen, a "…" beside
   the row in front opens the row's menu. Level: H; E: `responsive.spec.mjs`,
   "the tree by touch" and "no action only by a gesture"; `touch.spec.mjs`.
8. On a server (`?side=server` in the harness): no "Mostrar no Finder", no
   new window; "Copiar link" and "Abrir numa nova aba do navegador"; a web
   note's page in a frame; a reader's window reads only, and says so. Level:
   H; E: `capabilities.spec.mjs`.
9. VoiceOver on the iPhone and the iPad, TalkBack on Android: the passes of
   `manual-checks.md`. Level: A.
10. Note 02 in Editar, by touch: a tap on a link shows its note above
    Abrir and Editar link; on the graph, a finger held still on a node
    shows its note and opens nothing ([ADR
    0085](../adr/0085-hover-preview.md) item 5). Level: H; E:
    `preview.spec.mjs`, "by touch" (the board's long press: by hand,
    `manual-checks.md`).

11. Offline on the phone ([ADR
    0092](../adr/0092-the-phone-offline.md); note 29, "Sem Rede"): on a
    server over HTTPS, a folder's *Settings › Offline* says the space first and
    keeps the folder on this device; with the network off the page still
    opens, lists the folder, a note is read and edited, the status bar says
    *Sem conexão* and how many writes wait, and search, links and the graph say
    *sem rede*; with the network back the writes go up (a note both sides
    appended to is joined, one both changed keeps a listed copy) and a
    notification says how many were sent; signing out says how many writes
    have not gone up and deletes the copy; the server ending the session
    deletes it at the next connection but for the writes not sent, which
    the page says are kept — signing in again with the same account sends
    them (one changed on the server meanwhile is a conflict's copy), and
    another account signing in is told they exist and may only discard them
    (no download), never sent nor shown in its folders (revised 2026-11-15); a full store is refused where the
    write was made; plain HTTP says offline needs HTTPS. Level: H; E:
    `e2e-server/offline.spec.mjs` (Chromium, WebKit and a phone), the sync's
    property test (`test/offlineSync.test.mjs`) and the engine's cases made
    by the Rust engine (`test/offlineEngine.test.mjs`); an installed iPhone
    and an Android phone, the eviction and the home-screen install: by hand,
    `manual-checks.md`.
12. The Android app ([ADR
    0118](../adr/0118-a-native-android-app-from-the-same-core-and-ui.md)
    Phase 1; note 29, "O App para Android"): on the phone, *Settings › Sync*
    says the folder lives inside the app and goes with it; *Settings ›
    Servers › Connect* opens the server's page in the phone's browser, and
    after the approval the server's folders are in the folder switcher and
    open in the window; the own folder syncs with a UniVerso, both ways,
    and resumes at the next opening; *Turn into a server* speaks of the
    Wi-Fi and the battery, serves with a notification that says what and to
    how many devices, pairs a device by QR and code, and keeps answering
    with the screen off; *Check for updates* is offered. Another app's
    *Share* (a text, a link, a `.md`) or *Open with › Verso* (a `.md`)
    makes a new note at the top of the open folder, named by the file or
    the first line, beside a note of that name and never over it. *Open
    another folder…* asks for All files access, then walks the phone's
    storage, opens a folder there or makes one, and the phone reopens it
    at the next start; the switcher reads *Neste celular*, *dentro do app*,
    *Celular/Documents*. *Settings › Sync* has *Sync in the background*
    (off), its *Wi-Fi only* and *Only while charging* usable with it on;
    on, a folder syncs with Verso closed under a notification. At a table,
    the game master's *Share audio* lists *Som dos apps do celular*; a
    declined screen-capture prompt is said in words. Level: H (the app
    on an Android phone over `adb`); E: `phone-android.spec.mjs` (the words
    on a mobile host, in the harness); the rest by hand,
    `manual-checks.md`, "The Android app, Phase 1".

## 13. On a server

From the tour's stop "Num servidor" and note 31 ([ADR
0073](../adr/0073-self-hosted-server-first.md), [0074](../adr/0074-accounts-and-access-on-the-server.md),
[0075](../adr/0075-server-packaging-and-storage.md)). By machine, the
server's end-to-end tests drive a real `verso serve` (`scripts/check-e2e.sh
--server`, in Docker), the server's Rust tests drive its API and
WebSocket, the host's test drives a desktop window on a server's folder,
and `scripts/check-server-image.sh` builds and runs the image; by hand, the
rest below and in `manual-checks.md`.

1. A server started with `VERSO_ADMIN_EMAIL` and `VERSO_ADMIN_PASSWORD`: the
   address sends to *Entrar*; a wrong password says *E-mail ou senha
   errados.*; the right one opens the window (e2e-server, "the admin signs
   in").
2. The administration console, `/admin` › *Pastas* (Settings › Account ›
   *Administrar este servidor* leads there): the folder on the disk registered
   with an owner; its page sets a quota (*Definir*, *Sem limite*), which the
   log lists (e2e-server, "the administration console"); *Abrir pasta* lists it; a note made in the browser is there after
   a reload (same test). An account's page ends its sessions and tokens:
   *Encerrar sessões e tokens*, after a confirm, says how many went, and
   that account's browser is signed out (e2e-server, "an admin ends
   another account's sessions"; a device told at once, `tests_console.rs`,
   `an_admin_ends_another_accounts_sessions_and_tokens`).
3. *Convites*: an invitation for an e-mail, a folder and *leitor*; the link
   in another browser creates the account, opens the folder, and the window
   shows a closed lock beside the folder's name (*Você só lê esta pasta*); the invitation shows *usado* and by whom; the
   link a second time is gone (e2e-server, "an invited reader").
4. One note in two windows: what one types appears in the other, and a
   third window reads it from the disk (e2e-server, "two windows edit one
   note").
5. *Ajustes* › *Conta*, from the person's button beside the gear on the
   ribbon (on a phone, *Conta* at the foot of the side bar): a passkey added, then *Entrar com passkey* after the e-mail (by
   hand, on a device with a passkey); the sessions listed and one ended; a
   token for one folder, read only.
6. The desktop app: *Ajustes* › *Servidores*, the server's address,
   *Conectar*; the browser asks to allow this computer; after *Permitir*, a
   folder of the server opens in the window (the host's test; by hand in
   the installed app). In the same section, *Nome deste aparelho*: a name
   saved there is the conflict copies' and this device's session's on each
   server, and emptied the system's is back (e2e, `sync.spec.mjs`, "Servers
   names this computer"; the host's test,
   `a_window_on_a_servers_folder_is_answered_by_the_server`). The page
   that approves the device says who asked — the device's name, the
   address, the time — and asks *Foi você quem pediu, neste aparelho?*,
   with *Aprovar este aparelho: <nome>* and *Não fui eu: recusar*; refused,
   the app's code is gone (e2e-server, "the page that approves a device
   says who asked"; `tests_threats.rs`).
   Then, on that Mac or Windows computer, a sensitive action — *Convidar*
   at the table, a share, a read link — once ten minutes have passed: the
   dialog *Confirme que é você* offers *Confirmar com o Touch ID ou a
   senha do Mac* (on Windows *Confirmar com o Windows Hello*) first, with
   the focus on it, and the password below; the system's dialog asks,
   and the action goes through without the account's password. Cancelled
   in the system's dialog, the window says *A confirmação do sistema foi
   cancelada…* and the focus goes to the password, which still works. On
   Linux, and on a computer connected before this, the dialog asks for
   the password alone (ADR 0112; `tests_prove_device.rs`, the host's
   `device_key/tests.rs`, `proveDialog.test.mjs`; the system's dialog by
   hand, `manual-checks.md`).
7. Sync ([ADR 0079](../adr/0079-sync-a-local-folder-with-a-server.md)): with
   a folder of this computer open, *Ajustes* › *Sincronizar*; signed in to
   no server it says *Conecte a um servidor em Servidores primeiro*; signed
   in, the space is shown, *Sincronizar esta pasta* turns it on, and the
   status bar says *Sincronizada*; a pass paused for many deletions raises
   *A sincronização espera por você*, says whether the files would go from
   this computer or from the server, and asks before *Apagar*
   (`notify.spec.mjs`); a conflict shows the difference between the server's
   version and the copy; *Desligar* asks, and the bar's state goes (e2e,
   `sync.spec.mjs`). What crosses — first sync, two devices, a deletion, a
   rename, a conflict, a mass deletion, a 9 MiB file, a reader, offline —
   the host's Rust tests against a real server (`tests_sync.rs`); two
   real computers, by hand (`manual-checks.md`). A note edited offline on
   two devices merges by block (ADR 0122): different paragraphs or
   properties edited on each side give one note with both, no copy, and
   *Atividade recente* says *juntado — por bloco: 1 daqui, 1 do servidor*;
   the same paragraph edited on both gives one note with a `> [!conflict]`
   box holding both versions under *No servidor — …* and *Neste aparelho —
   …* (`tests_sync_merge.rs`; the merge's own cases and properties in
   `crates/verso-core/src/sync/tests_blocks.rs`; the browser's copy held to
   them by `offlineEngine.test.mjs`). *Ajustes › Sincronizar › Juntadas por
   bloco* lists each merge; *Ver o que foi juntado* shows each piece under
   *Daqui*, *Do servidor* or *Os dois mudaram*; *Desfazer a junção* asks,
   then puts the server's version back and this device's in a conflict copy;
   a note changed since says so and offers no undo (e2e, `sync-merge.spec.mjs`).
   A board edited offline on both devices merges by card: a card moved on one
   and another card's text changed on the other give one board with both; the
   A drawing stroke recoloured on each side (a different stroke on each) merges
   too, one board with both; the same card, or the same stroke, changed on both
   is a conflict copy, and *Atividade recente* says
   *o mesmo elemento do board mudou dos dois lados* (`tests_sync_merge.rs`,
   `tests_boards.rs`).
   A note edited in the
   server's window and renamed there (or its folder renamed, or moved
   with others) arrives on this computer as a rename — *renomeado aqui*
   in *Atividade recente*, never *apagado aqui*, nothing in `.trash/` —
   with the window's bytes, and an open tab of it follows it to its new
   name (*Renomeada ou movida em outro aparelho: … A aba foi junto.*); an
   edit made here meanwhile goes with it to the new name, a name taken
   here keeps both (the host's tests against a real server,
   `tests_sync_rename.rs`, a seeded property among them; the engine's,
   `sync/tests_moved.rs`; the server's log naming each file's own old path,
   `tests_sync.rs`, `a_window_move_names_each_files_own_old_path_in_the_log`;
   the real Mac and server, by hand, `manual-checks.md`). With the server down,
   *Sincronizar esta pasta*, the list of its folders in *Servidores* and the
   folder switcher say *Não foi possível alcançar o servidor
   localhost:7351 — ele está fora do ar ou sem rede.* where the person
   acted, with *Tentar de novo*, and a synced folder's bar says *Servidor
   fora de alcance: localhost:7351* (e2e, `server-down.spec.mjs`); a
   refused connection is the contract's `unreachable` (the host's test,
   `reach.rs`); a window on a server's folder whose server went down says
   *Servidor fora de alcance: localhost:7351* in the status bar with
   *Tentar de novo* (e2e, the same file), and tries again at 5 s doubling
   to 5 min (the host's test, `reach.rs`); the installed app with its
   server stopped, by hand (`manual-checks.md`).
8. Who changed what, and what needs a look: on the console's page of a
   folder, *Últimas mudanças nos arquivos* shows a device's change with the
   device's name in parentheses beside the account, and the server's log
   names the device in a refused change (`tests_sync.rs`,
   `a_devices_change_and_its_refusal_name_the_device`); a name held in two
   files on the server's disk is listed under *Pede atenção*
   (`tests_console.rs`,
   `a_file_held_as_anothers_name_is_said_on_the_console`; the disk itself,
   Linux only); a device's session ended in *Ajustes* › *Conta* closes that
   device's connection at once, and its *Sincronizar* says to connect again
   in *Servidores* (`tests_sync.rs`,
   `an_ended_sessions_connection_is_closed_at_once`); two real computers,
   by hand.
9. The trash on a server ([ADR 0080](../adr/0080-the-trash-with-expiry-and-restore.md)):
   a device writes other bytes over a note; *Ajustes › Lixeira* lists the
   version it replaced, "substituído por" the device, and "Restaurar" puts
   it beside the note; the console's folder page shows the trash, "fora da
   cota", and its days (e2e-server, "a device's write keeps what it
   replaced"). An editor restores but deletes nothing for good, a reader
   sees no trash, the owner shortens the days under the admin's, and the
   console sets and empties it; the sweep expires what is past its days and
   the oldest while a trash alone passes the quota (`tests_trash.rs`).
10. Sharing between people ([ADR 0081](../adr/0081-sharing-between-people-on-one-universo.md)),
   from note 31's "Compartilhar com outra pessoa" and the tour's stop: the
   demo vault has one account, so the other side is followed with two
   browsers on a UniVerso. The folder button at the top of the side bar
   opens the switcher, *Neste computador*, *Meus*, *Compartilhados comigo*;
   a share opens from it (e2e, `shares.spec.mjs`, "the folder switcher").
   As the owner, a folder's menu › *Compartilhar…*: the dialog adds a person
   by e-mail, changes the role by keyboard, and asks before *Tirar*; the
   tree marks the folder "compartilhada com 1 pessoa" (e2e, "the owner
   shares a folder"). A link of a shared note to a note outside reads *Não
   está no que foi compartilhado com você.* and makes no note (e2e, "a link
   out of what was shared"). What the receiver may reach — never above the
   share, by `..`, a sibling, a rename, sync's listing, reads and writes,
   `/f/`, the events — the server's Rust tests (`tests_shares.rs`); two
   people and the attachments folder, by hand (`manual-checks.md`). The
   owner removes a person whose computer syncs the share: that sync turns
   off, the files kept, and the status bar and *Ajustes* › *Sincronizar*
   say *quem compartilhou revogou o acesso* and when (e2e, `sync.spec.mjs`,
   "a share revoked by its owner"; the host's Rust test against a real
   server, `tests_shares.rs`). As the receiver, rename a note of the share
   that a note of the owner's outside it links to; as the owner, that
   note's link now has the new name, and the receiver's rename named only
   notes inside the share (the server's Rust test, `tests_shares.rs`, "a
   receivers rename rewrites the owners links outside the share", with a
   note open in a room kept as it was; by hand with two browsers). The
   receiver's status bar counts the share's notes, and a base through the
   share counts, sums and lists only notes inside it (the server's Rust
   test, `tests_shares.rs`, "a receivers counts are the shares"). A board
   of the share whose cards name a note of the share and a note of the
   owner's outside it (V.49, ADR 0081 item 11): the receiver's window, the
   copy her desktop app syncs, and the board live all show the first card
   by its path in the share and the other as a locked card that names
   nothing; she moves the first card on her synced copy and the owner's
   board has it moved, with the outside card where it was and no new
   download on her side; the owner moves only the outside card and her copy
   does not change; with the owner in the board, she draws and he sees it at
   once, and the other way (the server's Rust tests,
   `tests_share_board_sync.rs`, `tests_share_board_room.rs`; two devices by
   hand, `manual-checks.md`).
11. Editing together in a synced folder ([ADR
    0082](../adr/0082-live-co-editing-of-a-synced-folder.md)), from note 31's
    section *Editar junto numa pasta sincronizada*: with the folder syncing,
    a note opened in *Editar* says *ao vivo, só você* beside its title (a
    dot, the words in its tip and to a screen reader) and in the status bar;
    each other person in it is a mark with their initial, named on hover
    or tap (*ao vivo, com Bia* in the dot's tip); more than three marks
    become two and a *+N*
    and their text arrives; what is typed goes to the room, never to the
    file, which follows the room's save; the link dropped, the note says
    *local — sem conexão*, keeps its text and saves it here; back, *A nota
    está ao vivo de novo* and what was typed is in the room; paused, *local
    — sincronização pausada*; back in another room, the note is read anew
    with its text; *Ajustes* › *Sincronizar* › *Editar notas junto enquanto
    online* off, the note leaves the room and, opened again, joins nothing
    (e2e, `live.spec.mjs`); in that state the note and the board tabs of a
    synced folder show *Edição ao vivo desligada nesta pasta* (a button
    that opens *Ajustes* › *Sincronizar*), gone again when the setting is
    turned on, never on a server folder or a plain local one
    (`liveOff.test.mjs`). A property set in the panel of a live note —
    a value, a checkbox — goes into the room beside what another person
    types there, never to the file, which follows the room's save; a
    sticker, a base's cell and a PDF's quote into a live companion note go
    the same way, with no `write_note` and no conflict copy, whether a tab
    here holds the note or it is live only with someone else, the window
    joining its room for the one write (e2e, `live.spec.mjs`, "a property
    set in the panel"; `live-writes.spec.mjs`; `roomWrites.test.mjs`). Two devices and a browser in one room, a drop
    and a return within the grace and after it, an outside program's edit,
    a reader, a pause, and the property test that no edit is lost — the
    host's Rust tests against a real server (`tests_live.rs`); a cursor
    always wears its writer's account name, whatever the window sent
    (`tests_threats.rs`); two real
    computers, by hand (`manual-checks.md`). The demo vault has no server:
    the steps run in the harness's room or by hand.
12. Everything edited together, not only notes ([ADR
    0082](../adr/0082-live-co-editing-of-a-synced-folder.md) item 12), from
    note 31's *Editar junto* and the tour's stop "Num servidor": with the
    demo vault on a UniVerso, open *Tour do Verso* — or a board of your
    own — in two windows. Drag a card in one while the other draws a text
    with the text tool: each window shows both, and the file holds both,
    no conflict copy and no banner; the other window's pointer moves on
    this one's board with its name, and the tab says *ao vivo, com* and the
    name (e2e-server, "two windows on one board"; with the board kept out
    of its room the test fails). Open a `.txt` in two windows and type in
    each: each sees the other's letters, and the file follows; open
    *Projetos.base* in two windows and add a sort with the toolbar's
    *Ordenar* › *+ Adicionar ordenação*: the other window's base has it,
    and so does the file (e2e-server, "two windows on a text file and on a
    base's settings"). On a synced folder a board is live while the link is
    up, goes *local — sem conexão* with what it holds saved here, and comes
    back with *O board está ao vivo de novo* (e2e, `live.spec.mjs`, "a
    synced folder's board is live"). The merge — two elements both land,
    the same element the higher version, on a tie the lower nonce, a
    deletion against a drag stays deleted, the file only of the room's own
    state, opening writes nothing, a change from outside, the limits — the
    server's Rust tests (`tests_board_rooms.rs`, `collab_board.rs`), the
    window's (`boardRoom.test.mjs`), and two synced devices on a text file
    and a board (`tests_live.rs`); two real computers, by hand
    (`manual-checks.md`). Under load: five clients on a board against a
    real server, seeded, with reordering, drops and a reader of the disk
    (`tests_board_stress.rs`; the long run `board_stress_long`, ignored);
    five windows with the window's own merge and converter
    (`boardStress.test.mjs`); three windows in two engines working at
    random for a minute (e2e-server, "three windows, two engines").
13. Secret blocks ([ADR 0087](../adr/0087-secret-blocks-hidden-from-readers.md)):
    the owner of a folder copies note 22's secret block into a note and
    gives another account *leitor*. The reader's window shows the note
    without the block — in Leitura, a hover preview, an embed of it, the
    search (*estalajadeira* finds nothing), the backlinks, the tags and
    the graph, a base; the owner's shows it with a lock and *Oculto para
    leitores*, and *Ver como leitor* shows what the reader gets. Both in
    the note at once: the owner types inside the block and outside it; the
    reader's note follows what is outside once the room writes, with the
    owner's name present and no cursor; the owner pastes a new secret into
    a note the reader has open, and the reader's tab reads the note again
    without it. A reader's device that syncs the folder holds the note
    without the block, and a change only inside it is no change there.
    A die inside the block and one in the open with the same code (both
    `dice: 1d20`): the owner rolls either, and the reader hears neither,
    nor finds it in the note's rolls on joining again (the roll may be the
    hidden die's); a code written only in the open is heard (ADR 0088,
    amendment of 2026-10-31).
    Level: H; R: `tests_secret.rs` (every command of the contract as a
    reader, a live note, sync, a share, a role made reader), the core's
    `tests/workspace/reader.rs`, the index's `tests/secret.rs`, the
    dialect's `tests/secret.rs` and `fixtures/callout/secret` (approved
    2026-10-15); A: `manual-checks.md`.

14. The installation lesson (note 32, "Instalar o seu UniVerso, Passo a
    Passo"): the tour's "Num servidor" stop shows notes 31 and 32 side by
    side, and note 31's *Instalar* links to 32. In 32 every fenced block
    (`bash`, `yaml`) copies whole, and each command, path, port and
    variable reads the same as in `docs/reference/server-hands-on.md`; the
    note says Verso is in testing, with no public download yet; and the
    links to `#Se algo der errado` and to note 31's *O primeiro admin e as
    contas* land on their headings. Level: H; R: `scripts/demo-vault.mjs
    check` (links and headings of the vault).

15. This app is a server (note 29, *Parear o Celular com o Seu Computador*;
    [ADR 0096](../adr/archive/0096-this-app-is-a-server.md)): *Ajustes* › *Este app é
    um servidor* offers the folders opened on this computer, none ticked; a
    folder of one's own that also syncs with a server is ticked like any
    other, and one another account shared with the person cannot be (its
    row says so; 2026-11-04). Nothing ticked,
    *Ligar o servidor* refuses and says so; ticked, the first turn-on
    explains what the system will ask, serves, and the status bar shows
    *Servindo* with *Parar*. *Parear um celular* shows a QR, the address and
    a code of eight letters, and a countdown; a phone presenting the token
    raises *Foi você quem leu este QR?* with its name, address and time;
    *Permitir* (with *Pode editar as notas* for an editor) lists it, *Não fui
    eu: recusar* ends the token; *Revogar* removes it; *Esquecer todos os
    celulares* asks first. By machine: `app/ui/e2e/local-server.spec.mjs`
    (the harness answers in memory) and the Rust tests of
    `crates/verso-server/src/local` (the real server over TLS, the pairing,
    the allowlist, the limits); by hand, with a real phone, the checks in
    `manual-checks.md`. Level: H for the section, A for the phone; R:
    `scripts/demo-vault.mjs check` for the note.

16. UniVerso found on the network ([ADR
    0097](../adr/0097-universo-found-on-the-network-and-a-bad-dns-survived.md);
    note 32, section 6, *O caminho mais curto*): in *Settings › Servers*,
    *Encontrados nesta rede* lists a UniVerso announced on the network with
    the address each row will use and *sem HTTPS* when it is plain; a click
    fills that address and starts the sign-in as if typed, and nothing
    connects before it. A server with its own TLS and no `VERSO_PUBLIC_URL`
    is listed with what to set and no button. Changing section ends the
    browse. By machine: `app/ui/e2e/servers-found.spec.mjs` (the harness
    feeds the list) and `app/ui/test/serversFound.test.mjs`; by hand, on a
    real network, the checks in `manual-checks.md`. Level: H for the list,
    A for the network; R: `scripts/demo-vault.mjs check` for the note.

17. Files only in the cloud, downloaded from the sync card ([ADR
    0043](../adr/0043-placeholder-guard.md), decided 2026-10-27; note 31,
    section *Syncing a folder from this computer*): *Settings › Sync* lists
    files not on this computer yet with *Baixar N arquivos (X MB)*; the size
    is said before anything starts; a disk without room (or whose room cannot
    be told) refuses, with the message, and downloads nothing; while it runs
    *Baixando 12 de N…* is announced and *Parar* ends the run after the file
    in hand; files that cannot come down stay listed with their reason and
    the older `.Name.ext.icloud` form is listed as not downloadable from
    here; a file already synced and sent back to the cloud is not in the card
    but in the quiet line *estão só na nuvem; o servidor tem a cópia*. By
    machine: `app/ui/e2e/sync-placeholders.spec.mjs` (the harness answers
    `placeholder_plan` and `fetch_file`), `app/ui/test/syncPlaceholders.test.mjs`
    and the Rust tests of `sync/cloud_only.rs` and `tests_sync1.rs`; by hand,
    on real evicted iCloud files, the check in `manual-checks.md`. Level: H
    for the card, A for iCloud; R: `scripts/demo-vault.mjs check` for the
    note.

## 14. Features, oracle, sheets and worlds (notes 23 and 24, the Fractal campaign)

Open note 23 (*Fichas*, the sheets) and note 24 (*Oráculos e Criação de Mundos*,
the features, the oracle and the wizard) in Leitura, in a folder that has the
demo content. The steps below follow them (1 to 3 in note 24, 4 to 6 in note 23); the Fractal campaign is
the folder `Campanha Fractal/` beside it ([ADR
0098](../adr/0098-world-and-campaign-wizard-template-bundles.md), [ADR
0099](../adr/0099-visual-markdown-statblocks-and-cards.md), [ADR
0102](../adr/0102-creative-oracles-and-improvisation.md), [ADR
0103](../adr/0103-feature-presets-and-capability-flags.md)).

1. *Ajustes* › *RPG & Mesa Solo* › *Dados e RPG* lists five switches, *Dados*, *Tabelas
   sorteadas*, *Oráculos*, *Fichas* and *Assistente de mundo e campanha*, all
   on; the shortcuts *Tudo* and *Só escrita* are in *Aplicação* › *Recursos*; the old "Modo de Uso" is
   nowhere. *Só escrita* first says what it will turn off and does nothing on
   *Cancelar*. Turn *Oráculos* off, close Settings: the `[!oracle]` callout of
   the note is drawn with no *Consultar Oráculo* button, and ⌘⇧P offers no
   *Oráculo (sim/não e faíscas)…*. Turn it on: the button is back. No file
   changed (note 24 in Fonte reads as before). Level: H; E: `oracle.spec.mjs`
   (the switch), `statblock.spec.mjs` and `world-wizard.spec.mjs` (the
   others); U: `test/capabilities.test.mjs`.
2. The oracle in the note. In the callout of note 24 *A patrulha da guarda ouviu o
   barulho da invasão?* click *Consultar Oráculo*: the dialog opens with the
   question filled in, three tabs (*Sim ou Não*, *Faíscas*, *Tabelas*) and the
   five odds as a radio group. *Consultar* shows one of the six answers with
   the d100; *Gravar no callout* writes one line into the callout and closes.
   Again, same question: a second line below the first. Edit the question's
   words in the dialog and consult: the lines the oracle wrote are replaced,
   the line about the *oficial novato*, which was typed by hand, stays. With
   the caret outside a callout, the button reads *Inserir na nota* and a new
   callout appears at the caret, never inside a quote, a table or a code
   fence. With two `[!oracle]` callouts in a note, change the second one's
   text outside Verso (the reading view draws only that callout again):
   its *Consultar Oráculo* opens with its own question and writes into it,
   never into the first, and never says the callout moved (ADR 0102,
   amendment of 2026-10-31: the core numbers each callout's line,
   `data-oracle-line`). Level: H; E: `oracle.spec.mjs`; U:
   `test/oracleLocate.test.mjs`, `test/oracle.test.mjs`; R: the dialect's
   `render.rs`.
3. The oracle's settings. *Ajustes* › *RPG & Mesa Solo* › *Oráculos e Solo RPG*
   opens with one sentence of what the oracle does, *Experimentar o oráculo*
   (the dialog opens over the page) and *Compartilhado com quem abre esta
   pasta* — no file path anywhere. The odds are five bars split in the six
   answers, with a legend; picking the style *Ironsworn* saves it at once in
   the folder's settings and the bars lose their "mas…" parts; *Desfazer*
   brings *Equilibrado* back. In *Ajustar à mão…*, setting *Quase certo*'s
   *Não* to 3 shows *faltam 3%* and saves nothing; making the row 100 saves
   it and the style reads *Personalizado*; *Voltar ao padrão* restores the
   table. *Faíscas de ideias* has no language switch: off, its preview shows
   the window's language (*Descobrir* in Portuguese, *Discover* in English);
   *Usar minhas próprias palavras* turns the four lists into chips — Enter
   adds (a comma list adds each), × or Delete removes, the last word of a
   list stays and says why — each change saved by itself; *Voltar às
   palavras do Verso* turns it off. *Nova tabela* writes a note holding a
   list with a `^id` (the text shown first), and the oracle's *Tabelas* tab
   then lists it with the note it comes from. Where the folder is only read
   the page says why and every control is disabled. All of it holds at
   340 px and in dark. In a room on a server the draw is the server's and
   another window sees a notice with the asker's name. Level: H (the room:
   the harness plays the server, `src/harness/room.ts`); E:
   `oracle-settings.spec.mjs`; U: `test/oracleData.test.mjs`; the real room,
   in `manual-checks.md`.
4. Statblocks. Note 23 holds one card for each built-in layout (34), none with
   an error badge, and `tutorial-sheets.spec.mjs` counts them. In the *Criatura
   d20* card the dice (`+4 to hit`, `4 (1d4 + 2)`) roll with a click, the card says the
   result and the note in Fonte is unchanged; the *PV atuais* buttons − and +
   change `hp_current` and nothing else of the block. In the *Fatos e
   contadores* card: a box of *estresse* or *relógio* marks up to it, clicking the
   last one clears it; Tab, the arrows, Home and End work the group. *Ver
   código* / *Ver ficha* switches in both views. Turn *Fichas* off: every
   block is code. Level: H; E: `statblock.spec.mjs`; U:
   `test/statblock.test.mjs`, `test/statblockRender.test.mjs`.
5. Layouts. *Ajustes* › *RPG & Mesa Solo* › *Fichas e Templates* lists the
   built-in layouts (the open systems, *Fractal — Personagem*, *Fractal —
   Desafio*, and the generic ones) as *Embutido*. *Editar* on one copies it
   into the folder, says so at the top of the editor, and shows the tree of
   blocks beside the card drawn from a sample. *Adicionar bloco* lists the
   types with a line each; a *Texto* block with a fixed text shows in the
   card at once; *Salvar* writes `.verso/layouts/<id>.json` and the list now
   shows the copy as *Da pasta*. Closing with unsaved changes asks first.
   Moving a block by drag or Alt+arrows and ⌘Z: by hand (`manual-checks.md`).
   Level: H; E: `layout-editor.spec.mjs`; U: `test/statblockEditor.test.mjs`,
   `test/statblockFolder.test.mjs`.
6. The Fractal campaign (`Campanha Fractal/Mundo`, opened from the card on the
   tour or from note 23). The first line is Fractal's credit, word for word as
   *Créditos e agradecimentos* has it. *Yara do Farol*: a click on a box of
   *Fôlego* changes `reserva_2_atual` in Fonte and nothing else; *Quebrado* on
   a fact strikes it, writes `quebrado: true` and moves the count (*N de 3
   quebrados*); *Rolar (Fractal)* asks for the facts that apply and shows the
   result as the system reads it. *Desafio - A Maré Sem Fim*: its first
   obstacle is a link to *Arco - O Farol Apagado*, whose second is a link to
   *Episódio - A Luz Estranha*; each link opens its note, and the graph shows
   the three as a chain. *Sessão 01*: two oracle callouts with answers that
   piled up; *Consultar Oráculo* on one adds a line and keeps the hand-written
   ones. Level: H; E: `statblock.spec.mjs` (the card and its two writes);
   S: `scripts/demo-vault.mjs check` (the links).
7. The project wizard. ⌘⇧P › *Novo projeto a partir de modelo…* (or the create
   menu): a name, a folder, four bundles, a preview that lists folders and
   files. *Criar estrutura* writes nothing and shows *Confira o que será
   criado*: every folder and file with a box and a name. Untick a folder and
   the files inside it go with it; untick a note; *Criar agora* creates only
   what is ticked and reports it; the first note opens. With *Assistente de
   mundo e campanha* off, the command is gone. *Gerador com IA*: *Copiar
   System Prompt para IA* copies and sends nothing; a bad pasted JSON answers
   with the fault and *Copiar pedido de correção para a IA*. A valid pasted JSON,
   *Validar e Importar*, becomes a card and the file `.verso/bundles/<id>.json`;
   pasting it again keeps it under a new id and says so; with the window in
   English the four built-in bundles list and create English folder and note
   names (*Sessions*, *Templates/Session Log*); close the wizard and
   open it again: the cards are still there (read from the folder). Level: H; E:
   `world-wizard.spec.mjs`; U: `test/bundles.test.mjs`, `test/bundleStore.test.mjs`.
8. *Ajustes* › *Aplicação* › *Créditos e agradecimentos*: the people and
   works the app starts from, the notices of the shipped layouts and the open
   software, each with *Abrir* that opens its site in the browser. Level: H
   (the page); A (the link opening in the system's browser); U:
   `test/credits.test.mjs`.
9. Maps from Watabou's generators ([ADR 0120](../adr/0120-maps-from-watabous-generators.md);
   note 24, *Mapas dos geradores do Watabou*). Export a dungeon at
   watabou.github.io/one-page-dungeon as JSON and as Markdown. ⌘⇧P ›
   *Importar mapa do Watabou…*: drop both on the dialog (or *Escolher
   arquivos…*). It reads *One Page Dungeon “…”: N salas numeradas, com o
   desenho.* and *Cria a pasta “…” com a nota, o board com o desenho e
   ….json.*; nothing is written yet. *Importar*: the folder appears with its
   note (the folder's own) and the JSON, the note opens (properties
   `generator`, `seed`, `generator_link`, `map`; then the generator's text,
   in English, as exported) and the board opens beside it: the rooms, walls,
   doors, water and columns drawn by Verso, the room numbers where the
   generator puts them, matching the note's list, and the note as a card.
   Double-click the drawing and move a wall: it is an ordinary drawing. Import
   the same files again: the dialog offers the folder of the last import
   (not the new map's folder in front); the folder is *“… 2”*, the first
   untouched. Save a region at watabou.github.io/perilous-shores and import
   it: one note, *Cidades*, *Perigos*, *Lugares*; click a town: its note is
   made with its description, `seed`, the generator embedded at that seed
   (asked about once) and *Abrir no gerador*. Export a house at
   watabou.github.io/dwellings (*Export › as JSON*) and import it: *Dwellings
   “…”: N andares, M cômodos, com o desenho.*; the note says the house in a
   sentence and lists every room under *Porão (B)*, *Térreo (GF)*, *1º andar
   (1F)*…, with its squares, doors, stairs and windows; the board has one
   frame per floor, side by side, the stairs at the same spot in each, rooms
   named as in the note (*Room 1*, *Room 2* where a floor has two), the
   windows over the outer walls, the entrance's arrow, a spiral stair as a
   round tower. A city's JSON alone is not imported: the dialog asks
   for its picture.
   **Watabou's own drawing** (item 2, revised 2026-11-15): export the
   dungeon again with *Export as › SVG* and *Save as PNG* too and drop the
   four files: the dialog adds *O desenho do próprio Watabou vira o mapa do
   board, alinhado às salas…* and *o board com o desenho do Watabou*. The
   board's map is the generator's picture (parchment, hatching, the keys'
   boxes); a round pin with each number sits exactly on the picture's own
   number — hover: the note's preview; click: the note opens. The map
   tools' *Mostrar o traçado* shows Verso's tracing in blue: every wall on
   the picture's walls, the columns on the picture's columns; press again:
   hidden. It is this window's own view: the file's bytes do not change (check the
   .canvas), no undo step, and a second window or browser on the same
   board still sees none; reopening the board shows it again. The recommended export: *Export as › PNG…*
   (Shift+E, cell size 70) and *Export as › JSON* alone: the dialog says
   *alinhado às salas* with no word about turning; the map (no title, no
   numbers, transparent round it) lies square at the board's origin and
   the four numbered pins sit in rooms 1–4. A *Save as PNG* page with the
   JSON and no SVG: *Este PNG não se encaixa nas salas do JSON…*, Verso's
   drawing. Exported with *View › Rotate-to-fit* on
   (the generator's default), the dialog adds *O desenho do Watabou veio
   girado N°…* naming that menu, and the note ends with the same warning;
   exported with it off: no such line, the map square to the board.
   Drop only the JSON and the PNG: *Para o desenho
   do Watabou ficar alinhado às salas, solte também o SVG…* and the board
   is Verso's drawing. A house with each floor's *Export › as SVG* (and
   *as PNG*): each frame shows that floor's picture, the room names the
   generator's; *Mostrar o traçado* lines the walls up on every floor. A
   village (*Export as › JSON* and *› PNG*): a folder with the note
   (`generator: village-generator`) and a board whose map is the picture.
   On a phone (390 × 844): ⋯ › Board › *Mostrar o traçado* does the same;
   the numbered pins stay tappable. ⌘⇧P › *Novo mapa gerado…*: pick a generator, the seed drawn (or
   typed), *Criar nota*: the note embeds the generator (asked about once)
   with `seed` in its properties. A dungeon with a secret door (a dashed
   line across a way): on the board's map menu, *Ver como leitor* — the
   dashed line is gone, the rest of the drawing stays; on a UniVerso table,
   a player who opens the board (and her synced copy of the file) has no
   secret door and no `walls` (fix of 2026-11-15). Level: H (the import,
   the drawing, the region, the generated note); A (the generator's
   *Export* inside the note saving into the folder, the player's view on a
   UniVerso, `docs/reference/manual-checks.md`); E:
   `watabou-import.spec.mjs`; U: `test/watabou.test.mjs`,
   `test/watabouHouse.test.mjs`, `test/watabouPicture.test.mjs`; S: `tests_board_walls.rs`,
   `crates/verso-core/tests/canvas_walls.rs`.
10. A Watabou map into a board that is open (ADR 0120, "Into a board that
   is open"; note 20, *Board e Relações*). Open a board
   with a card on it; in *Desenho*, *Inserir › Importar mapa do Watabou…*:
   the dialog says *O mapa entra no board “<nome>”, à direita do que já
   está nele, cada cena coberta de névoa.*; import the dungeon's JSON and
   Markdown: a folder with the note (`map:` naming the open board) and the
   JSON, **no** new `.canvas`; the dungeon's scene appears to the right of
   the card, selected and in view, covered by fog, its walls in the walls
   editor, its grid on the cells; one ⌘Z takes it all away. Right-click an
   empty part of the board: *Importar mapa do Watabou…* first in the menu;
   import the same dungeon again: a second scene further right, its own
   ids (`wb-scene-<tag>`), its own fog; *Revelar tudo* on one leaves the
   other covered. A house: one covered scene per floor. On a phone (390 ×
   844): ⋯ › Board › *Importar mapa do Watabou…*. As a player (or a reader)
   the entry is not offered. Level: H; E: `watabou-into-board.spec.mjs`; U:
   `test/intoBoard.test.mjs`.

## 15. Structured data as a diagram (note 16, the sample files)

Open note 16 (*Dados Estruturados como Diagrama*) and the two files of
`Dados de Exemplo/` in a folder that has the demo content ([ADR
0106](../adr/0106-structured-data-as-a-diagram.md)).

1. `npcs-da-campanha.json` opens as text, with *Texto | Diagrama* at the top of
   the tab. *Diagrama* draws boxes and lines: the root, *npcs* with its three
   people, each with *itens* and *segredo*, and *locais*. A cut value has a
   *…* that shows all of it; Esc closes. *Texto* brings the editor back, and
   the file on disk is as it was (nothing is ever written by the diagram).
   Level: H; E: `datagraph.spec.mjs`; U: `test/datagraph.test.mjs`.
2. Drag a box by its title: what hangs under it goes along; with Alt held,
   only the box. Close the tab, open the file again as a diagram: the boxes
   stand where they were put. *Arrumar de novo* puts them back. Level: H; E:
   `datagraph.spec.mjs`.
3. Fold a branch with its arrow or Enter: the box says *3 itens* or *6
   chaves* and what hung under it is gone; *Recolher tudo*, *Expandir tudo*
   and *Expandir até o nível…* do the same for all. Search *revelada*: the
   match inside a folded branch opens the way to it; Enter and Shift+Enter
   go on and back, Esc clears. Level: H; E: `datagraph.spec.mjs`.
   On a phone (390 wide) the toolbar is one row of icons (search, zoom out,
   zoom in, fit, "…"); the "…" menu holds *Recolher tudo*, *Expandir tudo*,
   *Expandir até o nível…*, direction, *Arrumar de novo*, *Salvar como
   board…*; the search opens over the row; the one-line hint is dismissed
   for good. Level: H; E: `datagraph-phone.spec.mjs`.
4. Open the same file in a second pane (⌘\) as text and click a box: its range
   is selected in the text; put the caret in the text and the box holding it
   is marked; type a letter and the diagram follows after a pause; break the
   JSON and the last diagram stays under a line with the error and *Ir ao
   erro*, which goes to the place. Level: H; E: `datagraph.spec.mjs`.
5. By keyboard only: Tab into the diagram, ↓ ↑ between siblings, ← to the
   parent, → to the first child, Enter or Space folds, Alt+arrows moves the
   box, T goes to the text, / to the search. A screen reader reads a tree,
   with levels and *expandido*/*recolhido* (VoiceOver: by hand,
   `manual-checks.md`). Level: H; E: `datagraph.spec.mjs`.
6. Right-click a row: *Copiar caminho* gives `$.npcs[0].itens`, *Copiar valor*
   the value. Level: H; E: `datagraph.spec.mjs`.
7. `npcs-da-campanha.yaml`: two roots (*#1*, *#2*, a second document), a
   dashed line from `conhece: *aliados` to the box marked `&aliados`.
   Level: H; E: `datagraph.spec.mjs`; U: `test/datagraph.test.mjs` (a file built
   to expand into millions of values draws a few boxes).
8. Note 16's own ```json block: *Ver como diagrama* on the block opens its
   diagram in a tab beside, read-only, without the text switch. Level: H; E:
   `datagraph.spec.mjs`.
9. *Salvar como board…* (the bar, or ⌘⇧P): a dialog with the name, the folder
   and *O board terá N cartões de texto e M linhas*; *Criar board* writes the
   `.canvas` and opens it. Level: H; E: `datagraph.spec.mjs`.
10. *Ajustes* › *Aplicação* › *Recursos* › *Diagrama de dados* off: no
    *Texto | Diagrama* on a new tab and no button on the blocks; no file
    changed. On: back. Level: H; E: `datagraph.spec.mjs`.
11. A trackpad's pinch or Ctrl with the wheel zooms the diagram (not the
    window); two fingers on a screen pinch and move it. Level: H (the wheel);
    the fingers by hand.

## 16. Colour swatches (note 06)

Open note 06 (*Colour Swatches*) in a folder that has the demo content
([ADR 0108](../adr/0108-colour-swatches-for-colour-codes.md)).

1. *Leitura*: a small square of the colour before each code of the note, in
   inline code, in the code block and in the table; none beside a bare
   `#abc`-style tag in text; none inside `[[nota#abc]]`. A click on a square
   opens nothing. The file on disk is as it was. Level: H; E:
   `swatches.spec.mjs`; U: `test/colour.test.mjs`.
2. *Editar* and *Fonte*: click the square of `#1d9e75` (or Tab to it and
   Enter): the picker opens below it, inside the window, with the code at the
   top, the saturation and brightness square, the opacity strip and the hue
   strip. Drag and let go: only the code's characters change, in the same
   format (hex case and digits, `rgb()` with spaces or commas, `hsl()`);
   ⌘Z puts the original back; Esc closes it and puts the code back. Level: H;
   E: `swatches.spec.mjs`.
3. By keyboard only: Tab goes round the three controls, the arrows adjust
   (Shift for bigger steps), Enter applies and closes. VoiceOver reads each
   control by name (by hand, `manual-checks.md`). Level: H; E:
   `swatches.spec.mjs`.
4. On a phone's width the picker stays inside the screen. Level: H; E:
   `swatches.spec.mjs` (`@layout`).
5. *Ajustes* › *Aplicação* › *Recursos* › *Amostras de cor* off: no square
   anywhere, no file changed. On: back. Level: H; E: `swatches.spec.mjs`.

## 17. The table (note 25)

Open note 25 (*The Table*) in a folder that has the demo content
([ADR 0107](../adr/0107-the-table-a-shared-roll-and-chat-log.md), phase 1).

1. Open the right panel, tab *Mesa* (the *Table*): empty, with the line that
   says it is this window's and not kept. Roll `dice: 1d20+3` in the note,
   a table's `dice:` and the palette's *Rolar dados…*: three lines, oldest
   first, each with *Você*, the time, the note (a link that opens it; the
   roller has none), the notation, a chip per die and the total. The note on
   disk is as it was. Level: H; E: `table.spec.mjs`; U: `test/tableLog.test.mjs`.
2. On a board, a `dice:` in a text card rolls at rest: a line with the board's
   name. Level: H; E: `table.spec.mjs`.
3. In a shared note (a UniVerso), another person rolls: with the panel
   closed, the *Mesa* tab, the right panel's buttons and the phone's *Painel*
   show a count; open it: the count is gone, the line has their name, a screen
   reader says "Bia rolou: …" once (the panel's own region; the note's is
   quiet). The rolls the room held when the note was opened are there, not
   counted. Level: H (the room is the harness's); E: `table.spec.mjs`. By hand
   on a real server: two windows, `manual-checks.md`.
4. *Ocultar daqui pra trás* empties the list in this window only, *Mostrar de
   volta* brings it back; a roll made after the hiding is shown. Level: H; E:
   `table.spec.mjs`.
5. *Adicionar à nota…* on a line: pick a note, read the sentence that will be
   written, *Cancelar* writes nothing, *Adicionar* appends one line after a
   blank one (who, time, link to the note, notation and total); a note that
   changed meanwhile is refused. Level: H; E: `table.spec.mjs`.
6. A roll heard with the roller's dice (`styles`) draws its chips in them; a
   malformed style falls back field by field. With the 3D dice on, a room
   roll falls in 3D; *Mostrar em 3D as rolagens dos outros* off, it does not.
   Level: H; E: `table.spec.mjs`. Falling in the roller's dice waits for the
   server to send them (phase 2).
7. *Ajustes* › *RPG & Mesa Solo* › *Dados e RPG* › *Mesa* off: no tab, no
   button, no count; the dice roll as before. On: back. Level: H; E:
   `table.spec.mjs`.
8. On a phone's width, *Painel* › *Mesa* opens a sheet down to the screen's
   foot (the floating bar steps aside while it is out), that never scrolls the page sideways; the add button is
   at least 32 px. Level: H; E: `table.spec.mjs` (`@layout`).
9. Saved rolls (note 25, *Saved rolls*): in the dice row under the message
   field, the bookmark button opens a pop-over; *Escolher nota…*, pick a note
   with two lines like ``- Ataque da Bia: `dice: 1d20+7` ``: two buttons, named
   *Ataque da Bia* and the other line's text. Click one: the pop-over closes,
   the message field holds `/r 1d20+7` and nothing is rolled; step the modifier
   and press the dice button. Open the bookmark again, type a name, press
   *Salvar*: one line is appended to the note, a button appears. On a server as
   a reader there is no *Salvar*; as a player with a note granted to that player
   alone, the pop-over names it by itself. On a phone's width the pop-over stays
   inside the window and each button is at least 44 px. Level: H; E:
   `saved-rolls.spec.mjs`; U: `test/savedRolls.test.mjs`.
10. The dice row (note 25, *Composing a roll*): under the message field there is
    one row, about one button tall: d4 d6 d8 d10 d12 d20, the dots, a number
    field showing 0, KH, KL, the bookmark and the dice button. Click the d6
    twice and the d20 once: the field reads `/r 2d6+1d20`, badges show 2 and 1,
    nothing is rolled. Right click the d6: `/r 1d6+1d20`. KH: `/r 1d6+1d20`
    becomes two dice each with `kh1` (`/r 2d6kh1+2d20kh1`), KH lights; KH again
    undoes it. The dots open d2 d3 d66 d100 dF; Escape closes them. Type
    `/r 3d8+2` in the field: the d8 badge says 3 and the number field 2. Press
    the dice button: one roll in the log and the field empty; at a server the
    button reads *Rolar em segredo* while *Secreta* is on. In the message
    field, `Shift+Enter` breaks the line and `Enter` sends; the log shows both
    lines. On a phone's width the row fits (it may scroll inside itself, never
    the page) and its buttons are at least 40 px tall. Level: H; E:
    `composer.spec.mjs` (`@layout`); U: `test/composer.test.mjs`.
11. The message box (note 25, *Everyone's table, on a UniVerso*): the foot of the panel
    is ONE box — no notation field, no row of image / dice / Secreta buttons.
    The field starts three lines tall (two on a phone) and grows to eight.
    The paperclip picks an image; a screenshot or an image copied and pasted
    with `Ctrl+V` / `⌘V`, right click › *Colar* or a long press › *Colar* on a
    phone, or dropped on the panel, waits in the box as a thumbnail with an
    ×; `Enter` sends the image and then the text. A GIF stays animated in the
    log; 10 MB and the type are checked when it is pasted. A reader has no
    paperclip. The selector in the dice row (*Pública* / *Secreta*) makes the
    next roll secret. As the owner of a server's folder that is not a table,
    the panel shows *Tornar esta pasta uma mesa*; after it, *Abrir a janela da
    Mesa*; in a folder only on this computer, one line says why there is no
    table. A folder of this computer synced with a server's table, its window
    opened before the server is reached: once the link is up the panel shows
    the table, never *Tornar esta pasta uma mesa* (the real-app retest of
    2026-11-22, N5; S: `tests_live_table::a_window_that_asked_the_tables_before_the_link_was_up_is_told_to_ask_again`).
    Level: H (the real app's paste menu is H only); E:
    `table2.spec.mjs`, `campaign.spec.mjs` (`@layout`).

## 18. Running a table (note 26)

Open note 26 (*Running a Table*) in a folder that has the demo content
([ADR 0110](../adr/0110-a-table-is-a-campaign-folder.md), phase 1). The folder
must be a server's, and the person its owner.

1. Right-click a folder › *Tornar esta pasta uma mesa*: the *Mesa* dialog
   opens, the status line says the folder became a table, the folder has the
   table mark, and every note under it has the padlock "Oculta da mesa". On a
   folder of this computer alone the row is not there. Level: H; E:
   `campaign.spec.mjs`.
2. Right-click a hidden note › *Acesso…*: the table has a *Whole table* row and
   one row per player, each *Does not see*, *Sees* or *Edits*. *Whole table* ›
   *Sees* releases the note to everyone and the padlock goes; setting one player
   to *Sees* releases it to them alone (the others never see it), and a player
   set to *Edits* is added to those who see it, with a warning if the note has
   secret blocks. With several notes selected, *Access for N files…* sets them
   at once. On a folder of the table, *Acesso…* applies to everything inside it
   (the footer has *Cancel* / *Apply* and says *Changes N files*). Each row is
   one compact select; a note saves at once and the footer says *Salvo ✓* with
   *Desfazer*. Level: H; E: `campaign.spec.mjs`, `audience.spec.mjs`,
   `access-dialog.spec.mjs`.
   Inside a note of the table, the users icon beside the star lists who sees
   it: hover, tap, or Tab + Enter; Esc closes; on a phone it is a bottom sheet.
   Level: H; E: `audience.spec.mjs`.
3. In the dialog: *Mesa aberta* off and on; *Convidar jogadores* › *Gerar link*
   shows a link to copy (single use, 7 days); *Liberar tudo* asks first; the
   limits take 1,000 to 200,000 entries and 1 to 30 MB and refuse the rest;
   *Desfazer mesa* asks first. Level: H; E: `campaign.spec.mjs`. The invitation
   itself, with the fresh proof, is the server's: A.
4. Right-click a note › *Acesso…* › *Edits* on a player's row (or on *Whole
   table*); right-click a hidden note › *Acesso…* › *Nome secreto* (in *More
   options*). Level: H; E: `campaign.spec.mjs`.
5. As a player (a second account, the invitation's link): the tree has only
   the released notes; a link to a hidden note reads "texto 🔒", with an alias
   "apelido 🔒", a secret name ▒▒▒▒, an embed "🔒 (ainda não revelado)"; the
   quick switcher does not find a hidden note; a note granted to the player can
   be typed in, the others refuse it. Level: H; E: `campaign.spec.mjs`. With
   the real server: A, and every read path is tried in
   `crates/verso-server/src/tests_campaign.rs` (U).
6. Close the table (*Mesa aberta* off) with a player inside: the player's
   window leaves the folder, and opening it again answers "a mesa está
   fechada"; the owner enters. Level: U (`tests_campaign.rs`); A with two
   accounts.
7. The dialog's exceptions. Right-click a folder › *Acesso…*: set *Whole table*
   to *Sees*, then *Apply*; the footer says how many files change. Then set one
   file inside the folder to *Edits* for a player: the folder's dialog has the
   line *1 file with own access · View*, which opens a second view with a
   search and *↺ Follow* on each row; the button returns it to the folder's
   access and the list empties. After a change of the folder, the dialog asks
   *Keep* (default) or *Follow the folder in all*; *Follow the folder in all*
   in the second view asks first. Level: H; E: `access-dialog.spec.mjs`.
   Folder page strip: under the folder's title, *MESA ● Aberta · N players · N
   online* with *Access…*, *Invite*, *Open the Table* and the gear (the *Mesa
   aberta* switch is in the settings); a player sees one line and *Join the
   Table*. Level: H; E: `campaign.spec.mjs`. A file moved into the folder
   from elsewhere keeps its own access and is listed as an exception. Level: H.
8. The tree's marks. A hidden note has a padlock beside it; a note a player
   edits has a pencil, still there after a note is made or renamed and after a
   lost connection comes back. Inside a table a player does not see the folder's
   own padlock. Level: E for the pencil (`table-edit-marks.spec.mjs`), H for the
   rest.
9. The four rights (ADR 0113 K.6). In the Table window, the players list has a
   *Direitos* count per player, `0/4` for a new player; its button opens four
   switches under the row: *Imagens*, *Arquivos*, *Cria notas*, *Cria boards*,
   all off, each saving at once ("Salvo"); under the table a box per right for
   everyone, mixed when the players differ. On a phone each target is 44 px and
   nothing scrolls sideways. As that player (a second account): with *Imagens*
   the attach and paste controls appear at once, without a reload, and an image
   goes to the chat; a PDF or an audio file there says "O mestre não te deu o
   direito de enviar arquivos; nada foi enviado." until *Arquivos* is on (and
   then it lands in the table's attachments folder). Turn the rights off: the
   controls go. Level: H; A with two accounts.
   A player who *Edits* a board in a folder pastes a new image on it: the file
   lands in `assets` beside the board (whatever Settings > Files and links
   says), not in the table's attachments folder; the game master and the
   players who see the board see the image, a player who does not see the board
   does not, and the chat's images still go to the table's attachments folder.
10. A player who *Edits* a note. As that player, drag a roll or a chat message
    from the *Mesa* panel onto the note's text: a line shows where it lands, and
    one ⌘Z takes it back. An image does not drag; use the message's ⋯.
    Level: H; A with two accounts.
11. A player who *Edits* a board. As that player, move a card the player may see:
    the other players see the move live. The locked cards of files the player
    does not see stay locked cards. Level: H; A with two
    accounts.
12. A player who *Edits* a folder. As that player, *Rename* is offered on what is
    in it; *Delete* and moving files are not. *New note*, *New folder* and *New
    base* appear only with *Cria notas*, *New board* only with *Cria boards*
    (a keyboard shortcut for the missing one says "O mestre não te deu o
    direito de criar boards." where the player is). A player who *Edits* a file
    (no right at all) pastes an image into it and renames it; a PDF needs
    *Arquivos*. Level: H (by hand;
    no E yet).
13. The table's log end. In the *Mesa* panel, send a message: the log scrolls so the
    whole new card, border included, is above the composer. Scroll up, have
    another person send one: the log stays, a *New message ↓* button with a count
    appears above the composer and jumps to the end; it goes away at the bottom.
    Also at 390×844. Level: H (E not run on the Mac).
14. An image arriving late. On a desktop folder synced with a server, have a player
    in the browser paste an image into the table's chat. In the *Mesa* panel the
    card shows "arriving…" for a moment and then the picture, without reloading
    the window and without the other cards blinking. Stop the sync (offline) before
    the player sends: after about a minute the card is the file name with "try
    again"; go back online, click it, the picture loads. Level: H (needs a server
    and a synced desktop; E not run on the Mac).

15. The table's dashboard (ADR 0110 item 8, phase 2). Open the page of a folder
    that is a table (the button at the end of its row): under the *MESA* line,
    *Painel da mesa*, a heading and a landmark. As the game master: *Nenhuma
    sessão ainda.*, *Abrir sessão*, the *Próxima sessão* field with *Guardar*,
    *Abrir a Mesa*, the quick dice, *Novidades*, *Fichas* (a note one player
    alone edits), *Do grupo*, *Ocultas* with *Liberar* and *Liberar tudo*, and
    *Ver como jogador*. As a player: the same page without any of the game
    master's controls, and no line of a note the player does not see. At 390×844
    one column, every button at least 44 px, no sideways scroll; landscape too.
    Level: H; E: `table-play.spec.mjs` (Docker).
16. A session. *Abrir sessão*: the note `Sessões/Sessão 1 — <date>.md` appears in
    the table's folder (from `Modelos/Registro de Sessão.md` when the folder has
    the campaign bundle), the *Mesa* log says *Sessão 1 começou*, the dashboard
    *Sessão 1 em andamento*. Roll and write at the table, then *Encerrar
    sessão*: a dialog with the recap's lines to edit; *Escrever na nota* appends
    them under *## Resumo*, *Agora não* writes nothing. Level: H; E:
    `table-play.spec.mjs`; S: `tests_table_play.rs`.
17. *Mostrar à mesa*. On a released note (dashboard eye, or the tree's right
    click): every player who sees it gets a card with the note, *Abrir* and
    *Fechar* (Escape); on a phone a sheet from the bottom. On a hidden note the
    question *“…” está oculta. Liberar para a mesa toda e depois mostrar?*;
    *Liberar e mostrar* releases and shows. A player who does not see the note
    gets nothing. Level: H (two windows: A); S: `tests_table_play.rs`,
    `tests_table_play_leaks.rs`.
18. *New* notices. Release one note: a player gets *Novo: … foi revelado* with
    *Abrir*; *Liberar tudo*: one notice, *N notas reveladas*, with *Ver no
    painel*; *Novidades* lists each. A player who gained nothing gets nothing.
    The kind *Revelações* is in Settings › Notifications. Level: H; S:
    `tests_table_play.rs`.
19. *Ver como jogador*. Pick a player: another window (a browser tab; the
    system's browser from the desktop) shows the table as that player sees it,
    with the banner *Vendo como …: só para olhar*; nothing there writes, rolls or
    joins the table; after an hour, or the player taken out of the table, the
    page says the view ended. Level: A (needs a server with `--web`); S:
    `tests_table_play.rs`, `tests_table_play_leaks.rs` (every command).
20. A secret pin revealed. On a table's board, select a secret pin › *Revelar…*:
    *À mesa toda* takes its mark off (the file changes, Obsidian sees it);
    *A jogadores escolhidos* › tick a player: only that player sees the pin over
    the board, its note only if released to them; untick hides it again. Level:
    A (two windows); S: `tests_table_play.rs`.

## 18b. A focuses file only in the cloud (ADR 0043)

With a folder whose `.space/waypoints.json` is an iCloud placeholder (macOS):

1. Open the Focuses tab: the notice says the file is in the cloud, with a
   "Download now" button. Nothing was downloaded yet.
2. Click it: the status line says it is downloading, then that the focuses
   were read again; the notice goes away (or the make.md focuses appear).
   If the folder was never asked about keeping focuses the same as make.md's,
   the question comes up once now. After "no", the notice reads "Focuses kept
   in Verso only" with a "Change" button that opens Settings › Organizing.
3. A focus with no folders shows the hint to right-click a folder or file in
   the note list and choose "Add to focus…".

### Quiet saving and indexing

1. Type in a note with a long title (two lines at a narrow width) and pause:
   the title does not rewrap, the scroll does not move, no glowing line shows
   at the top, and "Saved." leaves the status line by itself. Level: A.
2. Open a large folder: after about a second and a half the progress shows;
   it goes when the walk is done. Level: A.
3. Scroll to the middle of a long note, click at the end of a line, type and
   pause until "Saved.": the scroll does not move, the caret stays on that
   line at the same height, and typing goes on there. The same in Fonte and
   in a code file (`.js`). Automated: `e2e/scroll-on-type.spec.mjs`. Level: A.
   On a phone, the row with **Salvar** comes when typing begins and goes at
   the save: the line being typed does not move on the screen either time.
4. With a code file open, run `touch` on it in a terminal (the same text, a
   new time), then type and pause: it saves with no conflict banner and the
   view stays where it was. Change its text outside instead: the banner shows
   both versions, as before. Level: A.
5. Open a long note with a few properties at the top (three or more), in
   Editar, scroll down to its very end, click at the end of the last line,
   type a word and pause until "Saved.": the heading above the caret stays at
   the same height on the screen (before, it dropped by the properties
   panel's height, about 150 px with three). Again in Fonte, and at the end
   of a long code file. Automated: `e2e/scroll-on-type.spec.mjs` (its tests
   "scrolled to its end"). Level: A, in the Mac app (WebKit).

## 19. The end

1. The log after the line noted: no `ERROR`. The app's stderr: empty. The
   console: nothing red. Level: A; E: every test, in the harness.
2. Put back what a step changed in the shared settings (the right panel's
   tab, the palette, the theme).

## Theme per folder and per person (ADR 0100 item 4, 2026-10-27)

1. Open two folders in two windows. In window A open Settings › Aparência › Temas:
   "Só nesta pasta" is selected (opening the panel stores nothing). Pick another theme: window A changes, window B (another folder) does not, in the gallery, the theme builder and the suggestion banner alike. The text size stays the same in both.
2. Pick "Padrão para todas as pastas" in A (confirm forgetting A's own theme), then a theme: the
   default changes, so B, with no theme of its own, shows it too (this pick is remembered by the
   window until the folder changes or the app restarts).
3. In B choose "Só nesta pasta" and a theme; A keeps the default.
4. Accept a folder's suggested theme: it becomes that folder's choice, the default is unchanged.
5. The same shared folder on a second device of the same person may carry its own choice there (the choice is keyed by the folder's key on that device).
6. Another account on the same folder sees its own theme, never this one.

## A player's image on a board (2026-10-28)

1. On a shared table, as a player who may edit the board "Board do grupo" but only reads the folder, paste, drop or choose an image on the board: it appears at once and for the game master too, with no reload; the server logs no "you may only read this folder".
2. A player who edits the board needs no right for a new image (ADR 0113 K.6): pasting an image works with every right off. Taking *Edits* from the board makes pasting say that the player only reads it, and nothing is written.
3. Drop a GIF file (and paste one copied as a file): the card keeps animating. (A GIF copied with the browser's "Copy image" is turned into a PNG by the browser before Verso sees it; drag the file instead.)
4. As the game master, with the player's image sent while the file is still on its way by sync: the card fills in by itself within seconds.

## A file opened without its folder (ADR 0114, note 08, 2026-10-30)

1. In a terminal, `verso ~/Downloads/nota.md` (or `open -a "Verso Beta" nota.md`, a double-click in Finder with Verso chosen under Open with, or File › Open File…): the app opens the file in a window with no tree, no ribbon and no search; the bar above the tabs says `nota.md · em Downloads` and has **Abrir a pasta inteira**; the right panel keeps the outline only; the palette lists no new note, no graph, no bin, no split, no version history. Level: A; E: `loose.spec.mjs`, the window with `?loose=1`.
   - The bar is the window's top row: on macOS its text starts right of the three window buttons, centred on them, and dragging the bar's empty part moves the window (a double click zooms it); on Windows and Linux it stays clear of the app's own buttons at the right and the menu button at the left. Narrow the window to its minimum (360 px): the bar stays on one line, the names shorten with an ellipsis, the buttons stay. Level: A (the real buttons); E: `loose.spec.mjs` (`&frame=mac`, `&frame=windows`, 360 and 1280 px).
   - Under the bar: no crumb row with a lone "/", no "Propriedades" header for a file without front matter; the status bar shows the words, the palette, the notifications, the bug report and the right panel — no clock of version history, no **dividir**. Level: A; E: `loose.spec.mjs`.
2. Edit a line: the file on disk changes and nothing appears beside it (no `.verso`, no index sidecar for `~/Downloads` under the configuration directory). Level: A; E: `loose.spec.mjs` (the file in memory); `crates/verso-fs/tests/scope.rs` and `crates/verso-core/tests/loose.rs` (nothing beside the file).
3. Open a second `.md` from another folder: a second tab of the same window; `cargo`-style folder commands typed into the palette are refused with "not available for a file opened without its folder". Level: A; E: `loose.spec.mjs`; `app/src-tauri/src/tests.rs` (`a_file_handed_to_the_running_app_opens_in_the_loose_window`).
4. A `[[Vizinha]]` whose note is beside the file opens as a tab; `[[Longe]]` says there is no note of that name and creates nothing; `![[foto.png]]` beside the file shows; `![[Vizinha]]` is drawn as a link. Level: A; E: `loose.spec.mjs`.
5. `chmod 444 nota.md` and open it: read only with the reason above the text and the editor locked; a 9 MiB file opens in Source, read only. Level: A; E: `loose.spec.mjs` (`?ro=permissions`, `?ro=too_large`).
6. Delete the file in Finder while open: the tab keeps the text with **Gravar aqui de novo** and **Salvar uma cópia…**; the first makes the file again, the second opens the system's save dialog. Level: A.
7. **Abrir a pasta inteira**: the confirmation names the folder; the folder opens as a normal window. A file inside a folder opened before (e.g. `~/Downloads/verso-vault-test/projetos/projetos.md`) shows one more button named after that folder, **Abrir “verso-vault-test”**, which opens it without a confirmation; when that folder is the file's own, it is the only button. In a narrow window, the whole folder's button is a folder mark (its tooltip says the words). Level: A; E: `loose.spec.mjs` (`?known=1`).
8. Settings › Arquivos e links › **Abrir arquivos .md com o Verso por padrão**: the gesture of this system; on Windows the button opens Default apps. Level: A.
9. A data file (ADR 0114 items 31–34, 2026-10-31): `verso ~/Downloads/inventario.json` (item 34, the command line) or File › Open File… (the picker lists `.json`, `.yaml`, `.yml`, `.toml`, `.xml` and `.csv` beside Markdown; E: the host's tests, `cargo test -p verso-app` and `-p verso-cli`), or `open -a "Verso Beta" ~/Downloads/inventario.json` (or Open with › Verso on a `.json`, `.yaml`, `.yml`, `.toml`, `.xml` or `.csv`): the loose window opens it **in the diagram**, the bar with the diagram's icon and the file's name; the diagram's menu has no **Salvar como board…**. **Texto** shows the text; edit a value and the file on disk changes, nothing beside it; back on **Diagrama**, the box shows the new value. Change the file in another editor while the text tab is open with nothing typed: the text follows; with something typed, the conflict banner. Level: A; E: `loose.spec.mjs` (`?loose=1&file=Inventário.json`, `&file=config.yaml`); `app/src-tauri/src/tests_loose.rs` (`a_data_file_handed_opens_loose_and_is_read_and_written_as_text`).
10. A `.json` that does not parse (`{ "a": [1, 2`) opens as its text, with the diagram's line above it ("O texto não é válido: … Aberto como texto."); with Ajustes › Aplicação › Recursos › **Diagrama de dados** off, any data file opens as text. Level: A; E: `loose.spec.mjs` (`&file=quebrado.json`).
11. A `.txt` handed the same way says it is not a file Verso opens and nothing opens. Level: A; E: `tests_loose.rs`.

## A note above 16 MiB (spec Q17, 2026-10-31)

1. Put a Markdown file of more than 16 MiB (e.g. `head -c 17000000 /dev/zero | tr '\0' a > Grande.md`, one long line is enough) in the folder and open it: above the text a line says the note is over 16 MiB and out of the index, so search and backlinks do not see it; a normal note shows no such line. Level: H; E: `big-note-notice.spec.mjs`; the core's side (`INDEX_MOST`) is in `verso-core`'s tests.

## The guided installer (ADR 0075 amendment, note 34, 2026-10-30)

On a fresh Ubuntu 24.04 machine (a VM; Oracle's free shapes if you have an account), as in note 34:

1. `curl -fsSLO https://versomd.com/universo.sh && sh universo.sh`: the menu opens, with arrows when `whiptail` is there and a numbered list otherwise, in the language of `LANG`; `0` or Quit leaves. Declining a step ("Go on?" with `n`) runs nothing. Level: A; E: `scripts/check-installer.sh` (menu driven by a script, both languages, a declined step).
2. Option 1, Install: on a 1 GB machine it offers a swap file first; after the install it prints the short "back in the menu" lines, and on Oracle the VCN steps. Level: A (swap and install through the .deb: `scripts/check-installer.sh`; a real Oracle machine: manual).
3. Option 2, HTTPS, with the free name: the certificate arrives, `https://<ip-with-dashes>.sslip.io` opens the sign-in page on the phone. With a port closed on purpose (Oracle's security list), the message says the port is closed, in words. Level: A, on a machine with a public address; Let's Encrypt itself is not reached by the automated check (Caddy's internal CA stands in).
4. Option 3, First admin: the password is typed hidden, twice; the e-mail and password sign in on the phone; `/etc/universo/universo.env` holds no admin password afterwards. Level: A; E: `scripts/check-installer.sh` (including a pty: nothing echoed).
5. Option 7, Support: the file has no password, token or e-mail, and says so at the top. Option 10: the backup and update timers are off until turned on; `sh universo.sh schedule status` shows them. Level: A; E: `scripts/check-installer.sh`.


## Server hardening of 2026-10-31 (B9, B11, B13)

1. The memory limit (B9): in note 32 (both vaults) both compose files carry `mem_limit: 768m` with a line saying why; `docker compose config` of the file prints `mem_limit: "805306368"`. Level: A on a real container: `docker stats universo` shows a 768 MiB limit. Check: `scripts/check-server-image.sh`.
2. The trash's size cap (B11): on a test server started with `VERSO_TRASH_MAX=1MB`, delete notes or files in a folder until its trash passes 1 MB: within seconds the oldest entries are gone from the trash (the folder page in the console shows the new size, and the audit log has `trash_over_cap` lines), the newest stay, and nothing outside `.trash/` is touched. Level: H (server); E: `tests_trash.rs`, `tests/trash.rs` of verso-core.
3. The old address (B13): on a server with `VERSO_PUBLIC_URL=https://<its name>` set, open `http://<its IP>:7340` in a browser: a page, not a bare line, in the browser's language first and the other below, saying the address has changed, with a link that opens the public one; the page names no address you typed. `curl -si http://<its IP>:7340/api/me` still answers `421` with JSON (`"error":"host"`). Level: A for the browser; E: `tests_http.rs`, `wrong_host.rs`.

## Only the folder's owner deletes, outside a table (ADR 0113 B, amended 2026-10-31)

On a UniVerso, with the owner's account and an editor's (two browsers, or the browser and the desktop app), a folder with a shared subfolder `Mesa` shared to a third account as editor, and no table, as in notes 07 and 31:

1. As the editor, right-click a note in the tree: no **Mover para a lixeira**; the selection's menu and the selection bar have **Mover para…** and no bin; the palette has no **Apagar**. Level: A; E: `e2e-server/zz-owner-deletes.spec.mjs`.
2. As the editor, select a note and press Delete (or ⌘⌫): the notice and the status line say "Só o dono da pasta apaga aqui: nada foi apagado…" (EN: "Only the folder's owner deletes here…"); the note stays. Level: A; E: `zz-owner-deletes.spec.mjs`.
3. As the editor, rename a note, move it to another folder, create a note: each works. **Abrir a lixeira** is still there, and restores what the owner deleted. Level: A; E: `tests_owner_deletes.rs`.
4. As the editor, drag a note from `Mesa` to the folder's root: refused, "Tirar um arquivo de uma pasta compartilhada é apagá-lo para quem a recebe…"; moving it inside `Mesa`, or a note into `Mesa`, works. As the owner, the same drag works. Level: A; E: `tests_owner_deletes.rs`.
5. As the share's receiver (editor of `Mesa`): no delete offered either. Level: A; E: `tests_owner_deletes.rs`.
6. On the editor's desktop, the folder synced here: delete a note in Finder, wait for a pass: the note is back, and Ajustes › Sincronizar lists "Um arquivo apagado aqui voltou…". Move a note out of `Mesa` in Finder: after a pass it is back in `Mesa`, listed as "Um arquivo tirado aqui de uma pasta compartilhada voltou para ela". Level: A; E: `tests_sync_access.rs`.
7. As the owner, every delete is offered and works; inside a table nothing changed (a player still never deletes, the game master does). Level: A; E: `access-vectors.json`.

## Compatibility with Obsidian and the NAS or VPS install (notes 39 and 33, 2026-10-31)

Docs only; no code changed. Both lessons exist in `demo-vault/` (pt-BR) and `demo-vault-en/` (EN), are paired in `scripts/demo-vault/names.mjs`, sit in the Tour (cards in *Atalhos e ajuda* and *Num servidor*) and in note 00's list.

1. Open the Tour board: the *Atalhos e ajuda* group has a card for note 39 and the *Num servidor* group one for note 33, in both languages; double-click each and read the note. Level: H; E: `node scripts/demo-vault.mjs check`.
2. Note 32 ends with a link to note 33, note 33 with one to note 34, and note 38 with one to note 39, the last lesson (the check refuses a chain that skips). Level: H.
3. Note 39, section 6, on a copy of a real Obsidian vault: open it with `⌘ O`; a note in Fonte reads as Obsidian wrote it and the file's date is unchanged after closing without typing; an edit in Verso shows in Obsidian; a `.canvas` with one card moved changes one line in the Git diff; the Excalidraw drawing's **Converter em board** shows the board before creating it; `> [!secret]` reads as a callout in Obsidian; with Obsidian's daily-note settings in `.obsidian/`, **Ajustes › Notas periódicas** offers **Usar os ajustes do Obsidian**. Level: A (needs Obsidian installed).
4. Note 39 states only what `docs/spec/dialect.md` (sections 5 to 7), ADRs 0011, 0012, 0030 and 0070 and the lessons it links say: if one of those changes (embedded HTML, the accepted forms of `tags` and `aliases`, the plugin shim), reread sections 3 and 4 of the note. Level: H.
5. Note 33, section 2, against `packaging/server/docker-compose.yml`: the paths, `mem_limit: 768m` and the `user:` line it describes are the file's. Section 3 against `sh universo.sh --help`: the commands `install`, `https [--duckdns NAME]`, `admin`, `swap`, `firewall`, `status`, `backup [--keygen|--encrypt]`, `restore`, `schedule backup|update|status|off`, `update`, `support`, `reset-admin` exist. Level: H; E: `scripts/check-installer.sh` for the script.
6. Note 33, section 7: `VERSO_TRASH_DAYS` (30) and `VERSO_TRASH_MAX` (1GB) are the defaults of `docs/reference/server-install.md` section 7; the unit's `MemoryMax=75%` is `packaging/server/universo.service`. Level: H.
7. Note 33 end to end on a real NAS (ZimaOS or CasaOS) and a real Ubuntu VPS, as a layperson would: not run for this change; the other Docker NAS brands are not covered by the project and the note says so. Level: A.

## Share audio, the window (ADR 0116 section B, task S6, note 27)

As the game master in the desktop app of a table (a debug build lists a test tone as the one source; a release lists none until a capture back-end is built), and as a player in a browser:

1. The Música tab has **Compartilhar áudio…** once, in the header (empty or playing); the player's tab and a browser's have none. With no source, the picker says *A captura de som chega numa próxima atualização* and **Começar a compartilhar** is off. Level: A; E: `e2e/share-audio.spec.mjs`.
2. With the test tone: pick it, **Começar a compartilhar**; the first time the notice shows, once. The tab shows *Compartilhando …*, the meter moves and says *Som chegando*; *2 ouvintes · 96 kbit/s* (counts as the server reports). The player's window shows *Fulano está compartilhando …*, **Ouvir a mesa** (until a touch), then the tone. Level: A (C for the real count); E: `e2e/share-audio.spec.mjs`, `e2e-server/` (S10).
3. **Parar de compartilhar** in the tab, in the Mesa tab's row or in the status bar: the tone ends for the player, which says *Compartilhamento encerrado*. A second share while one is live asks *Substituir?*; **Cancelar** keeps the first. Level: A; E: `share-audio.spec.mjs`.
4. A source that is silent (a muted app): within 3 seconds the card says *Silêncio: nada está sendo captado…*. A capture that cannot start leaves no share at the table and says why in the status bar. Level: A; E: `share-audio.spec.mjs`.
5. On a phone (390 × 844) every control above is 44 px and the picker fits; the keyboard moves through the picker with the arrows and Tab stays inside it. Level: A; E: `share-audio.spec.mjs` (`@layout`).

## Share audio on Windows (ADR 0116 item 17 as narrowed on 2026-11-01, task S8, note 27)

As the game master in the installed desktop app on Windows 11 at a UniVerso table, with a browser as the listener:

1. Open a page as a page (YouTube, say) and play it. **Compartilhar áudio…** lists **Páginas abertas no Verso: youtube.com** and says that only the pages' sound goes, never Verso's own sounds or other programs'. Level: A (the real Windows); the words are `shareHost.test.mjs`, the name rule `winpages.rs`.
2. Share it: the listener hears the video; roll dice in the sharer's window: they do not hear the dice. Level: A.
3. With no page open the picker says *Abra uma página no Verso…*; on Windows 10 it says *Compartilhar áudio no Windows precisa do Windows 11…*, Start off. Level: A (words: unit test).
4. **Parar de compartilhar**, closing the window and quitting each end the share. Level: A.
5. **Two pages** (S10): with two pages open and one playing, the list names only that one; both playing, both are named. Level: A.

## Share audio on the Mac (ADR 0116 section B, tasks S7, S7b, note 27)

As the game master in the installed desktop app on a Mac (macOS 14.4 or later) at a UniVerso table, with a browser as the listener:

1. Open a page as a page (YouTube, say) and play it. **Compartilhar áudio…** lists **Páginas abertas no Verso** as the only source; no application is listed. Level: A (the real Mac).
2. Share it: the listener hears the page within a second or two, and the tab shows *Som chegando*. Spotify or another app playing at the same time does not reach the listener. Level: A.
3. The list names only the page that plays, with two pages open (S10). On the Mac the name reads *Pages open in Verso: open.spotify.com* (WebKit's media playback state); a paused page is not named. Level: A.
4. The first share shows macOS's *Gravação de Áudio do Sistema* prompt naming Verso. Refuse (or reset with `tccutil reset AudioCapture com.versomd.app`): the status bar says *O macOS não deixou o Verso gravar o som do sistema…* with the System Settings path, and the table keeps no share. Level: A; the words are `shareHost.test.mjs`.
5. Verso's own sounds (dice, chimes, the table's music, an audio player in a note) are not in the listener's share, and they play in the sharer's window a few hundredths of a second late. Level: A.
6. A video or a page shown inside a note is shared, and the first-share notice says so. Level: A.
7. On a macOS below 14.4 the picker says *Compartilhar áudio no Mac precisa do macOS 14.4 ou mais novo…* and Start is off. Level: A.
8. **Parar de compartilhar**, closing the window and quitting the app each end the share and leave no capture running. Level: A; the lifecycle is `macos_source` tests.

## Share audio on Linux (ADR 0116 section B, task S9, note 27)

On the installed app (.deb or .rpm, or the AppImage with `pulseaudio-utils` installed by hand), in a desktop session with PipeWire or PulseAudio, as the game master at a UniVerso table, with a browser as the listener. The harness cannot reach the real capture:

1. **The pages' process, first** (A): open a page as a page and play it. `pactl list sink-inputs` shows a stream whose `application.process.id` is a `WebKitWebProcess`, and `ls -l /proc/<that pid>/fd | grep pages-profile` (or its `maps`) shows a path under the pages' profile folder. If not, the share refuses with the no-pages message and `verso.log` says so; report it, the marker needs another proof. Level: A.
2. **Pages** (A): **Compartilhar áudio…** lists **Páginas abertas no Verso**; share it; the listener hears the page within a second or two and the tab shows *Som chegando*. Pause the page: *Silêncio*. Stop ends it for the listener. Level: A.
3. The list names only the page that plays, with two pages open (S10). On Linux the name reads *Pages open in Verso: open.spotify.com* (WebKitGTK's `is_playing_audio`); a paused page is not named. Level: A.
4. **Nothing outside Verso** (A): play something in a browser or a music player at the same time: the listener never hears it.
5. **Verso's own sounds** (A): dice, a chime, the table's music and an audio player in a note are not in the share; they play in the sharer's speakers a few hundredths of a second late, from a stream named *Verso (own sounds while sharing)*, and come back as before after Stop.
6. **A page or video inside a note** (A): it is NOT shared on Linux; the hint says to open it as a page. Level: A.
7. **No page, no tools** (A): with no page open the picker says *Abra uma página no Verso…*; without `pactl` and `parec` it says to install `pulseaudio-utils`. Level: A.
8. **Stop, window close, quit** (A): each ends the share; `pgrep -a 'parec|pacat'` finds nothing left. Level: A.

## Music at the table (ADR 0116 phase 1, note 27, 2026-10-31)

On a UniVerso folder made a table, with the game master's window (the desktop app or a browser) and a player's (a second browser, or a phone), as in note 27. Copy `assets/sons/taverna.mp3` and `assets/sons/estrada.mp3` into a folder `Música` of the table, or play them from note 27:

1. Ajustes › Recursos › RPG e mesa has **Som da mesa**, on. The right panel has a **Música** tab beside **Mesa**; in it the master sees *Tocando agora · Nada tocando…*, **Pastas** (the `Música` folder, two tracks) and **Playlists**; the player sees the same lists with no play button and *Só o mestre toca…*. No `<audio>` element exists yet (item 30). Level: A; E: `e2e/table-sound.spec.mjs`.
2. As the master, **Tocar “taverna”** in Pastas: both windows show *taverna*, *De: Música*, and the time; the player's has no play, pause, next, stop or table volume, only **Seu volume**, **Silenciar** and **Seguir a mesa**. Both hear it at the same point (a clap test: under half a second apart). Level: A; E: `e2e-server/table-sound.spec.mjs`.
3. **Pausar**, the **Posição** bar, **Volume da mesa** at 40: the player's window follows each within a second. The player's **Seguir a mesa** off: their window goes silent, the master's still plays. **Filtrar músicas** with "est": only *estrada* stays. Level: A; E: `table-sound.spec.mjs`.
4. Open the **Mesa** tab: while a track plays, one slim row at its top (the name; for the master previous, pause, next; **Volume** opens your own volume and mute); nothing when nothing plays; the chat input does not move. A click on the name opens the Música tab. Level: A; E: `table-sound.spec.mjs` (`@layout`, the row's height).
5. Open note 27: a play button beside each sound link, for the master only; the play beside *A taverna*, then **Próxima faixa**: *A estrada*; Next is greyed at the list's end; **Repetir** twice (*a lista*): Next goes back to the first. Let a track end: the master's window plays the next of the list. Level: A; E: `table-sound.spec.mjs`, `tableSound.test.mjs`.
6. A file no player sees (leave it hidden): playing it asks "N jogadores não veem este arquivo (names). Liberar para a mesa e tocar?"; **Tocar sem eles**: the player's tab says *uma faixa que você não vê* with why, and the browser's Network tab shows no request for the file; the master's tab says who does not hear. **Liberar e tocar** on another: the player hears it. Level: A; E: `tests_table_sound.rs`, `e2e-server/table-sound.spec.mjs`.
7. Close the master's window: the music goes on for the player; the player reloads: it lands where it was. Everyone leaves and comes back: nothing plays. Level: A; E: `tests_table_sound.rs`.
8. With both the Mesa and Música tabs closed, the status bar shows the note glyph and the track's name; a click opens Música. On a phone (390 × 844) Música is a sheet, every button 44 px and reachable. Level: A; E: `table-sound.spec.mjs` (`@layout`).
9. A folder of this computer alone: the Música tab plays for this window and says *Só nesta janela: a pasta não tem mesa*. Level: A; E: `table-sound.spec.mjs`.

## Audio embeds with a player (ADR 0116 amendment, notes 18 and 27, 2026-11-01)

In either vault, in the desktop app and in a browser of a UniVerso folder:

1. Open note 18, section *Som na Nota* / *Sound in the Note*: `![[assets/sons/taverna.mp3]]` is a player — a round play button, the file's name, `0:00 / 0:49`, the bar, **Silenciar** and **Volume**, and **Tocar na aba Música** (a folder of this computer) — not the engine's own controls. Play: the button becomes **Pausar**, the bar moves; drag it, or Tab to it and press the arrows. Level: A; E: `e2e/audio-embed.spec.mjs`.
2. **Editar**: the player stands where the embed is written; put the caret inside `![[…]]` and the text shows. **Fonte**: only the text. Switch modes while it plays: the sound goes on in the player of the mode shown. The note's file is unchanged (`git diff` of the vault: nothing). Level: A; E: `audio-embed.spec.mjs`.
3. Start the second sample (`![](assets/sons/estrada.mp3)` in note 18's list): the first pauses. **Silenciar** on one mutes both; the volume set on one is the other's too, and after a reload. Level: A; E: `audio-embed.spec.mjs`, `audioEmbed.test.mjs`.
4. A click on the name **taverna.mp3** opens a tab of its own with the same player (so does the file in the tree). Level: A; E: `audio-embed.spec.mjs`.
5. Training board, lesson **16 · Som num cartão**: the card is the player; play, drag the bar and mute right on the card without entering it; the card still moves by its head and resizes by its corner. Drag `estrada.mp3` from the tree, and an MP3 from Finder or Explorer: each becomes a card. Level: A; E: `audio-embed.spec.mjs` (the card, the bar dragged through the board).
6. At a table, as the game master, note 27 *Um player na nota*: **Tocar para a mesa** plays it in the Music tab for everyone, from the scene above; a file some players do not see asks the release question. With the table's music playing, play an embed: the table's music goes lower and the player says so; play another track from the Music tab: the embed pauses with *Pausado: a música da mesa começou.* Level: A; E: `audio-embed.spec.mjs`.
7. As a player of that table (the hidden track set to *Toda a mesa: Não vê* in Acesso…; a file with no access of its own follows the notes that embed it, ADR 0113 K.3): an embed of a file you see plays for you alone, with no **Tocar para a mesa**; the embed of the hidden file is *🔒 (ainda não revelado)* and its board card is locked; the page holds no trace of its name. Level: A; E: `e2e-server/audio-embed.spec.mjs`.
8. On a phone (390 × 844): every control of the player is 44 px, there is no volume slider (the phone's buttons), **Silenciar** works; the board's card plays from a tap. Level: A; E: `audio-embed.spec.mjs` (`@layout`).

## The embedded terminal (ADR 0115, note 36, 2026-10-31)

In the desktop app, on a folder of this computer (the demo vault will do). The U tests named are in `app/src-tauri/src/tests_terminal.rs` (a real shell on a real pseudo-terminal) unless said:

1. The palette has no **Novo terminal** and a folder's menu no **Abrir terminal aqui** until Ajustes › Recursos › **Terminal** is on; the "Tudo" shortcut leaves it off. Turned on, both appear, and Ajustes › Terminal e agentes gains the Terminal rows (Novo terminal, Ferramentas de IA, Option como Meta on the Mac, Shell do terminal on Windows, the screen reader mode). Level: A; E: `terminal.spec.mjs` (off by default; the host refuses a stale `terminal_open`), `test/capabilities.test.mjs`; U: `app/src-tauri/src/tests_terminal.rs` (`the_terminal_is_a_capability_and_the_switch_gates_it`).
2. **Novo terminal**: a tab *Terminal — demo-vault* opens; the line above says `zsh em demo-vault` (PowerShell on Windows); the first time in this folder one line says programs change the files directly and the history keeps each change, with **Entendi**; a second terminal does not say it again. `pwd` prints the folder's root; `echo olá, ação` comes back whole. Level: A; E: `terminal.spec.mjs`; U: `a_shell_answers_what_is_typed_and_learns_its_size`, `the_shell_starts_in_its_directory_and_keeps_accents`.
3. Right-click *Personagens* in the tree › **Abrir terminal aqui**: *Terminal — Personagens*, and `pwd` ends in `Personagens`. Level: A; E: `terminal.spec.mjs`; U: `a_shell_starts_at_the_windows_folder_and_never_outside_it`.
4. **Ferramentas de IA**: nothing is asked before the click; the menu lists the six tools, *Abrir …* for the installed ones and *… não está instalado — página de instalação* for the others. *Abrir Claude Code* (where installed) opens *Terminal 2 — demo-vault* already running `claude`; a missing one opens its page in the browser. Level: A; E: `terminal.spec.mjs`; U: `the_detection_reads_the_shells_answer`, `the_detection_asks_the_login_shell`.
5. Keys: ⌘⇧] leaves the terminal for the next tab, ⌘P and ⌘⇧P open the switcher and the palette, ⌘K the search; with `sleep 100` running, Ctrl+C stops it; with text selected, ⌘C copies and ⌘V pastes. Option+e then e types `é` (Option as Meta off). Level: A; E: `terminal.spec.mjs`, `test/terminal.test.mjs` (the key table).
6. `sleep 1000 &` then `sleep 100`, and ⌘W: the question says a program is running; **Cancelar** keeps the tab, **Fechar** ends it; `ps` in another terminal shows no `sleep` left. `exit` in a terminal closes its tab and the status line says *O terminal terminou (código 0).* Level: A; E: `terminal.spec.mjs`; U: `a_closed_terminal_leaves_no_process_of_its_tree`, `a_terminal_is_busy_while_a_program_runs_in_it`.
7. With a terminal open, ⌘R: the tab comes back and finds the same shell, with what it wrote. Quit the app with `sleep 100` running: it asks first. Level: A; E: `terminal.spec.mjs`; U: `a_reloaded_window_finds_its_terminal_again`.
8. In a terminal, `echo "linha nova" >> "00 - Bem-vindo ao Verso.md"` with that note open and untouched: the note shows the line; the history (the clock in the status bar) lists the change as made outside Verso, and restoring the version before it takes the line out. Level: A (the watcher and the history: their own tests).
9. A window on a server's folder (Ajustes › Servidores, a folder of the server not synced here): **Novo terminal** opens in the home folder with the line *Esta pasta não está neste computador…*. The browser's window of that server, the phone and a loose-files window (a `.md` opened by itself, note 08) show no terminal anywhere, the switch on. Level: A; E: `terminal.spec.mjs` (`showServerFolder`, `?side=server`, `?loose=1`); U: `a_server_folders_window_has_the_terminal_and_the_server_never_does`, `tests_loose.rs`.
10. Turn **Terminal** off in Ajustes › Recursos with two terminals open: both tabs close and their shells end. Level: A; U: `the_switch_off_ends_every_terminal`.

## The right panel's tabs hidden, reordered, brought back (ADR 0072 amendment, note 10, 2026-11-01)

On the app (desktop and a phone, 390 × 844), with a folder open and, for steps 5 and 6, a table with Table sound on:

1. Right-click the **Links** tab (on a phone, press and hold it): the menu offers **Mover para a esquerda / direita**, **Ocultar esta aba**, **Restaurar abas** and **Ajustar abas…**. **Ocultar esta aba**: the tab leaves the bar, the status line says how to bring it back, and the **⋯** button appears even if every other tab fits. Level: H; E: `right-tabs-hide.spec.mjs`.
2. **⋯** lists **Mostrar “Links”**; choosing it brings the tab back and opens it. Close and reopen the app: a hidden tab is still hidden, the order is kept. Level: H; E: `right-tabs-hide.spec.mjs`.
3. With the mouse, drag a tab along the bar: it lifts and follows the pointer, the others make room; a hidden tab keeps its place in the order. Level: H; E: `right-tabs-hide.spec.mjs`, `right-tabs.spec.mjs`.
4. **Ajustes › Aparência › Abas do painel direito**: every tab with a switch and up/down arrows; the bar follows at once; **Restaurar abas** brings the default order and every tab back. On a phone the rows and buttons are 44 px. Hide every tab but one: the last one's switch refuses. Level: H; E: `right-tabs-hide.spec.mjs`, `tabModel.test.mjs`.
5. With **Mesa** and **Música** hidden and a track playing, the status bar still names it; a click on it opens **Música**, shown in the bar while it is the chosen tab; choosing another tab hides it again. Level: H; E: `right-tabs-hide.spec.mjs`.
6. A narrow panel (or a phone): the tabs that do not fit are in **⋯** in your order; **Mesa** and **Música** are in the bar first. Level: H; E: `right-tabs.spec.mjs`, `tabModel.test.mjs`.

- **Owner's phone deletes on a part (ADR 0113 amendment, 2026-11-01).** Serve a vault in part (*Transformar em servidor*, tick only `Projetos`), pair a phone with *Pode editar as notas*: in the share, **Mover para a lixeira** on a note works and the entry shows in *Lixeira* as deleted by the owner; a phone paired without *Pode editar* is not offered it. S: `local::tests_parts` (the allowlist table, `delete_note`/`delete_entry` answer), `local::tests_parts_bin`, `access::vectors` ("editor-owns"); E: `test/access.test.mjs`.
- **A synced editor is offered no delete (ADR 0113 B8, item 8 of 2026-11-01).** In the desktop app, a folder synced with a server where this account is an editor: right-click a note, the menu has no *Mover para a lixeira*; select two and the bar has no delete; `Delete` on a note says *só a dona da pasta apaga*. The owner's own synced window still offers it. S: `test/access-synced.test.mjs`.
- **A phone's right-panel tabs (ADR 0072 amendment, 2026-11-01).** On a phone, open the right panel on the Outline tab: eight tabs of 34 × 44 px fit in the drawer at 390 px; on a 320 px or 360 px phone the ones that do not fit are in **⋯**, in your order. E: `right-tabs-phone.spec.mjs`.

## This app is a server: the internet link, invitations and the table (ADR 0117, note 30, 2026-11-04)

Lesson 30 (*Mesa pela Internet* / *A Table over the Internet*) exists in both vaults, is paired in `scripts/demo-vault/names.mjs`, sits in the Tour (card in *No celular*) and in note 00's list; notes 29 and 33 point to it. The window is the harness's (it answers the link, the own address, the invitations and the seat in memory); the real `cloudflared`, Cloudflare and a phone on mobile data are in `manual-checks.md`.

1. Open the Tour board: the *No celular* group has a card for note 30 in both languages; read the note. Note 29's pairing section names the two boxes and says a phone pairs on the network only; note 33 ends pointing to 29. Level: H; E: `node scripts/demo-vault.mjs check`.
2. **Ajustes › Transformar em servidor**: under the switch, **Na minha rede** and **Por um link na internet (Cloudflare, modo de teste)**. Neither ticked, **Ligar o servidor** does not start and says to tick one. The link alone serves: **Link no ar.**, the address with **Copiar link** and the QR, the hours left with **Prorrogar por 12 horas**, the testing-mode warning, **Parear um celular** off and saying why; unticking the box stops serving. Level: H (the real link: A); E: `local-server-link.spec.mjs`, `local-server.spec.mjs`.
2a. The section's dialogs (2026-11-05): **Antes de ligar** and **Parear um celular** sit in the middle of the window, within it; at 1280 x 800 the pairing dialog has the QR on the left and the rest beside it, no scrollbar; at 390 x 844 it takes the width and scrolls only if it must; Escape closes it. Every other dialog opened from Settings was looked at the same way (the theme gallery, the in-place confirmations of the section). Level: H; E: `local-server.spec.mjs` (@layout).
3. A download that fails, a checksum refused, Cloudflare unreachable and a link that drops each say so in words in both languages. Level: H; E: `local-server-link.spec.mjs`, `localServerLink.test.mjs` (the phrases are the host's).
3a. The first download of `cloudflared`: the panel says *Baixando o cloudflared, da Cloudflare: 12 de 40 MB* (the download's words only while it downloads; any other start says *Ligando o link…*), the status mark says *Ligando o link…* (*Servindo · ligando o link…* with the network on) until the link has its address, and **Cancelar** stops it: *Cancelado: o link não foi ligado.*, the box unticked, nothing serving, no `.cloudflared-<version>.part` left in `<config>/tunnel/` (quitting removes it too). Level: H (the real download: A); E: `local-server-link.spec.mjs`, `localServerLink.test.mjs`; S: `tunnel::tests::cancel_during_the_download_ends_it_and_leaves_nothing`.
4. **Usar meu endereço**: the three steps written out, **Entrar na Cloudflare**, an address that is taken is said, then **Configurar**; the link on that address shows no countdown; **Remover meu endereço** asks first; **Esquecer só neste computador** appears when Cloudflare could not be asked. Level: H (real Cloudflare: A); E: `local-server-link.spec.mjs`.
4a. **Ajustes › Conta** while serving (revised 2026-11-05): with the server off there is no *Conta* and **Transformar em servidor** says where the name went; on, *Conta* lists **Seu nome para os jogadores**, **Idioma** and **Onde você entra como dono** (*Nesta janela e em … celulares pareados*, the row is not named again under its heading; **Ver os celulares pareados** opens the server's section at **Celulares pareados**, focused, not at its top), and no password or passkey row. **Seu nome para os jogadores**: the system's user's name at first; a new name saved with Enter or **Salvar nome** is said (*Os jogadores veem você como …*), an empty one is refused and the field keeps the last; a player's folder list names the owner by it and carries no `@this-computer.verso` address. Level: H (the system's full name: A); E: `local-server-link.spec.mjs`; S: `local::tests_accounts::players_see_the_owner_by_name_and_never_its_inner_address`.
5. **Convites** (decided 2026-11-04: invitations are made from the folder's page, as on a UniVerso): the section has no form, its words say where to invite; the list shows every invitation of the server (a table's and a share's) with no link, and **Encerrar** ends one waiting. In the window at the table, a folder's **Compartilhar…** with an e-mail no account has says so and offers **Gerar link de convite para …**: the link in a field with **Copiar o link** and *Uso único, vale até …*; someone who does not run the server is told to ask for an invitation, with no button. Level: H (the real server: S); E: `local-server-link.spec.mjs`, `shares.spec.mjs`; S: `local::tests_shares`, `tests_shares::an_admin_invites_a_person_with_no_account_to_a_share`, `local::tests_shares::the_window_at_the_table_invites_a_person_with_no_account_to_a_share`.
6. No seat to press (D13 Q3, revised 2026-11-05): **Ajustes › Transformar em servidor** has no *Esta janela na mesa* and the mark no **Sair da mesa**. Not served, the tree's menus have no table row; served, the list's background offers **Tornar a pasta toda uma mesa** (a folder, **Tornar esta pasta uma mesa**), which sits the window first and opens the table's dialog; **Compartilhar…** and **Copiar link de leitura…** sit it first too. Stopping the server brings this computer's folder back and says so; served again, a folder with a table sits by itself and names the table, not the folder (*Na mesa de Vault.* for the whole folder; a table in a folder inside, *Na mesa de Campanha Fractal.*). Level: H (the real seat: S, the installed app: A); E: `local-server-link.spec.mjs`, `local-server-accounts.spec.mjs`; S: `local::tests_seat::the_window_sits_at_a_folder_served_in_part` (`tables_in`).
6b. **Hospedada em** in the table's dialog and card, above **Gerar link** (2026-11-05): seated at this computer's table it says *este computador (https://192.168.1.20:51234)* — the link's origin while the link is on —; in a window on a UniVerso, *UniVerso* and its address; on a folder of this computer alone, nothing. In English *Hosted on: this computer (…)* / *Hosted on: UniVerso …*. Level: H (the real link: A); E: `local-server-link.spec.mjs`; S: `test/hostedAt.test.mjs`.
6a. A table in a subfolder (R1, 2026-11-05): with the vault ticked and only *Projetos* chosen inside it, the window still sits at the vault; a table made in *Projetos* (or in a folder not chosen) invites a player who reaches that folder alone; the phone lists the chosen folders only. **Pastas servidas** says the chosen folders are what the phones see. Level: H (the real server: S, a real phone: A); S: `local::tests_subfolders`, `local::tests_seat::the_window_sits_at_a_folder_served_in_part`.
7. The player's pages (the harness's `web.html`): the sign-in with the note on opening the invitation first; through the link no pairing, on the network the pairing link to the code page; on the network no passkey button and the password note, through the link the button; a table that stops answering shows **A mesa está offline** with **Tentar de novo**. At 390 x 844 no sideways scroll. Level: H; E: `local-signin.spec.mjs`, `localTable.test.mjs`.
8. **Apps Verso de outras pessoas** lists a signed-in app with its name and person and **Encerrar**; an app gone meanwhile is said. **Ligar os links de leitura** starts off; on and off are said, a refusal puts the box back; the seated window with links off says where to turn them on. Level: H; E: `local-server-accounts.spec.mjs`, `localServerAccounts.test.mjs`.
9. **Pessoas convidadas** (D9, the row of "forgot the password"): a player who accepted is listed with name, e-mail, **Alcança: …** with the role and *visto por último em*; with serving off **Nova senha** says **Ligue o servidor primeiro.**; on, it shows the link once with **Copiar o link** focused and says it works once for 24 hours; **Encerrar sessões** is said and the row shows *sem sessão aberta*; **Remover** asks first, **Cancelar** keeps the person and returns the focus, **Remover** takes them and the focus goes to the heading; a person gone meanwhile is said. At 390 x 844 no sideways scroll. Level: H (the real reset through the link: S); E: `local-server-players.spec.mjs`, `localServerPlayers.test.mjs`; S: `local::tests_players`, `tests_local_accounts`.
9a. A player signed in to this computer's server (the network or the link) opens **Conta**, changes the name and saves: the page says it, a reload keeps it, and the table's next chat line and roll carry the new name (the maintainer's re-test of 2026-11-05: the app's server did not take the change). A paired phone has no name of its own to change. Level: H (a real player's phone through the link: A); S: `local::tests_seat::a_player_renames_themself_and_the_table_says_the_new_name`.
10. **Ajustes › Créditos** names `cloudflared` (Apache-2.0). The tray's line **Link pela internet ligado** is the host's (`tray.rs` test). Level: S, A for the tray (macOS, Windows).
11. A folder received from another account on a UniVerso and synced here (Settings' row *Compartilhada*, *compartilhada com você em …: só quem é dona dela pode servi-la*): its own page, where a table strip would stand, says **Transformar em servidor** and the same words; a folder of one's own says nothing there; in English *Turn into a server* and *shared with you on …: only its owner can serve it* (ADR 0117 D4.3, the re-test of 2026-11-04). Level: A (a real synced share); S: `test/receivedHere.test.mjs`.
12. Ten players behind one address open the table at once through the link, none refused (the re-test of 2026-11-04). Level: A (VM 104); S: `local::tests_link_load::a_table_of_ten_behind_one_address_*`, `tests_resources::a_table_of_ten_behind_one_address_loads_cold_through_the_proxy`.

13. **Serve from the folder's page** (R4, 2026-11-13): a folder of this computer not served shows the strip *Servidor* with **Servir deste computador**, and its tree menu the same row; with the server off the click asks **Ligar o servidor e servir “…”?**, **Ligar e servir** ticks it and turns the server on, the status says *“…” é servida deste computador.*; a failed start leaves it unticked and says why. With the server on, ticking or unticking in Settings (and choosing parts) does not stop it: the mark keeps *Servindo*, a quick link keeps its address. **Parar de servir** on the root page and the tree's root menu asks first (*N jogadores perdem acesso até você servir de novo. A mesa, o chat e as rolagens ficam guardados.*); a window seated at that folder goes back to the computer's folder; served again, the same table and players come back. **Copiar link da mesa** on the owner's card copies `…/?folder=<id>` (the link's origin while on; the network's, said to open only here). Level: H; E: `local-server.spec.mjs` (*served from its page*, *change while serving*), `campaign.spec.mjs`; S: `local::tests_rest`, `tableRoute.test.mjs`; A: the real app on the maintainer's OK.
14. **A game master invites** (R6, UniVerso, 2026-11-13): an account with *cria pastas* sees **Convidar jogadores** on its own table and **Gerar link de convite** in **Compartilhar…** of its own folder; the invitee reads only; the 21st waiting invitation is refused in words; in another account's folder (even as an editor) nothing is offered; the console's **Convites** shows **Feito por**; taking *cria pastas* away ends that account's waiting invitations, those accepted stay. Level: S (`tests_gm_invites`), H for the strings.
15. **The owner pairs through the link** (R3, 2026-11-13): with the link alone, **Parear um celular** is enabled and shows the link's QR; with both boxes, a button switches the QR; the link's sign-in page offers **Parear este celular com um código**; a code typed while the dialog is closed is refused without being tried; **Foi você?** says *pelo link* and the forwarded address, with *Pode editar as notas* ticked; 3 wrong codes end the window whatever address they come from; a quick link's device ends with the link, an own address's stays. Level: S (`local::tests_link_pair`), E (`local-server-link.spec.mjs`, `local-signin.spec.mjs`), A for a real phone on mobile data.
16. **A UniVerso's own link** (R5, 2026-11-14): lesson 32's section *Sem domínio e sem abrir porta* names `universo.sh link quick|own|off` (menu item 11), `VERSO_TUNNEL` for Docker/CasaOS/ZimaOS and the console's **Servidor** page (**Ligar um link rápido**, **Ligar o meu endereço**, **Estender 12 horas**, **Desligar**); the console shows the address, the time left and the testing-mode words; turning on and extending ask the proof; with the link on and no `VERSO_PUBLIC_URL`, an invitation carries the link's address. Level: S (`verso-server` tunnel tests, `verso-tunnel`), H (`consoleLink` test), A on VM 107 (the R5 spike) and with a real token (manual check).
17. **Move a table to the other server** (R9, 2026-11-14): a served folder that syncs with a UniVerso, its table's dialog has **Mudar de servidor**; after the question the window goes to the other host and its table's dialog, every note hidden and no player; a player at the old table reads *A mesa mudou de servidor…* with no retry; the old table's switch does not reopen; **Desfazer** on the old one warns and takes out its players. Level: S (`tests_table_move` in verso-server and the host), E (`table-move.spec.mjs`), A with the real app on the maintainer's OK.

## The lessons in seven blocks (the maintainer, 2026-11-04)

Both vaults hold lessons 00 to 38, in seven blocks: I. Começando (00–06), II. Organizar (07–13), III. Outras formas de ver (14–19), IV. Board (20–21), V. RPG (22–27), VI. Juntos e em outros aparelhos (28–34), VII. Avançado (35–38). The former notes 17 (*Terminal, CLI e Agentes*) and 35 (*Terminal e Agentes de IA*) are one lesson, *36 - Terminal, CLI e Agentes de IA* / *36 - Terminal, CLI and AI Agents*.

1. Note 00, *Mapa de Exploração do Vault*: the seven blocks as headings, each with its line, and every lesson once, in number order; the same in English. Level: S (every numbered note in the map), H.
2. Every lesson from 01 ends with one line — *Anterior* · *Próxima* · *Página Inicial* · *Tour do Verso* (EN: *Previous* · *Next* · *Home Page* · *Verso Tour*); note 39 says it is the last lesson. A cross-reference that was in the old closing line (24 to 16, 29 to 30 and 32, 30, 31, 32 and 33 to their server and table notes) stays, as its own sentence above it. Level: S (each links to the next), H.
3. The Tour: 22 stops, ① to ㉒, in the blocks' order (Escrever, Conectar, Blocos; Arquivos, Encontrar, Abas e janelas, Figurinhas e ordem, Focos, Diárias e tipos; Bases e grafo, Diagramas, Ler e ver, Web; Boards; Dados, Mundos e RPG, A mesa; No celular, Num servidor; Terminal e agentes, Ajustes, Atalhos e ajuda); each stop's cards are lessons of one block, and *Num servidor*'s five cards fit inside its group. Same drawing in English. Level: H; E: `board-tour.spec.mjs`, `demo-vault-en.spec.mjs`.
4. Note 36 reads in this order: the terminal (on, opening, the warning, keys, closing, each system), the `verso` command, agents through MCP, AI agents in the terminal; its links to `#Agentes de IA (MCP)` and `#O terminal` land on their headings. Level: S (the headings), H.
5. Import into a folder that holds the earlier demo untouched: the old copy of each renamed lesson goes to the folder's trash once its new name is written (`DEMO_RETIRED` lists each old path with its new one); a lesson the person edited is kept and named. The two old terminal lessons were merged, not renamed (git follows neither into the new 35), so their untouched copies stay in such a folder. Level: H; E: `import.spec.mjs`, `test/demoImport.test.mjs`.
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in the `versomd-site` repository and read the pages of the lessons that moved. Level: A.

## Where a player lands on a server (ADR 0074 item 6, amended 2026-11-06)

On a server, with a table whose player (a reader invited to that one folder, who may not create folders) is signed in in another browser, and a note hidden from them:

1. The player opens `/` (or signs in afresh in a private window): the window opens their folder at once, never *Escolha uma pasta deste servidor*. A link to a folder of the server they are not in opens their folder too. Level: H; E: `e2e-server/link-landing.spec.mjs` ("a player with one folder lands in it").
2. The player opens `/?folder=<the table's id>&note=<the hidden note's path>` (and the same with a path that does not exist, or `../x.md`): their folder opens with no tab for it, no message names it, and the address bar keeps only `?folder=`. A note they see, in the same kind of link, opens as a tab. Level: H; E: `e2e-server/link-landing.spec.mjs` ("a link to a note a player may not open").
3. An account with no folder that may not create folders lands on *Escolha uma pasta deste servidor* with *Escolher uma pasta* and no *Importar cofre de exemplo*. An admin with no folder still has both. Level: H; E: `e2e-server/server.spec.mjs` ("an invited reader"), `test/landing.test.mjs`.

## A server's folder picked in the app: its copy here (notes 29 and 31, 2026-11-15)

Signed in to a UniVerso that has a folder (the harness: `e2e/server-copy.spec.mjs` signs it in to one):

1. In the folder switcher, the server's folder (or **Abrir aqui** in Settings › Servers): a dialog *Abrir “<pasta>”* says the copy opens offline, its size (*3 arquivos · 2,4 MB*) and, on a desktop, that you choose where; **Cancelar** closes it with nothing made. Level: H; E: `e2e/server-copy.spec.mjs` ("on a desktop the pick asks…").
2. **Escolher onde e baixar…** (a desktop): the system's dialog; cancelled, the question stays; chosen, the window shows the copy and the dialog says *Baixando: k de n arquivos…*, then *Pronto: n arquivos estão neste aparelho*; the status bar says *Sincronizada*. Level: H for the dialog's text and progress, A for the system's dialog; E: `e2e/server-copy.spec.mjs` ("…the next pick opens it", "the download's progress is said file by file").
3. The same folder picked again: it opens at once, no question. Level: H; E: the same test.
4. On Android (`?host=mobile`): **Dentro do app** (checked) and **Celular/Documents**, each with what it means; Celular/Documents without the access asks for it first (**Permitir acesso**). On iOS (`?host=ios`): one place, Verso's Documents, said. Level: H; E: `e2e/server-copy.spec.mjs` (the Android and iOS tests); A on the devices (`manual-checks.md`, "A server's folder picked in the app").
5. **Abrir só no servidor, sem cópia**: the folder opens on the server, said as online only. Level: H; E: `e2e/server-copy.spec.mjs` ("the window on the server alone…").
6. The server down: the question says it could not reach the server, with **Tentar de novo**; a copy made before opens all the same. Level: H; E: `e2e/server-copy.spec.mjs` ("with the server down…"); A in airplane mode (`manual-checks.md`).

## Menus, tab drags and the updater's words (fix/beta-0.9-feedback, note 10, 2026-11-15)

On the app, with the demo vault open:

1. Right-click a note in the tree: only **Mover para a lixeira** is in the accent colour; right-click a tab: its last row, **Fechar todas**, is not. In **Organizar** (with manual order on), **Mover para cima / para baixo** show their arrows. Every label of a menu starts at the same place. Level: H; E: `menus.spec.mjs` ("only a row that destroys…", "every label of a menu starts…").
2. Drag a tab and let it go over the file tree, the right panel or the status bar: nothing moves, no pane splits. Drag it to a pane's edge (the split is shown) and press Esc: the drag ends, the tab stays. Level: H; E: `tab-drop.spec.mjs`.
3. A tab's menu has **Duplicar aba** (no **Abrir em nova aba**): on a folder's page it opens a second tab of the page. Hide the tab bar, double-click the pane's bare area: the bar comes back. Level: H; E: `menus.spec.mjs` ("the tab's menu duplicates…"), `tab-drop.spec.mjs`.
4. **Ajustes › Atalhos**: record ⌘1 for a command: *reservado aos espaços de trabalho (de ⌘1 a ⌘9)*, nothing changed. The sidebar of Settings has no icon twice. Level: H.
5. **Ajustes › Geral › Versão**, **Verificar atualizações** with the update source out of reach: the failure is said in the window's language (switch **Idioma** to English: English). Level: A (the harness has no updater); S: `updateWords.test.mjs`, `cargo test -p verso-app update`.

## How will you use Verso: the scenarios lesson (note 28, 2026-11-15)

Lesson 28 (*Como Você Vai Usar o Verso* / *How Will You Use Verso*) opens block VI; the lessons that were 28–38 are 29–39 in both vaults, in `scripts/demo-vault/names.mjs`, in the tour and in the specs that open a lesson by name.

1. The welcome note's block VI lists note 28 first, in both languages; note 27 ends with *Próxima: 28*, note 28 with *Anterior: 27 · Próxima: 29*, and note 29 with *Anterior: 28*. Level: H; E: `node scripts/demo-vault.mjs check` (links and the chain of lessons).
2. Open the Tour board: the *No celular* stop has three cards, note 28 first, and its text starts with *Não sabe por onde começar?* (EN: *Not sure where to start?*). Level: H.
3. In note 28, the table *Qual é o seu caso* (EN *Which one is yours*): each link goes to its section; every section has **Para quem**, the numbered steps, **Sem internet** and **Mais** with links that open. Level: H; E: `check` (each `[[#…]]` names a heading).
4. Each Mermaid diagram (nine) is drawn in Reading and in Edit off the block, in light and in dark, with its labels in the vault's language; a screen reader names each one by its `accTitle`. Open the same note in Obsidian: the diagrams draw there too. Level: H (A for the screen reader and Obsidian).
4a. A diagram enlarged (2026-12-10): in Reading, the magnifier at a diagram's corner (**Ampliar**) or a click on the diagram opens it over the whole window, fitted; drag, the wheel and the arrows move it; `Ctrl`/`⌘` with the wheel, a pinch, **+** and **−** zoom it, its letters sharp; **0** fits it again; **Esc**, the × or a click beside it close it and the focus is back on the button. In Editar the magnifier does the same and a click on the diagram still shows its source. In lesson 18, a picture's magnifier shows while the pointer is over it. Level: U (`test/largeView.test.mjs`), E (`large-view.spec.mjs`); a trackpad's pinch in the Mac app: A.
5. Every menu path the lesson names exists in the app as written: **Ajustes › Transformar em servidor** (*Na minha rede*, *Por um link na internet (Cloudflare, modo de teste)*, **Ligar o servidor**, **Parear um celular**), **Ajustes › Sincronizar › Sincronizar com…**, **Ajustes › Servidores › Conectar** and *Sincronizar ‘sua pasta’*, **Escolher onde e baixar…**, **Baixar e abrir**, **Abrir outra pasta…** (Android), **Servir deste computador**, **Tornar esta pasta uma mesa**, **Convidar jogadores › Gerar link**, **Compartilhar…**, **Ajustes › Sem rede**. Level: H (Android and iOS rows: A).
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in the `versomd-site` repository; the lesson's page draws its diagrams, and the pages of the lessons that moved keep their addresses (the site's slugs carry no number). Level: A.

## Sign-in ends, a server out of reach behind its proxy, and the iOS folder switcher (notes 29 and 31, 2026-11-15)

Review findings I1–I6, M1, M2 and #4 of 2026-11-15, on `fix/beta-0.9-feedback`. Note 31 now says what Settings › Servers shows when a sign-in is refused or its code expires; note 29 says the iOS app has no *Abrir outra pasta…*.

1. **A sign-in refused** (A, the app and a UniVerso): Settings › Servers › Conectar, and on the server's page **Não fui eu: recusar**: within a few seconds the app replaces *Esperando…* with *A entrada foi recusada na página do servidor…* and **Tentar de novo**, which asks for a new code. Leave a code unused for ten minutes: *O código expirou…*. Level: A; E: `e2e/sign-in-ends.spec.mjs` (the words), host test `remote::sign_in::tests` (the event, against a stand-in server).
2. **Signed in again, sync goes at once** (A): with a folder syncing, end the device's session from the server's Devices page; the sync says to connect again. Sign in again in Settings › Servers: the sync is back within seconds, not five minutes. Level: A; E: host test `a_sign_in_kept_wakes_the_folders_that_sync_with_the_server`.
3. **A server behind Cloudflare, down** (A, a UniVerso reached through its tunnel): stop the server, keep the tunnel: the status bar says the server is out of reach by its address, with **Tentar de novo**, not *algo deu errado*; start it again: the sync is back within the growing wait. Level: A; E: host tests `a_proxys_502_is_out_of_reach_and_tried_again_soon`, `a_proxys_answer_is_unreachable_the_servers_own_is_not`.
4. **A server of another version** (A): on reconnecting to a server two contract versions apart, the window says *O servidor está numa versão diferente deste app: atualize o que estiver atrás.*, not *conecte de novo*. Level: A; E: `e2e/sign-in-ends.spec.mjs`, host test `a_version_refused_is_not_a_session_ended`.
5. **The iOS folder switcher** (A, the iPad or iPhone app): the folder switcher's *Neste celular* lists the folders in Verso's Documents and has no *Abrir outra pasta…*; Android's still has it and walks the phone's storage. Level: A; E: `e2e/phone-ios.spec.mjs` (`?host=ios` and `?host=mobile`).
6. **An unreadable sync state** (H, desktop): with Verso closed, cut a folder's `sync-<key>.json` in the app's settings folder short; open the folder: Settings › Sincronizar says *Estado da sincronização ilegível* and names the file kept aside; the status bar says it too; turning sync on again compares both sides from the start and deletes nothing. Level: H; E: host test `an_unreadable_state_is_said_with_the_file_set_aside`.

## The Verso app paired with a computer at home (notes 28, 29 and 30, 2026-11-15)

ADR 0117, "The Verso app paired". Notes 28 (scenario 2: the browser with no copy, the app with its own) and 29 (*O App Verso Pareado* / *The Verso App Paired*) say it; note 30 says another person's app still connects only through the link. The form, the refusals, the paired computer's name and the away status run in the harness (`e2e/pair-computer.spec.mjs`, to run in Docker); the pairing, the pin and a copy synced both ways run against a real local server in the host's tests (`app/src-tauri/src/paired/tests.rs`) and the server's (`crates/verso-server/src/local/tests_pair_app.rs`).

1. On a phone (`?host=mobile`), **Ajustes › Servidores**: under **Conectar**, the form **Parear com um computador de casa** says where on the computer the address and the code are; type an address with no port: *digite o endereço como o computador mostra, com a porta…*, with **Tentar de novo**. Level: H; E: `e2e/pair-computer.spec.mjs` ("a wrong code, an address with no port…").
2. A wrong code: *O código não confere…*; the computer refusing: *O computador disse não…*; nothing is listed. Level: H; E: the same test; S: host test `a_wrong_code_or_a_refusal_pairs_nothing`.
3. The right code (the harness's `BCDF-GHJK`): *Agora confirme no computador…*, then *Pareado…*; the computer is listed as **Computador de casa · Sérgio**, never by a `home.arpa` name, with *Pareado: este aparelho guarda cópias…*; **Abrir aqui** on its folder asks where to keep the copy and **Baixar e abrir** makes it. Level: H; E: `e2e/pair-computer.spec.mjs` ("a phone pairs by the computer's address and code…"); S: host test `a_computer_paired_by_its_code_syncs_a_copy_both_ways`.
4. Away from home (a sync status *offline*, *unreachable*, of the paired computer): the status bar says *Longe do computador de casa: a cópia funciona sem ele*; a changed identity says *a identidade do computador de casa mudou…*. Level: H; E: `e2e/pair-computer.spec.mjs` ("away from home…"); S: host tests `the_pinned_key_is_accepted_under_any_certificate_and_no_other_key_is`, `a_replaced_identity_ends_the_pairing_in_words`.
5. On the computer, **Ajustes › Transformar em servidor › Parear um celular**: under the address and the code, a line says how the Verso app pairs; when the app asks, the heading is *Foi você quem digitou este código no app Verso?* with *É o app Verso, não o navegador…*. Level: H; E: `e2e/pair-computer.spec.mjs` ("the computer's dialog tells about the app…").
6. The lessons: note 28's scenario 2 has two ways and its diagram two arrows (the browser's one way, the app's both ways with a copy); note 29's *O App Verso Pareado* steps exist in the app as written (**Ajustes › Servidores › Parear com um computador de casa**, **Abrir aqui**, **Baixar e abrir**). Level: H; E: `node scripts/demo-vault.mjs check`.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; notes 28 and 29's pages show the new sections and the diagram. Level: A.
8. On the computer, **Ajustes › Transformar em servidor**, under *Celulares pareados*: **Um app pareado sai depois de quantos dias sem falar com o computador** shows *90 dias (padrão)*; choosing *30 dias* says *Um app pareado sai depois de 30 dias sem falar com o computador.*, *Nunca* says it no longer leaves; the section drawn again keeps the choice, and *O que aconteceu* lists the change. Note 29's item 5 of *O App Verso Pareado* (*The Verso App Paired*) says the same words. Level: H; E: `e2e/local-server.spec.mjs` ("a paired app leaves after 90 days…", to run in Docker); S: server test `a_paired_app_lasts_the_owners_limit_and_a_browsers_phone_its_fourteen_days`.
9. The computer found at a new address (note 29's item 4): with only its old addresses known, the app finds the computer by its key's pin and syncs; an impostor announcing the pin is tried and kept nowhere. Level: S: host tests `a_computer_at_a_new_address_is_found_by_its_pin_and_syncs`, `an_impostor_announcing_the_pin_is_tried_and_never_kept`; server tests `this_computer_is_announced_while_and_only_while_it_serves_on_the_network`, `the_announcement_says_only_that_a_verso_computer_is_here_and_its_pin`; A: the manual check below (a real router).

## A table's player who only sees a board follows it live (note 26, ADR 0121 T2, 2026-11-15)

Note 26 (*Rodando uma Mesa* / *Running a Table*), "Quem edita" / "Who edits", now says a player who only **sees** a board follows it live and changes nothing. The server's side runs in `crates/verso-server/src/tests_board_readers.rs`; the browsers' in `e2e-server/board-players.spec.mjs` (to run in Docker).

1. On a table, the game master opens a board the whole table **Sees**; a player who only sees it opens it too: their window says *ao vivo, com <the game master> (só lendo)* (EN *reading only*), and the board shows no edit tools. Level: H; A with two accounts; E: `e2e-server/board-players.spec.mjs`.
2. The game master moves a card and draws a stroke: the player's board shows both within a second, before any save. A secret pin, its edges and a card of a note the player does not see (locked) behave as in their read of the file; a text card's secret block is not on their board. Level: A with two accounts; S: `a_player_who_only_sees_the_board_follows_it_live_in_a_read_only_shadow`.
3. The player tries to draw, type or move a card: nothing changes, on their board or anyone's, and the file is not written. Level: A; S: `every_edit_of_a_player_who_only_sees_the_board_is_refused`; E: the spec above.
4. The game master edits only a secret block of a text card, or moves a secret pin: the player's window receives nothing (no update, no save). Level: S: `an_edit_of_what_she_does_not_see_sends_her_nothing`.
5. The game master gives the player **Edita** on the board from **Acesso…**: their window joins again and they draw; taken back to **Vê**, it follows read-only again. Level: A; S: `what_she_may_do_with_the_board_changing_moves_her_between_the_shadows`.
6. A share's reader (Compartilhar…, *lê*) and a read link still follow the saved file, as before. Level: A; S: `tests_board_shares.rs` (the D test).
6b. One who only sees the board, in Desenho with the **Borracha**, over the game master's stroke: it stays and the status line says *Esse traço não é seu.*; a player in Tokens dragging a token not hers: the map pans and the status line says *Esse token não é seu.* (EN *That stroke is not yours.* / *That token is not yours.*). A table player who edits the board, her eraser over the game master's stroke inside a scene: the room refuses it and she reads *Esse traço não é seu.* too, never the room's generic refusal (the real-app retest of 2026-11-22; E: `e2e/board-annotations.spec.mjs`). Never whose it is. Level: U (`test/refusals.test.mjs`); E: `e2e/board-token-moves.spec.mjs`; A.
6a. The game master draws strokes inside a scene with fog, covers them with the fog and reveals them again, while one who only sees the board has it open (she has annotated the scene herself): each stroke is on her board live, gone while covered, back when revealed — never only after a reload (the real-app test of 2026-11-21, I4). Level: S: `the_game_masters_strokes_in_a_scene_reach_one_who_only_sees_it_live`, `an_element_shown_again_outranks_the_deletion_her_window_holds`; A with two accounts.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; note 26's page says the new sentence. Level: A.

## Scenes and their grid (lesson 20, ADR 0121 T1, 2026-11-15)

Lesson 20 (*Board e Relações* / *Board and Relations*), new section "Cenas e grade" / "Scenes and their grid"; lesson 24's Watabou section says the import's frames are scenes; the board training's lesson 13 (*Mapas*) has one line on it. The browsers' side runs in `e2e/board-scene.spec.mjs` (in Docker); the arithmetic in `test/scene.test.mjs`; the server's in `crates/verso-server/src/tests_board_scene.rs`.

1. On a board, put a picture (not inside a group), select it: *Fazer uma cena* / *Make a scene* is among the selection's tools (on a phone, in the bar that shows with the selection). Press it: a group the picture's size round it, and the scene's dialog opens. Level: H; E: `board-scene.spec.mjs` (desktop and 390 × 844).
2. In the dialog choose *Hexagonal (ponta para cima)*, cell size 50, *Aplicar*: a hex grid over the picture, in two tones (dark over a light edge), seen over a light and a dark map. The file's group carries `verso.scene` with `grid`, `map` (the picture's id) and `anchor` (the group's size, the picture's box, its SHA-256). Level: H; E.
3. Drag a card a little inside the scene and let go: it lands on a hex's centre (on a square grid, its corner on a cell's corner). Excalidraw's own grid (`⌘'`) does not show over the scene. Level: H; E.
4. *Alinhar clicando no mapa*: the bar says what to click; two corners of one square cell (two neighbouring hexes' centres) and the dialog comes back with the size and start found; Esc cancels. *Células na largura do mapa* 20 › *Ajustar* sets the size to the picture's width ÷ 20. Level: H.
5. Numbers on: A1, B1… on a square grid, 0101, 0201… on a hex one, from the first whole cell; they show from a cell of about 34 px on screen. Level: H.
6. Unlock the picture and move it inside the scene (or resize the group from its left edge): the grid goes and *A grade precisa ser alinhada de novo* shows at the scene's corner; it opens the dialog with *Seguir o mapa* (the grid moves and scales with the picture) and *Manter a grade onde está*. Moving the whole group never says it. Level: H; E: the drift test of the spec.
7. Import a One Page Dungeon (PNG + JSON) and a Dwellings house: the dungeon's frame and each floor's frame are scenes with the grid on the drawing's cells (a map exported turned: a scene with no grid). Level: H; U: `test/scene.test.mjs`, `watabouPicture.test.mjs`.
8. Export the board as a picture: the grid is in it, above the map, below the cards. Level: H.
9. On a UniVerso table, a player who edits the board: they see the grid; moving, deleting or adding anything inside the scene is refused, and outside it works as before; the file they read holds `verso.scene` only as `version` and `grid`. When the game master changes only what a player is not served of the scene, the player's window receives nothing. Level: S: `tests_board_scene.rs`; A with two accounts.
10. *Deixar de ser cena* turns it back into a plain group; ⌘Z brings the scene back. In Obsidian the scene shows as a group with its picture. Level: H; O (Obsidian).
11. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 24 say the new sections. Level: A.
12. Players are served only the board keys Verso knows (ADR 0121 T0, 2026-11-16): in the board's file on a UniVerso table, add by hand to a card a key of another program (`"zqplugin": 1`) and one under its `verso` (`"verso": {"zqkey": 1}`). The game master's `read_text` holds both; a player who edits the board, one who only sees it, a reader of the folder and a read link's visitor are served the card without them (its colour, background and text as written). The player moves the card: taken, and the file still holds both keys; a player's edit that adds `verso.token` or `verso.teleport` to a card is refused (*a key of the board only the game master writes*). Level: S: `tests_board_keys.rs`, `board_keys_tests.rs`; U: `canvas_secret`, `test/scene.test.mjs`; A with two accounts.

## The ruler (lesson 20, ADR 0121 T3, 2026-11-16)

Lesson 20 (*Board e Relações* / *Board and Relations*), the "A régua" / "The ruler" part of *Cenas e grade* / *Scenes and their grid*. The browsers' side runs in `e2e/board-ruler.spec.mjs` (in Docker, desktop and 390 × 844); the arithmetic in `test/scene.test.mjs` ("the ruler"); the presence rule in `crates/verso-server/src/presence.rs` and `tests_board_players.rs`.

1. On a board with a scene that has a grid, the toolbar has *Régua* / *Ruler* (on a phone: the ⋯ sheet's Board section); on a board with no scene, or whose scenes say *A grade precisa ser alinhada de novo*, there is none. A reader and a player have it too. Level: H; E.
2. Turn it on, drag from one cell to another on a square grid of 5 ft: the label says *20 ft* for four cells; let go: the measure stays. Click elsewhere without dragging: nothing changes (no corner). Drag again and, while dragging, click the right button (or press Space; on a touch screen tap with a second finger): a corner where the line is, and the ruler goes on from it; let go: it ends and stays until the next drag, Esc or *Pronto*. The hint line reads *Arraste para medir; durante o arraste, um clique marca uma curva; soltar termina*. *Tirar o último ponto* undoes the corner, *Limpar* puts it down, *Pronto* leaves the mode. A two-finger pinch on the ruler still zooms. Level: H; E (`board-ruler`: mouse, Space, a second finger's tap); A (a real touch screen).
3. The diagonals: with *5-10-5* a diagonal of 4 cells measures 6 cells; *Iguais às retas* 4; *Distância real* about 5.7. On a hex grid it counts hexes. Level: U: `test/scene.test.mjs`; H.
4. The keyboard, with a screen reader on if you can: Tab to the ruler, arrows move the point a cell, Shift five, Enter fixes a point, Backspace takes it back, Esc clears; the reading is said. Level: H; E (arrows, Enter's corner, Backspace, Esc); A (VoiceOver).
5. The file is never touched: after measuring, the board's file is as it was. Level: H; E.
6. Two windows on a synced folder's board: the other sees your ruler as you drag it, in your colour with the label, and it goes when you press *Pronto*. Level: E (the harness plays the other window); A (two real devices).
7. On a UniVerso table, the game master measures on a scene a player is served: the player's window draws it; on a scene the player is not served nothing arrives, not even its id. Level: S: `presence.rs`, `tests_board_players.rs`; A with two accounts.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## Tokens (lesson 20, ADR 0121 T4, 2026-11-16)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new part *Tokens*. The browsers' side runs in `e2e/board-token.spec.mjs` (desktop and 390 × 844), the server's in `e2e-server/board-tokens.spec.mjs`; S: `tests_board_tokens.rs`, `board_token_tests.rs`, the core's `canvas_token`; U: `test/token.test.mjs`. Level: U unless said.

1. In a scene with a square grid of 70 and *Encaixar* on, select a note's card that has a statblock with a tracker (Cairn's monster: `hp: 12`, `hp_current: 7`): the selection's tools have *Tornar token* / *Make a token*. Press it: the card is round, one cell in size, its corner on a cell's corner; the *Token* dialog opens. Level: U; E.
2. In the dialog give a face name (*Vulto*), choose a picture, tick the players' bar, *Aplicar*: the file's node holds `verso.token` `{size, name, image, bar, state}`, `state` *hurt* for 7 of 12; the token shows the picture (none: the note's `token-image`, then its initials) and its bar *7/12*, the value as text. Level: U; E.
3. Enter the token (click it again once selected) and press − : the note's `hp_current` is 6, nothing else of it changed; with a note you do not edit, the status says the bar did not change. Level: A (the real window writes the note).
4. Make a second token of the same note: the outline's *Tokens* list says *Goblin 1 · jogadores: Vulto* and *Goblin 2 · sem rosto*; *Voltar a ser um cartão* makes it a card again with no token key left. Level: U; E.
5. Drag a token inside the scene and let go: it snaps again to the cells; size 2 takes two cells on a side. Level: U.
6. On a UniVerso table, the game master places a token of a note a player does not see, with a face: the player's board shows the face's name and picture, nowhere the note's name (nor in the file their window reads); a token with no face is not on their board, nor its arrows. The game master releases the note: the token reaches the player whole. Level: E (the server's spec); A with two accounts.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.
8. The token maker (ADR 0121 T4b; `e2e/board-token-maker.spec.mjs`, `test/tokenMaker.test.mjs`): in a token's *Token* dialog press *Criar imagem do token…* / *Make a token picture…*; *Escolher da pasta…* takes a picture of the folder (or *Do computador…*); with the keyboard on the round preview the arrows move the picture (Shift further), `+` and `-` zoom; set the border's width and a colour (the theme's three or the colour input); the preview shows the token as written and the dialog says the file's name. *Criar e usar no token*: a new `Goblin token.webp` (PNG where WebP cannot be encoded) stands beside the note, the note's frontmatter gained only `token-image: "[[Goblin token.webp]]"`, the source picture's bytes are as they were, and the token shows the new picture. Make it again: `Goblin token 2.webp`. Level: U; E (desktop and 390 × 844).
9. With the right to edit the note taken away while the maker is open, *Criar e usar no token* says *Você não edita essa nota: nada foi criado.* and writes nothing. Level: E.
10. Tokens smaller than one cell (the maintainer's decision of 2026-11-26; `e2e/board-small-tokens.spec.mjs`, `test/smallTokens.test.mjs`; S: `tests_board_small_tokens.rs`, `board_moves_tests.rs`, the core's `board_teleport_tests.rs` and the shared `board_teleport_vectors.json`). In a token's HUD, ⋯ › *Tamanho*, press − from 1: *½ célula* / *½ cell*, then *¼ de célula* / *¼ cell*, − then off; the file's node says `"size": 0.5` / `0.25`; its box on the board is 35 / 17.5 in a cell of 70 (the file writes a moved box in whole numbers: 35 / 18, and the board reads it back at its exact 35 / 17.5, on a multiple of 17.5; close the board and open it again: the token is on its spot and the file is not written by the open); a screen reader says *Tamanho: meia célula* / *um quarto de célula* (EN *half a cell* / *a quarter cell*). The dialog's *Tamanho (células)* is a list ¼, ½, 1 … 8. Level: U; E.
11. Drag four tokens of ½ into one cell, each a little off a quarter's middle: each sits in one of its four quarters (35 × 35, corners on multiples of 35). Select one and press → and S: it moves one whole cell each, its quarter kept. A ¼ token dragged about one cell reaches its 16 spots (multiples of 17.5). On a hex grid a small token sits at its hex's centre. Level: U; E.
12. A ¼ token with *Mostrar o nome no token* on writes no name inside it, at any zoom; a ½ one writes it once it is 30 px across on the screen. Level: U; E (the shots `small-tokens-*`).
13. On a UniVerso table, a player moves her ½ token to the next quarter of its cell and a cell on: taken; through a wall: *blocked*; onto a teleport point into cells of 210: it lands 105 across, on a corner of one of the far cell's quarters, and the file the server writes still says `"size": 0.5`. A ¼ token just beyond a shut door is never served to her; one in her sight is. Level: S; A with two accounts.
14. An older build opening a file with `"size": 0.5` shows the token at one cell (its `Math.round`), and writes nothing on opening. Level: A (manual check).

## Hiding from the players, and "New items hidden" (lesson 20, ADR 0121 T5, 2026-11-16)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new part *Esconder dos jogadores* / *Hiding from the players*. The browsers' side runs in `e2e/board-hidden.spec.mjs` (desktop and 390 × 844) and the server's in `e2e-server/board-hidden.spec.mjs`. Level: U unless said.

1. On a board, draw a rectangle and select it: the toolbar has *Escondido dos jogadores* / *Hidden from players* (a lock). Press it: it is pressed, the rectangle gets a dashed outline and a lock, and a screen reader says *Escondido dos jogadores: desenho*. Press again: both go. Level: U; E.
2. Right-click the rectangle (on its edge: an unfilled shape is not hit in the middle): the menu ends with *Esconder dos jogadores* (*Mostrar aos jogadores*, checked, once hidden); it does the same and the menu closes. Level: U.
3. *Novos itens escondidos* / *New items hidden* is in the toolbar, not pressed. Press it (or, on a phone, ⋯ › Board › the verb: the canvas then keeps its button pressed, so it is never out of sight): draw a rectangle, add a text card, drop a note: each has the lock at once. Close the board and open it again: still on; turn it off. The board's file never holds the mode. Level: U; E.
4. With two hidden things on the board, *Mostrar tudo que está escondido* / *Show everything hidden* appears (the ⋯ sheet's verb on a phone): it asks *Mostrar aos jogadores 2 itens escondidos?*; Esc or Cancel changes nothing; *Mostrar* shows both and the button goes. Level: U.
5. The keyboard, with a screen reader on if you can: Tab to the buttons; Enter and Space press them (they do not start editing the canvas's selection). Level: H; E.
6. On a UniVerso table, with *New items hidden* on, the game master draws: a player's window (a player who only sees the board) never shows the drawing, not for a moment; the game master shows it (menu or button) and it appears; hides it again and it goes. Level: U; E (the server's spec).
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## Initiative (lesson 26, ADR 0121 T6, 2026-11-16)

Lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraph *Iniciativa* / *Initiative*. Automated: `e2e/table-initiative.spec.mjs`, `e2e-server/table-initiative.spec.mjs`, `test/initiative.test.mjs`, and the server's canaries in `tests_table_initiative.rs`.

1. As the game master of a table, the Table panel shows *Iniciativa*: type a note's name and *Acrescentar*; on a board, the tokens list's *Pôr na iniciativa* adds that token. Each entry has a checkbox named after it. Level: U.
2. Order with the up/down buttons, or focus a row and press Alt+ArrowUp / Alt+ArrowDown: the entry moves and a screen reader says its place. *Limpar os checks* clears every check. Ticking writes nothing to the table's log. Level: U.
3. A new entry is hidden from players (the eye button, pressed state in its name); show one: the player's Table panel lists only that entry, by the token's public face, with its check; no position, gap or count of the others; ticking a hidden entry changes nothing on their screen. Level: U.
4. A shown entry of a note the player does not see, with no public face, never appears on their list. Level: U.
5. On a phone (390 × 844) every control of the list is at least 44 px. Level: E.
6. A folder only on this computer shows no initiative. Level: U.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 26 says the new part. Level: A.

## The play view and "Bring everyone here" (lessons 20 and 26, ADR 0121 T7a and T7b, 2026-11-16)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Abrir a cena* / *Open the scene*, and lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraph *Trazer todos para cá* / *Bring everyone here*. Automated: `e2e/board-play.spec.mjs` (desktop and phone), `e2e-server/board-play.spec.mjs`, `test/play.test.mjs`, and the server's canaries in `tests_board_bring.rs` and `presence.rs`.

1. On a board with a scene, **Abrir a cena** (toolbar; on a phone, the ⋯ sheet's Board section; or the *Cenas* list of the outline panel) opens the scene on its own screen, fitted: the map, the grid, the tokens. Esc closes it; the board's file is as it was. Level: U.
2. With the stage focused, the arrows move the map, + and − zoom, 0 shows the whole scene; the bar's buttons (each 44 px) do the same; a drag moves, the wheel or two fingers zoom. A scene with no map picture shows a blank box and a note. Level: U.
3. As the game master, a token hidden from the players is drawn dimmed with a dashed outline, and a screen reader says *escondido dos jogadores*. As a player (a real server), the play view shows no hidden token and no note's name that the board does not show. Level: U.
4. As the game master of a table on a server, **Trazer todos para cá** (toolbar, the play view's bar, the phone sheet) moves a player's camera to what the game master is looking at, or to the selected card; the player hears *O mestre moveu a sua visão* and gets **Voltar para onde eu estava**. With the system's reduced motion on, the camera jumps. A hidden card selected is not the place. Level: U.
5. A player has no **Trazer todos para cá** button; a "bring" forged in their own presence moves no one. A player in the play view of a scene is moved inside it when the place lies on the scene; else the board takes them there. A drag in progress is not dropped. Level: U.
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 26 say the new parts. Level: A.

## The player window (lesson 26, ADR 0121 T7b', 2026-11-16)

Lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraph *Uma janela para a tela dos jogadores* / *A window for the players' screen*. Automated: `tests_lens_play.rs` (the canaries), `e2e/board-play-window.spec.mjs`, `e2e-server/board-play-window.spec.mjs`, `test/tablePlay.test.mjs` (the address).

1. As the game master of a table on a server, with a board that has a scene, **Janela dos jogadores** (toolbar next to *Trazer todos para cá*; the scene's bar; on a phone the ⋯ sheet) offers the table's players; choosing one opens another window or tab showing the scene you were looking at, *Vendo como …* in its bar. A folder only on this computer has no such button. Level: U.
2. The window has no Close, Esc does not leave it, and there is nothing to edit; **Tela cheia** (or F) fills the screen and the button says it is on. Level: U.
3. It shows exactly what that player's own window shows of the board: a hidden card, a hidden note's name and a token with no public face appear nowhere in it (view the page source too). The same board in the player's own window and in the player window match. Level: U.
4. *Trazer todos para cá* from the game master's board moves the window's camera there (a jump with reduced motion), says *O mestre moveu a sua visão* politely, and **Voltar para onde eu estava** returns it; a place off every scene moves nothing. Level: U.
5. Before any scene is served to that player it says *Esperando o mestre mostrar uma cena…* and opens the scene when it comes. After an hour it says the view ended. Level: U.
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 26 says the new part. Level: A.

## Walls and doors (lesson 20, ADR 0121 T8, 2026-11-17)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Paredes e portas* / *Walls and doors*. Automated: `e2e/board-walls.spec.mjs` (desktop and phone), `test/walls.test.mjs`, `test/watabou.test.mjs` and `test/watabouHouse.test.mjs` (the import's scene walls), and the server's canaries in `tests_table_doors.rs` and `tests_board_scene_walls.rs`.

1. On a board with a scene, **Paredes e portas** (toolbar; on a phone, the ⋯ sheet's Board section) opens the editor. **Desenhar paredes**: two clicks or taps make a wall snapped to the grid's half cells; Esc ends the line; the file's scene gains `verso.scene.walls` once per finished gesture, never while the pointer moves. **Pôr porta**, **Selecionar e mover** (drag an end or the middle) and **Abrir e fechar portas** (tap) work the same. Level: U.
   - **The bar (redesigned 2026-11-17)**: a thin bar docked just under the board's toolbar, not over the map's foot — *Paredes e portas*, the four modes as one segmented control (one lit, an icon and a short word: *Desenhar*, *Porta*, *Selecionar*, *Abrir e fechar*; arrows move between them), a plain count (*32 paredes, 5 portas*), **⋯**, **Concluir**. The line under it changes with what you do (*Clique para pôr o primeiro ponto. Esc termina a linha.*); while a line is drawn it offers *Desfazer ponto* and *Terminar a linha*, and nothing greyed is ever shown. A wall or door picked in *Selecionar* shows its own menu beside it, one thing on each line (*Abrir a porta*, *Trancada*, *Secreta*, *Virar parede*, *Começar assim* at a table, *Apagar*; a wall's *Bloqueia*); Esc closes the menu, then the editor. *Portas como no arquivo* is in **⋯** (at a table, with the sentence on where the doors' state is kept). At 390 × 844 the same bar is a sheet at the foot, in the same order (the modes as 44-px icons, then ⋯ and Concluir), the board's own tools hidden while it is open; dark mode and the themes legible. Level: U, E (`e2e/board-vtt-shots.spec.mjs` photographs it: 01b–01f, 10a–10c).
   - **By a drag (2026-12-22)**: **Desenhar** and **Porta** also take a press dragged from end to end, each drag one wall or one door; a click after it begins a new line. On a phone a finger's drag does the same, and a pinch puts no point. Level: E. A door put in a wall in front of a player's token, or a secret door made plain: its icon is on her board at once, with no token moved. Level: U (`tests_table_doors_seen.rs`: `a_door_put_revealed_or_taken_away_by_an_edit_is_told_to_who_faces_it_alone`).
2. With the keyboard alone: Tab to the editor, the arrows move a crosshair (Shift: a whole cell), Enter acts; Alt with the arrows moves the picked wall; **O** opens or shuts, **L** locks, **S** marks secret, Delete removes. Every button is reachable by Tab and each is 44 px on a phone. Level: U.
3. In a folder with no table, a toggled door's state is written to the file. At a table of a UniVerso, it is **not**: the board's file is unchanged, the game master's other window shows the door's new state, and **Começar assim** (the door's menu) / **Portas como no arquivo** (the bar's ⋯) write it to the file or forget it. Level: U (the harness plays the server), A (a real one).
4. A player has no **Paredes e portas** button, and is never sent a wall, a door's state, a secret door or a locked one (the server's canaries). Level: S.
5. An imported Watabou dungeon or house: each scene already holds its walls and doors in the editor (open it and see them); an old board's top-level `verso.walls` opens as it was and is not rewritten. Level: U.
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## Importing a Universal VTT map (ADR 0121 item 7, T9, 2026-11-17)

Lesson 24 (*Oráculos e Criação de Mundos* / *Oracles and World Building*), the new section *Mapas do Dungeondraft e de outros (Universal VTT)* / *Dungeondraft maps and others (Universal VTT)*; the tour board's lesson card names the command. Automated: `e2e/uvtt-import.spec.mjs` (desktop and phone), `test/uvtt.test.mjs` (the reading, the bound, the board, the order of the import), and the server's canary in `crates/verso-server/src/tests_import_hidden.rs`. The files are made by the tests; no third-party file is in the repository.

1. **Importar mapa Universal VTT…** (the palette, or a folder's **Novo** menu) opens a dialog; drop a `.dd2vtt`, `.uvtt` or `.df2vtt` on it (or **Escolher arquivo…**). It says the map's squares, its walls and doors, the lights it brings in (5a), asks what a square is worth (5b), and names the folder it will make, and **nothing is written** until **Importar**. While it writes (a big map takes seconds) the dialog says *Importando o mapa…* and **Importar** waits (the real-app retest of 2026-11-22; E: `e2e/uvtt-import.spec.mjs`). Level: U, E.
2. **Importar** makes the folder with the picture as a file (its bytes exactly the file's picture) and a board whose scene has the grid on the file's squares and the walls and doors in the **Paredes e portas** editor (a closed portal a shut door, an open one open); the board's text holds no base64. The same file again makes `Name 2`. Level: U, E.
3. A file over 40 MB, a file that is not a map, and a map with more than 4,000 wall segments are refused with a sentence and nothing is written. Level: U, E.
4. **At a table, as the game master**: the box **Os jogadores ainda não veem esta imagem** is there and ticked, and the line "Cria a pasta … escondida dos jogadores" says so; after **Importar** the folder is hidden from the table (open **Acesso…** on the folder), and the status line says it. A player of the table is sent neither the picture nor its name until the folder is shown (the server's canary). Unticked: no access is set. Outside a table the box is not shown. Level: U, E, S.
4a. **On the app with a folder that syncs with a UniVerso** (the maintainer's report of 2026-11-26): import at a table with the box ticked. It succeeds (no *Não foi possível esconder a pasta dos jogadores*, no `window refused` in the log): the new folder is empty on this computer and has not reached the server, which takes the hide all the same; once the picture has synced, a player's device still has neither the folder nor the picture until you show it in **Acesso…**. Level: S (`tests_import_hidden.rs`), E (`e2e/uvtt-import.spec.mjs`, the harness as a synced folder), A.
5. On a phone (390 x 844): the dialog fits, the box's label is a 44 px target, and **Importar** is reached by Tab and Enter. Level: E.
5a. Lights (decided 2026-11-21): a file with a light of range 6 at square (4, 4) in Dungeondraft's colour `ffeccd8b`: the dialog says *1 luz do arquivo entra como luz da cena…*; after **Importar** the scene's **Iluminação** shows it at that square's corner, its dim light 9 m on the 1,5 m grid (30 ft on a 5-foot one), its bright light half, its colour `#eccd8b`; set the scene **Escuro**: it lights the map and stops at the file's walls. A light with no place or range is left out and the dialog counts it. At a table nothing of it reaches a player but what it lights. Level: U (`test/uvtt.test.mjs`); E: `e2e/uvtt-import.spec.mjs`; A (lesson 24 changed: import the wiki again in `versomd-site`).
5b. **Cada quadrado vale** (2026-11-26): the dialog asks it, *1,5 m* checked first (*5 ft* in English); choose **3 m** for a Dungeondraft map of 3 m squares: the line ends *Cada quadrado vale 3 m.*, and after **Importar** the scene says 3 m a cell (the strip's **Escala**, *Mais da cena…*) and a light of range 6 is 18 m dim, 9 m bright. **Outro**, by keyboard (the arrows walk the four choices): an empty value makes **Importar** wait and says *Diga quanto vale um quadrado…*; *10* *ft* imports at 10 ft. At 320 wide the four choices wrap inside the window, each 44 px. Level: U (`test/uvtt.test.mjs`), E (`e2e/uvtt-import.spec.mjs`).
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 24 says the new part. Level: A.

## The co-game-master (lesson 26, ADR 0121 item 22, T9c, 2026-11-17)

Lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraph *Co-mestre* / *Co-game master* after the players' table. Automated: `e2e-server/table-co-master.spec.mjs`, the shared vectors (`access-vectors.json`, `test/access.test.mjs`), and the server's `tests_co_master.rs` (what she is served, the canary that marking one person changes nothing for the others, the guards, the live unmarking).

1. As the game master of a table, open the table's players list: under each player's rights there is a **Co-mestre** switch (not counted among the rights' *n/4*), with its hint. Turn it on: **Salvo**, a *Co-mestre* badge beside the name. Level: U (the harness), S.
2. The marked player's window (the Table dashboard) says *Você é co-mestre desta mesa…*; her file tree lists the hidden notes, a note's secret block is shown, a board shows the hidden elements; she moves any token, opens and shuts a door, adds to the initiative and sees its hidden entries. Level: S (`tests_co_master.rs`), A.
3. She cannot change the table's players, rights or access, close the table, delete it, move or delete a note, or open a session: each answers *only the folder's owner runs its table* or a refusal. Level: S.
4. Another player is served exactly what they were before (the canary), and a folder **editor** is still a player. Level: S.
5. Turn the switch off: her window in the board's room is closed at once and joins again as a player; her next read of a hidden note is *not found*. Level: S, A.
6. Phone (390 x 844): the switch sits in the player's detail under their row, its row is at least 44 px, no sideways scroll; Tab, Space. Level: U (`e2e-server/table-co-master.spec.mjs`).
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 26 says the new part. Level: A.

## Moving your token and pausing the scene (lesson 26, ADR 0121 items 5 and 20, T10, 2026-11-17)

Lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraphs *Mover o seu token* / *Moving your token* and *Pausar a cena* / *Pausing the scene*. Automated: `e2e/board-token-moves.spec.mjs` (the harness, desktop and 390 x 844), `test/tokenMove.test.mjs`, the server's `tests_board_moves.rs` (a canary per write path) and `board_moves_tests.rs`, the core's `tests/board_move.rs`, the shared vectors (`move-token`).

1. Open the board of a scene with a token of a note you edit, **Abrir a cena**: the token is a button (*Mover …*); Tab reaches it, **→** or **D** moves it one cell, **Esc** gives the keys back to the map. Level: U, E.
2. Drag the token a cell and a bit: it lands snapped on the next cell; the file follows (no table: the game master's edit). Level: E.
3. On a hex grid (flat-top and pointy-top): two keys pressed together reach the slanted cells — **W+D** north-east, **S+D** south-east, **↑+→** likewise; a lone **W** on a pointy-top grid goes north-east; **Shift** changes nothing. Level: U (`tokenMove.test.mjs`); H (`e2e/board-token-moves.spec.mjs`, the hex chord).
4. On the board, select the token alone and press the arrows or **W A S D**: one cell a press (no pixel nudge). Select two tokens (Shift and click, or a box) and press an arrow: both move one cell, a token off the grid snapped onto it; one ⌘Z puts both back, one ⇧⌘Z moves both again (the triage of 2026-11-19). Level: E (`board-undo`).
5. At a table on a server, as a player who edits her sheet: move her token in the scene; through a wall or a shut door the move is refused and the window says *Bloqueado: o token não pode ir até lá.*, never where; the game master opens the door and the same move goes. Level: S (`tests_board_moves.rs`), A.
6. As a player who only **sees** the board: her token moves in the scene's screen; nothing else of the board does. Level: S, A.
7. As the game master, **Pausar a cena** (the scene's screen, the toolbar, the ⋯ sheet on a phone): the player's window shows *Cena pausada pelo mestre* beside two bars and hears it; her move is refused at once; dice, chat and her sheet still work; **Continuar a cena** gives the moves back. Level: E (the harness), S, A.
8. A note's **Acesso** dialog says *Quem edita esta nota move os tokens dela dentro das cenas…*. Level: U.
9. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 26 says the new parts. Level: A.

## Deleting a folder from the server, the folder trash and restoring it (ADR 0123, V.57, 2026-11-15)

Lessons 31 (*Deleting the folder from the server*, *The folder trash*) and 33 (item 7). Level: A, on a UniVerso with an owner account, a second account as editor, an admin, and a device syncing the folder; S: `tests_folder_bin.rs`, and every door of a deleted table folder in `tests_folder_bin_leaks.rs`; E: `e2e-server/zz-folder-delete.spec.mjs` (Docker); U: `test/folderBin.test.mjs`.

1. **The owner, in a window**: right-click (long-press on a phone) the top of the file tree of a folder you own on the server: *Apagar esta pasta do servidor…* / *Delete this folder from the server…* is there. The dialog says how many people lose access, how many tables close, how many read links stop, how many days it can be restored, and that devices with a synced copy keep their files. The button stays off until the folder's name is typed exactly; with the proof older than ten minutes the server asks to confirm it is you first.
2. **Who does not see it**: an editor, a reader, a table's player and a share's person have no such item; the same request by hand answers refused. A paired phone and a read-only token are refused too.
3. **What closes**: after the deletion, the editor's open window says *This folder was deleted from the server*; the folder is gone from every list, its read link answers as an ended link, its table is closed, and creating a folder with the same name is refused (the name stays taken).
4. **A device's sync turns off and keeps the files** (the device): the synced copy's files are all still there; Settings › Sincronizar and the status bar say *Off: the folder was deleted from the server on <date>*.
5. **The owner restores it**: in the desktop app, Settings › Servers › *Folder trash* › restore; or in the browser, the list of folders (*Open another folder*) › the folder trash. Members, roles, shares, tables, read links and history are as they were; a pending invitation is not; the device's sync stays off, saying how to turn it on again, until the person turns it on there (nothing turns it on from the server).
6. **Delete now**: from the folder trash, *Delete now* asks for the name and a fresh proof, then the folder is gone from the trash and its directory from the server's disk. With `VERSO_TRASH_DAYS=1` and the clock past it, the daily sweep does the same.
7. **The admin, in the console**: `/admin` › Folders › a folder's page › *Delete the folder…* (name typed, proof); the folder appears in the *Folder trash* panel of the Folders page; restoring it there brings it back. A folder deleted with its owner's account (item 8) is restored there by naming the account that will own it.
8. **An account that is a folder's only owner**: the account's page in the console lists those folders; removing without a choice is refused; choosing *delete them* sends them to the folder trash; choosing *give them* to another account (by e-mail) makes that account their owner and the removal goes through.
9. **This app is a server**: Settings › Turn into a server: a folder there has no delete from the server; it stops being served and its files stay.
10. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 31 and 33 say the new sections.


## Notes on the map: players' annotations inside a scene (lesson 26, ADR 0121 item 5, T10b and T10c, 2026-11-17)

Lesson 26 (*Rodando uma Mesa* / *Running a Table*), the new paragraph *Anotações no mapa* / *Notes on the map*. Automated: `e2e/board-annotations.spec.mjs` (the harness, desktop and 390 x 844), `e2e-server/board-annotations.spec.mjs` (a player who edits and one who only sees, against a real server), `test/annotations.test.mjs`, the server's `tests_board_annotations.rs` (a canary per write path, a card per viewer), `tests_board_annotations_free.rs` (T10c: the reader's annotations, the players' free) and `board_annotate_tests.rs`, the core's `canvas_scene` and `canvas_keys` tests.

1. At a table on a server, as a player who **edits** the board: draw a stroke, write a text and drop a note's card inside a scene; each stays, and the game master sees it. Level: S (`tests_board_annotations.rs`), A.
2. As that player, move or delete the map, a wall's drawing or the game master's text: refused, and the window says *Dentro da cena os jogadores mudam só o que os jogadores puseram.* (never whose it is); her own stroke and **another player's** move and go, and the game master still sees each with the author who put it (T10c). Level: S, E (the refusal's words), A.
3. A card of a note the second player does not read: she sees the locked card, never its name; the first player and the game master see the note. Level: S, A.
4. The game master pauses the scene: a new stroke is refused as paused; going on, it is taken. Level: S, A.
5. The game master's **Cena e grade…** dialog: **Jogadores podem anotar aqui** is ticked; unticked and applied, a player's stroke inside the scene is refused (*Dentro desta cena só o mestre muda algo agora.*), and the file's scene says `"annotate": "off"`; ticked again, the key goes. A refused stroke or shape leaves her board whole, also one she was still drawing when the refusal came, and never reaches the game master's (the battery of 2026-11-26). Level: U (`test/boardSession.test.mjs`); E, S.
6. **Limpar as anotações dos jogadores** says how many there are, asks (*Apagar …?*), and deletes only the players' ones; his own drawing stays; with none left it is greyed and says so. Level: E.
7. As a player who only **sees** the board (T10c): while a scene lets players annotate her board draws (not Excalidraw's view mode); a stroke inside the scene is taken, the game master holds it with her as its author; she moves and deletes another player's annotation; the game master's card is refused (the line above); a stroke outside every such scene goes from her board at once and the window says *Você só vê este board: fora de uma cena onde os jogadores podem anotar, você não muda nada.*; a text card holding a secret block she is not shown moves, its words kept whole, and a change of its words is refused (*Este cartão tem palavras que você não vê…*); with the switch off her board is read-only again; her token still moves. Level: S, E, A.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 26 says the new part. Level: A.

## Manual fog (lesson 20, ADR 0121 T11a, 2026-11-17)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Névoa* / *Fog*; the tour's table stop. Automated: `e2e/board-fog.spec.mjs`, `test/fog.test.mjs`, the core's `tests/board_fog.rs` and `board_fog_tests.rs`, and the server's canaries in `tests_board_fog.rs` and `tests_lens_play.rs`.

1. On a board with a scene whose map is a picture, **Névoa** (toolbar; on a phone, the ⋯ sheet's Board section) opens the tool. **Cobrir** + **Retângulo**: a drag covers; the file's drawing gains one fog item (`customData.verso.fog`, `of` the scene) once, when the drag ends, and the scene's node is untouched (T11a′); the fog is drawn half transparent. A rectangle that wholly covers earlier strokes deletes their items; **Revelar tudo** leaves one item. **Ctrl/⌘+Z** takes a stroke back. **Revelar**, **Polígono** (taps, *Fechar o polígono*), **Pincel** and **Células** work the same. **Cobrir tudo** / **Revelar tudo** (in the bar's **⋯**) start the scene so. Level: U, E.
   - **The bar (redesigned 2026-11-17)**: docked just under the board's toolbar — *Névoa*, *Cobrir | Revelar* as one two-state segmented control with a dark and a light swatch, the shapes as icon buttons with their words, the brush's size only while *Pincel* is on, the count (*3 áreas cobertas*), the map's preparing as a small status (*Preparando o mapa: n de N peças*), **⋯** (*Cobrir tudo*, *Revelar tudo*, *Figura dos jogadores…*), **Concluir**; the line under it says what to do with the shape chosen (a polygon offers *Desfazer ponto* and, from three points, *Fechar o polígono*); the first stroke's question about the map's picture takes that line's place. At 390 × 844 a sheet at the foot, in the same order, two rows. Level: U, E (`e2e/board-vtt-shots.spec.mjs`: 02, 02a–02c, 10d).
2. With the keyboard alone: Tab to the tool, **Células**, the arrows move the cell, Enter paints it; the bar's count says how the fog stands, and the status line reads the whole summary. Level: U, E.
3. A scene with no map picture (a drawn dungeon) has no **Névoa** button (Status 5). Level: E.
4. As a player on a table of a server: a card, a token and a drawing under the fog are not on the board, nor in the file read or synced, nor in the player window, nor in the initiative list; the covered squares are drawn solid; her own token stays. A reveal brings them back with no reload. Level: S, A.
5. The first stroke on a scene asks to hide the map's picture (*Esconder a figura* / *Agora não*). Level: U, A.
6. **The map under fog, as tiles** (T11b; automated: `e2e-server/board-fog-tiles.spec.mjs`, `test/fogTiles.test.mjs`, the core's `fog_tiles_tests.rs` and `tests/board_fog.rs`, the server's `tests_board_fog_tiles.rs`). As the game master on a table of a server, open a board whose scene has fog over a picture map: the fog bar says *Preparando o mapa de … : n de N peças* and then *O mapa de … está pronto para os jogadores*. As a player (another browser): the map is drawn on the board beneath her token, only where no fog lies; where fog covers part of a 256-pixel tile its fogged pixels are blank, at every zoom; the picture's own file does not open for her. Her own drawing on the map (a circle, an arrow) is drawn **over** the tiles, never hidden under them (automated: `e2e/board-fog.spec.mjs`, "a player's own drawing in a fogged scene is drawn over the map's tiles"). Before the game master opens the board, the player is told only that the map has not reached her and the scene shows covered (see the review of 2026-12-06, step 34). Level: S, A.
7. **Watabou's two pictures**: in the fog bar's ⋯, *Figura dos jogadores…* with the export without the secret rooms; the player is served that picture's tiles, never the game master's, with fog or without; *Sem figura dos jogadores* goes back. Level: S, A.
8. **The play view** (*Abrir a cena*), as a player and as the game master, on the desktop and at 390 × 844: the fog is drawn (hers solid, his half transparent) over the map's tiles. A token's move into a wall: *Bloqueado: o token não pode ir até lá.* shows in a short line over the board or the play view for a few seconds, and is read politely. Level: U, E, A.
9. After the player signs out of a shared browser or app and another account signs in, no tile of the first is shown before the server answers the second (the cache is per account and dropped at sign-out). Level: A.
10. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## The tabletop polished on a real map (lesson 20, ADR 0121 items 2, 4, 7, 8, 9, 2026-11-17)

Lesson 20 (*Board e Relações* / *Board and Relations*): *Cenas e grade* (the scene's bar, the dialog's order, the line's look), *Tokens* (the token's panel), *Paredes e portas* (point 6, the walls outside the editor), *Névoa* (point 2, the hatched fog). Automated: `test/gridInk.test.mjs`, `test/scene.test.mjs` (the hash without `crypto.subtle`, an unread hash hides nothing), `test/walls.test.mjs` (a wall told without coordinates), `e2e/board-scene.spec.mjs`, `e2e/board-walls.spec.mjs`, `e2e/board-token.spec.mjs`, the server's `tests_board_fog.rs` (a player's own token on every read path). Checked against a real `verso serve` of a copy of *Mesa de Teste RPG* (2048 × 1536 dungeon, square grid of 64) in Chromium, at 1500 × 1000 and 390 × 844, light and dark.

1. Open the board with the dungeon map: the grid is one thin line, light over the dark map, crisp at 50 %, 74 % and 120 % (no light halo, no double line). In **Cena e grade…** choose *Média* and *Grossa*: the line grows by whole screen pixels. Over a light map (a parchment) *Automática* draws dark lines. Level: U, E.
2. Served over plain HTTP (no HTTPS, the server's first setup), an untouched scene never says *A grade precisa ser alinhada de novo*; its grid shows. Level: U (`scene.test.mjs`), A.
3. As the game master, the scene's bar sits above the map's top-left corner after the scene's name — **Cena e grade…** and **Paredes** —, and under the board's toolbars when the scene's top is out of view; **Cena e grade…** is also in the board's tools whatever is selected, and in a phone's ⋯ sheet. A player has no bar. Level: E.
4. The scene's dialog starts with *Aparência*: **Mostrar a grade**, *Espessura* (*Fina*, *Média*, *Grossa*), *Opacidade*, *Cor das linhas* (with *Automática*'s one-line hint), then *Tamanho e posição* (the cell, **Alinhar clicando no mapa**, *Células na largura do mapa*, the type, the start), *Medidas*, *Encaixe e números*. Level: E.
5. Click a token: Excalidraw's *Contorno*, *Fundo*, *Espessura do traço*… are gone; the token's panel is at the bottom left (a sheet at a phone's foot): the note's name, **Abrir a nota**, *PV 28 / 28* with − and + (the note's one value written), *Tamanho* with − and +, *Para quem não vê a nota* with *Definir…*, **Pôr na iniciativa** (at a table), **Esconder dos jogadores**, **Ajustes do token…**, **Fazer a imagem…**, **Tirar do board**. A drawn rectangle still shows Excalidraw's own panel. As a player, the panel has her note, her bar and how she moves the token, nothing of the game master's. Level: E, A.
6. Outside the walls editor the game master sees the walls (thin cyan lines) and a round button on each door: shut, open, locked (a padlock), secret (a question). A click opens a shut door (a locked one is unlocked), shuts an open one, and the status line says *Porta aberta.* / *Porta fechada.*; at a table the state goes to the server, as in the editor. **Paredes** on the scene's bar (a phone: *Mostrar paredes*) hides and shows them. A player's window draws none (nothing changed in what she is served). Level: E, A.
7. While painting, the game master's fog is a light plain tint with an amber edge, never hatched (2026-11-19); a revealed room shows plain; with the tool closed and fog mode off he sees no fog. Selecting or entering a card (a token's bar) never hides the grid, the fog or the walls under the map. Level: E.
8. **The map's tiles end to end** (a table on a real `verso serve`, the dungeon covered but its first room): the game master opens the board; his window uploads the 65 tiles in parts under the server's 1 MB a message (measured: 16 parts, the largest 795 kB, ready 2.2 s after opening); the player opens the board and sees the revealed room from the tiles in about 1 s, the rest covered, her token round. Before the game master has opened it, her scene says *O mestre precisa abrir esta cena para preparar o mapa*, and the play view says the map is still being prepared. A co-game-master's window never tries to cut the tiles. Level: A, S.
9. As that player, move her token to the edge of the revealed room and reload: her token is still there (served on every read path, also with *Edita* given to the whole table). Level: S (`tests_board_fog.rs`), A.
10. In the walls editor, a picked wall is said as *parede, 2 células* / *porta, fechada, trancada, 1 célula*, never as coordinates. On a board with a map scene the pen starts orange. Level: U, E.
11. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new parts. Level: A.

## Token vision (lesson 20, ADR 0121 T12, 2026-11-17)

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Visão dos tokens* / *Token vision*; the tour's table stop. Automated: `e2e/board-vision.spec.mjs` (desktop and 390 × 844), `test/vision.test.mjs`, the core's `tests/board_vision.rs` and `board_vision_tests.rs`, and the server's canaries in `tests_board_vision.rs`.

1. As the game master on a table of a server, a scene whose map is a picture: **Cena e grade…** has **Visão dos tokens**; ticked and applied, the scene's node gains `verso.scene.vision` (`{}` per player, on drop, ghosts on; `scope`, `live: true`, `ghosts: "off"` only when changed); unticked, the key goes. A scene with no map picture has the switch disabled and says why. Level: E.
2. Changing **Quem compartilha a visão** (*Por jogador*, *Pelo grupo*, *Por token*) asks first: the question says who gains what for the scope chosen and that nothing is taken back from a device; **Mudar** tells the table (`table_sight_scope`) and only then writes the scope; **Cancelar** leaves the dialog as it was. Refused by the table, the old scope stays and the status says so. Level: E (the question and the order), S (the merge of memories, the server's canaries).
3. The token's dialog (**Token**): **Visão** — *Visão no escuro (ft)* in the scene grid's unit (empty: none), *Ângulo (graus)*, *Direção (graus)*; no range field (one field, darkvision: chosen 2026-11-21, the recommended default, awaiting the maintainer's confirmation); written as `verso.token.vision`, left out at the defaults (no darkvision, 360). On a scene of 1,000 walls or more, the gentle note about weight shows for any token that gives sight; nothing is refused. Level: E.
4. As a player (another browser) on that scene: in sight clear, explored **dimmed**, one plain tint with no hatch (distinguishable in greyscale by how dark it is), the rest solid; a token that left her sight leaves a faded ghost with a clock inside its corner (*Visto por último* its name and tip, no words under it since 2026-11-24), not selectable nor movable, gone when the place is seen again; the screen reader's status reads *Cripta: à vista … Visto por último: …*, only from what was served. The same in the play view (*Abrir a cena*). Level: E (the drawing from a served fog), S, A.
5. A scene whose sight follows the drag (*ao vivo*): as a player, dragging her own token (on the board, held until the drop; in the play view) uncovers as she goes, at most five places a second, never past a wall; the drop is the one move. On drop (the default) sight changes only after the drop. Level: S (the judge and the pace, the server's canaries), A.
6. As the game master: the players' sight is outlined in yellow along its squares' edge; the fog bar's ⋯ hides it (*Esconder a visão dos jogadores*) and shows it again. A click on a token (walls and fog closed) shows **only that token's sight** as its player is served it, with a docked bar *Vendo como …*, the ghosts counted and **Tirar fantasma: …** for each; **Esc**, a click on the ground or **Ver tudo** go back. On a phone the bar stays at the top and the board's tools stay at the foot. Level: E.
7. The fog bar's ⋯, at a table: **Recomeçar a exploração** (explored and ghosts cleared, the painted fog kept) and **Esquecer o explorado** (explored only), each asked first (*Os aparelhos ficam com o que já receberam*); the status says the result. A co-game-master is not offered them. Outside a table they are not offered. Level: E, S.
8. **Acesso…** on a note: the line saying that under a scene's per-token sight, whoever is given the note later inherits what its tokens explored. Level: H.
9. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## Prepare and Play: the scene as the table (lessons 20 and 26, ADR 0121 item 13, the redesign's P0, 2026-11-17)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Preparar e Jogar* / *Prepare and Play* (it replaces *Abrir a cena*), and the token, grid, walls and fog subsections' new places; lesson 26's *Mover o seu token*; the tour's table stop. Automated: ~~`e2e/board-play-mode.spec.mjs`~~ (deleted with Jogar, 2026-11-20) (desktop and 390 × 844), `e2e/board-play.spec.mjs`, `e2e/board-token-moves.spec.mjs`, `test/playHit.test.mjs`.

1. On a board with a scene, as its game master: the scene's bar above the scene's corner reads **▶ Jogar · Grade… · Paredes · (eye) · Névoa · Pausar · Régua** (bring and player window as icons at a table), each an icon and a word; the board's top-right toolbar has none of them (only *Fazer uma cena* / *Tornar token* with a selection). Level: H.
2. Click a token on the board, ten times on different tokens at 50 % zoom: the token's panel each time, never Excalidraw's stroke and fill, never resize or rotate handles; a second click does not "enter" it and the grid, fog and walls stay drawn; a drag from a corner moves nothing's size; a double click opens its note beside. Level: H.
3. The token's panel: name, the HP pill (− 28 / 28 +), *Ficha · Esconder · Iniciativa · Ajustes · Imagem* as a row of icon buttons, size (− +), public face with a pencil, *Tirar do board* apart and red; on a phone a sheet at the foot. Level: H.
4. **▶ Jogar**: Play opens at the part of the scene the board showed (same middle, same zoom), no Excalidraw toolbar, hint or zoom box. Click a token: a ring, the panel beside it (its name in the pill since 2026-11-24, no plate); HP − twice changes the bar and the note; drag it six cells: it snaps; a double click opens the note beside Play and Play stays. Esc lets the selection go and Play stays; **Preparar** gives the board back at the same place. Level: H.
5. In Play at 30 % zoom, tap just beside a small token (within 22 px on a phone): it is selected. The names and bars under tokens keep one size at any zoom and hide on tiny tokens. Level: H.
6. Play's bar as the game master: **Paredes** shows the walls and door buttons over the tokens; a click on a shut door opens it (the status says so); **Névoa** shows the count (*3 áreas cobertas*) and *Revelar tudo*, *Cobrir tudo*, *Pintar a névoa…* (back to the board's fog editor); **Pausar** gives the banner. On a phone the first five as icons, the rest behind **Mais** in the same order. Level: H.
7. A token under the game master's painted fog in Play: clear, with no mark (the game master sees everything); its name and bar in its HUD when acted on (no plate since 2026-11-24). Level: H.
8. As a table player (another browser) opening the board: straight into Play on her token's scene, a help line once; no wall, no door button, no hidden token, nothing under the fog; **Ver o board** leaves and Play is not forced again; on the board a press on her token shows its panel and a drag does not move it. Level: H.
9. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 26 say the new parts. Level: A.

## The table after the acceptance gate (lessons 20 and 26, ADR 0121 item 13, the gate's D1–D19, 2026-11-17)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20's grid, token, *Preparar e Jogar*, walls and fog subsections, and lesson 26's *Mover o seu token* (*Meu token*). Automated: ~~`e2e/board-play-mode.spec.mjs`~~ (deleted with Jogar, 2026-11-20) (desktop and 390 × 844), `e2e/board-fog.spec.mjs` (Play's fog menu), `test/playHit.test.mjs` (door hits, the panel's place, Play's camera). Done on a real `verso serve` over HTTP with the game master and a player (desktop and phone, light and dark).

1. A board with a scene, as its game master, at a 1500, 1156 and 578 px pane (a sheet beside): one bar docked above the map, one row, never over the map; words and icons, then icons only, then (a phone) four and *Mais* in the same order; every verb reachable. Level: H.
2. Click each token on the board at 50 %: the panel opens beside it (within 90 px), inside the pane, with a round 2 px ring; pan the board: the panel follows. Level: H.
3. **▶ Jogar** and **Preparar**: a token stays at the same place on screen (under 2 px) in both directions, in a split too. Level: H.
4. In Play at 50 % the five tokens show their names; a bar only under the selected one (and from 34 px of token). Tokens under the game master's fog are clearly visible, with no mark. Level: H.
5. **Névoa**: *Pintar a névoa…* first, *Cobrir tudo*, a line, *Revelar tudo…* last; it asks *Revelar a cena inteira para os jogadores?*, Cancel focused; Esc changes nothing, *Revelar tudo* reveals. *Pintar a névoa…* › a rectangle › *Concluir* comes back to Jogar on the same scene. Level: H.
6. A locked door's button: the first click says *Porta destrancada (ainda fechada)*, the second opens it. Level: H.
7. The game master on a phone (390 × 844): Jogar opens with 32 px cells or more and the players' tokens on screen; *Mais* › *Ver a cena toda*: a tap on each token selects it and no door changes; a tap on a door with no token near toggles it; the door buttons are 12 to 34 px as the zoom goes. Level: H; on a real phone (WebKit): A.
8. A player on a phone: no *Você só lê esta pasta.* line in Jogar, the map starts right under the tabs, a floating bar *Ver o board · Meu token · Mais* (44 px each); five drags toward the edge keep her token at least 48 px inside; after a pan away, *Meu token* brings it to the middle. A refused move's *Bloqueado* goes at the next drag. Level: H; on a real phone: A.
9. A large map on a slow link: *Carregando o mapa…* on its card until the picture is decoded. Level: A.

## Solo play, the token view in Jogar, the token's buttons (ADR 0121 items 10 and 13, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

In a copy of the test world (*Mesa de Teste RPG*), a folder of this computer with no table:

1. *Cripta dos Sussurros*, the scene's bar: **Visão dos tokens** (the scene had no vision). The line says *Visão dos tokens ligada: no escuro, Ana e Bia enxergam 18 m.*; their tokens hold `vision.darkvision: 18`, no range; ⌘Z takes it back and the button returns. Level: H.
2. **▶ Jogar** shows everything (fog mode off, 2026-11-19). **Modo névoa** on: the map is covered (translucent) but Ana's and Bia's room. Drag Ana through the door: the corridor opens, the room she left stays dimmed, never hatched. Level: H, A.
3. **Modo névoa** off: everything shows, no fog. On again: the explored squares are still there (also after quitting the app and opening the board again). Level: A.
4. In Jogar click Bia: *Vendo como Bia · Ver tudo* at the top, only her sight clear; Esc goes back. Paint *Cobrir tudo*, click Bia again: she still sees what her token sees (painted fog no longer hides it). Level: H.
5. Click a token: round buttons around it (left Esconder, Ficha; right ⋯), the HP pill above; nothing covers the token; the arrows and W A S D move it one cell a press; ⋯ › Tirar do board asks, then *Ana saiu do board · Desfazer* puts it back. Level: H.
6. Drag *Personagens/Ana.md* from the tree onto the scene: *Token ou cartão?*, Token; one ⌘Z removes it. Drag *Ana.md* to another folder in the tree: *Movido para … · Desfazer*; Desfazer (or ⌘Z) moves it back. Level: H, A.
7. Drag the map card in Preparar: it does not move (selected, no handles). Level: H.
8. The second Goblin's ⋯ › HP: −2 on it leaves the first Goblin's *PV da ficha* unchanged; its pill says *PV deste token*. Level: H.
9. On a server's table (`verso serve`, game master and a player): turn *Visão dos tokens* on in **Cena e grade…** with the player connected — her sight appears without signing in again; a token's **Ajustes** › *Quem vê por este token* › *Jogadores escolhidos* without her: she no longer sees through it. Level: H (server suite), A.

## The night's table work: smooth sight, soft fog, glide, where everyone is, Call, the icon bar, teleports, Mover livre, the token's bar (lesson 20, ADR 0121 items 4, 5, 10, 13 and 21, T14, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

In a copy of the test world (*Mesa de Teste RPG*), a folder of this computer first (steps 1–4, 8–11, 13–15), then a server's table with a player in a second window (steps 5–7, 12):

1. *Cripta dos Sussurros* with **Visão dos tokens** on, **▶ Jogar**, **Modo névoa** pressed (since 2026-11-19; it was *Visão dos jogadores*): the outline of what the players see runs along the line of sight in a smooth shape, not in small squares, and stops at the walls; open a door and it follows. The player's own view (*Ver como jogador*) shows exactly the squares she is served. Level: H (`test/vision.test.mjs`), A.
2. A player's fog and the edge of a token's sight have a soft edge; what is covered stays solid. Level: H (`test/softMask.test.mjs`), A.
3. Press W A S D on a token: it glides from cell to cell instead of jumping; a step the walls refuse glides back; with the system's *reduce motion* on it jumps. Level: H (`e2e/board-soft-glide-shots.spec.mjs`), A.
   On the board (Preparar) the token does not glide: select it and press an arrow, and its card, its ring, its round buttons and Excalidraw's selection box land on the new square in the same frame; the same for another person's move and a drag let go. In Jogar the token glides with its ring, name plate and buttons together. With a scene's map selected (named or not) the arrows never move it; with the map and a token selected, an arrow steps the token one square and the map stays. Level: H (`e2e/board-token-outline.spec.mjs`, every painted frame sampled, WebKit and Chromium), A.
4. The table bar is one row of icons in four groups (mode, tools, switches, session); point at each one: a quick tooltip names it. Open **Régua**, then **Paredes**: only one stays open; the wheel, Ctrl/⌘ with the wheel zoom the board in every tool and in Jogar. The ruler's bar is one line. At 390 × 844 the first icons stay and the rest are behind **⋯**, in the same order. Level: H (`e2e/board-table-bar.spec.mjs`), A.
5. At the server's table, the player opens the board in her window: the game master's Table panel lists her with her board and scene; in Jogar the bar shows *Nesta cena: … · Em outra: …*. Click her name: you go to her board and scene. Level: H, A.
6. In Jogar, **Chamar** her (Table panel), **Chamar todos** and a token's ⋯ › **Chamar para cá**: her window opens the scene on her own token with *O mestre te chamou para …* and **Voltar**; with her on another board, that board opens. Level: H, A.
7. *Ver como jogador* and the player window show the scene's map with its fog; a map that cannot be loaded says *O mapa não pôde ser carregado*, not *Esta cena não tem imagem de mapa*. Level: H.
8. In Preparar choose **Teleporte**: click a point, then a second point in another scene; the bar offers *Só ida* and *Visível aos jogadores*; one ⌘Z takes back both ends; a point at a wall is refused in words; Esc gives up a half-made link. Pick a point: show or hide it, one-way or both, link again, remove. Level: H (`e2e/board-teleports.spec.mjs`), A.
9. In Jogar, drag Ana onto a shown point: she arrives at its pair, the view opens that scene and glides to her, and a line says *Ana chegou a …*. The player sees only the points shown to her, never where they lead. Level: H, A (the server).
10. As game master in Jogar drag a token against a wall: it stops with the player's notice. Hold Alt (⌥) while dragging, or turn on **Mover livre** in the token's ⋯: it passes. In Preparar the drag stays free. Level: H (`test/teleports.test.mjs`), A.
11. In **Cena e grade…** with vision on and nothing painted: out of sight stays covered. Paint **Cobrir tudo** and click Bia: she still sees what her token sees (the notice about fog you painted is gone); reveal an area with Névoa: the players see it too. Level: H, A.
12. A token hidden from the players shows you an eye-slash badge alone, its portrait not dimmed (board and Jogar); **Ajustes do token** buttons have icons with their words; in **Barra** choose another tracker of the sheet, a second small bar, or *Nenhuma*: the token's buttons and Jogar show the tracker's name, and a player sees no coarse bar for *Nenhuma*. Level: H (`e2e/board-token-settings.spec.mjs`), A.
13. As game master put a scene's note card on the board (a note dropped on the scene, *Cartão*) and press **▶ Jogar**: the card is still there, read-only, over the map and the fog's veil and under the tokens (a card hidden from the players dimmed and dashed); a press on it pans, never drags it. A click, or Enter or Space on it, opens the note beside and Jogar stays. As a player the scene shows no card. Level: H (`test/playCards.test.mjs`, ~~`e2e/board-play-notes.spec.mjs`~~ (deleted with Jogar, 2026-11-20)), A.
14. With a board in Jogar press ⌘P and choose a note (also from the search and the file tree): it opens in the pane beside Jogar, never over it; Jogar's keys still pass the app's hotkeys on. Level: H (~~`e2e/board-play-notes.spec.mjs`~~ (deleted with Jogar, 2026-11-20)), A.
15. In Jogar drag a note from the file tree onto the scene: it asks *Token ou cartão?*, and *Token* puts it under the drop point, snapped. Press **＋ Token** (*Adicionar token*, last of the bar's session group), pick a note: its token lands in the middle of the view, on the nearest free cell; press it again with the same view and the next one lands on the next free cell. **⌘Z** in Jogar takes each one back, **⇧⌘Z** brings it again. Level: H (~~`e2e/board-play-notes.spec.mjs`~~ (deleted with Jogar, 2026-11-20); shots ~~`e2e/board-play-notes-shots.spec.mjs`~~ (deleted with Jogar, 2026-11-20)), A.

## The fix wave: the teleport's landing and view, vision-only maps, the HUD, the summon line (lesson 20, ADR 0121 items 4, 9, 10, 13 and 21, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

In a copy of the test world on a server's table, the game master in one window and a player (Ana) in a second one, then a phone for step 5:

1. With a teleport between *Cripta* and *Torre*, drag Ana's token onto the point in Jogar: her token is drawn at the landing in *Torre* (not on the stairs), and her view opens the scene centred on it; **Meu token** goes there too. Click her token as game master (*Vendo como Ana*) and teleport it: your view opens *Torre* centred on it and the token stays selected. Level: H (`e2e/board-teleports.spec.mjs`, `test/teleports.test.mjs`), A (the server).
2. *Vendo como Ana* in Jogar draws only the tokens she sees: a goblin behind a shut door is not drawn; the token itself is. Drop a note as a new token: it is selected, but the view you had stays until you pick a token. Level: H (`e2e/board-teleports.spec.mjs`).
3. A teleport point's name (*→ Torre*) stays visible beside a token standing on it. Her round sight's edge is soft, with no steps. Level: H (`test/softMask.test.mjs`, shots `e2e/board-teleports.spec.mjs`), A.
4. On a scene with **Token vision** on and nothing ever painted, with the game master's window open: the player sees the map by her sight (nothing past a shut door); close the game master's window, reopen the board: the map comes back. The map's *Carregando o mapa…* is readable at 25 % and at 400 % zoom. The first stroke of **Névoa** asks to hide the map's picture only when the players still see it. Level: H (`e2e/board-fog.spec.mjs`, `test/pictureBlob.test.mjs`), A (`e2e-server/board-fog-tiles.spec.mjs`).
5. Select a small token: the HP pill is above it and never over **Esconder dos jogadores**, on a desktop and at 390 × 844; with the table bar floating or a tool's bar open on the pane's top, the buttons and the pill stay clear of it. A refused move's line, also in the status bar, goes with the next step, the next drag or a tool opened. Drop a token and press ⌘Z: *Esqueleto 2* says *Desfeito*, with no **Desfazer**. Level: H (`test/tokenHud.test.mjs`, `e2e/hud.mjs`), A (phone).
6. Ana opens the board with **Ver o board**, on the scene the game master plays: his line says *Nesta cena: Ana*, not *Em outra*. **Chamar** her while her token stands in another scene: her window says *Seu token está em …: aqui você só vê o que o mestre mostrar*. Level: H, A.
7. Open the player window (`/v/<token>`): the board has its styles, the scene covers the whole page with nothing of the app over it, and no file comes back as a page. Level: H (`e2e-server/board-play-window.spec.mjs`), A.
8. With Régua, Paredes, Névoa or Teleporte on, the plain mouse wheel zooms the board around the pointer, as in Jogar; with none on, the wheel pans as Excalidraw does. With the right panel open, the board's search is not over the map; ⌘F (Ctrl+F) brings it back. Level: H (`e2e/board-table-bar.spec.mjs`), A.
9. In Portuguese, open a statblock of each built-in layout: every field is labelled in Portuguese (*PV atuais*, *CA*, *Deslocamento*); the Ironsworn layout uses the TriEditora terms. Level: H.

## The final shots' fixes: the player window's bar, the where chip, the HUD by the plates, Vendo como on a phone (lesson 20, ADR 0121 items 4 and 13, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

At a server's table, the game master in one window (1500 × 1000, then a phone at 390 × 844) and two players:

1. Open the player window (`/v/<token>`) on a board with two scenes: its bar shows the scene's menu and *Vendo como …* whole; no tab (*Cripta dos Sussu… ×*) is drawn over it. Level: H (`e2e/board-play-window.spec.mjs`, `e2e-server/board-play-window.spec.mjs`), A.
2. In Jogar with the right panel open at 1500 px, with players in this and other scenes: the bar's line shows every name, with an icon in place of *Nesta cena:* / *Em outra:* when short of room; narrower, it is one chip (*1 aqui · 2 fora*) whose list names each player, a click on a name taking you there. On a phone the bar shows the chip, its list a sheet. Level: H (`e2e/board-where.spec.mjs`, `test/where.test.mjs`), A.
3. On a phone in Jogar, select a token with a neighbour one cell up and right: the pill (its name and HP) never covers the neighbour (it moves along its token, or under it), and no part of the HUD covers the token (no plates since 2026-11-24). Level: H (~~`e2e/board-play-crowd.spec.mjs`~~ (deleted with Jogar, 2026-11-20), `test/tokenHud.test.mjs`), A.
4. On a phone as game master, tap a token in a vision scene: *Vendo como* keeps the token's name on its bar beside *Ver tudo*, shortened if long; the ghost count is on the line under it. Level: H (~~`e2e/board-play-crowd.spec.mjs`~~ (deleted with Jogar, 2026-11-20)), A.

## Jogar draws the scene's drawings and annotations (lesson 20, ADR 0121 item 13, P1-3, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

At a table on a server, the game master in one window and a player (Ana, who edits the board) in a second one:

1. As Ana, on the board, draw a rectangle inside a scene, then open **Jogar** in both windows: both show the rectangle, read-only (a drag on it pans, nothing selects); in Ana's window the fog covers it where her sight does not reach. Draw a stroke and a text as the game master too: they show in Jogar the same way, a hidden one dimmed and only to him. Level: H (`test/playCards.test.mjs`, ~~`e2e/board-play-drawings.spec.mjs`~~ (deleted with Jogar, 2026-11-20)), A.
2. On the board and in Jogar, turn the wheel with Ctrl (⌘) held, one notch: the zoom moves about one step (about 1.21×), never three at once. Level: H (`test/boardNav.test.mjs`), A (a real mouse wheel).

## The refusal's words, the undo line, a player character's token name, the first open, the where chip (lesson 20, ADR 0121 items 4, 5, 9 and 13, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

At a server's table, the game master in one window and a player (Ana, who edits the board and her own sheet) in a second one, a scene with fog over half of it:

1. As Ana, draw a stroke that reaches from the seen half into the fog: it is taken back and her status bar says *Você só pode desenhar onde enxerga: o que saía da sua visão foi descartado.* (EN: *You can only draw where you can see: what reached outside your sight was dropped.*); the words say nothing of where. Level: H (`test/annotations.test.mjs`, `e2e/board-annotations.spec.mjs`), S (`tests_board_fog.rs`).
2. In Prepare, drop a note as a token, then press ⌘Z: the status bar says *Desfeito: Esqueleto 2* (or *Desfeito.* when no token went away); ⌘⇧Z says *Refeito.* The line left by *Esqueleto virou um token.* or by *Revelado.* is gone at the next press or key; a failure's or a refusal's words stay. Level: H (`test/tokenGone.test.mjs`, `e2e/board-token.spec.mjs`).
3. Drop Ana's character sheet (a note she edits) as a token: its public name in **Ajustes do token** is already *Ana*; clear it and save: it stays empty, also after the board is read again. Drop a goblin's note (no player edits it): no public name. Level: H (`e2e/board-token-name.spec.mjs`).
4. Open a board with two large maps from the quick open and time it: the grid is drawn as soon as the scenes are read, and each map as its picture comes (on a server over a link of about 5 MB/s: maps in 2.7–3.6 s after Enter with the module cached, 3.3–3.5 s on a first visit). As Ana, her fogged maps' first tiles come in about 3 s. Level: M (a real server; `__VERSO_TEST__.boardOpen` gives each step's time), A for the apps (`manual-checks.md`).
5. In Jogar with the Table panel open at 1500 px, then narrower, then at 390 × 844: the game master's where line keeps every name (icons for *Nesta cena:* / *Em outra:*, then a chip *1 aqui · 2 fora* whose list names each player, a click going there); the phone's bar shows the chip, and none while nobody is listed. Level: H (`e2e/board-where.spec.mjs`, `test/where.test.mjs`).
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new parts. Level: A.

## The table's camera, the map locked to its walls, the straight edge of sight, the sight with the token (lesson 20, ADR 0121 items 9, 10 and 13, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

In a folder of this computer, a board with a scene far from the board's origin (the Torre, x = 2304), a map, walls on the map's drawn walls, a door, a token with vision; the game master in Jogar:

1. Hold **Space** and drag over the scene and over a token: the map moves, the token stays. Drag with the **middle button**: the same. Open **Paredes**, **Régua**, **Névoa** and **Teleporte** in turn: Space and a drag, the middle button, and the board's hand tool (H) move the board over the scene; nothing is drawn; a Space pressed and let go with no drag still acts at the keyboard's cursor. Level: H (`e2e/board-camera.spec.mjs`), A (the Mac app).
2. On a MacBook's trackpad in Jogar and with a tool on: two fingers move the map; a pinch zooms about the pointer; a mouse's wheel and Ctrl/⌘ with the wheel zoom (decided 2026-11-18, "como Figma"). Level: H (`test/tableBar.test.mjs`, written sequences), A (a real trackpad and a real mouse, unticked).
3. Zoom in by the door to 300 % and 800 % with the wheel, Ctrl/⌘ and the pinch, in Jogar and on the board: the map's drawn wall stays under the cyan wall line, the grid and the fog with it, and the map is sharp, drawn from its own picture. Level: H (`e2e/board-camera.spec.mjs`, a pixel test at 100, 300 and 800 %), A (the Mac app's WKWebView).
4. Explorar on, a token with a range near a wall's corner: the edge of sight is straight along the wall's shadow and round along the range, not a staircase; as a player at a server's table, the soft edge runs along straight lines and shows no more than the squares she is served. Level: H (`test/sightEdge.test.mjs`), A.
5. Select the token and step with the arrows or W A S D: the sight fades in as the token glides and lands with it, never ahead; with reduced motion both change at once. The same in "Vendo como", as a player at a table, and for another viewer's move. Level: H (`e2e/board-camera.spec.mjs`, sampled every 20 ms on the page's clock, solo), A (the table: a player's own window and a remote move, unticked).
6. In solo Explorar, a stair point (shown to the players) stands where the party has not looked: it is not drawn; walk a token until its square is in sight, and it appears, and stays dimmed once explored. A hidden point is never drawn in Explorar. Level: H (`test/solo.test.mjs`, a canary over every square), A.

## The gate's wave: the map picture kept, a paused stair, the nudge, where everyone is, the icons, a character's picture (lesson 20, ADR 0121 items 4, 9, 13 and 21, Status 15, 2026-11-18)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

At a server's table, the game master and a player (Ana, who edits her sheet), a board with two scenes (the Crypt and the Tower) joined by a stair:

1. Turn **Token vision** on in a scene whose map picture the table can open: the app asks to hide the picture (*Não vê* for the table); say no, and Preparar shows the warning with **Esconder a figura**; press it: the warning goes, and Ana's map comes from tiles only. Opening Jogar on such a scene asks too. Level: H (`e2e/board-map-picture.spec.mjs`), A.
2. Pause the Tower, then step Ana onto the stair (shown to players): she stays and reads *Torre está pausada pelo mestre*; make the point hidden and step again: she stands on it, nothing said. Level: H (`e2e/board-teleport-paused.spec.mjs`), A.
3. As the game master in Preparar, nudge a token onto a stair point with the arrows, drag it there with Alt, and use **Mover livre** in Jogar: it never teleports; a judged move in Jogar does. Level: H, A.
4. In the Table panel and Jogar's bar, *Onde estão* names each player's scene first, and the board only when it is another. Level: H (`e2e/board-where.spec.mjs`).
5. Drop a note on a scene over a map: the question reads *Token, cartão ou alfinete?*, each button with its icon; *Chamar*'s notice shows **Voltar** and close with icons; taking a token off shows **Desfazer** with its icon. Level: H (`e2e/board-hud-notices.spec.mjs`).
6. Drop Ana's sheet as a token when the sheet has a token picture: its public picture is that picture, and a player who cannot read the sheet sees it, not an initial. Level: H (`e2e/board-token-name.spec.mjs`), A.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new parts. Level: A.

## Copying and pasting a whole scene (lesson 20, ADR 0121 "As built (the copy and paste of a scene)", 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), the new subsection *Copiar e colar uma cena* / *Copying and pasting a scene*. Automated: `e2e/board-scene-copy.spec.mjs` (WebKit and Chromium), `test/sceneCopy.test.mjs`, the core's `tests/board_scene_copy.rs` and the server's `tests_board_fog.rs` (`a_pasted_scene_serves_nothing_until_its_fog_comes`).

1. Two boards imported from Watabou, each a scene with its map, walls, stairs (a teleport pair) and painted fog. In the first, select the scene's frame, **⌘C**; in the second, point beside its scene, **⌘V**. The copy lands at the pointer, beside the other scene; a line says *Cena colada: “…”, com névoa, paredes e teleportes.*; its grid is drawn on its own map (no *A grade precisa ser alinhada de novo*); its fog and walls are there; the first board's scene and fog are unchanged. Level: H, A.
2. In Jogar, step a token onto the copy's stairs: it lands on their pair in the copy; the second board's own stairs land too. With **Teleporte**, link the second board's stairs to the copy's: *Pontos ligados: …*. Level: H, A.
3. In one board, select a scene and **⌘D**: the copy lands beside the original, never over it, with its own map, fog and stairs; one **⌘Z** takes it away whole, its fog too. Alt-drag the frame: the copy follows the pointer. Level: H (⌘D), A (Alt-drag).
4. Copy a scene whose stairs lead to another scene of the board, alone: the line says *1 teleporte desligado: o par ficou na outra cena…*. Level: U.
5. Unlock a fog stroke (Excalidraw's menu) and paste it: refused, *A névoa não se cola sozinha…*; the original's fog is unchanged. Paste a scene's map card alone into another scene: *Mapa colado em “…”* with **Usar como mapa desta cena**, which makes the grid align on it. Level: U.
6. As a player at a table: a scene the game master pasted or duplicated shows her nothing more than its original (a copy whose fog could not come arrives covered whole and says *Cena colada coberta de névoa…* to him). Level: S, A.
7. Import a Watabou map or a Universal VTT file now: the board's ids end in a tag of their own (`wb-scene-…`, `uv-map-…`), never the same as another import's. Level: H (`e2e/watabou-import.spec.mjs`).
8. In Tokens mode, open the scene chip's menu and choose **Duplicar a cena** (at a table, **Duplicar a cena, escondida**): the board goes to *Cripta 2*, beside; the line says *Cena duplicada: “Cripta 2”…* and, with a player’s character in the scene, that it stayed in the scene before, and at a table that it is hidden from the players, whose windows show nothing new; its map needs no preparing, the picture being the original's. **⌘Z**: *Desfeito: a cena “Cripta 2”*, with no word of a map that could not be prepared. Level: H, S (`tests_board_fog_tiles.rs`), A.
9. Select a scene in Desenho and cut it (**⌘X**): the line says *A cena “Cripta” saiu do board · Desfazer*, and **Desfazer** puts back the scene, its map, walls, fog and tokens. Level: H, U (`test/tokenGone.test.mjs`).

## One way into a scene, the eye struck through, the corner's names, the teleport names and a finger's reach (lessons 20 and 24, ADR 0121 items 2, 6 and 21, the polish round of 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Automated: `e2e/board-scene-entry.spec.mjs` (Chromium, WebKit; its `@layout` test on phone-webkit and phone-chromium), `e2e/board-teleport-labels.spec.mjs`, `e2e/board-touch-reach.spec.mjs`, `test/sceneEntry.test.mjs`, `test/teleportLabels.test.mjs`, `test/touchHit.test.mjs`, `test/watabouPicture.test.mjs`.

1. Drop a map picture on a board and select it: the corner shows one button, **Fazer uma cena** / **Make a scene**, an icon with its quick tip; no **Usar como mapa**. Right-click the picture: **Fazer uma cena** is the menu's first item. Select a frame: the same, in the corner and the menu. On a phone, the selection bar shows the button with its name, in the same order as the desktop's. Level: H, A.
2. In the scene's dialog pick **Sem grade** / **No grid**: the look, the origin, snapping and numbers go; *Escala* keeps the cell's size, aligning, the distance and the unit. Apply: no grid drawn, a card let go inside does not snap, the **Régua** still measures in the scene's units. Open it again: *Sem grade*; pick *Quadrada*: the grid is drawn and snaps again. Level: H, A.
3. With the picture a scene, **Fixar uma nota aqui…** is offered, and a note dropped on the map asks *Token, cartão ou alfinete?*; **Alfinete** pins it on the scene's map. Level: H, A.
4. Open a board an earlier version made with **Usar como mapa** (a pin on it): the file is unchanged on open. Right-click the map: **Transformar em cena**; or the outline's **Mapas** › **Transformar em cena**. The map gets a frame of its size, a *Sem grade* scene, the pin where it was, the dialog open; one **⌘Z** takes it all back. Level: H, A.
5. Import a Watabou village or city: its board's map lies in a *Sem grade* scene named after it. Level: U (`test/watabouPicture.test.mjs`), A.
6. At a table, select a drawing: **Escondido dos jogadores** is the eye struck through, as a token's **Esconder**; so are **Novos itens escondidos** (with a plus, also in a phone's ⋯ sheet), the mark on a hidden drawing and a card's **Oculto dos leitores** with its badge. A lock is left only on doors and a token's free movement. Level: H, A.
7. (Withdrawn by the triage of 2026-11-19, items 1 and 7: the corner shows icons only.) Select a scene's map with the sidebar open at about 1800 px wide (the top row's room about 932 px): the corner's tools stay still, no flicker, and the drawing toolbar does not slide; every button is its icon alone. Narrow and widen the window: the corner goes to the footer and comes back once, never in a loop. Resting the mouse (200 ms) or reaching a button by Tab shows its quick tip. Level: H, A.
8. In Prepare, put two teleport points of one scene a cell apart, each linked to another scene. Zoom out until a cell is about 14 px. The two scene names never cover each other: one goes left, or a row away with a thin line to its point. Level: H, A.
9. On a phone (or a touch screen), in Prepare, zoom out until a token is about 10 px. Tap about a fingertip (18 px) beside it: the token is selected. Drag from there: it moves as far as your finger. At the same zoom, tap the door button right beside a token: the token is selected and the door does not change. Tap about 16 px off a door far from any token: the door opens. Open Teleport, zoom out, and tap about 19 px off a point: the point is picked. With a mouse, nothing changes from before. Level: H (Chromium touch), A (phone).
10. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 24 say the new parts. Level: A.

## ⌘Z undoes your own token move (lesson 20, ADR 0121 "As built (undo of a token's move)", decided 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), item 11 of *Preparar e Jogar* / *Prepare and Play*. Automated: `e2e/board-undo.spec.mjs` (Chromium, WebKit), `e2e-server/board-undo.spec.mjs` (Chromium, WebKit), `test/undoOrder.test.mjs`, `crates/verso-server/src/tests_board_undo.rs`.

1. In Prepare, move a token with the arrows, then drag it to another cell (it snaps): **⌘Z** twice puts it back where it started, one press per move; **⇧⌘Z** moves it again. Level: E.
2. With **Paredes**, **Névoa** or **Teleporte** open, draw a wall, a stroke or a pair: **⌘Z** takes it back without closing the tool; **⇧⌘Z** brings it back. Open the scene's grid dialog and close it, or press **Concluído**: **⌘Z** still answers. Level: E.
3. Make a scene of a map picture: one **⌘Z** takes the scene away. Level: E.
4. At a table, the game master moves a token in Prepare; Ana (a player) moves the same token in Play; his **⌘Z** leaves it where she put it. Level: E (the server's suite, `e2e-server/board-undo.spec.mjs`).
5. Ana in Play: a step, then **⌘Z** (or **Desfazer** in her bar, on a phone too): her token goes back, in her window and his. She steps through an open door, he shuts it, her **⌘Z** says *Não deu para desfazer: o caminho de volta está fechado.* and the token stays; with the scene paused it says the scene is paused. Level: E (the server's suite).
6. Ana steps onto a teleport point and lands in the other scene: her **⌘Z** brings her back to the square she left, in the first scene; what she explored stays explored. Level: E (the server's suite; U: `tests_board_undo.rs`).
6b. Select a note's card, **Tornar token**, then **Aplicar** in its dialog: one **⌘Z** gives the card back as it was, one **⇧⌘Z** the token as applied. Level: E (`e2e/board-undo.spec.mjs`).
7. Delete a token just after a **⌘Z**: the line says *… saiu do board · Desfazer*, not *Desfeito*. Level: E.
8. The game master in Play on a phone (no ⌘Z): **Desfazer** sits in his bar where a player's does, first of the session group (behind ⋯ when the row is short, in the same order); greyed with nothing to take back; after a step it puts the token back. Level: E (`e2e/board-undo.spec.mjs`, `@layout`: phone and tablet sizes).
9. Ana steps onto a shown teleport point and lands in the other scene: nothing is refused, her window does not join the room again, no line is said, and her next step from there is taken (before 2026-11-19 her window sent the token's old place after every teleport). Level: E (the server's suite).
10. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## The terminal's refusal, copy key and exit line, and the scene's menu (lessons 36 and 20, ADR 0115, the Windows round of 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 36 (*Terminal, CLI e Agentes de IA* / *Terminal, CLI and AI Agents*) and lesson 20, item 5 of *Preparar e Jogar*. Automated: `e2e/terminal.spec.mjs`, `e2e/board-where.spec.mjs` (Chromium, WebKit), `test/errorKinds.test.mjs`, `test/terminal.test.mjs`, `app/src-tauri/src/tests_terminal.rs`.

1. Quit and open the app, turn **Terminal** on, open **Novo terminal**, and choose **Cancelar** on the system's dialog *Permitir um terminal nesta sessão?*: the tab says *O terminal não foi permitido nesta sessão.*, the status bar the same, with no path's sentence and no English; **Permitir** in the tab asks again, and **Permitir** on the dialog starts the shell in that tab. In English: *The terminal was not allowed in this session.* and **Allow**. Level: E (`terminal.spec.mjs`, the harness's `deny`), U (`test/errorKinds.test.mjs`: every refusal `terminal.rs` words has a string), A.
2. On Windows or Linux, select a word in the terminal and press **Ctrl+Shift+C**, then **Ctrl+V** at the prompt: the word is pasted, and the shell saw no `^C`. Without a selection, Ctrl+Shift+C goes to the shell as before. On the Mac nothing changes (⌘C). Level: E (`terminal.spec.mjs`, not on a Mac's agent), U (`test/terminal.test.mjs`), A (Windows, Linux).
3. Narrow the window until the status bar is short (both side bars open, about 780 px), and type `exit 3` in a terminal: the status bar shows *O terminal terminou (código 3).* whole, on more lines if needed; its buttons are never cut. Level: E (`terminal.spec.mjs`, `exit`), A.
4. On Windows with only Windows PowerShell 5.1 and Claude Code (or Gemini CLI) installed with npm: **Ferramentas de IA** › **Abrir Claude Code** types `claude.cmd` and the tool starts; typing `npx --version` by hand says scripts are disabled, and `npx.cmd --version` answers; the lesson's paragraph says so. Level: U (`a_tool_with_a_cmd_beside_its_ps1_starts_through_the_cmd`), A (Windows, `manual-checks.md`).
5. On a board with two scenes (*Cripta*, *Torre*), in Preparar and in Jogar: the bar starts with the scene's name as a chip with a ▾, like the where line's chip and **⋯**; no system list. Click it: a menu of the scenes with the one shown checked (✓); choose the other: the view goes there. By keyboard: Tab to the chip, **Enter** opens on the checked scene, ↓ and **Enter** choose, the focus back on the chip; **Esc** closes with nothing chosen. A screen reader names the chip *Cena: Torre*, a button with a menu, and each scene a choice, checked or not. On a phone the menu is a sheet at the foot, and the chip stays first in the bar. Level: E (`board-where.spec.mjs`), A.
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 36 and 20 say the new parts. Level: A.

## Fog mode, no hatch, Reset exploration, tools put the token view away (lesson 20, ADR 0121 item 10, decided 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), *Preparar e Jogar* items 5 and 6, *Névoa* items 1, 2 and 5, *Visão dos tokens* items 3–5 and 7, and *Jogo solo*. Automated: `e2e/board-fog-mode.spec.mjs`, `e2e/board-solo.spec.mjs`, `e2e/board-vision.spec.mjs`, `e2e/board-token-vision.spec.mjs` (Chromium, WebKit); `test/softMask.test.mjs`, `test/fogLook.test.mjs`.

1. In a copy of the test world, *Cripta dos Sussurros* with token vision and some fog painted: the bar has **Modo névoa** among the switches, and no **Explorar** nor **Visão dos jogadores**; the same icons in the same order in Preparar, in Jogar and at 390 × 844. Level: E.
2. Fog mode off, nothing selected: the whole map, no fog, no lines. Level: E.
3. Fog mode off, click Bia: no chip, no tip, nothing written (VoiceOver says *Visão de Bia*); the map stays readable with a light shade outside what she sees. Level: E, A (VoiceOver).
4. Fog mode on, nothing selected: the party's fog (at a table, all the players' together) translucent: in sight clear, explored a little dark, the rest darker; the map readable under all of it; a thin line along the line of sight. Level: E, A.
5. Fog mode on, click Bia: exactly what her player sees: covered opaque, explored dimmed, in sight clear; a monster out of her sight not drawn in Jogar. Esc or a click on the ground: back to step 4's view. Level: E.
6. Nowhere a diagonal hatch: the board, Jogar, the fog tool, a player's own window. Zoom in on the explored area: one even tint. Level: E, A.
7. Open **Névoa**: your strokes show as a light tint with an amber edge while you paint; **Concluir**: they go (fog mode off). Level: E.
8. With Bia picked, open **Régua** (or Paredes, Névoa, Grade, Teleporte): the token view goes, the tokens are not darkened or faded, and its tip never covers the tool's hint bar; **Esc** closes the tool. Level: E.
9. In a scene with vision, the bar's ⋯ shows **Recomeçar a exploração…** and no **Cobrir tudo**; it asks first; **Recomeçar**: everything covered again for the players but what the tokens see now, the ghosts gone. In a scene without vision, **Cobrir tudo** is there and covers. Level: E (at a table, `table_fog_reset`), A (solo, `board_solo_clear`).
10. A player at a server's table: her window unchanged, covered solid, no **Modo névoa**. Level: E.
11. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## The map at a high zoom, the token's face, one ring (lesson 20, ADR 0121 items 4 and 10, the triage of 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), *Preparar e Jogar* item 6. Automated: `e2e/board-map-view.spec.mjs` (the map's pixels against the camera at 300, 800 and 1800 % on the board and 300, 800 and 1600 % in Jogar), `e2e/board-token-ring.spec.mjs` (one ring; no text on the face; the plate at 50, 300 and 1800 %), `test/pictureCut.test.mjs`. The Mac app is the judge of the map: `~/.cache/verso-kit/zoom-check/zoom-check.sh`.

1. In a copy of *Mesa Teste Noite*, the *Cripta* board: zoom on the board to 300, 800, 1300, 1400, 1600 and 1800 % by a wall: the map's drawn wall stays under the wall line at each, the right room, sharp; `zoom-check.sh board` says PASS at each. Level: A (the Mac app).
2. **▶ Jogar** at about 280, 735 and 1585 %: the whole stage painted, the map under its walls; `zoom-check.sh here` after each zoom says PASS. Pan at 1600 %: no edge flashes empty. Level: A.
3. The *pantano* scene (grid 10): Ana and Bia at 50, 300 and 1800 % on the board and in Jogar: the portrait whole, no letter or figures over it; no plate under it (2026-11-24): Bia's name, switched on, on a strip inside her square, growing with the zoom; *PV 28/28* only in the HUD. Level: E, A.
4. Click Ana on the board and in Jogar: her one ring stays thin and neutral, and a square box round her cell in the theme's accent marks her selected (decided 2026-11-19); no white, amber or dashed ring, nothing drawn by the round buttons. Bia, hidden from the players: the eye-slash badge alone, her portrait not dimmed. A token under the game master's painted fog: no dashed ring, no *sob névoa* on its plate or in its buttons. Level: E.

## The gate's fixes: the ring while a token moves, the grid at 0, a copy made in Obsidian, the wheel's notch, a token of the wrong size, the HUD, Jogar at 3000 % (lesson 20, ADR 0121 items 2, 4, 8, 9 and 13, the gates of 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*): *Cenas e grade* item 3, *Tokens* items 1 and 4, *Preparar e Jogar* items 2, 4 and 6, *Copiar e colar uma cena* item 4. Automated: `e2e/board-token-ring-moving.spec.mjs` (the painted pixels round a token with a picture, selected, still, mid-drag, mid-glide of a key's step and of another viewer's move, on the board and in Jogar, grid 10 at 50, 300 and 1800 %, grid 64 at 50 and 300 %, Chromium and WebKit), `e2e/board-grid-opacity.spec.mjs` (the painted pixels across the grid's lines at 0, 35 and 100 %, board and Jogar; the slider's minimum), `test/gridInk.test.mjs`, `test/scene.test.mjs`, `crates/verso-core/tests/board_scene_copy.rs` and `crates/verso-server/src/tests_board_fog.rs` (the copies), `e2e/board-wheel-notch.spec.mjs`, `e2e/board-hud-neighbours.spec.mjs`, `e2e/board-token-free-size.spec.mjs`.

1. The *pantano* scene (grid 10), Ana selected, in Jogar at about 300 %: drag her and hold the pointer mid-way; press **D** and watch the glide; move her from another window. At every moment: her thin neutral ring and the square box round her cell in the theme's accent, about 2.5 px each; no round orange band round her (the maintainer's shots 32 and 33). The same on the board, and at 50 and 1800 %. Level: E, A.
2. Change the theme (a light one, then *Ardósia* dark): the box takes that theme's accent. Level: E, A.
3. The scene's **Grade…**: drag the opacity to 0: no line anywhere on the board, in Jogar or in the exported picture; at 35 % the lines are as faint as 35 % says, not lifted to a floor; at 100 % solid. The colour *Automática* still picks light over a dark map and dark over a light one. Level: E, A.
4. On a table's board with a scene painted before the mark (a copy of *Mesa Teste Noite* from 2026-11-18): in Obsidian, copy the scene's group and paste it into another board; cut it and paste it back; copy a scene with no map beside its original. As a player, open each: the copy covered whole, none of its cards, tokens or map. As the game master, paint the copy (**Revelar tudo**) and the player sees it. A scene whose map card was deleted is covered for the players until **Alinhar** again. Level: E (the server's suite), A (Obsidian).
5. A scene with Watabou's two pictures, copied in Obsidian in the same board and into another: a player never gets the game master's picture (the secret rooms) by the copy's map card. Level: E, A.
6. With a mouse's notched wheel, one slow notch in Jogar and on the board with a tool on: the zoom moves about 10 %; two fingers on a trackpad pan. Level: E, A (a real mouse).
7. A token of the wrong size (its box not cells × cell: made before, or a grid changed later): move it by keys and by a drag, as the game master and as its player: it moves and takes its size in cells; **⌘Z** brings back its square and its old size. Level: E, A.
8. At 50 %, select a token beside another: the HUD's round buttons never cover the neighbour. Level: E.
9. Jogar zooms to 3000 % (the board's own limit); the map stays under its walls. Level: E, A.

## The grid aligner, stretched and turned grids, the map that moves with its scene (lesson 20, ADR 0121 item 2, decisions A1–A13 of 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*): *Cenas e grade* items 2 and 3, *Mover e redimensionar o mapa*, *Tokens* item 4; lesson 26's annotations (*Grade* › *Mais da cena…*). Automated: `e2e/board-grid-align.spec.mjs` (the PAINTED pixels in Chromium, WebKit, a phone's and a tablet's size: the aligning ink on the map's lines, the map not dimmed, a nudge and Esc writing nothing, Pronto one write and one ⌘Z, a map resized by its handle with its grid's red lines still on the map's, the strip's order and size on every screen), `test/gridAlign.test.mjs`, `test/gridFrame.test.mjs`, `test/gridDetect.test.mjs`, `test/sceneFollow.test.mjs`; the server's `tests_board_fog_tiles` and `tests_board_vision` canaries.

1. Drop a gridded map whose name says its cell (`Cripta 70px.png`, or one exported from Dungeondraft at 256) and **Fazer uma cena**: a narrow panel opens at the right (2026-12-22: it was a strip across the top), no dialog, the map at full opacity, the grid drawn over it in a black-and-white dash. The status says the guess and why (*Pelo nome do arquivo (70px) e conferido na imagem…*) and *N/M linhas*. Zoom in on a far corner: the dashes lie on the map's lines. Level: U, E.
2. A map with no grid drawn, or named `… gridless …`: the strip opens on **Sem grade** and says to measure; the size's chips (*70 px*, *140 px*) apply a cell with one tap, never by themselves. Level: E.
3. Drag the map anywhere: the grid moves (Space, the middle button or two fingers move the view); a ×4 loupe follows the pointer. Arrows move 1 px (Shift 10, Alt 0.1), + and − the cell 0.1 (Shift 1), [ and ] turn it; the cell grows about the last point you let go. **Medir N casas**: two crossings far apart, the columns × rows fields, **Aplicar**. **Cantos**: four corners enlarged (not shown until asked). Level: E, A.
4. **Esticar** (width and height apart): set the height apart; a token dropped in the scene takes a box of its cells' width and height; the ruler counts cells along the grid. Turn the grid 2°: lines, numbers, snapping, walls' snap and fog follow it. Level: E.
5. While the strip is open a second window (a player's) sees no change; **Pronto**: one write, the player sees the new grid; **⌘Z** once takes the whole session back. **Esc** leaves the file as it was (Obsidian's *Cripta.canvas* unchanged). Level: E, S.
6. **Aparência** in the strip: width, colour and opacity seen over the map; opacity 0 draws nothing after Pronto. **Mais da cena…** opens the dialog (units, diagonals, numbers, snapping, vision, annotations), which no longer aligns. Level: E.
7. Settings › Board › **Detectar a grade dos mapas**: *Só quando eu pedir* — Fazer uma cena reads the name only, **Detectar** runs the analysis; on a phone this is the default. Level: E.
8. At 390 × 844 (a phone): the strip is a sheet at the bottom of at most a third of the height, the map's middle above it, every button a 44 px target, the same order as on a computer; a finger on the ◯ and ◇ handles moves and sizes the grid, elsewhere it moves the view. On a tablet (820 × 1180) it is the panel at the right. Level: E, A (a real phone).
9. In Preparar select the map's picture and pull its corner's handle to make it half as big again: the grid stays on the map's lines (no *A grade precisa ser alinhada de novo*), tokens keep their size in cells and their cell, walls, doors, teleport points, fog strokes, pins, cards and drawings follow, the scene's frame grows to hold the map; one **⌘Z** puts all back. A locked map: right-click › **Mover ou redimensionar o mapa**, then the same. Level: U, E.
10. On a server's table, a player watching a fogged scene while the game master drags its map: the player's map shows no uncovered tile at any moment of the drag; after it, the painted fog is where it was on the map; what she had explored by vision in that scene is forgotten (and kept through the upgrade for scenes not resized). Level: S, A.
11. The strip redesigned (2026-11-26): three groups with titles, **Alinhar**, **Escala**, **Aparência**, and *Mais da cena…*, *Cancelar*, *Pronto* at the foot. On a scene that already lies on its map (an imported Watabou or Universal VTT map, or one aligned before), *Grade…* opens **Alinhar folded** to one line (*Quadrada, célula de 70 px, giro 0°*): no handles, a drag on the map moves the view and leaves the grid; a tap on **Alinhar** opens the tools. **Escala**: type *3* in *Cada célula vale*, *m*, *Diagonais* *Distância real*; **Pronto**, then *Mais da cena…* shows 3. No unexplained number anywhere (the count reads *A grade passa em N de M linhas do mapa*). At 390 × 844 and 320 wide, light and dark: the sheet stays under a third of the height, nothing past the edge, *Pronto* always in view. Level: E (`e2e/board-grid-align.spec.mjs`, `@layout`); A (look at it in the Mac app and the phone).

## Tokens small on the screen, the wheel on the board, Esc and the held token (lesson 20, ADR 0121 item 4, the gate of 2026-11-19 (d))

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*): *Tokens* item 4 and *Jogar* items 5 and 6. Automated: `e2e/board-token-small.spec.mjs`, `e2e/board-token-handles.spec.mjs`, `e2e/board-token-escape.spec.mjs`, `e2e/board-token-held.spec.mjs`, `e2e/board-hud-neighbours.spec.mjs`, `e2e/board-wheel-notch.spec.mjs` (the PAINTED pixels in Chromium and WebKit), `test/tokenHud.test.mjs`, `test/tokenFit.test.mjs`.

1. On a scene of grid 10 (the pantano), zoom the board to 50 %: each token still shows its portrait, with a 1 px ring; select one: its accent square lies just outside its square, the portrait inside. The same in Jogar. Level: E, A.
2. Zoom the same scene to 300 % and 1800 % on the board: the token's face is its square, the selected square round it, the ring inside; drag it: the portrait stays sharp. Level: E, A.
3. On the board, with no table tool open: a notch of a mouse's wheel zooms about 10 % about the pointer; a trackpad's two fingers pan; a pinch zooms. On a board with no scene the wheel pans, as before. Level: E, A (a real mouse).
4. Select two tokens: only their accent squares, no square handles nor round rotate handle. Level: E.
5. Select a token, press **Esc**: let go, on the board and in Jogar; in Jogar also after a click on the window's tab strip. Level: E.
6. Drag a token across a wall and hold it: the token is drawn over the wall's line and the sight's shade, on the board and in Jogar. Level: E.
7. Set the Cripta's cell to 32 with tokens still 64: drag one on the board and let go: it lands in the 32 square under the pointer; **⌘Z** brings it back. Level: E.
8. The Cripta at 50 % in Jogar, Bia selected, Ana 2 two squares right: no round button lies over another; with tokens on every side, the buttons stay round Bia over a neighbour, never a strip at the foot. No part of the HUD covers Bia; her name is in its pill (no plate since 2026-11-24). Level: E.

## The mode rail, Tokens mode and the ping (lesson 20, ADR 0124 R1, R2 and the ping, 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20 (*Board e Relações* / *Board and Relations*), *O trilho de modos (prévia)* / *The mode rail (preview)* and *Ping e Trazer todos aqui*. Automated: `e2e/board-rail.spec.mjs` (Chromium, WebKit; the phone's bar at 390 × 844), `e2e-server/board-rail.spec.mjs` (a real table), `test/rail.test.mjs`, the server's `presence.rs` and `tests_board_bring.rs`.

1. In a copy of the test world, open a board with a scene; the scene bar's **⋯** → **Trilho de modos (prévia)**: the rail on the right, Tokens pressed; the bar above has no ▶ Jogar and no tools, **Desfazer** is there, and **⋯** holds *Grade…*, *Abrir Jogar* and the switch. *Grade…* opens the grid aligner's strip (no dialog): the rail and its sub-rail step aside while it is open, its keys (+ − [ ], the arrows, the letters) move the grid and never change the mode; **Pronto** or **Esc** gives the rail back — **Cancelar** too, and in the Mac app as well, never a board left without its rail until another tab is shown (the real-app retest of 2026-11-22, N3: `e2e/board-grid-align.spec.mjs`, the rail hidden while aligning); *Mais da cena…* opens the scene's settings. Level: E; A (the Mac app).
2. Click the map, then **P**, **M**, **N**, **G**, **J**, **X**, **Alt+T**: each mode pressed in turn; Paredes, Medir, Névoa and Teleporte show their tools in a second narrow rail of icons, flush against the rail's left side (*the sub-rail*), with no **Concluir**; Notas has its own (R8, below), Som none; **Esc** never changes the mode; in Desenho Excalidraw's toolbar is back and **T** is Excalidraw's. A shape selected in Desenho shows its properties panel (Opacidade, Camadas, Ações); **Tokens** chosen, the panel is gone at once, no Esc needed (the real-app retest of 2026-11-22; E: `e2e/board-rail.spec.mjs`). Level: E.
3. Tab to the rail: one stop; ↑ ↓ Home End move, Enter chooses; VoiceOver says *Modos da mesa*, the buttons' names and *Modo Paredes* on a change. Level: E, A (VoiceOver).
4. Tokens mode: click Ana (the square box, no buttons), right-click her (the round buttons), drag her two squares: the dashed ghost on the squares, the path and *3 m*, then the move; drag the floor: the map pans; **Delete**: nothing goes. A drag through a wall is stopped (Alt passes). Level: E.
5. Hold the mouse still on the map: a ring and *Você* for about two seconds; **K** over another spot: the same. Level: E.
6. At a server's table, the player's window with the switch on: she lands on the board in Tokens, drags her token, sees the game master's ping in her scene and none in a scene she does not see; **Trazer todos aqui**: *O mestre está trazendo todos para cá* with **Não** and the seconds; Não keeps her view, no answer moves it; the player window follows with no question. Level: E (deploy the server first).
7. At 390 × 844: the rail is a bar at the bottom in the same order, 44 px buttons; Paredes' tools are a row of icons just above it, the line of what to do now above the row. Level: E.
8. The switch off again: the old bar with ▶ Jogar and its tools, as before. Level: E.
9. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 has the new section. Level: A.

## The sub-rail: a mode's tools beside the rail (lesson 20, ADR 0124 item 4, 2026-11-19)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, item 3. The maintainer: "os botões que abrem a partir do primeiro trilho deveriam abrir um novo trilho logo ao lado, coladinho do primeiro, e não uma janela gigante ocupando espaço". Automated: `e2e/board-rail.spec.mjs` (the sub-rail tests, in chromium, webkit, phone-webkit and tablet-webkit; shots `sub-<project>-<mode>.png` with `SHOTS`).

1. With the rail on, choose **Paredes**: left of the rail, touching it and level with its top, a column of icons about 37 px wide (47 px on a touch screen): starting with *Desenhar*, then *Meia parede · Porta · Selecionar · Abrir e fechar* and, at a table, **⋯** — no head repeating the mode's icon above them (removed 2026-11-22). No words beside the icons; resting the mouse on one shows its name, and on the **Paredes** button its tip says *32 paredes, 5 portas*. Level: E.
2. **Névoa**: *Cobrir · Revelar*, the four shapes, **⋯**. Choose **Pincel**: a dot appears under it; click it: the *Tamanho do pincel* slider opens left of the column, ← → change it, the dot grows; **Esc** closes it and the focus is back on the dot. **⋯** opens its menu beside it. Paint a rectangle: the count in the head's tip and the line at the foot change. Level: E.
3. **Teleporte**: *Só ida* and *Visível aos jogadores* as switches (framed when on); **Medir**: *Tirar o último ponto* and *Limpar*, dimmed until something is measured. **Tokens** (game master): **＋** (*Adicionar token*) and *Mover livre*; a player's Tokens has no sub-rail. Level: E.
4. Keyboard: Tab to the rail, **→**: the focus is on the sub-rail's chosen tool; ↑ ↓ Home End move, Enter chooses (VoiceOver says the tool, *Mover livre: ligado* for a switch); **←** goes back to the rail. Level: E, A (VoiceOver).
5. A note's card under the sub-rail (the demo board's *Pista* beside the map): clicking the tool over it chooses the tool, never opens the note. Level: E.
6. At 390 × 844 (and on the phone): the tools are a row of icons just above the bar of modes, in the same order, the line of what to do now above them; the brush's size and **⋯** open above their icon, whole on the screen. Level: E, A.
7. On a tablet (820 × 1180): the sub-rail stands beside the rail, under the board's top-right tools (also while a token is selected and they take two rows). Level: E.

## Pausar in solo play and Space as Pausar (lessons 20 and 26, the maintainer's answer B2 and ADR 0124 item 8, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, items 2 and 8; lesson 26 (*Rodando uma Mesa* / *Running a Table*), *Pausar a cena* / *Pausing the scene*. Automated: `e2e/board-rail-pause.spec.mjs` (chromium, webkit, phone-webkit, tablet-webkit; shots `pause-*.png` with `SHOTS`), `test/rail.test.mjs` (Space's modes, the solo pause's storage and words).

1. In a copy of the test world opened as a folder of this computer (no table), open a board with a scene, the rail on: the bar above has **Pausar a cena**; click it: pressed, and *Cena pausada: <cena>* stands at the board's top, under its tools; a screen reader hears *A cena <cena> foi pausada.* No word names a game master. Level: E.
2. Close the board and open it again (or quit and reopen the app): still paused. The board's `.canvas` is unchanged (`git diff` in the copy shows nothing). Level: E.
3. Open a second window of the app on the same folder and board: it shows the pause; let the scene go on in one: the other's note goes. Level: A (two windows).
4. With a teleport point (shown) into the paused scene, move a token onto it: it stays, and *<cena> está pausada.* is said. Level: E.
5. Tokens mode, the focus on the board: **Espaço** tapped pauses the scene in view, again lets it go on; held while the map is dragged it only pans; in Medir, Paredes or Névoa it pauses nothing (the tool's key). Level: E.
6. At 390 × 844 and on a tablet: the note lies at the top, inside the board, over neither the rail's bar, the tools' row, the line at the foot nor the bar above; in Desenho it stays under Excalidraw's toolbar. Level: E.

## The rail's top bar: the scene chip and its menu (lesson 20, ADR 0124 step R3, items 5 and 10, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, item 8. Automated: `e2e/board-rail-top.spec.mjs` (chromium, webkit, phone-webkit, phone-chromium, tablet-webkit; shots `top-*.png` with `SHOTS`); the grid aligner from the chip in `e2e/board-rail.spec.mjs`.

1. A board with two scenes, the rail on, at a table: the bar above reads, left to right, the chip *Cripta*, *Nesta cena: …*, the switches (Modo névoa, paredes, Pausar), then Desfazer · Trazer todos aqui · Janela do jogador · ⋯; no ruler, walls, fog or *Chamar todos* in it. Level: E.
2. The chip's menu: *Cripta* checked, *Torre*; then *Trazer todos para cá*, *Pausar esta cena*, *Grade…*, *Ajustes da cena…*. Choose *Torre*: the board glides there and the chip says *Torre*; the where line is now of the Torre. Level: E.
3. *Pausar esta cena*: the bar's Pausar pressed, the note at the top names the Torre; again: it goes on. *Ajustes da cena…* opens the scene's dialog; *Grade…* the aligner's strip (Esc closes it). ⋯ holds *Abrir Jogar* and the rail's switch, no *Grade…*. Level: E.
4. A board with one scene: the chip is there, its menu with the one scene and the acts. Level: E.
5. As a player: the chip (her scenes only, no acts), Desfazer, ⋯. Level: E.
6. The board's outline (its button at the top right): the scenes read *Ir para Torre*; a click glides the board, Jogar does not open. Level: E.
7. At 390 × 844 and on a tablet (820 × 1180): the bar is one row; the chip's menu (a sheet on a phone) and ⋯ lie whole on the screen, over the rail's bar and the board's top tools, each item tappable. Level: E.

## Jogar's pieces on the board (lesson 20, ADR 0124 step R4, item 6, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, item 7, and *Ping e Trazer todos aqui*. Automated: `e2e/board-rail-play.spec.mjs` (chromium, webkit; the notes' stack at every size; shots `play-*.png`), `e2e-server/board-rail.spec.mjs` (Juntar at a real table: a player on another board asked, then landed where he called her; a call to the secret scene keeps her; her chip without the secret scene), `test/rail.test.mjs` (H and C, their collisions).

1. At a table, as a player with the rail on, open a board where she has a token: the board (not Jogar) with the camera on her token, 36–96 px across; the first time, the help line (*Arraste o seu token… H… C…*); **Entendi** puts it away for good. Level: E.
2. Her rail ends, after a divider, with **Meu token**; pan far away, press **H** (or click it): the board glides to her token, at least 44 px across. Without a token of hers on the board, no Meu token. Level: E.
3. **C** with nothing selected: her token's sheet opens beside; a token selected: its sheet. As the game master with nothing selected: *Nenhum token selecionado…*. Level: E.
4. A board where her only token is in another scene, looking at the first: *Você não tem token nesta cena…* at the top with *Ir ao seu token em Torre*; the button glides there and the line goes. Level: E.
5. Two windows at a server's table (deploy nothing new: R4 changes no server): the player on another board; the game master's **Trazer todos aqui**: she sees *O mestre está chamando você para uma cena* with **Não** and the seconds; Não keeps her there; again with no answer, the scene's board opens, not Jogar, centred on the place he called her to (his view or his selection), not on her token (the maintainer, 2026-11-20). His view on a scene she is not served: she is sent nothing and stays, and his status line says *Ana não vê esta cena: mostre a cena aos jogadores primeiro* (2026-12-06: the call told her the scene's id and place). A player on the same board gets *O mestre está trazendo todos para cá*, as before. Level: E.
   - **Esc** or **N** while that question is up answers **Não** as the button does, and the status line says so (2026-11-21). Level: U (`test/rail.test.mjs`); E: `e2e/board-rail-play.spec.mjs`.
6. At 390 × 844 and on a tablet: the pause, her lines and a question stand in one stack at the board's top, inside it, over neither the rail, its tools, the foot's line nor the bar above. Level: E.

## Notas mode's tools (lesson 20, ADR 0124 step R8, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, item 6. Automated: `e2e/board-rail-notes.spec.mjs` (chromium, webkit, phone and tablet sizes; shots `notes-*.png`).

1. With the rail on, **J** (Notas): the second rail holds *Alfinete · Nova nota aqui · Cartão · Esconder* and, at a server's table, *Revelar…*; Esconder and Revelar… are dimmed with nothing selected (their tip says what to select). Level: E.
2. The view's middle on a scene's map: **Cartão**, pick *Pista*: its card at the middle, no *Token, cartão ou alfinete?* question. **Alfinete**, pick a note: pinned on the map there. **Nova nota aqui**, name *Altar*: `Altar.md` made beside the board and pinned there (no map there: its card). Level: E.
3. Click a pin at the right of the map: its note opens beside, the board still there with the pin selected and in sight; click another: its note takes the first one's place, with no third pane. Click a note's card: it is selected (Excalidraw's frame) and its note opens beside; **Esconder**: pressed, the card is secret (its badge), the file's `verso.secret` true; again: back. Level: E. A tool used over a pin is the tool's (2026-12-22): fog dragged from over a pin's name covers its cells and the pin stays; a button over a pin is the button; with the hand tool a click opens the pin and a drag moves the board. Level: E (`board-pin-press.spec.mjs`).
4. A secret pin selected at a server's table: **Revelar…** opens the reveal menu (the whole table or chosen players), as the maps tools' did. Level: E (deploy nothing new).
5. As a player who may draw: Notas has **Cartão** only. Level: E.
6. At 390 × 844: the tools are a row above the bottom bar, each tappable, over nothing. Level: E.

## The rail on a phone, and the QA round's fixes (lesson 20, ADR 0124 step R5, items 5, 9 and 10, 2026-11-20)

*Since 2026-11-20 (ADR 0124 R7) Jogar, Preparar, Ver o board and the rail's preview switch are gone: a step below that opens them is done on the board, the same act in Tokens mode with the bar in the tab's header row; a step that checks only Jogar's own screen, or the rail switched off, no longer applies (see "Jogar removed, the player window on the board, one header line").*

Lesson 20, *O trilho de modos (prévia)* / *The mode rail (preview)*, items 8 and 9, and *Ping e Trazer todos aqui*. Automated: `e2e/board-rail-phone.spec.mjs` (320, 360, 390, 412 and 430 px, light and dark, on the painted pixels; shots `phone-*.png`), `e2e/board-rail.spec.mjs` (the foot's line from 860 to 1500 px), `e2e/board-rail-top.spec.mjs` (the switch from another window, scenes named alike), `e2e/board-rail-pause.spec.mjs` (a player's pause note), `e2e/board-rail-seat.spec.mjs` (a synced table's game master), `e2e/board-fog-mode.spec.mjs` (the rail-off bar's order), `e2e/board-where.spec.mjs` (Jogar's chip), `test/rail.test.mjs`, `test/where.test.mjs`, `test/play.test.mjs`.

1. At 390 × 844 as the game master of a live table, the rail on: the bottom bar holds Tokens · Desenho · Medir · Paredes · Névoa · Notas · Teleporte and **⋯**, every button whole on the screen; **⋯** lists *Som*, then after a line *Trazer todos aqui*. At 320 px: five modes and ⋯; at 430 px: eight and ⋯ (with Trazer todos aqui). A player: Tokens · Desenho · Medir · Notas · Meu token, no ⋯. Level: E.
2. On the phone, Tokens: the foot's line reads *Toque seleciona · toque de novo: botões do token…*, with no right button and no (K). Paredes: its tools a row just above the bar. Desenho: Excalidraw's own toolbar just above the bar, whole. Light and dark. Level: E.
3. With the rail off, the bar's switches read Modo névoa · paredes · Pausar. Level: E.
4. Three scenes named *Cripta*: the chip's menu lists *Cripta (1)*, *Cripta (2)*, *Cripta (3)* from the top of the board down. A player served two of them sees only her two (numbered among themselves). Level: E.
5. Two windows of the app on one folder: turning *Trilho de modos (prévia)* in one shows or hides the rail in the other at once. Level: E.
6. A desktop window 1180 px wide, the rail on: the line at the foot stands clear of the zoom and undo buttons (it wraps if it must). Level: E.
7. Jogar (rail off), a board with two scenes: choosing the other scene in the chip shows it whole. Level: E.
8. A table folder synced to the Mac (Sincronizar) by its owner, opened before the link comes up: once *Sincronizada*, the bar has **Pausar**, **Janela do jogador** and the where line; Pausar pauses for the players (the server's), not only this computer. Level: A (needs a server; see manual checks).


## Jogar removed, the player window on the board, one header line (lessons 20 and 26, ADR 0124 steps R6 and R7, the maintainer's one header line of 2026-11-20)

Lesson 20, *O trilho de modos* / *The mode rail* (merged from *Preparar e Jogar* and *O trilho de modos (prévia)*; items 12 and 13), and lesson 26, *Rodando uma Mesa* / *Running a Table*. Earlier sections' steps that open **Jogar** (▶ Jogar, Preparar, *Ver o board*, Jogar's bar, *Trilho de modos (prévia)*) are done on the board now: the same act in Tokens mode, the bar in the tab's header row; the steps with the rail off (step 3, 5 and 7 above) are gone. Automated: `e2e/board-play.spec.mjs`, `e2e/board-play-alone.spec.mjs`, `e2e/board-play-window.spec.mjs` and `e2e-server/board-play-window.spec.mjs` (the TV, against a real server, with its canaries), `e2e/board-token-guard.spec.mjs` (Jogar's guard and a player's canary, from ~~`board-play-mode`~~ (deleted with Jogar)), `e2e/board-hud-crowd.spec.mjs` (from ~~`board-play-crowd`~~ (deleted with Jogar)), `e2e/board-head-line.spec.mjs` (1440, 1180 and 900 px, tablet, 390 × 844, light and dark, a split; shots `head-*.png` with `SHOTS`), `e2e/board-vtt-shots.spec.mjs` (with `SHOTS`).

1. A board with a scene, as the game master and as a table's player: no ▶ Jogar, Preparar or *Ver o board* anywhere; the rail is there with no switch in ⋯; she lands in Tokens with the camera on her token. Level: E.
2. **Janela do jogador** for a player: a window showing the board itself as she is served it — no rail, no bar, no way back; its corner names her and holds full screen (also **F**); it opens on the scene it was opened for. **Trazer todos aqui** moves it at once with no question. Nothing of a wall, a door, a hidden token or card is in its page. Level: E (A on a second screen: manual checks). Full screen on, or the window dragged larger: the scene fits it again, whole and in the middle; after a bring, the place brought to stays in the middle. With two boards open in tabs, the button of the one in front opens the players' menu under itself. Level: E (`e2e/board-play-window.spec.mjs`, `e2e/board-lens.spec.mjs`).
3. A desktop window at 1440, 1180 and 900 px, a board with a scene: one row above the board — the path, the scene chip, the where line, the switches, Desfazer · Trazer todos aqui · Janela do jogador · ⋯, then Board | Texto and who is here. Narrower, the path fades first, then the icons go behind ⋯ in the same order; nothing is cut or covered; the chip's menu and ⋯ open over the board. Light and dark. Level: E.
4. The same in a split (the board beside a note): the board's row whole in its half; the note's row has no bar. Level: E.
5. A board with no scene: its row as before (the path, Board | Texto). **Texto**: no bar in the row; **Board** brings it back. Level: E.
6. A tablet (820 × 1180) and a phone (390 × 844): the tablet has the one row; the phone keeps the bar docked above the board, its row hidden as before. Level: E.
## Area templates, *Área* (lesson 20, ADR 0121 item 3's amendment, ADR 0124 Medir, 2026-11-20)

Lesson 20, *Gabaritos de área* / *Area templates*. The maintainer's ten answers of 2026-11-19 (ADR 0121 item 3). Automated: `e2e/board-area.spec.mjs` (desktop and 390 × 844, light and dark: painted pixels over the fog, a cone's aim, chosen, resized, deleted, ⌘Z, the settings; shots `area-*.png` with `SHOTS`), `e2e-server/board-areas.spec.mjs` (players at a real table), `test/area.test.mjs`, `test/sceneCopy.test.mjs`, the core's `board_area` and the server's `board_annotate_tests` and `tests_board_areas`.

1. On a scene with a grid, choose **Medir**: the sub-rail begins with **Régua · Área**. Choose **Área**: *Redonda · Quadrada · Cone · Linha*, *Ajustes da área* (the gear) and *Apagar a área* (dimmed). Level: E.
2. Press near a grid intersection: a round area of 20 ft (at 5 ft a cell) is drawn there, a light orange fill with a dashed outline and a dot at the origin, framed in the accent, *20 ft* beside it. It is drawn **over the fog** where the scene is covered. Level: E.
3. Choose **Cone**, press and drag to the east: the cone aims as you drag (eight directions; with Alt, any); let go: one write. A tap places the next one aimed as the last. Level: E; A (Alt's free angle).
4. Rest the pointer on an origin: *Área do mestre*, or *Área de Ana* for one Ana placed. Level: E.
5. Press your area's origin: framed. Drag it: it moves, its origin snapped again on release. Arrows step it a cell, **R** turns it, **+** and **−** resize it, **Delete** deletes it, **⌘Z** brings it back, **Esc** lets go (the mode stays). Level: E (+, Delete, ⌘Z); H (R, arrows, a drag).
6. *Ajustes da área*: the origin (*Cruzamento da grade · Centro da casa · Um token*), the size in the scene's units (− and +), a line's width, a cone's opening (53° / 90°), five colours, *Apagar todas as áreas* (yours, for a player). With *Um token*, press a token: a circle is centred on it, a cone leaves from its edge. Level: E (centre, size); H (token, width, opening, colour).
7. A hex grid and a scene *Sem grade*: on hex the origin goes to the nearest corner and the aim to twelve directions; with no grid, the origin is the point pressed. A stretched or turned grid stretches and turns the area with its cells. Level: H.
8. At a table (UniVerso), as a player who only sees the board: Medir · Área places areas in your name, in a scene whose *Jogadores podem anotar aqui* is off, into the fog too. Another player's area: moving it is refused, *Só quem pôs esta área, ou o mestre, a muda.*; the game master changes any. With the scene paused: *O mestre pausou a cena: nada se move agora.* An area the game master put in a scene a player is not served never reaches her. Level: E (`board-areas`).
9. (The rail is always on, R7: Medir's sub-rail is the only place of *Régua · Área*; the old bar's ruler went with Jogar.) Level: E.
10. Copy the scene (⌘D, or ⌘C/⌘V): its areas come with the copy; an area copied alone is refused. Move or resize the scene's map: its areas follow, their size in cells. Level: H.
11. At 390 × 844: Medir in the bottom bar, the area's tools a row above it; a tap places an area, a tap on its origin chooses it, *Apagar a área* in the row deletes it. Level: E; A (the maintainer's phone).

## A drawn frame made a scene, with fog and vision (lesson 20, ADR 0121, 2026-11-20)

Lesson 20 (*Board e Relações* / *Board and Relations*), *Névoa* / *Fog*: the opening paragraph and the new point *O desenho de um quadro* / *A frame's drawing*; *Visão dos tokens* / *Token vision*, point 1; the tour's table stop. Automated: `e2e/board-drawn-scene.spec.mjs` (desktop and 390 × 844), `e2e/board-fog.spec.mjs` ("a scene with no map picture is offered fog"), `e2e-server/board-drawn-scene.spec.mjs` (the leak, against a real server), `test/drawnMap.test.mjs`, the core's `scene_drawing_tests.rs`, the server's `tests_board_drawn_scene.rs`.

1. Draw a frame with the frame tool, draw walls and a room inside it (no picture), select the frame and **Fazer uma cena**: the status says *o desenho dentro dela é o mapa*; the file's group gains `verso.scene.drawn: true` and no `map`. **Névoa** is on the rail; its ⋯ offers no *Figura dos jogadores…*. Level: U, E.
2. An older scene with no picture (made before this version): the fog's first stroke writes the mark with the fog's own (`fogged`, `drawn`), one write. Level: E.
3. At a table of a server, as the game master: cover the right half. Verso says *Preparando o mapa de …: n de N peças* and then that it is ready. Change a wall inside the frame and let go: a moment later it prepares again. Level: S, A.
4. As a player (another browser): the drawing shows only as tiles beneath her token — the lit half drawn, the covered half not —, on the board, on the desktop and at 390 × 844; the board holds no stroke of the drawing (`__VERSO_TEST__.board.getSceneElements()`), not even the lit room's, nor does the file she reads or syncs; the scene's `drawn` and `map` are not in it. A shape the game master hid (the struck eye) never shows in the tiles. While the game master's edit is not yet cut, the changed part shows covered, never as it was. The board never says *Esta cena não tem imagem de mapa*. Level: S, A.
5. Dark theme, as the player: the tiles' strokes read light on the dark board, as the drawing reads to the game master. Level: E.
6. Her annotation in the lit half is taken and shown to her and to the others; one reaching into the covered half is refused as outside her sight. Level: S, A.
6a. The game master's token view of it (decided 2026-11-21): a hidden shape inside the frame, **Modo névoa** on, his player's token picked: the scene shows the drawing as her tiles do — the room, never the hidden shape (he still sees it with fog mode off) — on the board's ground, in the dark theme light strokes as hers; the mask of her sight over it; an edit inside the frame shows in the view once the drawing has been still a moment. Level: E (`e2e/board-drawn-scene.spec.mjs`, the token view); A.
7. Open the board in Obsidian: the frame is a plain group, nothing rewritten. Level: A.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.

## Teleport to another board (lesson 20, ADR 0121 item 21, the maintainer's "ambos!" of 2026-11-19)

1. Two boards in one folder: *Cripta* (cells of 70) and *Torre* (cells of 210), each with a scene; a teleport point in the Torre's scene. In the Cripta choose **Teleporte**, put a point, pick it, **Outro board…**: the picker lists the folder's other boards, then the chosen board's scenes, then that scene's points (*Ponto 1 de 1*); a scene with none says so. **Ligar**: the bar says *Agora leva a Torre, só ida.*, the point is named *⇒ Torre* on the board, and the Torre's file is unchanged. Level: U (`test/teleportFar.test.mjs`), H (`e2e/board-teleport-far.spec.mjs`).
2. Solo (a folder of this computer), in Tokens mode: a token that steps onto the point leaves the Cripta and the Torre opens on its scene with the token in the middle of the screen, three times bigger (one cell of 210); the Torre's file holds the card at 210 × 210, the Cripta's no longer does; Obsidian opens both. At the desktop and at 390 × 844. Level: H (painted pixels), A.
2a. Rename the Torre in Verso (*Torre alta*), then move it into a folder, then rename that folder (decided 2026-11-21): each time the rename's list of rewrites names the Cripta, and after it the Cripta's point leads to the Torre at its new path (*⇒ Torre alta*), a token stepping on it still lands there; nothing else of the Cripta changed (its other bytes kept), and opening it rewrote nothing. Renaming the Torre while it is open, at a UniVerso table: its tab follows the new name and the status line never flashes *Erro: Arquivo não encontrado* (the real-app retest of 2026-11-22; E: `e2e/board-rename.spec.mjs`). Level: U (`crates/verso-core/tests/board.rs`: `a_teleport_point_follows_its_far_board_renamed_or_moved`, `a_teleport_point_to_another_board_is_left_alone_by_other_moves`); A (lesson 20 changed: import the wiki again in `versomd-site`).
3. Delete the Torre (or rename it outside Verso), open **Teleporte** in the Cripta: *1 ponto leva a um board ou ponto que não existe mais…*, the point named *⇒ Torre ?*; a token stepping on it stands there. Level: U, A.
4. At a UniVerso table, a player who sees both boards steps onto a shown point to the Torre: her window opens the Torre centred on her token, at its cells there; the game master's Cripta no longer holds it; the Torre's file does. Level: S (`board_far_tests.rs`), E (`e2e-server/board-teleport-far.spec.mjs`).
5. The game master pauses the Torre's scene: her step onto the shown point is refused with *Topo está pausada pelo mestre.* and the token stays. A hidden point to a board she is not shown is a plain step onto its square; no byte of that board (its name, scenes, points) reaches her window. Level: S (leak canaries), E.
6. The game master's own judged move across boards (in Tokens mode on the board): the Torre gets the token, the Cripta lets it go, and the player who moves that token is called to the Torre (her window and her TV follow). Level: A.
7. Crash safety: a token on both boards after a crash halfway loses the copy it left at the next far teleport of the folder; one on neither is given to the far board again from the server's row (schema 34). Level: S.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 says the new part. Level: A.


## Dynamic lighting (lesson 20, ADR 0121 item 11, T13, 2026-11-20)

1. A board with a scene with **Visão dos tokens**, a token of the party. Choose **Iluminação** (the sun, after Teleporte): its column holds **Dia · Penumbra · Escuro**, *Dia* pressed; the line at the foot says the scene is lit and lights matter only in the dark. Level: H; E: `e2e/board-lighting.spec.mjs`.
2. Click in the scene: a light at the cell's centre, a torch (20 ft bright, 40 ft dim on a 5-foot grid), drawn as an amber disc with a sun and its two radii (bright filled, dim dashed); the file's `verso.scene.lights` holds `{id: "lt-…", x, y, bright, dim}`. In its menu set **Luz forte** 5 and **Penumbra** 10: the radii shrink, and the status line says *Luz: luz forte até 5 ft, penumbra até 10 ft* at once (the real-app retest of 2026-11-22); a colour tints them; **Remover** takes it away (the key goes with the last). Drag a light: it is written once, on release. One undo takes back each change. Level: U (`test/lights.test.mjs`), H; E: `board-lighting.spec.mjs` (painted pixels, desktop and 390 × 844, light and dark).
3. **Modo névoa** on, **Escuro**: the party's fog covers what its sight holds unlit (what it saw by day stays explored, dimmed); the lit floor round the light stays clear. **Dia** again: all in sight is clear. Level: H; E: `board-lighting.spec.mjs`; A.
4. A token's dialog: **Luz que carrega** (bright, dim) and, in its **Visão** section, **Visão no escuro**; the file's token holds `light` and `vision.darkvision`, an old range and who sees through it kept. In the dark the token's torch lights round it wherever it goes; its darkvision shows the dark near it only. Level: U (`test/lights.test.mjs`, `tests_board_light.rs`), H.
5. Walls: a **Movimento e luz** wall stops a move and a light but not sight (a token sees through it what another light lights beyond); a **Movimento e visão** wall lets light by but stops a move and sight. Level: U (`board_light_tests.rs`).
6. At a UniVerso table, a player in a dark scene: she is shown the card her token sees lit, never one in the dark; no message, base or file read carries a light, its id, place, radius or colour, a token's light or darkvision, nor the scene's darkness; the game master's token view shows him exactly her squares. Level: U (the leak canary, `tests_board_light.rs`); E: `e2e-server/board-lighting.spec.mjs`.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20's *Iluminação* is new. Level: A.

### How the light looks, rule A, vision per scene (2026-11-20, ADR 0121 item 11's B–E)

8. A scene with a picture map, a wall that blocks light across it, a lamp on one side. **Penumbra**: the map a little darker; **Escuro**: much darker (for the game master translucent: the map still read through it); **Dia**: none. Level: H; E: `e2e/board-light-look.spec.mjs` (painted pixels on the light's canvas, desktop and 390 × 844, light and dark themes, chromium and WebKit).
9. In the dark the lamp's glow lifts the darkness round it, warm in its colour, strongest at the lamp and fading to its dim radius; past the wall the darkness is whole. Level: U (`test/lights.test.mjs`: the polygon stops at a wall; a player's glow from her squares); E: `board-light-look.spec.mjs`.
10. A new torch flickers (its menu's **Tremula** ticked): the glow wavers a little. **Tremula** off, or the system's *Reduce motion* on: still. Level: U, H; E: `board-light-look.spec.mjs`.
11. The scene chip's menu offers **Dia** · **Penumbra** · **Escuro** as one choice, the scene's level checked: **Escuro** makes the scene dark, **Penumbra** dim, **Dia** day again; the darkness eases in over about a second. Level: H; E: `board-light-look.spec.mjs`.
12. Rule A, at a UniVerso table, a scene with **Visão dos tokens**, dark: a player whose token sees only 2 cells is shown a card lit by a lamp 4 cells off in her line of sight (and its glow); a lamp behind a shut door lights nothing she sees, and no glow comes. A scene **without** vision, dark: she is shown everything, her map darkened and the lamp's glow stopped at the wall. Her map is dark where the scene is, lifted where she is served a glow; no frame carries a light, its id, radius, colour, `light` or `flicker`. Level: U (`board_light_tests.rs`, `tests_board_light.rs`: seen failing with the old narrowing); E: `e2e-server/board-lighting.spec.mjs`.
13. Every new scene starts with **Visão dos tokens** off (from a picture, a drawn frame, a Watabou or Universal VTT import); a copy keeps its source's setting; a drawn scene's switch is enabled. Level: U (`test/sceneVisionOff.test.mjs`).
14. Daylight sight (decided 2026-11-21), at a UniVerso table, a scene with **Visão dos tokens**, **Dia**: a player whose token's range is 1 cell is shown a card 4 cells off in the open, and never what lies behind a wall or a shut door; **Penumbra** the same; the door opened, what is behind it comes. The game master's token view (Modo névoa, her token picked) draws her sight's edge to the walls, with no range circle. The token's dialog says under *Visão no escuro* that by day and in dim light only walls stop sight; past 1,000 walls the note shows for any token that gives sight. In solo play the same by day. Level: U (`board_light_tests.rs`, `tests_board_light.rs`: seen failing with the old sight; `test/vision.test.mjs`); A (lesson 20's *Iluminação* changed: import the wiki again in `versomd-site`).
15. One field, darkvision (chosen 2026-11-21, the recommended default, awaiting the maintainer's confirmation): a token's dialog, **Visão**, has **Visão no escuro** and no *Alcance*; the **Iluminação** section has only the light it carries. **Este token dá visão** off writes `range: 0`; on again takes the 0 away (no range given). A token whose file holds an old `vision.range: 30` and no darkvision: the dialog says *Este token tem no arquivo um alcance antigo de 30 ft…*; give it a darkvision of 40 and apply: the file holds `range: 30, darkvision: 40` (the range kept, never dropped or moved); opening the board rewrote nothing. In **Escuro**, a token with darkvision 60 and no range sees the unlit floor within 60 and a lamp-lit card far off in its line of sight. The status *… não vê nada: em Ajustes do token, confira se ele dá visão e, numa cena escura, a visão no escuro dele.* (EN: *… sees nothing: in the token's settings, check that it gives sight and, in a dark scene, its darkvision.*). Level: U (`test/visionWho.test.mjs`, `test/vision.test.mjs`, `test/solo.test.mjs`, `board_light_tests.rs`, `tests_board_light.rs`); E: `e2e/board-token-vision.spec.mjs`, `e2e/board-vision.spec.mjs`, `e2e/board-solo.spec.mjs`; A (lesson 20 changed: import the wiki again in `versomd-site`).
16. Lit by the centre (decided 2026-11-21), the radius by the disc's touch since 2026-11-23 (ADR 0121, "Revision of 2026-11-23: a light drawn round from its radius"): **Escuro**, a lamp of dim light 8 cells; the game master's token view of a token in its line of sight shows the lit floor reaching the full 8 cells, round at the radius (every square the light's circle reaches into, its centre in the light's line of sight), and a token on the far side of a wall still sees none of it. Level: U (`board_light_tests.rs`: `a_square_is_lit_when_the_lights_disc_touches_it`, named `a_square_is_lit_when_its_centre_is_inside_the_lights_radius` until 2026-11-24); A (lesson 20 changed: import the wiki again in `versomd-site`).
17. The darkness per scene (decided 2026-11-21): **Ajustes da cena… › Luz › Escuridão para os jogadores** shows 86% (the slider says it, a screen reader too); set to 43% and **Aplicar**: the file's scene holds `"darkness": 0.43`, his translucent darkness in Escuro is half as dark, and a player at a UniVerso table (the server first) sees her darkness at 43% and Penumbra at 21%; back to 86% the key leaves the file. Another scene keeps its own. Level: U (`test/lights.test.mjs`, `canvas_scene.rs`); E: `e2e/board-light-look.spec.mjs` (the scene's darkness); A (lesson 20 changed: import the wiki again in `versomd-site`).
18. Each light in its own colour (decided 2026-11-21): **Ajustes da cena… › Luz › Cada luz na sua cor**, off by default; its words say the players then see each light's colour. At a UniVerso table (the server first), Escuro, a blue lamp lighting her card: off, her glow is warm; on, it is blue where that lamp is the nearest; a lamp behind a shut door gives her no colour either way; the file holds `"hues": true`, and nothing of the switch, the lamp's id, place or radius reaches her. Level: U (`board_light_tests.rs`, `tests_board_light.rs`: `a_lights_colour_is_served_only_with_the_scenes_switch_and_only_where_she_sees`, seen failing with the switch ignored; `test/lights.test.mjs`); E: `e2e/board-light-look.spec.mjs` (the switch), `e2e-server/board-lighting.spec.mjs` (her glow in the lamp's colour); A (lesson 20 changed: import the wiki again in `versomd-site`). The same switch is in the menu of a light that has a colour, **Jogadores veem cores**, unticked at first (2026-12-22). Level: E, S.

## The map lock, no fade with W A S D, a reader's Desenho, no cap on walls (lessons 20 and 24, ADR 0124's forks decided 2026-11-20, ADR 0121 Q19)

1. A scene with a map: its map is locked. In Desenho, a click selects it, a drag leaves it where it was, no handle shows. The scene chip's menu holds **Destravar mapa**: chosen, the file's scene holds `"mapLock": "off"` and the menu now says **Travar mapa**. Level: U (`test/mapGuard.test.mjs`); E: `e2e/board-rail-top.spec.mjs`, `e2e/board-scene.spec.mjs`. At a table (2026-12-22), a player who explored part of the scene keeps it, dimmed, after the map is dragged elsewhere, after ⌘Z, and after a handle pulled and undone within ten seconds. Level: U (`tests_board_vision.rs`), E (`board-map-room.spec.mjs`).
2. Unlocked, in Desenho: click the map, then drag it — the grid, tokens, walls, doors, fog, teleport points, areas and lights follow; pull a corner's handle — the grid scales on the map's lines. One ⌘Z takes it all back. **Ajustes da cena…** shows **Mapa travado** unticked; ticked and applied, the file's `mapLock` is gone. A player's chip has no such item. Level: U (`test/sceneFollow.test.mjs`, `canvas_scene.rs the_map_lock_is_never_served`); E: `e2e/board-scene.spec.mjs`, `e2e/board-grid-align.spec.mjs`.
2a. **Mover mapa** (2026-11-22): in any mode, a right-click on a scene's map (a long press on a phone) opens a menu whose first item is **Mover mapa**, then **Destravar mapa**. Chosen, a line at the top says *Arraste o mapa de “Cena” para onde quiser. Esc cancela.*; a drag moves the scene with its map, grid, tokens, walls, doors (their buttons with them), fog, teleports, lights, sounds and areas; let go, the map is still locked and one ⌘Z puts it all back; Esc during the move puts it back. A player is never offered it. Level: E: `e2e/board-map-move.spec.mjs`.
2b. **Shift off the grid** (2026-11-22): in a scene whose grid snaps, Iluminação: a click puts a light at its cell's centre; Shift+click puts it where clicked; Shift held while dragging a light lets it go where dropped. The same for Som's sources and Teleportes' points. Level: U (`test/teleportEdit.test.mjs`); A.
3. Two windows of one table: one in Desenho, the other in Tokens; the second still moves its tokens. Level: A.
3a. **A player's doors** (2026-11-22): at a table, as a player whose token sees a door: its icon on the door's middle (shut, open or locked); a click (a tap) opens or shuts an unlocked one, the game master's window shows it turned at once; on a locked one *Esta porta está trancada.*; a door out of her sight, a secret one and every wall: no icon. Level: S (`tests_table_doors_seen.rs`); E: `e2e/board-player-doors.spec.mjs`; A on three devices.
4. **Modo névoa**, a token picked, press **D**: the token steps one cell and its sight lands in the same frame, no fade. **W A S D** step it as the arrows (a wall stops it, the pause refuses it, ⌘Z takes it back); several tokens selected (a group) are judged as one is. In Desenho **D** chooses Excalidraw's diamond and the token stays; an arrow still steps it, free. (Amended 2026-11-21, ADR 0124 item 8: a key steps a token only in Tokens and Desenho.) With the token still selected, choose **Paredes** (then **Iluminação**, **Medir**, **Névoa**, **Teleporte**) and press the arrows: the editor's crosshair moves and the token stays where it is. Level: U (`test/rail.test.mjs`, `test/sightEdge.test.mjs`); E: `e2e/board-camera.spec.mjs`, `e2e/board-token-moves.spec.mjs`, `e2e/board-walls.spec.mjs`.
5. At a UniVerso table, one who only sees the board: her rail is **Tokens · Desenho · Medir · Notas**. Where a scene lets the players annotate, Desenho holds **Caneta**, **Marcador** and **Borracha**, and Excalidraw's toolbar is not shown; her pen's stroke inside the scene reaches the game master; outside it is taken back and said; her eraser over another's stroke leaves it, over hers takes it away. The game master's *Jogadores podem anotar aqui* off: her Desenho dims and her window goes back to Tokens. Level: E: `e2e/board-annotations.spec.mjs` (desktop and 390 × 844), `e2e-server/board-annotations.spec.mjs`.
   - On the server too (decided 2026-11-21): an edit of hers that moves or deletes another's stroke or card inside the scene is refused, *Você só vê este board: muda ou apaga só o que você pôs* in the status line, and the room keeps it; her own she moves and deletes; a player who edits the board still changes hers. The scene dialog's hint says so. Level: U (`board_annotate_tests.rs`, `tests_board_annotations_free.rs`: seen failing with the check off; `test/annotations.test.mjs`); A (lesson 26 changed: import the wiki again in `versomd-site`).
   - After a reload (chosen 2026-11-21, the recommended default, awaiting the maintainer's confirmation): Bia reloads the page, opens the board again and takes the eraser: her older stroke goes (for the game master too), another's stays; nothing in her window says whose another's is. Level: U (`tests_board_annotations_free.rs` `one_who_only_sees_the_board_is_told_her_own_annotations_and_never_whose_another_is`: seen failing with the fact off; the leak canary: no account, no author key in any frame she receives); E (`e2e-server/board-annotations.spec.mjs`, written, not run on the Mac); A (lesson 26 changed: import the wiki again in `versomd-site`).
6. Walls: a scene keeps any number of segments; past 10,000 the walls editor's foot line says *Este mapa tem N paredes; pode ficar lento no celular*, as the Universal VTT import's dialog does for such a file (imported whole). Level: U (`test/walls.test.mjs`, `test/uvtt.test.mjs`, `tests_board_scene_walls.rs`); E: `e2e/uvtt-import.spec.mjs`.
7. A teleport to another board: the token lands on the arrival point and its face is drawn over the point. On a phone at a low zoom a token near the left edge shows its buttons apart. Level: U (`test/tokenHud.test.mjs`, `board_far_tests.rs`); E: `e2e/board-teleport-far.spec.mjs`, `e2e/board-hud-crowd.spec.mjs`.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 24 changed. Level: A.

## Som, sound per scene (lesson 20, ADR 0124 item 11, R9, 2026-11-20)

1. A board with a scene and a sound file in the folder. Choose **Som** (the speaker, after **Iluminação**; key **O**): its column holds **Som da cena**. In its pop-out **Escolher som…** picks the sound (Verso's own, then the folder's files); **Tocar** plays it and **Parar** stops it; **Volume**, **Repetir** and **Tocar ao chamar** (on) are there; **Tirar o som** clears it. A co-game-master pressing **Tocar** is told that only the game master plays. Level: U, H; E: `e2e/board-sound.spec.mjs`.
2. At a UniVerso table, a player who does not see the file: the pop-out says *Bruno não ouve: não vê o arquivo*. **Trazer todos aqui** with **Tocar ao chamar** on starts that scene's sound; off, it does not. Level: E: `e2e-server/board-sound.spec.mjs`.
3. Click in the scene: a sound source, a **blue disc with a speaker** and a dashed ring of its reach, drawn for the game master only while **Som** is open. Click it: its menu holds the file, **Alcance** (6 cells to start), **Volume** and **Remover**; drag it to move it. The Music tab shows an **Ambiente** slider while something of it is heard. Level: U, H; E: `board-sound.spec.mjs`.
4. Two windows of one table in different scenes (a table of two players, each with a token in a scene of her own): each hears the sound of her own scene and the table's music over it. Level: E: `e2e-server/board-sound.spec.mjs`; A.
5. A player with her token next to a source hears it loud, fading to nothing at its reach; with a wall that blocks sight between, or a shut door, half as loud; a source whose file she does not see is not heard. No message, base or file she gets holds the source's place, reach or name. Level: U (the leak canary); E: `e2e-server/board-sound.spec.mjs`.
6. **Verso's own sounds** (2026-11-21): **Escolher som…** lists *Sons do Verso · Ambientes* (Fogueira / lareira first; the storm and the sea play once, and the picker says so), *Sons do Verso · Efeitos (tocam uma vez)* and then *Arquivos de som da pasta*. Pick **Porta abrindo (1)**: the scene's record holds `verso:sound/porta-abre-1` with `loop: false`, **Repetir** is off; **Tocar** plays it once from the window's own files (`/sounds/porta-abre-1.mp3`, fetched then, not before). Pick **Fogueira / lareira**: **Repetir** on. A source's file offers only the ambiences that loop (no Tempestade, no *Mar (uma onda)*, no effect; *Taverna*, *Mercado / cidade* and *Mar (ondas contínuas)*, added 2026-11-22, loop and are offered). *Sino de torre* is an effect: it plays once. **Tocar** on an effect that has ended plays it again. A sound that cannot be played is said in the status line and told to the table. **Volume** and **Alcance** write once, when the slider is let go. At a UniVerso the player in that scene hears it with nothing to release (no *não ouve* line). Ajustes › Créditos lists the authors. **Before choosing (2026-12-22)**: the button beside a name plays it in this window alone, one at a time, and stops with the list; **Buscar som** narrows the list, accents or not, and a letter typed anywhere begins it; ↑ ↓ walk the names, ← → go to a row's button and back. Level: E (`e2e/board-sound.spec.mjs`). Level of the rest: U (`test/builtinSounds.test.mjs`; `table_sound_builtin.rs`, `tests_table_ambience.rs`: only a name of the list, kind `builtin`, a source heard by its name); E (`e2e/board-sound.spec.mjs`, written, not run on the Mac); A (listening: manual checks).
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 20 and 27 changed. Level: A.

## The chrome gives the room back (lessons 03, 10, 20, 29 and 32, ADR 0076's amendment of 2026-11-20)

1. A note at 1440 × 900 with one tab: the tab bar shows, with its **+** and **⋯**. Open a second note and drag its tab to the right half: two panes, each with its bar; close one (**⋯ › Fechar painel**): the other keeps its bar (2026-12-10). Turn on **Ajustes › Editor › Esconder a barra de abas com uma aba só**: no tab bar; at the end of the note's title row, after **Leitura · Editar · Fonte**, the pane's **+** and **⋯** (back and forward are the window's top row's, in the steps of the review of 2026-12-06 below). A second tab (**+**) brings the bar back with the two in it; closing it, they return to the row. A right click on the row (not on a button) opens the tab's menu; **⋯** lists **Ações da aba…**. Level: E (`chrome-polish.spec.mjs`, `menus.spec.mjs`).
2. The title row: the folder's path shows above the title only for a note in a subfolder. Scroll the text: the row stays at the top, the title smaller and on one line, the modes and the buttons in reach. No line of the text shows above it, under the tabs in Leitura nor under the formatting toolbar in Editar, at any zoom of the window (⌘− and ⌘+, 50 % to 200 %). ⌘F opens the search under the row, the title still in sight; a cover stands under the row and scrolls with the text (2026-12-17). A note with no properties has no row for them: **Adicionar propriedade** is a tag icon among the title's tools, beside the cover's, seen while the pointer is over the note. Move the pointer over the title row and out, at the top and in the middle of the text: the text does not move by a pixel. The icon, and **Adicionar propriedade** in the palette, open the new row, in sight from anywhere in the note. Level: E (`chrome-polish.spec.mjs`, `narrow-header.spec.mjs`).
3. At 1920 px the note's column (title row, properties, text) is centred, at its usual width; with **Ajustes › Aparência › Largura do texto › Inteira** it takes the width. Level: E.
4. At 1100, 900 and 768 px: no file tree and no ribbon beside the work; the top row's top-left button (or ⌘⌥←) opens the tree as a drawer, the ribbon's icons in a row at its top in the same order; a click beside it, Esc or opening a file closes it. At 1440 px both are back as columns. Level: E (`chrome-polish.spec.mjs`).
4a. The file-list button is the first button of the window's top row, after the window's buttons (the maintainer, 2026-12-06; it was the ribbon's, above the gear, since 2026-11-24), on every computer's window and in the browser; the ribbon has no *Arquivos* button, and nothing under the Mac's lights at the column's top but the first verb (Buscar); a press hides the tree and a second brings it back, from the same spot, with ⌘⌥← the same; the right panel's button is the top row's top-right one (⌘⌥→ and the palette open it too). Level: E (`top-row.spec.mjs`, `ribbon.spec.mjs`); on the installed Mac app the title-bar area is a manual check.
4b. At 1440 px the status bar's left corner has no file-list button (the top row's is the only one); hide the tree with it and the ribbon stays, the button staying exactly where it was to bring the tree back. At 1100 px and under, the same button opens the drawer and stays over it to close it, and Esc from the open drawer puts the focus on it. Level: E (`top-row.spec.mjs`, `chrome-polish.spec.mjs`, `right-panel.spec.mjs`, `narrow-header.spec.mjs`).
5. The status bar is 26 px (24 inside its hairline) at every width; at 960 px the key hints are gone, the count stays; narrower, the count and the palette's button go. Level: E (`status-bar-line.spec.mjs`, `tablet-status-bar.spec.mjs`).
6. ⌘⇧F (Ctrl+Shift+F off a Mac), on a note or on a board — never the board's search there (the real-app retest of 2026-11-22; E: `e2e/chrome-polish.spec.mjs`): the ribbon, the tree, the tab bar and the status bar leave; a toast says *Modo foco ligado* and how to come back; a small button at the bottom-right corner. Reload: still in focus mode. The button, ⌘⇧F or **Sair do modo foco** in the palette bring everything back; the status says *Modo foco desligado*. Level: E (`chrome-polish.spec.mjs`).
7. A board with a scene: no undo/redo and no **?** of Excalidraw's at its foot (the row's **Desfazer** and ⌘Z stay; Excalidraw's help in ☰); choose **Notas**: the line at the foot shows for about 6 s and leaves; another mode shows its own. Level: E (`chrome-polish.spec.mjs`).
8. A phone (390 × 844): the note's title is in the top bar only; the tabs button's sheet has **Esta nota** with figurinha, Renomear, capa, favorito, quem vê and **Adicionar propriedade**, in that order. Level: E (`chrome-polish.spec.mjs`, phone projects).
9. A page served over plain HTTP: on the first visit to that server a toast *Conexão sem HTTPS* that leaves by itself; no bar above the page; the status bar's **sem HTTPS** mark opens how to turn HTTPS on. Level: A.
10. Measures at 1920, 1440, 1180, 900, 768 and 390 px, light and dark, and a split at 1440: `chrome-space.spec.mjs` (the audit's method, every chrome button found on the painted pixels). Level: E.
11. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 03, 10, 20, 29 and 32 changed. Level: A.

## Targets, T in Tokens mode (lesson 20, ADR 0124's "T as target", built 2026-11-21)

Lesson 20 (*Board e Relações* / *Board and Relations*), *Alvos* / *Targets* and the token's buttons. Automated: `e2e/board-targets.spec.mjs` (written, run with the battery), `test/targets.test.mjs`, the server's `presence.rs` (unit) and `tests_board_targets.rs` (a real room: the leak canary, seen failing without the filter).

1. A board with a scene and two tokens, in **Tokens**. The pointer over a token, **T**: a small ring with a dot in your colour on the token's top edge and a dashed ring round it; the polite line says *Alvo: Heroína*. **T** again on it: gone. **T** on the other token: the first's mark goes. **Shift+T** on the first: both marked. **T** over the empty map: none. **Esc** with nothing selected: none, and the mode stays Tokens. Level: E.
2. In **Medir**, the pointer over a token, **T**: Tokens is chosen, no target. Level: E.
3. Right button on a token: on its right **Marcar como alvo** (the crosshair); pressed it marks and reads *Desmarcar alvo*. Level: E.
4. Keyboard only: select a token, move the pointer off the board, focus the board, **T**: the selected token is targeted. VoiceOver reads each mark (*Seu alvo: Heroína*, *Alvo de Ana: Goblin 2*). Level: E; A (VoiceOver).
5. At a UniVerso table, the game master and a player: each sees the other's marks in the other's colour. The game master targets a token under the fog: the player sees nothing — no mark, and nothing in her frames (`tests_board_targets.rs`). The board file never holds `targets`. Level: E (server); A.
6. Solo (a folder of this computer): T marks, nothing sent. Level: E.
7. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20 changed. Level: A.

## Auras on a token (lesson 20, ADR 0121 item 3's answer 8, built 2026-11-21)

Lesson 20, *Auras*. Automated: `e2e/board-auras.spec.mjs` (written, run with the battery; it logs the frames of a pan with 50 tokens and 100 auras), `test/auras.test.mjs` (the core's lists, the discs, 50 tokens' layout cost), the core's `token_aura.rs` and `canvas_token.rs` (both readings), the server's `tests_board_auras.rs` (every path a player has; the leak canaries, seen failing without the cut).

1. The game master: a token's **⋯** → **Auras**: *Auras de Heroína*, **Adicionar aura**, **Raio** 2 (*= 3 m* beside it on a 1.5 m grid), a colour of five (a radio group, each named), **Quem vê** *Todos*; **Aplicar**: a see-through disc round the token, 2 cells past its edge, under the token and over the map; ⌘Z takes it back. Level: E.
2. Move the token (drag, the arrows): the disc goes with it. Walls do not cut it; the fog covers it where it covers the map. Level: E.
3. A second aura (*Só o mestre*); **Adicionar aura** is gone (two at most). **Remover esta aura** on both, **Aplicar**: no disc, and the token's `verso.token` holds no `auras`; the note is untouched. Level: E.
4. At a UniVerso table: an aura *Todos* reaches every player who sees the token; *O dono do token e o mestre* only the player who moves it; *Só o mestre* no player; a token under the fog reaches no one with its aura. Her move of her own token keeps every aura (and its sight). Level: E (`tests_board_auras.rs`); A.
5. 50 tokens with two auras each: panning stays smooth on the Mac and on a phone. Level: E (the spec's frame log); A (a phone).
6. The site's wiki: lesson 20 changed (step 7 above). Level: A.

## Animated maps: a video map and a scene's weather (lesson 20, ADR 0121 items 9 and 11, 2026-11-21)

1. A video file of the folder (an MP4 with H.264) dragged onto a board: its card is the video alone, no head nor frame, muted, looping, playing inline; fitted as a picture is. Picked, **Fazer uma cena** makes it the scene's map. A click then a right click on the card (in Desenho) is the board's menu, **Fazer uma cena** in it — never the system's (*Reload*, *Inspect Element*) in the Mac app: a video card, like a picture card, is never entered (the real-app retest of 2026-11-22, N4; E: `e2e/menus.spec.mjs`). Level: H; E: `e2e/board-ambience.spec.mjs`.
2. The system's **Reduzir movimento** on: the video stops on its first frame; off again, it plays. The window hidden (another tab, minimised) or the card panned off the screen: it pauses; back, it plays. Level: U (`test/ambience.test.mjs`, `plays`); E: `board-ambience.spec.mjs` (reduce motion).
3. In the app on the Mac: the video plays and loops, never stopped on its first frame (the real-app test of 2026-11-21, I3): its own scheme answers the byte ranges WebKit's media player asks. Level: U (`protocol.rs`'s and `verso-service`'s range tests, `test/ambience.test.mjs`); A.
4. At a UniVerso table, the game master paints fog over half of the video scene: his window makes the still frame beside the video (*Caverna.mp4.poster.jpg* in the tree), cuts it and the fog bar says the map is ready; a player sees the frame under the fog, never moving, and the file route, her device's listing and her board name neither the video nor the poster — even if a released note links the video. With the fog revealed whole and vision off, she sees it moving — at once in her open window, no reload — read at the scene's own address (`.verso-scene/…`), never by the video's name: the video is not in her tree, her lists nor her board's data, even revealed. The moving video fills the scene's map box in her window, never a 0 px strip over blank paper (the real-app retest of 2026-11-22, N1; E: `e2e/board-fog-wait.spec.mjs`, the video map fills its slot). Level: U (the leak canaries, `tests_board_video.rs`, `tests_board_video_open.rs`; `board_fog_tests.rs`); E: `e2e-server/board-video-map.spec.mjs`; A.
4c. **Inserir › Imagem, PDF ou vídeo do computador…** offers MP4, WebM and MOV files too: the video is copied into the folder under its own name and comes in at its own proportions (a 1400 × 980 video in a 400 × 280 card, not a square); the grid's aligner on a video scene reads its still frame (no *imagem não pôde ser lida*). Level: U (`test/boardImageRoute.test.mjs`); A.
4d. The scene chip's menu (who runs the table): **Dia**, **Penumbra** and **Escuro** are one choice (radio items), the scene's level checked — in Penumbra it offers all three, Escuro among them; **Clima ›** opens a submenu (*‹ Clima* goes back, as ← does): **Nenhum** and each effect at each strength, the scene's own checked; a choice writes the scene's weather at once. Level: U (`test/refusals.test.mjs`); E: `e2e/board-light-look.spec.mjs`, `e2e/board-ambience.spec.mjs`; A.
4e. A player lands on her board: the keys reach it at once (T over a token marks it, no click first); the game master picks a scene on the chip: the arrows and the keys reach the board. The board's focus ring is a thin neutral line, not red. Level: U (`test/refusals.test.mjs`); E: `e2e/board-token-moves.spec.mjs`; A.
4f. The game master in Tokens mode, a right click on the empty board: a small menu — **Importar mapa do Watabou…**, **Colar** (what was copied, pasted where he clicked and not left selected, as nothing but tokens is outside Desenho; where the browser does not let the clipboard be read, the status line says to use Ctrl+V; with nothing but a picture or nothing at all copied, it says *Nada para colar…*), and inside a scene **Marcar ponto** (a ping). Esc closes it. A player's right click there opens nothing. Level: U (`test/refusals.test.mjs`); E: `e2e/board-context-menu.spec.mjs`; A.
4g. Targets: each mark on a token's top edge is a disc in its marker's colour with the marker's initial and ring in white, in the light and the dark theme alike, readable at 100 % on a light and a dark map; two players' colours never look alike. Level: U (`test/targets.test.mjs`, the contrast); E: `e2e/board-targets.spec.mjs`; A.
4h. **Som da cena › Escolher som…**, a sound chosen: the pop-out stays open and the focus is on **Tocar**; **Tocar** on a broken file says its failure, never *tocando*; on a good one *tocando* comes once it is heard. Level: U (`test/refusals.test.mjs`); E: `e2e/board-sound.spec.mjs`; A.
4i. Two windows at a board: the other's cursor shows its name while it moves, and the name fades after 2 s still (the arrow stays); the same account in a second device or window: its cursor is not drawn in the first. Level: U (`test/cursorLabels.test.mjs`); A with two devices.
4i'. The game master's cursor per scene (ADR 0124 I6, decided 2026-11-21): **Ajustes da cena…** shows **Mostrar meu cursor aos jogadores**, off, its words naming the ping (hold the click or K) as the way to point. At a UniVerso table (the server first), a player in the scene: with the switch off the game master's cursor is never drawn in her window inside the scene, not even where she sees (and nothing of it reaches her socket); off every scene it is; another player's cursor in the scene still is; the game master sees everyone's. On (**Aplicar**; the file holds `"cursor": true`, which never reaches her): his cursor is drawn where she sees, as before (F2). Level: U (`tests_board_cursor.rs`: `with_the_scenes_switch_off_the_game_masters_cursor_never_reaches_a_player`, seen failing with the rule disabled; `board_sight.rs` `cursor_tests`; `test/cursorLabels.test.mjs`); E: `e2e/board-scene-cursor.spec.mjs` (the switch), `e2e-server/board-cursor.spec.mjs` (her socket, written, not run); A with two devices (lesson 20 changed: import the wiki again in `versomd-site`).
4j. One who only sees the board, in Desenho: a click on **Caneta** already chosen keeps it and says *Caneta* (never *Caneta: desligado*); her first fast stroke on entering the mode is kept and saved. On a phone, a board with a scene shows one undo (the docked bar's), not two, and the top bar keeps its redo; a reader is never offered **Trocar arquivo…** on a token, nor a player on a token not hers. While the game master changes what she sees, her *ao vivo, com …* keeps his name. Level: U (`test/refusals.test.mjs`); A.
4b. A player's map under fog after **Trazer todos** and a change of scene (the real-app test of 2026-11-21, I2): while its tiles come she reads *Carregando o mapa…*, never blank paper, and the map fills by itself without a reload or a pan — a tile the server answered "later", or "none" while it was a moment behind, is asked again (1, 2, 4, 8, then every 15 s); one wholly under her fog is not. Picking another scene on her chip (the real-app retest of 2026-11-22, N2): its map is asked again at once (and its tiles' waits forgotten); while it has not come she reads *Carregando o mapa…* on the scene, and a map the server answered as the card itself while that card is not on her board is asked again every 5 s until it comes. Level: U (`test/fogTiles.test.mjs`); E: `e2e/board-fog-wait.spec.mjs`; A.
4a. **Fazer uma cena** on a video card: the new scene is covered whole for the players at once, as a Watabou import, and the status line says so (*… coberta pela névoa para os jogadores …*). Level: H; A.
5. **Ajustes da cena** (the scene chip's menu): **Clima** holds **Efeito** (Nenhum, Chuva, Neve, Névoa que passa) and **Intensidade** (Fraca, Média, Forte; off until an effect is chosen). Chuva, Forte, **Aplicar**: the file's scene holds `"weather": {"kind": "rain", "strength": "strong"}`; rain falls over the map and the tokens, under the grid and the fog; a screen reader is told *Clima de “Caverna”: chuva, forte.* **Nenhum** takes the key and the canvas away. Level: U (`test/ambience.test.mjs`; `canvas_scene.rs`'s weather test); E: `board-ambience.spec.mjs`.
6. **Reduzir movimento** on, or the window hidden: only a still tint of the weather's colour stays, nothing runs. Neve and Névoa que passa, at each strength: flakes swaying, clouds drifting. Level: H; A.
7. A player at a UniVerso table, the server deployed first: she sees the scene's weather as the game master set it, at once. Level: A.
7a. **Configurações › Board › Quadros por segundo do clima** (decided 2026-11-21): 30 by default; 12 chosen, a board already open with rain draws it at 12 a second (the weather's canvas says `data-fps="12"`), the choice kept in this device's settings and nothing written into the board's file; another device keeps its own. Level: H; E: `e2e/board-ambience.spec.mjs` (the frame rate); U: `test/ambience.test.mjs`.
8. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20's *Mapas animados: vídeo e clima* is new. Level: A.

## The real-app retest's second fixes and the rail as one tab (2026-11-22)

1. The Mac app with a folder in `~/Downloads` served in part once (Settings › Serve) and Downloads' permission not given: starting the app with another folder restored asks nothing; the folder's page asks for its own row alone (`local_server_folder`). Opening a note of Documents by a double-click asks nothing for Downloads either. Level: U (`tests_local.rs`, `folder_access.rs`); A (`manual-checks.md`, the retest's fixes, item 7).
2. A video map with the Mac app behind another app: the map stays drawn (its last frame, on a canvas under the video); in the browser, the canvas `board-video-still` under the video is drawn again as the window loses the focus. Level: U (`test/ambience.test.mjs`); H (`e2e/board-ambience.spec.mjs`); A (item 8).
3. **Grade…** on a video map whose picture has no grid drawn: *Nenhuma grade achada no quadro do vídeo: meça N casas.*; a video that gives no frame: *Nenhum quadro do vídeo do mapa pôde ser lido…*. Level: U (`test/gridAlign.test.mjs`).
4. **Fazer uma cena** on a frame with a drawing, at a table whose players need tiles: *o desenho dentro dela é o mapa…* stays for its reading time, then *O mapa de … está pronto para os jogadores.* Level: U (`test/heldLine.test.mjs`); H (`e2e/board-drawn-scene.spec.mjs`).
5. The tree's select mode with a theme whose accent is light (Solarized light, a custom yellow accent): the chosen rows' check reads, drawn in the accent's text ink. Level: U (`test/theme.test.mjs`); A.
6. A board with a scene, each mode with tools chosen in turn (Tokens, Paredes, Névoa, Luz, Som), light and dark: the chosen button and its column are one tab — one background, one outline, no line between, curved joins; with Som (the last) the column moves down level with the rail's foot, the rail's bottom-left corner squared and one line along the bottom from the column's rounded corner to the rail's (no step, no curve under the tab, no second line); with Tokens (the first) the same at the top; no darker band down the column beside the rail. All nine modes (Desenho's tools are Excalidraw's toolbar, the button framed alone). Tab or the arrows show the focus ring round a mode and a tool. On a phone (390 × 844) the row of tools stands on the bar, open into the chosen mode: Tokens (the bar's first) and Som (behind **⋯**, the bar's last; the row at least as wide as the button and its joins). Level: H (`e2e/board-rail-tab.spec.mjs`, its screenshots with `SHOTS`); A.

## Players before the game master, two players in the dark (lesson 20, 2026-11-22)

1. A board with a dark scene with vision, a player's token carrying a torch, the game master's windows all off the board: the player (who only sees the board) opens it and sees her torch's light around her token, the scene and what the light shows (not all black). She moves her token a cell: the board stays whole, the light goes with her (not all white, no *fora de uma cena*); a reload shows the same. Level: A (`e2e-server/board-alone-dark.spec.mjs`), U (`tests_board_alone.rs`).
2. The game master opens that board after her: his board shows her token where she put it; he moves a card and the file keeps every node, her move and her torch's settings. Level: A, U.
3. Two players reading the folder, the game master on the board, a dark room: one carries a torch, the other has darkvision; each sees the other's token and moves her own; ⌘S on her board says nothing. Level: A (`e2e-server/board-two-players-dark.spec.mjs`), U (`tests_board_two_players.rs`).
4. Acted on (its HUD), her own token shows its sheet's numbers (*PV 16 / 16*); the other player's token only its name and coarse state; the game master's window shows both numbers. At rest no token shows a number (2026-11-24). Level: A.
5. The game master makes a wall a door in **Paredes**, then opens it (**Portas**): the players' sight goes through it. Level: A, U.

## A token is pure on the map (lesson 20, the maintainer's decision of 2026-11-24; was: a token's plate never covers another token, 2026-11-22)

Lesson 20, *Tokens*. The plate of a name and *PV* under every token covered the map (the phone at the table of 2026-11-22: Bia's *PV atuais 16/16* over Ana's token, then his decision of 2026-11-24, Foundry's default the model). Automated: `e2e/board-token-labels.spec.mjs` (a player and the game master, a token on every side, at 50, 100 and 200 %, on a computer and at 390 × 844 and 412 × 915: at rest nothing of a token outside its square and no number; the name switched on inside each square, at its foot; painted on the table's canvas only when on, nothing painted outside the square; the HUD's name and *PV* when acted on, by a right click or a phone's second tap; a player never reads another player's *PV*, nor a name she was not served), `e2e/board-token-settings.spec.mjs` (the switch), `test/tokenName.test.mjs`, `canvas_token.rs` (`label` served, a boolean only).

1. At rest a token is its picture and its ring: no name, no bar, nothing outside its square, for the game master and for a player, on a computer and a phone. Level: H; A (on the phone).
2. The token's settings: *Mostrar o nome no token* (off by default) — on, the name is written inside the token on a strip at its foot, over the paper, cut with *…* to its width, growing and shrinking with the zoom; under 30 px of token on the screen, none. Each viewer reads her own name for it (a monster with no public name shows none to a player). Level: H; A.
3. Right click a token (a phone: tap it, then tap it again): its HUD shows its name always, its *PV* and second bar for whoever reads them, and for a player on another's token the coarse state when the game master shows it (*ferido*…), never a number. Let go, nothing stays. Level: H; A.
4. Still drawn outside a token's square at rest, left for the maintainer: the game master's flame, the target marks and the dashed ring of a target, auras, and the selected box of a token under 16 px. Level: H.
5. A player at a table whose server is older than this: she sees no name on the tokens until it is updated (nothing else changes). Level: U.

## Half walls and many walls at once (lesson 20, 2026-11-26)

Lesson 20, *Paredes e portas* / *Walls and doors*, points 1 to 4. The maintainer's Dungeondraft map (874 segments) and his *meia parede*. Automated: `e2e/board-walls-half.spec.mjs` (desktop; the phone row `@layout` at 320, 360 and 390 px, a finger's box in Chromium), `test/walls.test.mjs`.

1. **Paredes**: the sub-rail reads *Desenhar · Meia parede · Porta · Selecionar · Abrir e fechar*; the tip of *Meia parede* says it blocks movement, not sight or light. Draw a line of three points with it: both segments are `blocks: "move"` in the file; a token is stopped by them, its sight and a light go through (Modo névoa, a token picked). Level: U, H.
2. The four kinds told apart, in the editor and outside it, over a light and a dark map, zoomed in and out: a full wall solid, a half wall in long dashes, *Movimento e visão* dotted, *Movimento e luz* a dash and a dot, each on a light edge; picked, blue in the same pattern. Level: H (`SHOTS`: `walls-kinds-*`).
3. The layer focused: **1** to **5** choose the tools in order, each said (*Meia parede*). Level: U.
4. **Selecionar**, drag over empty ground (a box may begin off the scene): every segment the box touches is picked, the menu says *N escolhidas* and *x paredes, y portas*; **Bloqueia** reads *Misto* when the walls differ; a kind chosen changes all the picked walls in one write, the doors keep theirs (a note says so; doors only: no Bloqueia); **Apagar** deletes them all; each is one **⌘Z**. **Shift** and a click adds or takes one; **Shift** and a box adds; **Shift** and **Enter** adds or takes the wall at the crosshair; **Esc**, or a press on empty ground, lets go (*Escolha solta.*); **Delete** deletes them all. VoiceOver says the count. Level: U, A (VoiceOver).
5. On a phone (390 and 320 px): the walls' row holds the five tools whole, a finger's height, nothing cut; one finger dragged over empty ground in *Selecionar* draws the box and picks; the menu fits the screen, its lines 44 px. Level: U, A (the POCO).
6. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lesson 20's *Paredes e portas* points 1–4 changed. Level: A.

## The fixes of the bug hunt over Atlas VTT's fixed bugs (2026-12-03)

One step per fix of the round, as the changelog names them; steps with no hand walk (a unit test covers them) are left out.

1. At a table, in a scene with painted fog and *Show my cursor to players* on, the GM measures from a token under the fog to one in the open: the player's window shows no ruler. Measuring wholly in the open shows it to her; with the switch off it never shows.
2. At a table, put three tokens of one note on a board, add all three to initiative (out of board order): the GM reads "<note> 1/2/3" in board order. Show the first and third: a player reads "Goblin 1", "Goblin 3" (a gap where the second is, since the number is the token's own, the GM's). Hide the first too: the player reads "Goblin 3" alone.
3. On a server, open the web app in two browsers signed in as the same person. In browser A change the theme; in browser B (not reloaded) change the language. Reload A: it has B's language and still its own theme.
4. Give a scene an ambience (a sound file) and a positional sound; rename the sound file in the file tree and accept the rewrite: the scene's sound settings show the new name and *Bring everyone here* still plays it. Do the same by renaming the folder that holds the sounds.
5. Drop a portrait photo taken with a phone (JPEG, held upright) onto a board as a map: its card is taller than wide and the picture fills it, with no bands at the sides.
6. On a server, as a player of a table, open Account and change the name to the game master's (try it in capitals, or with an accent): the page says someone at your table already goes by that name, and the name stays as it was. A name nobody at the table has is saved.
7. With a scene whose map is a canvas map, rename the map file away outside Verso and reopen the board: the scene shows *This scene's map picture could not be read…* after about 15 s; rename it back: the map appears without reopening. Replace a token's picture file on disk with another picture of the same name: the token on the board shows the new one within a second or two. Open a board with several big maps, look at each, close the board: the window's memory drops back (Activity Monitor / Task Manager), and the map canvas's `data-map-mb` attribute stays under 640.
8. As GM, in a scene with painted fog, turn on the players' fog view (or the Fog tool) and drag the scene's frame around for a few seconds: the grid canvas's `data-fog-composed` stays at the number of fogged scenes in view (1), and the window's memory does not climb.
9. Put a large picture (over 800 px wide) on a board as a card, zoom out, then replace the file on disk with a different picture of the same name: within a second or two the card shows the new picture zoomed out as well as zoomed in.
10. on the Windows app with a scene open and zoomed out, open WebView2 DevTools and visit `chrome://gpucrash` (or on Android, force a GPU process crash): the map, the fog and the light come back by themselves.
11. As GM, put three tokens of one monster note on a scene (Goblin 1, 2, 3). Take Goblin 1 off with *Tirar do board*: the others still read *Goblin 2* and *Goblin 3*; add a fourth: *Goblin 4*. Hide one, then show it to the players: a player's numbers for the others do not change. Then, with the three goblins, set Goblin 2's HP to 3 with its − (*PV deste token*), damage Goblin 1 (*PV da ficha*) to 0, take Goblin 1 off: Goblin 2 still shows 3 and Goblin 3 full; bring a goblin to the front (*Trazer para a frente*): no HP changes.
12. Make a note with a ```statblock block holding `layout: d20-creature`, `name: Lobo` and `hp: 7 (2d6)` only; put it on a scene as a token and open its HUD: *PV 7 / 7*, and the note's file is unchanged (no `hp_current`). Press −: the note now holds `hp_current: 6`.
13. In a note, a table whose header's first cell is `d%` with rows `01-95 | Nada` and `96-00 | Uma espada`; roll it until a result of 96 or more: it picks *Uma espada*.
14. As GM, open the table on the desktop and on the phone (or two windows). From the desktop, play a note's scene with two short tracks in the Music tab, and a scene's sound set to a playlist note: each goes on to its second track when the first ends, on every try, on both devices.
15. On an iPhone (Safari, web), join a table as a player with the dice's sound and the chime off; while the GM plays music, lock the phone for 30 s, unlock: *Hear the table* shows (or tap anywhere): the music is heard again. Level: A.
16. In *Jogar* on a board with several lit scenes, flick a token two or three cells with a fast drag and release: it lands in the cell under the pointer, every time.
17. On the web build connected to a server, open a monster token's HUD and press − eight times as fast as possible: its *PV* go down by exactly 8, with no *changed* message.
18. As GM in *Desenho*, select two tokens with a box (or ⌘A over them) and drag from the corner of the selection: nothing is resized. Select a token and a drawn rectangle together, then drag the rectangle: the token stays where it was.
19. In the scene's dialog, clear *Cada célula vale* and type `1,5`: the field shows `1,5` as typed, and after applying the ruler counts 1,5 m a cell.
20. In the Mac app, in *Jogar*, Ctrl+click a token: its HUD opens round it; Ctrl+click the empty map of a scene you run: its menu opens. Level: A.

## The fixes of the review of 2026-12-06 (2026-12-06)

One step per fix of the round, as the changelog names them; steps with no hand walk (a unit test, a measure or a race of milliseconds covers them) are left out. Steps that name "section 18" belong with the server table's steps.

1. On a phone browser on a server folder not kept offline: turn Wi-Fi off, wait for "offline", send a chat line in the table and see it refused, wait 10 s (a reconnect attempt fails), send it again, turn Wi-Fi on: the line appears once in the table's log. Level: U, A.
2. In a browser on a server folder, open a note, stop the server (or cut the network for more than 2 minutes), type a line, start the server again: the note shows the server's text, a file "<note> (conflict, <device>, <date time>).md" sits beside it holding the typed line, and the status line names it. Level: U, A.
3. UniVerso settings, two browsers A and B signed in as one person, with embed origins X and Y approved: in B revoke X in Settings; in A, without reloading, approve a third origin Z. Reload both: each lists Y and Z, and X stays revoked. Level: A.
4. As GM on the desktop app with a player in a browser with file rights: open a board whose scene plays `Sons/x.mp3` as its ambience; as the player rename `Sons/x.mp3`: the GM's open board plays on and the scene's sound panel shows the new name. Level: S (`tests_board_rename_far.rs`), A.
5. At a table, as GM in Tokens mode: select two tokens, press → once, close a door (or draw a wall) right behind them, press ⌘Z: *Could not undo: the way back is shut.* is said; open the door and press ⌘Z again: both tokens go back. Draw a wall and press ⌘Z: the wall goes (⌘Z still works). Level: U, A.
6. As a player on a phone's hotspot or through the internet link, in Tokens mode: hold → to walk her token down a corridor and let go beside a door: the token stops on that cell or the next one, never several cells later. Tap → three times quickly: it moves three cells. Level: U, A (needs a real round trip).
7. As GM, draw a scene with a grid of 50 (the town), then inside it a smaller scene with a grid of 100 (the house), so the town comes first; put a token in the house, select it in Tokens mode and press →: it moves 100, one house cell; press + on its panel: it grows to 2 house cells, snapped to the house's grid. Level: U, A.
8. As GM, in a scene turn its grid (Align grid, a turn of about 30°), make a token of size 2 and drop it on the map: its four corners' quarter-cells line up with four whole cells of the turned grid, not one cell and eight halves; press → once: it moves one cell along the grid's axis and still covers four whole cells. Level: U, A.
9. In a monster note's statblock write `hp_current: 7` and no `hp`; make its card a token and select it: the HUD shows "PV 7 / —" with − and +; press −: the note says `hp_current: 6`. Turn on "show the bar to the players" in *Ajustes do token*: a player sees no state word on it. Level: U, A.
10. As GM at a table, put three tokens of one monster note on a scene (Goblin 1, 2, 3); open the board file in a text editor: nothing changed by opening. Add Goblin 3 to the initiative: the list says "Goblin 3" and the file's token now has `"number": 3`. Duplicate Goblin 2 (⌘D): the copy is Goblin 4, never a second Goblin 2. Take Goblin 1 off: the others keep their numbers on the board and in the list. Hide Goblin 2 first and look as a player: she reads Goblin 1 and Goblin 3, a gap where Goblin 2 is, and the file she is served carries each token's `number` and no trace of Goblin 2. Level: U, S (`tests_table_initiative.rs`), E, A.
11. As GM, put three tokens of `Goblin.md` on a scene (Goblin 1, 2, 3); in the note's statblock set the hit points to 0: Goblin 1 shows 0/7, Goblin 2 and 3 show 7/7 (*PV deste token*). Bring Goblin 3 to the front: Goblin 1 still shows 0/7. Take Goblin 1 off: Goblin 2 and 3 still show 7/7, neither reads the note. Open a board that already had several tokens of one note, without touching it: the file is unchanged. Level: U, E, A.
12. At a server table as GM, pick *Secreta* in the table's tray, turn any switch in Settings on and off (the window rejoins), and roll `/r 1d20`: the tray still says *Secreta* and a player's window shows only the masked line. Level: U, A.
13. At a server table, as GM, on a board, open *Consultar oráculo* from the palette and ask a question: the player's *Mesa* panel shows the draw (*Pergunta ao oráculo*, the answer, d100); draw from a table of a note hidden from the players: she sees the entry, *Tabela do oráculo* without its name, the GM sees the name; turn *Secreta* on in the Mesa's field and draw again: she sees *rolou em segredo*. With the server out of reach the dialog says the draw stayed on this device. Level: S (`tests_table_oracle.rs`), U, A.
14. At a server table, click a note's `dice:` many times quickly until the server asks to slow down: the card says *O servidor não rolou: …* with the wait, shows no result, and no line appears only on this side. Open *Rolar dados…*, type `1d20` and double-click *Rolar*: one line in the table's log. Level: U, A.
15. In a table with more than 1,100 entries, press *Ver anteriores* until past the first thousand: each press shows 50 older lines at the top. Level: U, A.
16. As GM, play a two-track playlist note as scene A's ambience, then go to scene B before the first track ends: on a player's window at A, the second track follows the first and, at its end, the scene's button is back to *Tocar*. Put a playlist of three tracks in a note with a broken second file (rename a `.txt` to `.mp3`) and play it: at the first track's end the status line names the broken file as skipped and the third track plays; with every file broken the list stops with *Nenhuma faixa da lista tocou nesta janela*. Level: U, A.
17. As GM, play a two-track playlist note in the Music tab (and another as a scene's ambience), then turn any switch in Settings off and on before the first track ends: the second track follows the first in both, and the list stops at its end. Start a list in a second window of the app, close that window during the first track: a few seconds after the track's end the Music tab of the remaining window says stopped. Level: U, A.
18. Open the same folder in two windows of the app (or two tabs of one browser) at one table and play a track: only the first window plays it; the second's Music tab says the sound plays in another window and shows *Som aqui*; press it: the sound moves there and the first window now shows *Som aqui*; close the window that sounds: the other one plays on by itself within a moment. A phone at the same table keeps playing throughout. Mute in one window: the other goes silent at once and its strip shows muted. Roll a die in the window that does not sound: its dice sound there, once; have a player roll: the sound comes from the first window only. Level: U, A (the desktop hosts' windows are in `manual-checks.md`).
19. A player opens the table in a fresh browser tab without clicking; the GM plays a scene's ambience (no music): the player's table strip shows *Ouvir a mesa*; a tap on it starts the scene's sound. Level: U, A.
20. A positional source behind a shut, unlocked door; a player opens the door; the GM, looking at the spot past the door, hears the source as loud as the player does. As GM, two boards in split view, the one on the right looking at a positional source; close the left one: the source keeps sounding. Level: U, A.
21. On a phone or a narrow browser window, open a board with four scenes whose maps are large photographs (4000 px or more), stay on the first scene: the map canvas's `data-map-mb` stays at or under 192; pan to the last scene: its map is drawn after a moment, the first one's comes back when you pan back. On a computer, with a scene map and a token with a picture, drag the window's width below 760 px and back: the map and the token's picture stay drawn throughout, never blank. Level: U, A.
22. In a server table with fog, as GM crop the scene's map card: a player's window shows the crop's part, the fog's squares where the GM sees them (step 42 walks it whole). Turn the card (or flip it in Desenho), open Névoa: the bar says *Mapa girado: os jogadores não o recebem*; a player's window shows no map in the revealed squares. Turn it back: the bar's line goes and the player sees the revealed squares again. Level: S (`tests_board_fog_tiles`, `tests_board_crop`), U, A.
23. In a server table with fog, make a scene of a picture over 16,384 px on a side (for example 20000 × 6000), paint fog: the Névoa bar says *Mapa grande demais para os jogadores* and the status line names the size and 16.384, once (on a phone or tablet the limit is 8,192, so a 9000 × 6000 picture is refused there); paint more strokes: no new download (the network panel stays quiet), the line stays. Level: U, A.
24. In a server table with fog, as GM, with *Mostrar meu cursor aos jogadores* off in *Ajustes da cena…*, measure between two cells a player sees: her window draws the ruler, but not his cursor; measure from a cell under the fog: her window draws nothing. Level: S (`tests_board_ruler.rs`), A.
25. In a board with two scenes, one of them secret, as GM go to the secret scene and press *Chamar todos*: the status says *… não veem esta cena: mostre a cena aos jogadores primeiro.*, and the player's window does not move nor show *O mestre te chamou*; go to the other scene and call again: she is called. Level: S (`tests_table_where.rs`), U, A.
26. As admin, invite someone to a folder; on the link, create an account named like the game master in other capitals (for example "ADMIN"): the page says someone at this table already uses that name and puts the cursor back in *Nome*; type another and the account is made and lands in the folder. Then, signed in with an account named like a member of another folder's table, open an invitation to that folder and press *Entrar na mesa como …*: the page explains that the name is the same at every table and asks a new one; with it the join goes on and Settings › Account shows the new name. Level: S (`tests_display_names.rs`), U, A.
27. With a player invited through a share (a subfolder), roll a note's die: the GM's log names the note by its full path. With `Preparação/Encontros` hidden and a table `^ruinas` in it, put `` `dice: [[Preparação/Encontros#^ruinas]]` `` in a released note and click it as GM: the player's table log shows "1d…" and its total, never "Encontros" or "Preparação"; the GM's log still names the table. Level: S (`tests_table_share_roll.rs`), A.
28. As GM, keep a note `Segredos/Barão` hidden with `motivo: trair o rei`; in a released note put a `base` block with a formula column `link("Barão").asFile().properties`. As a player, open the released note: the column is empty and the base's property menu has no `motivo`. Level: S, A.
29. In a released note write `- Encontro com [[Segredos/Barão]] à meia-noite ^enc` with `Segredos/Barão` hidden; as a player type `[[Nota#^`: the block reads "Encontro com Barão 🔒 à meia-noite". Level: S, A.
30. At a server table (the GM in a browser on a server folder, and the same on a phone at 390 × 844), open a board with a scene and a token and turn Wi-Fi off (or stop the server): a banner over the board says the connection dropped and the board can be read, not changed; try to drag the token, press Delete on a selected shape, ⌘Z and paste an image: nothing changes, the banner pulses and the status says nothing was changed; panning and zooming still work. Turn Wi-Fi on within two minutes: the banner goes and the board is editable again. Repeat, stopping the server for longer than two minutes after a last quick edit: the board is read again and, if that edit had not been written, the status says the last moments' changes may not have been kept. A synced folder on the desktop app still edits its board offline. Level: U (`test/boardDown.test.mjs`, `test/lostCopy.test.mjs`); by hand against a server (no e2e-server spec drops a board's link today).
31. At a table with the GM in the app or a browser and a player in another browser, place three tokens of one note on a scene (Goblin 1, 2, 3) and hide Goblin 2 from the players: the player's board shows Goblin 1 and Goblin 3, never a Goblin 2 nor anything where it stands. Add all three to the initiative list and show 1 and 3: the player's list reads Goblin 1 and Goblin 3, as the GM's. Give a token of a hidden note a public face named *Vulto* twice: the player reads "Vulto 1" and "Vulto 2", numbered over what she sees, not the GM's numbers. Level: S (`tests_token_numbers.rs`, `tests_table_initiative.rs`), U (`test/token.test.mjs`), E (`board-tokens`, `board-token-moves`, `table-initiative`, unchanged).
32. On a server with an admin and two accounts both named "Ana", with different e-mails: give a folder to the first Ana by e-mail in the share dialog: it says only *Shared with …*. Give it to the second Ana: it says *Shared with …* and that there is already another Ana at this table, and she is in the list. Change her role: *Saved.* and the same warning. Repeat on a subfolder, and from the web page's Settings › folder members. Level: S (`tests_display_names.rs`, both grant paths), U (`test/shareClash.test.mjs`).
33. On the Mac app, as GM of a server table with fog, make a scene of a 12,000 × 9,000 picture and paint fog over part of it: the Névoa bar counts the tiles up (2,276) and ends on *Mapa pronto para os jogadores*; a player sees the revealed squares, sharp at full zoom, the rest covered. Then a 20,000 × 6,000 picture: the bar says *Mapa grande demais para os jogadores* and the status line names 20000 × 6000 and 16.384, once; more strokes download nothing. On the Linux app (and the Mac app, to check) a 12,000 × 12,000 picture: either it is cut, or the bar says it is more than this device opens at once; never a blank map for the player. Level: S (`tests_board_fog_tiles`), U (`cargo test -p verso-core fog_tiles`, `test/fogTiles.test.mjs`), A.
34. As a player, open a fogged scene whose map the GM has not prepared: the scene's box says *O mapa desta cena não chegou para você: a cena aparece coberta. …*, and nothing of the map is promised; the same with a map refused for its size. Level: U (`test/fogTiles.test.mjs`), A.
35. On the Mac app (then the Windows app), look at the window's corners: the top-left holds, after the window's buttons, the files button and ‹ › in a pill; the top-right the right panel's button (on Windows, left of minimize). The folder's name is a soft card of its own under the top row, whole. Click the files button: the tree goes, the button and the arrows stay exactly where they were, the tabs start right of them; click it again. Level: U (`test/topRow.test.mjs`), E (`top-row.spec.mjs`), A.
36. Open note A, then note B: ‹ is lit, › dimmed; ‹ goes back to A and dims, › lights; ⌘] goes forward. No pane shows a ‹ › of its own. Hover ‹: *Voltar, no painel em foco (⌘[)*. Level: E (`top-row.spec.mjs`), A.
37. Split the pane (⌘\) and click into the new pane: both arrows dim; open note C there, ‹ goes back in that pane only; click the first pane: the arrows are its history again. Level: E (`top-row.spec.mjs`), A.
38. Each pane's tab bar ends with + and ⋯ only. Open ⋯ with the keyboard (Tab to it, Enter): the pane's tabs first, then *Ações da aba…*, *Abas na vertical*, *Ocultar barra de abas*, *Maximizar painel* (⌘⇧M, with two panes or more) and *Fechar painel* (⌘⇧W) last, apart, in the accent colour. Arrow down through every row, Esc: the focus is back on ⋯. Maximize from the menu: a *Restaurar painéis* button shows beside +; it, ⌘⇧M or the menu's *Restaurar painéis* brings the split back. Level: E (`top-row.spec.mjs`, `vertical-tabs.spec.mjs`), A.
39. Open the right panel from its button: the button stays in the corner, the panel's tabs end left of it. At a table with an unread message, the count sits on that button. Level: E (`top-row.spec.mjs`, `right-panel.spec.mjs`), A.
40. Make the window 1000 px wide: the files button opens the drawer and stays over it to close it; a one-tab note whose title would wrap beside the corner starts below the top row. Level: E (`top-row.spec.mjs`, `narrow-header.spec.mjs`, `frame.spec.mjs`), A.
41. Open a loose file (*Abrir com o Verso*): the arrows are there, no files button. On the phone (390 × 844): the bottom bar and the pane's ⋯ as before (with *Voltar* and *Avançar* inside), no top-row buttons. Level: E (`top-row.spec.mjs`, `desktop-site.spec.mjs`), A.
42. In a server table, make a scene of a picture card and crop the card to part of the picture (no fog). As a player, open the board: the scene shows only the cropped part (from tiles; the GM's bar said *Mapa pronto para os jogadores*), and the picture is not among her files nor opens by its address (`/f/<folder>/<picture>` refused). Paint fog over part of the crop: she sees the uncovered part of the crop, nothing outside it. Change the crop: her map goes covered a moment and comes back as the new crop. Turn the card: the bar says *Mapa girado: os jogadores não o recebem* and she sees no map; turn it back: the crop again. Put the same picture uncropped on the board outside the scene: she gets it whole (it is shown to her). Level: S (`tests_board_crop`, `a_cropped_map_card_serves_only_its_crop_under_fog_and_a_turned_one_nothing`), U (`test/fogTiles.test.mjs`), E (`e2e-server/board-crop-hides.spec.mjs`), A.
43. Turn a scene's video map card (no fog); as a player, open the board: the video is turned as the game master's card is. Level: S (`a_turned_video_map_is_served_with_its_angle`), U (`test/ambience.test.mjs`), A.
44. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 02, 09 and 10 (the window's top row, the arrows, a pane's **+** and **⋯**), the Tour, lesson 20's ruler sentence and its token-number sentence, lesson 26's initiative sentence, the call to a secret scene (item 1 of the call), lesson 24's oracle at a server's table, and lesson 31's *Um nome por pessoa na mesa* bullet changed. Level: A.

## The VTT review round (lessons 07, 20, 24, 26, 27, 29 and 31, 2026-12-22)

Level: S = server, U = unit, E = harness spec, H = harness by hand, A = app. A table on a UniVerso with two players, one on a phone.

1. A player with no tab opens the table's folder: they land on the board the game master is on, their token in view; with the game master on a hidden board, on another board or the table's page. Level: S (`tests_table_where.rs`), E (`player-arrival`).
2. An invitation in a clean browser opens on the new player's form, with *Já tenho conta: entrar com ela* under it; in a browser already used with an account, the sign-in comes first. Level: E (`e2e-server/invite-existing.spec.mjs`).
3. On a phone, open a sheet from the map: *‹ Mapa* beside its name; the browser's Back closes a dialog, then returns, and leaves only with nothing left. Level: E (`phone-table`), A.
4. A token's **⋯**: *Estados* puts a sign inside the square, seen by the players; *Luz* offers *Nenhuma*, *Vela*, *Tocha*, *Lanterna*, *Outra…*; *Duplicar* makes a token on a free cell at full hit points. Type `-9` and `+3` in the hit points: the player's bar follows at once. Two windows pressing − together: both count. Level: U, E.
5. Hold an arrow up to a wall: the token stops there; on touch, tap the map with a token selected: *Mover N m?*, *Sim* walks it. Level: U (`test/walk.test.mjs`), E.
6. Two tokens and a size 2 token on one teleport: side by side, none across a wall; with no room: *Não há espaço do outro lado: o token fica onde está.* Level: S (`board_teleport_tests.rs`), U.
7. A player on a point to a hidden scene, or to a board they do not see: nothing said to them; the game master reads why. A token to another board: *Ana foi para Catacumba*, no *Desfazer*. *Outro board…* › *No meio da cena (um ponto novo)*: the point is made there; points are named by column and row. Level: S, E.
8. *Bloqueia* reads *Tudo*, *Movimento e visão*, *Movimento e luz*, *Só movimento (meia parede)*; a door drawn over a wall cuts it and lets a token through; a door locked by the game master changes on the player's icon at once. Level: U, E, S.
9. A dark scene: what the player explored reads, darker than sight; a token with no light and no darkvision shows *Está escuro: …*. Level: E (`board-dark-scene`), H.
10. Untick *Visão dos tokens* at a table with something uncovered: *Desligar a visão dos tokens?* with *Cobrir tudo e desligar* first. *Deixar de ser cena* asks too. Level: E (`board-vision`).
11. The scene chip's menu › *Esconder esta cena dos jogadores*: marks by the name, in the list and on the frame; the player's file, search and first opening carry nothing of it. The board's only scene: the player reads *Nada para ver neste board por enquanto*. Level: S (`board_secret_scene.rs`), E.
12. A scene whose map picture is hidden, no vision, no fog: the game master has *Mostrar o mapa*, the player reads that the map has not arrived; turn vision on: the player gets it with nothing else done. Level: S (`tests_table_fog_tell.rs`), E (`e2e-server/board-import-to-players.spec.mjs`).
13. *Ver como jogador*: the player's board live, on their token; an act answers *Esta janela é só para olhar*. Level: E (`board-lens`), S.
14. A server folder that is not a table: the scene's settings offer *Aplicar e tornar a pasta uma mesa*. Level: E (`board-no-table`).
15. Rename, then delete, a board the players have open: the tab follows, then says it is gone. Restart the server while typing in a note: the text stays. Level: E (`board-rename`, `link-lost`), S.
16. Release two notes within 20 seconds: one notice. A scene sound playing: the *Música* tab says *Som da cena: …*. Level: U, A.
17. Drop a picture on a board: *Fazer uma cena* beside it, *Pronto* shows the scene whole, *Mostrar…* when no player sees it. Send a note that is a token to the bin: the question names the boards. Level: E.
18. On a UniVerso, open a `.canvas` written by another tool (its keys in another order, or with Windows line endings): *Este board veio de outra ferramenta e não está ao vivo*, with *Pôr ao vivo…*; accept the diff: the notice goes and the other window follows. In the token's dialog, choose players, look at *Só o mestre* and come back: they are still ticked. Take a player's access to the note they have open: the window's foot no longer says *ao vivo*. Level: E (`board-relayout`, `board-token-vision`, `e2e-server/zz-access-scenarios.spec.mjs`).
19. In Tokens mode, right-click a door: *Abrir a porta*, *Trancar*; on an open one, *Fechar e trancar*; on a secret one, *Revelar aos jogadores*. On a phone, hold a finger on it. The player's icon follows at once. Three torches side by side in a dark room: the map is as warm as with one, the faces keep their colours. Level: E (`board-door-menu`), U (`test/lights.test.mjs`), H.
20. The site's wiki is made from these vaults (ADR 0058 points 16–18): import it again in `versomd-site`; lessons 07, 20, 24, 26, 27, 29 and 31 and the Tour changed. Level: A.
21. In Paredes, Iluminação, Som and Teleporte, pick a wall, a door, a light, a sound source and a teleport point: each has the same narrow menu beside it, one thing on each line, *Apagar* or *Remover* last and red, over neither the picked thing nor a token on it; the arrows go from line to line, **Esc** lets go. A point's menu says where it leads. At 390 × 844 each line is a finger's height and the line of help stays in view. *Grade…*: the panel at the right, the map's middle and both handles clear of it. Light and dark. Right-click the map, a door and two picked tokens, open a token's **⋯** and its *Luz*, the scene's chip and its *Clima*, and Névoa's **⋯**: every row has an icon and the words start at one line; *Tirar os 2 do board* is last, after a line, in red. In a base, the views' menu and a column's menu have icons too. Level: E (`e2e/board-picked-menu.spec.mjs`, `e2e/board-grid-align.spec.mjs`); A (look at it in the Mac app).
22. Leave a player's window open with a board not yet opened in it, and put another build of the server in its place (same contract): *O servidor foi atualizado*, with *Recarregar*, once, and a line in the notifications. Open a board that the window never opened: the window reloads by itself, and the board is there in its tab. With the server stopped instead: *O board não abriu: uma parte do Verso não chegou.* with *Tentar de novo*, which opens it once the server is back. Level: U (`test/staleBuild.test.mjs`), E (`e2e-server/server-updated.spec.mjs`), H.
23. Copy a scene (⌘C on its frame), open another board, stay in Tokens or Névoa and press ⌘V, then again with the pointer on the rail: the scene is pasted each time. Level: E (`board-scene-copy.spec.mjs`).
24. *Trazer todos para cá*: a player's status bar says *Esc ou N: Não (ficar onde estou)* only while the question is up. Level: E (`board-rail-play.spec.mjs`).
25. Open ⌘P and type a name no file has: *Nada encontrado.*; add a file of that name from another program or device: it appears in the open list. Move a board's view far from everything: *Voltar para o conteúdo* stands above the search and the hint. Level: E (`quick-files-late.spec.mjs`, `board-back-to-content.spec.mjs`).
26. On a phone (390 × 844) at a table, with a board open and the panel closed, somebody writes or rolls: the tab on the right edge shows the count, and a tap opens the panel at *Mesa* with the message. Level: E (`table2.spec.mjs`).
27. *Mesa* › *Iniciativa*: type a note's name and *Enter*, three times without touching the mouse; with two game masters, one adds an entry while the other types: the words stay. Level: E (`table-initiative.spec.mjs`).
28. On a server, give a player *Vê* of a note with a `[!secret]` block. She opens it in *Leitura*; the game master writes a line in it: the line comes into her reading view in a few seconds, without opening the note again, and nothing of the block does. Level: E (`e2e/note-open.spec.mjs`, `e2e-server/note-open.spec.mjs`).
29. In a token's settings, *Criar imagem do token…* › *Escolher da pasta…*: the box asks *Que figura recortar?* and lists pictures only; *Esc* closes the box and the token maker stays. *Névoa* › ⋯ › *Figura dos jogadores…* asks *Que figura os jogadores recebem?*, the pictures beside the map first. Level: E (`board-token-maker.spec.mjs`).
30. On a server, duplicate a scene that has fog or vision, then give the first one a *Figura dos jogadores…* and take it off (*Sem figura dos jogadores*), a player looking: each change reaches her in a few seconds, with nothing opened again. Level: S (`tests_table_fog_tell.rs`), A.
31. Fields look alike: *Compartilhar…* on a folder (*E-mail*, *Papel*, a person's role), *Mesa* › *Gerar link*, *Copiar link de leitura…* (*Validade*, *Senha*), a sheet's roll that asks for values. Each has one thin line, dark enough to see, and rounded corners. In *Alinhar grade*, **Esticar** stands whole in its line; pressed, it goes under the two numbers; a cell of *0* has a red line. Level: E (`board-grid-align`), U (`scripts/check-ui-shape.test.mjs`).
32. On a server, open a note in a tab and, in another, edit it inside its card or embed; stop the server, type, start it again: the words are in the note once, and typing goes on where it was. As a player on their own sheet, with the game master changing it meanwhile: the words are over the new text. Level: E (`e2e/typed-restart.spec.mjs`), U (`test/roomHandover.test.mjs`).
33. One person presses − twice while another presses it once, the link slow: three points less in both windows. Level: U (`test/collabValue.test.mjs`).
34. In Tokens mode, pick several tokens (**Shift** + click; on a phone, hold the next one): a right click, **Shift+F10** or a tap on one of them opens *Mostrar os 2 aos jogadores* and the rest. Level: E (`board-token-group`).
35. Put a scene inside a group and hide the group: a player with the board open has neither its doors nor any word that its map came; the chip *Os jogadores não veem o mapa de…* does not name it. Level: S (`tests_table_doors_seen.rs`, `tests_table_fog_tell.rs`), U (`test/mapPicture.test.mjs`).
36. Open *Projetos.base* and split the pane (**⌘\**): no word of the table is cut inside, the right edge fades where columns remain, and a sideways scroll shows them; a column made wider by its edge takes nothing from the others. Open *Projeto Alpha* the same way: its title stands on one line. Level: E (`base-cells`, `note-title-words`).
37. *Grafo do cofre*, then close it and open it again: nothing moves after it opens, all of it is in the pane, and each note is where it was. No name covers another; zooming in brings more. Drag *Projeto Alpha*: only the notes linked to it follow. Click *projetos* in the legend: its notes stay lit. With the graph open, create a note that links to another: it comes in. Two fingers on a trackpad pan and a mouse's wheel zooms. Level: E (`graph-still.spec.mjs`, `graph-click.spec.mjs`), U (`test/graphLayout.test.mjs`).
38. *Abrir o calendário* in the ribbon (lesson 12, ADR 0127): back in September 2026 the three projects are on their days. *Novo evento*: a name, an hour, *Repete* › *Toda semana*: it is on every week from that day on, and its note, in the folder the form says, has `date` and `repeat`. Drag one of its days to the day after: all of them move, *Desfazer* brings them back. Its ⋯ › *Não acontece em…*: that day alone goes, and the note gains `except`. *Semana*: drag over two hours of a day, the form opens with both; pull an event's lower edge down. In the field, `hoje + 45 dias`, `10 dias úteis antes de 25/12`, `10/01 a 25/01`; then a text that is no date says so. By keys alone: Tab to the grid, the arrows, Shift with them, Enter. On a 390 px phone the month is small, the day's list is under it and nothing is wider than the screen. As a reader on a server: no **+**, no *Novo evento*, nothing drags. With the server stopped, what was there stays and a line says it may be out of date. Level: E (`calendar.spec.mjs`), U (`test/calendar.test.mjs`).
39. In the app, in the calendar's side column, *Assinar um calendário…* (lesson 12, ADR 0127 item 8): paste a public `.ics` address (Google's holidays of Brazil): its events come in their own colour and do not drag; a click shows the time, the place and the link; *Criar uma nota dele…* makes a note with that date. A wrong address says so in the box. Untick it: gone from this folder alone. In a browser the group is not there. Level: U (`test/calendarIcs.test.mjs`), E (`calendar.spec.mjs`), A.
40. At a table, in a dark scene, a player picks her own token, which carries a torch: *Apagar a luz*, then *Acender a luz*: the game master's window and the others' follow; somebody else's token has neither. With the scene paused it is refused. Level: S (`tests_board_torch.rs`), E (`board-own-torch.spec.mjs`), A.
41. With that torch out, walk the token up to a shut door: the door shows, and opens; a secret door never shows, nor one a square away. Level: S (`tests_table_doors_seen.rs`), U (`board_vision_tests.rs`), A.
42. In Desenho, pick a scene with fog or vision and press *Delete*: a question, which says the players would see what is hidden where a server serves the board; *Cancelar* leaves it. A scene with neither goes at once, and ⌘Z brings it back. Its two buttons, as those of every question, are the same height. Level: U (`test/shownByAccident.test.mjs`), E (`board-shown-by-accident.spec.mjs`, `dialog-answers.spec.mjs`).
43. Move the map picture inside a scene from Obsidian: the game master reads *A grade precisa ser alinhada de novo* and the player's grid goes too; align it: both have it again. Level: S (`tests_board_scene.rs`), U (`test/scene.test.mjs`).
44. As a player who may edit the board, drop a card where the game master has a hidden group: it stays, she goes on seeing it, and nothing says a group is there. Level: S (`canvas_secret`), A.
45. A video map with fog: its still picture (*….poster.jpg*) is in neither the tree nor the search; rename the video and the still goes along. Level: U (`test/videoStills.test.mjs`), E (`video-still.spec.mjs`).
46. The site's wiki is made from these vaults (ADR 0058 points 16–18): lessons 12 and 20 changed again after item 20. Level: A.
47. Drag a token onto another's square: a click takes the one drawn on top, one more the one under it, and the line of help says *Há mais um token neste lugar: clique de novo para passar ao próximo.* **Shift** + a click adds one not picked yet. A double click opens the note of the one picked. With a small token in the middle of a large one, the large one's rim is the large one's. With a finger, the third tap goes to the next, once the buttons are open. Level: U (`test/playHit.test.mjs`), E (`board-token-pile.spec.mjs`).
48. In a token's pill, type `-9/2` and *Enter*: four points less; `-9*2`: eighteen; the same with the **−** beside the field in place of *Enter*. Level: U (`test/tokenState.test.mjs`).
49. With another keyboard layout set in the system (French, Dvorak), the letters printed on the keys change the board's mode, and **1**–**9** pick a wall's kind and an area's shape. Level: U (`test/keyRead.test.mjs`), A.
50. *Música*: play a list and press *Repetir* twice at once: it says *a lista*, and the list goes back to its first track. In *Som*, press **+** of the scene's volume five times quickly: five steps. Level: U (`test/tableSound.test.mjs`, `test/ambienceRejoin.test.mjs`), A.
51. Zoom in until a scene's left edge is out of view, with its grid to be aligned: the notice stands whole inside the board; a player reads it with no button. On a phone, the scene chip's menu scrolls to its last line. Level: U (`test/waitFit.test.mjs`), E (`board-scene.spec.mjs`, `board-head-line.spec.mjs`).
52. A `.canvas` whose file card has `"subpath": "#Título"` (JSON Canvas's field for a part of a file): the card shows that section alone, *Nota › Título* in its head, and ↗ opens the note there; the same with `#^id`, with a PDF's `#page=2` and with a pin. ⇄ to another file drops the part. Enter the card and click its text: the caret is at its heading. Rename the heading in the note: the card shows the whole note under *A nota não tem o título “…”; ela aparece desde o começo.*; a player's card and pin say the note's name alone. Level: E (`board-card-part.spec.mjs`), U (`test/board.test.mjs`).
53. Open a folder's page and make a file in that folder outside Verso: the page's count and list follow the tree's. As a player, open the page of a folder of the table: its table of files is there (never *not found*); the game master gives another of its notes and it comes in, takes all of them back and the tab says *Sem acesso*, *Esta pasta não é mais compartilhada com você*. On a phone, a player's board with a scene opens without *Você só lê esta pasta.* above it, not even for a moment. Level: E (`folder-pages.spec.mjs`, `access-keeps-files.spec.mjs`, `board-nothing-seen.spec.mjs`), U (`crates/verso-server/src/tests_campaign_bases.rs`).
54. On excalidraw.com, put a photo in a drawing beside a few shapes, select all, copy, and paste on a board: the photo is a picture card where it was in the drawing (its file in the attachments folder), the shapes are the drawing. Close the board and open it: the photo is there. Level: E (`board-images.spec.mjs`), U (`test/drawingPictures.test.mjs`).
55. *Ajustes*: at the foot of the list of sections, whatever the section, **Apoie no Ko-fi** opens `ko-fi.com/meioorc` in the system's browser, never in a window of Verso; so does **Abrir o Ko-fi**, first in *Créditos e agradecimentos* and found by searching *kofi*. On a phone the line is under the list. Level: E (`settings.spec.mjs`), U (`test/support.test.mjs`), A (the system's browser).
56. Lesson 36, *Agentes de IA*: with this folder marked, ask an agent *"o que tem data em setembro de 2026?"* and *"escreva para os jogadores o que a nota 22 conta"*: the first names the three projects, the second leaves out the lines under `> [!secret]`. With an agent's program left open from before an update, a question is answered with "open it again", and the app's index stays as it was. The site's wiki is made from lesson 36, which changed (ADR 0058 points 16–18). Level: S (`crates/verso-cli/tests/mcp.rs`, `crates/verso-index/tests/migrate.rs`), U (`test/calendarNames.test.mjs`), A for the agent's words.
57. On a phone, *Ajustes › Servidores*: connect to a server; its folders come into view by themselves. *Abrir aqui* › *Baixar e abrir* › *OK*: the folder is on the screen, not the settings, and no notice of the last folder's sync is over it. End that session on the server (from the account's page, in a browser): the page says *O servidor encerrou a sessão deste celular*, and *Conectar de novo* shows a new code. On a board, pick your token and tap a cell near the foot of the map: *Mover 9 m?* stands at the top, clear of the cell. Level: E (`phone-servers.spec.mjs`, `board-walk.spec.mjs`), A.
58. On a phone, at a table: type `/r 1d20+3` with the keyboard up (no red line under it) and tap *Enviar* once: the roll is in the log and the keyboard stays. Type a word and tap **d6**: a line says a message is typed. On a board, turn the phone: what was in the middle stays in the middle, both ways, and the line of help stands whole above the bar of modes. In a note, the arrow beside *Propriedades* points down when they are open. Level: E (`phone-pass.spec.mjs`, `composer.spec.mjs`, `board-walk.spec.mjs`), A.
59. On a phone: open the list of files, search for a word and press the keyboard's magnifier: the first note found opens, with no keyboard over it. Tap the book mark to edit it: the formatting bar is one row that slides sideways. Type, pause, type: no **Salvar** comes over the text, and the words are in the file (lesson 04). As a player, open the campaign's folder for the first time: the board ends on your token, though it may first show the whole map. Level: E (`search.spec.mjs`, `phone-pass.spec.mjs`, `player-arrival.spec.mjs`), A.
60. With a folder that syncs with a server open, *Ajustes › Servidores* › *Sair*: it asks first, and for a computer at home says it would have to be paired again; *Continuar conectado* changes nothing. *Sair* again and yes: the notice is a warning, *A pasta não sincroniza mais*, never *A sincronização falhou*; *Ir para Servidores* opens the page, and after connecting again *A sincronização voltou* is said. Level: U (`remote/sign_in/tests.rs`), E (`notify.spec.mjs`), A.
61. As the game master on a phone, a scene with vision: tap a token (its view shows), tap it again and open **⋯**; the phone's Back closes the menu, once more the buttons, and the view stays until the token is let go. In Paredes no island of the token's card stands over the map, and the line says *Toque no próximo ponto… ou no último para terminar*. Sign out in *Ajustes › Servidores* and sign in with another account, the folder still open: the board is that account's at once, without starting the app again; the server, found on the network, says *conectado*. Level: U (`tests_sync_access.rs`, `walls.test.mjs`), E (`board-vision.spec.mjs`, `servers-found.spec.mjs`), A.
62. On a phone, open *Tour do Verso.canvas* and tap the title: the sheet with the open tabs comes at once. (Moving the tour still pauses for about half a second when a stop's name comes or goes: its formulas make Chromium load a style of its own that reaches the whole page.) In the command palette, type *zzzz*: *Nada encontrado.* A folder shared with you by a server, its page: the sentence on why it cannot be served is whole. Turn its sync off (*Ajustes › Sincronizar*): *Nova nota* works at once, also for a player. Level: U (`hasRules.test.mjs`, `tests_sync_access.rs`), E (`phone-pass.spec.mjs`, `notify.spec.mjs`), A for the speed.
63. On an iPad, upright and lying: the file list's button and the arrows are whole under the clock; the list's icons start under them. On a phone held sideways, with a camera cut-out: open the file list, its names start beside the cut-out. A board on the iPad: no letter under a tool, no line about a mouse; a d20 thrown there is as big as a real one (`dice3dLook.test.mjs`). Level: E (`safe-area.spec.mjs`), A for the device.
64. In a folder you only read (a player's), press *Novo* over a table: a line says you only read it. A character sheet there has no pencil for its layout. Level: E (`reader-lock.spec.mjs`), U (`statblockStore.test.mjs`).
65. On a tablet: the letters and icons are a little larger than on a computer, and the table's dice fill the panel's width, a finger's size each. *Ajustes › Aparência › Tamanho da letra e dos ícones*: **+** makes the whole app larger at once, and it stays after a restart. Open a board, then the panel at the right: the drawing tools go to a compact bar at the foot, all of them in sight. Level: E (`zoom.spec.mjs`, `table.spec.mjs`, `responsive.spec.mjs`), U (`size.test.mjs`, `toolsFold.test.mjs`).
66. A game master on an iPad, two players, a dark scene: pick a player's token near the right of the map and open its **⋯** and **Luz**: the menu stands clear of the bar of modes, each light's reach read whole. Choose **Tocha**: the map lights at once in his view of that token, and *não vê nada* leaves the status bar. *Chamar* a player who is in a note: *O mestre te chamou para…* goes by itself after twenty seconds of being seen (never while the pointer is in it), and a token's arrival by a teleport is said under it, not over it. *Trazer todos aqui* with the table's panel open over a phone's board: the question is over the panel. Level: U (`tokenHud.test.mjs`), E (`board-hud-rail.spec.mjs`, `board-vision.spec.mjs`, `board-where.spec.mjs`, `board-teleports.spec.mjs`, `board-bring-over.spec.mjs`), A for the device.
67. A player on an iPad (or on a phone), after the game master signed out on the same device: **Settings › Servers**, the address typed as `192.168.1.20:7340`, sign in, **Open here** — a copy of their own is made beside his, with what they may see and no question about files to delete; his says it is another account's. Then a scene with no picture shows its squares, a dropped connection comes back with the messages at the last one, and a track the game master pauses reads **Paused**.
68. Update a server with a note open in a browser: stop it, type a line in the note, start the new version. The window does not reload by itself: it says *O servidor foi atualizado*, with **Recarregar**, and the line is in the note on the server. In the server's log, a version that changes the database says where the copy of the old one is. An app newer than its server, with a scene made on a board of a synced folder: *Sincronização* lists the board (*espera o servidor ser atualizado*), and it goes by itself after the update; made while the board is live there, nothing of it is undone, and its tab says *local — servidor antigo*. Level: S (`tests_compat.rs`, `db/tests.rs`), U (`test/boardDown.test.mjs`), E (`e2e-server/server-updated.spec.mjs`), A.
69. A folder synced with a server that is a table, its folder *Notas* shown to the players and one note in it hidden. With the network off, rename the hidden note and change a word in it, and make a new note beside it; network on: both are on the server with the padlock (*na dúvida*), and a player's list has neither. Make another new note in the synced folder now, with the network on: it has the padlock too, until *Acesso…* shows it. Edit an open note there: a player still sees it. Make a note in a browser's window on the server, and drop a picture on an open board from the app: a player sees both. *Duplicar* on the hidden note: the copy has the padlock, and so do *Salvar esta nota como template* and *Copiar como nova nota* of a version in *Histórico de versões*. With the network off, delete an open note and give the hidden one its name; network on: that name has the padlock, and leaves the player's list. A hidden folder duplicated in the Finder (*Segredos cópia*), then a new note put in the copy: both have the padlock. With the network off, rename a hidden folder in the Finder; network on, then a new note made in it in Verso: all of it has the padlock. *Converter em board* on a hidden drawing of the Excalidraw plugin: the board has the padlock. Delete the hidden note and make a new one with its name: it has the padlock, until *Acesso…* shows it. In a table that is a folder of a larger one, whose other notes someone else reads: drag a hidden note out of the table: refused, *mostre antes, ou deixe na mesa*; do it in the Finder of a computer that syncs: the note stays in the table on the server, and the sync's window says why. Rename it there and write in it: it still waits. Put it back in the table's folder: it goes, with the padlock. Take one that waits out of the synced folder in the Finder, let it sync, and put it back: it waits again. With an app of 0.9.0-beta.4 on the same table, make a note: it has the padlock. With the network off, move a hidden folder out of the table and make a note in it; network on: both wait. Rename the table's own folder in the Finder: the table has the new name, its padlocks as they were. A picture shown in a note the players see, deleted and restored from *Lixeira*, is seen in the note again by a player. In the game master's file list, the other notes of *Notas* have no padlock, and each one's menu says *Acesso… · 2 veem*; in *Mesa* › the players, *Vê* counts them. Level: S (`tests_sync_came.rs`, `tests_sync_came_from.rs`, `tests_sync_came_ways.rs`, `tests_sync_came_out.rs`, `tests_sync_came_back.rs`, `tests_access_came.rs`, `tests_access_came_from.rs`, `tests_access_taken.rs`, `tests_access_outside.rs`, `tests_access_doubt.rs`, `tests_access_gaps.rs`, and any order of such actions in `tests_sync_hidden.rs`), U (`test/campaignFolder.test.mjs`, `test/offlineEngine.test.mjs`, `test/offlineSync.test.mjs`), E (`campaign.spec.mjs`), A.
70. At a table served by the app, with a player writing in a note in a browser: put the computer to sleep, let her type a line, wake it. *A mesa está offline* closes by itself or by **Tentar de novo**, the page does not reload, and the line is in the note. Level: U (`test/localTable.test.mjs`), E (`e2e-server/server-updated.spec.mjs`), A.
