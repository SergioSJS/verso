// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The map picture under fog, as tiles (ADR 0121 item 9, step T11b).
//!
//! While a scene has fog — or names a players' picture, Watabou's two
//! pictures — a player is served its map **only as tiles**, never the
//! picture (whose file stays "Does not see" for her, Q6b): the tiles the
//! game master's device cut once and uploaded, kept outside the folder
//! (`verso_core::fog_tiles_store`), keyed by (board, scene, picture hash).
//! The right is the board's, fenced (item 9): only the tiles of the scene's
//! own map (or players') picture, only tiles his device cut, only of the
//! picture as it is now — never a path around `may()` for another picture.
//!
//! - `table_fog_map`: how a scene's map stands for the asker — none, served
//!   whole (no fog; or the asker is served the board whole), ready as
//!   tiles, or missing (not cut, or cut from another picture: the window
//!   draws the scene covered whole, fails closed) — and where it lies.
//! - `table_fog_tiles_get`: tiles, a few at a time. A tile no covered
//!   square reaches is served as kept, never decoded; one wholly covered is
//!   not served; one in part is masked by the fine squares
//!   (`verso_core::fog_tiles::cover`), encoded again as lossless WebP and
//!   kept by (tile, mask), so the same mask asked again costs no decoding.
//!   The squares are the room's when the board is open (never a file a few
//!   seconds behind it). Maskings are paced per account
//!   ([`MASKINGS_PER_SECOND`]); a tile past it is answered "later".
//! - A scene whose map card is cropped (the maintainer's decision of
//!   2026-12-06, "a map card's crop hides"), fog or none: the card is
//!   withheld from every player (`board_fog::Fogs::cropped`) and she is
//!   served the crop's part as tiles, which the game master's window cuts
//!   of that part alone and uploads naming the crop; they are kept by the
//!   picture's hash and the crop, so an older window's whole-picture tiles
//!   are refused and a crop changed never serves the old crop's tiles. A
//!   crop that does not read serves nothing (fails closed).
//! - `table_fog_tiles` and `table_fog_tiles_put`: the game master's alone
//!   (`Action::FogTiles`: never a co-game-master, never a phone, item 22) —
//!   which picture to cut and how far its tiles are; tiles uploaded within
//!   bounds (item 15): each tile's header read before anything is decoded
//!   (its format, its exact pixel size for its place, at most 320 KiB), at
//!   most [`PUT_MOST`] tiles a call, the picture at most
//!   [`fog_tiles::SIDE_MOST`] (16,384) pixels a side, its tiles at most
//!   96 MB together per 8,192 × 8,192 pixels of it
//!   ([`fog_tiles::map_bytes_most`]).

use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;
use sha2::{Digest, Sha256};
use verso_contract::{
    ContractError, FogCrop, FogMap, FogMapState, FogTile, FogTileAt, FogTilePut, FogTilesState,
    FogUpload,
};
use verso_core::board_fog::{Fogs, Raster, place_of, rect_of};
use verso_core::fog_tiles::{self, Cover, Placed, SIDE_MOST, TILE};
use verso_core::fog_tiles_store::FogRow;

use crate::auth::Who;
use crate::campaign;
use crate::db::DOOR_ID_MOST;
use crate::rpc::{arg, blocking};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 4] = [
    "table_fog_map",
    "table_fog_tiles_get",
    "table_fog_tiles",
    "table_fog_tiles_put",
];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// The most tiles asked for in one call.
pub const GET_MOST: usize = 32;
/// The most tiles uploaded in one call.
pub const PUT_MOST: usize = 64;
/// The most tiles an account has masked a second (measured, ADR 0121 item
/// 9's "As built (T11b)": a painted tile 1.2 ms on one core of the Mac, a
/// drawn one 0.5 ms; at this pace a player's burst holds well under one
/// core of the smallest server).
pub const MASKINGS_PER_SECOND: u32 = 120;
/// The most bytes of masked tiles the server keeps.
const MASKED_BYTES_MOST: usize = 24 * 1024 * 1024;

/// What a person who may not upload is told.
const NOT_YOURS: &str = "only the game master prepares a map's tiles, from a computer";

/// The board the window named: a board of this table the asker sees.
fn board_of(server: &Server, place: &At, given: &str) -> Result<String, ContractError> {
    let full = place.full(given)?;
    let here = place
        .veil
        .table(&full)
        .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root));
    if !crate::readers::is_board(&full) || !here || !place.sees(server, &full) {
        return Err(refused("not a board of this table"));
    }
    Ok(full)
}

/// A scene's node (or its element in the room) `verso.scene`.
pub(crate) fn scene_value(v: &Value) -> Option<&Value> {
    v.pointer("/customData/canvas")
        .unwrap_or(v)
        .get("verso")?
        .get("scene")
        .filter(|s| s.is_object())
}

