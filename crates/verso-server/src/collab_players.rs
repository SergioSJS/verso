// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board a player edits: a room by element (ADR 0113 section H, step S7).
//!
//! The board's room holds every element, a secret pin's and a hidden
//! file's card among them, and a game master's window joins it as ever. A
//! player who may edit the board joins a *shadow* of it instead — a
//! document of its own, one per account, made of what the account sees of
//! the room (`board_sight.rs`): a card of a file they do not see is a
//! locked marker with the same id, a secret pin is not there. The shadow
//! follows the room each time the room changes, and the room follows the
//! shadow, element by element:
//!
//! - what the player does reaches the room only as entries of the elements
//!   it judges theirs (`board_sight::check`): an edit that touches an id
//!   they do not see, a locked marker or a secret pin, makes one, or changes
//!   what another element is to them, is refused whole, and nothing of it
//!   reaches the room;
//! - what the room does reaches the player only as the same projection —
//!   the snapshot at the join and every update after it are one function;
//! - the file the room writes is made by a window of the room's: when the
//!   game master's is in it, theirs; when only players are, the file a
//!   player's window made of its shadow is laid over the file on disk
//!   (`board_sight::lay_over`), so that what the player does not see is the
//!   disk's, byte for byte.
//!
//! When what an element is to a player changes — a pin made secret, a token
//! shown, a file released or hidden — the shadow is told the difference, that
//! element alone (`collab_players_follow.rs`; the review of 2026-12-22). It
//! is closed, its windows joining anew, when the access itself goes.
//!
//! A window of a share at no table (ADR 0081 item 11, V.49) edits a board in
//! a shadow too, cut by the share alone (no veil): a card of a file beside
//! the share is locked, every other card re-rooted at the share; secret
//! pins are left out as for a player (they stay the file's). A table made
//! while it is open closes it: its windows are told why (`TABLE_MADE`) and
//! join again as players. A player's window never writes the
//! whole file of a board (`write_text`, `sync_put`), and is never asked to.
//!
//! A player of the table who only sees the board follows it live in a
//! *read-only* shadow (ADR 0121 item 6, Q8, step T2; amending ADR 0090's
//! revision of 2026-10-15, pick 2, and ADR 0113 H): the same projection, at
//! the join and on every change, the same presence cut — and every edit of
//! it refused (`update`, `canvas`). A share's window that only reads keeps
//! following the board by its file.

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{CollabJoin, CollabKind, ContractError};
use verso_service::lock;
use yrs::types::ToJson;
use yrs::{Any, Doc, Map, ReadTxn, StateVector, Transact};

use super::{Kind, Room, b64, event, refused, state};
use crate::board_sight::{self, Class, Entries, Op, Sight};
use crate::collab_board::{ELEMENTS, META};
use crate::scope::Scope;
use crate::share_board;
use crate::state::Server;

#[path = "collab_players_doors.rs"]
mod doors;
#[path = "collab_players_fog.rs"]
mod fog;
#[path = "collab_players_follow.rs"]
mod follow;
#[path = "collab_players_moves.rs"]
mod moves;
#[path = "collab_players_own.rs"]
mod own;
#[path = "collab_players_quiet.rs"]
mod quiet;
#[path = "collab_players_read.rs"]
mod read;
#[path = "collab_players_rewrite.rs"]
pub(crate) mod rewrite;
#[path = "collab_players_canvas.rs"]
mod shadow_canvas;
#[path = "collab_players_facts.rs"]
mod shadow_facts;
use crate::faces::{self, Told};
use crate::table_scene_seen::{Maps, maps_of, maps_shown};
use fog::{disk_classes, file_names_in};
pub(crate) use fog::{over_file, vision_entries};
pub(crate) use own::lay_on_file;
pub(super) use quiet::presence;
pub use read::READS_ONLY;
pub(crate) use read::face_file;
#[cfg(test)]
pub use read::held;
use read::{Versions, read_cards, reader_may, reader_rev, reader_view, renumber};
pub(super) use shadow_canvas::{canvas, whole_edits};
use shadow_facts::{saved_for, told_facts};
use std::time::Duration;
pub(super) use {moves::recover, own::own_file};

/// The board's own facts, as the shadow holds them.
type Meta = BTreeMap<String, Any>;

/// What a document holds, as maps.
type Held = (Entries, Meta);

/// One account's view of a board room.
pub struct Shadow {
    /// The account the shadow is of.
    account: String,
    /// The share the windows in it opened, when they opened one: the room
    /// holds the owner's paths, the shadow the share's (`share_board.rs`).
    scope: Option<Scope>,
    /// Whether the account is a player of the table, who sees the room
    /// through its veil; a window of a share at no table is cut by the
    /// share alone (V.49).
    veiled: bool,
    /// Whether the account only sees the board (ADR 0121 T2): it follows
    /// the room, and every edit from it is refused.
    read_only: bool,
    /// The versions a read-only shadow shows its elements at (`renumber`).
    versions: Versions,
    /// The language of the locked card's words.
    lang: String,
    doc: Doc,
    epoch: String,
    /// The windows of the account in the shadow.
    clients: HashSet<String>,
    /// The Yjs clients each account writes as, in the shadow.
    writers: crate::writers::Writers,
    /// What the shadow's document holds now.
    now: Held,
    /// What the room last told it, the room's projection: an element of the
    /// player's own is in `now` and in the room, so in `told` too.
    told: Held,
    /// What the window drew of the file when it seeded the shadow: judged by
    /// nobody, never the room's, only what a later echo is compared to. It
    /// goes with the shadow (a rejoin makes the shadow anew).
    seeded: Entries,
    /// What the account sees of the room, as of the last change.
    sight: Sight,
    /// The scenes' maps the account is served, as of the last change: her
    /// windows are told when one comes or goes (`table_fog_tell::turned`).
    maps: Maps,
    /// The board's doors as of the last change: her windows are told when one
    /// she faces is another (`doors::tell`).
    doors: doors::Doors,
    /// The tokens' pictures the account was told by a name, and their files
    /// (`faces`).
    faces: Told,
    /// What each window was last sent of the others' presence.
    relayed: quiet::Relayed,
    /// What the account sees of the file the room was made from: ids the
    /// room may not hold yet.
    disk: Sight,
    /// The revision the account is told of the file: a hash of the file as
    /// it is shown them, never the file's own — that one moves when only
    /// what they do not see changes.
    rev: String,
}

/// A shadow as a room's change judges it, taken out of the room first.
struct Seen {
    at: String,
    account: String,
    scope: Option<Scope>,
    veiled: bool,
    read_only: bool,
    lang: String,
}

impl Seen {
    fn of(at: &str, sh: &Shadow) -> Self {
        Self {
            at: at.to_owned(),
            account: sh.account.clone(),
            scope: sh.scope.clone(),
            veiled: sh.veiled,
            read_only: sh.read_only,
            lang: sh.lang.clone(),
        }
    }
}

/// The shadows of a room, by account.
#[derive(Default)]
pub struct Shadows {
    by: HashMap<String, Shadow>,
    /// When the read-only shadows last followed the room (`read::Pace`).
    pace: read::Pace,
}

