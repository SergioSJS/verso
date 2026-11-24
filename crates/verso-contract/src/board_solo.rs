// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision with no server: solo or local play (ADR 0121 item 10; the
//! maintainer, 2026-11-18: *"Deveria funcionar sem servidor. E se eu tiver
//! jogando solo?"*). In a folder of this computer with no table the app's
//! host runs the same sight a server does (`verso_core::board_solo`); the
//! player is also the game master; what was explored and the ghosts are
//! kept outside the folder.
//!
//! - `board_solo_sight`: a scene's view — the party's (explored written),
//!   its outline (nothing written), or one token's (nothing written);
//! - `board_solo_clear`: the scene's memory reset, forgotten, or a ghost
//!   removed.
//!
//! Never a server's: a window on a server's folder is refused, and no
//! server answers them (a player could otherwise ask for sight).
//!
//! Every type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{SightGhost, SightGlow};

/// What `board_solo_sight` answers: a scene's fine squares (`board_fog`'s
/// raster, `step` units each from the scene's corner, `cols` × `rows`), as
/// the bits of a served fog — packed eight to a byte, the first square in
/// the lowest bit, deflated (zlib) in base64 — the ghosts, and the tokens
/// to draw.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct SoloSight {
    pub scene: String,
    pub step: f64,
    pub cols: u32,
    pub rows: u32,
    /// The squares covered: painted, or neither in sight nor explored.
    pub covered: String,
    /// The squares in sight now.
    pub sight: String,
    pub ghosts: Vec<SightGhost>,
    /// The ids of the tokens to draw: the party's always (in a token's
    /// view of one not of the party, that token), others while in sight.
    pub seen: Vec<String>,
    /// The light of a dark scene over the squares in sight, as
    /// `TableSight::glow` (added 2026-11-24, optional: N/N-1).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glow: Option<SightGlow>,
}

/// What `board_solo_clear` lets go of a scene's memory.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SoloClear {
    /// What was explored and the ghosts.
    Reset,
    /// What was explored only.
    Forget,
    /// The ghost of one token.
    Ghost { token: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_clear_crosses_as_its_kind() {
        let read = |s: &str| serde_json::from_str::<SoloClear>(s).unwrap();
        assert_eq!(read(r#"{"kind":"reset"}"#), SoloClear::Reset);
        assert_eq!(read(r#"{"kind":"forget"}"#), SoloClear::Forget);
        assert_eq!(
            read(r#"{"kind":"ghost","token":"t-gob"}"#),
            SoloClear::Ghost {
                token: "t-gob".into()
            }
        );
        assert!(serde_json::from_str::<SoloClear>(r#"{"kind":"all"}"#).is_err());
    }
}
