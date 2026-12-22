// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What one window renames, moves or deletes is told to the others
//! (`window_moves`; the review of 2026-12-22): the game master's own second
//! window whole, a player's as far as she may know, and before the room of
//! the old name closes under her.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::tests::block_on;
use crate::tests_board_players::exchange;
use crate::tests_campaign::{Mesa, Win, mesa};
use crate::tests_table_play::events;

const HALL: &str = "Cenas/Salão.canvas";
const CRYPT: &str = "Cenas/Zqcripta.canvas";
/// What no player may be told, whatever moves.
const HIDDEN: &[&str] = &["Zqcripta", "Zqtumba", "Barão Zq", "Conde Zq"];

/// A folder with a board Ana edits and one hidden from everyone, and the
/// game master's second window.
async fn staged() -> (Mesa, Win) {
    let mut m = mesa().await;
    for path in [HALL, CRYPT] {
        let board = json!({ "nodes": [{ "id": "a", "type": "text", "text": "oi",
            "x": 0, "y": 0, "width": 200, "height": 60 }], "edges": [] });
        did(
            &mut m.owner,
            "create_file",
            json!({ "path": path, "base64": STANDARD.encode(board.to_string()) }),
        )
        .await;
    }
    did(&mut m.owner, "reindex", json!({})).await;
    let set = NodeSet {
        whole: Level::None,
        rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
    };
    m.r.server.db.access_put(&m.id, HALL, set).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let (mut other, o) = Win::open(&m.r, &m.admin, &m.id).await;
    assert!(o.get("ok").is_some(), "{o}");
    quiet(&mut m, &mut other).await;
    (m, other)
}

async fn did(win: &mut Win, cmd: &str, args: Value) -> Value {
    let r = win.call(cmd, args).await;
    assert!(r.get("ok").is_some(), "{cmd}: {r}");
    r
}

async fn quiet(m: &mut Mesa, other: &mut Win) {
    for win in [&mut m.owner, &mut m.ana, &mut m.bia, other] {
        win.hear(250).await;
    }
}

/// The changes heard that name anything.
fn named(heard: &[Value]) -> Vec<Value> {
    events(heard, "folder-changed")
        .into_iter()
        .map(|e| e["payload"].clone())
        .filter(|p| {
            ["changed", "removed", "moved"]
                .iter()
                .any(|f| p[*f].as_array().is_some_and(|l| !l.is_empty()))
        })
        .collect()
}

fn no_leak(heard: &[Value]) {
    let all = json!(heard).to_string();
    for word in HIDDEN {
        assert!(!all.contains(word), "{word} told to a player: {all}");
    }
}

#[test]
fn a_renamed_board_is_followed_by_who_sees_it_before_its_room_closes_and_by_the_masters_other_window()
 {
    block_on(async {
        let (mut m, mut other) = staged().await;
        did(&mut m.ana, "collab_join", json!({ "path": HALL })).await;
        quiet(&mut m, &mut other).await;
        let to = "Cenas/Fortaleza.canvas";
        did(
            &mut m.owner,
            "rename_entry",
            json!({ "from": HALL, "to": to }),
        )
        .await;
        let pair = json!([{ "from": HALL, "to": to }]);
        let heard = other.hear(600).await;
        let told = named(&heard);
        assert!(
            told.iter()
                .any(|p| p["moved"] == pair && p["listing"] == true),
            "{heard:?}"
        );
        let heard = m.ana.hear(600).await;
        let moved = heard
            .iter()
            .position(|e| e["event"] == "folder-changed" && e["payload"]["moved"] == pair)
            .unwrap_or_else(|| panic!("her window was not told: {heard:?}"));
        let closed = heard
            .iter()
            .position(|e| e["event"] == "collab-closed")
            .expect("the room of the old name closes");
        assert!(moved < closed, "{heard:?}");
        no_leak(&heard);
        // Bia never saw it: neither name is said to her.
        let heard = m.bia.hear(300).await;
        assert!(named(&heard).is_empty(), "{heard:?}");
        assert!(!json!(heard).to_string().contains("Fortaleza"), "{heard:?}");
        // The window that did it is not told its own rename.
        assert!(
            named(&m.owner.hear(300).await)
                .iter()
                .all(|p| p["moved"] == json!([]))
        );
        // Her board is there, under the new name.
        did(&mut m.ana, "collab_join", json!({ "path": to })).await;
    });
}

