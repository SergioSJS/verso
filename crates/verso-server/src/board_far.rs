// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A table player's token teleported to **another board** (ADR 0121 item
//! 21; the maintainer, 2026-11-19: *"ambos!"*). The point is the core's
//! (`verso_core::board_teleport_far`); here, the server's half, judged as
//! every move of hers is, and never a token lost:
//!
//! 1. **Judged** with the table's facts (`Judge::of`, before the room takes
//!    anything): the far board must be a board of her table she is served,
//!    the far scene one she sees there, and it not paused. A shown point
//!    whose teleport cannot happen refuses the move as a point of this board
//!    does (paused: the scene named, *"Torre está pausada pelo mestre"*; no
//!    room: so said); a hidden one, or one leading where she does not see,
//!    is a plain move onto its square, no word (Status 15; the unseen end
//!    since 2026-12-22). Nothing she is not served is in an
//!    answer: not the far board's name, nor that it exists.
//! 2. **Given to the far board first**, after a row in the server's
//!    database holds the token's card (`db::board_far`): into its room when
//!    a window has it open (the room is then written by its windows, as any
//!    edit), else into its file — read, the card laid in, written over the
//!    revision read through the core's board writer, atomically, in
//!    Obsidian's layout (invariants 9, 11; ADR 0057 point 2).
//! 3. **Then gone from this board**: her put becomes the token's tombstone
//!    (`isDeleted`, at a version above the room's), so her window and every
//!    other see it leave; her windows are told where it went
//!    (`board-teleport`, the call's own payload, `TableSummon`): they open
//!    that board on its scene, the camera on her token, as a call lands her
//!    (ADR 0124 R4).
//!
//! 4. **Both files written at once** ([`settle`]), off the rooms' threads: a
//!    board only players have open has no window that makes its file, and the
//!    token stood in the server's memory alone until the game master opened
//!    that board — a restart lost it, the board it left having let it go
//!    (2026-12-22, `collab_players_own.rs`).
//!
//! A crash between 2 and 3 leaves the token on both boards; one while the
//! far room had not written it, on neither file but in the row. A sweep
//! ([`sweep`]) runs just after [`SWEEP_AFTER_S`] past each far teleport
//! (and each far teleport of the folder runs one first), and again while a
//! row is left: of the rows older than that and younger than
//! [`REPLAY_MOST_S`], a token on both files goes
//! from the board it left, a token on neither is given to the far board
//! again from its row; a
//! row is dropped once the far board's file holds the token and the near
//! one's does not. A delivery that fails drops its row at once, a far
//! board holding a card of the token's id already (a copied board) is
//! never written over, and an older row is let go, never replayed (Fable
//! 2026-11-21 server I2). The first board opened after the server starts
//! looks at every row left, whatever its age ([`recover`]): one is there
//! only when the server stopped before it saw the teleport through. A
//! duplicate is the worst a crash makes, never a loss.
//!
//! The room of the other board is only ever tried (`try_lock`, for a
//! moment), never waited for while this board's is held: two teleports
//! crossing between the same two boards cannot hold each other. Busy, the
//! teleport does not happen and the token stands on the point.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use serde_json::{Value, json};
use verso_contract::TableSummon;
use verso_core::board_move::Rect;
use verso_core::board_teleport_far::{Far, landing_there, path_ok};
use verso_service::ops;
use yrs::Any;

use crate::board_sight::{Entries, latest_of};
use crate::campaign::Veil;
use crate::collab::{Room, b64, event};
use crate::db::FarMove;
use crate::state::Server;

/// How old a row is before [`sweep`] looks at it, in seconds: a teleport in
/// flight is never taken for one a crash interrupted.
pub const SWEEP_AFTER_S: i64 = 30;

/// How old a row may be and still be acted on, in seconds (Fable
/// 2026-11-21 server I2): an older one is let go, never replayed — the
/// boards have moved on since (a token the game master deleted or moved
/// on would come back).
pub const REPLAY_MOST_S: i64 = 300;

