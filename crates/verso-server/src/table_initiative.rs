// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The initiative list of a table (ADR 0121 item 12, step T6; Q9 and Q15):
//! an ordered list of characters, each with an "already acted" check, kept
//! in the server's database per table (`db/table_initiative.rs`). No
//! rounds, no turns, no delay, no roll, and a tick writes nothing to the
//! table's log.
//!
//! - `table_initiative`: the list as the asker is told it. The game master
//!   is told every entry. **A player is told only the entries the game
//!   master shows, in their order**, each as `(place, name, check)`: the
//!   place is the entry's place in the player's own list (never the game
//!   master's id), so no position, gap or count of the others is told. The
//!   name is the token's public face (T4's `canvas_token::face_value`, on a
//!   board the player sees), else the note's file name when the player sees
//!   the note; a shown entry whose note the player does not see and that
//!   has no public name stays hidden. A hidden entry's check is not told.
//!   Entries that share a name are numbered as the board numbers its tokens
//!   ("Goblin 1", "Goblin 3"), **one number for everyone** (ADR 0121 Q12,
//!   decided 2026-12-06): a token's number on its board
//!   (`verso_core::token_number`: the one stored on it, `verso.token.number`,
//!   else the one the game master's window derives over every token of its
//!   name, a hidden one too), so his board, every window, a reload, a
//!   player's board and this list agree, and a hidden goblin leaves a gap.
//!   A player is told it with the name she is told when she sees the note or
//!   the name is the note's (never with a face that hides another name). An
//!   entry with no such number (a note with no token, a token alone of its
//!   name) is numbered per viewer in the board's order, past the numbers
//!   its peers hold (`numbered`): for the game master past every number
//!   its board's tokens of that name hold too.
//! - `table_initiative_edit`: add, show/hide, tick, move, remove, clear —
//!   the game master's, the folder's owner (`ManageTable`).
//!
//! The tracker follows the fog (ADR 0121 T11a): a shown entry whose token
//! lies under the fog of its scene for a player — but her own — is not in
//! her list, as the board's file has the fog when the list is told.
//!
//! The event `table-initiative` carries only the table. A player is sent
//! it only when what that player is told changed, so a change to a hidden
//! entry does not ping anyone. A board written with a number newly stored
//! on a token of the list tells the game master's windows (`board_saved`).

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};
use verso_contract::{ContractError, InitiativeChange, InitiativeEntry, TableInitiative};
use verso_service::lock;

use crate::access::{Action, Kind, Level};
use crate::auth::Who;
use crate::campaign;
use crate::db::Initiative;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_initiative", "table_initiative_edit"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// A note's name: its file name without the extension.
fn stem(path: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or(path);
    match name.rsplit_once('.') {
        Some((s, ext)) if !s.is_empty() && ext.len() <= 6 => s.to_owned(),
        _ => name.to_owned(),
    }
}

/// The boards read so far in one answer, as parsed JSON.
struct Boards<'a> {
    server: &'a Server,
    key: &'a str,
    seen: HashMap<String, Option<Value>>,
    /// Each board's fogged scenes (ADR 0121 T11a), read once.
    fogs: HashMap<String, verso_core::board_fog::Fogs>,
    /// Each board's tokens' numbers (`token_number`), counted once.
    numbers: HashMap<String, HashMap<String, u32>>,
}

impl<'a> Boards<'a> {
    fn new(server: &'a Server, key: &'a str) -> Self {
        Self {
            server,
            key,
            seen: HashMap::new(),
            fogs: HashMap::new(),
            numbers: HashMap::new(),
        }
    }

    /// Whether the entry's token lies under the fog of a scene of its board
    /// for a player (ADR 0121 T11a: the tracker follows the fog, Q13's
    /// test), `own` saying whether its note is hers (never hidden from her).
    fn fogged(&mut self, row: &Initiative, own: bool) -> bool {
        if row.board.is_empty() || row.token.is_empty() || own {
            return false;
        }
        let Some(node) = self.node(&row.board, &row.token) else {
            return false;
        };
        let board = self.seen.get(&row.board).cloned().flatten();
        let fogs = self.fogs.entry(row.board.clone()).or_insert_with(|| {
            board
                .as_ref()
                .map(verso_core::board_fog::Fogs::of_canvas)
                .unwrap_or_default()
        });
        fogs.hides(&row.token, &node, false)
    }

