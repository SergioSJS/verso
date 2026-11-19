---
title: Board and Relations
date: 2026-09-30
tags:
  - board
  - canvas
  - relations
status: active
related: "[[projects/Project Alpha]]"
---

# Board and Relations

A **board** is a `.canvas` file — the same format as Obsidian's canvas — drawn with Excalidraw. Open the [[Demo Board.canvas]] to see it: the folder's notes show up as cards, with their content; a group gathers the projects; arrows connect one card to another; and you can draw freehand on top of everything.

![[Demo Board.canvas]]

---

## What you can do on a board

- **Put things on it** with the **Insert** button, in the board's toolbar (where the picture is; on a phone, these items are in **⋯ › Board**, and the drawers open from the tabs on the edges — see [[29 - Verso on Phone and Tablet]]): *Picture or PDF from the computer…* (copied into the attachments folder — you can also drop or paste a picture onto the board), *Note or file of the folder…* (any note, picture or PDF — or drag a file from the tree onto the board), *Text card* (Markdown), *Web link…* (an address, which only opens with a click) and *Web page…* (the live page inside a card, from a site you allowed — see [[19 - Web Pages and HTML]]). In the same menu, *Loose arrows* makes new arrows not attach to cards — holding `⌘` while drawing does the same.
- **Pictures** show up as just the picture, with no frame or title; when selected, the **Open**, **Swap file…** and **Crop** buttons appear at the top right. **Crop** chooses the part of the picture the card shows, by dragging the corners — the picture's file does not change, and **Restore original** undoes it.
- **Connect cards**: with Excalidraw's arrow tool, draw from one card's edge to another's. The arrow becomes a canvas edge, which Obsidian shows too.
- **Draw freely**: shapes, freehand strokes, loose text and loose arrows are kept in the same file, under the `verso` key. Obsidian leaves that part intact when it edits the canvas.
- **Read and edit inside a card**: a double click on a note card goes into it — you can read and scroll the note there — and one more click on the text edits it, without leaving the board; `Esc` leaves. The ↗ in the card's corner (or `⌘` + double click) opens the note in a tab, and the ⇄ swaps the card's file. On a text card, a double click edits the text.
- **Maps**: select a picture and use **Use as map** (in the corner tools): it locks, goes to the back and gets marked, so it never moves by accident — **Stop using as map** is in the *Outline*, under *Maps*. Drag a note from the tree onto the map, or use **Pin a note here…**: a **pin** appears, a mark with the note's sticker and name that keeps its size at any zoom; a click opens the note, and resting the pointer over it shows the note in a card. **Send to back** and **Bring to front** work for any card. A large PNG is cut into tiles and opens fast, even on a phone. On a map, as on any board, a card can be **Hidden from readers** on a UniVerso — see the padlock and **View as a reader**; it is not encryption: anyone with the file, and Obsidian, sees the card. The map is still a `.canvas` that Obsidian opens, with the picture and the pins as cards.
- **See it as a list**: the *Outline* button shows groups, cards and connections in a list you can walk through with the keyboard.
- **See the JSON**: the *Text* mode, in the tab's corner (on a phone, in **⋯ › Board**), shows the file as it is.
- **Learn to draw**: the [[Board Training.canvas|Board Training]] teaches Excalidraw lesson by lesson, and [[21 - Drawing on the Board]] gathers the tools and shortcuts.
- **Create a board**: **New board** in the palette, in the menu of the **New note** button (`+`) in the ribbon, or in a tree folder's menu. It is born as `Untitled.canvas`, in the folder set in **Settings › Board › Folder for new boards** (empty: the root).
- **Export**: **Export image** (`⌘⇧E`, or the board's ☰ menu) — **Format** PNG or SVG, **Scale** from 1× to 3×, **Background**, **Dark** and **Selection only**; then **Save in the folder**, **Save to Downloads** or **Copy**.
- **Lost card**: if a card's file disappears or is renamed outside Verso, the card shows *Not found in the folder*; a double click on it, or **Swap file…**, points the card at the right file.
- **Settings › Board**: open a `.canvas` as a board or as text, open showing everything or where you left off, the stroke of new shapes (hand-drawn or clean), the font of the drawn text, the grid, what a double click on an empty spot makes (**Text card** or **Drawn text**) and the folder for new boards.

> [!NOTE]
> Opening a board never rewrites the file. When saving, Verso changes only what you changed and keeps the layout Obsidian writes in — a `git diff` shows only the line of the card you dragged.

---

## Scenes and their grid

A **scene** is a group of the board (a *frame*) with a game **grid** over the map: square, hex with a point up, or hex with a flat top.

1. Select a group, or a loose picture, and use **Make a scene** (in the corner tools; on a phone, in the bar that shows with the selection). A picture gets a group round it.
2. In **Grid…** — on the **scene's bar**, one row fixed above the map, the same place in Prepare and in Play (it never covers the map): **▶ Play · Walls · (eye: show walls) · Fog · Grid… · Pause · Ruler · Bring everyone · Player window**, each an icon and a word; in a narrower pane only icons (the words show on hover), and narrower still (a phone, a sheet beside) the first four and the rest behind **More**, in the same order — choose the grid and the **cell size** — from the centre of a cell to its neighbour's. To lay the grid on the map's drawing: **Cells across the map** and **Fit**, or **Align by clicking on the map** (a corner of one cell and its opposite corner; on a hex grid, the centre of one cell and a neighbour's), or type where it starts in **x** and **y**.
3. Say what a cell stands for (**5 ft**, **1.5 m**…), whether diagonals count 5-10-5, whether cells carry numbers (**A1** on a square grid, **0101** on a hex one) and the lines' look, which comes first in the dialog: **Show the grid**, the **width** (*Thin* is one pixel of the screen, crisp at any zoom), the opacity and the colour — automatic (one line, light over a dark map and dark over a light one, always at the least contrast of 3:1 against the map), dark, light or a colour of yours.
4. With **Snap** on, a card you let go inside the scene snaps to the grid: its corner on a cell's corner on a square grid, its centre on the cell's centre on a hex one. Excalidraw's own grid turns off while a scene shows its own, so there are never two.