/// How long the other board's room is tried for.
const TRY_FOR: Duration = Duration::from_millis(150);

/// The fact a teleport into a board's room counts as an edit with, so that
/// its windows write it (`collab_board::edits`).
const EDIT: &str = "edit:verso-far";

/// What a judged move onto a point of another board finds there.
#[derive(Debug, Clone, PartialEq)]
pub enum End {
    /// It lands: the far scene and the token's box in it.
    Lands { scene: String, rect: Rect },
    /// The far scene is paused: its id and its name, as she is served it.
    Paused { scene: String, name: String },
    /// No room there for the token (`verso_core::board_landing`).
    Full,
    /// Not hers to reach: a board or a scene she is not served, one not
    /// there, one of another table. Never told apart.
    Unseen,
}

/// A teleport to another board, judged and to be made.
#[derive(Debug, Clone)]
pub struct Going {
    pub key: String,
    pub folder: String,
    pub root: String,
    pub account: String,
    /// The board it leaves, and the one it goes to (from the folder's root).
    pub from: String,
    pub to: String,
    pub scene: String,
    pub rect: Rect,
}

/// What [`end_of`] reads of the far board, in one pass of the folder: the
/// scene, the box, the scene's name, whether she sees the scene.
type Found = Option<(String, Option<Rect>, String, bool)>;

/// The far end of `far` for the player whose view is `veil`, on the board
/// `here`, for the token `token` of `cells` cells: read from the far board's
/// file, with her eyes (her veil, her locks), and the table's pauses and
/// doors.
pub fn end_of(
    server: &Server,
    (key, here): (&str, &str),
    veil: &Arc<Veil>,
    far: &Far,
    (token, cells): (&str, f64),
) -> End {
    let there = far.board.clone();
    let root = |path: &str| veil.table(path).map(|t| t.root.clone());
    let (Some(root), Some(root_there)) = (root(here), root(&there)) else {
        return End::Unseen;
    };
    if !path_ok(&there) || there == here || root != root_there {
        return End::Unseen;
    }
    let v = Arc::clone(veil);
    let (to, token) = (far.to.clone(), token.to_owned());
    // The doors there as the table keeps them; unread, every one is shut.
    let doors: Option<std::collections::BTreeMap<(String, String), bool>> = server
        .db
        .doors_of(&veil.folder, &root, &there)
        .ok()
        .map(|rows| {
            rows.into_iter()
                .map(|d| ((d.scene, d.wall), d.open))
                .collect()
        });
    // The far board as it is now: its room when one is open (a scene the
    // game master just made secret there, unsaved, is secret already:
    // Fable 2026-11-21 server M3), else its file. The room only tried, as
    // every reach into the other board's: busy, no end is found.
    let room = match server.rooms.get(key, &there) {
        Some(r) => match tried(&r) {
            Some(held) => crate::collab::restore::entries_now_of_room(&held),
            None => return End::Unseen,
        },
        None => None,
    };
    let found: Found = server
        .service
        .with_key(key, move |ws| {
            if crate::campaign_serve::is_hidden_in(ws, &v, &there) {
                return Ok(None);
            }
            let entries = match room {
                Some(e) => e,
                None => {
                    let Ok(text) = ops::read_text(ws, there.clone()) else {
                        return Ok(None);
                    };
                    let Some(value) = crate::board_sight::player_reads(&text.text) else {
                        return Ok(None);
                    };
                    crate::board_sight::entries_of_canvas(&value)
                }
            };
            let scenes = crate::board_moves::scenes_of_room(&entries);
            let locks = super::super::Locks::new(ws, &v);
            let own = |n: &str| v.moves_token(n);
            let sight = crate::board_sight::classes_of_own(&entries, &|f| locks.text(f), &own);
            let taken = crate::board_ground::taken(&entries, &token, &sight, &|n| v.party_moves(n));
            let door = |s: &str, w: &str| match &doors {
                Some(d) => d.get(&(s.to_owned(), w.to_owned())).copied(),
                None => Some(false),
            };
            let ground = verso_core::board_landing::Ground {
                taken: &taken,
                door: &door,
            };
            let Some((scene, rect)) = landing_there(&scenes, &to, cells, &ground) else {
                return Ok(None);
            };
            let name = latest_of(&entries, &scene)
                .and_then(|n| {
                    crate::board_sight::node(&n)
                        .and_then(|c| c["label"].as_str())
                        .map(str::to_owned)
                })
                .unwrap_or_default();
            let seen = !sight.unseen(&scene);
            Ok(Some((scene, rect, name, seen)))
        })
        .ok()
        .flatten();
    let Some((scene, rect, name, true)) = found else {
        return End::Unseen;
    };
    let paused = crate::table_pause::paused(server, &veil.folder, &root, &far.board);
    if paused.is_none_or(|p| p.contains(&scene)) {
        return End::Paused { scene, name };
    }
    match rect {
        Some(rect) => End::Lands { scene, rect },
        None => End::Full,
    }
}