    fn node(&mut self, board: &str, id: &str) -> Option<Value> {
        let text = self.seen.entry(board.to_owned()).or_insert_with(|| {
            let p = board.to_owned();
            self.server
                .service
                .with_key(self.key, move |ws| Ok(ws.read_text(&p)?.text))
                .ok()
                .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        });
        text.as_ref()?
            .get("nodes")?
            .as_array()?
            .iter()
            .find(|n| n["id"].as_str() == Some(id))
            .cloned()
    }

    /// Where the entry stands in the board's order (its token's place
    /// among the board's nodes), to number entries of one name as the
    /// board numbers its tokens: the board's tokens first, in its order,
    /// then the notes with no token, by when they were added.
    fn order(&mut self, row: &Initiative) -> (bool, String, usize, i64) {
        let at = if row.board.is_empty() || row.token.is_empty() {
            None
        } else {
            self.node(&row.board, &row.token);
            self.seen
                .get(&row.board)
                .and_then(Option::as_ref)
                .and_then(|b| b.get("nodes"))
                .and_then(Value::as_array)
                .and_then(|nodes| {
                    nodes
                        .iter()
                        .position(|n| n["id"].as_str() == Some(row.token.as_str()))
                })
        };
        (
            at.is_none(),
            row.board.clone(),
            at.unwrap_or(usize::MAX),
            row.id,
        )
    }

    /// The numbers of the tokens of `board` (`token_number`), counted once.
    fn board_numbers(&mut self, board: &str) -> &HashMap<String, u32> {
        if !self.numbers.contains_key(board) {
            self.node(board, "");
            let nodes = self
                .seen
                .get(board)
                .and_then(Option::as_ref)
                .and_then(|b| b.get("nodes"))
                .and_then(Value::as_array);
            let n = verso_core::token_number::numbers(nodes.into_iter().flatten());
            self.numbers.insert(board.to_owned(), n);
        }
        self.numbers.entry(board.to_owned()).or_default()
    }

    /// The entry's token's number on its board, as everyone at the table
    /// reads it (`token_number`), `None` when it has none: no token, or one
    /// alone of its name.
    fn number(&mut self, row: &Initiative) -> Option<u32> {
        if row.board.is_empty() || row.token.is_empty() {
            return None;
        }
        self.board_numbers(&row.board).get(&row.token).copied()
    }

    /// The numbers the tokens of the entry's board whose note is named as
    /// the entry's (case aside) hold: stored on them, or counted.
    fn named_on_board(&mut self, row: &Initiative) -> BTreeSet<u32> {
        if row.board.is_empty() {
            return BTreeSet::new();
        }
        self.node(&row.board, &row.token);
        let key = stem(&row.path).trim().to_lowercase();
        let counted = self.board_numbers(&row.board).clone();
        let mut taken = BTreeSet::new();
        let nodes = self
            .seen
            .get(&row.board)
            .and_then(Option::as_ref)
            .and_then(|b| b.get("nodes"))
            .and_then(Value::as_array);
        for n in nodes.into_iter().flatten() {
            let named = n["file"]
                .as_str()
                .is_some_and(|f| stem(f).trim().to_lowercase() == key);
            if named && verso_core::canvas_token::is_token_value(n) {
                taken.extend(verso_core::token_number::stored(n));
                taken.extend(n["id"].as_str().and_then(|id| counted.get(id)));
            }
        }
        taken
    }

    /// The name of the token's public face (T4), `None` when it has none.
    fn face_name(&mut self, row: &Initiative) -> Option<String> {
        if row.board.is_empty() || row.token.is_empty() {
            return None;
        }
        let node = self.node(&row.board, &row.token)?;
        let face = verso_core::canvas_token::face_value(&node)?;
        face.get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .map(str::to_owned)
    }
}

