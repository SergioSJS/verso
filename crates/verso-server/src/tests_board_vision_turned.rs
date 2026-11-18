// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision turned on while the table plays (ADR 0121 item 10, the QA
//! server's finding of 2026-11-18): a scene without vision, the game master
//! and a player in its room; the game master turns vision on — by the
//! scene's dialog (a room update of the scene's node) or by the board's file
//! changed on disk — and, with nobody joining again, his token view answers
//! and the player's next room message carries her sight.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, hear, join, send};
use crate::tests_board_vision::{SHUT, element, scene, served_fog, staged};

/// Whatever she was told, laid into her copy; a closed shadow joined again
/// (as her window does), so her copy is what she is served now.
async fn follow(m: &mut crate::tests_campaign::Mesa, ana: Copy) -> (Copy, bool) {
    let heard = hear(&mut m.ana, 800, &[]).await;
    if heard.iter().any(|e| e["event"] == "collab-closed") {
        let (_, again, _) = join(&mut m.ana, &[]).await;
        return (again, true);
    }
    ana.take(&heard);
    (ana, false)
}

fn sight_of(c: &Copy) -> Value {
    served_fog(c)["sight"].clone()
}

async fn views(m: &mut crate::tests_campaign::Mesa) -> (Value, Value) {
    let one = m
        .owner
        .call(
            "table_sight_view",
            json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
        )
        .await;
    let all = m
        .owner
        .call("table_sight_view", json!({ "board": PATH, "scene": "s" }))
        .await;
    (one, all)
}

#[test]
fn vision_turned_on_in_the_room_takes_effect_with_nobody_joining_again() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert!(ana.element("t-orc").is_some(), "no vision: the orc served");
        let (one, _) = views(&mut m).await;
        assert!(one.get("err").is_some(), "no vision yet: {one}");
        hear(&mut m.ana, 200, &[]).await;
        // The scene's dialog writes the scene's node: vision on.
        let u = put(&gm, "s", 2, 6, &element(&scene(&json!({})), "a0"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (ana, again) = follow(&mut m, ana).await;
        assert!(!again, "her shadow follows, not closed");
        let (one, all) = views(&mut m).await;
        assert!(one["ok"]["sight"].is_string(), "his token view: {one}");
        assert!(all["ok"]["sight"].is_string(), "the players' sight: {all}");
        // Told as a change of the room (her shadow did not close): her
        // sight in the scene's node, the orc behind the wall gone.
        assert!(
            sight_of(&ana).is_string(),
            "her sight: {}",
            served_fog(&ana)
        );
        assert!(ana.element("t-orc").is_none(), "behind the wall now");
    });
}

#[test]
fn vision_turned_on_in_the_file_on_disk_takes_effect_with_nobody_joining_again() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(Value::Null).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        hear(&mut m.ana, 200, &[]).await;
        // The board's file written anew (another device's sync, the game
        // master's own folder synced to the server): the scene with vision.
        let read = m.owner.call("read_text", json!({ "path": PATH })).await;
        let text = crate::tests_board_vision::text_of(&read);
        let mut file: Value = serde_json::from_str(&text).expect("the board's file");
        for n in file["nodes"].as_array_mut().unwrap() {
            if n["id"] == "s" {
                n["verso"]["scene"]["vision"] = json!({});
            }
        }
        let state = m.owner.call("sync_state", json!({})).await;
        let base = state["ok"]["files"]
            .as_array()
            .and_then(|f| f.iter().find(|f| f["path"] == PATH))
            .map(|f| f["hash"].clone())
            .unwrap_or(Value::Null);
        let bytes = file.to_string().into_bytes();
        let wrote = m
            .owner
            .call(
                "sync_put",
                json!({ "path": PATH, "offset": 0, "size": bytes.len(), "hash": crate::sync::sha256(&bytes),
                    "base": base, "data": STANDARD.encode(&bytes) }),
            )
            .await;
        assert_eq!(wrote["ok"]["done"], true, "{wrote}");
        hear(&mut m.owner, 300, &[]).await;
        // No edit waited: the room closed, her window joins again — a room
        // no window of the whole board drew in (his window is on his own
        // folder), its scenes read from the file.
        let (ana, again) = follow(&mut m, ana).await;
        assert!(again, "the room closed by the change on disk");
        // Her window draws the file she is served: the scene with her sight,
        // nothing behind the wall.
        let base: Value = serde_json::from_str(&ana.base()).expect("her base");
        let s = base["nodes"]
            .as_array()
            .and_then(|n| n.iter().find(|n| n["id"] == "s"))
            .expect("the scene");
        assert!(s["verso"]["scene"]["fog"]["sight"].is_string(), "{s}");
        crate::tests_board_players::clean("her base", &ana.base(), SHUT);
        let (one, all) = views(&mut m).await;
        assert!(one["ok"]["sight"].is_string(), "his token view: {one}");
        assert!(all["ok"]["sight"].is_string(), "the players' sight: {all}");
    });
}
