// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The table's commands (ADR 0107). The table is a server's: one log per
//! table (a table of the folder, named by its root; none named is the
//! folder's default), kept in the server's database. A window on a server's
//! folder sends these to it (`remote.rs`); a folder of this computer alone
//! has no table, and the window shows the rolls of this run itself.

use super::*;
use verso_contract::{
    AudioShare, AudioShareStart, DiceStyles, OracleAsk, TableEntry, TableJoin, TablePage,
};

fn no_table() -> ContractError {
    refused("the table is a server's; a folder of this computer alone has none")
}

/// Join the folder's table.
#[tauri::command]
#[specta::specta]
pub fn table_join(
    color: Option<String>,
    styles: Option<DiceStyles>,
    table: Option<String>,
) -> Result<TableJoin, ContractError> {
    let _ = (color, styles, table);
    Err(no_table())
}

/// Leave the folder's table.
#[tauri::command]
#[specta::specta]
pub fn table_leave(table: Option<String>) -> Result<(), ContractError> {
    let _ = table;
    Err(no_table())
}

/// Change the colour and the dice looks shown in the roster.
#[tauri::command]
#[specta::specta]
pub fn table_look(
    color: Option<String>,
    styles: Option<DiceStyles>,
    table: Option<String>,
) -> Result<(), ContractError> {
    let _ = (color, styles, table);
    Err(no_table())
}

/// A page of older entries, before the entry numbered `before`.
#[tauri::command]
#[specta::specta]
pub fn table_history(
    before: Option<String>,
    limit: Option<u32>,
    table: Option<String>,
) -> Result<TablePage, ContractError> {
    let _ = (before, limit, table);
    Err(no_table())
}

/// A plain-text message, at most 500 characters.
#[tauri::command]
#[specta::specta]
pub fn table_say(text: String, table: Option<String>) -> Result<TableEntry, ContractError> {
    let _ = (text, table);
    Err(no_table())
}

/// An image (base64) written into the folder's attachments place and
/// shown at the table: not for a reader of the folder.
#[tauri::command]
#[specta::specta]
pub fn table_send_image(
    base64: String,
    table: Option<String>,
) -> Result<TableEntry, ContractError> {
    let _ = (base64, table);
    Err(no_table())
}

/// A file (base64) written beside the note or board the person edits
/// (`into`), in its `sub` subfolder (the window's attachments setting;
/// `assets` when the server does not accept it), with no entry in the chat
/// (ADR 0113 item 5, D); the file's path.
#[tauri::command]
#[specta::specta]
pub fn table_attach(base64: String, into: String, sub: String) -> Result<String, ContractError> {
    let _ = (base64, into, sub);
    Err(no_table())
}

/// Dice rolled by the server at the table, from no note's room.
#[tauri::command]
#[specta::specta]
pub fn table_roll(
    notation: String,
    source: Option<String>,
    path: Option<String>,
    secret: Option<bool>,
    styles: Option<DiceStyles>,
    occurrence: Option<u32>,
    table: Option<String>,
) -> Result<TableEntry, ContractError> {
    let _ = (notation, source, path, secret, styles, occurrence, table);
    Err(no_table())
}

/// An oracle draw made by the server at the table, from no note's room (the
/// palette, a board; decided 2026-12-06): `ask` as a room's, `source` the
/// note an oracle table lives in and `name` its name (a built-in table has
/// no note), `path` the note it was asked from, `secret` to the owners.
#[tauri::command]
#[specta::specta]
pub fn table_oracle(
    ask: OracleAsk,
    source: Option<String>,
    name: Option<String>,
    path: Option<String>,
    secret: Option<bool>,
    table: Option<String>,
) -> Result<TableEntry, ContractError> {
    let _ = (ask, source, name, path, secret, table);
    Err(no_table())
}

/// Pin or unpin an entry, for everyone at the table.
#[tauri::command]
#[specta::specta]
pub fn table_pin(id: String, pinned: bool, table: Option<String>) -> Result<(), ContractError> {
    let _ = (id, pinned, table);
    Err(no_table())
}

/// Delete a message or an image: its author, or an owner.
#[tauri::command]
#[specta::specta]
pub fn table_delete(id: String, table: Option<String>) -> Result<(), ContractError> {
    let _ = (id, table);
    Err(no_table())
}

/// Clear the table: an owner only; `keep_pinned` (default true) keeps the
/// pinned entries.
#[tauri::command]
#[specta::specta]
pub fn table_clear(keep_pinned: Option<bool>, table: Option<String>) -> Result<(), ContractError> {
    let _ = (keep_pinned, table);
    Err(no_table())
}