#[test]
fn a_hidden_file_renamed_or_deleted_is_told_to_no_player() {
    block_on(async {
        let (mut m, mut other) = staged().await;
        for (cmd, args) in [
            (
                "rename_entry",
                json!({ "from": CRYPT, "to": "Cenas/Zqtumba.canvas" }),
            ),
            (
                "rename_note",
                json!({ "from": "Barão Zq", "to": "Conde Zq" }),
            ),
            ("delete_entry", json!({ "path": "Cenas/Zqtumba.canvas" })),
            ("delete_note", json!({ "path": "Conde Zq.md" })),
        ] {
            did(&mut m.owner, cmd, args.clone()).await;
            let heard = other.hear(400).await;
            assert!(
                !named(&heard).is_empty(),
                "{cmd}: the other window: {heard:?}"
            );
            for win in [&mut m.ana, &mut m.bia] {
                let heard = win.hear(300).await;
                no_leak(&heard);
                assert!(named(&heard).is_empty(), "{cmd}: {heard:?}");
            }
        }
    });
}

#[test]
fn a_folder_moved_or_deleted_with_hidden_files_in_it_tells_a_player_of_the_folder_alone() {
    block_on(async {
        let (mut m, mut other) = staged().await;
        did(
            &mut m.owner,
            "rename_entry",
            json!({ "from": "Cenas", "to": "Atos" }),
        )
        .await;
        let pair = json!([{ "from": "Cenas", "to": "Atos" }]);
        assert!(
            named(&other.hear(500).await)
                .iter()
                .any(|p| p["moved"] == pair)
        );
        let heard = m.ana.hear(500).await;
        no_leak(&heard);
        assert!(
            named(&heard).iter().any(|p| p["moved"] == pair),
            "{heard:?}"
        );
        let heard = m.bia.hear(300).await;
        assert!(!json!(heard).to_string().contains("Atos"), "{heard:?}");
        did(&mut m.owner, "delete_entry", json!({ "path": "Atos" })).await;
        assert!(
            named(&other.hear(500).await)
                .iter()
                .any(|p| p["removed"] == json!(["Atos"]))
        );
        let heard = m.ana.hear(500).await;
        no_leak(&heard);
        assert!(
            named(&heard)
                .iter()
                .any(|p| p["removed"] == json!(["Atos"])),
            "{heard:?}"
        );
        let heard = m.bia.hear(300).await;
        assert!(!json!(heard).to_string().contains("Atos"), "{heard:?}");
    });
}

#[test]
fn a_devices_rename_is_followed_by_a_player_too() {
    block_on(async {
        let (mut m, mut other) = staged().await;
        let (state, _) = exchange(&mut m.owner, "sync_state", json!({}), &[]).await;
        let base = state["ok"]["files"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|f| f["path"] == HALL)
            .and_then(|f| f["hash"].as_str())
            .expect("the board is listed")
            .to_owned();
        quiet(&mut m, &mut other).await;
        let to = "Cenas/Fortaleza.canvas";
        did(
            &mut m.owner,
            "sync_rename",
            json!({ "from": HALL, "to": to, "base": base }),
        )
        .await;
        let pair = json!([{ "from": HALL, "to": to }]);
        assert!(
            named(&other.hear(500).await)
                .iter()
                .any(|p| p["moved"] == pair)
        );
        let heard = m.ana.hear(500).await;
        no_leak(&heard);
        assert!(
            named(&heard).iter().any(|p| p["moved"] == pair),
            "{heard:?}"
        );
        let heard = m.bia.hear(300).await;
        assert!(!json!(heard).to_string().contains("Fortaleza"), "{heard:?}");
    });
}