/// A node's (or its element's) file.
fn file_value(v: &Value) -> Option<&str> {
    v.pointer("/customData/canvas")
        .unwrap_or(v)
        .get("file")?
        .as_str()
}

/// The elements of a board's file: its nodes and drawn elements, by id.
/// Fails closed: a file that cannot be read, or that writes a key twice, is
/// refused.
fn file_elements(text: &str) -> Result<Vec<(String, Value)>, ContractError> {
    if crate::board_sight::writes_a_key_twice(text) {
        return Err(refused("this board cannot be read as it is"));
    }
    let canvas: Value =
        serde_json::from_str(text).map_err(|_| refused("this board cannot be read as it is"))?;
    let nodes = canvas["nodes"].as_array().into_iter().flatten();
    let drawn = canvas["verso"]["drawing"].as_array().into_iter().flatten();
    Ok(nodes
        .chain(drawn)
        .filter_map(|n| Some((n.get("id")?.as_str()?.to_owned(), n.clone())))
        .collect())
}

/// The board as it is now: when its room is open, the file the room was
/// made from with the elements its windows put since laid over it by id
/// (a window puts only what it changed); else its file.
pub(crate) fn board_now(
    server: &Server,
    key: &str,
    board: &str,
) -> Result<Vec<(String, Value)>, ContractError> {
    if let Some((base, els)) = crate::collab::board_elements(server, key, board) {
        let mut out: Vec<(String, Value)> = if base.is_empty() {
            Vec::new()
        } else {
            file_elements(&base)?
        };
        out.retain(|(id, _)| !els.contains_key(id));
        out.extend(els);
        return Ok(out);
    }
    let path = board.to_owned();
    let text = server
        .service
        .with_key(key, move |ws| Ok(ws.read_text(&path)?.text))?;
    file_elements(&text)
}

/// What a scene's tiles are cut from.
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Source {
    /// The picture the players are served (the players' picture, else the
    /// map node's), a path of the folder, and the part of it the map card
    /// shows (its crop; none: the whole picture).
    Picture(String, Option<[f64; 4]>),
    /// The drawing inside a drawn scene's frame (no map picture: the
    /// maintainer's decision of 2026-11-19), by the stamp the server reads
    /// of it now (`verso_core::scene_drawing::stamp`).
    Drawing(String),
}

/// A scene's map as the server reads it now.
struct Scene {
    source: Source,
    /// The map node's box on the board (a drawn scene's: its frame's).
    node: [f64; 4],
    /// The players are served the map as tiles: some square is covered, or
    /// the scene names a players' picture.
    needed: bool,
    /// The scene's fog was painted and covers nothing now: whoever does not
    /// see the picture is served all of it as tiles, so they are made
    /// whether a player here needs them or not.
    revealed: bool,
    /// The asker does not see the map's picture, and nothing of the scene
    /// says what of it she may: no fog, no vision, no players' picture. An
    /// import leaves it so ("the players do not see this picture yet"), and
    /// a map shown whole is not the game master's to find out afterwards:
    /// nothing of it is served, her window says it has not come, and his
    /// offers to show it (2026-12-22, `mapPicture.tsx`).
    unshown: bool,
    /// The scene's squares when some are covered; `None` with `needed`
    /// for a players' picture with no fog. `Err`: read twice (the room's
    /// versions of its node) — every tile covered.
    fog: Option<Result<(Raster, Arc<verso_core::board_fog::Made>), ()>>,
    /// The map node's file when it is a video and the scene names no
    /// players' picture: served a player through the scene's address
    /// (`scene_video`) while the scene hides nothing from her.
    video: Option<String>,
    /// The map card's id; none for a drawn scene.
    card: Option<String>,
    /// The map card carries a crop that does not read
    /// (`scene_anchor::card_crop`): no tile is cut nor served of it.
    bad_crop: bool,
    /// The map card's turn in radians (an element's `angle`, a node's
    /// `verso.angle`): a video map that hides nothing is drawn turned so.
    angle: f64,
}

/// A source as a blocking closure may hold it.
#[derive(Clone)]
enum Named {
    Picture(String, Option<[f64; 4]>),
    Drawing(String),
}

impl Named {
    /// The hash its tiles are kept by: the picture's bytes' (with the crop
    /// they are cut of, so another crop's tiles are never served), or the
    /// drawing's stamp.
    fn hash(&self, ws: &mut verso_core::Workspace) -> Result<String, verso_core::CoreError> {
        match self {
            // A video map's poster not made yet: no hash, so no tiles are
            // ready (fails closed) and the game master's window makes it.
            Self::Picture(p, _)
                if verso_core::video_map::may_be_withheld(p) && ws.file_len(p).is_none() =>
            {
                Ok(String::new())
            }
            Self::Picture(p, None) => ws.picture_hash(p),
            Self::Picture(p, Some(c)) => Ok(format!(
                "{}#{}",
                ws.picture_hash(p)?,
                verso_core::scene_anchor::crop_key(*c)
            )),
            Self::Drawing(stamp) => Ok(stamp.clone()),
        }
    }
}