/// The refusal a shown point's far end makes of her move (a hidden one, or
/// one that leads where she does not see, makes none: the token stands on
/// its square).
#[must_use]
pub fn refusal(far: &Far, end: &End) -> Option<String> {
    if !far.shown {
        return None;
    }
    match end {
        End::Lands { .. } | End::Unseen => None,
        End::Full => Some(verso_core::board_move::NO_ROOM.to_owned()),
        End::Paused { scene, name } => Some(format!(
            "{}{scene}\n{name}",
            verso_core::board_move::PAUSED_THERE
        )),
    }
}

/// A board number as JSON: a whole one stays one.
fn number(x: f64) -> Value {
    if x.fract() == 0.0 && x.abs() < 9.0e15 {
        Value::from(x as i64)
    } else {
        Value::from(x)
    }
}

/// `v` (an element or a card) with its box at `rect`.
fn placed(mut v: Value, rect: &Rect) -> Value {
    if let Some(o) = v.as_object_mut() {
        o.insert("x".to_owned(), number(rect[0]));
        o.insert("y".to_owned(), number(rect[1]));
        o.insert("width".to_owned(), number(rect[2] - rect[0]));
        o.insert("height".to_owned(), number(rect[3] - rect[1]));
    }
    v
}

/// The card the token's element carries, at `rect` (what the far board's
/// file holds of it).
#[must_use]
pub fn card_at(id: &str, element: &Value, rect: &Rect) -> Option<Value> {
    let mut card = element.pointer("/customData/canvas")?.clone();
    card.as_object_mut()?
        .insert("id".to_owned(), Value::from(id));
    Some(placed(card, rect))
}

/// A room tried for a moment: `None` when it stays busy.
fn tried(room: &Arc<Mutex<Room>>) -> Option<MutexGuard<'_, Room>> {
    let until = std::time::Instant::now() + TRY_FOR;
    loop {
        match room.try_lock() {
            Ok(g) => return Some(g),
            Err(std::sync::TryLockError::Poisoned(p)) => return Some(p.into_inner()),
            Err(std::sync::TryLockError::WouldBlock) if std::time::Instant::now() < until => {
                std::thread::sleep(Duration::from_millis(5));
            }
            Err(std::sync::TryLockError::WouldBlock) => return None,
        }
    }
}

/// Whether a room's entries hold `id` alive (its newest entry not deleted).
fn alive(entries: &Entries, id: &str) -> bool {
    latest_of(entries, id).is_some_and(|v| v["isDeleted"] != Value::Bool(true))
}