The scene keeps **what it was aligned on**: the group's size, where the map picture lies inside it and which picture it is. If the map moves or changes size inside the scene, the group changes size, or the picture is replaced — here or in Obsidian — the grid **goes and the scene says** *The grid needs aligning again*, instead of showing a crooked grid. **Follow the map** takes the grid along with the map; **Keep the grid where it is** accepts it as it is. Moving the whole group moves everything together, and the grid stays right.

A map imported from Watabou arrives as a scene already: the dungeon's frame, or each floor's of a house, with the grid on the generator's cells. The grid also goes into the board's exported picture.

### The ruler

In a scene with a grid, everyone who sees the board has a **Ruler** (on the scene's bar; on a phone, **Ruler** in the Board section of the ⋯ sheet). Turn it on and a bar shows at the top.

1. **Drag** from one cell to another: the ruler goes from the middle of a cell to the middle of the other, and the label at the end says the distance in the scene's units (*20 ft*). The bar says the cells and how many points.
2. **Tap** to add a corner: the ruler measures round it. A drag from somewhere else starts a new ruler. **Remove the last point** takes back a corner, **Clear** puts the ruler down, **Done** turns the ruler off (while it is on, the board's own tools wait; pan with the wheel or turn it off).
3. With the keyboard: **Tab** to the ruler, the **arrows** move the last point one cell (**Shift**: five; on a hex grid six directions, the up and down arrows go to the right and, with **Alt**, to the left), **Enter** fixes a point, **Backspace** takes the last away, **Esc** clears it. A status line says the reading for a screen reader.

It counts cell to cell by the scene's *Each cell is* and *Diagonals*: on a square grid 5-10-5 makes every second diagonal cost two, *same as straight* counts a diagonal as one and *true distance* measures the straight line; on a hex grid it counts hexes. The ruler is a **presence**: the others on the board see it as you make it, in your colour, and it is never written to the file. On a UniVerso a player sees a ruler only on a scene they are served. Kept measurements and area templates (cone, circle) come later.

On a UniVerso, inside a scene **only the game master changes anything**: a player sees the grid, but moves, deletes or adds nothing in it (moving their own token comes later). What a scene keeps for the game master — fog and walls, when they come — never reaches the players. In Obsidian a scene is an ordinary group; its data is under the group's `verso` key, which Obsidian ignores.

### Tokens

A **token** is a note's card — a character, a creature — in a scene, drawn **round**, its size in the grid's **cells**.

1. Select a note's card and use **Make a token** (in the tools that come with the selection). It takes the size of one cell and is held to the grid; let go inside the scene again, it snaps again.
2. In **Settings** (in the token's panel) you choose its **size** (how many cells on a side), its **public face** — a **name** and a **picture** for the players — and whether its **bar** shows to them. **Make it a card again** undoes it. A token made from a note a **player edits** (her character's sheet) starts with the note's name as its public name; clear it in **Settings** and it stays clear. A creature's token gets none. It also takes the sheet's token picture as its **public picture**, so players who cannot read the sheet see the picture, not an initial; a note the table only reads gives no public name.
3. The token shows its own picture; without one, the picture its note's **`token-image`** property names (for example `token-image: "[[Goblin.webp]]"`); with neither, its initials. Reading the property never changes the note.
4. **Click a token** and **round buttons appear around it**, on the board and in Play (in place of Excalidraw's colours and strokes): on the left **Hide** and **Sheet**, on the right **⋯** (Settings, Picture, Size, Initiative and, last, **Take off the board**, asked first), and the **HP** as a pill **− 28 / 28 +** above or below. The token's middle stays free to drag; the **arrows** or **W A S D** move the selected token one square a press. Taken off the board, it says *Ana taken off the board · Undo*. A **note dropped on a scene** asks **Token or card?** (or pin, on a map) — *Token, card or pin?* when it offers a pin, each choice with its icon —, and a scene's **map** is not dragged: it moves only through the alignment in **Scene and grid…**. Two tokens of one note: the first uses the sheet's HP (*HP (sheet)*), the others keep their own (*HP (this token)*).
5. The **bar** is, by default, the first tracker of the note's statblock (its hit points, say); in **Settings**, **Bar** lists the sheet's trackers by name — pick another, or **None** — and a small **second bar** is optional. It has its value written out (*7/12*), the colour only a second sign. Use **−** and **+** in the panel: Verso writes that one value into the note, if you edit the note; if the note changed meanwhile, it says so and writes nothing.
6. Several tokens of one note are numbered — *Goblin 1*, *Goblin 2* — and the outline's **Tokens** list shows them all, with their size and state.
7. To make a token's picture, open **Token** (or *Make its picture…* in the panel) and use **Make a token picture…**: choose a picture of the folder (or one from your computer), move and zoom the **round crop** (the arrow keys move it, Shift further; **+** and **−** zoom; a drag or the slider works too), give it a **border** (its width, and a colour from the theme or one you pick) and look at the result before saving. **Make it and use it for the token** writes a **new picture** beside the note — *Goblin token.webp*, a free name if that one exists, PNG where the browser cannot write WebP — and sets the note's `token-image` to it, the only line of the note that changes. The source picture is never touched, and you need the right to edit the note.

On a UniVerso, a player who **does not see the note** is given only the **public face**: the name and picture you set, never the note's name, path, picture or text. **With no name and no picture, they are not given the token at all** — nor the arrows tied to it. With the bar on for the players, they see only its state in four steps (**unhurt**, **hurt**, **badly hurt**, **down**), never the number; the state follows the note while the board is open in your window. Each person's numbering counts only the tokens they are given: you see *Goblin 3 · players: Goblin 2*. Whoever sees the note sees the token whole, and once you release the note the token reaches them whole. For now only the game master changes or moves a token; players moving their own comes later. In Obsidian a token is an ordinary file card.

### Prepare and Play

A scene has **two modes on the same board**. **Prepare** is the board as it is: building the scene, its grid, walls, fog, placing tokens — what everything above teaches. **Play** is the **table**: the scene on a screen of its own where **only game things answer a click** — tokens, doors and the ruler; the map, the scene's frame and drawings stay put, and nothing of Excalidraw shows.

1. **▶ Play**, the first button of the **scene's bar** (on a phone also in the Board section of the ⋯ sheet; or the **Scenes** list in the outline panel), opens Play **at the place the board was showing** when the scene is in view (else the whole scene). **Prepare**, on Play's bar, gives the board back **at the place Play was looking**: the two modes are one place seen two ways.
2. On a token: **click** to select it — a ring in the accent colour, and its name plate turns solid — and the **token's panel** shows beside it (on a phone, a sheet at the foot, with **×** to close). **Drag** to move it (no need to select first): it snaps to the grid when let go, and the move **glides** from cell to cell (with the system's *reduce motion* on, it jumps). A **double click** (or **Enter** with it focused) opens its **sheet beside the table**, and Play stays there. A token small on screen still takes the click: never under 28 pixels with a mouse and 44 with a finger, and where two touch, the nearest centre wins.
3. Each token's **name and bar** sit **under it, at a fixed size on screen** (readable at any zoom); when the token gets too small, they hide so as not to cover the map.
4. **Esc** lets go of the selection and **never leaves Play** (a stray key does not drop the table). **Drag** the ground to move the map — or, anywhere, over a token too, hold **Space** and drag, or drag with the **middle button**; **two fingers** on a trackpad move the map too, and a **pinch**, the mouse's **wheel** or **Ctrl/⌘ with the wheel** zoom about the pointer (as in Figma); the **arrows** move, **+**, **−** and **0** (the whole scene), and the three zoom buttons at the map's bottom right corner too (behind **More** on a phone). **Tab** walks the tokens; the arrows or **W A S D** move the focused one, if it is yours.
5. The **scene bar** is a single row of **icons**, in the same place and order in Prepare and in Play (entering or leaving Play never shifts the map), in four groups: the **mode** (**Play** · **Prepare**); the **tools** (**Ruler**, **Walls**, **Fog**, **Grid**, **Teleport**); the **switches** (walls and doors shown — a click on a door opens or shuts it —, **Players' sight**, **Pause**, **Explore**; the state is the pressed icon); and the **session** (**Bring everyone**, **Call everyone**, **Player window**, **⋯**). Each icon is named by a **quick tooltip** (point at it, or reach it with the keyboard; **Esc** puts it away). Only **one tool is open at a time**: in Play, **Ruler**, **Walls** and **Fog** open on the board and bring you back to Play at **Done**. What covers or reveals the fog in one go (**Cover all** and, last, **Reveal all…**, which asks first: one stray tap would show the whole dungeon) is in the **⋯**. With any tool on, as in Play: a **pinch**, the mouse's **wheel** and **Ctrl/⌘ with the wheel** zoom, **two fingers** on a trackpad move the board, and **Space** held with a drag, the **middle button** or the hand tool move it over the scene too — holding Space never draws; the ruler's bar is one line. Where the bar is short, the first icons stay and the rest go behind **⋯**, in the same order; on a phone the **⋯** is a sheet at the foot. Play never opens with the grid's cells smaller than 32 pixels, and a token's name shows under it from 20 pixels of token (its bar from 34, or when it is selected).
6. The layers are always in one order: the map, the grid, the fog, the tokens, the walls and doors (yours alone), the names and the ring, then the bars. To you the fog is **hatched, at one fixed strength**; a token **under the fog** stays clear, with a dashed outline, and its name says *under fog*; a token hidden from the players is dimmed, with a **struck-eye badge** and a faded dashed ring, and said *hidden from the players*.
7. **A table player opens the board straight into Play**, on the scene of her token, with one line of help the first time. She sees only what she is served: no wall, no door, nothing under the fog nor a hidden token. **My token** brings the camera back to her token, and the camera follows her token when she drags it near the edge; on a phone the bar is three buttons floating at the top right, so the map starts right under the tabs. **See the board** takes her to the whole board (with what lies beside the scene), and the board does not force her back. On the board a tap on her token shows its panel; she moves it in **Play** (or by the arrows with it selected) — a drag on the board does not move it.
8. **You, the game master, in Play** are stopped by walls and shut doors like a player, with the same notice. To pass, hold **Alt (⌥)** while dragging, or turn on **Move freely** in the token's **⋯**. In Prepare, dragging stays free. Players do not change: the server judges every move of theirs.
9. **Notes and tokens without leaving Play.** The note cards of the scene are drawn in Play too, **read-only**, over the map and under the tokens (to you, the game master; a player is shown the cards of the notes she may read): a click, or **Enter**, opens the note beside and Play stays; the same for **⌘P**, the search and the file tree, which open a note **beside** Play, never over it. To add a token, **drag a note from the file tree onto the scene** (Verso asks *Token or card?*) or press **＋ Add a token** on the bar, last of the session group, and pick a note: its token lands in the middle of the view, on the nearest free cell. **⌘Z** in Play takes it back.
10. **Drawings and annotations in Play.** Play also shows the scene's **drawings** and the players' **annotations** (shapes, strokes, arrows, text), **read-only**, under the fog: a drag on them moves the map, nothing is selected.
11. **⌘Z undoes your move.** In Prepare and in Play, **⌘Z** (Ctrl+Z) undoes **your** last token move — by keys, drag or Alt-drag — and **⇧⌘Z** redoes it; never another person's: if someone moved the token after you, that move is skipped. For a player at a table, an undo is a step back to the previous square, judged like any move: if a door shut on the way or the scene is paused, Verso says it could not. Undoing a teleport goes back to the scene the token left, and what it explored stays explored. A player also has **Undo** in her Play bar (on a phone, where there is no ⌘Z). With **Walls**, **Fog** or **Teleport** open, ⌘Z undoes the tool's last act.

Play never writes anything the board would not: moving a token, opening a door, changing the bar are the same actions, judged by the server. The map picture comes whole to you and in tiles to the players.

### Walls and doors

The game master draws a scene's **walls and doors** with **Walls** on the scene's bar (on a phone, in the Board section of the ⋯ sheet). The editor is the game master's alone: a player is never given a wall or a door, not even a secret one.

1. The editor is a thin bar just under the board's tools: choose the mode — **Draw**, **Door**, **Select** or **Open and shut** — and the line under the bar says what to do now (on a phone the same bar sits at the foot, in the same order). *Draw*: tap or click to put the first point, then more points to continue the line; each end snaps to the grid's half cells. **Esc** (or *End the line*) ends it, *Undo point* takes the last one back. *Door* takes its two ends. *Select*: tap a wall or a door to pick it, drag an end or the middle; what belongs to it shows in a **balloon beside it**: a wall can **block** sight and light, only sight, only light or only movement; a door can be open, **locked** or **secret**; either can become a door or a wall, or be deleted. *Open and shut*: tap a door. **Done** closes the editor.
2. With the keyboard: **Tab** to the editor, the **arrows** move a crosshair (**Shift**: a whole cell), **Enter** acts where it is; in *Select*, **Alt** with the arrows moves the picked wall, **E** switches the end the arrows move, **Delete** removes it, **O** opens or shuts the door, **L** locks it, **S** marks it secret. Every button is also there to Tab to.
3. The walls are kept in the scene's node, written **once, when a click, a key or a drag ends**, never while the pointer moves.
4. **On a UniVerso, whether a door is open or locked is not written to the file**: it is the table's, kept on the server, and opening a door sends one tiny message (about 150 bytes) instead of the whole scene. The file's door only says how it **starts**: *Start like this* (in the door's balloon) writes its current state to the file, and *Doors as in the file* (in the bar's **⋯**) starts them all again. In a folder with no table, there is no server to keep it, so the file keeps it.
5. A scene made by a Watabou import already has its walls and doors in this form, ready to edit.
6. **Outside the editor you still see the walls and doors**: thin lines (the walls cyan) and, on each door's middle, a round button with its state as an icon — shut, open, locked or secret. **Click a door** to open or shut it (a locked one is unlocked by the first click and opened by the second). The buttons shrink as you zoom out; in Play a tap on a token always picks the token, never a door beside it. The **eye** on the scene's bar (and **Walls** on Play's bar; on a phone, *Show walls* in the ⋯ sheet) hides or shows the drawing in this window. Only your window draws it: a player is still never sent a wall.

### Fog

The game master hides parts of a scene with **Fog** on the scene's bar (on a phone, in the Board section of the ⋯ sheet). It shows on a scene whose map is a **picture**; a dungeon drawn on the board itself has no fog yet — import it as a picture (Watabou exports the picture with and without the secret rooms).

1. In the bar just under the board's tools, choose **Cover** or **Reveal** and the shape: **Rectangle** (drag), **Polygon** (a tap or a click per point, *Close the polygon* or **Enter** closes it), **Brush** (drag; its size shows in the bar while it is chosen) or the grid's **Cells**; the line under the bar says what to do now. **Cover all** and **Reveal all**, in the bar's **⋯**, start the scene again that way; **Done** closes the fog. With the keyboard, in *Cells*: the **arrows** move the cell, **Enter** or **Space** paints it; **Esc** leaves.
2. You see the fog **half transparent, hatched, with a yellow edge**, in the exact shape you painted — what is covered is not mistaken for a dark map, and what is revealed shows plain; each stroke is written **once, when it ends**, as a small item of its own in the board, under its scene (never the scene's node with its walls: a stroke is a few hundred bytes). The bar counts how the fog stands (*3 areas covered*; after *Cover all*, *All covered, 2 areas revealed*).
3. **What a player is given**: the scene is cut into fine squares (8 units, unrelated to the grid). A square with **any** fog in it is covered, and **nothing that touches a covered square reaches a player** — no card, token, drawing, nor the arrow pointing there: not on the live board, in the file, in the sync, in the player window, nor in the initiative list. They are given only the covered squares, never your strokes, and see them solid. **Their own token** stays theirs, even inside the fog, and they move it there.
4. **The map's picture** of a scene with fog goes to the players **only in tiles**: your window cuts the picture once, on your computer, into small squares of 256 pixels and sends them to the server by itself (the fog bar says *Preparing the map: 40 of 120 tiles*); the server gives each player a tile as it is where no fog touches it, a tile with the fogged pixels blanked where fog touches part of it, and nothing where fog covers it all. So **no pixel under the fog leaves the server**, at any zoom. Until the tiles are there the players see the scene covered, and the bar says so. On the first stroke on a scene Verso asks whether to set the picture to **Does not see** for the table: the picture's file is the access model's, and whoever already holds it on a device keeps it.
   - **Watabou's two pictures**: export the dungeon twice — with *Secret rooms* on (yours) and off (the players') — and in the fog bar's **⋯** choose **Players' picture…** with the second. The players are then served that one, in tiles, in place of yours, fog or none; **No players' picture** goes back.
   - **Play** draws the same fog and the same tiles as the board, on a phone too, and its **Fog** button covers it all, reveals it all (after a question) or opens the editor and comes back. A token's move the table refuses (*Blocked*, *paused*) is said in a short line over the board for a few seconds.
5. Revealing or covering during play reaches the players as a small change of the board, with no reload. What they explored is kept on the server, not in the file; **Reset fog** and **Forget explored** (in the fog bar's **⋯**, at a table) are in *Token vision*, just below.

### Token vision

At a table on a UniVerso, each player can see **only what their tokens see**: walls stop sight (those that block sight), and so does a shut door. The server works it out; nothing a token does not see leaves it.

1. **Turn it on**: select the scene, open **Scene and grid…** and tick **Token vision** (the scene needs a picture as its map, as fog does). There you choose **Who shares sight** — **Per player** (each by their own tokens; the default), **Per party** (they see and remember together) or **Per token** (each token remembers what it explored) —, **Sight follows the drag (live)** (off, sight changes when the token is dropped) and **Ghosts** (where a token was last seen; on by default). Changing who shares sight asks first and says who gains what: *Per party*, every player's and every token's memory becomes the party's; *Per player*, each keeps the party's and their own tokens'; *Per token*, each token gets the memory of the players who move it. Nothing is taken away, and what a device already holds does not come back. Turning vision on, or opening Play on such a scene, **asks to hide the map's picture from the players** (*Does not see* for the table): a player's map comes from tiles of what she sees, and the whole picture in the folder would show the rest. Until it is hidden, Prepare shows a warning with **Hide the picture**.
2. **A token's sight**: in the token's dialog (**Settings**, in the token's panel), under **Vision**: **Range** in the grid's units (empty is unlimited; 0 sees nothing), **Angle** (360 is all around) and **Facing** (0 is east, 90 south). A token with none of these sees all around, without limit. In a scene with many walls unlimited sight weighs more on the server, and the dialog says so.
3. **What the player sees**: what is **in sight** now, clear; what they **already explored**, dimmed and **hatched** (the map only: a token there is not shown); what you **revealed** with **Fog** (the map only too); the rest, covered. A scene with vision shows the players its map without any painting: you never have to cover it first. The fog you paint **does not hide what a token sees**: it only covers what no token sees nor explored. On a scene with vision, start with **Cover all** and reveal what the party already knows; with nothing painted, everything out of sight stays covered. A token that leaves sight leaves a faded **ghost**, with a **clock** and *Last seen*, that neither moves nor is picked; it goes when its place comes back into sight. A screen reader says *Crypt: in sight Heroine. Last seen: Orc.* — only what the server sent. Play shows the same. The edge of what she sees is drawn **straight**, along lines, not as a staircase of squares, and never shows more than the squares she is served; when a token steps, the sight **comes in with the token's glide** and lands with it, never before it.
4. **You, the game master**, see everything, with the **players' sight outlined** in yellow in a **smooth curve that follows the line of sight** (the **Players' sight** switch on the bar; the fog's and the sight's edge is drawn soft, and the player still sees exactly the squares she is served). **Click a token** to see **only what it sees**, as its player is served it: a bar at the top says *Seeing as Heroine*, counts the ghosts and has a **Remove ghost** button for each; **Esc**, a click on the ground or **See all** go back. *Seeing as* draws the edge along the **true line of sight** the walls cut, as solo **Explore** does.
5. **Reset fog** (what was explored and the ghosts go; the painted fog stays) and **Forget explored** (the memory only; the ghosts stay) are in the fog bar's **⋯**; each asks first and says devices keep what they already received.
6. With **per token**, whoever is later given a token's note inherits what that token explored; the note's **Access…** dialog says so.

7. **In Play**, a click on a token shows its sight right there, with **Seeing as Bia · See all** at the top. If the bar says it **sees nothing**, check the range in the token's Settings. **Players' sight**, on the bar, shows or hides the orange outline of what the players' tokens see now.
8. **Who sees through this token**, in the token's **Settings**: *Who edits the note* (the default), *Every player at the table*, *Chosen players* (tick each) or *Only the game master*; and **This token gives sight**, with its range (turning it on again gives 12 squares). Whoever is not in the list is never sent what that token sees.

### Teleports

A **teleport** links two points: a token that **ends its move** on a point arrives at the other. In **Prepare**, choose **Teleport** on the scene bar (one tool at a time).

1. Click in a scene to put the **first point** (at the cell's centre, if the grid snaps) and click again to put its **pair**, in the same scene or another of the board; between the two clicks you pan and zoom the board freely. **Esc** gives up a half-made link. Both ends are written at once: **one undo** takes back both.
2. A link is **two-way** unless **One-way** is on, and its points are shown to the players when **Shown to players** is on. A point too near a wall or door, on top of another point, or in a scene already holding 200, is refused in words. Select a point to show or hide it, make it one-way or two-way, link it again or remove it.
3. The points are drawn at one size, on the board and in Play, under the tokens, and never answer the pointer; hidden ones are dimmed, with a dashed ring and a struck eye, for who runs the scene; pairs are named (→, ↔, ←).
4. In Play, a token that arrives in another scene **takes the player's view with it**: the scene opens, the camera glides to the token and a line says *Ana arrived at Tower*. The token is drawn at its landing and her view is centred on it; so is yours, when you are *Seeing as* that token. **Players see only the points shown to them, never where they lead.** At a UniVerso the server judges the move and makes the arrival; a file never teleports.
5. A point whose other end is in a **paused** scene: one the players see leaves the token where it was and says *Tower is paused by the game master*; a hidden one lets the token stand on it, saying nothing. Your own tokens teleport only by a move the walls judge in **Play**: a nudge in Prepare, a drag with **Alt** or **Move freely** never sends them across. In solo **Explore** a point shows only where the party sees or has explored.

### Copying and pasting a scene

A **whole** scene is copied as anything on the board is: select its frame and use **⌘C** and **⌘V** (Ctrl on Windows and Linux), in the same board or into **another**, or **⌘D** (or drag with **Alt**) to duplicate it. The copy is a scene **of its own**:

1. Its grid stays aligned on **the copy's map**, with no *align again*; its walls, doors, tokens and **fog** come with it, pointed at it; the original's fog does not change.
2. Its **teleports** get new points: a pair copied whole still leads each to the other, and a point whose pair stayed in the other scene is unlinked, said in a line (*1 teleport unlinked: the other end stayed in the other scene*); link it again with **Teleport**.
3. It lands where you paste or, if it would fall on another frame, **beside** it. This is how two maps imported from Watabou are joined in one board: copy one's scene, paste it into the other, and link the stairs.
4. A scene that arrives without its fog (copied from another app, or cut) arrives **covered whole** and says so: reveal what the players may see. A fog stroke alone is not pasted. A map pasted into another scene offers **Use as this scene's map**.

### Where everyone is, and Call

At a UniVerso's table, the **game master** (and the co-game-master) see **where each player is playing** — the board and the scene, or out of any scene —, live, in the **Table** panel and as a line in Play's bar (*In this scene: Ana, Bia · Elsewhere: Bruno (Tower)*). A **click on the name** takes you to that board and scene. Short of room, the labels become icons and then one chip (*1 here · 2 away*) that lists the names, each taking you there; on a phone the bar shows that chip. Players do not see this. Each name says the **scene first**, and its board only when it is another, so the scene is never cut off.

1. **Call** (one player, in the Table panel), **Call everyone** (on the bar) and **Call here** (in a token's **⋯**: it calls whoever edits the token's note, or, with nobody, whoever sees the board) bring the players to the scene **you are playing**, whichever board they are on. A scene has to be open in Play.
2. The called player's window opens the scene **on her own token**, says *The game master called you to Crypt* and offers **Back** to where she was.
3. **See as player** and the player window show the scene's **map** as that player is served it, with its fog; a map that cannot load says *The map could not be loaded*.

### Playing alone, with no server

Token vision also works **in a folder of this computer, with no table and no server**: you are the game master and the party at once. Verso works sight out in the app itself and keeps what was explored **outside the folder**, beside its index; no note and not the board are rewritten for it.

1. On a scene with tokens and no vision, the bar shows **Token vision**: one click turns the scene's vision on and gives the **party's** tokens a range of **12 squares** (18 m on a 1.5 m grid). The party is the tokens marked **Party** in the token's Settings; with none marked, the tokens with **no public name** (a game master gives monsters a public name, not the characters). **⌘Z** takes it back.
2. **▶ Play** opens in **Explore**: only what the party sees is clear, what it saw before is dimmed and hatched, the rest covered, and a monster out of sight is not drawn — until a party token comes near. Walk Ana through the door and the room opens.
3. **Explore** off (the same button) shows **everything**, to prepare; turn it on again to go back to exploring.
4. **Click a token** to see only what it sees (**Seeing as Ana · See all**); **Esc** goes back.
5. **Reset fog** and **Forget explored**, in the fog bar's **⋯**, clear the scene's memory.

At a table (on the server, in a folder synced with it, or in the browser) the server always works it out, and none of this is asked of the app.

## Hiding from the players

On a UniVerso the game master can hide **anything on the board** from what the players receive: a card, a pin, a drawing, an arrow. The **Hidden from players** button (the lock in the tools that come with a selection) hides what is selected and, pressed again, shows it; the **right-click menu** has the same, as **Hide from players** or **Show to players**. A hidden drawing shows to you with a **dashed outline and a lock** (not colour alone), and a screen reader says *Hidden from players*. The players receive nothing of it, not even the stroke. Whoever may do this is whoever could already mark a card secret.

To **prepare in front of the table**, turn on **New items hidden** (the lock with a plus, in the toolbar; on a phone, in the ⋯ sheet's Board section). While it is on, everything you place — a drawing, a card, a pin, what you paste or drop — is **born hidden**, in the very update that creates it: no player ever sees it, not even for a moment. The button stays **pressed** while the mode holds, and on a phone the bar keeps it in view so you never forget it on. The mode is this window's alone: it starts **off**, it is not written to the file, and it is remembered for each board on this device.

When the time comes, select and show, or use **Show everything hidden**: Verso asks *Show the players 3 hidden items?* and, with your **Show**, takes the mark off all of it at once. **Esc** or **Cancel** leave it as it is. It is not encryption: whoever holds the file, and Obsidian, sees everything.

---

## Typed relations

An arrow between two notes can become a **relation**: select the arrow and use *Promote to relation*. Verso asks for the type — for example `depende_de` — and shows the change in the source note's frontmatter before writing it:

```yaml
depende_de: "[[projects/Project Alpha]]"
```

This very note has one: the `related` property at the top points to [[projects/Project Alpha]]. A property whose value is a wikilink **in quotes** (or a list of them) is a link — it appears in the target note's backlinks and follows renames. Without quotes, `[[x]]` is just YAML.

---

## Drawings from the Excalidraw plugin

A note drawn with Obsidian's Excalidraw plugin opens on its drawing, to look at; below the title, **Show the text** shows the note as it is written (and **Show the drawing** goes back), and **Convert to board** — also in the note's menu in the tree — shows the new `.canvas` and creates it beside the drawing when you confirm; the original drawing stays as it was. Try it with [[Excalidraw Drawing.excalidraw|this vault's drawing]].

Previous: [[19 - Web Pages and HTML]] · Next: [[21 - Drawing on the Board]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
