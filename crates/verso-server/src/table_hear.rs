// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Positional sound (ADR 0124 item 11; the maintainer's answer 6 of
//! 2026-11-19: sound sources placed in a scene come with the ambience).
//! `table_hear`: a window at the table asks what its person hears now of a
//! board's scene — the server is the judge: it reads the scene's sources
//! (`verso.scene.sounds`, never served) and her own tokens in it (the
//! tokens she moves, `Veil::moves_token`) as the room has them now, the
//! walls and the table's doors, and answers each file she **sees** with
//! how loud she hears it (`verso_core::board_sound`). Never a source's
//! place, radius, id or name, nor a file she does not see; a source out of
//! her reach is not told at all, so nothing says it exists. A source
//! behind the fog is heard as any other (`[PROPOSED]`: sound passes the
//! fog, never its place). One of Verso's own sounds (`verso:sound/<id>`,
//! `table_sound_builtin.rs`) has no file to veil: answered by its name. Who
//! runs the play is answered nothing: that
//! window holds the scene whole and works its hearing out itself.
//!
//! Light (the standing rule): a board with no source in any scene is
//! answered nothing without being read while its mark stands (the folder's
//! forgettings and its room's state vector, `table_scene_seen::mark`; Fable
//! 2026-11-21 server I3); else one answer is the room's elements read once,
//! a few distances and segment tests per source; paced on its own key
//! (`hear:<client>`), as the clock is. The window asks when its place or
//! the board changes, at most once a second, and otherwise every ten
//! seconds while it plays a scene at a table (`hearPace.ts`).

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde_json::Value;
use verso_contract::{ContractError, HeardSound, TableHeard};
use verso_service::lock;

use crate::auth::Who;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};
use crate::table_sound_builtin::is_builtin as builtin;

/// The boards none of whose scenes holds a source, by (key, board), with
/// the mark they were read at (I3).
type Soundless = HashMap<(String, String), crate::table_scene_seen::Mark>;
static SOUNDLESS: Mutex<Option<Soundless>> = Mutex::new(None);
const SOUNDLESS_MOST: usize = 1024;

fn finite(v: Option<&Value>) -> Option<f64> {
    v?.as_f64().filter(|x| x.is_finite())
}

/// The box of an element (or a file's node) as `x, y, width, height`.
fn box_of(v: &Value) -> Option<(f64, f64, f64, f64)> {
    Some((
        finite(v.get("x"))?,
        finite(v.get("y"))?,
        finite(v.get("width")).unwrap_or(0.0),
        finite(v.get("height")).unwrap_or(0.0),
    ))
}

/// The node an element carries (a file's node is its own).
fn node_of(v: &Value) -> &Value {
    v.pointer("/customData/canvas").unwrap_or(v)
}