/// Play a sound file of the folder for everyone at the table (ADR 0116
/// section A): the game master's alone. `channel` is `music` (none: it);
/// with `ask`, nothing plays when some players of the table do not see the
/// file, and the answer names them. A folder of this computer alone has no
/// table: its window plays the file by itself.
#[tauri::command]
#[specta::specta]
pub fn table_play(
    path: String,
    channel: Option<String>,
    position_ms: Option<f64>,
    looping: Option<bool>,
    duration_ms: Option<f64>,
    ask: Option<bool>,
    table: Option<String>,
) -> Result<verso_contract::TablePlayed, ContractError> {
    let _ = (path, channel, position_ms, looping, duration_ms, ask, table);
    Err(no_table())
}

/// Play a sound file as a scene's ambience (ADR 0124 item 11), as the game
/// master: heard by the windows in that scene of the board (`at`) who see
/// the file; `ask` as `table_play`'s.
#[tauri::command]
#[specta::specta]
pub fn table_play_scene(
    path: String,
    at: verso_contract::SceneAt,
    looping: Option<bool>,
    ask: Option<bool>,
    table: Option<String>,
) -> Result<verso_contract::TablePlayed, ContractError> {
    let _ = (path, at, looping, ask, table);
    Err(no_table())
}

/// Change what plays at the table, as the game master: `wish` is `pause`,
/// `resume`, `seek` (`value`: the position, ms), `stop`, `master` (`value`:
/// the volume, 0 to 100), `loop` (`looping`) or `duration` (`value`: the
/// track's length, ms), made on the state at `revision` (an older one is
/// refused). A scene's ambience is named by `at` (channel `ambience`).
#[tauri::command]
#[specta::specta]
pub fn table_sound(
    wish: String,
    revision: f64,
    channel: Option<String>,
    value: Option<f64>,
    looping: Option<bool>,
    table: Option<String>,
    at: Option<verso_contract::SceneAt>,
) -> Result<Option<verso_contract::TablePlayback>, ContractError> {
    let _ = (wish, revision, channel, value, looping, table, at);
    Err(no_table())
}

/// The server's clock, for the window to keep its offset from it (ADR 0116
/// item 10).
#[tauri::command]
#[specta::specta]
pub fn table_time(table: Option<String>) -> Result<verso_contract::TableTime, ContractError> {
    let _ = table;
    Err(no_table())
}

/// This window cannot play the track at `revision`: the game master is told
/// who (ADR 0116 item 13).
#[tauri::command]
#[specta::specta]
pub fn table_cannot_play(
    revision: f64,
    channel: Option<String>,
    table: Option<String>,
    at: Option<verso_contract::SceneAt>,
) -> Result<(), ContractError> {
    let _ = (revision, channel, table, at);
    Err(no_table())
}

/// What this window's person hears now of the sound sources of `scene` on
/// `board` (ADR 0124 item 11): the files she sees and how loud, worked out
/// by the server from her own tokens; nothing of a source's place.
#[tauri::command]
#[specta::specta]
pub fn table_hear(
    board: String,
    scene: String,
    table: Option<String>,
) -> Result<verso_contract::TableHeard, ContractError> {
    let _ = (board, scene, table);
    Err(no_table())
}

/// Start sharing live audio to the table, as the game master (ADR 0116
/// section B): `share` names the source, its kind and the bitrate; with
/// `replace`, the table's live share ends in its favour (without, a second
/// share is answered `exists`). The answer carries the share's number for
/// the frames' header, and the count and rate only the sharer is told.
#[tauri::command]
#[specta::specta]
pub fn table_share_start(
    share: AudioShareStart,
    table: Option<String>,
) -> Result<AudioShare, ContractError> {
    let _ = (share, table);
    Err(no_table())
}

/// Stop the table's live share, as the game master; the sharer's window may
/// stop it from outside the table's panel.
#[tauri::command]
#[specta::specta]
pub fn table_share_stop(table: Option<String>) -> Result<(), ContractError> {
    let _ = table;
    Err(no_table())
}

/// Receive the table's live share (`listen`), or no longer: a window that
/// asks gets the last two seconds, then the live frames, as binary messages
/// on its connection; one that fell ten seconds behind is told
/// (`table-share-behind`) and asks again. The sharer hears its source
/// itself.
#[tauri::command]
#[specta::specta]
pub fn table_share_listen(listen: bool, table: Option<String>) -> Result<(), ContractError> {
    let _ = (listen, table);
    Err(no_table())
}