impl Source {
    fn named(&self) -> Named {
        match self {
            Self::Picture(p, c) => Named::Picture(p.clone(), *c),
            Self::Drawing(s) => Named::Drawing(s.clone()),
        }
    }

    /// The picture's path; none for a drawing.
    fn picture(&self) -> Option<&str> {
        match self {
            Self::Picture(p, _) => Some(p),
            Self::Drawing(_) => None,
        }
    }

    /// The part of the picture its tiles are cut of; none: all of it.
    fn crop(&self) -> Option<[f64; 4]> {
        match self {
            Self::Picture(_, c) => *c,
            Self::Drawing(_) => None,
        }
    }

    fn drawn(&self) -> bool {
        matches!(self, Self::Drawing(_))
    }
}

/// The picture the scene `s` names for its players, when it names one.
fn players_picture(s: &Value) -> Option<&str> {
    s.get(verso_core::board_fog::PLAYERS)
        .and_then(Value::as_str)
        .filter(|p| !p.is_empty())
}

/// What the tiles of the scene `s` are cut of, `map` being its map card.
pub(crate) fn source_of(s: &Value, map: &Value) -> Option<Source> {
    let file = file_value(map)?;
    // A video map is served a player as its poster's tiles: one still frame,
    // a picture beside the video (item 9, "As built (a video map)").
    let picture = players_picture(s).map_or_else(
        || {
            if verso_core::video_map::is_video(file) {
                verso_core::video_map::poster_of(file)
            } else {
                file.to_owned()
            }
        },
        str::to_owned,
    );
    let crop = verso_core::scene_anchor::card_crop(map);
    Some(Source::Picture(picture, crop.part()))
}

/// The scene `scene` of the board's elements and its map; `None` when it
/// is no scene or names no picture map. A scene or a map card deleted in
/// the open room (a tombstone) is none (Fable 2026-11-22 server B1).
/// `hidden`: whether the asker does not see a file of the folder.
fn scene_of(
    els: &[(String, Value)],
    scene: &str,
    eyes: &verso_core::board_vision::Eyes,
    hidden: &dyn Fn(&str) -> bool,
) -> Option<Scene> {
    let alive = |v: &Value| !crate::table_scene_seen::deleted(v);
    let node = els
        .iter()
        .find(|(id, v)| id == scene && alive(v) && scene_value(v).is_some())?;
    let s = scene_value(&node.1)?;
    if verso_core::scene_drawing::is_drawn(s) {
        return drawn_scene(els, (&node.1, scene), eyes);
    }
    let map_id = s.get("map")?.as_str()?;
    let map = els.iter().find(|(id, v)| id == map_id && alive(v))?;
    let file = file_value(&map.1)?;
    let players = players_picture(s);
    let p = place_of(&map.1)?;
    let r = rect_of(p);
    let fogs = Fogs::of_seen(els.iter().map(|(id, v)| (id.as_str(), v)), eyes);
    let mine: Vec<_> = fogs.scenes.iter().filter(|f| f.id == scene).collect();
    let fog = match mine.as_slice() {
        [] => None,
        [one] => Some(Ok((one.made.raster, Arc::clone(&one.made)))),
        _ => Some(Err(())),
    };
    // A cropped map card (the maintainer's decision of 2026-12-06, "a map
    // card's crop hides"): withheld from every player, fog or none, so she
    // is served the crop's part as tiles; a crop that does not read serves
    // her nothing (fails closed).
    let crop = verso_core::scene_anchor::card_crop(&map.1);
    let cropped = verso_core::scene_anchor::has_crop(&map.1);
    let withheld = fogs.withheld.iter().any(|m| m == map_id);
    let revealed =
        fog.is_none() && verso_core::board_fog::is_painted(scene, s, els.iter().map(|(_, v)| v));
    let kept = fog.is_none() && !withheld && hidden(file);
    let unshown = kept && !revealed;
    let needed = fog.is_some() || cropped || withheld || kept;
    // The map card no longer where the scene's record says (dragged and its
    // scene not yet following it, moved in Obsidian): the fog and the
    // memories lie over other pixels of it, so no tile is served (ADR 0121
    // Q0, fails closed; `scene_anchor`). Nor while the card is turned or
    // flipped: the tiles are laid upright in its box, so they would show
    // what lies under his fog once turned (review 2026-12-06;
    // `card_turned`). A cropped card's tiles are its crop's part, laid in
    // its box as the card draws it: the fog's squares land on the pixels he
    // sees there (`Placed::fitted` of the part's size).
    let fog = if needed
        && (!verso_core::scene_anchor::anchor_holds(&node.1, Some(&map.1))
            || verso_core::scene_anchor::card_turned(&map.1)
            || crop == verso_core::scene_anchor::Crop::Unread)
    {
        Some(Err(()))
    } else {
        fog
    };
    let video =
        (players.is_none() && verso_core::video_map::is_video(file)).then(|| file.to_owned());
    Some(Scene {
        source: source_of(s, &map.1)?,
        node: [r[0], r[1], r[2] - r[0], r[3] - r[1]],
        needed,
        revealed,
        unshown,
        fog,
        video,
        card: Some(map_id.to_owned()),
        bad_crop: crop == verso_core::scene_anchor::Crop::Unread,
        angle: verso_core::scene_anchor::card_angle(&map.1),
    })
}

