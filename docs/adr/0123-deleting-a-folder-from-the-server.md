# ADR 0123 — Deleting a folder from the server: its owner or the admin, into a folder trash, restored as it was or purged

- Date: 2026-11-15
- Source: a gap found on 2026-11-15 — on a UniVerso nobody could delete a
  folder itself (its server record: name, members, shares, quota, table,
  history, trash), neither its owner nor the admin; the owner could only
  delete the files inside. `Db::forget_folder` existed but only "this app is
  a server" used it (`local/parts.rs`), and so `remove_account` refused an
  account that was a folder's only owner, for ever. The maintainer, that day:
  *"como assim não consegue apagar? o dono não consegue apagar as pastas?"*
  The design is the coordinator's proposal of that day; what the build had to
  choose is marked **[PROPOSED]** below. Written by Opus 5.5; to be read by
  the other model ([0032](0032-author-and-reviewer-roles.md)).
- Related: [0073](0073-self-hosted-server-first.md) item 5 and
  [0074](0074-accounts-and-access-on-the-server.md) items 6 and 9 (folders, owners,
  the admin), [0080](0080-the-trash-with-expiry-and-restore.md) (the files'
  trash and its days), [0081](0081-sharing-between-people-on-one-universo.md)
  item 8 (a revoked share turns a device's sync off), [0083](0083-security-hardening-of-universo.md)
  item 6 (the fresh proof), [0091](0091-version-history.md) (the history),
  [0105](0105-read-links-without-an-account.md) (read links), [0113](0113-one-access-model-for-a-table.md)
  (the one answer), [0117](0117-this-app-is-a-universo-server.md) D2 (a
  folder of this computer rests, it is never deleted), [0012](0012-files-are-source-of-truth.md).
- Status in the briefing: not present; on acceptance.

## Context

A folder on a UniVerso is a directory under `VERSO_FOLDERS_DIR` and a row of
the server's database with everything that hangs on it: the grants of its
members, its shares and their people, its tables, its read links, its quota,
its bin's records, its sync log, and its versions in `history.sqlite`. Its
owner could delete every file inside, and the admin could give themselves a
role, but no door removed the folder: the row stayed, its people kept access
to an empty folder, and an account that was the only owner of one could not
be removed (`admin::acts::remove_account` refused it with `last_owner`, and no
other owner could be named from the console).

## Decision

1. **Who.** The folder's **owner** deletes it from the window's folder menu
   (the tree's root, *Delete this folder from the server…*) and from the
   app's Settings › Servers (*Delete from server…* on a folder they own); the
   **admin** deletes any folder from the console's folder page. Never a
   member, an editor, a reader, a table's player, a share's person, a paired
   phone or a read-only credential: the one answer of 0113 has a new action,
   `DeleteFolder`, the owner's alone (`owner()`: the master's seat, a
   credential that writes, not a phone), and the access vectors carry it. The
   server checks it on every request; an access token never reaches it
   (`Ctx::person`).
2. **Strong confirmation.** The dialog says, before it asks: how many people
   lose access (the members of the whole folder and the people of its
   shares, its owners left out), the tables that close (their players are
   among those people), the read links that stop, how long it can be
   restored, and, plainly, that devices with a synced copy **keep their
   files** and stop syncing — nothing is deleted on anyone's device. The
   folder's name is typed to confirm; the server compares it too
   (`name_mismatch`). Deleting and purging want a **fresh proof** (0083 item
   6, `ctx.proved()`), as the admin's other destructive acts do.
   **[PROPOSED]** The owner's deletion asks for the proof too, although the
   owner's deletion of a file (B8) does not: a folder takes its people and
   its history with it, as an account's removal does.
3. **The folder trash.** Deleted, the folder is **marked**, not removed
   (`folders.deleted`, `folders.deleted_by`, schema 25): every lookup of a
   folder (`Db::folder`, `folders`, `folders_of`, `role`, the shares given)
   skips it, so no door reaches it — windows, sync, rooms, tables, share
   links, read links, `/f/`, history, search. Every connection on it is told
   `gone: folder, reason: folder_deleted` and let go; an opening by one who
   had a place in it is refused with `folder_deleted` (a stranger is told
   nothing). Its files, rows and history stay as they were. Its pending
   invitations end. Its name stays taken while it is in the trash
   (`folder_in_trash`), and it is not listed as an unregistered directory.
4. **Restore.** Its owner (from Settings › Servers in the app, the list of
   folders in a browser) or the admin (the console's folder trash) restores
   it: everything comes back as it was — members, roles, shares, tables,
   read links, history. **[PROPOSED]** Pending invitations ended at the
   deletion do not come back (sent again). **[PROPOSED]** A device whose sync
   was turned off by the deletion turns it on again itself; nothing turns it
   on from the server.
5. **Days, then purge.** The folder trash keeps a folder for the server's
   trash days, **[PROPOSED]** the same `VERSO_TRASH_DAYS` the files' trash
   keeps deleted files (0080 item 3; 0 is for ever), counted from the
   deletion; the daily sweep (`trash::daily`) purges what is past them. The
   owner or the admin purges at once with **Delete now**, the name typed and
   a fresh proof given. A purge removes the directory (in `verso-fs`, a link
   removed and never followed), the folder's versions, and its row with
   everything that cascades from it; the directory goes first, so one that
   could not be removed keeps the folder in the trash for the next sweep.
6. **Devices.** A device that syncs the folder turns its sync off when told
   `folder_deleted` — live, or on reconnecting, when the server's list of
   folders names it in `deleted` — and keeps its files, said as *Off: the
   folder was deleted from the server on …* with the way back (0081 item 8's
   pattern). A window on it says *This folder was deleted from the server*.
7. **An account that is the only owner of folders.** The console's removal
   lists those folders and asks what becomes of them: **deleted** into the
   folder trash, or **given** to another account as its owner (the transfer
   path the build adds to the removal; an owner already gives ownership by
   granting the role). Without a choice the removal is refused as before.
   **[PROPOSED]** A folder deleted with its owner's account has no owner
   left: only the admin restores it, naming the account that will own it
   (with a fresh proof: it hands a folder over, as adopting one does).
8. **This app is a server.** Nothing of the computer's folders is deleted
   from here: a folder there stops being served in Settings, and its files
   stay the person's (0117 D2). The routes refuse it.
9. **The contract, additive (N/N-1).** `ServerFolders.deleted`
   (`DeletedServerFolder`), `FolderDeletion`, `FOLDER_DELETED`, and the app's
   commands `server_folder_deletion`, `server_folder_delete`,
   `server_folder_restore`, `server_folder_purge`, `server_prove_at` (a proof
   on a named server, for Settings › Servers). A server of a release before
   it lists no `deleted`; an app before it lists the folders it always did.
   The server goes first on a release.

## As built (2026-11-15)

- Server: `crates/verso-server/src/folder_bin.rs` (the acts and the routes
  `DELETE /api/folders/{id}`, `GET …/deletion`, `POST …/restore`,
  `POST …/purge`; `GET /api/admin/folders/deleted`, `DELETE
  /api/admin/folders/{id}`, `POST /api/admin/folders/{id}/restore`,
  `POST …/purge`), `db/folder_bin.rs` (schema 25), `admin::acts::remove_account_with`
  (`DELETE /api/admin/accounts/{id}?folders=trash|give&to=`), the access
  rule `Action::DeleteFolder`, `verso_fs::server::remove_folder`. Tests:
  `tests_folder_bin.rs`; and `tests_folder_bin_leaks.rs` (2026-11-16): a
  table's folder deleted with its players at the table, a lens open on a
  player's eyes and a read link — every door then tried by everyone who
  had one (the open windows' notes, rooms, table, campaign and sync
  commands, a window opened again, the lens's page, socket and files, the
  read link's page and files, `/f/`, the lists, the owner's members, shares
  and audit) answers nothing and carries no word of the notes; restored,
  the doors open again. Seen failing with `Db::folder` not skipping the
  trash. The schema migration is slot 25 (`folder_bin::FOLDER_BIN`); the
  table play's 26 came first on the branch.
- Integrated onto `feat/after-beta3` on 2026-11-16 from the stopped
  agent's work. A device's sync turned off by the deletion stays off after
  a restore until the person turns it on again (item 4: nothing turns it
  on from the server; the window says how).
- App: `app/src-tauri/src/folder_bin.rs`; sync turns off in `sync/task.rs`.
- Window: `app/ui/src/folderBin.ts` (the dialog and the folder trash), the
  tree root's menu, Settings › Servers, the browser's list of folders
  (`web/pages.ts`), the console (`web/consoleFolderBin.ts`).

## Consequences

- An account that owns folders can be removed, and a folder no longer
  wanted leaves the server with its people and its history.
- The folder trash holds the folder's whole size on the disk until it is
  purged; the console's overview counts it.
- Everything that looks a folder up by its id now skips one in the trash;
  a new door that reads `folders` directly must skip it too.

## Discarded alternatives

None recorded.

## Status

**Accepted (2026-11-21)**, as built: the maintainer accepted it and the
choices the build made (*"Pode ser"*, 2026-11-21). Proposed 2026-11-15 and
built at his request.
