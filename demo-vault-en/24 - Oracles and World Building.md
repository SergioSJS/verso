---
title: Oracles and World Building
date: 2026-10-20
tags:
  - rpg
  - oracle
  - world
status: active
---

# Oracles and World Building

Tools for game masters, solo players and people who build worlds — or just write fiction. All of it follows the principle of files: what the tools create is **plain Markdown** in your note, readable in any editor. Statblocks have their own note: [[23 - Statblocks]].

---

## 🎚️ Turning on and off: Settings › RPG & Solo Play › Dice and RPG

The RPG features have a page of their own, the first of the **RPG & Solo Play** group: **Dice and RPG**. Each tool is a feature with its own switch: **Dice**, **Random tables**, **Oracles**, **Statblocks** (the ones in [[23 - Statblocks]]), **World and campaign wizard**, **3D dice**, **Table** (see [[25 - The Table]]) and **Table sound** (see [[27 - Sound and Music at the Table]]). All of them come **on**, except 3D dice. The page has **Turn all on** and **Turn all off** buttons (**Turn all on** leaves 3D dice alone: those only by their own switch), and **Oracles** and **Statblocks** have a **Settings…** link to their own page. The shortcuts **Everything** and **Writing only**, in **Settings › Application › Features** (which also holds the **Data diagram**, **Colour swatches** and, in the desktop app, **Terminal** switches), turn them all on or off at once, the RPG ones too — first, Verso shows what will change, and you can cancel.

Turning one off changes no file: a statblock becomes a code block, an `[!oracle]` becomes an ordinary callout, as Obsidian shows them without the plugin. Turning it on again brings everything back. The choice is **yours**: a folder never turns a feature on or off for whoever opens it.

---

## 🔮 Oracle

For solo play, improvisation or a stuck scene. An `[!oracle]` callout is the question; the answer is **written in the note**:

> [!oracle] Did the guard patrol hear the noise of the break-in?
> **Yes, but…** _(d100: 33, 50 / 50)_
> A rookie officer thinks it was just a cat knocking over crates.

**Try it.** Click **Ask Oracle**, in the header of the callout above. The window opens with the question already filled in:

1. In **Yes or No**, choose the **Odds** — *Nearly impossible*, *Unlikely*, *50 / 50*, *Likely* or *Nearly certain* — and click **Ask Oracle**. Verso rolls a d100 against the row for that chance and reads one of six answers (with **3D dice** on, the d100 falls on the screen and the answer shows when it rests): *Yes, and…*, *Yes*, *Yes, but…*, *No, but…*, *No* or *No, and…*.
2. Click **Save in callout**: an answer line goes into the callout.
3. Ask **the same question** again: the new answer goes **below** the previous one. Answers **pile up**.
4. Rewrite the question in the callout and ask: only the lines the **oracle** wrote are replaced. **What you wrote by hand is never erased** — the rookie officer's line, above, stays.

If the cursor is not in a callout, the button is called **Insert into note** and creates a new callout at the cursor — never inside a quote, table or code block. The window also opens from the editor's `/` (**Ask Oracle…**; **Oracle** inserts an empty callout) or from the palette (`⌘⇧P` › *Oracle (yes/no and sparks)…*).

The other tabs: **Idea Sparks** draws two pairs of words, *Action + Theme* and *Descriptor + Focus*, to unstick an idea; **Tables** draws from a built-in table or from a table in your notes.

### Tables are notes

A Markdown table or a list with a `^id` identifier can be drawn from, in any folder:

| d6 | Unexpected twist |
|:--:|---|
| 1 | A trusted ally reveals a secret debt |
| 2 | The weather turns into a violent storm or thick fog |
| 3 | A vital resource (key, map, supplies) has been stolen |
| 4 | An old clue points to a more urgent threat |
| 5 | A rival patrol arrives at the worst moment |
| 6 | Something supernatural changes the rules of the place |
^reviravolta

In the text, `dice: [[#^reviravolta]]` becomes a button that draws a row. All the tables in the folder also show up in the oracle's **Tables** tab — with the note they come from and the `^id` under the list. Tables with two rows or more come in, and lists that are not task lists. Each is named by the nearest heading above it (here, *Tables are notes*) or, with no heading, by its `^id`; two tables under the same heading get the `^id` after it.

### Tuning the oracle

In **Settings › RPG & Solo Play › Oracles & Solo RPG**, everything saves itself, with no save button:

