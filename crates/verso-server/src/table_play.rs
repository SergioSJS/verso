// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Playing at a table (ADR 0110 phase 2, roadmap V.43): the commands of the
//! table folder's home page and of its game master.
//!
//! - `table_dashboard` (item 8): the sessions, the game master's line about
//!   the next one, the notes released to the asker newest first, the
//!   players' sheets and the group's notes — each cut by the server for the
//!   asker: a player is told only what it sees (`campaign_serve::is_hidden`,
//!   the one question of ADR 0113);
//! - `table_next_set`, `table_session_open`, `table_session_close` (item 10,
//!   S2 `[PROPOSED]`): the game master's;
//! - `table_show` (item 9): a file pushed to the windows of the players who
//!   see it, and to no one else;
//! - `table_lens` (item 13): a view-only page of the table as one player
//!   sees it (`lens.rs`);
//! - `table_pins`, `table_pin_reveal` (item 14, R2): a secret pin revealed
//!   to chosen players, kept on the server beside the notes' access; the
//!   whole table's reveal is the board's own flag (R1).
//!
//! The game master is the folder's owner on the folder itself, with a
//! credential that writes, not a phone: the rules' `ManageTable` (ADR 0113
//! section B), as for every command of `campaign_cmds.rs`.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{
    ContractError, TableDashboard, TableNews, TablePin, TablePinAudience, TablePins, TableRecap,
    TableSession, TableSheet, TableShowResult,
};
use verso_service::lock;

use crate::access::{Action, Door, Kind, Level};
use crate::auth::Who;
use crate::campaign::{self, Veil};
use crate::rpc::{arg, blocking, to_value};
use crate::scope::Scope;
use crate::state::Server;

/// The commands.
pub const COMMANDS: [&str; 8] = [
    "table_dashboard",
    "table_next_set",
    "table_session_open",
    "table_session_close",
    "table_show",
    "table_lens",
    "table_pins",
    "table_pin_reveal",
];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// The longest line about the next session, in characters.
pub const NEXT_MOST: usize = 200;
/// The most *Novidades* a dashboard lists.
const NEWS_SHOWN: usize = 30;
/// The most entries a recap carries.
const RECAP_MOST: i64 = 500;

pub(crate) fn refused(message: &str) -> ContractError {
    verso_service::refused(message)
}

pub(crate) fn failed(e: impl std::fmt::Display) -> ContractError {
    verso_service::failed(e.to_string())
}

/// Where a command is asked from: the window's folder, its table, and who.
pub(crate) struct At {
    pub(crate) folder: String,
    pub(crate) key: String,
    /// The table's root in the folder, as the server keeps it.
    pub(crate) root: String,
    /// The window's share, when it opened one: paths are written from its
    /// root, and its table is `""`.
    pub(crate) scope: Option<Scope>,
    /// The game master: the owner, on the folder itself, writing.
    pub(crate) master: bool,
    /// Runs the table's play (`Action::Run`): the game master, or a
    /// co-game-master the game master marked at this table (ADR 0121 item
    /// 22, T9c), writing. The rules say it, never a role.
    pub(crate) runs: bool,
    /// Pauses a scene (`Action::Pause`, ADR 0121 item 20, T10): the game
    /// master alone, a co-game-master refused.
    pub(crate) pauses: bool,
    /// Uploads a fogged map's tiles (`Action::FogTiles`, ADR 0121 item 9,
    /// T11b): the game master alone, never from a phone.
    pub(crate) fog_tiles: bool,
    pub(crate) account: String,
    pub(crate) name: String,
    pub(crate) veil: Arc<Veil>,
}

impl At {
    /// `full`, a path of the folder, as this window names it; `None` when it
    /// lies outside the window's share.
    pub(crate) fn rel(&self, full: &str) -> Option<String> {
        match &self.scope {
            Some(s) => s.to_rel(full),
            None => Some(full.to_owned()),
        }
    }

    /// A path the window named, as a path of the folder.
    pub(crate) fn full(&self, given: &str) -> Result<String, ContractError> {
        if crate::scope::checked(given).is_err() || given.split('/').any(|p| p.starts_with('.')) {
            return Err(refused("not a path of this folder"));
        }
        match &self.scope {
            Some(s) => s.to_full(given),
            None => Ok(given.to_owned()),
        }
    }

    /// The table as the window names it.
    pub(crate) fn table_name(&self) -> String {
        if self.scope.is_some() {
            String::new()
        } else {
            self.root.clone()
        }
    }

    /// Whether the asker sees `full`: the game master always; a player as
    /// the server answers it on every door.
    pub(crate) fn sees(&self, server: &Server, full: &str) -> bool {
        self.master
            || self.runs
            || !crate::campaign_serve::is_hidden(server, &self.key, Some(&self.account), full)
    }