/// What `place`'s person hears of `scene` on `board` (a path of the
/// folder), the paths in the window's terms.
fn heard(
    server: &Server,
    place: &At,
    board: &str,
    scene: &str,
) -> Result<Vec<HeardSound>, ContractError> {
    if place.runs || place.master {
        return Ok(Vec::new());
    }
    // A board none of whose scenes holds a source, as it stood when last
    // read (its mark unchanged): nothing to hear, nothing read (I3).
    let at = (place.key.as_str(), place.folder.as_str());
    let mark = crate::table_scene_seen::mark(server, at, board);
    let key = (place.key.clone(), board.to_owned());
    if lock(&SOUNDLESS)
        .as_ref()
        .and_then(|m| m.get(&key))
        .is_some_and(|m| *m == mark)
    {
        return Ok(Vec::new());
    }
    let els = crate::table_fog_tiles::board_now(server, &place.key, board)?;
    let sounding = |v: &Value| {
        crate::table_fog_tiles::scene_value(v)
            .is_some_and(|s| s.get(verso_core::board_sound::SOUNDS).is_some())
    };
    {
        let mut kept = lock(&SOUNDLESS);
        let map = kept.get_or_insert_with(HashMap::new);
        if els.iter().any(|(_, v)| sounding(v)) {
            map.remove(&key);
        } else {
            if map.len() >= SOUNDLESS_MOST {
                map.clear();
            }
            map.insert(key, mark);
            return Ok(Vec::new());
        }
    }
    let Some((_, node)) = els
        .iter()
        .find(|(id, v)| id == scene && crate::table_fog_tiles::scene_value(v).is_some())
    else {
        return Ok(Vec::new());
    };
    // A scene she is not served is no scene to her: not only a secret one,
    // any her sight does not hold (Fable 2026-11-21 server M1), as the
    // ambience asks it; kept while the board stands.
    if !crate::table_scene_seen::served_kept(server, at, &place.account, board).contains(scene) {
        return Ok(Vec::new());
    }
    let Some(value) = crate::table_fog_tiles::scene_value(node) else {
        return Ok(Vec::new());
    };
    if value.get(verso_core::board_sound::SOUNDS).is_none() {
        return Ok(Vec::new());
    }
    let Some(b) = box_of(node) else {
        return Ok(Vec::new());
    };
    let sc = verso_core::board_move::Scene::of(scene, b, Some(value));
    let inside = |p: [f64; 2]| {
        p[0] >= sc.rect[0] && p[0] <= sc.rect[2] && p[1] >= sc.rect[1] && p[1] <= sc.rect[3]
    };
    // Her own tokens: those whose note she moves, as she sees the folder.
    let Some(view) = crate::campaign::viewer_of(server, &place.key, &place.account, false) else {
        return Ok(Vec::new());
    };
    let listeners: Vec<[f64; 2]> = els
        .iter()
        .filter(|(_, v)| verso_core::canvas_token::is_token_value(node_of(v)))
        .filter(|(_, v)| {
            node_of(v)
                .get("file")
                .and_then(Value::as_str)
                .is_some_and(|note| view.moves_token(note))
        })
        .filter_map(|(_, v)| box_of(v).map(|(x, y, w, h)| [x + w / 2.0, y + h / 2.0]))
        .filter(|p| inside(*p))
        .collect();
    if listeners.is_empty() {
        return Ok(Vec::new());
    }
    let doors: HashMap<String, bool> = server
        .db
        .doors_of(&place.folder, &place.root, board)
        .map_err(failed)?
        .into_iter()
        .filter(|d| d.scene == scene)
        .map(|d| (d.wall, d.open))
        .collect();
    let open = |wall: &str| doors.get(wall).copied();
    let scale = verso_core::board_vision::scale_of(value);
    Ok(
        verso_core::board_sound::heard(&sc, value, &listeners, scale, &open)
            .into_iter()
            .filter(|(path, _)| {
                builtin(path) || (crate::table_sound::is_track(path) && place.sees(server, path))
            })
            .filter_map(|(path, gain)| {
                Some(HeardSound {
                    path: if builtin(&path) {
                        path
                    } else {
                        place.rel(&path)?
                    },
                    gain,
                })
            })
            .collect(),
    )
}

pub(crate) async fn command(
    server: &Arc<Server>,
    who: &Who,
    client: &str,
    args: &Value,
) -> Result<Value, ContractError> {
    if let Some(wait) = server.table_pace.take(&format!("hear:{client}")) {
        return Err(refused(&format!("too fast: wait {wait} s")));
    }
    let named: Option<String> = arg(args, "table")?;
    let given: String = arg(args, "board")?;
    let scene: String = arg(args, "scene")?;
    if !crate::table_sound::scene_ok(&scene) {
        return Err(refused("not a scene of a board"));
    }
    let (s, w, c) = (Arc::clone(server), who.clone(), client.to_owned());
    blocking(move || {
        let place = crate::table_play::at(&s, &w, &c, named.as_deref())?;
        let board = crate::table_pause::board_of(&s, &place, &given)?;
        let sounds = heard(&s, &place, &board, &scene)?;
        to_value(TableHeard {
            table: place.table_name(),
            board: given,
            scene,
            sounds,
        })
    })
    .await
}