/// The token given to the room `r` of the far board: its element at the
/// card's box, in no group or frame of the board it left, at a version
/// above every entry of it there, counted as an edit so that its windows
/// write the file.
fn into_room(server: &Server, r: &mut Room, (id, element): (&str, &Value), card: &Value) -> bool {
    if r.conflict {
        return false;
    }
    let (Some((entries, _)), Some(rect)) = (
        super::super::read_doc(&r.doc),
        crate::board_moves::rect(card),
    ) else {
        return false;
    };
    // A card of its id there already (a board made as a copy of this one):
    // never written over (I2); the token stays. The board as it is now: a
    // room no window of the whole board drew in holds none of its file.
    let now = crate::collab::restore::entries_now_of_room(r).unwrap_or_default();
    if alive(&entries, id) || alive(&now, id) {
        return false;
    }
    let top = entries
        .keys()
        .filter_map(|k| crate::collab_board::parse_key(k))
        .filter(|(i, _, _)| *i == id)
        .map(|(_, v, _)| v)
        .max()
        .unwrap_or(0);
    let version = element["version"].as_i64().unwrap_or(0).max(top) + 1;
    let nonce = element["versionNonce"].as_i64().unwrap_or(0);
    let mut e = placed(element.clone(), &rect);
    if let Some(o) = e.as_object_mut() {
        o.insert("id".to_owned(), Value::from(id));
        o.insert("version".to_owned(), Value::from(version));
        o.insert("isDeleted".to_owned(), Value::Bool(false));
        o.insert("frameId".to_owned(), Value::Null);
        o.insert("groupIds".to_owned(), json!([]));
        o.insert("boundElements".to_owned(), Value::Null);
        if let Some(c) = o.get_mut("customData").and_then(Value::as_object_mut) {
            c.insert("canvas".to_owned(), card.clone());
        }
    }
    let put = [(format!("{id}\n{version}\n{nonce}"), e.to_string())];
    let count = Any::String(version.to_string().into());
    let Some(update) = super::super::apply_ops(&r.doc, (&put, &[]), &[(EDIT.to_owned(), count)])
    else {
        return false;
    };
    r.board.bytes = r.board.bytes.saturating_add(update.len());
    let to: Vec<String> = r
        .clients
        .iter()
        .filter(|c| !r.readers.players.holds(c))
        .cloned()
        .collect();
    let path = r.path.clone();
    server.push(
        &to,
        &event("collab-update", &path, "update", &json!(b64(&update))),
    );
    super::super::sync(server, r);
    true
}

/// The file of the board `path` of `key`, its cards changed by `f` (`false`:
/// nothing to change), written over the revision read: whether it was.
fn file_edit(
    server: &Server,
    key: &str,
    path: &str,
    f: impl FnOnce(&mut Vec<Value>) -> bool + Send + 'static,
) -> bool {
    let path = path.to_owned();
    server
        .service
        .with_key(key, move |ws| {
            let text = ops::read_text(ws, path.clone())?;
            let Ok(mut v) = serde_json::from_str::<Value>(&text.text) else {
                return Ok(false);
            };
            let Some(o) = v.as_object_mut() else {
                return Ok(false);
            };
            let nodes = o.entry("nodes").or_insert_with(|| Value::Array(Vec::new()));
            let Some(list) = nodes.as_array_mut() else {
                return Ok(false);
            };
            if !f(list) {
                return Ok(false);
            }
            ops::write_board(ws, path, v.to_string(), text.revision).map(|_| true)
        })
        .unwrap_or(false)
}

/// Whether the file of the board `path` holds a card of id `id` (`None`:
/// it cannot be read).
fn file_holds(server: &Server, key: &str, path: &str, id: &str) -> Option<bool> {
    let (p, id) = (path.to_owned(), id.to_owned());
    server
        .service
        .with_key(key, move |ws| {
            let text = ops::read_text(ws, p)?;
            Ok(serde_json::from_str::<Value>(&text.text).ok().map(|v| {
                v["nodes"]
                    .as_array()
                    .is_some_and(|n| n.iter().any(|c| c["id"].as_str() == Some(id.as_str())))
            }))
        })
        .ok()
        .flatten()
}