    pub(crate) fn master_only(&self) -> Result<(), ContractError> {
        if self.master {
            Ok(())
        } else {
            Err(refused("only the folder's owner runs its table"))
        }
    }

    /// What the game master and a co-game-master do at the table's play:
    /// the doors, the initiative (ADR 0121 item 22, T9c).
    pub(crate) fn run_only(&self) -> Result<(), ContractError> {
        if self.runs {
            Ok(())
        } else {
            Err(refused(
                "only the game master or a co-game-master runs the table's play",
            ))
        }
    }
}

/// The window's place at its table `named` (none: the folder's default; on
/// a share, the share's own table, `""`).
pub(crate) fn at(
    server: &Server,
    who: &Who,
    client: &str,
    named: Option<&str>,
) -> Result<At, ContractError> {
    let door = Door::of(server, who, client)?;
    let key = server
        .service
        .folder_of(client)
        .ok_or_else(verso_service::no_folder)?;
    let veil = door
        .veil
        .clone()
        .ok_or_else(|| refused("not inside a table"))?;
    if veil.is_unreadable() {
        return Err(failed("the table's state cannot be read now"));
    }
    let master = door.may(Action::ManageTable, "", Kind::Folder).allowed();
    if !master && !door.veiled() {
        return Err(refused("not a player of this table"));
    }
    let scope = door.scope.clone();
    let root = match &scope {
        Some(s) => {
            if named.is_some_and(|n| !n.is_empty()) {
                return Err(refused("a share reaches its own table only"));
            }
            crate::table::table_named(server, &door.folder, Some(&s.root))
                .map_err(|_| refused("a share has no table"))?
        }
        None => crate::table::table_named(server, &door.folder, named)?,
    };
    if !veil.tables.iter().any(|t| t.root == root) {
        return Err(refused("no such table"));
    }
    // A player of a closed table is not at it (MC.1 = A).
    if !master && campaign::closed_for(server, &door.folder, &root, true) {
        return Err(campaign::closed_error());
    }
    let runs = door.may(Action::Run, &root, Kind::Table).allowed();
    let pauses = door.may(Action::Pause, &root, Kind::Table).allowed();
    let fog_tiles = door.may(Action::FogTiles, &root, Kind::Table).allowed();
    Ok(At {
        folder: door.folder,
        key,
        root,
        scope,
        master,
        runs,
        pauses,
        fog_tiles,
        account: who.account.id.clone(),
        name: who.account.name.clone(),
        veil,
    })
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    // The pins name their board, and the board its table.
    if matches!(cmd, "table_pins" | "table_pin_reveal") {
        return crate::table_pins::command(server, who, client, cmd, &args).await;
    }
    let named: Option<String> = arg(&args, "table")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || at(&s, &w, &c, named.as_deref())).await?;
    match cmd {
        "table_dashboard" => dashboard(server, place).await,
        "table_next_set" => {
            place.master_only()?;
            let given: String = arg(&args, "text")?;
            let text = next_line(&given);
            let (s, f, r) = (Arc::clone(server), place.folder.clone(), place.root.clone());
            blocking(move || s.db.table_next_set(&f, &r, &text).map_err(failed)).await?;
            tell_table(server, &place);
            dashboard(server, place).await
        }
        "table_session_open" => {
            place.master_only()?;
            let given: String = arg(&args, "path")?;
            let session = session_open(server, &place, &given).await?;
            tell_table(server, &place);
            to_value(session)
        }
        "table_session_close" => {
            place.master_only()?;
            let recap = session_close(server, &place).await?;
            tell_table(server, &place);
            to_value(recap)
        }
        "table_show" => {
            place.master_only()?;
            let given: String = arg(&args, "path")?;
            show(server, &place, &given).await
        }
        "table_lens" => {
            place.master_only()?;
            let account: String = arg(&args, "account")?;
            crate::lens::make(server, &place, &account).await
        }
        _ => Err(refused("no such command")),
    }
}

/// The line as kept: one line, no control characters, at most
/// [`NEXT_MOST`] characters, trimmed.
#[must_use]
pub fn next_line(given: &str) -> String {
    let one: String = given
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    one.trim()
        .chars()
        .take(NEXT_MOST)
        .collect::<String>()
        .trim()
        .to_owned()
}

