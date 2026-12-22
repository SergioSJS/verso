// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors a player sees and turns (decided by the maintainer on
//! 2026-11-22, "É PRA PORTA APARECER PARA JOGADOR ABRIR SIM!"; it replaces
//! ADR 0121 item 7's "only the game master opens a door"). A player is told
//! of a door — where its icon goes (its wall's middle), open or shut,
//! locked or not — only while she sees it: in a scene with vision, when a
//! square by its middle is in her sight now; in a scene without vision,
//! when the scene has no painted fog (fails closed: a fogged scene without
//! vision tells her of none). A secret door is never told, and no wall ever
//! is (`board_sight`'s allowlist stands).
//!
//! - `table_doors_seen`: the doors the asker sees now on a board of her
//!   table (the game master: every door, the secret ones too).
//! - `table_door_turn`: open a shut door or shut an open one, the asker
//!   seeing it and it not locked; refused with words when it is locked. Its
//!   state is the table's play state (`table_doors.rs`), the game master's
//!   windows hear it as his own change, the windows of who sees the door
//!   are told the doors changed ([`tell_players`]: `table-doors-seen`, no
//!   state in it), and the players' sight follows.

use std::collections::HashMap;
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{ContractError, DoorSeen, DoorsChange, TableDoorsChanged, TableDoorsSeen};
use verso_core::board_fog::{Bits, Raster};
use verso_service::lock;

use crate::auth::Who;
use crate::db::DoorRow;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_doors_seen", "table_door_turn"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// What a player is told of a locked door she tried.
pub const LOCKED: &str = "this door is locked";
/// What she is told of a door she does not see (or that is none).
const UNSEEN: &str = "no door you see there";