/// A drawn scene (`verso.scene` names no map): its tiles are the drawing
/// inside its frame, cut by the game master's window and named by the
/// drawing's stamp now, so tiles of an older drawing are never served; they
/// lie in the frame's box. Needed while its fog covers something for the
/// asker, as a picture map's.
fn drawn_scene(
    els: &[(String, Value)],
    (node, scene): (&Value, &str),
    eyes: &verso_core::board_vision::Eyes,
) -> Option<Scene> {
    let stamp =
        verso_core::scene_drawing::stamp(els.iter().map(|(id, v)| (id.as_str(), v)), scene)?;
    let r = rect_of(place_of(node)?);
    let fogs = Fogs::of_seen(els.iter().map(|(id, v)| (id.as_str(), v)), eyes);
    let mine: Vec<_> = fogs.scenes.iter().filter(|f| f.id == scene).collect();
    let fog = match mine.as_slice() {
        [] => None,
        [one] => Some(Ok((one.made.raster, Arc::clone(&one.made)))),
        _ => Some(Err(())),
    };
    Some(Scene {
        source: Source::Drawing(stamp),
        node: [r[0], r[1], r[2] - r[0], r[3] - r[1]],
        needed: fog.is_some(),
        revealed: false,
        unshown: false,
        fog,
        video: None,
        card: None,
        bad_crop: false,
        angle: 0.0,
    })
}

/// The tiles kept for the scene, when they are of the picture as it is now
/// and every one is there: their row.
fn ready_row(
    server: &Server,
    place: &At,
    at: (&str, &str),
    source: &Source,
) -> Result<(String, Option<FogRow>), ContractError> {
    let (hash, row) = kept_row(server, place, at, source)?;
    let row = row.filter(|r| r.ready && fog_tiles::size_ok(r.width, r.height));
    Ok((hash, row))
}

/// The picture's hash and what is kept of its tiles for the scene; the
/// tiles another scene of this table has of the same picture are its too.
fn kept_row(
    server: &Server,
    place: &At,
    at: (&str, &str),
    source: &Source,
) -> Result<(String, Option<FogRow>), ContractError> {
    row_at(server, (&place.key, &place.veil, &place.root), at, source)
}

/// Whether every tile of the scene is there already for `source`: the
/// picture a scene goes back to, or one another scene of the table has. What
/// makes them tells the players' windows (`put`); nothing does here.
pub(crate) fn cut_already(
    server: &Server,
    (key, veil): (&str, &Arc<campaign::Veil>),
    at: (&str, &str),
    source: &Source,
) -> bool {
    let Some(root) = veil.table_of(at.0).map(|t| t.root.clone()) else {
        return false;
    };
    row_at(server, (key, veil, &root), at, source)
        .is_ok_and(|(_, row)| row.is_some_and(|r| r.ready))
}

fn row_at(
    server: &Server,
    (key, veil, root): (&str, &Arc<campaign::Veil>, &str),
    (board, scene): (&str, &str),
    source: &Source,
) -> Result<(String, Option<FogRow>), ContractError> {
    let (b, s, src) = (board.to_owned(), scene.to_owned(), source.named());
    let (veil, root) = (Arc::clone(veil), campaign::key(root));
    server.service.with_key(key, move |ws| {
        let hash = src.hash(ws)?;
        let here = |other: &str| {
            veil.table(other)
                .is_some_and(|t| campaign::key(&t.root) == root)
        };
        let row = ws.fog_tiles_row_of((&b, &s), &hash, here)?;
        Ok((hash, row))
    })
}

