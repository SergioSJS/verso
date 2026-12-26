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
use std::sync::{Arc, Mutex};

use serde_json::Value;
use verso_core::Workspace;
use verso_core::board_fog::Fogs;
use verso_core::video_map::{is_video, may_be_withheld, posters_of};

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
            Ok(bytes) => String::from_utf8(bytes)
                .unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned()),
            // A board that cannot be read now: every video is taken as
            // named by it (fails closed).
            Err(_) => {
                for v in &videos {
                    add(v);
                    for p in posters_of(v) {
                        add(&p);
                    }
                }
                continue;
            }
        };
        match withheld_by(&veil.folder, board, &text) {
            Some(files) => {
                for f in files.iter() {
                    add(f);
                }
            }
            // A board that cannot be read as it is: every video its text
            // names is withheld (fails closed), with its poster.
            None => {
                for v in videos.iter().filter(|v| text.contains(v.as_str())) {
                    add(v);
                    for p in posters_of(v) {
                        add(&p);
                    }
                }
            }
        }
    }
    out
}

/// What a board's text withholds, read once per text (Fable 2026-11-21
/// server I4): the veil, and its videos with it, is made again after every
/// file change of the folder — a board saved after a token's move counts —
/// so the boards' fogs are kept by (folder, board) and the text's digest,
/// and only a board whose text changed is parsed and its fog made again.
type Withheld = Option<Arc<Vec<String>>>;
/// By (folder, board): the text's digest and what it withholds.
type Read = HashMap<(String, String), (Digest, Withheld)>;
/// A text's length and its keyed hash: SipHash under a key drawn once per
/// process (`RandomState`), which no one outside it knows, so no board can
/// be written to collide with another (Fable 2026-11-22 server M4: the
/// SHA-256 it replaces was a third of the time a veil spent on its
/// videos).
type Digest = (usize, u64);

fn digest(text: &str) -> Digest {
    static KEY: std::sync::OnceLock<std::hash::RandomState> = std::sync::OnceLock::new();
    let key = KEY.get_or_init(std::hash::RandomState::new);
    (
        text.len(),
        std::hash::BuildHasher::hash_one(key, text.as_bytes()),
    )
}
static READ: Mutex<Option<Read>> = Mutex::new(None);
const READ_MOST: usize = 4096;

/// The video maps and posters `text`, the board `board` of `folder`,
/// withholds; `None` when it cannot be read as it is.
fn withheld_by(folder: &str, board: &str, text: &str) -> Withheld {
    let at = (folder.to_owned(), board.to_owned());
    let digest = digest(text);
    if let Some((d, w)) = verso_service::lock(&READ).as_ref().and_then(|m| m.get(&at))
        && *d == digest
    {
        return w.clone();
    }
    let canvas = serde_json::from_str::<Value>(text)
        .ok()
        .filter(|_| !crate::board_sight::writes_a_key_twice(text));
    let made: Withheld = canvas.map(|c| {
        Arc::new(
            Fogs::of_canvas(&c)
                .withheld_files
                .into_iter()
                .filter(|f| may_be_withheld(f))
                .collect(),
        )
    });
    let mut kept = verso_service::lock(&READ);
    let map = kept.get_or_insert_with(HashMap::new);
    if map.len() >= READ_MOST {
        map.clear();
    }
    map.insert(at, (digest, made.clone()));
    made
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    fn board(fogged: bool) -> String {
        let drawing = if fogged {
            json!([{ "id": "f1", "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8,
                "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["rect", "cover", 400, 0, 400, 600] } } } }])
        } else {
            json!([])
        };
        json!({ "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600,
              "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } },
            { "id": "m", "type": "file", "file": "zqvideo.mp4", "x": 0, "y": 0, "width": 800, "height": 600 },
        ], "edges": [], "verso": { "version": 1, "drawing": drawing } })
        .to_string()
    }

    /// Fable 2026-11-21 server I4: a board's text read once, its answer
    /// kept for the same text and made again for a changed one.
    #[test]
    fn a_boards_withheld_videos_follow_its_text_not_the_veils_rebuilds() {
        let fogged = board(true);
        let first = super::withheld_by("zqfolder", "Quadro.canvas", &fogged).expect("read");
        assert!(first.iter().any(|f| f == "zqvideo.mp4"), "{first:?}");
        let again = super::withheld_by("zqfolder", "Quadro.canvas", &fogged).expect("read");
        assert!(
            std::sync::Arc::ptr_eq(&first, &again),
            "kept, not parsed again"
        );
        // A changed text is read again; its scene's video is withheld fog or
        // none (the real-app test of 2026-11-21, B1: served by the scene's
        // own address instead).
        let open = super::withheld_by("zqfolder", "Quadro.canvas", &board(false)).expect("read");
        assert!(!std::sync::Arc::ptr_eq(&first, &open), "read again");
        assert!(open.iter().any(|f| f == "zqvideo.mp4"), "{open:?}");
        assert!(super::withheld_by("zqfolder", "Quadro.canvas", "{\"a\":1,\"a\":2}").is_none());
    }
}
