---
title: Running a Table
date: 2026-10-22
tags:
  - rpg
  - server
status: active
---

# Running a Table

A **table** is a campaign folder on a UniVerso (Verso on a server of your own, [[31 - Verso on a Server]]): you, the game master, invite the players to it alone, and each note stays **hidden** until you release it. None of this is written in the notes: what is released, which names are secret and who may edit is kept in the server's database, so a synced file, or one opened in Obsidian, is an ordinary note.

Only the folder's owner does this, on a folder of a server or on a folder of this computer **synced** with one ([[31 - Verso on a Server]]): the game master can run the session from the desktop app, with the local folder, while the players use the browser or their own desktop app on the server's folder. With no connection (or with sync paused) the table is unavailable and the **Table** panel says so; it comes back by itself when the connection does. On a folder of this computer alone there is no table, and none of this shows — unless that Verso itself turns into a server and you sit at the table ([[30 - A Table over the Internet]]): then it is the same table, with the same **Table** window and the same invitations.

---

## Make the folder a table

1. With the folder open, the **Table** panel has the **Make this folder a table** button (only for the owner of a server's folder that is not a table yet); after it, **Open the Table window**. The same open folder can hold as many tables as you like, one per subfolder, **and each table has its own conversation** (the **Table** panel follows the open note and says *Table: name*, see [[25 - The Table]]): every folder that is a table gets a **Table** badge in the list, which for the owner opens *that* table's window; players see the **Table · player** badge, which shows what they can do there (read the released notes and edit the ones granted to them in that table, as links) and has no settings. The button beside the folder's name follows the open note: **Table: name** of the table that holds it, or **Tables (N)** with a list when the note is outside all of them. It also works with a right click on a folder › **Make this folder a table**, or, for the whole folder, on the list's background › **Make the whole folder a table**. In a folder only on this computer the panel says why there is no table.
2. The **Table** window opens. Every note of the folder, the ones already there and the ones you make later, starts **hidden**, with a padlock in the list.
3. To go back: **Undo table** in the same window, or in the folder's menu. The files never changed.

A game master may have several tables, one folder each.

---

## Invite the players

In the **Table** window, **Invite players › Make link** makes a single-use link, good for 7 days, that gives **reading** of this table and only it: whoever accepts sees the table's folder and nothing above or beside it. **Copy the link** and send it.

On a UniVerso, someone with no account yet is invited by whoever runs the server, and also by a game master the admin gave the **creates folders** power, into the tables of her own folders: her invitation always reads (**reads**), she has at most **20 invitations waiting** at once, and the account made from it cannot create folders. If the admin takes **creates folders** away from her, her invitations still waiting end; whoever already accepted stays. Someone who has an account comes in through the folder's **Share…** ([[07 - Files and Folders]]). And someone who already has an account on this server, from another table, **accepts the link with the account they have**: on the invitation page, if already signed in, the button is **Join the table as** their name (**That is not me** signs out); if not, the page opens on the new player's form, with the link **I have an account: sign in with it** below, which asks for the e-mail and password right there (a browser already used with an account starts there). No second account is made, and an invitation made for an e-mail serves only that account.

**Table open** is a **switch** at the top of the window, with a **Open** or **Closed** badge, and it takes effect at once: there is no save button. Off, players cannot open the folder and whoever is inside leaves; you always can. **What a player sees:** in the folder's place, "The table is closed by the game master. You get in when it opens.", with **Try now**; the app tries again by itself now and then, and the player gets in as soon as you turn the switch on. For you, the Table button beside the folder's name says **Table (closed)** while it is off, so you never forget anyone outside.

A table you **took to the other server** (the computer or the UniVerso, see [[30 - A Table over the Internet]]) stays closed here for good: a player who opens it reads *The table moved to another server. The game master took this table to another server. Ask them for a new invitation.*, with no retry, and the switch does not reopen it. **Undoing** that old table takes out the players it had.

The window is made of cards: **Invite players** (the link in a field, with **Copy** and the day it expires), **Players** (a table, see [[#Who can do what: the players table]]), **Notes** (how many are released and how many hidden, with **Release everything** and **Hide everything**, which apply to the whole table) and, folded, the limits under **Advanced**. **Undo table** sits at the bottom, red and quiet, and asks first.

**On the folder's page** (the one that opens when you click the folder's name) the table becomes a thin line right under the title: **TABLE ● Open · 2 players · 3 online**, with **Access…** (the folder's access dialog), **Invite**, **Open the Table** and the gear of **Table settings**, which opens the whole window, where the **Table open** switch is. Below, the count: how many notes the players see and how many are yours alone. On a folder that is not a table yet, the line is just the **Make this folder a table** button. A player sees one line, **TABLE ● Open · 3 online**, and the **Join the Table** button.

---

## Release bit by bit

- Right-click a note, a board, a file or a folder › **Access…**. A list opens: the **Whole table** row and one row per player, each with a choice, **Does not see**, **Sees** or **Edits**. Hidden is the table's default: whoever is on **Does not see** does not know the note exists. On a note, each choice takes effect at once and the footer says **Saved ✓** with **Undo**; the **Whole table** row is the default for whoever joins later, and under each player's name is where their access comes from: **follows the table**, **follows the folder** or **own access**.
- The same dialog opens from the people icon in any file's title, and on a selection of several files (**Access for N files…**). In the **Table** window, each player's **Sees** or **Edits** number opens their list, with the same control on each file.
- **A folder** applies to everything inside it, files and subfolders. The folder's dialog has **Cancel** and **Apply** in its footer, and says **Changes N files** before you apply. To release or hide the whole table, choose **Whole table** as **Sees** or **Does not see** in the root folder's dialog and apply.
- **Exception:** after the folder is applied, a single file can have its own access, different from the folder's. The folder's dialog shows a line, **N files with own access · View**, which opens their list with a search; **↺ Follow** sends one file back to the folder's access, and **Follow the folder in all** sends them all back (it asks first). If you change the folder and there are exceptions, the dialog asks: **Keep** (the default) or **Follow the folder in all**. A file that comes into the folder from elsewhere keeps the access it had, and shows among the exceptions. The **copy** of a hidden note is born hidden too, and so are a template made of it and an old version brought back from its **Version history**. In doubt, Verso hides: while the table hides anything, a **new note that comes from a synced folder** waits with the padlock until you show it, and so do a new board, a new folder, a note you bring to the table from elsewhere, and one you rename and edit before the sync. A note only edited, or only renamed, stays as it was, and what you create in a window on the server follows its folder. Pictures, sounds and PDFs follow their folder too, unless something hidden was changed in that same sync. A new note with the name of a hidden one that is in the Trash waits as well. A device whose Verso is older than the server's does not say where a new file came from, so its pictures wait with the padlock too: update it. And a hidden note **does not leave its table** for a place others read: Verso refuses it and says why. Show it first, or leave it at the table. On a computer that syncs, the file stays there alone, with the reason in **Settings › Sync**; in doubt, a new file outside the table waits the same way. Put it in the table's folder and it goes, with the padlock.
- In the tree, a small mark beside each file shows its state for you: the padlock for what is hidden from the table, the pencil for what some player edits.

So a player's **journal**, a **clue only one character got** or each player's **sheet** are just a note with **Sees** or **Edits** for them: there is no separate feature. Giving **Edits** to a player who did not see the note yet **adds** them to those who do, and the status line says so.

A hidden note does not exist for a player: it is in no list, and asking for it answers as asking for a note that never was. Images and files only show if a **released** note shows them. The `> [!secret]` blocks ([[22 - Dice and Random Tables]]) still hide a piece of a released note.

---

## Who sees this note

Inside the note, beside the star, there is a **users icon with a number**: how many players see this note. Hover it (or tap it, or focus it with Tab and press Enter) to open the list: for you, **every player at the table**, with **Sees**, **Edits** or **Does not see** (the icon and the word, not only the colour) and a **Change access…** shortcut that opens the note's same dialog; for a player, only **who sees the note** ("You, Bruno and the game master" or "The whole table"), never your controls. **Esc** closes it and the focus goes back to the button; on a phone the list opens as a bottom sheet with a button to close it. The icon only shows on notes of a table that already has players.

---

## A link to a note that has not appeared yet

In a released note, `[[Baron]]` to a hidden note reaches the player as **Baron 🔒**: the text, no link, so they know something is there. With an alias, `[[The Baron's Betrayal|a rumour]]` becomes **a rumour 🔒**. An embed `![[Crypt]]` becomes "🔒 (not revealed yet)". The path, a section's title and a `^id` are never sent.

When the name is already a spoiler: right-click the hidden note › **Secret name**, and every link to it becomes ▒▒▒▒, always the same length. A **board** card for a hidden note also arrives as a locked card. Once the note is released, links work for everyone. On a board, the pin of a note not released is a lock with *not revealed yet*.

---

## Who edits

By default players only read what is on **Sees** for them. In the note's **Access…**, setting a player's row to **Edits** makes them one who edits it (their sheet, or a note of the whole table if the **Whole table** row is **Edits**). Whoever edits the note sees it, and reads it **whole**, with its secret blocks and links as you wrote them: if there is a secret in it, do not give it to anyone.

Whoever edits can **drag any roll or message** from the [[25 - The Table|Table]]'s chat into the note, and the same on a board, where the card comes in as text. A player who edits a board edits it **live**, and sees only what they are allowed to: cards of files they do not see show locked. A player who only **sees** a board follows it **live** too: the cards you move and the drawings you make appear on their screen at once, and their window says **reading only** — they change nothing, and are sent nothing of what they do not see (not a text card's secret blocks, not a change to a secret pin). So hide what you mean to hide before you put it on the board.

Whoever edits a **folder** of the table edits everything they see inside it and **renames** what is in it; **creating** notes and boards depends on the rights below. Whoever edits a file also puts images into it. Nobody but you deletes or moves; the server checks this at every door (the window, the editing room, the synced device).

---

## Who can do what: the players table

The **Players** card is a **table**, one row per player, with columns for what each can do:

| Column | What it shows |
|---|---|
| **Player** | the avatar, the name and a green dot while they are at the table |
| **Sees** | how many notes are released to them; click the number to open the list, each note a link |
| **Edits** | how many notes they may edit (the ones you set to **Edits** in **Access…**); click to see which |
| **Rights** | how many of the four rights you gave them; click the number to open the **four switches** |

By default a player only reads and types text in the chat: the four rights start **off** and you turn them on, one player at a time, or with the **All players** boxes just under the table, one per right, which show "mixed" when the players differ:

| Right | What they can then do |
|---|---|
| **Images** | send an image to the [[25 - The Table|Table]]'s chat |
| **Files** | send PDFs, audio and other files that are not images, to the chat and into a file they edit |
| **Creates notes** | create notes, bases and folders inside a folder they edit |
| **Creates boards** | create boards and drawings inside a folder they edit |

**Editing** a file already covers the rest, with no right at all: the player puts a **new image** into it (the server writes the file, with the usual checks) and **renames** it inside its folder. They never delete, and moving a file to another folder stays yours; a moved file keeps the access it had. Editing a **folder** without **Creates notes** or **Creates boards** is editing and renaming what is in it, not adding to it; when the player tries, the window says which right is missing ("The game master has not given you the right to create boards.").

Each switch saves at once and says **Saved** beside itself; a screen reader reads "Ana can create notes". On or off, the player's window learns it **at once**: the attach button, paste and drop appear or go, with no reload. The server writes the file, with the usual checks (the type by the bytes, never SVG, a page or a script, the table's size limit, the folder's quota); it makes no difference whether the player came in through a share or is a member of the folder. A new image put into a note or board she edits goes to an `assets` folder beside the file (made if missing; `assets 2`, `assets 3`… if the name is taken by something she does not see), and whoever sees the board or the note sees the image, and only those people. The chat keeps storing its images in the table's attachments folder. You, the folder's owner, can always do everything. On a phone each player is a slim row, and the rights open under it, no sideways scroll. All of it by keyboard: Tab, Space on a switch, Enter on a number.

**Co-game master.** Under each player's four switches there is a fifth that is not a right but a **role**: **Co-game master**. On, the person sees **everything you see at that table** (hidden notes, secret blocks, walls, doors, the whole initiative, the board's hidden elements) and **runs the game** with you: edits inside scenes, moves any token, opens and shuts doors, works the initiative and brings everyone to a place on the map. They do **not** change who plays or the access, do **not** pause the scene, do **not** upload the fog's maps, do **not** delete the table or the folder, do not move or delete notes, do not see the secret rolls and do not open or end sessions. Being an **editor of the folder** does not make anyone a co-game master: whoever edits the folder stays a player at the table, and only you mark the role, one table at a time. The player sees their role: **Co-game master** beside their name in the list and a line on the Table dashboard. If you unmark them, their window **goes back to a player's at once**, even with a board open. A **closed** table shuts the door on them too: only you reopen it.

---

## Playing: the table's dashboard

When you open the page of a folder that is a table (the button at the end of the folder's row, or a click on its name), the **Table dashboard** sits just under the **TABLE** line: the campaign's home page.

- **The session.** *No session yet.*, or *Session 3 under way · since 15/11 20:00*, or *Last session: Session 3 · 15/11 23:10*, with **Open the note**. For you, **Open session** makes the note `Sessions/Session N — date` inside the table's folder (from the campaign bundle's session template when the folder has one, [[24 - Oracles and World Building]]) and marks the [[25 - The Table|Table]]'s log: *Session 3 began*. **End session** gathers that session's rolls and messages into a **Recap** that you edit before **Write into the note**; **Not now** leaves the note as it is.
- **Next session.** A free line you write and **Save** (*next: Saturday, 8 pm*, or anything you like): the players read it here. Empty, it does not show. It is no date and no reminder.
- **The table.** **Open the Table**, the **quick dice** (d4 to d20, rolled at the table) and the last five lines of the log.
- **New**: the notes released to whoever looks, newest first. **Sheets**: each note only one player edits is that player's sheet. **The group's**: what the whole table edits.
- **Only you see:** **Hidden**, the notes nobody sees yet, each with **Release**, and **Release all**; the eye of **Show to the table** on each note; and **See as player**.

Each player sees their own dashboard: the server builds each list for whoever looks, and a note they do not see is on no line — not in the session, not in New, not in Sheets.

**Show to the table.** On the dashboard, or right-click a note, picture or board of the table › **Show to the table**: a card appears over the window of every player who sees that file, with **Open** and **Close** (Esc closes it too); on a phone it comes up from the bottom of the screen. If the note is hidden, Verso asks first and, with **Release and show**, releases it to the whole table, then shows it. The status line says how many players it reached.

**New notices.** When you release notes, each player who gained some gets **one notice** (releases made within 20 seconds join into one): *New: Lighthouse diary was revealed*, with **Open**, or *5 notes revealed* for a **Release all**, with **See on the dashboard**. It is the **Reveals** kind in Settings › Notifications. Whoever gained nothing gets nothing, not even a number.

**See as player.** On the dashboard, **See as player** › a player's name opens another window with the table **exactly as they see it**: their notes, the locked links, the board without its secret pins, their dashboard. The server builds it, through their eyes; the window is **view only** (it writes, rolls and sits at the table for no one) and lasts an hour. A strip at the top says *Seeing as Ana: view only*. The board in that window is theirs, live, with their sight, what they explored and their doors, and opens on their token; trying to act answers *This window is view only*.

**Reveal a secret pin.** On a table's board, select a pin marked **Hidden from readers** ([[20 - Board and Relations]]) › **Reveal…**: **To the whole table** takes the secret mark off (it is in the board's file, and shows in Obsidian); **To chosen players** ticks one player at a time, and only they see the pin over the board — this is kept on the server, and the file does not change. A player sees the pin's note only if that note was released to them too.

**Initiative.** In the **Table** panel, the **Initiative** section is a list of characters **in the order you decide**, each with an **already acted** check (a player sees only a mark). There are no rounds, turns, delay or built-in roll: you roll with the table's dice, as always. Add a token with the **Add to initiative** button in the board's token list ([[20 - Board and Relations]]), or type a note's name; order with each row's arrows (or **Alt** with the arrow keys: a screen reader says the place) and **Clear the checks** starts the list again. Ticking a check writes nothing to the log. Each entry starts **hidden**, unless it is a player's own sheet; the eye shows or hides it for them. A player sees **only the shown entries, in order**, by the token's **public face** (never the name of a note they do not see), with no positions or count of the hidden ones; a token comes with its number on the board, the one you see (*Goblin 3*, even with *Goblin 2* hidden); a hidden entry's check is not shown. A shown entry of a hidden note with no public face stays hidden. The list is kept on the server, one per table; a folder only on this computer has no table, so no initiative. Hiding a token with the eye, or its scene, also takes its entry off the players' list (the owner of a token keeps theirs).

**Bring everyone here.** On a table on a UniVerso, the **Bring everyone here** button (in the line above the board, in the scene's chip or at the rail's foot; on a phone, in the bar) moves the **view of everyone** who sees the board to the place you are looking at — or to the **selected card**, with a margin. It is for giving focus or showing something. Each player is sent only a **rectangle** of the board, never an item's name or identity: what is hidden from them stays hidden at the place they are taken to. Each player first sees *The game master is bringing everyone here*, with **No** and the seconds: **No** within 5 seconds keeps them where they are, and with no answer the camera **glides** there (with **reduced motion** on, it **jumps**), to the place you called; **Back to where I was** returns the camera; the notice goes by itself after twenty seconds of being seen (**×** dismisses it sooner). No one is stuck: each keeps moving their own view afterwards, and a drag in progress waits until the finger is lifted. Only the game master can; a player has no button. A hidden card is never the place: the button uses what you are looking at.

**A window for the players' screen.** On a table on a UniVerso, the **Player window** button (in the line above the board, next to *Bring everyone here*) asks for **a player** and opens, in **another browser window or tab**, the scene you are looking at **as that player sees it** — for a TV or a second screen the table looks at. It shows **the board itself** as that player is served it, read-only, in Tokens and with no rail (you can only pan and zoom); it has **no way back**, no editing, no dice and it does not sit at the table as that player. **Full screen** is a button (or **F**). What it shows is **what the server serves that player**, not your board filtered by the page: a hidden card, a note's name or a token with no public face is nowhere in it, not even in its source. It **follows Bring everyone here**, with no question: you look at a place, you bring, and the screen goes there (with *reduced motion* it jumps). Until a scene is served to that player it says *Waiting for the game master to show a scene…*. The window lasts an hour, like *See as player*. It is for a table on a server: a folder only on this computer has no players to choose, so no button.

**Moving your token.** A player moves **their own tokens**: the tokens of a note they **edit** (their sheet), inside a scene — even on a board they only *see*. Opening the table's folder with no tab, she lands **on the board the table is playing, in Tokens**, with the camera on her token (see [[20 - Board and Relations#The mode rail]]): there a **drag** moves the token (and **My token**, on her rail, brings the camera to it), and the **arrows** or **W A S D** move the selected token **one cell** a press; on a hex map **two keys together** reach the slanted cells — **W+D** the north-east, **S+D** the south-east, **W+A** and **S+A** the other side, and the arrows alike (**↑+→**), on a flat-top and a pointy-top grid; **Esc** lets it go. A **drag** drops it on the grid where you let go. The same keys work while no text field is being typed in; the rest of the board is the game master's. Only the token's **place** moves — never its size, its note or its face — and only **inside its scene**: going to another scene is the game master's. Every move goes to the server, which checks it against **every wall**, seen or not, and the **shut doors** (an open door lets it through): a move that would cross one is **refused whole** with one word, *Blocked*, and the token stays where it was — never where the wall is. Several presses go **one at a time**, and the first refused drops the rest. Other tokens never block yours. Dragging a token that is not yours moves the map instead and says *That token is not yours.*; one who only sees the board, erasing a stroke that is not hers, reads *That stroke is not yours.* A drag is not shown to the others until you let go. The game master and a co-game master move any token. Whoever edits a note moves its tokens: the **Access** dialog of a note says so. Holding an arrow walks square after square until a wall or until you let go, and the view follows. On a touch screen, a tap on the map asks **Move 9 m?** and walks there when you say **Yes**.

**Pausing the scene.** At a table on a server, the game master's **Pause the scene** (a switch in the line above the board, for the scene you are looking at, and also in the scene chip's menu) stops **every move and change of the players inside the scene** until **Go on with the scene** (the paused-scene banner shows only to who has a token in it): the server refuses them with one answer, *The game master paused the scene*. You still move anything. Every viewer is told in words at the top of the board, under its tools — *Scene paused by the game master* — and a screen reader hears it politely. **Dice, chat, reading notes, editing your own sheet** and a click on a token's bar are not paused. The pause is kept on the server with the doors and the initiative, never in the board's file. A co-game master does not pause. **Alone in a folder of this computer** (no table) you pause too: the scene shows *Scene paused*, a teleport into it does not carry the token, and this app's other windows on the folder (one on a TV) show the pause; it is kept in this app, never in the board's file.