impl Shadows {
    pub fn is_empty(&self) -> bool {
        self.by.is_empty()
    }

    /// Whether `client` is in a shadow: it hears nothing of the room's own
    /// document.
    pub fn holds(&self, client: &str) -> bool {
        self.by.values().any(|s| s.clients.contains(client))
    }

    /// Whether `client` is in a read-only shadow: a player who only sees the
    /// board (ADR 0121 T2).
    pub fn reads_only(&self, client: &str) -> bool {
        self.by
            .values()
            .any(|s| s.read_only && s.clients.contains(client))
    }

    /// `client` left; a shadow no one is in goes.
    pub fn forget(&mut self, client: &str) {
        for s in self.by.values_mut() {
            s.clients.remove(client);
        }
        self.by.retain(|_, s| !s.clients.is_empty());
    }

    fn account_of(&self, client: &str) -> Option<String> {
        self.by
            .iter()
            .find(|(_, s)| s.clients.contains(client))
            .map(|(a, _)| a.clone())
    }
}

/// What a player is told of the files cards name, asked of the folder.
pub(crate) struct Locks<'a> {
    ws: RefCell<&'a mut verso_core::Workspace>,
    /// The table's veil of a player; none for a window of a share at no
    /// table, which is told every file of the share (V.49).
    veil: Option<&'a crate::campaign::Veil>,
    lang: String,
    /// A window of a share is told nothing of a file outside it: the card
    /// of one is locked, as one of a hidden file is.
    scope: Option<&'a Scope>,
    cache: RefCell<HashMap<String, Option<String>>>,
}

impl<'a> Locks<'a> {
    pub(crate) fn new(ws: &'a mut verso_core::Workspace, veil: &'a crate::campaign::Veil) -> Self {
        Self {
            ws: RefCell::new(ws),
            veil: Some(veil),
            lang: veil.lang.clone(),
            scope: None,
            cache: RefCell::new(HashMap::new()),
        }
    }

    /// The locks of a shadow: its account's veil when it has one, in its
    /// language.
    fn of(
        ws: &'a mut verso_core::Workspace,
        veil: Option<&'a crate::campaign::Veil>,
        lang: &str,
    ) -> Self {
        Self {
            ws: RefCell::new(ws),
            veil,
            lang: lang.to_owned(),
            scope: None,
            cache: RefCell::new(HashMap::new()),
        }
    }

    /// [`Locks::new`] for a window that opened `scope`, if it opened one.
    pub(crate) fn within(mut self, scope: Option<&'a Scope>) -> Self {
        self.scope = scope;
        self
    }

    fn outside(&self, file: &str) -> bool {
        self.scope.is_some_and(|s| s.to_rel(file).is_none())
    }

    /// The words of the locked card for `file`, when the account does not
    /// see it.
    pub(crate) fn text(&self, file: &str) -> Option<String> {
        if let Some(t) = self.cache.borrow().get(file) {
            return t.clone();
        }
        let mut ws = self.ws.borrow_mut();
        // One rule for the file a card names (`reached_exact`, ADR 0057):
        // one that is not there is the same to a player as one hidden from
        // them — a locked card, never an answer to "does it exist". So is
        // one outside the share the window opened.
        let reached = ws.reached_exact(file);
        let hidden = self.outside(file)
            || match self.veil {
                Some(veil) => reached
                    .as_ref()
                    .is_none_or(|r| crate::campaign_serve::is_hidden_in(&mut ws, veil, r)),
                // A share's window at no table: the file the card reaches
                // must be in the share too; one that is not there is said as
                // the share's window reads the file (`share_board`).
                None => reached.as_ref().is_some_and(|r| self.outside(r)),
            };
        // One text for every locked card, whatever the reason (hidden,
        // hidden with a secret name, not there): a card never says which.
        let told = hidden.then(|| crate::campaign_text::locked_card(&self.lang));
        self.cache
            .borrow_mut()
            .insert(file.to_owned(), told.clone());
        told
    }

    /// Whether the account sees `file`: it is there and not hidden from it.
    /// A file that is not there is not one they see — a card of one is no
    /// way to ask whether a hidden file exists.
    fn sees(&self, file: &str) -> bool {
        if self.outside(file) {
            return false;
        }
        let mut ws = self.ws.borrow_mut();
        match (ws.reached_exact(file), self.veil) {
            (Some(reached), Some(veil)) => {
                !crate::campaign_serve::is_hidden_in(&mut ws, veil, &reached)
            }
            (Some(reached), None) => !self.outside(&reached),
            (None, Some(_)) => false,
            (None, None) => true,
        }
    }
}

/// What `doc` holds: the entries, and the facts of the board. `None` when
/// it holds anything else.
fn read_doc(doc: &Doc) -> Option<Held> {
    let elements = doc.get_or_insert_map(ELEMENTS);
    let meta = doc.get_or_insert_map(META);
    let txn = doc.transact();
    let mut entries = Entries::new();
    for (k, v) in elements.iter(&txn) {
        match v.to_json(&txn) {
            Any::String(s) => entries.insert(k.to_owned(), s.to_string()),
            _ => return None,
        };
    }
    let mut facts = Meta::new();
    for (k, v) in meta.iter(&txn) {
        facts.insert(k.to_owned(), v.to_json(&txn));
    }
    Some((entries, facts))
}

/// The update that makes `doc` hold `puts` and lack `dels`, if any.
fn apply_ops(
    doc: &Doc,
    entries: (&[(String, String)], &[String]),
    facts: &[(String, Any)],
) -> Option<Vec<u8>> {
    if entries.0.is_empty() && entries.1.is_empty() && facts.is_empty() {
        return None;
    }
    let elements = doc.get_or_insert_map(ELEMENTS);
    let meta = doc.get_or_insert_map(META);
    let mut txn = doc.transact_mut();
    for k in entries.1 {
        elements.remove(&mut txn, k);
    }
    for (k, v) in entries.0 {
        elements.insert(&mut txn, k.as_str(), v.as_str());
    }
    for (k, v) in facts {
        meta.insert(&mut txn, k.as_str(), v.clone());
    }
    Some(txn.encode_update_v1())
}

/// An element's JSON as the projection serialises it.
fn normalized(json: &str) -> String {
    serde_json::from_str::<Value>(json).map_or_else(|_| json.to_owned(), |v| v.to_string())
}

/// The id an entry's key names.
fn key_id(key: &str) -> Option<&str> {
    crate::collab_board::parse_key(key).map(|(i, _, _)| i)
}

/// A copy of `doc`, to try an update on.
fn copy_of(doc: &Doc) -> Result<Doc, ContractError> {
    let copy = Doc::new();
    let bytes = super::caught(|| {
        doc.transact()
            .encode_state_as_update_v1(&StateVector::default())
    })?;
    let update = super::decode(&bytes)?;
    let applied = super::caught(|| copy.transact_mut().apply_update(update).is_ok())?;
    if !applied {
        return Err(refused(super::BROKEN));
    }
    Ok(copy)
}

