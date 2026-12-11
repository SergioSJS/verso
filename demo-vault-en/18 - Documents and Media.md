---
title: Documents and Media
date: 2026-09-25
tags:
  - media
  - pdf
  - images
  - iframes
  - audio
status: active
---

# Documents and Media

Images, PDFs, sounds and web pages live in notes just like text: in a link, in an embed or in a tab of their own.

---

## 🖼️ Images with Scale Control

Include an image with a wikilink (`![[file]]`) or with Markdown, and give the width after a `|`:

### Wikilink with width (`![[assets/diagrama.svg|320]]`)
![[assets/diagrama.svg|320]]

### Markdown with width (`![Diagram|320](assets/diagrama.svg)`)
![Diagram|320](assets/diagrama.svg)

- Drag an image's **corner** to change its size: Verso writes the measure into the embed.
- In Edit mode, the toolbar's **Insert image** button (the last one) opens a menu: **From this computer…** opens the system's file picker, and the chosen image is **copied** to the `assets` folder beside the note (the folder's name is set in Settings › Files and links, under Attachments folder) and the `![[name.png]]` embed is inserted where the cursor is. If an image with that name already exists, the new one is saved as `name (2).png`; nothing is overwritten, and the bytes are not changed. **From the folder…** keeps showing the files that are already in the folder. On the phone and the tablet, the menu offers **Photos and files…** and **Take a photo** (the camera; the photo comes in as `Photo 2026-10-15 142530.jpg`).
- **Pasting** or **dragging** an image into a note (Edit mode) takes the same path: it is saved in `assets` beside the note, and the embed is inserted where the cursor is.
- On a server, an image over **32 MB** is not uploaded, and someone who can only read the folder cannot insert images.
- To see a picture of the note **over the whole window**, rest the mouse on it and click **Enlarge** (the magnifier at its corner). The gestures and the keys are the diagrams' ([[17 - Mermaid Diagrams]]).
- In an image tab, a click toggles between fitting the screen and the real size.

---

## 📑 PDF Reader

Open the [[assets/manual-verso.pdf|Verso Manual (PDF)]]. Verso remembers, on this device, where you left each PDF: the page, the zoom, the pages side by side, the scrolling and the rotation come back as they were. The reader's bar has, in order:

- **PDF side panel**, with four tabs: **Contents** (the chapters, when the PDF has them), **Pages** (in small), **Marks** and the search's **Results**.
- A **back** arrow, which shows after you follow a link, the contents, a result or type a page: it takes you back to where you were reading (also `Alt+←`; `Alt+→` goes forward again).
- **Previous page**, the page number and **Next page**. When the book numbers its pages its own way (i, ii, 1, 2…), that is the number shown and the one you type.
- **Zoom out**, the current zoom and **Zoom in**. Click the zoom's number for **Fit width**, **Whole page** or an exact size. With the PDF focused, `+`, `−` and `0` do the same; a pinch on the trackpad, or `⌘` with the mouse wheel, zooms where the pointer is.
- **View**: **Pages side by side** (with or without a cover), **Scrolling** vertical, horizontal or **Page by page**, **Page colours** (original, sepia or dark, for reading at night), rotating and **Focus mode**.
- **Search the PDF** (also `⌘F` with the PDF open), with **Aa** to match case and **ab|** for the whole word. The arrows go from one result to the next, and the list beside them shows them all, each with the words around it.
- **Bookmark this page**: puts a bookmark on it.
- **Mark the selection**, **Copy a link to this page** (copies `[[file.pdf#page=N]]`, with the passage, if there is selected text) and **Quote the selection in the notes**.

In a narrow pane or on a phone the bar is a single row: the search opens from the magnifying glass, and the zoom and the page's link are in **View**.

### Marking and taking notes

Select a passage: a small bar shows beside it with four colours, **Copy** and **Quote**. A colour marks the passage on the page and keeps it in a note beside the PDF, `PDF name — Notes.md`, as a quote that leads back to the page. **Quote** does the same and opens that note alongside.

- The PDF is never changed: marks and bookmarks live only in that note, which is yours. Write whatever you like under each quote.
- Click a mark to see it in the notes, change its colour, copy its link or erase it. If there are words of yours with it, Verso asks first.
- The panel's **Marks** tab lists them all, in page order.

A PDF with a password asks for it when it opens; the password is not kept.

### A PDF inside the note

`![[assets/manual-verso.pdf#page=2]]` opens the PDF at page 2:

![[assets/manual-verso.pdf#page=2]]

`#2`, `|page=5`, `|600` (the height, in pixels) and `|800x600` (width and height) also work. What comes after `|` applies in Reading mode.

---

## 🎵 Sound in the Note

A sound file included as an embed becomes a **player**, as in Obsidian. `![[assets/sons/taverna.mp3]]`:

![[assets/sons/taverna.mp3]]

- **Play** and **Pause**; the bar with the time (drag it, or use the arrow keys, to go elsewhere in the track); **Mute** and the **Volume**; **Loop** plays the file over and over, for you only. The volume is yours, kept on this device, and the same for every player.
- A click on the **name** opens the file (with `⌘`, beside).
- It plays **for you only**, one at a time: starting a player pauses the other.
- It works for `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.wav` and `.flac`, and for the Markdown embed too: `![](assets/sons/estrada.mp3)`. **MP3** and **AAC** play everywhere; OGG does not play on the iPhone, the iPad or the Mac.
- In **Source** mode the text shows as written; opening or playing never changes the note.
- On a phone or a tablet, the volume is the device's own buttons; **Mute** stays on the player.
- On a **board**, a sound file — brought from **Insert › Note or file of the folder…** or dragged from the computer — becomes a card with the same player, resized like the others.
- At a table, the game master also has **Play for the table**: see [[27 - Sound and Music at the Table]].

---

## 🌐 Web Pages Inside the Note

An `<iframe>` shows a web page in the middle of the note:

<iframe src="https://www.openstreetmap.org/export/embed.html?bbox=-46.66%2C-23.57%2C-46.63%2C-23.54&amp;layer=mapnik" style="width: 100%; height: 320px; border-radius: 8px;"></iframe>

The first time a site appears in a note, Verso asks before loading it: **Always allow** allows that site in all notes; **Cancel** swaps the page for a link. A page on your local network (this computer or a device on the network) comes with an extra warning.

- The allowed sites are kept in **Settings › General › Sites allowed in notes**, one per line.
- With **Settings › General › Load remote content** off, nothing from outside is loaded: the note shows a **Load** button.

A whole page can also be a note of your own — see [[19 - Web Pages and HTML]].

---

Previous: [[17 - Mermaid Diagrams]] · Next: [[19 - Web Pages and HTML]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