fn to_value<T: serde::Serialize>(v: &T) -> Result<Value, ContractError> {
    serde_json::to_value(v).map_err(failed)
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    let named: Option<String> = arg(&args, "table")?;
    let given: String = arg(&args, "board")?;
    let scene: String = arg(&args, "scene")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    if scene.is_empty() || scene.len() > DOOR_ID_MOST || scene.chars().any(char::is_control) {
        return Err(refused("not a scene of a board"));
    }
    let uploads = matches!(cmd, "table_fog_tiles" | "table_fog_tiles_put");
    if uploads && !place.fog_tiles {
        return Err(refused(NOT_YOURS));
    }
    let tiles: Vec<FogTileAt> = if cmd == "table_fog_tiles_get" {
        arg(&args, "tiles")?
    } else {
        Vec::new()
    };
    let upload: Option<FogUpload> = if cmd == "table_fog_tiles_put" {
        Some(arg(&args, "upload")?)
    } else {
        None
    };
    let s = Arc::clone(server);
    let cmd = cmd.to_owned();
    let c = client.to_owned();
    blocking(move || {
        let board = board_of(&s, &place, &given)?;
        let els = board_now(&s, &place.key, &board)?;
        // A scene with vision (ADR 0121 T12): masked by the asker's own
        // sight and memory too; with none, covered (fails closed).
        let eyes = if whole(&place) {
            verso_core::board_vision::Eyes::none()
        } else {
            crate::table_sight_cmds::eyes_of_place(&s, &place, &board)
        };
        let hidden = |f: &str| map_hidden(&s, &place, f);
        let found = scene_of(&els, &scene, &eyes, &hidden).map(|f| old_poster(&s, &place.key, f));
        let found = as_served(&s, &place, (&board, &scene), found);
        match cmd.as_str() {
            "table_fog_map" => {
                let mut m = map(&s, &place, (&board, &scene), found.as_ref())?;
                if m.state == FogMapState::Video {
                    m.video = crate::scene_video::address(&place, &c, (&board, &scene));
                }
                to_value(&m)
            }
            "table_fog_tiles_get" => {
                to_value(&get(&s, &place, (&board, &scene), found.as_ref(), &tiles)?)
            }
            "table_fog_tiles" => to_value(&state(&s, &place, (&board, &scene), found.as_ref())?),
            _ => {
                let upload = upload.ok_or_else(|| refused("no tiles"))?;
                to_value(&put(&s, &place, (&board, &scene), found.as_ref(), upload)?)
            }
        }
    })
    .await
}

/// The video a player is served at a scene's address (`scene_video`),
/// judged now as `table_fog_map` judges it: a board of this table she
/// sees, the scene's map a video, and the scene hiding nothing from her
/// (no fog that covers a square, no vision, no players' picture, its map
/// card where its record says). Refused otherwise; never to the game
/// master's side, who is served the file itself.
pub(crate) fn scene_video(
    server: &Server,
    place: &At,
    (given, scene): (&str, &str),
) -> Result<String, ContractError> {
    let board = board_of(server, place, given)?;
    let els = board_now(server, &place.key, &board)?;
    let eyes = crate::table_sight_cmds::eyes_of_place(server, place, &board);
    let hidden = |f: &str| map_hidden(server, place, f);
    let found = scene_of(&els, scene, &eyes, &hidden);
    match as_served(server, place, (&board, scene), found) {
        Some(sc) if !whole(place) && !sc.needed && !sc.unshown => sc
            .video
            .ok_or_else(|| refused("this scene's map is no video")),
        _ => Err(refused("this scene hides something from you now")),
    }
}

/// Whether a player is kept from the picture file `file` of a scene's map:
/// hidden from her, outside the share she opened, or not there (one answer
/// for all three, `collab_players::Locks`). Of the game master nothing is
/// hidden. A picture with no access of its own is whoever's sees the board
/// that shows it (ADR 0113 K.3) — hers already, though the room has not
/// written the board's file yet: no tile of it is made for that moment.
fn map_hidden(server: &Server, place: &At, file: &str) -> bool {
    if whole(place) {
        return false;
    }
    let named = file.to_owned();
    let reached = server
        .service
        .with_key(&place.key, move |ws| Ok(ws.reached_exact(&named)))
        .ok()
        .flatten();
    let view = campaign::viewer_of(server, &place.key, &place.account, false);
    let (Some(r), Some(view)) = (reached, view) else {
        return true;
    };
    place.rel(file).is_none() || view.hides(&r, &|| true)
}

/// The scene as a player is served it (Fable 2026-11-22 server B1): none
/// when she is not served the scene or its map card now — a secret scene,
/// one Gone in her sight for another reason, a map card secret, or one she
/// is shown locked — as a scene that is not there. Who runs the board is
/// served it as it is.
fn as_served(
    server: &Server,
    place: &At,
    (board, scene): (&str, &str),
    found: Option<Scene>,
) -> Option<Scene> {
    if whole(place) {
        return found;
    }
    let sc = found?;
    let seen =
        crate::table_scene_seen::kept(server, (&place.key, &place.folder), &place.account, board);
    seen.shows(scene, sc.card.as_deref()).then_some(sc)
}

