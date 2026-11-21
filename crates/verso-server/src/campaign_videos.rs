// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A video map is never served to a player while its scene hides anything
//! (ADR 0121 item 9, "As built (a video map)"). A picture map under fog is
//! served as tiles masked on the server; a video cannot be masked, so a
//! player of the table is kept from the video's file — and from its poster,
//! the still frame her window is served as tiles instead — on every path a
//! file of a player is judged on (`Veil::withholds_video`, asked by
//! `campaign_serve`'s own `hidden`, its `judge`, its `event_paths` and
//! `is_hidden_in`: the file route, every command of her window, the
//! folder's events, a reader's sync and listing, a link's reader), whatever
//! else releases it (a note that links it, a folder outside the table's
//! root; Fable 2026-11-21 server B2).
//! Only who runs the board's table (a co-game-master) is not; the game
//! master is never judged by a veil.
//!
//! "Hides anything" is the projection's own reading of the board's file
//! (`verso_core::board_fog::Fogs`): painted fog that covers a square, or
//! vision on (a scene with vision starts covered out of sight), or a
//! players' picture named. The fog is the same for every player (Status 2)
//! and a scene with vision is always listed, so the answer is the board's,
//! not the viewer's: read once per veil of the folder's state and shared by
//! every view of it.

use std::collections::HashMap;

use serde_json::Value;
use verso_core::Workspace;
use verso_core::board_fog::Fogs;
use verso_core::video_map::{is_video, may_be_withheld, poster_of};

use crate::campaign::{Veil, key};

/// Whether `path` is a video map, or its poster, of a scene that hides
/// anything, on a board the veil's viewer does not run.
pub fn withheld(ws: &mut Workspace, veil: &Veil, path: &str) -> bool {
    if !may_be_withheld(path) {
        return false;
    }
    read(ws, veil);
    veil.withholds_video(path)
}

/// The veil's withheld videos read now, if they were not yet: after this,
/// [`Veil::withholds_video`] answers from them (before it, it withholds
/// every video and poster: fails closed).
pub fn read(ws: &mut Workspace, veil: &Veil) {
    let _ = veil.videos_with(|| videos_of(ws, veil));
}

/// Every video map (and poster) the boards of the veil's tables withhold,
/// by key, with the boards that withhold it.
fn videos_of(ws: &mut Workspace, veil: &Veil) -> HashMap<String, Vec<String>> {
    let all = crate::campaign_serve::all_files(ws);
    let videos: Vec<&String> = all.iter().filter(|p| is_video(p)).collect();
    let mut out: HashMap<String, Vec<String>> = HashMap::new();
    if videos.is_empty() {
        return out;
    }
    let boards = all
        .iter()
        .filter(|p| crate::readers::is_board(p) && veil.in_table(p));
    for board in boards {
        let mut add = |f: &str| {
            let list = out.entry(key(f)).or_default();
            if !list.contains(board) {
                list.push(board.clone());
            }
        };
        let text = match ws.read_file(board) {
            Ok(bytes) => String::from_utf8_lossy(&bytes).into_owned(),
            // A board that cannot be read now: every video is taken as
            // named by it (fails closed).
            Err(_) => {
                for v in &videos {
                    add(v);
                    add(&poster_of(v));
                }
                continue;
            }
        };
        let canvas = serde_json::from_str::<Value>(&text)
            .ok()
            .filter(|_| !crate::board_sight::writes_a_key_twice(&text));
        match canvas {
            Some(canvas) => {
                for f in Fogs::of_canvas(&canvas).withheld_files {
                    if may_be_withheld(&f) {
                        add(&f);
                    }
                }
            }
            // A board that cannot be read as it is: every video its text
            // names is withheld (fails closed), with its poster.
            None => {
                for v in videos.iter().filter(|v| text.contains(v.as_str())) {
                    add(v);
                    add(&poster_of(v));
                }
            }
        }
    }
    out
}
