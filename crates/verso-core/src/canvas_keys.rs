// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The inventory of the keys Verso writes under a board's `verso`, outside
//! its top level (the second reading of ADR 0121, N-I3; taken on
//! 2026-11-15 from the window's code: `board/model.ts`, `board/maps.ts`,
//! `board/scene.ts`, `watabou/draw.ts`, `watabou/trace.ts`, the edge's
//! relation in `board/view.tsx`). Each key is classed by what a player (a
//! reader on a UniVerso, or a table's player in a board's room) is served
//! of it today:
//!
//! - **served** as written: a card's look and kind, a pin, a map, a crop;
//! - **the node left out**: `secret` (the whole node is Gone, ADR 0090);
//! - **cut**: `scene`, served only through its own allowlist
//!   (`canvas_scene`, ADR 0121 T1).
//!
//! What this inventory does not yet decide (ADR 0121 T0's second half, the
//! maintainer's to confirm, N-I3): whether a key of a node's `verso` that is
//! **not** listed here — another program's, or a later Verso's — is served
//! (today it is, as every Open node is served whole), and the keys of a
//! node outside `verso` that JSON Canvas does not define. A key the window
//! writes and this list does not class fails the window's test
//! (`app/ui/test/scene.test.mjs`), which reads these lists from here.

/// The keys of a node's `verso` a player is served as written.
pub const NODE_SERVED: [&str; 16] = [
    "background",
    "fill",
    "map",
    "pin",
    "key",
    "page",
    "view",
    "crop",
    "corners",
    "strokeWidth",
    "roughness",
    "angle",
    "strokeStyle",
    "opacity",
    "locked",
    "groups",
];

/// The keys of a node's `verso` that make the node Gone for a player.
pub const NODE_GONE: [&str; 1] = ["secret"];

/// The keys of a node's `verso` served only through their own allowlist.
pub const NODE_CUT: [&str; 1] = ["scene"];

/// The keys of an edge's `verso` a player is served as written (an edge
/// that touches a node left out is left out with it).
pub const EDGE_SERVED: [&str; 15] = [
    "relation",
    "fromPoint",
    "toPoint",
    "line",
    "strokeWidth",
    "roughness",
    "startHead",
    "endHead",
    "bends",
    "labelSize",
    "labelFont",
    "strokeStyle",
    "opacity",
    "locked",
    "groups",
];

/// The keys of a drawn element's `customData.verso`: `traced` is served
/// (the import's tracing, hidden in the game master's window as in the
/// player's); `secret` leaves the element out (`canvas_secret`).
pub const DRAWN_SERVED: [&str; 1] = ["traced"];
pub const DRAWN_GONE: [&str; 1] = ["secret"];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_key_is_classed_once() {
        let mut node: Vec<&str> = NODE_SERVED
            .iter()
            .chain(&NODE_GONE)
            .chain(&NODE_CUT)
            .copied()
            .collect();
        let n = node.len();
        node.sort_unstable();
        node.dedup();
        assert_eq!(node.len(), n);
        assert!(crate::canvas_scene::PUBLIC_SCENE_KEYS.contains(&"grid"));
    }
}
