---
title: Verso on a Server
tags:
  - verso
  - server
  - guide
---

# Verso on a Server

**UniVerso** is Verso without the window, on a machine of your own — a server at home, a NAS, any cloud. Your notes stay **ordinary folders of Markdown files** on its disk; you open them in a browser, on your computer, phone or tablet, and several people can work in the same folder.

> [!NOTE] Whoever hosts it can see the notes
> The server reads the files to search and to edit together: there is no end-to-end encryption. Whoever runs the machine sees what is on it, just like with a Notion of your own.

---

## Installing

A step-by-step guide for people who have never set up a server, with commands to copy, is in [[32 - Installing Your UniVerso, Step by Step]]. The summary:

Three ways, all the same program (the full guide is in `docs/reference/server-install.md`):

- **Docker**, for amd64 and arm64;
- **CasaOS and ZimaOS**, through a compose file;
- a **`.deb` or `.rpm`** package with a systemd service, for a machine without Docker — or the **guided installer** `universo.sh`, which downloads, checks and installs the right package on a Linux machine with systemd (Ubuntu, Debian, Fedora…) and takes care of HTTPS, the first admin and backups.

On a NAS or a VPS, step by step: [[33 - Installing the server on a NAS or a VPS]]; on Oracle's free server: [[34 - UniVerso on a Free Oracle Server]]. And, for a game session, the desktop app itself can be the server, with nothing to install: [[30 - A Table over the Internet]].

Two folders matter: `VERSO_DATA_DIR`, on a local disk, with the accounts and the indexes; and `VERSO_FOLDERS_DIR`, with the note folders, which can live on a NAS. The backup covers both.

The shortest path: paste the compose file, open `http://<the machine's IP>:7340` and use the setup link from the log. **Plain HTTP works**, from any device on the network, and is fine at home; on a public network the password and the notes travel in the open. **HTTPS is optional, later**, to unlock offline mode, notifications and passkeys: a reverse proxy, `tailscale serve` (the simplest path for the phone and the iPad) or the server's own certificate. Without it, Verso turns those features off and tells you, with the "How to turn on HTTPS" link.

---

## The first admin and the accounts

