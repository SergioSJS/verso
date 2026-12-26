// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The map picture under fog, as tiles (ADR 0121 item 9, step T11b): the
//! game master's device cuts a scene's map picture (or its players'
//! picture, Watabou's two pictures) into a pyramid of 256-pixel tiles and
//! uploads them; a player is served only tiles, those partly under fog
//! masked on the server, those wholly under it not at all. Every type here
//! is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// How a scene's map stands for the asker (`table_fog_map`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum FogMapState {
    /// The scene has no picture map.
    None,
    /// Its map node is served as it is (no fog, no players' picture, or the
    /// asker sees the board whole).
    Whole,
    /// Served as tiles, every one kept.
    Ready,
    /// To be served as tiles, but they are not all there (not cut yet, or
    /// cut from another picture): the scene is drawn covered whole until
    /// the game master's window cuts them.
    Missing,
    /// The scene's map is a video and the scene hides nothing from the
    /// asker: drawn from `video`, the scene's own address on the server,
    /// never the video's path (ADR 0121 item 9; the real-app test of
    /// 2026-11-21, B1). An older window reads it as no map it knows.
    Video,
}

/// A scene's map as tiles (`table_fog_map`): the picture's size, its
/// pyramid, and where it lies on the board (fitted in its map node).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct FogMap {
    pub state: FogMapState,
    pub width: u32,
    pub height: u32,
    pub levels: u32,
    pub tile: u32,
    /// The fitted picture's box on the board.
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// What tells these tiles from another picture's: the window's cache key.
    pub picture: String,
    /// The tiles are a drawn scene's drawing (no map picture: the frame's
    /// strokes, shapes and text, cut by the game master's window), drawn in
    /// the board's theme as the drawing itself is. Absent from an older
    /// server: a picture.
    #[serde(default)]
    pub drawn: bool,
    /// With [`FogMapState::Video`]: the path the window reads the video at,
    /// as it reads any file of the folder (`/f/` on a server, `verso://`
    /// on the desktop, which asks the server), naming the scene by a token
    /// the server gave this account and never the video's path; checked
    /// on every request (`verso_server::scene_video`). Empty otherwise.
    #[serde(default)]
    pub video: String,
    /// With [`FogMapState::Video`]: the map card's turn, in radians, about
    /// its box's middle, as the game master's board draws it (2026-12-06:
    /// a turned video map was shown the players upright). 0 otherwise, and
    /// from an older server.
    #[serde(default)]
    pub angle: f64,
}

/// A tile asked for: its level and place in the pyramid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FogTileAt {
    pub level: u32,
    pub x: u32,
    pub y: u32,
}

/// A tile as served (`table_fog_tiles_get`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FogTile {
    pub level: u32,
    pub x: u32,
    pub y: u32,
    /// The tile as WebP, base64; `None` when it is not served (wholly under
    /// fog, missing, or asked again later).
    pub data: Option<String>,
    /// Not masked now (the asker's maskings a second are spent): ask again.
    pub later: bool,
}

/// The part of a map's picture its card shows (`verso.crop` on the map
/// card's node, ADR 0057 point 10): fractions of the picture's width and
/// height. A cropped map's tiles are cut from this part alone, on the game
/// master's device: what he cropped away never reaches a player (the
/// maintainer's decision of 2026-12-06).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Type)]
pub struct FogCrop {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// What the server keeps of a scene's tiles (`table_fog_tiles`, the game
/// master's): which picture is to be cut, and how far the tiles are.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct FogTilesState {
    /// The picture to cut, a path of the folder as the window names it;
    /// empty when the scene has no picture map.
    pub picture: String,
    /// The picture's SHA-256: the upload names it.
    pub hash: String,
    /// The players are served the scene as tiles (fog, or a players'
    /// picture): the tiles are needed.
    pub needed: bool,
    /// Every tile of that picture is kept.
    pub ready: bool,
    pub have: u32,
    pub total: u32,
    /// The part of the picture to cut: the map card's crop, as the server
    /// reads it now (null: the whole picture). Absent from an older server,
    /// which serves a cropped card's picture whole: the window then cuts
    /// nothing of a cropped card.
    #[serde(default)]
    pub crop: Option<FogCrop>,
}

/// One tile uploaded: its place and its bytes (WebP or PNG), base64.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FogTilePut {
    pub level: u32,
    pub x: u32,
    pub y: u32,
    pub data: String,
}

/// Tiles uploaded together (`table_fog_tiles_put`): the picture they were
/// cut from (its hash, as `table_fog_tiles` named it, and its size — the
/// crop's part's, for a cropped card), the tiles, and whether these are the
/// last.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct FogUpload {
    pub hash: String,
    pub width: u32,
    pub height: u32,
    pub tiles: Vec<FogTilePut>,
    pub last: bool,
    /// The part of the picture the tiles were cut from, as
    /// `table_fog_tiles` named it (null: the whole picture). Refused unless
    /// it is the map card's crop now: an older window, which names none,
    /// cuts the whole picture, and is refused for a cropped card.
    #[serde(default)]
    pub crop: Option<FogCrop>,
}
