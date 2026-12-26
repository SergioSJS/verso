// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision with no server: solo or local play (ADR 0121 item 10; the
//! maintainer, 2026-11-18: *"Deveria funcionar sem servidor. E se eu tiver
//! jogando solo?"*). In a folder of this computer the host runs the same
//! pure sight a server does (`verso_core::board_solo`) over the scene's
//! elements as the window holds them; what was explored and the ghosts are
//! kept outside the folder, beside its index (`verso_core::solo_store`).
//!
//! **Never a server's**: a window on a server's folder is refused here, and
//! neither command is forwarded to a server (`remote::forwards`) nor in the
//! server's dispatch — a player could otherwise ask for sight. A paired
//! phone is refused them too (`verso_server::local::allow`).

use super::*;
use serde_json::Value;
use verso_contract::{SightGhost, SightGlow, SightRoute, SoloClear, SoloSight};
use verso_core::board_solo::{self, Ask, Clear, Elements, SoloError};

/// Refused on a window on a server's folder: a table's sight is the
/// server's.
fn local_only<R: tauri::Runtime>(window: &tauri::Window<R>) -> Result<(), ContractError> {
    if remote::of(window.app_handle(), window.label()).is_some() {
        return Err(refused("a table's sight is the server's"));
    }
    Ok(())
}

fn solo_refused(e: &SoloError) -> ContractError {
    refused(e.to_string())
}

fn ghost_out(g: &verso_core::board_vision::Ghost) -> SightGhost {
    let s = |k: &str| {
        g.face
            .get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    SightGhost {
        id: g.id.clone(),
        x: g.at[0],
        y: g.at[1],
        w: g.at[2],
        h: g.at[3],
        name: s("name"),
        image: s("image"),
    }
}

/// A scene's view in solo play (ADR 0121 item 10, no server): `elements`
/// is the scene's elements as the window holds them (a JSON array: its
/// frame, its tokens' cards, its fog items; 4 MB and 20,000 at most).
/// `explore` is the party's view with what it explored written; without it
/// and with no `token`, the party's outline, nothing written; a `token`,
/// that token's view, nothing written. `path` is a board of the open
/// folder. Refused on a window on a server's folder.
#[tauri::command]
#[specta::specta]
pub(crate) fn board_solo_sight<R: tauri::Runtime>(
    window: tauri::Window<R>,
    state: State<'_, App>,
    path: String,
    scene: String,
    elements: String,
    token: Option<String>,
    explore: bool,
) -> Result<SoloSight, ContractError> {
    local_only(&window)?;
    let els = Elements::of(&elements).map_err(|e| solo_refused(&e))?;
    let ask = match (&token, explore) {
        (Some(t), _) => Ask::Token(t),
        (None, true) => Ask::Explore,
        (None, false) => Ask::Outline,
    };
    with(&state, &window, |ws| {
        let board = ws.solo_board(&path)?;
        let mut memory = ws.solo_memory(&board, &scene)?;
        let v = board_solo::view(&els, &scene, ask, &mut memory).map_err(|e| solo_refused(&e))?;
        if v.wrote {
            ws.solo_memory_put(&board, &scene, &memory)?;
        }
        Ok(SoloSight {
            scene: v.scene.clone(),
            step: v.raster.step,
            cols: v.raster.cols,
            rows: v.raster.rows,
            covered: v.covered_text(),
            sight: v.sight_text(),
            ghosts: v.ghosts.iter().map(ghost_out).collect(),
            glow: v.glow.as_ref().map(|g| SightGlow {
                lit: g.lit_text(),
                rings: g.rings_on(&v.raster),
            }),
            seen: v.seen,
        })
    })
}

/// The way of a token to a place tapped (ADR 0121 item 5a) with no server:
/// `elements` as [`board_solo_sight`]'s, the frames of the board's scenes and
/// the token's card. Nothing moves. Refused on a window on a server's folder.
#[tauri::command]
#[specta::specta]
pub(crate) fn board_solo_route<R: tauri::Runtime>(
    window: tauri::Window<R>,
    elements: String,
    token: String,
    x: f64,
    y: f64,
) -> Result<SightRoute, ContractError> {
    local_only(&window)?;
    let els = Elements::of(&elements).map_err(|e| solo_refused(&e))?;
    let way = board_solo::route(&els, &token, [x, y]).map_err(|e| solo_refused(&e))?;
    Ok(SightRoute {
        found: way.is_some(),
        paused: false,
        way: way.unwrap_or_default(),
    })
}

/// A scene's solo memory cleared (ADR 0121 item 10, no server): `reset`
/// lets go of what was explored and the ghosts, `forget` of what was
/// explored only, `ghost` of one token's ghost. How many kept things went.
/// Refused on a window on a server's folder.
#[tauri::command]
#[specta::specta]
pub(crate) fn board_solo_clear<R: tauri::Runtime>(
    window: tauri::Window<R>,
    state: State<'_, App>,
    path: String,
    scene: String,
    clear: SoloClear,
) -> Result<u32, ContractError> {
    local_only(&window)?;
    let how = match &clear {
        SoloClear::Reset => Clear::Reset,
        SoloClear::Forget => Clear::Forget,
        SoloClear::Ghost { token } => Clear::Ghost(token),
    };
    with(&state, &window, |ws| {
        let board = ws.solo_board(&path)?;
        Ok(ws.solo_clear(&board, &scene, how)?)
    })
}