/// A video map's poster by the name it was made with before
/// (`video_map::old_poster_of`), when the one named after the whole video
/// is not there and that one is (board-ui M12: no file is ever renamed);
/// else as it is.
fn old_poster(server: &Server, key: &str, mut found: Scene) -> Scene {
    let Source::Picture(p, crop) = &found.source else {
        return found;
    };
    let crop = *crop;
    let Some(video) = p
        .strip_suffix(verso_core::video_map::POSTER_SUFFIX)
        .filter(|v| verso_core::video_map::is_video(v))
    else {
        return found;
    };
    let (new, old) = (p.clone(), verso_core::video_map::old_poster_of(video));
    let kept = server
        .service
        .with_key(key, move |ws| {
            Ok(ws.file_len(&new).is_none() && ws.file_len(&old).is_some())
                .map(|use_old| use_old.then_some(old))
        })
        .ok()
        .flatten();
    if let Some(old) = kept {
        found.source = Source::Picture(old, crop);
    }
    found
}

/// Whether the asker is served the board whole: the game master, a
/// co-game-master (item 22).
fn whole(place: &At) -> bool {
    place.master || place.runs
}

fn map(
    server: &Server,
    place: &At,
    at: (&str, &str),
    found: Option<&Scene>,
) -> Result<FogMap, ContractError> {
    let empty = |state| FogMap {
        state,
        width: 0,
        height: 0,
        levels: 0,
        tile: TILE,
        x: 0.0,
        y: 0.0,
        w: 0.0,
        h: 0.0,
        picture: String::new(),
        drawn: false,
        video: String::new(),
        angle: 0.0,
    };
    let Some(sc) = found else {
        return Ok(empty(FogMapState::None));
    };
    if sc.unshown {
        return Ok(empty(FogMapState::Missing));
    }
    // A video map that hides nothing from a player: drawn from the scene's
    // own address in the map node's box (the window fits it as the card
    // is, `object-fit: contain`), never from its path (B1 of 2026-11-21).
    if !whole(place) && !sc.needed && sc.video.is_some() {
        let [x, y, w, h] = sc.node;
        return Ok(FogMap {
            x,
            y,
            w,
            h,
            angle: sc.angle,
            ..empty(FogMapState::Video)
        });
    }
    if whole(place) || !sc.needed {
        return Ok(empty(FogMapState::Whole));
    }
    if sc.bad_crop {
        return Ok(empty(FogMapState::Missing));
    }
    // A picture that cannot be read is told her as tiles not there: never
    // the error, which may name the file.
    let Ok((hash, Some(row))) = ready_row(server, place, at, &sc.source) else {
        crate::table_fog_tell::wanted(server, place, at.0);
        return Ok(empty(FogMapState::Missing));
    };
    let Some(p) = Placed::fitted(sc.node, row.width, row.height) else {
        return Ok(empty(FogMapState::Missing));
    };
    let [x, y, w, h] = p.rect();
    Ok(FogMap {
        state: FogMapState::Ready,
        width: row.width,
        height: row.height,
        levels: row.levels,
        tile: TILE,
        x,
        y,
        w,
        h,
        // A short name of these tiles for this account, never the picture's
        // path: the window's cache is keyed by it, so tiles one account was
        // served are never shown to another on the same device (item 14).
        picture: Sha256::digest(format!("{hash}\0{}", place.account))
            .iter()
            .take(8)
            .map(|b| format!("{b:02x}"))
            .collect(),
        drawn: sc.source.drawn(),
        video: String::new(),
        angle: 0.0,
    })
}

/// Masked tiles kept, by what they are of and their mask.
struct Masked {
    held: HashMap<[u8; 32], (u64, Arc<Vec<u8>>)>,
    bytes: usize,
    tick: u64,
}

static MASKED: Mutex<Option<Masked>> = Mutex::new(None);

fn masked_get(key: &[u8; 32]) -> Option<Arc<Vec<u8>>> {
    let mut m = MASKED.lock().ok()?;
    let m = m.as_mut()?;
    m.tick += 1;
    let tick = m.tick;
    m.held.get_mut(key).map(|(t, b)| {
        *t = tick;
        Arc::clone(b)
    })
}

fn masked_put(key: [u8; 32], bytes: Arc<Vec<u8>>) {
    let Ok(mut m) = MASKED.lock() else { return };
    let m = m.get_or_insert_with(|| Masked {
        held: HashMap::new(),
        bytes: 0,
        tick: 0,
    });
    m.tick += 1;
    m.bytes += bytes.len();
    if let Some((_, was)) = m.held.insert(key, (m.tick, bytes)) {
        m.bytes -= was.len();
    }
    while m.bytes > MASKED_BYTES_MOST {
        let Some(oldest) = m.held.iter().min_by_key(|(_, (t, _))| *t).map(|(k, _)| *k) else {
            break;
        };
        if let Some((_, b)) = m.held.remove(&oldest) {
            m.bytes -= b.len();
        }
    }
}

