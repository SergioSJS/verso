// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What the board's room asks before it judges a player's token move (ADR
//! 0121 item 5, step T10): whether the account moves the token of each note
//! an edit names (`Action::MoveToken`), the doors as the table keeps them
//! and the paused scenes (item 20) — read once per edit, before the judging,
//! from the rules and the server's database, and only when the edit touches
//! a token or a scene. Only a table's player is judged so: a share's window
//! at no table moves no token (ADR 0121 item 22) and is told no pause.

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::sync::Arc;

use verso_core::board_move::{Play, Rect};
use yrs::Any;

use crate::access::{Action, Kind};
use crate::board_moves::{FileMoves, Moves, token_move};
use crate::board_sight::{Entries, key_of};
use crate::board_undo::{Last, Undos};
use crate::campaign::Veil;
use crate::state::Server;

/// An edit's puts, by the room's keys.
type Puts = [(String, String)];

/// Where each teleported token lands, by its id (`landed`): its box there,
/// its size in cells of that scene's cell (decided 2026-11-19).
type Landed = BTreeMap<String, Rect>;

/// The table's facts for one edit.
pub(super) struct Judge {
    /// Whether the account moves the token of each note asked about.
    may: BTreeMap<String, bool>,
    /// The doors the table keeps, by (scene, wall); `None` when they could
    /// not be read: every door then counts as shut (fails closed).
    doors: Option<BTreeMap<(String, String), bool>>,
    /// The paused scenes; `None` when they could not be read: every scene
    /// then counts as paused (fails closed).
    paused: Option<HashSet<String>>,
    /// The table player whose annotations inside a scene are judged (ADR
    /// 0121 T10b; one who only sees the board too, T10c, `reader_may`).
    annotator: Option<String>,
    /// Her account's name, read only when the edit puts an area (ADR 0121
    /// item 3: an area's `who` is it, `board_annotate::judge_area`).
    name: Option<String>,
    /// The ids the room's check took as her annotations (to be stamped).
    taken: RefCell<BTreeSet<String>>,
    /// Her view of the table: whose tokens the fog never hides from her
    /// (ADR 0121 T11a, `Veil::moves_token`), as her shadow was made.
    view: Arc<Veil>,
    /// Her last moves this edit's undo may reverse (`board_undo`).
    undos: BTreeMap<String, Last>,
}

impl Judge {
    /// The facts for an edit of `client`, a window of `account` in a shadow
    /// of the board `board`, whose puts are `puts` (by the room's keys) and
    /// whose facts are `facts` (an undo's, `board_undo`, read with the
    /// room's records `undos`): `None` for a window that is no table
    /// player's.
    pub(super) fn of(
        server: &Server,
        (client, account, board): (&str, &str, &str),
        veil: Option<&Arc<Veil>>,
        room: &Entries,
        (notes_of, facts, undos): (&Puts, &[(String, Any)], &Undos),
    ) -> Option<Self> {
        let view = Arc::clone(veil?);
        let veil = view.as_ref();
        let root = veil.table(board)?.root.clone();
        let folder = veil.folder.clone();
        let mut may = BTreeMap::new();
        for (k, json) in notes_of {
            if let Some((note, _, _)) = token_move(room, k, json) {
                may.entry(note.clone()).or_insert_with(|| {
                    crate::access::may_client_id(
                        server,
                        client,
                        Action::MoveToken,
                        &note,
                        Kind::Note,
                    )
                });
            }
        }
        let doors = server.db.doors_of(&folder, &root, board).ok().map(|rows| {
            rows.into_iter()
                .map(|d| ((d.scene, d.wall), d.open))
                .collect()
        });
        let paused = crate::table_pause::paused(server, &folder, &root, board);
        let flagged = crate::board_undo::flagged(facts.iter().map(|(k, v)| (k.as_str(), v)));
        // Her name, for an area's `who`: read only when some put names an area.
        let name = notes_of
            .iter()
            .any(|(_, json)| json.contains("\"area\""))
            .then(|| server.db.account(account).ok().flatten().map(|a| a.name))
            .flatten();
        Some(Self {
            may,
            doors,
            paused,
            annotator: Some(account.to_owned()),
            name,
            taken: RefCell::default(),
            view,
            undos: undos.candidates(account, &flagged, room),
        })
    }