/// The token's card laid into the far board's file, after the others;
/// never in place of a card of its id already there (a board made as a
/// copy of this one holds its own: Fable 2026-11-21 server I2), which
/// changes nothing.
fn into_file(server: &Server, key: &str, path: &str, card: Value) -> bool {
    let Some(id) = card["id"].as_str().map(str::to_owned) else {
        return false;
    };
    file_edit(server, key, path, move |nodes| {
        if nodes.iter().any(|n| n["id"].as_str() == Some(id.as_str())) {
            return false;
        }
        nodes.push(card);
        true
    })
}

/// Give the far board the token whose element (its newest entry here) is
/// `element`, at its box there: the row first, then the room or the file.
/// Whether it was given (else nothing changed but the row, which [`sweep`]
/// drops).
pub fn deliver(server: &Server, g: &Going, (id, element): (&str, &Value)) -> bool {
    let Some(card) = card_at(id, element, &g.rect) else {
        return false;
    };
    let row = FarMove {
        token: id.to_owned(),
        from: g.from.clone(),
        to: g.to.clone(),
        node: card.to_string(),
        at: crate::db::now(),
    };
    // Fails closed: with no row, no teleport.
    if !server.db.far_move_put(&g.folder, &row).unwrap_or(false) {
        return false;
    }
    let given = match server.rooms.get(&g.key, &g.to) {
        Some(room) => {
            tried(&room).is_some_and(|mut r| into_room(server, &mut r, (id, element), &card))
        }
        None => into_file(server, &g.key, &g.to, card),
    };
    // Not given: the row goes at once (I2), so that no sweep reads it as a
    // teleport made (a card of its id on the far board would lose the
    // token from the board it stands on). Given: a sweep soon after sets
    // it right and drops it, not the next far teleport, whenever.
    if given {
        settle_soon(server, &g.key, row);
        sweep_soon(server, &g.key, &g.folder);
    } else {
        let _ = server.db.far_move_done(&g.folder, id, row.at);
    }
    given
}

/// A [`sweep`] of `folder` once its rows are due (just after
/// [`SWEEP_AFTER_S`]), off the room's thread, and again while one is left
/// (a board whose window has not written it yet); none without a runtime.
fn sweep_soon(server: &Server, key: &str, folder: &str) {
    let (Some(rt), Some(s)) = (server.runtime.get(), server.me()) else {
        return;
    };
    let (key, folder) = (key.to_owned(), folder.to_owned());
    let wait = Duration::from_secs(u64::try_from(SWEEP_AFTER_S).unwrap_or(30) + 2);
    rt.spawn(async move {
        for _ in 0..=(REPLAY_MOST_S / SWEEP_AFTER_S) {
            tokio::time::sleep(wait).await;
            let (s, key, folder) = (Arc::clone(&s), key.clone(), folder.clone());
            let left = tokio::task::spawn_blocking(move || {
                sweep(&s, &key, &folder);
                s.db.far_moves_due(&folder, i64::MAX)
                    .is_ok_and(|rows| !rows.is_empty())
            });
            if !left.await.unwrap_or(false) {
                return;
            }
        }
    });
}

/// [`settle`] at once, off the thread that holds the near board's room.
fn settle_soon(server: &Server, key: &str, m: FarMove) {
    let (Some(rt), Some(s)) = (server.runtime.get(), server.me()) else {
        return;
    };
    let key = key.to_owned();
    rt.spawn_blocking(move || settle(&s, &key, &m));
}

