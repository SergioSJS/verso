---
title: Verso on Phone and Tablet
date: 2026-10-09
updated: 2026-11-15
tags:
  - phone
  - tablet
  - touch
  - accessibility
status: active
---

# Verso on Phone and Tablet

Verso opens in the browser of your phone and tablet, served by `verso serve` — the same window as on the computer, arranging itself for the screen it has. On Android there is also the [[#The Android App|app]], the same window installed. This note shows what changes with a finger instead of the mouse.

---

## The Phone Screen

On a screen less than 760 px wide:

- **One bar, at the top**: the **note's name** with its folder under it, the **mode** button (the book in Reading, the pencil in Edit: a tap switches between the two), the pane's **⋯**, the button with the **number of open tabs** — at the right end, where the thumb reaches — and the **Notifications** bell. The rest of the screen is the text's. The side ribbon and the desktop status bar go away.
- **The tabs button** (or a tap on the note's name) opens a sheet just under the bar: the **open tabs** (a tap brings a tab to the front, the **×** closes it), the note's **path** (each folder opens its view), the three modes by name — **Reading**, **Edit** and **Source** — and five actions: **Files** (the drawer with the tree), **Search**, **New note**, **Commands** (the palette) and **Panel** (the right drawer: outline, links, tags, bookmarks, focuses, calendar — and the Table and the music, when on). A tap outside the sheet, or Android's Back, closes it.
- **The bottom bar** repeats those five actions and is on: a **pill of glass** floating over the page, with the five marks and no words, in the same order (a screen reader says each one's name, and the tabs button's sheet shows them with their names). The page runs under it to the screen's foot, and a note's last line always scrolls above it. When the Table has new messages, the count shows on the corner of **Panel**'s mark. The pill steps aside while the keyboard is up, while a drawer (the files, the right panel, the Table's sheet) is open — the drawer reaches the foot and closes with a tap on the page beside it — and while a board's tools hold the foot. To give the whole screen to the text, turn off **Bottom bar always shown**, at the end of the sheet, or use **⋯ › Hide the bar on scroll**: the bar goes as you scroll down, reading, and comes back when you scroll up a little or tap the page. To keep it there, **⋯ › Bottom bar always shown**; the choice is kept.
- **Back to the note before**: on Android, the system's **Back** first closes what is open — a menu, a dialog, a drawer — and, with nothing left open, goes back to the pane's previous note; it leaves the app only when there is nowhere to go back to. On an iPhone, and on Android too, **⋯ › Back** and **⋯ › Forward** walk through the pane's notes. In a phone's browser, its **Back** does what Android's does: it closes what is open or returns to the tab before. On a sheet opened from the map, **‹ Map**, beside the name, goes back to it.
- **The title shows once**, in the top bar. What sits beside it on a computer — **sticker**, **Rename**, **cover**, **bookmark**, **who sees it** and **Add property** — is in the **This note** section of the tabs button's sheet, in that order.
- **The tree is a drawer**: it opens with **Files** and closes with a tap outside it.
- **Swipe sideways to open the drawers**, without the bottom bar: draw a finger across the note from left to right and the **files** come in; from right to left, the **right panel**. The drawer follows the finger; let go past about a third of the way (or with a quick flick) and it stays; before that, it goes back. Swipe the other way — on the drawer or beside it — to close it. Start away from the screen's edge: on Android, a swipe from the edge is the system's Back; Verso asks Android how wide that band is (it changes with the Back sensitivity, in the phone's settings) and starts only past it. What already uses a sideways finger keeps it: selected text, fields, wide tables and code that scroll sideways, the kanban, boards, drawings, maps, the graph, the data graph and a zoomed PDF. To turn it off — for instance, if the gesture gets mixed up with your phone's Back: **Swipe sideways to open the panels**, in the tabs button's sheet or in **Settings › Appearance › Phone**.
- **One pane at a time**: a layout split into [[10 - Tabs, Panes, Workspaces and Windows|side-by-side panes]] shows just one, with a **1/2** button in the top bar that switches panes. The layout is kept and comes back whole on a wider screen.
- **The tools of a narrow pane** fit in a **…** button: back, new note, the tabs and the **Tab actions…**.
- **A warning that matters** — a save that failed, the connection to the server — shows at the top of the pane, with the **Notifications** bell beside it; the notifications' warnings show at the top too.

On a tablet held upright, and in any window up to 1100 px, the tree is a drawer too (with the ribbon at its top) and the right panel stays; on a wider screen both side bars stay. The tree's rows are taller for the finger.

---

## Tap, Hold and Drag

- **A tap** opens, like a click.
- **Tap a folder's row** anywhere to open or close it — no need to hit the little arrow (with a mouse it is the same: a click on the row). The folder's own page opens from the small **folder button** at the end of its row (or from **Open the folder's page** in its menu).
- **Hold and release** is the right click: it opens the menu of a tree row, a tab or a card.
- **Hold and drag** moves: a note to another folder, a tab, a kanban card. Dragging without holding first just scrolls the list.
- **Nothing by gesture alone**: the focused tree row has a **…** button beside it with the same menu, and each kanban card has its own.
- **Organize › Select** in a row's menu turns the tree into a selection: a checkbox on each row and a bar with **Move to…**, **Copy relative paths**, **Move to Trash** and **Done** (what you may not do in the folder is not there).
- **Keep open**, in a tab's menu, keeps a preview tab, and **Open**, in a note's menu, opens without preview — what the double click does on the computer.

---

## Writing

- **A link in Edit mode**: a tap puts the cursor in the link, as in any text, and a little card beside it offers **Open** and **Edit link**. On the computer it is still `⌘` + click; see [[02 - Links, Anchors and Embedded Notes]].
- **Photos and camera**: the toolbar's **Insert image** button opens a menu with **Photos and files…** (the phone's gallery and files), **Take a photo** (the camera; the photo enters as `Photo YYYY-MM-DD HHMMSS.jpg`) and **From the folder…**. The image is copied to the note's attachments folder and the embed goes in at the cursor; see [[18 - Documents and Media]].
- **No block handles**: the computer's `+` and ⋮⋮ need the mouse over the block, so on the phone they do not appear — and the text starts at the screen's ordinary margin. The keyboard bar takes care of the blocks.
- **The keyboard bar**: with the on-screen keyboard up, a row above it, scrolling sideways, brings **+** (a new block below), **Turn block into…** (heading, list, task, quote…), `[[`, `/`, outdent and indent, **move block up** and **down**, **delete block**, the **block menu** (duplicate, copy link…), undo, redo and hide the keyboard. The commands apply to the block where the cursor is; menus open above the bar. See [[05 - Blocks Like in Notion]] for what a block is.
- **The cursor stays above the keyboard**, and the menus — the `/`, the link and tag suggestions, the stickers — open in what the screen shows.
- **Line numbers** in Source mode go away on the phone, unless you turn them on in **Settings › Editor**.

---

## Bases, Graph, Boards and PDFs

- **The kanban** of a [[14 - Bases and Data Views|base]] moves one column at a time, letting you see the edge of the next; hold a card to move it, or use **Move to column…** in its menu.
- **The [[15 - Graph View and Connections|graph]]**: the settings live in a closed panel, opened by the **Graph settings** button; pinch zooms in and two fingers pan.
- **A [[20 - Board and Relations|board]]** gives the screen to the drawing. With the phone upright, the drawing tools — in the same order as on the computer: hand, selection, rectangle, arrow, pencil, text, eraser and the `⋮` of the others — are one bar at the foot, **in the place of the bottom bar** — even with **Bottom bar always shown** on; its actions are still in the tabs button's sheet. With the phone on its side, the tools become **one column at the right edge**, and the board keeps the whole height. **Undo** and **redo** are in the top bar. The rest of the board is in the tabs button's sheet, in its **Board** part, also in the computer's order: **Board | Text**, **Export, background and help**, **Text card**, **Picture or PDF…**, **Note or file…**, **Link…**, **Web page…**, **Loose arrows**, **Search the board** and **Outline** (which opens over the board and closes with its ×). Since a finger on the board draws instead of swiping, a **slim tab on each edge** of the screen opens the drawers: the left one the **files**, the right one the **panel** (on its side, it sits at the left of the tools' column). They show on a drawing, the graph, the data graph and a map too. What acts on a selection — colours, stroke, Open, Crop — shows only while something is selected. A scene's rail of modes takes the foot too, in the bottom bar's place. A board you only read, with no scene, keeps the bottom bar floating over it.
- **Pinch** zooms the whole page, as on any site — except on the graph, a board and a PDF, which use it for themselves.

---

## On a Server

What the server is and how to install it: [[31 - Verso on a Server]].

- **Someone who only reads** the folder sees a closed lock beside its name (*You only read this folder*), and nothing that changes the folder shows up; if they try to write, move or rename something, a short notice says they only read it, near where they tried.
- **Copy link** gives the note's address on the server, and **Open in a new browser tab** does the job of the new window.
- **A web page** in a note shows up inside the note, with a link to open it in a tab when the site does not allow being shown inside another.

---

## Pair the Phone with Your Computer

With no server to set up: Verso on your computer can itself serve the folders you tick to the phone — to its **browser**, with nothing to install, or to the **Verso app** on it, which keeps a copy of its own — **over the network both are on** (your home, for example). It is the same server as `verso serve`, inside the app. **Turn into a server** has two boxes, **On my network** and **By an internet link (Cloudflare, testing mode)**; a phone pairs **over the network only**, and the link for playing with people who are away is [[30 - A Table over the Internet]]. It stays **off** until you turn it on, and turns off again when the app closes. While it serves, the **Verso icon** (the app's mark) shows in the Mac's menu bar (or in Windows' notification area), with a menu **Serving N folders… / Stop / Open Settings**; on Linux the mark sits in the app's status bar.

1. On the computer, **Settings › Turn into a server**. The folder open in the window comes first, with its tree of folders; the other folders you have already opened are in the **Recent** group. Tick the folders the phone may see — none comes ticked. To serve **only some folders inside** a folder, tick it and choose in its tree (the open folder's is already open; for recent ones, **Choose folders**). Tick only what the phone may see: each ticked folder reaches the phone as a folder of its own, the rest of the folder does not show up for it, not even by name, and the folder's attachments folder (the one Obsidian configures) goes along, read-only and files only (unticking the last one stops serving the folder; to serve it whole, **Serve the whole folder** in the tree). In **Where to serve**, leave **On my network** ticked (it comes ticked). Then tap **Turn the server on**. The first time, Verso explains what the system is going to ask (local network, firewall) before asking; if you refuse, it says how to allow it, without touching the firewall on its own.
2. Tap **Pair a phone**. The computer shows a **QR**, the address and an **eight-letter code**, valid for **2 minutes** and one use.
3. On the phone, either way:
   - **In the browser:** point the camera at the QR (or open the address in the browser and type the code). The browser warns that the certificate is not from a known authority: it is the certificate the app itself made for your computer. Accept it — **only on a network you trust**.
   - **In the Verso app:** **Settings › Servers › Pair with a computer at home**, type the **address** and the **code** the computer shows, and tap **Pair** (see [[#The Verso App Paired|below]]).
4. On the computer, **Was it you who scanned this QR?** appears (for the app, **Was it you who typed this code in the Verso app?**), with the phone's name, address and the time. **Allow** lets the phone in (*Can edit the notes* comes ticked; untick it for the phone only to read. A phone that edits comes in as **you**, the computer's owner, so it also **deletes** — into the folder's trash — even when it received only part of the folder); **Not me: refuse** ends the code. Three wrong codes close the window.
5. The phone opens Verso's window with the ticked folders. In **Settings › Turn into a server** you see the paired phones and **Revoke** any one: its session ends right away. Up to 4 phones can stay paired; how many are **connected at the same time** is the **Devices connected at once** setting (1 to 16, 4 by default) — a phone over the number sees a message saying what to do and connects by itself when there is room. **Forget all phones** and **Replace this computer's identity** end all pairings at once.

What stays out on purpose: the phone **never** opens folders you did not tick, does not see your disk, does not make the computer open anything in the system, does not change the app's settings and does not open a folder someone else shared with you on a UniVerso (in that case, open the UniVerso's address on the phone; that folder's page and Settings say *shared with you on …: only its owner can serve it*). If the computer's address changes — another network, a VPN that connects —, the server **stops by itself** and warns you; you have to turn it on again, and the browser pairs again (the paired app finds the computer by itself, below). On a network with client isolation (a café, a hotel) the phone cannot reach the computer, and Verso says so.

**The browser keeps no copy**: it uses the window only while it is home and the computer serves. The app's certificate is **not from a known authority**, so the phone's browser treats it as insecure and does not let the folder be [[#Offline|available offline]]. For a copy that goes with you, pair the **Verso app** instead (below), or use a UniVerso with real HTTPS, or `tailscale serve` — see [[31 - Verso on a Server]].

### The Verso App Paired

The Verso app on a phone or a tablet (Android, iPad, iPhone — or another computer's) pairs with the computer by the same **Pair a phone**: it is one of the 4 phones, reads or edits as you chose in **Was it you?**, and **Revoke** ends it like any. What changes is that **it keeps a copy**:

1. Once paired, the computer shows in **Settings › Servers** as **Computer at home**, with your name. Its folders are the ones you ticked.
2. **Open here** on a folder asks where to keep the copy and how much it takes, then **Download and open** downloads it, as with a UniVerso's folder ([[#The Android App|below]]).
3. The copy **opens offline, anywhere**. What you change waits and goes back to the computer — and what changed there comes here — whenever the phone is on the home network **with the computer serving**. Away, the status bar says calmly *Away from the computer at home: the copy works without it*, and the app tries again now and then on its own.
4. **The computer's address changed?** (Home routers give new addresses now and then.) The app tries the addresses the computer has served on — the cable and the Wi-Fi, for instance — on the same port. If none answers, it **looks for the computer on the network by its key**: while it serves on your network, the computer says on the network that a Verso is there, with its key's fingerprint (and nothing else: no name, no folders). The app takes the address it finds only once the computer answers there **with the same key** it paired with — another device announcing the same fingerprint is ignored. Found, the app keeps the new address and syncs; no need to pair again. (With only the internet link on, the computer does not announce itself.)
5. **How long without speaking to the computer?** A paired app leaves after **90 days** without a sync with the computer; on the computer, **Settings › Turn into a server › A paired app leaves after how many days without speaking to this computer** changes it — 7 to 365 days, or **Never**. Past that, pair again the same way: it is the same computer, so the **same copy** stays bound, nothing downloaded twice. A phone paired through its **browser** leaves after 14 days.
6. **Replace this computer's identity** (on the computer) ends the pairing: the app says *the computer at home's identity changed… Pair again*, and sends nothing — the same words if another device ever answers at the computer's address pretending to be it.

**Why it is safe on a network you do not control:** the code **does not cross the network**. The app proves it knows the code, and the computer proves the same, each over the key the other shows; then the app trusts **that key only**, and nothing else, every time it connects. Someone in the middle cannot pass for your computer, and has a single try, in 2 minutes, at guessing the code. The browser's way does not have that guarantee: it trusts the warning you accepted.

---

## Offline

On a server with HTTPS (over plain HTTP this option is off, and Verso says how to turn HTTPS on), a folder can be made **available offline** on this device — on the phone, the tablet or a computer's browser. It is a choice for each folder, for this device only, and starts off.

1. Open the folder and go to **Settings › Offline**. Before keeping it, Verso says how much space it will take — the notes and text files whole, the attachments, the window's code — and asks the browser not to delete the copy. If it does not promise, that is written out (likelier on the iPhone; installing the page on the home screen — **Share › Add to Home Screen** — helps).
2. **Attachments**: pictures and PDFs are kept **after being opened**, or all at once, with **Keep every attachment**.
3. Done: the window opens **with no connection**, shows the kept folders, and you read and write the notes. Search, links and the graph are computed from the kept notes, and say so: *offline: from the notes on this device*.
4. What you change waits, and the status bar says how many changes are waiting. When the network returns, they go up **by the same sync rules as the desktop app**: two notes that only gained lines at the end become one; a note changed on both sides keeps the server's version and yours in a copy, listed in **Settings › Offline**; deleting many files at once asks for your confirmation. A message says *Back online: n changes sent*.
5. **Signing out** deletes this device's copy, after saying how many changes have not gone up yet. If the **server ends the session** (the admin ended the device's sessions, you ended your other sessions somewhere else, the idle limit passed), the copy goes away at the next connection, **except the changes that had not gone up**: they stay in this browser, and the window says how many. **Sign in again with the same account** and they go up, checked by the server like any sync (a note that changed there meanwhile becomes a conflict copy, never overwritten). If **another account** signs in on this browser, the changes never go up under it nor show in its folders: Verso only says how many there are and offers **Discard**; they stay kept for their own account until it signs in again on this browser, and are never handed to another account. The copy is **not encrypted**: the browser's storage is as safe as the unlocked device; **Signing out** deletes the kept changes too.

Someone who only reads the folder keeps what the server hands them — without what is hidden from readers ([[31 - Verso on a Server]]).

---

## The Android App

The Android app is the same Verso as on the computer, in an APK you install on the phone (outside the store: Android asks once to allow installing apps from elsewhere). The screen is the one the rest of this note describes; what changes:

- **The phone's folder** lives **inside the app**: the first time it makes the folder *Verso* and offers this tutorial. No other app sees it, and it is **deleted with the app if Verso is uninstalled** — **Settings › Sync** says so. To keep a copy, sync it with a UniVerso or with a cloud (WebDAV, S3, see [[35 - Syncing with a Cloud]]); the cloud's password stays in Android's encrypted store. Sync runs **while the app is open** and carries on where it stopped when it opens again; with **Sync in the background** on (**Settings › Sync**, off by default) it goes on with Verso closed, under a notification — optionally **Wi-Fi only** or **Only while charging**.
- **A UniVerso**: in **Settings › Servers**, **Connect** opens the server's page in the phone's browser for you to sign in; then its folders show in the folder switcher (the folder's name, at the top of the drawer). The phone's name for the server is the one you gave it in Android's settings.
- **A computer at home**: **Settings › Servers › Pair with a computer at home** pairs the phone with your computer serving at home ([[#The Verso App Paired|above]]); its folders become copies as a UniVerso's do, below.
- **A server's folder becomes a copy on the phone, which opens offline**: tapping a server's folder in the switcher (or **Open here**, in **Settings › Servers**) asks where to keep the copy and first says how much it takes (*12 files · 3.4 MB*):
  - **Inside the app** — only Verso sees it; it is **deleted if the app is uninstalled** (the server keeps everything).
  - **Phone/Documents** — Obsidian and the other apps see it; the first time, Verso asks for Android's **All files access** (**Allow access**, turn it on for Verso and come back; then tap **Download and open** again).

  **Download and open** downloads the whole folder, says *Downloading: 3 of 12 files…* and then *Done*. The copy stays synced with the server: in **airplane mode** it opens like any folder of the phone, and what you change goes up when the network is back, with Verso open on it. Choosing the same folder again opens the copy at once, with nothing asked. A reader gets only what the server lets them read. To look at the folder without keeping anything, **Open on the server only, no copy** — that way works only online.
- **The phone as a server**: **Settings › Turn into a server** works as on the computer ([[#Pair the Phone with Your Computer|above]]), on the phone's Wi-Fi. While serving, a **notification** says what it serves and to how many devices, and the phone stays awake even with the screen off: **it drains the battery and warms up — keep it charging**. On mobile data only the **internet link** reaches the phone (**By an internet link**, as on the computer).
- **A folder other apps see**: in the folder switcher, **Open another folder…** walks the phone's storage — the one Obsidian, the file manager and Syncthing see — to a folder, or makes a **New folder…** there. The first time, Verso asks for Android's **All files access**: Android opens its page, you turn it on for Verso and come back. Such a folder stays on the phone even if Verso is uninstalled. The phone opens the folder it showed last; the switcher says where each one sits (*inside the app*, *Phone/Documents*).
- **Share with Verso**: in another app, **Share** a text, a link or a `.md` file and pick Verso — or open a `.md` with **Open with › Verso**: it becomes a **new note** at the top of the open folder, named by the file's name or the text's first line, and opens. The other app's file stays as it was; Verso keeps a copy.
- **The phone's sound at the table**: the game master on a phone has **Share audio** with *Sound of the phone's apps*: Android asks for the microphone once and shows its screen-capture prompt each time (allow it); what Spotify or a game plays then goes to the table. Apps that forbid it, and calls, are not heard.
- **Not on Android**: the terminal, the command line and the agents, several windows, a web page inside a note (it opens in the browser) and opening a loose file.
- **Updates**: in **Settings › General**, **Check for updates** looks for a new version; downloaded and checked, it goes to Android's own install screen, which asks before installing.

---

## The App for iPad and iPhone

The same Verso also comes to iPad and iPhone (iOS 16 or newer). For now it arrives **through AltStore Classic**, not the App Store:

1. On your computer, install **AltServer** (altstore.io) and, through it, **AltStore** on the iPad or iPhone. It signs apps with **your own Apple ID**, free, for 7 days at a time, and renews them by itself while the computer and the device are on the same network.
2. On the iPad or iPhone, download Verso's `.ipa` file from the version's page, open it with AltStore and tap **Install**.

Through **AltStore PAL** (no computer needed) Verso comes later, and **for now in Brazil only**.

What differs from Android:

- **The app's folder** shows in the **Files** app, under *On My iPad › Verso* (or *On My iPhone*): other apps open its notes there, and Verso sees what they change when it comes back to the screen. It is deleted with Verso unless it syncs. iOS opens only the folders in Verso's **Documents**: the folder switcher has no *Open another folder…*, which on Android walks the phone's storage.
- **A UniVerso** and **the device as a server** work as on Android, but iOS lets it serve only while Verso is on the screen. A server's folder you choose also becomes a copy that opens offline, always in Verso's **Documents**: it shows in Files under *On My iPad › Verso*, beside the *Verso* folder, with the server folder's name.
- **Syncing** happens with Verso on the screen: iOS stops the app when you go to another one, and what is left crosses as soon as you come back.
- **Not on iOS**: background sync, the internet link, the terminal, the command line and agents, and updates from the app itself (AltStore brings them).

## Screen Readers

With VoiceOver (iPhone and iPad) or TalkBack (Android), a double tap and hold does the same as holding: it opens the menu. The sideways swipe is an extra: **Files** and **Panel** stay as buttons. Every new button has a name, in Portuguese and in English.

---

Previous: [[28 - How Will You Use Verso]] · Next: [[30 - A Table over the Internet]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