- **Try the oracle** opens the window so you can test without saving anything.
- **Yes-or-no odds**: each bar shows how the d100 splits among the six answers, from *Yes, and…* to *No, and…*. Pick a **style** — *Balanced* (the default), *Likely twists* (inspired by Mythic GME, without its chaos factor), *Ironsworn* or *Narrative*, each with a sentence on what changes at the table — and it applies at once; **Undo** goes back to the previous one. In **Adjust by hand…** you change the numbers of each chance: the row says how much is missing or over (*3% missing*) and is saved only when it adds up to 100.
- **Idea sparks**: when off, the oracle uses Verso's words, **in the window's language**. Turn on **Use my own words** to edit the four lists: type a word and press Enter, or paste several separated by commas; the **×** removes one (the arrows move between them, Delete erases). **Back to Verso's words** undoes it.
- **Tables to draw from**: Verso's and those from your notes, with three sample options. **New table** writes a note with the list and the `^id` — you see the text first. **Import JSON…** brings tables in from a JSON (they become a note too); **Copy the folder's (JSON)** takes yours elsewhere.

These settings stay **in the folder** and apply to everyone who opens it: if you share the folder, the other person sees the oracle the way you do. Where you can only read the folder, the page shows the values and says why they cannot be changed.

In a server room, it is the server that **draws**, and everyone in the room sees who asked. With the **Table** on, each question also goes into the **Table** panel. Outside a room — from the palette or on a board — at a server's table, the table's server draws, and the question goes into everyone's **Table** panel as a roll does: with **Secret** on, the others only see that you rolled in secret. What came out is told to everyone, as if you read it aloud; the name of a table of your own shows only to those who see the note it is in. Out of the server's reach, Verso draws on this device and says nobody else saw it.

---

## 🏰 New project from a template

Instead of creating folders and files one by one for a world, a campaign or a book, use the wizard:

1. In the sidebar's create menu, choose **New project from a template…** (or `⌘⇧P` › *New project from a template…*).
2. Give it a **name**, choose the **destination folder** and a **template**: *RPG Campaign (Dados Críticos)*, *World Building*, *Novel and Fiction Writing* or *Personal Organization (P.A.R.A.)*. Below, the preview lists the folders and files.
3. **Create structure** shows the complete tree — *Check what will be created* — **before writing anything**. Uncheck what you do not want (an unchecked folder takes what is inside it) or change a name, and confirm with **Create now**.
4. Nothing that already exists is overwritten: the report says what was created, what was already there and what was refused.

In the **AI Generator** tab, **Copy System Prompt for AI** copies the instructions to paste into Claude, ChatGPT or Gemini (Verso sends nothing anywhere). Paste back the JSON the AI returns and click **Validate & Import**: the template joins the list and is kept in the folder (`.verso/bundles/`), so it is there next time and whoever opens the folder has it too. If the JSON does not pass, **Copy fix prompt for AI** tells what is wrong.

---

## 🗺️ Maps from Watabou's generators