/// The windows at this table hear that its page changed (`table-play`):
/// a session opened or closed, the line about the next one. Nothing of a
/// note is in it.
fn tell_table(server: &Server, place: &At) {
    let ids: Vec<(String, bool)> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .filter(|(_, c)| {
            c.scope
                .as_ref()
                .is_none_or(|s| campaign::key(&s.root) == campaign::key(&place.root))
        })
        .map(|(id, c)| (id.clone(), c.scope.is_some()))
        .collect();
    for (id, on_share) in ids {
        let table = if on_share { "" } else { place.root.as_str() };
        server.push(
            &[id],
            &json!({ "event": "table-play", "payload": { "table": table } }),
        );
    }
}

/// The file names of the folder.
fn files(server: &Server, key: &str) -> Result<Vec<String>, ContractError> {
    server
        .service
        .with_key(key, |ws| Ok(crate::campaign_serve::all_files(ws)))
}

fn session_of(place: &At, server: &Server, s: &crate::db::PlaySession) -> TableSession {
    TableSession {
        n: u32::try_from(s.n).unwrap_or(u32::MAX),
        path: if place.sees(server, &s.path) {
            place.rel(&s.path)
        } else {
            None
        },
        opened: s.opened.clone(),
        closed: s.closed.clone(),
    }
}

async fn dashboard(server: &Arc<Server>, place: At) -> Result<Value, ContractError> {
    let s = Arc::clone(server);
    blocking(move || {
        let table = place
            .veil
            .tables
            .iter()
            .find(|t| t.root == place.root)
            .ok_or_else(|| refused("no such table"))?;
        let last =
            s.db.session_last(&place.folder, &place.root)
                .map_err(failed)?;
        let next =
            s.db.table_next(&place.folder, &place.root)
                .map_err(failed)?;
        let all: BTreeSet<String> = files(&s, &place.key)?.into_iter().collect();
        // Inside this table and not a deeper one: the notes of this page.
        let here = |p: &str| {
            all.contains(p)
                && place
                    .veil
                    .table(p)
                    .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root))
        };
        let news_rows =
            s.db.news_of(
                &place.folder,
                (!place.master && !place.runs).then_some(place.account.as_str()),
            )
            .map_err(failed)?;
        let mut news = Vec::new();
        for (path, at) in news_rows {
            if news.len() >= NEWS_SHOWN {
                break;
            }
            if !here(&path) || !place.sees(&s, &path) {
                continue;
            }
            if let Some(rel) = place.rel(&path) {
                news.push(TableNews { path: rel, at });
            }
        }
        let players: BTreeMap<String, String> =
            crate::campaign_cmds::players_in(&s, &place.folder, &place.root)?
                .into_iter()
                .map(|p| (p.id, p.name))
                .collect();
        let (mut sheets, mut group) = (Vec::new(), Vec::new());
        for path in all.iter().filter(|p| campaign::note_like(p) && here(p)) {
            let set = place.veil.effective_set(path);
            let editors: Vec<&String> = players
                .keys()
                .filter(|a| set.of(a) == Level::Edit)
                .collect();
            let sheet = set.whole != Level::Edit && editors.len() == 1;
            let shared = set.whole == Level::Edit;
            if !(sheet || shared) || !place.sees(&s, path) {
                continue;
            }
            let Some(rel) = place.rel(path) else { continue };
            if shared {
                group.push(rel);
            } else if let Some(account) = editors.first() {
                sheets.push(TableSheet {
                    path: rel,
                    account: (*account).clone(),
                    name: players.get(*account).cloned().unwrap_or_default(),
                });
            }
        }
        to_value(TableDashboard {
            table: place.table_name(),
            viewer: if place.master { "owner" } else { "player" }.to_owned(),
            open: table.open,
            in_session: last.as_ref().is_some_and(|l| l.closed.is_none()),
            last: last.as_ref().map(|l| session_of(&place, &s, l)),
            next,
            news,
            sheets,
            group,
            now: crate::table_where::playing(&s, &place, &here),
        })
    })
    .await
}

/// Open a session: its note, made by the window, at `given`, a note of this
/// table.
async fn session_open(
    server: &Arc<Server>,
    place: &At,
    given: &str,
) -> Result<TableSession, ContractError> {
    let full = place.full(given)?;
    if !campaign::note_like(&full) || !full.to_ascii_lowercase().ends_with(".md") {
        return Err(refused("a session's note is a note"));
    }
    let (s, f, r, k) = (
        Arc::clone(server),
        place.folder.clone(),
        place.root.clone(),
        place.key.clone(),
    );
    let veil = Arc::clone(&place.veil);
    let (account, name) = (place.account.clone(), place.name.clone());
    let made = blocking(move || {
        let in_here = veil
            .table(&full)
            .is_some_and(|t| campaign::key(&t.root) == campaign::key(&r));
        if !in_here || !files(&s, &k)?.contains(&full) {
            return Err(refused("not a note of this table"));
        }
        let first =
            s.db.table_after(&f, &r, None, 1)
                .map_err(failed)?
                .0
                .first()
                .map_or(0, |row| row.id);
        let session =
            s.db.session_open(&f, &r, &full, first)
                .map_err(failed)?
                .ok_or_else(|| refused("a session is open"))?;
        crate::table::mark(&s, (&f, &r), (&account, &name), ("session", session.n))?;
        Ok(session)
    })
    .await?;
    Ok(session_of(place, server, &made))
}

