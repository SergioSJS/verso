// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What stands in a hidden group — a scene kept from the players — by its
//! place (2026-12-22). In a room each card names its frame, and what names
//! a hidden one is hidden with it; a card of a `.canvas` says only where it
//! is, so a player who read the file, or whose window opened the board
//! before the game master's drew it in, was served the map, the creatures
//! and the notes of a scene that was itself left out. The one reading of
//! "inside" for both projections (`canvas_secret`, `board_sight`).

/// The boxes of a board's hidden groups: least x and y, greatest x and y.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct SecretBoxes(Vec<[f64; 4]>);

impl SecretBoxes {
    /// One hidden group more, at `[x, y, width, height]`.
    pub fn push(&mut self, place: [f64; 4]) {
        self.0.push(crate::board_fog::rect_of(place));
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// Whether what is at `place` lies, in part, over a hidden group
    /// (`canvas_over`).
    #[must_use]
    pub fn meet(&self, place: [f64; 4]) -> bool {
        let p = crate::board_fog::rect_of(place);
        self.0
            .iter()
            .any(|b| p[0] <= b[2] && p[2] >= b[0] && p[1] <= b[3] && p[3] >= b[1])
    }

    /// Whether what is at `place` stands in a hidden group: a card by its
    /// middle, as the window gives a card its scene (`sceneCopy.ts`
    /// `strays`); a group only when it lies wholly inside, so that a larger
    /// one round a hidden scene stays.
    #[must_use]
    pub fn hold(&self, place: [f64; 4], group: bool) -> bool {
        let p = crate::board_fog::rect_of(place);
        let (cx, cy) = (f64::midpoint(p[0], p[2]), f64::midpoint(p[1], p[3]));
        self.0.iter().any(|b| {
            if group {
                p[0] >= b[0] && p[1] >= b[1] && p[2] <= b[2] && p[3] <= b[3]
            } else {
                cx >= b[0] && cx <= b[2] && cy >= b[1] && cy <= b[3]
            }
        })
    }
}