/// The key a shadow is kept under: the account, and the share it opened if
/// it opened one — one account may be in the board through the whole folder
/// and through a share, and the two see the paths of the room differently —
/// and whether it only reads: a device of the account capped to reading (a
/// paired phone, ADR 0117) never shares the shadow of one that edits.
fn shadow_key(account: &str, scope: Option<&Scope>, read_only: bool) -> String {
    let mut at = match scope {
        Some(s) => format!("{account}\u{0}{}", s.share),
        None => account.to_owned(),
    };
    if read_only {
        at.push_str("\u{0}read");
    }
    at
}

/// The veil the shadow of `account` sees the room of folder `key` through:
/// the table's, for a player; none for a window of a share at no table
/// (V.49), cut by the share alone.
fn veil_for(
    server: &Server,
    key: &str,
    account: &str,
    veiled: bool,
) -> Result<Option<Arc<crate::campaign::Veil>>, ContractError> {
    let veil = crate::campaign::veil_for_key(server, key);
    match (veil, veiled) {
        (Some(v), true) => Ok(Some(v.view(account))),
        (None, true) => Err(refused("this board is not at a table")),
        (None, false) => Ok(None),
        // A table made since the share's shadow was: its account is a player
        // now, judged by the veil only once it joins again (fails closed).
        (Some(_), false) => Err(refused("this board is at a table now: open it again")),
    }
}

/// Who a shadow is made for: whether a player of the table, whether it only
/// sees the board (ADR 0121 T2), and the language of its locked cards.
pub(crate) struct Seat<'a> {
    pub(crate) veiled: bool,
    pub(crate) read_only: bool,
    pub(crate) lang: &'a str,
}

/// What the room holds of `sight`, the elements told as the share's window
/// knows them: the card of a file's path re-rooted at the share.
fn rooted_at(scope: Option<&Scope>, sight: &mut Sight) {
    let Some(scope) = scope else { return };
    sight.shown = std::mem::take(&mut sight.shown)
        .into_iter()
        .filter_map(|(k, v)| share_board::element_out(scope, &v).map(|v| (k, v)))
        .collect();
}

/// A shadow of `r` for `account`, made of what it sees now.
fn make(
    server: &Server,
    r: &Room,
    account: &str,
    scope: Option<&Scope>,
    seat: &Seat<'_>,
) -> Result<Shadow, ContractError> {
    // A shadow is a player's, or a share's window's: never the whole room's.
    if !seat.veiled && scope.is_none() {
        return Err(refused("this board is not at a table"));
    }
    // A read-only shadow is a table player's alone (ADR 0121 item 6): a
    // share's reader follows the board by its file, as before.
    if seat.read_only && !seat.veiled {
        return Err(refused(
            "you may only read this board: you see it as it is saved",
        ));
    }
    let veil = veil_for(server, &r.key, account, seat.veiled)?;
    let lang = seat.lang.to_owned();
    let Some((entries, facts)) = read_doc(&r.doc) else {
        return Err(refused(super::BROKEN));
    };
    let base = match facts.get("base") {
        Some(Any::String(s)) => s.to_string(),
        _ => String::new(),
    };
    let path = r.path.clone();
    let (file, told_files, plain_files, reads) = server.service.with_key(&r.key, |ws| {
        let file = ws.read_text(&path)?;
        // One who only reads is told what `read_text` tells them.
        let reads = match (seat.read_only, veil.as_deref()) {
            (true, Some(v)) => Some(reader_view(ws, v, (&path, &base, &file.text), &entries)),
            _ => None,
        };
        // What the account is told of each file a card names, asked of the
        // folder here, under its lock — the one thing that needs it. The
        // judging of the board itself (parsing, classing, shaping: CPU that
        // grows with the board) is done after, so that a read or a join of
        // another note is never held behind it.
        let mut names = BTreeSet::new();
        for json in entries.values() {
            file_names_in(json, &mut names);
        }
        file_names_in(&base, &mut names);
        if base != file.text {
            file_names_in(&file.text, &mut names);
        }
        let told: HashMap<String, Option<String>> = {
            let locks = Locks::of(ws, veil.as_deref(), &lang).within(scope);
            names
                .into_iter()
                .map(|n| {
                    let t = locks.text(&n);
                    (n, t)
                })
                .collect()
        };
        // The file's revision is that of the file as a window of the whole
        // folder is served it (`campaign_serve`): the share a window
        // opened does not change it.
        let plain = {
            let mut own = BTreeSet::new();
            file_names_in(&file.text, &mut own);
            let locks = Locks::of(ws, veil.as_deref(), &lang);
            own.into_iter()
                .map(|n| {
                    let t = locks.text(&n);
                    (n, t)
                })
                .collect::<HashMap<_, _>>()
        };
        Ok((file, told, plain, reads))
    })?;
    // A file that writes a key twice was drawn into the room as the game
    // master's window reads it (the last of the two), which may be an open
    // card where a reader's projection sees a secret pin: the room cannot be
    // cut for a player until the file is written once without
    // (`board_sight::player_reads`; fix of 2026-11-15). Fails closed.
    if board_sight::writes_a_key_twice(&file.text) || board_sight::writes_a_key_twice(&base) {
        return Err(refused(
            "this board's file writes a key twice: the game master opens and saves it before a player may edit it",
        ));
    }
    // A name not asked above is locked: nothing is said by guessing.
    let lock = |f: &str| match told_files.get(f) {
        Some(t) => t.clone(),
        None => Some(crate::campaign_text::locked_card(&lang)),
    };
    let own = |n: &str| veil.as_deref().is_some_and(|v| v.moves_token(n));
    let seeded = facts.contains_key("seeded");
    let seen_of = fog::vision_entries(&entries, seeded, &base);
    let eyes = fog::eyes_of(
        server,
        (&r.key, &r.path),
        &seen_of,
        veil.as_deref(),
        account,
    );
    let judged = fog::judged_over(&entries, seeded, &base);
    let mut sight = board_sight::see_seen(&judged, &lock, &own, &eyes);
    fog::room_own(&mut sight, &entries, seeded);
    // The tokens' pictures she does not see the files of, by their names.
    let hides = |f: &str| lock(f).is_some();
    let mut faces = Told::new();
    faces::sight_out(veil.as_deref(), &hides, &mut sight, &mut faces);
    let mut versions = Versions::default();
    if let Some(rv) = &reads {
        read_cards(&mut sight, &mut |t| {
            rv.texts.get(t).cloned().unwrap_or_default()
        });
        renumber(&mut versions, &mut sight);
    }
    let (mut shaped, disk) = disk_classes(&base, &lock, &own, &eyes);
    faces::canvas_out(veil.as_deref(), &hides, &mut shaped, &mut faces);
    let plain = |f: &str| match plain_files.get(f) {
        Some(t) => t.clone(),
        None => Some(crate::campaign_text::locked_card(&lang)),
    };
    // The room's base is nearly always the file as it is: when it is, and
    // the window opened no share (so `lock` and `plain` tell the same of
    // every name), the board was just judged and is not judged again.
    let same = scope.is_none()
        && (base == file.text
            || matches!((serde_json::from_str::<Value>(&base), serde_json::from_str::<Value>(&file.text)),
                (Ok(a), Ok(b)) if a.is_object() && a == b));
    let shown = if same {
        board_sight::shaped_text_from(&file.text, &shaped)
    } else {
        board_sight::shaped_text_own(&file.text, &plain, &own, veil.as_deref())
    };
    if let Some(scope) = scope {
        share_board::canvas_out(
            scope,
            &mut shaped,
            &crate::campaign_text::locked_card(&lang),
        );
    }
    rooted_at(scope, &mut sight);
    let maps = maps_shown(&maps_of(&judged), &sight);
    // The board her window draws of the file: while no window drew it into
    // the room, the file with her eyes (`read::reader_base`); once one did,
    // that file as the room is to her now (`follow::base_now`).
    let (rev, told_base) = match reads {
        Some(rv) if seeded => {
            let now = serde_json::from_str::<Value>(&rv.base).map(|mut b| {
                follow::base_now(&mut b, &sight);
                b.to_string()
            });
            (rv.rev, now.unwrap_or(rv.base))
        }
        Some(rv) => {
            let texts = rv.texts;
            let words = |t: &str| texts.get(t).cloned().unwrap_or_default();
            (rv.rev, read::reader_base(&shaped, &disk, &mut |t| words(t)))
        }
        None => {
            if seeded {
                follow::base_now(&mut shaped, &sight);
            }
            (board_sight::revision_of(&shown), shaped.to_string())
        }
    };
    follow::no_untold_tombstones(&Entries::new(), &[&told_base], &mut sight);
    let mut told = told_facts(&facts);
    told.insert("saved".to_owned(), Any::String(String::new().into()));
    told.insert("base".to_owned(), Any::String(told_base.into()));
    // What the window reads to know it is in a shadow (boardRoom.ts).
    told.insert("shadow".to_owned(), Any::Bool(true));
    told.extend(shadow_facts::mine_told(
        &entries,
        &sight,
        (seat.read_only, account),
        None,
    ));
    let doc = Doc::new();
    let puts: Vec<(String, String)> = sight
        .shown
        .iter()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let facts_put: Vec<(String, Any)> = told.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
    apply_ops(&doc, (&puts, &[]), &facts_put);
    let epoch = crate::crypto::id().map_err(verso_service::failed)?;
    Ok(Shadow {
        account: account.to_owned(),
        scope: scope.cloned(),
        veiled: seat.veiled,
        read_only: seat.read_only,
        versions,
        lang,
        doc,
        epoch,
        clients: HashSet::new(),
        writers: crate::writers::Writers::new(),
        now: (sight.shown.clone(), told.clone()),
        told: (sight.shown.clone(), told),
        seeded: Entries::new(),
        sight,
        maps,
        doors: doors::doors_of(&judged),
        faces,
        relayed: quiet::Relayed::default(),
        disk,
        rev,
    })
}