[Watabou's generators](https://watabou.github.io) make dungeons, regions, cities and villages for free; the maps they make are yours to use (credit is appreciated). Verso brings them into your folder:

1. In **One Page Dungeon**, right-click the map and use **Export as › PNG…** (or **Shift+E**; keep the cell size it offers, 70) — the map alone, never turned, square to the board's grid — then **Export as › JSON** (the rooms) and **Export as › Markdown** (the text and the seed). The picture has no title, story or room numbers: Verso's pins and the note carry them. For the whole page with its title and notes' boxes instead, switch off **View › Rotate-to-fit** and use **Export as › SVG** and **Save as PNG**. In **Dwellings** (houses), **Export › as JSON** gives the whole house, every floor; then, on each floor, **Export › as SVG** and **as PNG** give that floor's drawing. In the **village** and **city** generators, **Export as › JSON** and **› PNG**. In **Perilous Shores**, **Save** gives the region's JSON.
2. In Verso, **Import Watabou map…** (`⌘⇧P`, or **New** in a folder's menu). Choose the files, or drop them on the dialog, which says what to export from each generator and lists the ones chosen, each with a button to take it out. It says what they are and what it will create **before writing anything**; **Import** writes.
3. A dungeon becomes a folder with its **note** — the title, the story and the numbered rooms, exactly as the generator wrote them (in English), with the seed in the properties — and a **board** whose **map is Watabou's own drawing**, lined up exactly with the rooms. Each room's **number is a pin** on the drawing's own number: click it to open the note, hover to read it. Under the picture lies **Verso's tracing** of the rooms, walls and doors, hidden: **Show the tracing** (in the map tools at the top right, or in the phone's ⋯ › Board) shows it in blue to edit, and hides it again. It is for your window only: anyone else who opens the board still does not see the tracing, and the file does not change. The note sits beside the map as a card, and it is also the map's text version.
4. A house becomes a folder with its **note** — the house in a sentence, then the rooms floor by floor, with their size, their doors and where they lead, the stairs and the windows — and a **board** with **one frame per floor**, from the basement up, all on one grid, so a floor's stairs sit at the same spot as the next floor's. Each floor that came with its drawing shows **Watabou's drawing** of that floor, with Verso's tracing hidden under it. The room names are the generator's; two of one name on a floor become *Room 1* and *Room 2* in the note, which is the house's text version.
5. A **village** or a **city** becomes a folder with its note and a board whose map is the generator's picture, in a **No grid scene** named after it: pin your own notes on it, put tokens, fog or the ruler there — the scale starts at the usual one (5 ft a cell), set it in **Grid…** › *Scale*.

Without the SVG (a dungeon) or a floor's drawing (a house), the board shows **Verso's own drawing** instead — rooms, walls, doors, water, columns and the room numbers, an ordinary drawing you edit by double-clicking inside it — and the import says what else to export. A *Save as PNG* page alone is not enough: only its SVG tells where on the page the map sits, at what scale and how it is turned (the *Export as › PNG…* map needs no SVG: its size says it all). A page exported with *Rotate-to-fit* on still comes in, turned; the import and the note say so, and how to export it again square.
6. A region becomes **one note** listing its towns, dangers and places (a region's picture you put on a board and use **Make a scene**, **No grid**). A town's or a danger's note is created only when you click its link, already holding its description, **its generator inside it** at its own seed, and **Open in the generator**.

**New generated map…** creates a note with a generator **inside it** and the seed Verso drew kept in its properties, so the same map can be made again; the site is asked about once, like any page in a note (the generator needs the internet). In the desktop app, the generator's **Export** saves the file into your folder beside the note, and a Watabou export opens the import with it.

The map's frame — the dungeon's, or each floor's of a house — arrives as a **scene** with its **grid aligned** to the generator's cells (see *Scenes and their grid* in [[20 - Board and Relations]]); a map exported turned arrives as a scene with no grid. The walls are also kept in the board, for when the table has vision and fog. They are the game master's: on a UniVerso, players and readers of the board are not sent them, and a dungeon's **secret doors** (the dashed lines of the drawing and the tracing) are drawn for the game master alone — to a player, the way through looks open. Nothing of Watabou's code comes with Verso: the generators run on his site.

---

## 🗺️ Dungeondraft maps and others (Universal VTT)

**Dungeondraft**, **DungeonFog** and **Dungeon Alchemist** export the map as **Universal VTT** (`.dd2vtt`, `.df2vtt` or `.uvtt`): one file with the map's picture, its grid, its walls, its doors and its lights. Verso reads it, and only reads it (nothing is written back in the format, and no code from those programs comes with Verso).

1. In the program that made it, export as **Universal VTT**.
2. In Verso, **Import Universal VTT map…** (`⌘⇧P`, or **New** in a folder's menu). Choose the file or drop it on the dialog. It says what the file is (how many squares, how many walls and doors) and what it will make **before it writes anything**; **Import** writes.
   - **Each square is**: the file says how many pixels a square has, not what it is worth in the game, so the dialog asks — **1.5 m**, **3 m**, **5 ft** or **Other** (any number and unit). It starts on the language's usual (5 ft in English). A Dungeondraft map drawn with 3 m squares imports at **3 m**: the grid, the ruler and the **lights** come in at that scale, and the line *Creates the folder…* says what was chosen. Choose it right here: the lights are kept in metres (or feet), so changing the cell's worth later leaves every light with fewer or more squares of reach.
3. The result is a folder with the **map's picture** as a file (never inside the board) and a **board** with a **scene**: the file's grid on the picture (see *Scenes and their grid* in [[20 - Board and Relations]]), and the walls and doors in the **Walls and doors** editor — a door starts shut or open as the file says. The file's **lights** come in as the scene's lights (see *Lighting* in [[20 - Board and Relations]]): each at its place, its dim light the file's range at the chosen scale (6 squares of 5 ft: 30 ft; of 3 m: 18 m), its bright light half of that, in the file's colour; they show once the scene is **Dim** or **Dark**, and a player is never sent them. The original file is not copied into the folder.
4. **At a table, the game master has a ticked box: *Players do not see this picture yet*.** The new folder is hidden from the table **before** the picture is written, so the picture reaches no player's device until you show the folder in **Access** (see [[25 - The Table]]). If it cannot be hidden, nothing is written. Untick the box only if the picture may already be seen. On the board, **Show the map** releases it too; and with vision or fog on, the players get the parts they see, in tiles, with the picture still hidden.
5. The limit is a file of **40 MB**; walls have no limit — every one is imported, because a missing wall is a gap a player's token walks through. Past **10,000** the import warns *This map has N walls; it may be slow on a phone*. If the file says the map's origin is not 0, 0, check the walls in the editor.

The format has no terms published by those who made it; Verso reads it from the public description Arkenforge keeps.

---

## 🙏 Credits

**Settings › Application › Credits and acknowledgements** lists the people and works Verso builds on (such as Fractal, by Igor Téuri and Walter Licínio), the licence notices of the statblock layouts and the free software. **Open** takes you to each one's website in the browser.

---

To see the data of any file as boxes, see [[16 - Structured Data as a Diagram]].

Previous: [[23 - Statblocks]] · Next: [[25 - The Table]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