fn num(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

/// How many squares round a door's middle are looked at: the squares
/// wholly in sight stop short of the wall the door lies in (measured: none
/// of the eight neighbours of a door seen from 300 units off).
const NEAR: u32 = 3;

/// Whether a square near `(x, y)` (on the board) is set in `bits`: within
/// [`NEAR`] squares of the one holding the point (a door lies on a wall,
/// which the squares in sight stop short of).
fn near_in(ra: &Raster, bits: &Bits, (x, y): (f64, f64)) -> bool {
    let Some((c, r)) = verso_core::board_vision::square_at(ra, [x, y]) else {
        return false;
    };
    let (c0, r0) = (c.saturating_sub(NEAR), r.saturating_sub(NEAR));
    let (c1, r1) = (
        (c + NEAR).min(ra.cols.saturating_sub(1)),
        (r + NEAR).min(ra.rows.saturating_sub(1)),
    );
    (r0..=r1).any(|rr| (c0..=c1).any(|cc| bits.get(cc, rr)))
}

/// The doors of `board` the asker sees now.
pub(crate) fn seen(
    server: &Server,
    place: &At,
    board: &str,
) -> Result<Vec<DoorSeen>, ContractError> {
    let entries = crate::table_sight_cmds::entries_now(server, place, board)?;
    let els = crate::table_sight::latest(&entries);
    let kept: HashMap<(String, String), (bool, bool)> = server
        .db
        .doors_of(&place.folder, &place.root, board)
        .map_err(failed)?
        .into_iter()
        .map(|d| ((d.scene, d.wall), (d.open, d.locked)))
        .collect();
    let all = place.runs;
    let eyes = if all {
        None
    } else {
        Some(crate::table_sight_cmds::eyes_of_place(server, place, board))
    };
    let mut out = Vec::new();
    for (id, el, json) in &els {
        let Some(scene) = el
            .pointer("/customData/canvas/verso/scene")
            .or_else(|| el.pointer("/verso/scene"))
        else {
            continue;
        };
        if el.get("isDeleted") == Some(&Value::Bool(true)) {
            continue;
        }
        // A scene hidden from the players is none of hers.
        if !all && verso_core::board_sight::secret_as_the_file_reads_it(json) {
            continue;
        }
        let (Some(x), Some(y), Some(w), Some(h)) = (
            el.get("x").and_then(num),
            el.get("y").and_then(num),
            el.get("width").and_then(num),
            el.get("height").and_then(num),
        ) else {
            continue;
        };
        let view = eyes.as_ref().and_then(|e| e.scenes.get(id.as_str()));
        let raster = Raster::of(&[x.min(x + w), y.min(y + h), x.max(x + w), y.max(y + h)]);
        let fogged = scene.get("fog").is_some() || scene.get("fogged").is_some();
        let segs = scene
            .pointer("/walls/segments")
            .and_then(Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or_default();
        for seg in segs {
            let Some(door) = seg.get("door").filter(|d| d.is_object()) else {
                continue;
            };
            let Some(wall) = seg.get("id").and_then(Value::as_str) else {
                continue;
            };
            if !all && door.get("secret") == Some(&Value::Bool(true)) {
                continue;
            }
            let line: Vec<f64> = seg
                .get("line")
                .and_then(Value::as_array)
                .map(|l| l.iter().filter_map(num).collect())
                .unwrap_or_default();
            if line.len() != 4 {
                continue;
            }
            let at = (x + (line[0] + line[2]) / 2.0, y + (line[1] + line[3]) / 2.0);
            let sees = all
                || match (view, &raster) {
                    (Some(v), Some(ra)) => near_in(ra, &v.insight, at),
                    // No vision in the scene: all of it is hers, but under
                    // its painted fog (fails closed).
                    _ => !fogged && eyes.is_some(),
                };
            if !sees {
                continue;
            }
            let start = (
                door.get("open") == Some(&Value::Bool(true)),
                door.get("locked") == Some(&Value::Bool(true)),
            );
            let (open, locked) = kept
                .get(&(id.clone(), wall.to_owned()))
                .copied()
                .unwrap_or(start);
            out.push(DoorSeen {
                scene: id.clone(),
                wall: wall.to_owned(),
                x: at.0,
                y: at.1,
                open,
                locked,
            });
        }
    }
    Ok(out)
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
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    let board = crate::table_sight_cmds::board_of(server, &place, &given)?;
    let s = Arc::clone(server);
    match cmd {
        "table_doors_seen" => {
            blocking(move || {
                to_value(TableDoorsSeen {
                    table: place.table_name(),
                    board: given,
                    doors: seen(&s, &place, &board)?,
                })
            })
            .await
        }
        "table_door_turn" => {
            let scene: String = arg(&args, "scene")?;
            let wall: String = arg(&args, "wall")?;
            let asker = client.to_owned();
            blocking(move || {
                let now = seen(&s, &place, &board)?;
                let Some(d) = now.iter().find(|d| d.scene == scene && d.wall == wall) else {
                    return Err(refused(UNSEEN));
                };
                if d.locked && !place.runs {
                    return Err(refused(LOCKED));
                }
                let row = DoorRow {
                    scene: scene.clone(),
                    wall: wall.clone(),
                    open: !d.open,
                    locked: d.locked,
                };
                let kept =
                    s.db.door_set(&place.folder, &place.root, &board, &row)
                        .map_err(failed)?;
                if !kept {
                    return Err(refused(
                        "this table keeps the state of as many doors as it can",
                    ));
                }
                crate::collab::sight_changed(&s, &place.key, &board);
                tell(&s, &place, (&asker, &given), &row);
                tell_players(&s, &place, (&asker, &board), Some((&scene, &wall)));
                to_value(TableDoorsSeen {
                    table: place.table_name(),
                    board: given.clone(),
                    doors: seen(&s, &place, &board)?,
                })
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// The windows of the table's folder but the asker's own, and whether each
/// runs the play, and makes the players' tiles.
pub(crate) fn windows(server: &Server, place: &At, asker: &str) -> Vec<Window> {
    lock(&server.clients)
        .iter()
        .filter(|(id, _)| id.as_str() != asker)
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .map(|(id, c)| Window {
            id: id.clone(),
            account: c.account.clone(),
            scope: c.scope.clone(),
            runs: c.scope.is_none()
                && crate::access::may_client(
                    server,
                    c,
                    crate::access::Action::Run,
                    &place.root,
                    crate::access::Kind::Table,
                ),
            cuts: c.scope.is_none()
                && crate::access::may_client(
                    server,
                    c,
                    crate::access::Action::FogTiles,
                    &place.root,
                    crate::access::Kind::Table,
                ),
        })
        .collect()
}

pub(crate) struct Window {
    pub(crate) id: String,
    account: String,
    scope: Option<crate::scope::Scope>,
    pub(crate) runs: bool,
    /// Cuts and uploads a map's tiles (`Action::FogTiles`).
    pub(crate) cuts: bool,
}

/// The place of the player's window `w`, at the table of `place`, and the
/// window's id.
pub(crate) fn hers(place: &At, w: Window) -> (String, At) {
    let at = At {
        folder: place.folder.clone(),
        key: place.key.clone(),
        root: place.root.clone(),
        scope: w.scope,
        master: false,
        runs: false,
        pauses: false,
        fog_tiles: false,
        account: w.account,
        name: String::new(),
        veil: Arc::clone(&place.veil),
    };
    (w.id, at)
}

/// The players who see the door `which` of `board` (a path of the folder)
/// now — any of its doors, when none is named — are told its doors changed,
/// and ask again what they see: the game master's lock, unlock or reset
/// changes nothing else of what they are served, and the icon kept its old
/// state (the review of 2026-12-22). One who sees no such door hears
/// nothing: not that a door she has not found was touched.
pub(crate) fn tell_players(
    server: &Server,
    place: &At,
    (asker, board): (&str, &str),
    which: Option<(&str, &str)>,
) {
    let mut sees: HashMap<String, bool> = HashMap::new();
    for w in windows(server, place, asker) {
        if w.runs {
            continue;
        }
        let (id, hers) = hers(place, w);
        let Some(named) = hers.rel(board) else {
            continue;
        };
        let told = *sees.entry(hers.account.clone()).or_insert_with(|| {
            hers.sees(server, board)
                && seen(server, &hers, board).is_ok_and(|doors| {
                    doors
                        .iter()
                        .any(|d| which.is_none_or(|(s, w)| d.scene == s && d.wall == w))
                })
        });
        if told {
            server.push(
                &[id],
                &json!({ "event": "table-doors-seen", "payload": { "table": hers.table_name(), "board": named } }),
            );
        }
    }
}

/// The game master's windows hear the turn as a change of his own (they
/// keep every door's state); the players' only that the doors changed.
fn tell(server: &Server, place: &At, (asker, board): (&str, &str), row: &DoorRow) {
    let masters: Vec<String> = windows(server, place, asker)
        .into_iter()
        .filter(|w| w.runs)
        .map(|w| w.id)
        .collect();
    let table = place.table_name();
    if !masters.is_empty() {
        let payload = TableDoorsChanged {
            table: table.clone(),
            board: board.to_owned(),
            change: DoorsChange::Set {
                scene: row.scene.clone(),
                wall: row.wall.clone(),
                open: row.open,
                locked: row.locked,
            },
        };
        server.push(
            &masters,
            &json!({ "event": "table-doors", "payload": payload }),
        );
        server.push(
            &masters,
            &json!({ "event": "table-doors-seen", "payload": { "table": table, "board": board } }),
        );
    }
}
