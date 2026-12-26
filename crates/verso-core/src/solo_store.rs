// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where solo play keeps a scene's memory (ADR 0121 item 8, "for a local
//! folder with no server"; item 10): what was explored, the ghosts and the
//! tokens last served ([`crate::board_solo::Memory`]), kept **outside the
//! folder** beside its index (ADR 0011), in a store of its own
//! (`verso_index::play`), keyed by (board, scene). Never a file in the open
//! folder; never a note or the board rewritten (ADR 0012: what changes
//! every few seconds is no file's).

use verso_index::play::PlayStore;

use crate::board_solo::{Clear, Memory};
use crate::{CoreError, Workspace};

/// The store's key of a scene of a board.
fn solo_key(board: &str, scene: &str) -> String {
    format!("{board}\u{0}{scene}")
}

impl Workspace {
    fn play_store(&self) -> Result<PlayStore, CoreError> {
        PlayStore::open(&self.index_path().with_extension("play")).map_err(CoreError::Index)
    }

    /// The key of a board of the open folder (`.canvas`), for solo play:
    /// refused for a path outside the folder, `NotCanvas` for any other
    /// file.
    pub fn solo_board(&self, relative: &str) -> Result<String, CoreError> {
        let key = self.entry_key(relative)?;
        if !crate::is_canvas(&key) {
            return Err(CoreError::NotCanvas);
        }
        Ok(key)
    }

    /// What solo play keeps of a scene of the board `board` (a key of
    /// [`Self::solo_board`]): none when nothing is.
    pub fn solo_memory(&self, board: &str, scene: &str) -> Result<Memory, CoreError> {
        let bytes = self
            .play_store()?
            .get(&solo_key(board, scene))
            .map_err(CoreError::Index)?;
        Ok(bytes.map(|b| Memory::of_bytes(&b)).unwrap_or_default())
    }

    /// Keep `memory` for a scene of the board `board`; an empty one lets
    /// the scene's key go.
    pub fn solo_memory_put(
        &self,
        board: &str,
        scene: &str,
        memory: &Memory,
    ) -> Result<(), CoreError> {
        let store = self.play_store()?;
        let key = solo_key(board, scene);
        if memory.is_empty() {
            store.remove(&key).map_err(CoreError::Index)?;
            return Ok(());
        }
        store
            .put(&key, &memory.to_bytes())
            .map_err(CoreError::Index)
    }

    /// Clear a scene's memory as `clear` says: how many kept things went.
    pub fn solo_clear(&self, board: &str, scene: &str, clear: Clear<'_>) -> Result<u32, CoreError> {
        let mut memory = self.solo_memory(board, scene)?;
        let n = memory.clear(clear);
        if n > 0 || matches!(clear, Clear::Reset) {
            self.solo_memory_put(board, scene, &memory)?;
        }
        Ok(n)
    }
}