- The admin comes from the `VERSO_ADMIN_EMAIL` and `VERSO_ADMIN_PASSWORD` variables, **on the first start only**. Without them, the log shows a setup link that is valid for one hour.
- **Nobody signs up on their own**: the admin **invites**, with a single-use link that is valid for seven days, and sees who used it. An account the admin gave the **creates folders** power invites too, only into the tables of its own folders and only to read; in the console, **Made by** says who made each invitation.
- **One name per person at a table**: nobody of a folder — the game master, its members and those given a share of it — goes by another's name, not even in other capitals or accents. Someone accepting an invitation under a name someone at the table already has is asked for another right there, and joins with it; an account that exists already changes the account's name, which is the same at every table, and the page says why.
- Each folder has an **owner**, **editors** and **readers**. The admin does not enter a folder without granting themselves access — and that goes in the log the owner reads.
- Forgotten password: the admin makes a new-password link. Lost admin: `universo admin reset <e-mail>` on the machine itself.
- Lost phone: on the account page, in the console, **End sessions and tokens** signs the account out of every browser and device at once and revokes its tokens, without changing the password — and it goes in the log.
- All of this lives in the **administration console** (the `/admin` address, or Settings › Account › *Administer this server*), which only the admin sees: an overview, the accounts, the folders with each one's **quota**, the invitations, the log and the server's configuration.
- **Quota per folder**: the admin limits a folder's space; a write that would go past the limit is refused, and shrinking the folder is always possible. Near the limit, the window warns you.
- On a folder's page, **Latest changes to the files** says when, who and what — with the **device name** in parentheses next to the account, when the change came from a device's sync. The server's log also names the device when it refuses a change.
- **Needs a look**, on the same page, points out a name kept in **two files** on the server's disk (the accent in both forms, from before a name was a single file): only one syncs, and the line says which one to remove or rename.
- **Deleting a folder** (the folder's page in the console, **Delete the folder…**, with its name typed and the confirmation that it is you) sends it to the **Folder trash**, a panel on the Folders page: **Restore** brings it back as it was, **Delete now** purges it. A folder deleted together with its only owner's account has no owner: when restoring it, the admin says which account will own it. Its days are the files' trash's, `VERSO_TRASH_DAYS`.
- **Removing an account that is the only owner of folders**: the account's page lists those folders and asks what to do: **delete them** (they go to the folder trash) or **give them to another account**, by e-mail, as owner. Without a choice the removal is refused, as before.

---

## Your account

In **Settings › Account** — the person button, next to the gear on the side strip, or **Account** at the end of the sidebar on the phone:

- **passkeys** — sign in with your fingerprint, face or PIN, no password;
- the open **sessions**, and a button to sign out of all the others — ending a device's session **signs it out at once**, and its sync asks to connect again in Settings › Servers;
- **access tokens** for scripts, tied to folders and to reading or writing.

---

## Editing together

Open the same note in two windows, or with another person: what one types shows up in the other as it is typed, with the cursor and the name — the name of the account of whoever is typing, set by the server: nobody appears under someone else's name. The server writes the file when the edits settle, and **never writes over** a change made outside — that one shows the difference so you can choose, as Verso has always done.

Not just notes: **everything you edit in the window** is edited together, the same way.

- **A board**: what each person draws, moves or writes shows up in the other as they do it, and both people's changes are kept. You see each person's **pointer** and **selection**, with the name. If two people touch the **same shape** at the same time, the newer version stays, as Excalidraw decides; a shape that was **deleted** stays deleted even if someone was dragging it — and the ⌘Z of whoever deleted it brings it back.
- **A text file** (`.txt`, `.json`, `.csv`, a page's code) and **a base** — including the filters, sorts, columns and views changed by the base itself: letter by letter, as in a note.
- **A note on a board card**: edited inside the card, it is in the same room as whoever opened it in a tab.
- The tab says who is there — *live, with Ana* —, and a screen reader hears who comes in and who goes out.
- A canvas saved by another program in another layout only enters the room after the first save here, which shows the difference first. A drawing from the Excalidraw plugin stays view-only; its text is a note, edited together like the others.

In a note, a board or a text file that changed on disk while you were typing, there are three ways out: **Discard mine and reload**, **Write mine over it** or **Keep both** — the disk's version keeps the name, and your text goes to a copy beside it, with the name that sync gives to a conflict.

---

## From the desktop app

In **Settings › Servers**, pick the server under **Found on this network** (the app finds it on its own when it is on the same network) or type its address, and connect: the app **copies a code** to the clipboard and the browser opens the server's page, where you **paste the code** (or type the one the app shows) to **allow this computer** — nobody pastes a token. The page never takes the code from a link: a link someone sent you, with the code of their device, approves nothing until you paste the code from the app in front of you. After the code, the page says **who asked** — the device name, the address and the time of the request — and asks: *Was it you who asked, on this device?* **Approve this device** or **It was not me: refuse**. An address and a time that are not yours: refuse. If the sign-in is refused, or the code's ten minutes run out, **Settings › Servers** says so in place of *Waiting…*, with **Try again**, which asks for a new code. Then pick a folder on the server (in the folder switcher, or **Open here** in Settings › Servers): the app asks **where to keep a copy** of it — on a computer, you choose the folder it goes in — and first says how many files and how many MB it has. **Choose where and download…** downloads the whole folder, shows its progress and opens it; it stays **synced** with the server (as in *Syncing*, below) and opens without a network. Choosing the same folder again opens the copy, with nothing asked. To work on the server directly, with no copy, there is **Open on the server only, no copy** — online only.

**Confirm it is you on this computer.** Some actions on a server — inviting someone to a table or a folder, sharing, a read link, the admin's changes — ask you to **confirm it is you** when you last did more than ten minutes ago. On a Mac or a Windows computer connected this way, the dialog offers **Confirm with Touch ID or the Mac's password** (on Windows, **Confirm with Windows Hello**) first: the system asks, and the app proves it to the server with a key of this computer, made when you allowed it and kept in the system's keychain. You never need to know the account's password on this computer. The password stays right below, as the way back: if you cancel the system's check, or it does not confirm you, the dialog says so and the password field takes the focus. On Linux, on a phone, and on a computer connected before this existed, the dialog asks for the password; connecting again in **Settings › Servers** gives such a computer its key. Signing out, or the server ending this device's session, forgets the key.

That is also where **this device's name** lives — by default, the system's name. Give it a name of your own (two computers with the same system name stop being confused with each other): it goes into the name of conflict copies, the server's session list and each folder's latest changes.

**Two people on one device**: the copy of a folder belongs to the account that brought it. If you sign out and someone else signs in to the same server, **Open here** makes a copy of theirs beside yours, with only what they may see, and yours syncs again when you sign in. The files of your copy stay on the device, though: before lending it to a player, take the folder off it.

---

**With no server at all**: the desktop app is a server too, in **Settings › Turn into a server**. **On my network**, it serves the folders you mark straight to your phone, with no account and no password — the phone is paired by a QR and you allow it on the computer; see [[29 - Verso on Phone and Tablet#Pair the Phone with Your Computer|Pair the phone with your computer]]. **By an internet link**, it takes in people from outside with invitations, accounts, the Table and read links, like a UniVerso, while the computer stays on; the Verso of someone you invited connects through **Settings › Servers** with the link's address. See [[30 - A Table over the Internet]].

## Syncing a folder from this computer

Opening a server folder **on the server only, no copy** is working **online**: everything goes over the network. **Syncing** — what picking a server's folder already does with its copy — is the other way: the folder lives on this computer — it opens without a network, Obsidian reads it, the backup copies it — and the server keeps the same files for your other devices, the browser and whoever shares the folder with you.

With the folder open, the shortest way is **Settings › Servers › Sync ‘your folder’**: one click makes the folder on the server, with the name of this one (`Name (2)` if there is already one with it — it never merges into another), and turns sync on. On a new server it is the only step, and whoever installed it (the admin) always can. In **Settings › Sync**, pick the server and **a new folder** (with the name of this one) or one you already have there. The folder's size shows before anything crosses. After that:

- a change on one side goes to the other — on save, when the server signals, on reconnect and every five minutes; with no network, it waits;
- large files go **in pieces**, and are only written once they arrive whole;
- **the first time nothing is deleted**: what only one side has goes to the other;
- a file **renamed or moved** on one side — here, in the browser, on another device — is renamed on the other too, never deleted and made again, even when it was also edited just before; a note open in a tab follows it to its new name. If this computer edited it meanwhile, the edit goes with it to the new name (edited on both sides: a conflict under the new name); if the new name is already another file's here, both are kept;
- if both sides changed **the same note offline**, it is **merged by block**, on its own: each paragraph, heading or list item changed on one side only keeps that side's change; what both added at the same place stays, the server's first; different properties changed on each side both count. Recent activity says *merged — by block: 2 from here, 1 from the server*;
- if both changed **the same paragraph**, the rest is merged and that part stays in the note in a **conflict** box with both versions, one after the other, each with the side it came from (*On the server — Ana, MacBook*, *On this device — iPhone*) and the time. Keep what you want and delete the box — in Obsidian it shows as an ordinary box. The same property changed on both sides keeps the server's value, and the box just below the properties shows both;
- in **Settings › Sync › Merged by block**, **See what was merged** shows each part with the side it came from, and **Undo the merge** leaves everything as it would be without it: the server's version goes back into the note and yours stays in a conflict copy. This holds for 30 days and while the note has not changed since; otherwise the note's history has the versions from before. Bases (`.base`) merge by key the same way;
- a **board** changed offline on both sides merges **by card**: a card moved or edited here and another one there, both kept; the cards each side added, both, the server's first. The drawing merges the same way, stroke by stroke: a stroke drawn or changed here and another there are both kept. The same card or the same stroke changed on both sides is a conflict copy, as below;
- what does not merge is still a **conflict**: the server's version keeps the name, and this computer's sits beside it, like `Note (conflict, Mac, 2026-10-10 15.34).md` — a board whose same card both changed, an image, a text file, a note over 4 MiB, or a note this device had not synced before (it keeps, outside the folder, the last agreed version of each note, and merges from it). Recent activity says why. In Settings › Sync, the list of conflicts shows **the difference**; merge by hand and delete the copy;
- a name with an accent is **a single file** everywhere, even if one system stores the `é` whole and another as `e` plus the accent (as old Macs wrote it): each computer keeps the spelling its system gave the name, and the same file changed on both sides is a conflict;
- if sync were about to delete **many files** at once — more than a fifth of the folder, or more than 50, and at least 3 —, it **stops and asks**: a folder that was moved or a disk that did not mount looks like deletions. The question says where the files would go from, this computer or the server, and nothing crosses until you answer;
- what stays out (the server's quota, a file that is not on the computer) shows up with the reason, and **Recent activity** lists what went and came — what came from the server says by whom and on which device, like "by Ana on Ana's MacBook".

The status bar shows the state — *Synced*, *sending 3*, *Offline*, *Server unreachable*, *Paused*, *1 conflict* — and a click on it opens the section. With the server down, the section says which server did not answer, and *Sync now* tries again; *Sync this folder* and the folder list in Settings › Servers say the same right there, with **Try again**. Whoever only **reads** the folder on the server receives the changes; the ones made here stay here. Turning it off leaves both sides as they are.

Files that iCloud or OneDrive left only in the cloud show in **Settings › Sync** as *files not on this computer yet*, with the **Download N files (X MB)** button: it says the size first, refuses to start if the disk cannot hold them (or if the free space cannot be told), downloads one at a time with progress and a **Stop**, and the ones that come down sync on the next pass. A file that synced before and went back to the cloud asks nothing: the quiet line *are only in the cloud; the server has them* counts it, and it is never deleted on the server.

### Editing together in a synced folder

While sync is connected, a note opened here **joins the same room** as whoever opened it in the browser or on another device: you edit together, live, with each person's cursor and name. The server writes the note when the edits settle, and sync brings the file to this computer — no conflict copy of your own text.

- Beside the title, and in the status bar, the note says its state in words: *live, with Ana and Bia*, *live, alone* (*in another window too*, when it is your own), *catching up…* while what you changed offline is sent before joining.
- **Did the network drop?** The note stays *local — offline*: your text stays on screen and is saved on this computer. When the network is back, the note rejoins the room and what you typed is merged, letter by letter, with what the others typed. If the room is already a different one (a long time passed, the server restarted), sync compares as usual — and, if both sides changed, your version stays in a copy beside it. Nothing is lost.
- **Pausing** sync leaves the note *local — sync paused* until you resume.
- Whoever only **reads** the folder shows up in the note, with their name, and does not type.
- A change made **outside Verso** (Obsidian, a script) to the open note crosses like any other: it enters the room; if the room had already saved something else, the two are merged by block, as offline, and the result enters the room.
- Do not want to edit together in this folder? In **Settings › Sync**, turn off **Edit notes together while online**: notes go back to being edited only here and cross on save. It is a setting of yours, for this computer — it does not go into the folder. With it off, the note and the board say **Live editing is off for this folder**, in a button that opens this setting.

Boards, text files and bases opened here also go live, the same way; attachments cross as files.

---

## Sharing with someone else

Each person has their own vault in the same UniVerso. To share **one folder** of yours with someone else, right-click the folder in the tree and choose **Share…**: type the e-mail of their account on this server and the role — **reads** or **edits**. To share **the whole vault**, the same dialog is in the tree root's menu, **Share the whole folder…**. Only the folder's owner shares; whoever receives it does not pass it on.

Whoever **edits** a shared folder writes, creates, renames and moves inside it, but **only the owner deletes**. Taking a file out of a shared folder deletes it for those it is shared with, so that is the owner's alone too. In the window of the computer of someone who edits, **Delete** is not even offered on a synced folder that is not theirs (the menu, the selection bar, the keys and the palette say why). If a file is deleted or taken out there anyway, outside Verso, the server refuses and the file goes back where it was — nothing is lost, and Settings › Sync says why.

A shared folder gets a little person mark in the tree. In the dialog, change someone's role or take their access away — the dialog asks first, and that person's open windows close the folder at once. What they had already synced stays on their computer, and sync of that share is **turned off**: the status bar and Settings › Sync say that whoever shared revoked the access, and when.

If the folder's notes show images kept **outside** it — the attachments folder at the vault root, as Obsidian does it —, the dialog warns you and offers to **include the attachments folder, read-only**.

Whoever receives it sees the folder as a folder of **their own**, with its name and the owner's — *Campaign (Sérgio)* — under **Shared with me**: on the folder button, at the top of the sidebar (which groups **On this computer**, **Mine** and **Shared with me**), in Settings › Servers and in the account in the browser. It opens in a window of its own and, in the desktop app, syncs with a folder on this computer just for it — never inside your vault. Nothing from outside the shared folder reaches it: a link to a note outside shows up as **not in what was shared with you**, without creating a note. A board in the shared folder is the same: a card of a note outside it is a **locked card** that names nothing — in the window, on the copy the desktop app syncs, and live — and whoever **edits** draws on the board together with the owner, each seeing the other's changes as they happen; what they save keeps the owner's cards as the owner left them. If the receiver **renames or moves** a note in the folder, the owner's links to it in notes **outside** the share change too — the server rewrites them, like Notion, without the receiver seeing those notes; an owner's note that was open at that moment stays as it was. And the numbers the receiver sees — the notes in the status bar, a base's counts and sums — count only what was shared.

This demo vault does not have two accounts: to see the other side, use two browsers on one UniVerso.

Whoever only **reads** a note does not receive its `[!secret]` blocks: the game master's secret stays in the note for whoever edits it (see [[22 - Dice and Random Tables#The Game Master's Secret|the game master's secret]]).

## A read link, with no account

For players, or anyone, to **read** the world without making an account, the folder's owner makes a **read link**: right-click the folder and choose **Read link…**, or a note and choose **Copy read link…**. Pick the expiry (none, 1, 7 or 30 days, or until a date) and, if you like, a **password**. The address (`/r/…`) shows **once**, already copied: the server keeps only a mark of it. Whoever opens it reads, in a browser, only what the link points at — the folder, or the note and what it embeds —, in the reader's view: **without** the `[!secret]` blocks, no editing, no history, and a link to a note that was not shared shows as plain text *(not shared)*. Dice roll in the reader's browser and write nothing.

Before the link is made, the dialog says how many notes have secrets and that readers will not see them. The tree marks what has a live link, and the panel lists the links with who made each and when it was last opened. **Revoke** ends the link at once, open pages included. Read links **start off**: whoever runs the server turns them on in *Administration › Server* (in the app serving over the internet, with **Turn read links on**; see [[30 - A Table over the Internet#Read links]]), and turning them off ends them all. A wrong password counts as a refused sign-in, and the owner is mailed when there are many — if the server has a mail server set up (`VERSO_SMTP_URL`).

## Deleting the folder from the server

Only the folder's **owner** (and the admin, from the console) deletes the folder itself from the server; someone who edits, reads, plays at a table or received a share never does. Right-click the top of the file tree (on a phone, a long press) and choose **Delete this folder from the server…**; in the desktop app, also **Settings › Servers**, the **Delete from server…** button on a folder of yours.

The dialog says, before it asks: how many people lose access (the folder's members and the people of its shares), how many tables close, how many read links stop, how many days the folder can be restored — and, plainly, that **devices with a synced copy keep their files** and only stop syncing: nothing is deleted on anyone's device. You **type the folder's name** to confirm, and the server asks you to confirm it is you if the last confirmation was more than ten minutes ago.

The folder goes to the **Folder trash**: it disappears for everyone, and open windows say *This folder was deleted from the server*. Each device's sync shows *Off: the folder was deleted from the server on …*. The name stays taken while it is there. You restore it in **Settings › Servers** (the **Folder trash** section under the server's folders) or, in the browser, in the list of folders (**Open another folder**): members, roles, shares, tables, read links and history come back as they were (pending invitations do not; just invite again), and whoever synced it turns its sync on again in **Settings › Sync**: the server turns nobody's on. It stays for the same days as the files' trash (`VERSO_TRASH_DAYS`, see [[33 - Installing the server on a NAS or a VPS#7. The trash and its limits|the trash]]); then the daily sweep purges it, or **Delete now**, with the name typed and the confirmation, purges it at once.

In the app that serves your own folders (**This app is a server**), none of this deletes anything: the folder only stops being served, in Settings, and the files stay.

---

For the phone and the tablet, see [[29 - Verso on Phone and Tablet]]; to roll dice and draw from a table, [[22 - Dice and Random Tables]].

Previous: [[30 - A Table over the Internet]] · Next: [[32 - Installing Your UniVerso, Step by Step]] · [[00 - Welcome to Verso|Home Page]] · [[Verso Tour.canvas|Verso Tour]]
