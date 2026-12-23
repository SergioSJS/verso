// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Boards only players have open, no window of the game master there to
//! make their files (2026-12-22, a real session: a player took a stair to
//! the cellar while the game master looked at another board; the server was
//! updated a while later and the token was on neither board). What the
//! room holds of the players' is on the file by itself, seconds after.

use super::*;
use crate::tests_board_players::PATH;

/// The board's file once `ok` says so, or as it stands after five seconds.
async fn once(win: &mut Win, path: &str, ok: impl Fn(&Value) -> bool) -> Value {
    for _ in 0..50 {
        let b = read(win, path).await;
        if ok(&b) {
            return b;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    read(win, path).await
}

async fn leave(win: &mut Win, path: &str) {
    let left = win.call("collab_leave", json!({ "path": path })).await;
    assert!(left.get("ok").is_some(), "{left}");
}

#[test]
fn a_token_is_on_the_far_boards_file_with_only_players_on_both_boards() {
    crate::tests::block_on(async {
        let (mut m, _gm) = table().await;
        let bia = m.bia.call("collab_join", json!({ "path": TORRE })).await;
        assert!(bia.get("ok").is_some(), "{bia}");
        // Ana in the hall, the game master gone from it.
        let _ = join(&mut m.ana, LEAKS).await;
        leave(&mut m.owner, PATH).await;
        let (got, _, _) = go(&mut m.ana, (70, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");

        let torre = once(&mut m.owner, TORRE, |b| card(b, "t-ana").is_some()).await;
        let t = card(&torre, "t-ana").expect("on the Torre's file");
        assert_eq!(
            [&t["x"], &t["y"], &t["width"], &t["height"], &t["file"]],
            [
                &json!(210),
                &json!(210),
                &json!(210),
                &json!(210),
                &json!("Livre.md")
            ]
        );
        let hall = once(&mut m.owner, PATH, |b| card(b, "t-ana").is_none()).await;
        assert!(card(&hall, "t-ana").is_none(), "gone from the hall's file");
        assert!(card(&hall, "s").is_some(), "the hall's scene kept");
        // Nothing waits in either room: a rename of the folder's files is
        // not held by them, a stop leaves nothing behind.
        let key = key_of(&m);
        assert!(crate::collab::write_all(&m.r.server, &key).is_ok());
    });
}

/// Her step, no window's file made of it: the server writes it.
#[test]
fn a_step_is_on_the_file_when_no_window_makes_it() {
    crate::tests::block_on(async {
        let (mut m, _gm) = table().await;
        let _ = join(&mut m.ana, LEAKS).await;
        leave(&mut m.owner, PATH).await;
        let (got, _, _) = go(&mut m.ana, (140, 210), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let at = |b: &Value| card(b, "t-ana").map(|t| (t["x"].clone(), t["y"].clone()));
        let there = Some((json!(140), json!(210)));
        let hall = once(&mut m.owner, PATH, |b| at(b) == there).await;
        assert_eq!(at(&hall), there);
    });
}

/// The game master's window in the room makes the file itself, of all it
/// holds: the server leaves it to that window.
#[test]
fn a_board_with_the_game_master_in_it_waits_for_his_window() {
    crate::tests::block_on(async {
        let (mut m, _gm) = table().await;
        let (got, _, _) = go(&mut m.ana, (140, 210), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        tokio::time::sleep(Duration::from_millis(1500)).await;
        let hall = read(&mut m.owner, PATH).await;
        assert_eq!(card(&hall, "t-ana").unwrap()["x"], 70);
        assert!(crate::collab::write_all(&m.r.server, &key_of(&m)).is_err());
    });
}

/// The server stopped between the two boards and was off for a while: the
/// first board opened afterwards finds the row and gives the token again,
/// before its own room is made.
#[test]
fn the_first_board_opened_after_a_start_finds_a_token_left_on_neither_file() {
    crate::tests::block_on(async {
        let (mut m, _) = boards(false, false).await;
        let old = row(crate::db::now() - REPLAY_MOST_S - 4000);
        assert!(m.r.server.db.far_move_put(&m.id, &old).unwrap());
        let joined = m
            .owner
            .call("collab_join", json!({ "path": "B.canvas" }))
            .await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let b = read(&mut m.owner, "B.canvas").await;
        assert!(card(&b, "t-x").is_some(), "given again");
        assert_eq!(due(&m), 0);
    });
}

/// The far board open, its room holding nothing of the token: it is given
/// to the room; the row goes once the file holds it.
#[test]
fn a_token_on_neither_file_is_given_to_the_far_boards_open_room() {
    crate::tests::block_on(async {
        let (mut m, key) = boards(false, false).await;
        let joined = m
            .bia
            .call("collab_join", json!({ "path": "B.canvas" }))
            .await;
        let s = Arc::clone(&m.r.server);
        assert!(
            s.db.far_move_put(&m.id, &row(crate::db::now() - 60))
                .unwrap()
        );
        sweep(&s, &key, &m.id);
        sweep(&s, &key, &m.id);
        let b = read(&mut m.owner, "B.canvas").await;
        let t = card(&b, "t-x").unwrap_or_else(|| panic!("on B's file: {joined}"));
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(70), json!(0)));
        assert_eq!(due(&m), 0);
    });
}