    fn door(&self, scene: &str, wall: &str) -> Option<bool> {
        match &self.doors {
            Some(d) => d.get(&(scene.to_owned(), wall.to_owned())).copied(),
            None => Some(false),
        }
    }

    pub(super) fn paused(&self, scene: &str) -> bool {
        self.paused.as_ref().is_none_or(|p| p.contains(scene))
    }

    fn may(&self, note: &str) -> bool {
        self.may.get(note).copied().unwrap_or(false)
    }

    /// The judging of a room's edit with these facts.
    pub(super) fn run<T>(&self, f: impl FnOnce(&Moves<'_>) -> T) -> T {
        let door = |s: &str, w: &str| self.door(s, w);
        let paused = |s: &str| self.paused(s);
        let play = Play {
            door: &door,
            paused: &paused,
        };
        let may = |n: &str| self.may(n);
        let own = |n: &str| self.view.moves_token(n);
        let annotator = self
            .annotator
            .as_deref()
            .map(|account| crate::board_annotate::Annotator {
                account,
                name: self.name.as_deref(),
                taken: &self.taken,
            });
        f(&Moves {
            may_move: &may,
            play: &play,
            annotator: annotator.as_ref(),
            own: &own,
            undos: Some(&self.undos),
        })
    }

    /// Whether the move `from → to` of the token `id` is her undo.
    fn undoes(&self, id: &str, (from, to): (&Rect, &Rect)) -> bool {
        self.undos
            .get(id)
            .is_some_and(|l| l.undone_by(from, to).is_some())
    }

    /// Her moves the room took (`ops` as judged against `room`, `puts` as
    /// the room keeps them, `landed` its teleports), each kept as her last
    /// move of its token (`board_undo`): what a later undo reverses.
    pub(super) fn recorded(
        &self,
        undos: &mut Undos,
        (ops, room): (&[crate::board_sight::Op], &Entries),
        (puts, landed): (&Puts, &Landed),
    ) {
        let Some(account) = self.annotator.as_deref() else {
            return;
        };
        let latest = |entries: &mut dyn Iterator<Item = &String>, id: &str| {
            entries
                .filter_map(|k| {
                    key_of(k)
                        .filter(|(i, _, _)| *i == id)
                        .map(|(_, v, n)| ((v, n), k))
                })
                .max_by_key(|(at, _)| *at)
                .map(|(_, k)| k.clone())
        };
        for op in ops {
            let crate::board_sight::Op::Put(k, json) = op else {
                continue;
            };
            let (Some((_, from, to)), Some((id, _, _))) = (token_move(room, k, json), key_of(k))
            else {
                continue;
            };
            let Some(key) = latest(&mut puts.iter().map(|(k, _)| k), id) else {
                continue;
            };
            if from.iter().zip(&to).all(|(a, b)| (a - b).abs() < 1e-6) {
                if let Some(was) = latest(&mut room.keys(), id) {
                    undos.stood(id, account, (&was, &key));
                }
                continue;
            }
            let at = landed.get(id);
            let last = Last {
                account: account.to_owned(),
                from,
                to: at.copied().unwrap_or(to),
                via: at.map(|_| to),
                key,
            };
            undos.moved(id, last);
        }
    }
}

/// The facts for a file a window made of its shadow: the account's
/// `MoveToken` asked of every token's note the file names, the places the
/// room last accepted (`room`).
pub(super) fn file_judge(
    server: &Server,
    (client, account, board): (&str, &str, &str),
    veil: Option<&Arc<Veil>>,
    disk: &serde_json::Value,
) -> Option<Judge> {
    let view = Arc::clone(veil?);
    let veil = view.as_ref();
    let root = veil.table(board)?.root.clone();
    let folder = veil.folder.clone();
    let mut may = BTreeMap::new();
    for n in disk["nodes"].as_array().into_iter().flatten() {
        if !verso_core::canvas_token::is_token_value(n) {
            continue;
        }
        if let Some(note) = n.get("file").and_then(serde_json::Value::as_str) {
            may.entry(note.to_owned()).or_insert_with(|| {
                crate::access::may_client_id(server, client, Action::MoveToken, note, Kind::Note)
            });
        }
    }
    let doors = server.db.doors_of(&folder, &root, board).ok().map(|rows| {
        rows.into_iter()
            .map(|d| ((d.scene, d.wall), d.open))
            .collect()
    });
    let paused = crate::table_pause::paused(server, &folder, &root, board);
    Some(Judge {
        may,
        doors,
        paused,
        annotator: Some(account.to_owned()),
        name: None,
        taken: RefCell::default(),
        view,
        undos: BTreeMap::new(),
    })
}

impl Judge {
    /// [`Judge::run`] for a file laid over: the places the room accepted
    /// last are where each move is judged from.
    pub(super) fn run_file<T>(&self, room: &Entries, f: impl FnOnce(&FileMoves<'_>) -> T) -> T {
        let accepted = |id: &str| {
            crate::board_sight::latest_of(room, id)
                .as_ref()
                .and_then(crate::board_moves::rect)
        };
        self.run(|m| {
            f(&FileMoves {
                moves: Moves {
                    may_move: m.may_move,
                    play: m.play,
                    annotator: m.annotator,
                    own: m.own,
                    undos: None,
                },
                accepted: &accepted,
                room,
            })
        })
    }
}

/// The puts of a table player's edit as the room keeps them: what the
/// room's check took as her annotations stamped with `account` (ADR 0121
/// T10b, `board_annotate::stamp_puts`). With no judge (a share's window, the
/// game master), none was taken.
pub(super) fn stamped(
    judge: Option<&Judge>,
    puts: Vec<(String, String)>,
    account: &str,
) -> Vec<(String, String)> {
    match judge {
        Some(j) => crate::board_annotate::stamp_puts(puts, &j.taken.take(), account),
        None => puts,
    }
}

/// Where each of a table player's judged moves onto a teleport point lands
/// (ADR 0121 item 21, T14), by the token's id: its box at the far end, the
/// token's size in cells of that scene's cell (the maintainer's case of
/// 2026-11-19: never its old size in units); none
/// whose far end is paused or in a scene she does not see (`unseen`, as the
/// check reads it), the token then standing on the point. Read
/// from the room as it was when the edit was judged (`room`), for the puts
/// the check judged (`ops`); with no judge (a share's window, a seeding),
/// none — only a table player's moves are hers to teleport.
pub(super) fn landed(
    judge: Option<&Judge>,
    ops: &[crate::board_sight::Op],
    room: &Entries,
    unseen: &dyn Fn(&str) -> bool,
) -> Landed {
    let mut out = BTreeMap::new();
    if judge.is_none() {
        return out;
    }
    let mut scenes = None;
    for op in ops {
        let crate::board_sight::Op::Put(k, json) = op else {
            continue;
        };
        let Some((_, from, to)) = token_move(room, k, json) else {
            continue;
        };
        // Her undo never fires a point (`board_undo`).
        if crate::board_sight::key_of(k)
            .is_some_and(|(id, _, _)| judge.is_some_and(|j| j.undoes(id, (&from, &to))))
        {
            continue;
        }
        let s = scenes.get_or_insert_with(|| crate::board_moves::scenes_of_room(room));
        let cells = crate::board_sight::key_of(k)
            .map_or(1.0, |(id, _, _)| crate::board_moves::cells_in(room, id));
        if let Some(l) = verso_core::board_teleport::landing_after(s, &from, &to, cells)
            // Its teleport cannot happen (a hidden point; a shown one was
            // refused by the check): the token stands on the point.
            && !judge.is_some_and(|j| j.paused(&l.scene))
            && !unseen(&l.scene)
            && let Some((id, _, _)) = crate::board_sight::key_of(k)
        {
            out.insert(id.to_owned(), l.rect);
        }
    }
    out
}

/// The scene a refused edit's move onto a shown teleport point would have
/// landed in, paused (ADR 0121 Status 15, decided 2026-11-18): what the
/// window is told after `board_move::PAUSED_THERE`. Read as [`landed`]
/// reads the moves; the first such.
pub(super) fn paused_there(
    judge: Option<&Judge>,
    ops: &[crate::board_sight::Op],
    room: &Entries,
) -> Option<String> {
    let judge = judge?;
    let s = crate::board_moves::scenes_of_room(room);
    ops.iter().find_map(|op| {
        let crate::board_sight::Op::Put(k, json) = op else {
            return None;
        };
        let (_, from, to) = token_move(room, k, json)?;
        let (id, _, _) = crate::board_sight::key_of(k)?;
        let cells = crate::board_moves::cells_in(room, id);
        verso_core::board_teleport::landing_after(&s, &from, &to, cells)
            .filter(|l| l.shown && judge.paused(&l.scene))
            .map(|l| l.scene)
    })
}

/// A board number as JSON: a whole one stays one.
fn number(x: f64) -> serde_json::Value {
    if x.fract() == 0.0 && x.abs() < 9.0e15 {
        serde_json::Value::from(x as i64)
    } else {
        serde_json::Value::from(x)
    }
}

/// The puts as the room takes them once its teleports are made (ADR 0121
/// T14): a token `landed` names is put at the far end, at its size there
/// (`x`, `y`, `width`, `height`: nothing else of it), as a new entry, a
/// version above both hers and the room's (`id\nversion\nnonce`, as
/// `collab_players_read::outrank`), so the room's winner is the far end and
/// her shadow is told it through `sync` — her window gets the token in the
/// other scene, and never sees the far end before the move is taken. The
/// room's own write is never judged again: an arrival on a point never
/// fires.
pub(super) fn teleported(
    puts: Vec<(String, String)>,
    room: &Entries,
    landed: &Landed,
) -> Vec<(String, String)> {
    if landed.is_empty() {
        return puts;
    }
    puts.into_iter()
        .map(|(k, json)| {
            let Some((id, v, n)) = crate::collab_board::parse_key(&k) else {
                return (k, json);
            };
            let Some(at) = landed.get(id) else {
                return (k, json);
            };
            let Ok(serde_json::Value::Object(mut e)) =
                serde_json::from_str::<serde_json::Value>(&json)
            else {
                return (k, json);
            };
            let top = room
                .keys()
                .filter_map(|rk| crate::collab_board::parse_key(rk))
                .filter(|(i, _, _)| *i == id)
                .map(|(_, rv, _)| rv)
                .max()
                .unwrap_or(0);
            let version = v.max(top) + 1;
            e.insert("x".to_owned(), number(at[0]));
            e.insert("y".to_owned(), number(at[1]));
            e.insert("width".to_owned(), number(at[2] - at[0]));
            e.insert("height".to_owned(), number(at[3] - at[1]));
            e.insert("version".to_owned(), serde_json::Value::from(version));
            (
                format!("{id}\n{version}\n{n}"),
                serde_json::Value::Object(e).to_string(),
            )
        })
        .collect()
}

/// The facts of a player's edit the room keeps: an undo's (`board_undo`)
/// is read for the judging and never reaches the room.
pub(super) fn room_facts(facts: &[(String, Any)]) -> Vec<(String, Any)> {
    facts
        .iter()
        .filter(|(k, _)| !k.starts_with(crate::board_undo::FACT))
        .cloned()
        .collect()
}
