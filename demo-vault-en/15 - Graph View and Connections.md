---
title: Graph View and Connections
date: 2026-09-25
tags:
  - graph
  - connections
  - zettelkasten
  - views
status: active
---

# Graph View and Connections

Verso's **Knowledge Graph** maps the connections between all your notes, revealing clusters of ideas, central topics and conceptual bridges in your vault.

---

## 🕸️ How to Open the Graph

- **Vault graph**: all the notes and all the boards. The **Vault graph** button in the left ribbon, or the command palette (`⌘⇧P`).
- **Relations** (`⌘⇧G`): the graph around the open note — the note, the ones it cites and the ones that cite it. Also in a tab's menu and in a note's menu in the file tree.


The graph opens still and whole in the pane, with each note in the same place every time. A note is a circle, a board is a square, and what has more links is larger. Not every name fits from afar: the most linked notes show theirs, and the others come as you zoom in. Notes without links stand in rows, under the groups.

---

## 🎛️ The Controls

- **Filter: name or tag:x**: type part of a name, or `tag:` and a tag, to see only those notes; **All tags** picks a tag from the list.
- **Depth** (in **Relations**): 1, 2 or 3 steps from the note.
- **Show boards**, **Show notes without links**, **Names** and **Color by folder** turn what you see on and off.
- The **legend** names each folder's color: click a folder to keep only its notes lit, and again to let go.
- **Existing files only** starts on. Turn it off to also see the notes you have already cited with `[[ ]]` but not created yet: each is an empty circle with a dashed outline and an italic name, joined to the notes that cite it. Double-click it, or reach it with the arrow keys and press Enter, to create the note and open it — Verso asks first (**Create the note "Goblin Rei"?**).
- **Repulsion**, **Distance** and **Size** adjust the drawing.
- The **Graph settings** button, at the top, hides and shows the controls; in a narrow pane or on a phone they start hidden.
- **Zoom out**, **Zoom in** and **See everything**; the **Show all** button (at the top of the graph, shown only while a note, a filter or a tag narrows the view) clears everything and returns to the whole graph; the **×** in the filter field, or Esc inside it, clears the filter only.

---

## 🧭 Smooth Navigation Gestures

Navigation in the graph was designed to behave with the fluidity expected of modern apps:

- **Mouse Wheel Zoom**: Turn the scroll to zoom the view in or out smoothly.
- **Trackpad Pinch (Pinch-to-zoom)**: Move two fingers together or apart on the trackpad for continuous, precise zoom.
- **Two-Finger Navigation / Pan**: Swipe with two fingers on the trackpad to move the view area in any direction.
- **Click and double-click**: one click on a node **centers** the graph on it (the same as **Relations** for that note); a double-click — or a double tap, on a phone — **opens** the note. From the keyboard, click the graph (or Tab to it) and use the **arrow keys** to walk the notes — the current note gets a ring and is announced —, Enter opens and ⇧Enter centers.
- **Dragging a note**: only the notes linked to it go along; the rest of the graph stays where it is.
- **The pointer over a note**: it and its neighbors light up, with their names; at rest for a moment, the pointer shows its preview.

---

## Connection Structure of This Vault

In this sample vault, the notes form nodes connected by relations:
- [[00 - Welcome to Verso]] works as the central entry node.
- The technical guides connect to one another and point to the [[14 - Bases and Data Views|Bases examples]].
- The project notes ([[projects/Project Alpha]], [[projects/Project Beta]]) form a cluster tied together by shared tags and cross references.

Previous: [[14 - Bases and Data Views]] · Next: [[16 - Structured Data as a Diagram]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