/// Close the open session: its entries, as the game master sees them.
async fn session_close(server: &Arc<Server>, place: &At) -> Result<TableRecap, ContractError> {
    let (s, f, r) = (Arc::clone(server), place.folder.clone(), place.root.clone());
    let (account, name) = (place.account.clone(), place.name.clone());
    let (closed, rows, more) = blocking(move || {
        let closed =
            s.db.session_close(&f, &r)
                .map_err(failed)?
                .ok_or_else(|| refused("no session is open"))?;
        let (rows, more) =
            s.db.table_after(&f, &r, Some(closed.first), RECAP_MOST)
                .map_err(failed)?;
        crate::table::mark(&s, (&f, &r), (&account, &name), ("session-end", closed.n))?;
        Ok((closed, rows, more))
    })
    .await?;
    let entries = rows
        .iter()
        .filter(|row| !matches!(row.kind.as_str(), "session" | "session-end"))
        .filter_map(|row| crate::table::as_master(row, &place.account))
        .collect();
    Ok(TableRecap {
        session: session_of(place, server, &closed),
        entries,
        more,
    })
}

/// Show the file at `given` to the players who see it (item 9): each of
/// their windows on the folder hears `table-shown`, written as it names
/// paths; nobody else hears anything. A note no player sees is shown to
/// no one (M2: the window releases it first, after asking).
async fn show(server: &Arc<Server>, place: &At, given: &str) -> Result<Value, ContractError> {
    let full = place.full(given)?;
    let in_here = place
        .veil
        .table(&full)
        .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root));
    if !in_here {
        return Err(refused("not a file of this table"));
    }
    let (s, k, p) = (Arc::clone(server), place.key.clone(), full.clone());
    let exists = blocking(move || Ok(files(&s, &k)?.contains(&p))).await?;
    if !exists {
        return Err(refused("not a file of this table"));
    }
    let windows: Vec<String> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .filter(|(_, c)| c.account != place.account)
        .map(|(id, _)| id.clone())
        .collect();
    // Only players: a game master (an owner or a co-owner) sees the file
    // in the folder already.
    let (players, _) = crate::readers::split(server, &windows);
    let (s, f, r, k) = (
        Arc::clone(server),
        place.folder.clone(),
        place.root.clone(),
        place.key.clone(),
    );
    let by = place.name.clone();
    let people = blocking(move || {
        let mut people = BTreeSet::new();
        for id in players {
            let Some((account, scope)) = lock(&s.clients)
                .get(&id)
                .map(|c| (c.account.clone(), c.scope.clone()))
            else {
                continue;
            };
            if campaign::closed_for(&s, &f, &r, true)
                || crate::campaign_serve::is_hidden(&s, &k, Some(&account), &full)
            {
                continue;
            }
            let (path, table) = match &scope {
                Some(sc) => match sc.to_rel(&full) {
                    Some(rel) if campaign::key(&sc.root) == campaign::key(&r) => {
                        (rel, String::new())
                    }
                    // A share whose root is not this table: its window is
                    // at no table, and is shown nothing.
                    _ => continue,
                },
                None => (full.clone(), r.clone()),
            };
            s.push(
                &[id],
                &json!({ "event": "table-shown", "payload": {
                    "table": table, "path": path, "by": by,
                } }),
            );
            people.insert(account);
        }
        Ok(people.len())
    })
    .await?;
    to_value(TableShowResult {
        people: u32::try_from(people).unwrap_or(u32::MAX),
    })
}

/// The pins revealed to someone, by board, as the game master reads them.
pub(crate) fn audiences(rows: Vec<(String, String)>) -> Vec<TablePinAudience> {
    let mut by: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (pin, account) in rows {
        by.entry(pin).or_default().push(account);
    }
    by.into_iter()
        .map(|(pin, accounts)| TablePinAudience { pin, accounts })
        .collect()
}

/// An empty answer of the pins.
#[must_use]
pub fn no_pins() -> TablePins {
    TablePins {
        pins: Vec::<TablePin>::new(),
        audiences: Vec::new(),
    }
}