/// Maskings an account did in the second now: (start, count).
static PACE: Mutex<BTreeMap<String, (Instant, u32)>> = Mutex::new(BTreeMap::new());

/// Whether `account` may mask one tile more now.
fn may_mask(account: &str) -> bool {
    let Ok(mut pace) = PACE.lock() else {
        return false;
    };
    let now = Instant::now();
    pace.retain(|_, (t, _)| now.duration_since(*t).as_secs() < 2);
    let e = pace.entry(account.to_owned()).or_insert((now, 0));
    if now.duration_since(e.0).as_secs_f64() >= 1.0 {
        *e = (now, 0);
    }
    if e.1 >= MASKINGS_PER_SECOND {
        return false;
    }
    e.1 += 1;
    true
}

fn get(
    server: &Server,
    place: &At,
    (board, scene): (&str, &str),
    found: Option<&Scene>,
    asked: &[FogTileAt],
) -> Result<Vec<FogTile>, ContractError> {
    if asked.len() > GET_MOST {
        return Err(refused("too many tiles asked at once"));
    }
    let none = |t: &FogTileAt, later: bool| FogTile {
        level: t.level,
        x: t.x,
        y: t.y,
        data: None,
        later,
    };
    // A scene with no covered square and no players' picture serves its
    // map node whole: its tiles, asked for while the window still draws
    // them, are served clear (nothing more than the node).
    let Some(sc) = found.filter(|sc| !sc.unshown) else {
        return Ok(asked.iter().map(|t| none(t, false)).collect());
    };
    // Never the error of a picture that cannot be read: it may name it.
    let Ok((hash, Some(row))) = ready_row(server, place, (board, scene), &sc.source) else {
        return Ok(asked.iter().map(|t| none(t, false)).collect());
    };
    let Some(placed) = Placed::fitted(sc.node, row.width, row.height) else {
        return Ok(asked.iter().map(|t| none(t, false)).collect());
    };
    let mut out = Vec::with_capacity(asked.len());
    for t in asked {
        let at = (t.level, t.x, t.y);
        // The game master and a co-game-master are served the map whole:
        // their tiles unmasked.
        let cover = if whole(place) {
            Some(Cover::Clear)
        } else {
            match &sc.fog {
                None => fog_tiles::tile_size(row.width, row.height, at).map(|_| Cover::Clear),
                Some(Err(())) => Some(Cover::Covered),
                Some(Ok((raster, made))) => fog_tiles::cover(raster, Some(&made.bits), &placed, at),
            }
        };
        let tile = match cover {
            None | Some(Cover::Covered) => none(t, false),
            Some(Cover::Clear) => {
                let (b, s, h) = (board.to_owned(), scene.to_owned(), hash.clone());
                let stored = server.service.with_key(&place.key, move |ws| {
                    Ok(ws.fog_tile_stored((&b, &s), &h, at)?)
                })?;
                FogTile {
                    data: stored.map(|b| STANDARD.encode(b)),
                    ..none(t, false)
                }
            }
            Some(Cover::Part(mask)) => {
                let mut k = Sha256::new();
                for part in [place.key.as_str(), board, scene, &hash] {
                    k.update(part.as_bytes());
                    k.update([0]);
                }
                k.update(t.level.to_le_bytes());
                k.update(t.x.to_le_bytes());
                k.update(t.y.to_le_bytes());
                k.update(mask.key());
                let key: [u8; 32] = k.finalize().into();
                if let Some(hit) = masked_get(&key) {
                    FogTile {
                        data: Some(STANDARD.encode(hit.as_slice())),
                        ..none(t, false)
                    }
                } else if !may_mask(&place.account) {
                    none(t, true)
                } else {
                    let (b, s, h) = (board.to_owned(), scene.to_owned(), hash.clone());
                    let stored = server.service.with_key(&place.key, move |ws| {
                        Ok(ws.fog_tile_stored((&b, &s), &h, at)?)
                    })?;
                    // A tile missing or that cannot be masked is not served
                    // (fails closed).
                    match stored.map(|b| fog_tiles::masked(&b, &mask)) {
                        Some(Ok(bytes)) => {
                            let bytes = Arc::new(bytes);
                            masked_put(key, Arc::clone(&bytes));
                            FogTile {
                                data: Some(STANDARD.encode(bytes.as_slice())),
                                ..none(t, false)
                            }
                        }
                        _ => none(t, false),
                    }
                }
            }
        };
        out.push(tile);
    }
    Ok(out)
}

