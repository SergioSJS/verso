// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Playing at a table (ADR 0110 phase 2, roadmap V.43): the dashboard, the
//! sessions, *Show to the table*, *See as player* and the pins revealed to
//! chosen players. A table is a server's: a window on a server's folder
//! sends these to it (`remote.rs`), one on a folder synced with a server
//! sends them over the sync's link (`sync_commands::over_the_link`), and a
//! folder of this computer alone has no table and says so here.

use super::*;
use verso_contract::{
    DoorsChange, FogCleared, FogMap, FogTile, FogTileAt, FogTilesState, FogUpload,
    InitiativeChange, SightDrag, SightRoute, TableDashboard, TableDoors, TableDoorsSeen,
    TableInitiative, TableLens, TablePauses, TablePins, TableRecap, TableSession, TableShowResult,
    TableSight, TableSummoned, TableWhere,
};

fn no_table() -> ContractError {
    refused("a table is a server's; a folder of this computer alone has none")
}

/// The table folder's home page (ADR 0110 item 8): its sessions, the notes
/// released to the asker, the players' sheets and the group's notes.
#[tauri::command]
#[specta::specta]
pub fn table_dashboard(table: Option<String>) -> Result<TableDashboard, ContractError> {
    let _ = table;
    Err(no_table())
}

/// The game master's free line about the next session (S2): empty clears it.
#[tauri::command]
#[specta::specta]
pub fn table_next_set(
    table: Option<String>,
    text: String,
) -> Result<TableDashboard, ContractError> {
    let _ = (table, text);
    Err(no_table())
}

/// Open a session (item 10): `path` is its note, made by the window just
/// before; the table's log is marked from now on.
#[tauri::command]
#[specta::specta]
pub fn table_session_open(
    table: Option<String>,
    path: String,
) -> Result<TableSession, ContractError> {
    let _ = (table, path);
    Err(no_table())
}

/// Close the open session: its entries come back for the recap.
#[tauri::command]
#[specta::specta]
pub fn table_session_close(table: Option<String>) -> Result<TableRecap, ContractError> {
    let _ = table;
    Err(no_table())
}

/// Show a file of the table to every player who sees it (item 9).
#[tauri::command]
#[specta::specta]
pub fn table_show(table: Option<String>, path: String) -> Result<TableShowResult, ContractError> {
    let _ = (table, path);
    Err(no_table())
}

/// A view-only page of the table as the player `account` sees it (item 13).
#[tauri::command]
#[specta::specta]
pub fn table_lens(table: Option<String>, account: String) -> Result<TableLens, ContractError> {
    let _ = (table, account);
    Err(no_table())
}

/// The secret pins of the board at `path` revealed to the asker; to the
/// game master, who each is revealed to (item 14).
#[tauri::command]
#[specta::specta]
pub fn table_pins(path: String) -> Result<TablePins, ContractError> {
    let _ = path;
    Err(no_table())
}

/// Reveal the secret pin `pin` of the board at `path` to `accounts`, players
/// of its table (none hides it again): kept on the server, never in the file.
#[tauri::command]
#[specta::specta]
pub fn table_pin_reveal(
    path: String,
    pin: String,
    accounts: Vec<String>,
) -> Result<TablePins, ContractError> {
    let _ = (path, pin, accounts);
    Err(no_table())
}

/// The table's initiative list as the asker is told it (ADR 0121 item 12):
/// the game master's whole, a player's only the entries shown.
#[tauri::command]
#[specta::specta]
pub fn table_initiative(table: Option<String>) -> Result<TableInitiative, ContractError> {
    let _ = table;
    Err(no_table())
}

/// Change the table's initiative list: add, show, tick, move, remove, clear
/// (the game master's).
#[tauri::command]
#[specta::specta]
pub fn table_initiative_edit(
    table: Option<String>,
    change: InitiativeChange,
) -> Result<TableInitiative, ContractError> {
    let _ = (table, change);
    Err(no_table())
}

/// The doors of a board of a table as the table keeps them (ADR 0121 item 7,
/// T8): the game master's alone, kept on the server.
#[tauri::command]
#[specta::specta]
pub fn table_doors(table: Option<String>, board: String) -> Result<TableDoors, ContractError> {
    let _ = (table, board);
    Err(no_table())
}

/// Change a door's play state: set, forget, reset (the game master's).
#[tauri::command]
#[specta::specta]
pub fn table_doors_edit(
    table: Option<String>,
    board: String,
    change: DoorsChange,
) -> Result<TableDoors, ContractError> {
    let _ = (table, board, change);
    Err(no_table())
}

/// The doors of a board a player sees now, where their icons go, open or
/// shut, locked or not (decided 2026-11-22): kept on the server.
#[tauri::command]
#[specta::specta]
pub fn table_doors_seen(
    table: Option<String>,
    board: String,
) -> Result<TableDoorsSeen, ContractError> {
    let _ = (table, board);
    Err(no_table())
}

/// Open a shut door or shut an open one that the asker sees and that is
/// not locked (decided 2026-11-22).
#[tauri::command]
#[specta::specta]
pub fn table_door_turn(
    table: Option<String>,
    board: String,
    scene: String,
    wall: String,
) -> Result<TableDoorsSeen, ContractError> {
    let _ = (table, board, scene, wall);
    Err(no_table())
}

/// The paused scenes of a board of a table (ADR 0121 item 20, T10): every
/// viewer's to read, kept on the server.
#[tauri::command]
#[specta::specta]
pub fn table_pauses(table: Option<String>, board: String) -> Result<TablePauses, ContractError> {
    let _ = (table, board);
    Err(no_table())
}

