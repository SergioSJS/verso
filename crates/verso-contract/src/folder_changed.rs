// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The folder changed under the windows that show it.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{IndexSummary, Moved};

/// What changed in the open folder, as the watcher saw it and the index
/// then found it: the payload of the `folder-changed` event the host sends
/// the app's windows after every batch of changes (provisional:
/// `docs/reference/watcher-decision.md`). Notes are named by their path
/// relative to the folder (rule 4). The lists are what this batch's index
/// run found; another run may have found a change first, so a window
/// checks every note it shows against the disk whatever they say — read
/// again when nothing was typed in it, saved at once otherwise, which meets
/// the difference (invariant 11), marked when it is gone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FolderChanged {
    /// The folder's key: a window showing another folder has nothing to do.
    pub key: String,
    /// Notes this run found new or different on disk.
    pub changed: Vec<String>,
    /// Notes this run found gone from disk.
    pub removed: Vec<String>,
    /// Entries renamed or moved, when the side knows it moved them: a
    /// device's rename on a server (ADR 0079). A window's tab of `from`
    /// follows it to `to`, as after a rename made in the window. The
    /// watcher never knows a rename, and leaves this empty: the old path
    /// is among `removed`, the new one among `changed`, as here too.
    #[serde(default)]
    pub moved: Vec<Moved>,
    /// Notes and boards of the batch the index already held as they are:
    /// what the side wrote itself (a window's save, a room's file), so that
    /// a window knows which note to read again and leaves the others alone.
    /// With `changed` and `removed`, the whole batch; `None` when the run
    /// cannot tell (a walk of the folder, an older side): anything may have
    /// changed, and a window reads again all it shows.
    #[serde(default)]
    pub written: Option<Vec<String>>,
    /// Whether which entries there are, or of which kind, changed: a tree
    /// or a folder view is drawn again only then.
    pub listing: bool,
    /// The index run's counts and problems, as `reindex` answers them.
    pub index: IndexSummary,
}