fn state(
    server: &Server,
    place: &At,
    (board, scene): (&str, &str),
    found: Option<&Scene>,
) -> Result<FogTilesState, ContractError> {
    let Some(sc) = found else {
        return Ok(FogTilesState {
            picture: String::new(),
            hash: String::new(),
            needed: false,
            ready: false,
            have: 0,
            total: 0,
            crop: None,
        });
    };
    if sc.bad_crop {
        return Err(refused(BAD_CROP));
    }
    let (hash, row) = kept_row(server, place, (board, scene), &sc.source)?;
    Ok(FogTilesState {
        // A drawn scene names no picture: the window cuts its drawing.
        picture: sc
            .source
            .picture()
            .and_then(|p| place.rel(p))
            .unwrap_or_default(),
        hash,
        needed: sc.needed || sc.revealed,
        ready: row.as_ref().is_some_and(|r| r.ready),
        have: row
            .as_ref()
            .map_or(0, |r| u32::try_from(r.have).unwrap_or(u32::MAX)),
        total: row
            .as_ref()
            .map_or(0, |r| u32::try_from(r.total).unwrap_or(u32::MAX)),
        crop: sc.source.crop().map(|[x, y, w, h]| FogCrop { x, y, w, h }),
    })
}

/// What the game master is told of a map card whose crop does not read.
const BAD_CROP: &str = "this map card's crop cannot be read: crop it again";

/// Whether `given`, the crop an upload names, is `now`, the map card's.
fn same_crop(now: Option<[f64; 4]>, given: Option<FogCrop>) -> bool {
    match (now, given) {
        (None, None) => true,
        (Some(a), Some(b)) => [b.x, b.y, b.w, b.h]
            .iter()
            .zip(a)
            .all(|(b, a)| (a - b).abs() <= 1e-9),
        _ => false,
    }
}

/// One uploaded tile read: its place, and its bytes as they are kept.
fn tile_in(
    t: &FogTilePut,
    (width, height): (u32, u32),
) -> Result<(u32, u32, u32, Vec<u8>), ContractError> {
    let at = (t.level, t.x, t.y);
    let name = format!("tile {}/{}/{}", t.level, t.x, t.y);
    if t.data.len() > fog_tiles::TILE_BYTES_MOST.div_ceil(3) * 4 + 4 {
        return Err(refused(&format!("{name}: too large")));
    }
    let bytes = STANDARD
        .decode(&t.data)
        .map_err(|_| refused(&format!("{name}: not base64")))?;
    let want = fog_tiles::tile_size(width, height, at)
        .ok_or_else(|| refused(&format!("{name}: outside the picture's pyramid")))?;
    // Read from its header before anything is decoded (item 9).
    let (_, w, h) = fog_tiles::header(&bytes)
        .ok_or_else(|| refused(&format!("{name}: not a PNG or WebP tile within bounds")))?;
    if (w, h) != want {
        return Err(refused(&format!(
            "{name}: {w} × {h} pixels where its place holds {} × {}",
            want.0, want.1
        )));
    }
    let kept = fog_tiles::kept(&bytes).map_err(|e| refused(&format!("{name}: {e}")))?;
    Ok((t.level, t.x, t.y, kept))
}

fn put(
    server: &Server,
    place: &At,
    (board, scene): (&str, &str),
    found: Option<&Scene>,
    up: FogUpload,
) -> Result<FogTilesState, ContractError> {
    let Some(sc) = found else {
        return Err(refused("this scene has no picture map"));
    };
    if sc.bad_crop {
        return Err(refused(BAD_CROP));
    }
    // Cut of the part the card shows now, and said so: an older window
    // names no crop and cuts the whole picture (refused for a cropped
    // card), and a crop changed since makes its tiles another part's.
    if !same_crop(sc.source.crop(), up.crop) {
        return Err(refused(
            "the map card's crop changed since it was cut: cut it again",
        ));
    }
    if up.tiles.len() > PUT_MOST {
        return Err(refused("too many tiles at once"));
    }
    if !fog_tiles::size_ok(up.width, up.height) {
        return Err(refused(&format!(
            "a fogged map is at most {SIDE_MOST} pixels on its longest side"
        )));
    }
    let tiles = up
        .tiles
        .iter()
        .map(|t| tile_in(t, (up.width, up.height)))
        .collect::<Result<Vec<_>, _>>()?;
    let (b, s, src, hash) = (
        board.to_owned(),
        scene.to_owned(),
        sc.source.named(),
        up.hash.clone(),
    );
    let kept = server.service.with_key(&place.key, move |ws| {
        if hash.is_empty() || src.hash(ws)? != hash {
            return Ok(Err(match src {
                Named::Picture(..) => "the picture changed since it was cut: cut it again",
                Named::Drawing(_) => "the drawing changed since it was cut: cut it again",
            }
            .to_owned()));
        }
        ws.fog_tiles_put((&b, &s), (&hash, up.width, up.height), &tiles, up.last)
            .map_err(Into::into)
    })?;
    kept.map_err(|e| refused(&e))?;
    let now = state(server, place, (board, scene), found)?;
    if up.last && now.ready {
        crate::table_fog_tell::changed(server, place, (board, scene, sc.card.as_deref()));
    }
    Ok(now)
}