/// What the player `account` is told of the entry, `None` when the player
/// is told nothing of it: the token's public face on a board the player
/// sees, else the note's file name when the player sees the note; nothing
/// for a token under the fog (ADR 0121 T11a), unless it is hers. With it,
/// whether she is told its token's number (`token_number`): when she sees
/// the note, or the name she is told is the note's — never with a face
/// that stands for a name she is not told. One rule for the player's list
/// and for the game master's `seen_as`.
fn told_name(
    server: &Server,
    (key, account): (&str, &str),
    view: Option<&crate::campaign::Veil>,
    boards: &mut Boards,
    r: &Initiative,
) -> Option<(String, bool)> {
    let hidden = |p: &str| crate::campaign_serve::is_hidden(server, key, Some(account), p);
    let own = view.is_some_and(|v| v.moves_token(&r.path));
    if boards.fogged(r, own) {
        return None;
    }
    let face = if !r.board.is_empty() && !hidden(&r.board) {
        boards.face_name(r)
    } else {
        None
    };
    let sees_note = !hidden(&r.path);
    let name = face.or_else(|| sees_note.then(|| stem(&r.path)))?;
    let numbered = sees_note || names_note(&name, r);
    Some((name, numbered))
}

/// Whether `name` is the entry's note's name (case aside): the name its
/// token's number counts.
fn names_note(name: &str, r: &Initiative) -> bool {
    verso_core::token_number::fold(name) == verso_core::token_number::fold(&stem(&r.path))
}

/// The names numbered where several share one ("Goblin 1", "Goblin 3", as
/// the board numbers its tokens; case aside), in the board's order
/// (`order`), never the list's, so moving an entry renumbers nobody: an
/// entry with a number of its own (`fixed`: its token's on its board)
/// reads it, even alone; one with none, among two or more that `counted(i,
/// j)` names (and itself), takes in the board's order the numbers its
/// peers and `taken` (its board's tokens of that name) do not hold — with
/// none fixed or taken, the board's order alone.
fn numbered<K: Ord>(
    names: &[Option<String>],
    order: &[K],
    fixed: &[Option<u32>],
    taken: &[BTreeSet<u32>],
    counted: &dyn Fn(usize, usize) -> bool,
) -> Vec<Option<String>> {
    let folded: Vec<Option<String>> = names
        .iter()
        .map(|n| n.as_ref().map(|n| n.trim().to_lowercase()))
        .collect();
    names
        .iter()
        .enumerate()
        .map(|(i, name)| {
            let name = name.as_ref()?;
            let key = folded[i].as_ref()?;
            if let Some(k) = fixed.get(i).copied().flatten() {
                return Some(format!("{} {k}", name.trim()));
            }
            let peers: Vec<usize> = (0..names.len())
                .filter(|&j| j == i || (folded[j].as_ref() == Some(key) && counted(i, j)))
                .collect();
            if peers.len() < 2 {
                return Some(name.trim().to_owned());
            }
            let held: BTreeSet<u32> = peers
                .iter()
                .filter_map(|&j| fixed.get(j).copied().flatten())
                .chain(taken.get(i).into_iter().flatten().copied())
                .collect();
            let rank = peers
                .iter()
                .filter(|&&j| fixed.get(j).copied().flatten().is_none() && order[j] < order[i])
                .count();
            let k = (1..=u32::MAX).filter(|k| !held.contains(k)).nth(rank)?;
            Some(format!("{} {k}", name.trim()))
        })
        .collect()
}

