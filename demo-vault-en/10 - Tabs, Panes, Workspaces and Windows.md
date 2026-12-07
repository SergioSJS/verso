---
title: Tabs, Panes, Workspaces and Windows
date: 2026-10-01
tags:
  - tabs
  - panes
  - workspaces
  - windows
status: active
---

# Tabs, Panes, Workspaces and Windows

Several notes open at the same time: in tabs, side by side, in separate workspaces or in windows of their own.

---

## Tabs

- **Preview tab**: a click on a note in the tree, in the search or in **Open…** opens a temporary tab, with the name in italics; the next click replaces it. A double click, an edit or pinning the tab keeps it. Turn it off under **Settings › Editor › Preview tabs**.
- **Pin tab** (the tab's menu): the tab shrinks to its icon, as in the browser, and does not close with **Close others**.
- A tab's menu (right click) also has **Duplicate tab** (a second tab of the same place, a folder's page and the graph too), **Split right**, **Split down**, **Move tab to the next pane**, **Reveal in file tree**, **Rename**, **Move to…**, **Copy relative path** and the close options.

| Shortcut | Does |
| :--- | :--- |
| `⌘ W` | Close tab |
| `⌘ ⇧ T` | Reopen closed tab |
| `⌘ ⇧ ]` / `⌘ ⇧ [` | Next tab / Previous tab |
| `⌘ [` / `⌘ ]` | Back / Forward |

---

## Panes Side by Side

- **The window's top row**: at the left, the button that hides and shows the file tree (**Hide files** / **Show files**, `⌘⌥←`) and the focused pane's **‹** and **›** arrows (`⌘[` and `⌘]`; dimmed when there is nowhere to go); at the right, the right panel's button (`⌘⌥→`), which shows the Table's count of new messages. Each stays in its corner whether its panel is open or closed. Just below, at the top of the tree, the button with the **folder's name** opens the folder picker. On a Mac the window's three buttons come first, in the corner; on Windows and Linux the window's buttons sit at the right end, and ⌘ is Ctrl.
- `⌘\` splits right and `⌘⇧\` splits down.
- Or drag a tab to a pane's edge: the edge chooses the side; the middle puts the tab there.
- The **right panel** (outline, backlinks, tags, bookmarks, focuses, calendar and, at a table, **Table** and **Music**) opens with the **Show right panel** button in the top-right corner, with `⌘⌥→` or from the palette. On a phone it is **Panel** on the bottom bar, or in the tabs button's sheet. The panel's tabs change place: drag a tab, or press `Alt+←` and `Alt+→` on a focused tab, or right-click › **Move left / Move right**; the order is kept. A tab can also be **hidden**: right-click (on a phone, a long press) › **Hide this tab**. To bring it back, the **⋯** button lists the hidden tabs (**Show “Links”**, **Reset tabs**), and **Settings › Appearance › Right panel tabs** has every tab with a switch and up and down arrows — the way that is always there. The tab you are on never disappears (opening Music from the status bar shows it while it is chosen), and the last tab cannot be hidden. When there is no room (and, on Windows and Linux, the app draws its own window buttons in the corner), the tabs that do not fit go into the **⋯** button (**More panel tabs**), following your order; Table and Music stay in the bar before the others.
- `⌘⇧M` maximizes the pane and `⌘⇧W` closes it. Maximized, the pane shows a **Restore panes** button beside its **+**.
- **One tab, no tab bar**: with a single tab in a pane, the tab bar goes and its buttons — **New note** (**+**) and **Pane actions** (**⋯**) — move to the end of the tab's header row, at the right (in a note, the title's row). Open a second tab in the pane and the bar comes back with them; a right click on the row opens the tab's menu. To keep the bar always, turn on **Settings › Editor › Tab bar with a single tab**.
- **A note's title row** is one row: the title, its tools (cover, bookmark, who sees it), **Reading · Edit · Source** and the pane's buttons. The folder's path shows above it only when the note is in a subfolder. As the text scrolls the row stays at the top, its title smaller. In a wide window the note's column — the title row, the properties and the text — is centred.
- The tab bar's corner holds only **New note** (**+**) and **Pane actions** (**⋯**). The **⋯** menu lists the pane's tabs and has **Tab actions…**, **Vertical tabs**, **Hide tab bar**, **Maximize pane** (with two panes or more; **Restore panes** when maximized) and, last, apart, **Close pane** — each with its shortcut beside it; the arrow keys walk the menu, Enter chooses and Esc closes it. To bring the tab bar back, a double click on the empty pane brings the bar back.

---

## A Narrow Window and Focus Mode

- **Up to 1100 px wide** (a tablet held upright, a small or half-screen window), the file tree becomes a **drawer**, as on a phone: it opens with the **Show files** button in the top-left corner (the same as in a wide window, in the same place, which stays over the open drawer to close it), with `⌘⌥←` or from the palette, and closes with a click outside it, with `Esc` or when a file opens. The **ribbon** sits at the drawer's top, just below that row, the same icons in the same order. The right panel stays a column.
- **Focus mode** (`⌘⇧F`, or **Focus mode** in the palette): the ribbon, the tree, the tab and workspace bars and the status bar leave, and only the work stays, with its header row. A notice says how to come back: the same `⌘⇧F`, the **small button in the bottom-right corner** or **Leave focus mode** in the palette. The window remembers focus mode for the folder, as it remembers its tabs.
- **The status bar** is one thin line. Short of width, what matters least goes first: the key hints, then the word count, then the palette's button — all of them stay in the Command palette.

---

## Workspaces

A workspace is a set of panes and tabs, so you can switch subjects without closing anything.

- `⌘T` (in the palette, **New workspace**) creates a new workspace, named *Workspace 2*, *Workspace 3*…; with two or more, the workspace bar appears and `⌘1` to `⌘9` switch between them. The **×** on the name, or **Close workspace** on the right click, closes one.
- A double click on a workspace's name (or `F2`, or **Rename** on the right click) renames it.
- Drag a tab onto another workspace's name to take it there — or, in the tab's menu, **Move to: Workspace 2**.

---

## Windows

- **No title bar**, on macOS, Windows and Linux: the window uses the whole height. On the Mac, the three system buttons sit in the top left corner; on Windows and Linux, minimize, maximize and close sit in the top right corner. Drag the window by the empty part of the tab bar, the top of the side bar or the ribbon; a double click there maximizes, as on a title bar. Nothing sits under the buttons, with the side bars open or closed.
- **New window** (the **File** menu, the palette or the ribbon) opens another window, on the home page, to open **another folder**: each window shows its own folder, with its name at the top of the side bar, in the Dock and in the taskbar. **Open folder…** in a window changes only that window's folder.
- **New window on this folder** (the palette, a tab's menu) opens another window on the same folder, with tabs of its own.
- **Open in a new window** (a tab's menu or a note's menu in the tree) takes the note to a window of its own; **Return to the main window** brings it back.
- `⌘R` reloads the window, saving the open notes first. If one cannot be saved (a conflict waiting for your choice), the window stays as it is and says why.

---

Previous: [[09 - Search and Navigation]] · Next: [[11 - Organizing with Stickers, Covers and Pages]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