/// The files of the two boards of `m` brought to what their open rooms
/// hold, the far one first: each room written, by the server itself when no
/// window of the whole board is in it. A far room that cannot be written
/// whole (it holds edits of a window gone since) has the token's card alone
/// laid on its file. A board with the game master's window in it is left to
/// that window, which writes it in a moment.
fn settle(server: &Server, key: &str, m: &FarMove) {
    if let Some(room) = server.rooms.get(key, &m.to)
        && file_holds(server, key, &m.to, &m.token) == Some(false)
        && crate::collab::write(server, &room).is_err()
    {
        let mut r = verso_service::lock(&room);
        let now = crate::collab::restore::entries_now_of_room(&r);
        let card = now
            .and_then(|e| latest_of(&e, &m.token))
            .filter(|e| e["isDeleted"] != Value::Bool(true))
            .and_then(|e| card_at(&m.token, &e, &crate::board_moves::rect(&e)?));
        if let Some(card) = card {
            let id = m.token.clone();
            super::super::lay_on_file(server, &mut r, move |b| {
                let Some(nodes) = b["nodes"].as_array_mut() else {
                    return false;
                };
                let new = !nodes.iter().any(|n| n["id"].as_str() == Some(id.as_str()));
                if new {
                    nodes.push(card);
                }
                new
            });
        }
    }
    if let Some(room) = server.rooms.get(key, &m.from)
        && file_holds(server, key, &m.to, &m.token) == Some(true)
        && file_holds(server, key, &m.from, &m.token) == Some(true)
    {
        let _ = crate::collab::write(server, &room);
    }
}

/// Her windows told where her token went (`board-teleport`, the call's
/// payload): each window of her account at this folder that is no share's.
pub fn tell(server: &Server, g: &Going) {
    static N: AtomicU32 = AtomicU32::new(1);
    let windows: Vec<String> = verso_service::lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.account == g.account && c.scope.is_none())
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == g.folder))
        .map(|(id, _)| id.clone())
        .collect();
    let payload = TableSummon {
        table: g.root.clone(),
        board: g.to.clone(),
        scene: g.scene.clone(),
        // `[x, y, width, height]`, as the contract documents it (the
        // landing is kept as its box's corners here).
        rect: Some(vec![
            g.rect[0],
            g.rect[1],
            g.rect[2] - g.rect[0],
            g.rect[3] - g.rect[1],
        ]),
        n: N.fetch_add(1, Ordering::Relaxed),
    };
    server.push(
        &windows,
        &json!({ "event": "board-teleport", "payload": payload }),
    );
}

/// What the open room of a board says of a token.
#[derive(Clone, Copy, PartialEq, Eq)]
enum InRoom {
    /// No room of the board is open.
    Closed,
    /// The room is busy, or held by this very thread.
    Busy,
    /// The room holds nothing of the token, not that it went.
    Unknown,
    Alive,
    Gone,
}

fn in_room(server: &Server, key: &str, path: &str, id: &str) -> InRoom {
    let Some(room) = server.rooms.get(key, path) else {
        return InRoom::Closed;
    };
    let Ok(r) = room.try_lock() else {
        return InRoom::Busy;
    };
    match crate::collab::restore::entries_now_of_room(&r).map(|e| latest_of(&e, id)) {
        None => InRoom::Busy,
        Some(None) => InRoom::Unknown,
        Some(Some(e)) if e["isDeleted"] == Value::Bool(true) => InRoom::Gone,
        Some(Some(_)) => InRoom::Alive,
    }
}

/// The rows of `folder` older than [`SWEEP_AFTER_S`], set right (the
/// module's rules): a duplicate goes from the board it left, a token on no
/// board is given to the far board again, a row seen through is dropped.
/// Anything busy or unreadable is left for the next sweep. Run where no
/// room is held: it writes the boards' rooms, waiting for them.
pub fn sweep(server: &Server, key: &str, folder: &str) {
    let now = crate::db::now();
    let ages = (now - SWEEP_AFTER_S, now - REPLAY_MOST_S);
    set_right(server, key, folder, ages, true);
}