/// Pause a scene of a board, or go on (the game master's alone).
#[tauri::command]
#[specta::specta]
pub fn table_pause_set(
    table: Option<String>,
    board: String,
    scene: String,
    paused: bool,
) -> Result<TablePauses, ContractError> {
    let _ = (table, board, scene, paused);
    Err(no_table())
}

/// Where this window plays at a table (ADR 0121 item 13): a board and the
/// scene its play view shows, said by the window when it changes.
#[tauri::command]
#[specta::specta]
pub fn table_here(
    table: Option<String>,
    board: Option<String>,
    scene: Option<String>,
) -> Result<(), ContractError> {
    let _ = (table, board, scene);
    Err(no_table())
}

/// Where each player of the table plays (who runs the table's play).
#[tauri::command]
#[specta::specta]
pub fn table_where(table: Option<String>) -> Result<TableWhere, ContractError> {
    let _ = table;
    Err(no_table())
}

/// Call a player (`who`, an account; none: every player) to a board's scene
/// (who runs the table's play).
#[tauri::command]
#[specta::specta]
pub fn table_summon(
    table: Option<String>,
    board: String,
    scene: String,
    who: Option<String>,
    rect: Option<Vec<f64>>,
) -> Result<TableSummoned, ContractError> {
    let _ = (table, board, scene, who, rect);
    Err(no_table())
}

/// A scene's map as a player is served it under fog (ADR 0121 item 9,
/// T11b): its size and place, and whether its tiles are there.
#[tauri::command]
#[specta::specta]
pub fn table_fog_map(
    table: Option<String>,
    board: String,
    scene: String,
) -> Result<FogMap, ContractError> {
    let _ = (table, board, scene);
    Err(no_table())
}

/// Tiles of a scene's map, each masked by the fog on the server.
#[tauri::command]
#[specta::specta]
pub fn table_fog_tiles_get(
    table: Option<String>,
    board: String,
    scene: String,
    tiles: Vec<FogTileAt>,
) -> Result<Vec<FogTile>, ContractError> {
    let _ = (table, board, scene, tiles);
    Err(no_table())
}

/// What the server keeps of a scene's tiles (the game master's alone).
#[tauri::command]
#[specta::specta]
pub fn table_fog_tiles(
    table: Option<String>,
    board: String,
    scene: String,
) -> Result<FogTilesState, ContractError> {
    let _ = (table, board, scene);
    Err(no_table())
}

/// Upload tiles of a scene's picture his device cut (the game master's
/// alone, never a co-game-master's or a phone's).
#[tauri::command]
#[specta::specta]
pub fn table_fog_tiles_put(
    table: Option<String>,
    board: String,
    scene: String,
    upload: FogUpload,
) -> Result<FogTilesState, ContractError> {
    let _ = (table, board, scene, upload);
    Err(no_table())
}

/// "Reset fog" (ADR 0121 item 8, T12): a scene back to how the game master
/// prepared it — the explored memory and the ghosts cleared (his alone).
#[tauri::command]
#[specta::specta]
pub fn table_fog_reset(
    table: Option<String>,
    board: String,
    scene: String,
) -> Result<FogCleared, ContractError> {
    let _ = (table, board, scene);
    Err(no_table())
}

/// "Forget explored": a scene's explored memory cleared, its ghosts kept
/// (the game master's alone).
#[tauri::command]
#[specta::specta]
pub fn table_fog_forget(
    table: Option<String>,
    board: String,
    scene: String,
) -> Result<FogCleared, ContractError> {
    let _ = (table, board, scene);
    Err(no_table())
}

/// The fog's scope of a scene about to change: the memories merged as the
/// dialog says (the game master's alone; `to` is `player`, `party` or
/// `token`).
#[tauri::command]
#[specta::specta]
pub fn table_sight_scope(
    table: Option<String>,
    board: String,
    scene: String,
    to: String,
) -> Result<FogCleared, ContractError> {
    let _ = (table, board, scene, to);
    Err(no_table())
}

/// One ghost of a token removed from every unit of a scene (the game
/// master's alone).
#[tauri::command]
#[specta::specta]
pub fn table_ghost_remove(
    table: Option<String>,
    board: String,
    scene: String,
    token: String,
) -> Result<FogCleared, ContractError> {
    let _ = (table, board, scene, token);
    Err(no_table())
}

/// One token's sight as its player is served it, or every player's sight
/// put together (the game master's and a co-game-master's).
#[tauri::command]
#[specta::specta]
pub fn table_sight_view(
    table: Option<String>,
    board: String,
    scene: String,
    token: Option<String>,
) -> Result<TableSight, ContractError> {
    let _ = (table, board, scene, token);
    Err(no_table())
}

/// A live drag's place fed to sight (a scene whose sight follows the drag),
/// judged on the server; `end` when the drag ends.
#[tauri::command]
#[specta::specta]
pub fn table_sight_drag(
    table: Option<String>,
    board: String,
    token: String,
    x: f64,
    y: f64,
    end: Option<bool>,
) -> Result<SightDrag, ContractError> {
    let _ = (table, board, token, x, y, end);
    Err(no_table())
}

/// The way of a token to a place tapped (ADR 0121 item 5a), worked out on
/// the server: a wall never reaches a player's window. Nothing moves.
#[tauri::command]
#[specta::specta]
pub fn table_sight_route(
    table: Option<String>,
    board: String,
    token: String,
    x: f64,
    y: f64,
) -> Result<SightRoute, ContractError> {
    let _ = (table, board, token, x, y);
    Err(no_table())
}