/// The list as the game master is told it. `seen_as` is what a player
/// would be told of the entry, whatever `shown` says: the name of the
/// first player of the table (by account id) who is told one, `None` when
/// none is. A co-game-master is no player here (she runs the table). With
/// no player seated yet there is none to ask, and it is the token's face.
fn master_view(server: &Server, place: &At, rows: &[Initiative]) -> Vec<InitiativeEntry> {
    let mut boards = Boards::new(server, &place.key);
    let veil = crate::campaign::veil_for_key(server, &place.key);
    let mut accounts: Vec<String> =
        crate::campaign_cmds::players_in(server, &place.folder, &place.root)
            .map(|ps| ps.into_iter().map(|p| p.id).collect())
            .unwrap_or_default();
    accounts.sort();
    let order: Vec<_> = rows.iter().map(|r| boards.order(r)).collect();
    let mut seen_numbered: Vec<bool> = Vec::with_capacity(rows.len());
    let entries: Vec<InitiativeEntry> = rows
        .iter()
        .map(|r| {
            let seen_as = if accounts.is_empty() {
                boards.face_name(r).map(|f| {
                    let n = names_note(&f, r);
                    (f, n)
                })
            } else {
                accounts.iter().find_map(|a| {
                    let view = veil.as_ref().map(|v| v.view(a));
                    if view.as_ref().is_some_and(|v| v.runs(&r.path)) {
                        return None;
                    }
                    told_name(server, (&place.key, a), view.as_deref(), &mut boards, r)
                })
            };
            seen_numbered.push(seen_as.as_ref().is_some_and(|s| s.1));
            InitiativeEntry {
                id: u32::try_from(r.id).unwrap_or(u32::MAX),
                name: stem(&r.path),
                acted: r.acted,
                shown: r.shown,
                note: place.rel(&r.path),
                seen_as: seen_as.map(|s| s.0),
            }
        })
        .collect();
    // Numbered over the whole list by each token's number on its board;
    // `seen_as` as a player would be told it: the same number where she is
    // told it, the others over the shown entries, and the entry itself
    // were it shown.
    let (number, taken): (Vec<Option<u32>>, Vec<BTreeSet<u32>>) = rows
        .iter()
        .map(|r| (boards.number(r), boards.named_on_board(r)))
        .unzip();
    let names: Vec<Option<String>> = entries.iter().map(|e| Some(e.name.clone())).collect();
    let names = numbered(&names, &order, &number, &taken, &|_, _| true);
    let seen: Vec<Option<String>> = entries.iter().map(|e| e.seen_as.clone()).collect();
    let told: Vec<Option<u32>> = number
        .iter()
        .zip(&seen_numbered)
        .map(|(n, ok)| n.filter(|_| *ok))
        .collect();
    let seen = numbered(&seen, &order, &told, &[], &|_, j| rows[j].shown);
    entries
        .into_iter()
        .zip(names.into_iter().zip(seen))
        .map(|(mut e, (name, seen_as))| {
            e.name = name.unwrap_or(e.name);
            e.seen_as = seen_as;
            e
        })
        .collect()
}

/// The list as the player `account` is told it: only the shown entries, in
/// their order, with only what that player may see; a token's number its
/// board's where she is told it, the others numbered over what she is told.
fn player_view(
    server: &Server,
    (key, account): (&str, &str),
    rows: &[Initiative],
) -> Vec<InitiativeEntry> {
    let view = crate::campaign::veil_for_key(server, key).map(|v| v.view(account));
    let mut boards = Boards::new(server, key);
    let mut told = Vec::new();
    for r in rows.iter().filter(|r| r.shown) {
        // A token under the fog is not in her list (ADR 0121 T11a), unless
        // it is hers.
        let Some((name, numbered_too)) =
            told_name(server, (key, account), view.as_deref(), &mut boards, r)
        else {
            continue;
        };
        let number = boards.number(r).filter(|_| numbered_too);
        told.push((boards.order(r), name, r.acted, number));
    }
    let order: Vec<_> = told.iter().map(|t| t.0.clone()).collect();
    let names: Vec<Option<String>> = told.iter().map(|t| Some(t.1.clone())).collect();
    let fixed: Vec<Option<u32>> = told.iter().map(|t| t.3).collect();
    let names = numbered(&names, &order, &fixed, &[], &|_, _| true);
    told.into_iter()
        .zip(names)
        .enumerate()
        .map(|(n, ((_, name, acted, _), told_as))| InitiativeEntry {
            id: u32::try_from(n + 1).unwrap_or(u32::MAX),
            name: told_as.unwrap_or(name),
            acted,
            shown: true,
            note: None,
            seen_as: None,
        })
        .collect()
}

