// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Playing at a table (ADR 0110 phase 2, roadmap V.43): the dashboard
//! (item 8), *Show to the table* (item 9), sessions (item 10), the *new*
//! notices (item 11), *See as player* (item 13) and a secret pin revealed
//! to chosen players (item 14, R2). All of it is the server's: what a
//! player is told is cut by the server from what that player sees (ADR
//! 0113's one model), never by the window. Every type here is new, so the
//! contract only grows (N/N-1, ADR 0073 item 2).

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::TableEntry;

/// A session of a table (item 10): opened and closed by the game master.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableSession {
    /// Its number at that table: 1, 2, 3…
    pub n: u32,
    /// Its note, as the window names it; `None` to a player who does not
    /// see that note (a session note starts hidden, as every note does).
    pub path: Option<String>,
    /// When it was opened, RFC 3339 in UTC.
    pub opened: String,
    /// When it was closed; `None` while it is open.
    pub closed: Option<String>,
}

/// A note released to the asker (item 11's *Novidades*): newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableNews {
    pub path: String,
    /// When it was released to the asker, RFC 3339 in UTC.
    pub at: String,
}

/// A note one player edits alone: that player's sheet (item 8), as the
/// asker may see it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableSheet {
    pub path: String,
    /// The player's account, opaque.
    pub account: String,
    /// The player's name.
    pub name: String,
}

/// What `table_dashboard` answers: the table folder's home page (item 8,
/// P1 = a, P2 = a). Cut for the asker: a player is told only notes it sees.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableDashboard {
    /// The table, as the window names it (`""` on a share at the table).
    pub table: String,
    /// `owner` (the game master) or `player`.
    pub viewer: String,
    /// Open to sign-in.
    pub open: bool,
    /// The last session, open or closed; none before the first.
    pub last: Option<TableSession>,
    /// Whether a session is open now.
    pub in_session: bool,
    /// The game master's free line about the next session (S2,
    /// `[PROPOSED]`): empty when none was written.
    pub next: String,
    /// The notes released to the asker, newest first (at most 30); to the
    /// game master, the latest releases to anyone.
    pub news: Vec<TableNews>,
    /// The players' sheets the asker sees.
    pub sheets: Vec<TableSheet>,
    /// The notes and boards the whole table edits (the group's), as the
    /// asker sees them.
    pub group: Vec<String>,
    /// Where the table is playing: the board the game master is on, or last
    /// called the players to, as far as the asker sees it — a window with no
    /// tab lands there. `None` when the server knows of none the asker sees.
    /// Absent from a server before 2026-12-22.
    #[serde(default)]
    pub now: Option<TableNow>,
}

/// The board a table is playing on, as the asker sees it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableNow {
    /// The board, as the window names it.
    pub board: String,
    /// The scene's group node id, when the asker is served that scene.
    pub scene: Option<String>,
}

/// What `table_session_close` answers: the session closed, and its entries
/// (rolls, messages, draws) for the recap the game master edits before it
/// is written into the session's note.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TableRecap {
    pub session: TableSession,
    /// Oldest first, at most 500.
    pub entries: Vec<TableEntry>,
    /// Whether there were more than were sent.
    pub more: bool,
}

/// The event `table-shown` (item 9, M1 = a): the game master shows a file
/// of the table to the players; each window is told only when its person
/// sees the file, and the window draws a card the player closes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableShown {
    /// The table, as the window names it.
    pub table: String,
    /// The file shown, as the window names it.
    pub path: String,
    /// The game master's name.
    pub by: String,
}

/// What `table_show` answers: how many people were shown the file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableShowResult {
    pub people: u32,
}

/// The event `table-news` (item 11, A1 = b): notes released to this
/// window's person in one action. One event however many: the window says
/// "Novo: …" for one and "N notas reveladas" for more. Only the notes this
/// person gained are named, never anyone else's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableNewsTold {
    /// The table, as the window names it.
    pub table: String,
    /// The notes, as the window names them.
    pub paths: Vec<String>,
}

/// What `table_lens` answers (item 13, V1 = a): a page that shows the table
/// as one chosen player sees it, view-only, served by the server through
/// that player's eyes. The link is the server's path (`/v/<token>`): the
/// window puts its server's address before it, as for an invitation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableLens {
    pub link: String,
    /// Unix seconds.
    pub expires: u32,
    /// The player's name, for the page's banner.
    pub name: String,
}

/// A secret pin of a board revealed to the asker alone (item 14, R2's
/// chosen players): the pin's place and look, never the rest of the board's
/// secret. The window draws it over the board it was served.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TablePin {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// The note the pin opens, as the window names it; `None` when the
    /// asker does not see that note.
    pub file: Option<String>,
    /// A room's key of an imported map (`verso.key`), at most 8 characters.
    pub key: Option<String>,
    /// The card's colour (Obsidian's `color`), when it has one.
    pub color: Option<String>,
}

/// To the game master: who a secret pin of a board is revealed to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TablePinAudience {
    pub pin: String,
    pub accounts: Vec<String>,
}

/// What `table_pins` answers: to a player, the secret pins of the board
/// revealed to it; to the game master, every pin's chosen players.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TablePins {
    pub pins: Vec<TablePin>,
    pub audiences: Vec<TablePinAudience>,
}

/// The event `table-pins`: the pins revealed to this window's person on the
/// board at `path` changed; the window asks `table_pins` again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TablePinsChanged {
    pub path: String,
}
