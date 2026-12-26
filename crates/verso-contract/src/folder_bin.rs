// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A folder deleted from a UniVerso (ADR 0123): what its owner's dialog is
//! told before it asks, and the folder trash the owner and the admin
//! restore from. Times are seconds since the Unix epoch.

use serde::{Deserialize, Serialize};
use specta::Type;

/// What an opening of a folder that was deleted from its server is refused
/// with, and the reason a connection on it is let go with (`gone: folder`):
/// a device that syncs it turns its sync off and keeps its files; a window
/// says the folder was deleted.
pub const FOLDER_DELETED: &str = "folder_deleted";

/// What deleting a server's folder takes, for the dialog that asks (ADR
/// 0123): who loses access — the members of the whole folder and the
/// people of its shares, its owners left out — the tables whose players
/// are among them, the read links that stop, and the days it can be
/// restored (0: until it is deleted for good by hand).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FolderDeletion {
    pub id: String,
    pub name: String,
    pub people: u32,
    pub members: u32,
    pub share_people: u32,
    pub tables: u32,
    pub read_links: u32,
    pub days: u32,
}

/// A folder of a server's folder trash the account had a place in.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct DeletedServerFolder {
    pub id: String,
    pub name: String,
    pub deleted: f64,
    /// Who deleted it, by name; none when that account is gone.
    #[serde(default)]
    pub by: Option<String>,
    /// When it is deleted for good; none when the server keeps its trash
    /// for ever.
    #[serde(default)]
    pub purge: Option<f64>,
    /// Whether this account owns it: restores it, deletes it now.
    #[serde(default)]
    pub owner: bool,
}