**Notes on the map.** Inside a scene every player at the table may **annotate** — one who **edits** the board and one who only **sees** it alike: draw (a free stroke, a rectangle, an ellipse, a diamond, an arrow, a line), write a **text**, or drop a **note's card** from the file list — to remember the trapped door or point at the corner where the bandits hid. The players' annotations are **free among the players who edit the board**: any of them moves, changes or deletes any annotation, even one a friend put and forgot; one who only **sees** the board changes or deletes only what she put herself (the server refuses the rest with *You only see this board: you change or delete only what you put there*). The server writes down **who put each one**, from your session (never from your window), to tell the players' annotations from the game master's things; it tells no player whose anything is — only one who only sees the board is told which ones are **hers**, so that her eraser takes them after a reload too. The map, the walls, the tokens (beyond moving your own) and the game master's own drawings and cards stay his: a change of one is refused with *Inside the scene players change only what players put there*. If you only *see* the board, it lets you draw while a scene lets players annotate, and only there: what you draw outside every such scene goes from your board at once (*You only see this board…*); a text card with words you are not shown moves, but its words stay. Everyone who sees the scene sees the annotations, but a **note's card** is shown to each person only if they may read that note — **its title included**; the others see the locked card every hidden note has. An arrow that ends on one of the game master's drawings changes it too, and is refused: hold **Ctrl** (**⌘** on a Mac) while drawing it so it does not stick. Annotating is refused while the scene is **paused**. The game master's scene dialog (**Grid** › **More of the scene…**) has **Players may annotate here** — on by default; off, only he changes anything in the scene — and **Clear the players' annotations**, which says how many there are, asks first, and deletes only the players' ones.

---

## The table's limits

Under **Advanced: the table's limits** (folded; each field saves when you leave it or press Enter, and says **Saved** beside itself): how many entries the [[25 - The Table|Table]]'s log keeps (1,000 to 200,000; 20,000 at first) and the size of a file on it — image, PDF or audio (1 to 30 MB; 10 at first). Past the log's limit, the oldest that are not pinned go. Each table has its own log and its own limits: setting one does not change the other.

---

Previous: [[25 - The Table]] · Next: [[27 - Sound and Music at the Table]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