/// [`sweep`] from a move that holds its board's room: no room is waited
/// for, nor written (two boards' moves would wait on each other).
pub fn sweep_held(server: &Server, key: &str, folder: &str) {
    let now = crate::db::now();
    let ages = (now - SWEEP_AFTER_S, now - REPLAY_MOST_S);
    set_right(server, key, folder, ages, false);
}

/// Every row of the folder behind `key`, whatever its age, set right when
/// the first of its boards is opened since the server started: no teleport
/// is in flight, and a row left is one the server stopped over.
pub fn recover(server: &Server, key: &str) {
    if !server.rooms.first_board_of(key) {
        return;
    }
    let folder = verso_service::lock(&server.keys).get(key).cloned();
    if let Some(folder) = folder {
        set_right(server, key, &folder, (i64::MAX, i64::MIN), true);
    }
}

/// The rows of `folder` put `before` a time set right, those older than
/// `oldest` let go; `free`: no room is held, one may be waited for.
fn set_right(server: &Server, key: &str, folder: &str, (before, oldest): (i64, i64), free: bool) {
    let Ok(rows) = server.db.far_moves_due(folder, before) else {
        return;
    };
    for m in rows {
        // Too old to replay (I2): let go as it is.
        if m.at < oldest {
            let _ = server.db.far_move_done(folder, &m.token, m.at);
            continue;
        }
        if free {
            settle(server, key, &m);
        }
        let files = (
            file_holds(server, key, &m.to, &m.token),
            file_holds(server, key, &m.from, &m.token),
        );
        let near = in_room(server, key, &m.from, &m.token);
        let far = in_room(server, key, &m.to, &m.token);
        let give = || {
            (free || far == InRoom::Closed)
                && serde_json::from_str::<Value>(&m.node)
                    .is_ok_and(|card| given_again(server, key, &m.to, (&m.token, card), far))
        };
        let done = match files {
            (Some(true), Some(false)) => true,
            // On both files: the duplicate goes from the board it left (its
            // room, if open, is left to write it).
            (Some(true), Some(true)) if near == InRoom::Closed => {
                let id = m.token.clone();
                file_edit(server, key, &m.from, move |nodes| {
                    let n = nodes.len();
                    nodes.retain(|c| c["id"].as_str() != Some(id.as_str()));
                    nodes.len() != n
                })
            }
            // On the board it left alone: a teleport that never happened,
            // or one whose two rooms have not written it yet.
            (Some(false), Some(true)) => match (far, near) {
                (InRoom::Alive | InRoom::Busy, _) | (_, InRoom::Busy) => false,
                (InRoom::Closed | InRoom::Unknown, InRoom::Gone) => give(),
                _ => true,
            },
            // On neither file: given to the far board again from its row.
            // Its room, if open, writes it; taken off there since, it is
            // not put back.
            (Some(false), Some(false)) => match far {
                InRoom::Closed | InRoom::Unknown => give(),
                InRoom::Gone => true,
                InRoom::Alive | InRoom::Busy => false,
            },
            _ => false,
        };
        if done {
            let _ = server.db.far_move_done(folder, &m.token, m.at);
        }
    }
}

/// The row's `card` given to the far board `path` once more: into its file,
/// or into its room, which is then written.
fn given_again(
    server: &Server,
    key: &str,
    path: &str,
    (id, card): (&str, Value),
    far: InRoom,
) -> bool {
    if far == InRoom::Closed {
        return into_file(server, key, path, card);
    }
    let one = json!({ "nodes": [card.clone()] });
    let entries = crate::board_sight::entries_of_canvas(&one);
    let (Some(room), Some(e)) = (server.rooms.get(key, path), latest_of(&entries, id)) else {
        return false;
    };
    // The row stays until a sweep finds it on the file.
    if tried(&room).is_some_and(|mut r| into_room(server, &mut r, (id, &e), &card)) {
        let _ = crate::collab::write(server, &room);
    }
    false
}

#[cfg(test)]
#[path = "board_far_tests.rs"]
mod tests;