/// A player who may edit the board at `path` joins the shadow of its room:
/// the elements they see, a locked marker for a card of a file they do not,
/// no secret pin (ADR 0113 section H; `collab_players.rs`). One who only
/// sees it joins a read-only shadow of the same (ADR 0121 T2).
pub fn join_shadow(
    server: &Arc<Server>,
    who: (&str, &str),
    (key, path): (&str, &str),
    user: &str,
    (scope, seat): (Option<&Scope>, &Seat<'_>),
) -> Result<CollabJoin, ContractError> {
    recover(server, key);
    match shadow_room(server, who, (key, path), user, (scope, seat)) {
        Err(e) if e.message == super::BROKEN => {
            super::reload(server, key, path, "its state could not be made");
            shadow_room(server, who, (key, path), user, (scope, seat))
        }
        joined => joined,
    }
}

fn shadow_room(
    server: &Arc<Server>,
    (client, account): (&str, &str),
    (key, path): (&str, &str),
    user: &str,
    (scope, seat): (Option<&Scope>, &Seat<'_>),
) -> Result<CollabJoin, ContractError> {
    if server.rooms.joined_elsewhere(client, key, path) >= super::JOINED_MOST {
        return Err(refused(&format!(
            "a window is in {} shared notes at most at once: close one first",
            super::JOINED_MOST
        )));
    }
    let Some(room) = super::room_for(server, key, path)? else {
        return Err(refused("not a board"));
    };
    let mut r = lock(&room);
    // Asked again under the room's lock, as `join_room` does: a window that
    // edits must still edit; one that only reads must still see the board.
    match super::readers::admitted(server, (client, seat.read_only), key, path) {
        Ok(reads) if !reads || seat.read_only => {}
        other => {
            drop(r);
            super::leave(server, client, key, path);
            return Err(other.err().unwrap_or_else(|| {
                refused("you may only read this board: you see it as it is saved")
            }));
        }
    }
    join(server, &mut r, (client, account), user, (scope, seat))
}

/// `client`, a player of `account` who may edit the board, joins the
/// shadow of the room `r`.
pub(super) fn join(
    server: &Server,
    r: &mut Room,
    (client, account): (&str, &str),
    user: &str,
    (scope, seat): (Option<&Scope>, &Seat<'_>),
) -> Result<CollabJoin, ContractError> {
    let at = shadow_key(account, scope, seat.read_only);
    // A window that joins again, alone in its shadow (after a refusal, or a
    // dropped link), gets the room's state as it is now, projected for the
    // account anew when its shadow drifted from the room (what it drew when
    // it seeded, the versions it only echoed): none of that is carried over.
    // A shadow other windows are in, or that did not drift, stays.
    let alone = r.readers.players.by.get(&at).is_some_and(|sh| {
        sh.clients.iter().all(|c| c == client) && (!sh.seeded.is_empty() || sh.now.0 != sh.told.0)
    });
    if alone {
        r.readers.players.by.remove(&at);
    }
    if !r.readers.players.by.contains_key(&at) {
        let shadow = make(server, r, account, scope, seat)?;
        r.readers.players.by.insert(at.clone(), shadow);
    }
    let Some(sh) = r.readers.players.by.get_mut(&at) else {
        return Err(refused(super::BROKEN));
    };
    if let Some(update) = sh.base_again() {
        let to: Vec<String> = sh.clients.iter().cloned().collect();
        server.push(
            &to,
            &event("collab-update", &r.path, "update", &json!(b64(&update))),
        );
    }
    sh.clients.insert(client.to_owned());
    sh.relayed.forget(client);
    r.clients.insert(client.to_owned());
    Ok(CollabJoin {
        kind: CollabKind::Board,
        update: b64(&state(&sh.doc, Kind::Board)?),
        revision: sh.rev.clone(),
        read_only: sh.read_only,
        crlf: false,
        user: user.to_owned(),
        epoch: sh.epoch.clone(),
        rolls: crate::table_source::told(server, (&r.key, &r.path), client, r.rolls.iter()),
    })
}

/// The room's change, told to every shadow: what each account sees of it
/// differently now goes to its windows as an update of its shadow — an
/// element that became another thing to them too (a pin made secret, a file
/// hidden): taken away, or told as what it is now.
pub(super) fn sync(server: &Server, r: &mut Room) {
    refresh(server, r, false);
}

/// [`sync`], and — when the table's rules changed (`fresh`) — the file's own
/// ids judged anew.
pub(super) fn refresh(server: &Server, r: &mut Room, fresh: bool) {
    // The read-only shadows follow at most every `read::READERS_EVERY` (the
    // measuring of T2, ADR 0121 item 6): each change costs the whole board's
    // judging per shadow, and a game master drawing stroke by stroke makes
    // dozens a second. The last change always reaches them.
    let readers = r.readers.players.by.values().any(|s| s.read_only);
    let mut readers_now = fresh || !readers || r.readers.players.pace.go();
    if !readers_now
        && let Some(wait) = r.readers.players.pace.defer()
        && !later(server, (&r.key, &r.path), wait)
    {
        r.readers.players.pace.went();
        readers_now = true;
    }
    refresh_as(server, r, fresh, readers_now);
}

/// The read-only shadows of the room of `path` follow it after `wait`, in a
/// task of its own; false when no task can be started (no runtime, the
/// server going away).
fn later(server: &Server, (key, path): (&str, &str), wait: Duration) -> bool {
    let (Some(server), Ok(rt)) = (server.me(), tokio::runtime::Handle::try_current()) else {
        return false;
    };
    let (key, path) = (key.to_owned(), path.to_owned());
    rt.spawn(async move {
        tokio::time::sleep(wait).await;
        let _ = tokio::task::spawn_blocking(move || {
            if let Some(room) = server.rooms.get(&key, &path) {
                let mut r = lock(&room);
                r.readers.players.pace.went();
                refresh_as(&server, &mut r, false, true);
            }
        })
        .await;
    });
    true
}

/// [`refresh`], the read-only shadows among the ones told only when
/// `readers` (they follow at their own pace).
fn refresh_as(server: &Server, r: &mut Room, fresh: bool, readers: bool) {
    if r.readers.players.is_empty() {
        return;
    }
    // The table's veil, for the players' shadows; a share's window at no
    // table needs none.
    let veil = crate::campaign::veil_for_key(server, &r.key);
    let Some((entries, facts)) = read_doc(&r.doc) else {
        crate::log::warn("a board room's shadows could not read it");
        return;
    };
    let accounts: Vec<Seen> = r
        .readers
        .players
        .by
        .iter()
        .filter(|(_, sh)| readers || !sh.read_only)
        .map(|(k, sh)| Seen::of(k, sh))
        .collect();
    let base = match facts.get("base") {
        Some(Any::String(s)) => s.to_string(),
        _ => String::new(),
    };
    // The scenes with vision (ADR 0121 T12): each account's sight of them.
    let seeded = facts.contains_key("seeded");
    let seen_of = fog::vision_entries(&entries, seeded, &base);
    let vision = crate::table_sight::Vision::of(server, &r.key, &r.path, &seen_of, veil.as_deref());
    let judged = fog::judged_over(&entries, seeded, &base);
    let maps = maps_of(&judged);
    let doors = doors::doors_of(&judged);
    let sights = server.service.with_key(&r.key, |ws| {
        let mut out = Vec::new();
        for s in &accounts {
            // A player's shadow with no table any more, or a share's with a
            // table now: not judged, closed (`veil_for`).
            let v = match (&veil, s.veiled) {
                (Some(v), true) => Some(v.view(&s.account)),
                (None, false) => None,
                _ => continue,
            };
            let locks = Locks::of(ws, v.as_deref(), &s.lang).within(s.scope.as_ref());
            let own = |n: &str| v.as_deref().is_some_and(|v| v.moves_token(n));
            let eyes = fog::eyes_with(server, vision.as_ref(), v.as_deref(), &s.account);
            let mut sight = board_sight::see_seen(&judged, &|f| locks.text(f), &own, &eyes);
            fog::room_own(&mut sight, &entries, seeded);
            if let Some(sh) = r.readers.players.by.get(&s.at) {
                let by = (vision.as_ref(), &*eyes, v.as_deref());
                doors::tell(server, (sh, &sight), &doors, by, &r.path);
            }
            let hides = |f: &str| locks.text(f).is_some();
            let mut faces = Told::new();
            faces::sight_out(v.as_deref(), &hides, &mut sight, &mut faces);
            rooted_at(s.scope.as_ref(), &mut sight);
            // While no window drew the file into the room her window draws
            // it from the board it is served, made again with her eyes now.
            let disk = (fresh || !seeded).then(|| {
                let (mut shaped, d) = disk_classes(&base, &|f| locks.text(f), &own, &eyes);
                faces::canvas_out(v.as_deref(), &hides, &mut shaped, &mut faces);
                (shaped, d)
            });
            drop(locks);
            let mut card = |t: &str| match v.as_deref() {
                Some(v) => crate::campaign_serve::reader_card_text(ws, v, &r.path, t),
                None => t.to_owned(),
            };
            let told_base = match &disk {
                Some((shaped, of_file)) if !seeded => Some(match &s.scope {
                    _ if s.read_only => read::reader_base(shaped, of_file, &mut card),
                    Some(scope) => {
                        let mut shaped = shaped.clone();
                        share_board::canvas_out(
                            scope,
                            &mut shaped,
                            &crate::campaign_text::locked_card(&s.lang),
                        );
                        shaped.to_string()
                    }
                    None => shaped.to_string(),
                }),
                _ => None,
            };
            // One who only reads: the text cards as the file serves them.
            if s.read_only {
                read_cards(&mut sight, &mut card);
            }
            out.push((s.at.clone(), sight, (disk, told_base, faces)));
        }
        Ok(out)
    });
    let Ok(sights) = sights else {
        return;
    };
    let mut closed: Vec<String> = Vec::new();
    // The windows of a share, at no table when they joined, of a folder that
    // holds a table now: told so, for they join again as players.
    let mut made: Vec<String> = Vec::new();
    let judged_now: HashSet<&String> = sights.iter().map(|(a, _, _)| a).collect();
    for s in &accounts {
        if !judged_now.contains(&s.at)
            && let Some(sh) = r.readers.players.by.remove(&s.at)
        {
            if veil.is_some() && !s.veiled {
                made.extend(sh.clients);
            } else {
                closed.extend(sh.clients);
            }
        }
    }
    let waiting = r.board.waiting(&r.doc);
    for (account, mut sight, (disk, told_base, faces)) in sights {
        let Some(sh) = r.readers.players.by.get_mut(&account) else {
            continue;
        };
        let new_base = told_base.as_deref().unwrap_or_default();
        follow::no_untold_tombstones(&sh.told.0, &[sh.base(), new_base], &mut sight);
        if sh.read_only {
            renumber(&mut sh.versions, &mut sight);
        } else {
            // An element whose projection did not change tells them nothing
            // (ADR 0121 T1, no activity oracle).
            crate::board_scene::keep_told(&sh.told.0, &mut sight);
            follow::above_told(&sh.told.0, &mut sight);
        }
        // The board her window draws of the file changed (her sight moved
        // with her token, a door opened): one who only sees is told it, and
        // draws it again in place (`boardRoom.ts`); a window that edits
        // drew it into its shadow, and joins again to draw it anew.
        let rebased = told_base
            .filter(|b| !matches!(sh.told.1.get("base"), Some(Any::String(t)) if t.as_ref() == b));
        if rebased.is_some() && !sh.read_only {
            closed.extend(sh.clients.iter().cloned());
            r.readers.players.by.remove(&account);
            continue;
        }
        if let Some((_, d)) = disk {
            sh.disk = d;
        }
        sh.faces = faces;
        let puts: Vec<(String, String)> = sight
            .shown
            .iter()
            .filter(|(k, v)| sh.told.0.get(*k) != Some(*v))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        let dels = fog::dels_of(&sh.told.0, &sh.now.0, &sight.shown);
        let mut facts_put: Vec<(String, Any)> = told_facts(&facts)
            .into_iter()
            .filter(|(k, v)| sh.told.1.get(k) != Some(v))
            .collect();
        facts_put
            .extend(saved_for(waiting, &sh.now.1, &sh.told.1).map(|v| ("saved".to_owned(), v)));
        facts_put.extend(rebased.map(|b| ("base".to_owned(), Any::String(b.into()))));
        let was = sh.told.1.get(shadow_facts::MINE);
        facts_put.extend(shadow_facts::mine_told(
            &entries,
            &sight,
            (sh.read_only, &sh.account),
            was,
        ));
        for (k, v) in &puts {
            sh.told.0.insert(k.clone(), v.clone());
            sh.now.0.insert(k.clone(), v.clone());
        }
        for k in &dels {
            sh.told.0.remove(k);
            sh.now.0.remove(k);
        }
        for (k, v) in &facts_put {
            sh.told.1.insert(k.clone(), v.clone());
            sh.now.1.insert(k.clone(), v.clone());
        }
        let hers = maps_shown(&maps, &sight);
        sh.doors = Arc::clone(&doors);
        sh.sight = sight;
        if let Some(bytes) = apply_ops(&sh.doc, (&puts, &dels), &facts_put) {
            let to: Vec<String> = sh.clients.iter().cloned().collect();
            server.push(
                &to,
                &event("collab-update", &r.path, "update", &json!(b64(&bytes))),
            );
        }
        let was = std::mem::replace(&mut sh.maps, hers);
        let tables = (r.key.as_str(), veil.as_ref());
        if crate::table_fog_tell::others(server, tables, &r.path, (&was, &sh.maps)) {
            let to: Vec<String> = sh.clients.iter().cloned().collect();
            crate::table_fog_tell::turned(
                server,
                &to,
                (veil.as_deref(), sh.scope.as_ref()),
                &r.path,
            );
        }
    }
    close(server, r, &closed);
    close_for(server, r, &made, Some(TABLE_MADE));
}

/// The reason a share's window is told its board closed: a table was made in
/// the folder, and the window joins again as a player (ADR 0081 item 11).
pub const TABLE_MADE: &str = "table-made";

/// The room wrote its file: each shadow's windows are told it was saved — with
/// the revision of the file as the account is shown it, and only when that
/// moved: a save of what they do not see is none to them.
pub(super) fn saved(server: &Server, r: &mut Room) {
    if r.readers.players.is_empty() {
        return;
    }
    let veil = crate::campaign::veil_for_key(server, &r.key);
    let accounts: Vec<Seen> = r
        .readers
        .players
        .by
        .iter()
        .map(|(k, sh)| Seen::of(k, sh))
        .collect();
    let path = r.path.clone();
    let revs = server.service.with_key(&r.key, |ws| {
        let file = ws.read_text(&path)?;
        let mut out = Vec::new();
        for s in &accounts {
            let v = match (&veil, s.veiled) {
                (Some(v), true) => Some(v.view(&s.account)),
                (None, false) => None,
                _ => continue,
            };
            let at = &s.at;
            // One who only reads: a hash of the file as they are shown it.
            if let (true, Some(v)) = (s.read_only, v.as_deref()) {
                out.push((at.clone(), reader_rev(ws, v, &path, &file.text)));
                continue;
            }
            let locks = Locks::of(ws, v.as_deref(), &s.lang);
            let own = |n: &str| v.as_deref().is_some_and(|v| v.moves_token(n));
            let shown =
                board_sight::shaped_text_own(&file.text, &|f| locks.text(f), &own, v.as_deref());
            out.push((at.clone(), board_sight::revision_of(&shown)));
        }
        Ok(out)
    });
    for (account, rev) in revs.unwrap_or_default() {
        let Some(sh) = r.readers.players.by.get_mut(&account) else {
            continue;
        };
        if sh.rev == rev {
            continue;
        }
        sh.rev.clone_from(&rev);
        let to: Vec<String> = sh.clients.iter().cloned().collect();
        server.push(
            &to,
            &event("collab-saved", &r.path, "revision", &json!(rev)),
        );
    }
}

/// `clients`, windows of shadows, told the room closed: out of it.
pub(super) fn close(server: &Server, r: &mut Room, clients: &[String]) {
    close_for(server, r, clients, None);
}

/// [`close`], saying why when there is a reason the window can put in words.
pub(super) fn close_for(server: &Server, r: &mut Room, clients: &[String], reason: Option<&str>) {
    if clients.is_empty() {
        return;
    }
    for c in clients {
        r.clients.remove(c);
        r.readers.forget(c);
    }
    let mut told = event("collab-closed", &r.path, "revision", &json!(null));
    if let Some(why) = reason {
        told["payload"]["reason"] = json!(why);
    }
    server.push(clients, &told);
}

/// How many people are live on a board of `key` under `root` through a share
/// at no table: the ones a table made at `root` makes join again as players
/// (ADR 0081 item 11). Each account counts once.
pub(crate) fn share_members_under(server: &Server, key: &str, root: &str) -> usize {
    let rooms: Vec<_> = lock(&server.rooms.map).values().map(Arc::clone).collect();
    let mut accounts: BTreeSet<String> = BTreeSet::new();
    for room in rooms {
        let r = lock(&room);
        let under = root.is_empty() || r.path == root || r.path.starts_with(&format!("{root}/"));
        if r.key != key || !under {
            continue;
        }
        for sh in r.readers.players.by.values() {
            if sh.scope.is_some() && !sh.veiled && !sh.clients.is_empty() {
                accounts.insert(sh.account.clone());
            }
        }
    }
    accounts.len()
}

/// A share changed (its folder moved, its paths narrowed) or went: the
/// shadows made with the share as it was are closed, so that their windows
/// join anew with the share as it is — a shadow never keeps an old root.
pub(crate) fn share_moved(server: &Server, share: &str, now: &dyn Fn(&str) -> Option<Scope>) {
    let rooms: Vec<_> = lock(&server.rooms.map).values().map(Arc::clone).collect();
    // The share as each account has it now is asked first, with no room
    // locked: that reads the database and the folder.
    let mut accounts: BTreeSet<String> = BTreeSet::new();
    for room in &rooms {
        let r = lock(room);
        for sh in r.readers.players.by.values() {
            if sh.scope.as_ref().is_some_and(|s| s.share == share) {
                accounts.insert(sh.account.clone());
            }
        }
    }
    let fresh: HashMap<String, Option<Scope>> = accounts
        .into_iter()
        .map(|a| {
            let s = now(&a);
            (a, s)
        })
        .collect();
    for room in rooms {
        let mut r = lock(&room);
        // Each shadow is judged against the share as its own account has it.
        let stale = |sh: &Shadow| {
            sh.scope.as_ref().is_some_and(|s| {
                s.share == share && fresh.get(&sh.account).and_then(Option::as_ref) != Some(s)
            })
        };
        let clients: Vec<String> = r
            .readers
            .players
            .by
            .values()
            .filter(|sh| stale(sh))
            .flat_map(|sh| sh.clients.iter().cloned())
            .collect();
        r.readers.players.by.retain(|_, sh| !stale(sh));
        close(server, &mut r, &clients);
    }
}

/// What the table lets an account see changed (a release, a hide, a level):
/// the shadows that see the room otherwise now are closed, the others follow.
pub(super) fn veil_changed(server: &Server, r: &mut Room) {
    refresh(server, r, true);
}

/// The facts of the board a player may change: their count of edits, the
/// background, an undo's (`board_undo`); the first time, also that the file
/// was drawn in.
fn fact_ok(k: &str, v: &Any, seeding: bool) -> bool {
    match k {
        "seeded" => seeding && matches!(v, Any::Bool(true)),
        "background" => matches!(v, Any::String(_)),
        _ if k.starts_with(crate::board_undo::FACT) => crate::board_undo::fact_ok(k, v),
        _ => k.starts_with("edit:") && matches!(v, Any::Number(_)),
    }
}

/// An update from `client`, a window in a shadow: judged, taken into the
/// shadow, and — what is the player's to change — into the room. Whether
/// the room changed.
pub(super) fn update(
    server: &Server,
    r: &mut Room,
    (client, account): (&str, &str),
    bytes: &[u8],
) -> Result<bool, ContractError> {
    let decoded = super::decode(bytes)?;
    let who = crate::writers::Writer {
        connection: client,
        account,
    };
    let room_held = read_doc(&r.doc).ok_or_else(|| refused(super::BROKEN))?;
    let Some(shadow) = r.readers.players.account_of(client) else {
        return Err(refused("join the board first"));
    };
    let Some(sh) = r.readers.players.by.get_mut(&shadow) else {
        return Err(refused("join the board first"));
    };
    let veil = veil_for(server, &r.key, account, sh.veiled)?;
    let lang = sh.lang.clone();
    let scope = sh.scope.clone();
    let clients =
        super::caught(|| crate::writers::judged(&sh.doc, &decoded, who, &sh.writers, &sh.clients))?
            .map_err(|why| refused(&why))?;
    if super::caught(|| super::ahead_of_room(&sh.doc, &decoded))? {
        return Err(refused("an update the room cannot read"));
    }
    r.board.admits(&sh.doc, bytes, &decoded)?;
    // Tried on a copy: nothing of an update refused stays in the shadow.
    let scratch = copy_of(&sh.doc)?;
    let tried = super::decode(bytes)?;
    if !matches!(
        super::caught(|| super::integrate(&scratch, tried))?,
        Ok(true)
    ) {
        return Err(refused(super::BROKEN));
    }
    let after = read_doc(&scratch).ok_or_else(|| refused("an element that is no JSON"))?;
    // What the update changed of the shadow.
    let puts: Vec<(String, String)> = after
        .0
        .iter()
        .filter(|(k, v)| sh.now.0.get(*k) != Some(*v))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let dels: Vec<String> = sh
        .now
        .0
        .keys()
        .filter(|k| !after.0.contains_key(*k))
        .cloned()
        .collect();
    let facts_put: Vec<(String, Any)> = after
        .1
        .iter()
        .filter(|(k, v)| sh.now.1.get(*k) != Some(*v))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    if sh.now.1.keys().any(|k| !after.1.contains_key(k)) {
        return Err(refused("the facts of the board are not yours to remove"));
    }
    let seeding = !sh.now.1.contains_key("seeded") && after.1.contains_key("seeded");
    for (k, v) in &facts_put {
        if !fact_ok(k, v, seeding) {
            return Err(refused("a fact of the board that is not yours to change"));
        }
    }
    let all_ops: Vec<Op> = puts
        .iter()
        .map(|(k, v)| Op::Put(k.clone(), v.clone()))
        .chain(dels.iter().map(|k| Op::Del(k.clone())))
        .collect();
    // An element sent again as it already is, in substance, is no change
    // (Excalidraw bumps versions on load and render): never judged, never
    // refused, and not the room's either — it is already what it holds.
    let echoed = if seeding {
        BTreeSet::new()
    } else {
        // What the room told the account, and what the window drew of the
        // file when it seeded — not the shadow's whole document, which also
        // holds versions the room never had.
        let mut known = sh.told.0.clone();
        known.extend(sh.seeded.iter().map(|(k, v)| (k.clone(), v.clone())));
        board_sight::echoes(&all_ops, &known)
    };
    let is_echo = |k: &str| key_id(k).is_some_and(|i| echoed.contains(i));
    let reads = sh.read_only;
    // What the shadow holds of them, for one who only sees: told as put, or
    // the next following leaves them there beside what it tells.
    let hers: (Vec<(String, String)>, Vec<String>) = if reads {
        (puts.clone(), dels.clone())
    } else {
        (Vec::new(), Vec::new())
    };
    let puts: Vec<(String, String)> = puts.into_iter().filter(|(k, _)| !is_echo(k)).collect();
    let dels: Vec<String> = dels.into_iter().filter(|k| !is_echo(k)).collect();
    let ops: Vec<Op> = all_ops
        .into_iter()
        .filter(|o| match o {
            Op::Put(k, _) | Op::Del(k) => !is_echo(k),
        })
        .collect();
    // A player who only sees the board changes nothing of it (ADR 0121 T2)
    // but their own tokens' places (T10): anything else is refused whole,
    // before anything of it reaches the room; the moves are judged below
    // as every player's are. An edit left with nothing but echoes is no
    // edit of the board: taken, as it is of a player who edits (refused, a
    // step to where the room already had her token was answered "you only
    // see this board", and her window joined the room again).
    let only_echoes = reads
        && !echoed.is_empty()
        && ops.is_empty()
        && facts_put
            .iter()
            .all(|(k, _)| crate::board_moves::fact_of_a_move(k));
    // What base the room was made from, and the room as a table player's
    // edit is judged against: the file under it until a window of the
    // whole board drew it in (`fog::judged_room`).
    let base: &str = match room_held.1.get("base") {
        Some(Any::String(s)) => s.as_ref(),
        _ => "",
    };
    let unseeded = !seeding && !room_held.1.contains_key("seeded") && sh.veiled && scope.is_none();
    let room_now = fog::judged_room(&room_held.0, !unseeded, base, &puts);
    let room_now: &Entries = &room_now;
    let not_shown = |id: &str| sh.sight.unseen_over(id, &sh.disk.class);
    let may = reads && reader_may(seeding, (&puts, &dels), &facts_put, room_now, &not_shown);
    if reads && !only_echoes && !may {
        let what: Vec<&str> = puts.iter().filter_map(|(k, _)| key_id(k)).collect();
        crate::log::warn(&format!(
            "board room {}: an edit from account {account} refused: one who only sees the board put {what:?}, took {} away",
            r.path,
            dels.len()
        ));
        return Err(refused(READS_ONLY));
    }
    // What the room is given of it: the share's paths joined to the share's
    // (`share_board.rs`), so that an edit can name nothing outside it.
    let (puts_room, ops_room) = match (&scope, seeding) {
        (Some(sc), false) => {
            let rooted = |v: &str| share_board::element_in(sc, v);
            let puts = puts
                .iter()
                .map(|(k, v)| rooted(v).map(|v| (k.clone(), v)))
                .collect::<Result<Vec<_>, _>>()?;
            let ops = ops
                .iter()
                .map(|o| match o {
                    Op::Put(k, v) => rooted(v).map(|v| Op::Put(k.clone(), v)),
                    Op::Del(k) => Ok(Op::Del(k.clone())),
                })
                .collect::<Result<Vec<_>, _>>()?;
            (puts, ops)
        }
        _ if reads => {
            read::reader_texts((puts.clone(), ops.clone()), &sh.told.0, room_now, account)
                .map_err(refused)?
        }
        _ => (puts.clone(), ops.clone()),
    };
    // A token's picture she was told by a name, by the room's path again.
    let (puts_room, ops_room) =
        faces::edit_in(veil.as_deref(), room_now, seeding, (puts_room, ops_room));
    // A table player's token moves, the pause and her annotations (ADR 0121
    // T10, T10b): the table's facts read once, before the judging.
    let judge = if !seeding && sh.veiled && scope.is_none() {
        moves::Judge::of(
            server,
            (client, account, &r.path, &r.key, reads),
            veil.as_ref(),
            room_now,
            (&puts_room, &facts_put, &r.board.undos),
        )
    } else {
        None
    };
    // The first update of a window that draws the board in is the file's
    // own elements, made of the projection: it goes into the shadow only.
    let mut sight_now: Option<Sight> = None;
    if !seeding {
        let judged = server.service.with_key(&r.key, |ws| {
            let locks = Locks::of(ws, veil.as_deref(), &lang).within(scope.as_ref());
            // Judged under the file: her sight of it all, as it is now.
            let own = |n: &str| veil.as_deref().is_some_and(|v| v.moves_token(n));
            sight_now = unseeded
                .then(|| board_sight::see_seen(room_now, &|f| locks.text(f), &own, &sh.sight.eyes));
            let sight = sight_now.as_ref().unwrap_or(&sh.sight);
            let run = |m: Option<&crate::board_moves::Moves<'_>>| {
                board_sight::check_with(
                    &ops_room,
                    room_now,
                    sight,
                    &sh.disk.class,
                    (&|f| locks.text(f), &|f| locks.sees(f)),
                    m,
                )
            };
            Ok(match &judge {
                Some(j) => j.run(|m| run(Some(m))),
                None => run(None),
            })
        })?;
        if let Err(why) = judged {
            crate::log::warn(&format!(
                "board room {}: an edit from account {account} refused: {why}",
                r.path
            ));
            // A shown point's far end paused: the scene named (Status 15).
            if why == verso_core::board_move::PAUSED_THERE {
                let scene = moves::paused_there(judge.as_ref(), &ops_room, room_now);
                return Err(refused(&format!("{why}{}", scene.unwrap_or_default())));
            }
            return Err(refused(why));
        }
    }
    // Her moves onto a teleport point (ADR 0121 T14), read as judged.
    let seen = sight_now.as_ref().unwrap_or(&sh.sight);
    let unseen = |id: &str| seen.unseen_over(id, &sh.disk.class);
    let landed = moves::landed(judge.as_ref(), &ops_room, room_now, (&unseen, seen))?;
    // Taken: into the shadow, and — the player's own — into the room.
    let taken = super::decode(bytes)?;
    if !matches!(
        super::caught(|| super::integrate(&sh.doc, taken))?,
        Ok(true)
    ) {
        return Err(refused(super::BROKEN));
    }
    sh.now = after;
    crate::writers::claim(who, &clients, &mut sh.writers, &sh.clients);
    let others: Vec<String> = sh
        .clients
        .iter()
        .filter(|c| c.as_str() != client)
        .cloned()
        .collect();
    server.push(
        &others,
        &event("collab-update", &r.path, "update", &json!(b64(bytes))),
    );
    if seeding {
        sh.seeded.extend(puts.iter().cloned());
        return Ok(false);
    }
    let untold = follow::untold(&puts, &sh.told.0, room_now);
    // Kept as the projection writes an element (keys sorted, as `see`
    // serialises it), not as the window did: the next projection of the
    // same element is then the same text, and is not sent back to its own
    // window.
    for (k, v) in &puts {
        let v = normalized(v);
        sh.now.0.insert(k.clone(), v.clone());
        sh.told.0.insert(k.clone(), v);
    }
    for k in &dels {
        sh.told.0.remove(k);
    }
    for (k, v) in hers.0 {
        sh.versions.put_by_her(&k);
        sh.told.0.insert(k, v);
    }
    for k in &hers.1 {
        sh.told.0.remove(k);
    }
    for (k, v) in &facts_put {
        sh.told.1.insert(k.clone(), v.clone());
    }
    if !r.authors.iter().any(|a| a == account) {
        r.authors.push(account.to_owned());
    }
    // What the game master wrote on an element and the player was never
    // shown stays the room's (ADR 0121 T0): laid back on what they put.
    let puts_room = board_sight::lay_back_puts(&puts_room, room_now, base);
    // Her annotations keep their author, from the session (ADR 0121 T10b).
    let puts_room = moves::stamped(judge.as_ref(), puts_room, account);
    // And what she set down over something hidden stays hers to see.
    let hidden = verso_core::canvas_over::hidden_boxes(room_now);
    let puts_room = verso_core::canvas_over::stamp_puts(puts_room, &hidden);
    // One who only sees is shown versions of the shadow's own (`renumber`):
    // her move outranks the room's entry, and takes the ones it outranks
    // away, as a window that edits does with its own.
    let (puts_room, dels) = if reads {
        let puts = read::outrank(puts_room, room_now);
        let dels = read::outranked(&puts, room_now);
        (puts, dels)
    } else {
        (follow::over_untold(puts_room, &untold, room_now), dels)
    };
    let not_shown = |id: &str| sh.sight.unseen_over(id, &sh.disk.class);
    let moved = reader_may(false, (&puts_room, &dels), &facts_put, room_now, &not_shown);
    let drew = judge.is_none() || !moved;
    r.board.drawn |= drew;
    let puts_room = moves::teleported(server, puts_room, room_now, &landed);
    let Some(main) = apply_ops(&r.doc, (&puts_room, &dels), &moves::room_facts(&facts_put)) else {
        return Ok(false);
    };
    if let Some(j) = &judge {
        j.recorded(
            &mut r.board.undos,
            (&ops_room, room_now),
            (&puts_room, &landed),
        );
    }
    r.board.bytes = r.board.bytes.saturating_add(main.len());
    let to: Vec<String> = r
        .clients
        .iter()
        .filter(|c| !r.readers.players.holds(c))
        .cloned()
        .collect();
    server.push(
        &to,
        &event("collab-update", &r.path, "update", &json!(b64(&main))),
    );
    // The other shadows hear it as they see it.
    sync(server, r);
    Ok(true)
}