fn answer(server: &Server, place: &At) -> Result<Value, ContractError> {
    let rows = server
        .db
        .initiative_of(&place.folder, &place.root)
        .map_err(failed)?;
    let entries = if place.runs {
        master_view(server, place, &rows)
    } else {
        player_view(server, (&place.key, &place.account), &rows)
    };
    to_value(TableInitiative {
        table: place.table_name(),
        viewer: if place.runs { "owner" } else { "player" }.to_owned(),
        entries,
    })
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    let named: Option<String> = arg(&args, "table")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    let s = Arc::clone(server);
    match cmd {
        "table_initiative" => blocking(move || answer(&s, &place)).await,
        "table_initiative_edit" => {
            place.run_only()?;
            let change: InitiativeChange = arg(&args, "change")?;
            blocking(move || {
                let before = views(&s, &place);
                edit(&s, &place, change)?;
                tell(&s, &place, &before);
                answer(&s, &place)
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// Where a character's token and note are: `(note, board, token)`, each a
/// path of the folder, checked against the table.
fn resolved(
    server: &Server,
    place: &At,
    (note, board, token): (Option<String>, Option<String>, Option<String>),
) -> Result<(String, String, String), ContractError> {
    let here = |p: &str| {
        place
            .veil
            .table(p)
            .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root))
    };
    let files: Vec<String> = server
        .service
        .with_key(&place.key, |ws| Ok(crate::campaign_serve::all_files(ws)))?;
    let note_ok = |p: &str| campaign::note_like(p) && here(p) && files.iter().any(|f| f == p);
    match (board, token) {
        (Some(board), Some(token)) if !token.is_empty() => {
            let full = place.full(&board)?;
            if !crate::readers::is_board(&full) || !here(&full) || !files.contains(&full) {
                return Err(refused("not a board of this table"));
            }
            let mut boards = Boards::new(server, &place.key);
            let node = boards
                .node(&full, &token)
                .filter(verso_core::canvas_token::is_token_value)
                .ok_or_else(|| refused("not a token of that board"))?;
            let file = node["file"]
                .as_str()
                .filter(|f| crate::scope::checked(f).is_ok())
                .ok_or_else(|| refused("that token has no note"))?
                .to_owned();
            if !note_ok(&file) {
                return Err(refused("not a note of this table"));
            }
            Ok((file, full, token))
        }
        _ => {
            let given = note.ok_or_else(|| refused("name a note or a token"))?;
            let full = place.full(&given)?;
            if !note_ok(&full) {
                return Err(refused("not a note of this table"));
            }
            Ok((full, String::new(), String::new()))
        }
    }
}

/// Whether the note is one player's own character (a sheet: edited by
/// exactly one player and not by the whole table): shown by default (Q15).
fn own_character(server: &Server, place: &At, path: &str) -> bool {
    let set = place.veil.effective_set(path);
    if set.whole == Level::Edit {
        return false;
    }
    crate::campaign_cmds::players_in(server, &place.folder, &place.root)
        .map(|players| {
            players
                .iter()
                .filter(|p| set.of(&p.id) == Level::Edit)
                .count()
                == 1
        })
        .unwrap_or(false)
}

/// Why one was not added, as the window reads it (`initiativeStrings.ts`).
const ALREADY: &str = "already on the list";
const FULL: &str = "the list is full";

fn edit(server: &Server, place: &At, change: InitiativeChange) -> Result<(), ContractError> {
    let (f, r) = (place.folder.as_str(), place.root.as_str());
    let missing = || refused("no such entry");
    let ok = |found: bool| if found { Ok(()) } else { Err(missing()) };
    match change {
        InitiativeChange::Add { note, board, token } => {
            let (path, board, token) = resolved(server, place, (note, board, token))?;
            let shown = own_character(server, place, &path);
            let added = server
                .db
                .initiative_add(f, r, (&path, &board, &token), shown)
                .map_err(failed)?;
            if added.is_some() {
                return Ok(());
            }
            // Which of the two it was: what to do about each is another thing.
            let there = server
                .db
                .initiative_of(f, r)
                .map_err(failed)?
                .iter()
                .any(|e| e.path == path && e.board == board && e.token == token);
            Err(refused(if there { ALREADY } else { FULL }))
        }
        InitiativeChange::Show { id, shown } => ok(server
            .db
            .initiative_set(f, r, i64::from(id), Some(shown), None)
            .map_err(failed)?),
        InitiativeChange::Check { id, acted } => ok(server
            .db
            .initiative_set(f, r, i64::from(id), None, Some(acted))
            .map_err(failed)?),
        InitiativeChange::Move { id, to } => ok(server
            .db
            .initiative_move(f, r, i64::from(id), to as usize)
            .map_err(failed)?),
        InitiativeChange::Remove { id } => ok(server
            .db
            .initiative_remove(f, r, i64::from(id))
            .map_err(failed)?),
        InitiativeChange::Clear => server.db.initiative_clear(f, r).map_err(failed),
    }
}

/// The windows at this table: `(client id, account, on a share)`.
fn windows(server: &Server, place: &At) -> Vec<(String, String, bool)> {
    windows_at(server, &place.folder, &place.root)
}

/// The windows at the table at `root` of `folder`.
fn windows_at(server: &Server, folder: &str, root: &str) -> Vec<(String, String, bool)> {
    lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| f == folder))
        .filter(|(_, c)| {
            c.scope
                .as_ref()
                .is_none_or(|s| campaign::key(&s.root) == campaign::key(root))
        })
        .map(|(id, c)| (id.clone(), c.account.clone(), c.scope.is_some()))
        .collect()
}

/// The numbers of the tokens a table's list names on a board, as last
/// heard (`board_saved`), by `folder\nroot\nboard`.
type Heard = HashMap<String, Vec<(String, Option<u32>)>>;
static HEARD: Mutex<Option<Heard>> = Mutex::new(None);

/// A board of `key` written (its room's save): when the numbers stored on
/// the tokens a table's list names on it changed since last heard (the game
/// master's window stores a token's number as he adds an older token to
/// the list, a write that lands after the list answered), the windows that
/// run that table are told the list changed. A player's never: the ping
/// would tell her of a change she may not see (a hidden entry's token);
/// her list reads the board's numbers at its next change or reading. A
/// board no entry names costs one query.
pub fn board_saved(server: &Server, key: &str, board: &str) {
    let Some(folder) = campaign::folder_of_key(server, key) else {
        return;
    };
    let Ok(roots) = server.db.initiative_roots_naming(&folder, board) else {
        return;
    };
    if roots.is_empty() {
        return;
    }
    let mut boards = Boards::new(server, key);
    for root in roots {
        let Ok(rows) = server.db.initiative_of(&folder, &root) else {
            continue;
        };
        let now: Vec<(String, Option<u32>)> = rows
            .iter()
            .filter(|r| r.board == board)
            .map(|r| (r.token.clone(), boards.number(r)))
            .collect();
        let at = format!("{folder}\n{root}\n{board}");
        let changed = {
            let mut heard = lock(&HEARD);
            let heard = heard.get_or_insert_with(HashMap::new);
            if heard.get(&at) == Some(&now) {
                false
            } else {
                heard.insert(at, now);
                true
            }
        };
        if !changed {
            continue;
        }
        let table = root.as_str();
        for (id, _, on_share) in windows_at(server, &folder, &root) {
            if !crate::access::may_client_id(server, &id, Action::Run, &root, Kind::Table) {
                continue;
            }
            let named = if on_share { "" } else { table };
            server.push(
                &[id],
                &json!({ "event": "table-initiative", "payload": { "table": named } }),
            );
        }
    }
}

/// What each player account with a window at this table is told now.
fn views(server: &Server, place: &At) -> BTreeMap<String, Vec<InitiativeEntry>> {
    let Ok(rows) = server.db.initiative_of(&place.folder, &place.root) else {
        return BTreeMap::new();
    };
    windows(server, place)
        .into_iter()
        .map(|(_, account, _)| account)
        .map(|account| {
            let view = player_view(server, (&place.key, &account), &rows);
            (account, view)
        })
        .collect()
}

/// The windows hear that the list changed: the game master's windows
/// always, a player's only when what that player is told changed.
fn tell(server: &Server, place: &At, before: &BTreeMap<String, Vec<InitiativeEntry>>) {
    let after = views(server, place);
    let all = windows(server, place);
    let ids: Vec<String> = all.iter().map(|(id, _, _)| id.clone()).collect();
    let (players, _) = crate::readers::split(server, &ids);
    let closed = campaign::closed_for(server, &place.folder, &place.root, true);
    for (id, account, on_share) in all {
        // A co-game-master is told the list the game master is told: every
        // change of it, a hidden entry's too (T9c).
        let runs = crate::access::may_client_id(server, &id, Action::Run, &place.root, Kind::Table);
        if players.contains(&id) && !runs && (closed || before.get(&account) == after.get(&account))
        {
            continue;
        }
        let table = if on_share { "" } else { place.root.as_str() };
        server.push(
            &[id],
            &json!({ "event": "table-initiative", "payload": { "table": table } }),
        );
    }
}
