// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The real-app test of 2026-11-21, I4: the game master's two drawings
//! inside a scene never reached a player who only sees the board while she
//! had it open (one only after a reload). Against a real server: Bia only
//! sees the board and annotates the scene with a stroke of her own; the
//! game master draws inside the scene; she hears his strokes live.

use serde_json::json;

use crate::access::Level;
use crate::collab_board;
use crate::tests_board_annotations::{drawn, staged, stroke};
use crate::tests_board_players::{access, hear, join, send};

#[test]
fn the_game_masters_strokes_in_a_scene_reach_one_who_only_sees_it_live() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::See)]);
        // Fog over the scene's right part (his strokes lie in the open
        // part), as in the test.
        let mut cover =
            crate::tests_board_fog::fog_item(1, json!(["rect", "cover", 450, 0, 250, 700]));
        cover["frameId"] = json!(null);
        let (sent, _) = send(&mut m.owner, &drawn(&gm, "nevoa", &cover, 1), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (joined, bia, _) = join(&mut m.bia, &[]).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        // Her own stroke first, as in the test.
        let mut mine = stroke(100);
        mine["frameId"] = json!("s");
        let (sent, _) = send(&mut m.bia, &drawn(&bia.doc, "hers", &mine, 1), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let _ = hear(&mut m.bia, 300, &[]).await;
        // The game master draws two strokes inside the scene, each sent as
        // his window sends it: begun, then grown, then done.
        for (id, x) in [("dele1", 200), ("dele2", 300)] {
            for (v, pts) in [
                (1, json!([[0, 0], [5, 5]])),
                (2, json!([[0, 0], [5, 5], [20, 10]])),
                (3, json!([[0, 0], [5, 5], [20, 10], [40, 30]])),
            ] {
                let mut s = stroke(x);
                s["frameId"] = json!("s");
                s["points"] = pts;
                s["index"] = json!(format!("c{x}"));
                let (sent, _) = send(&mut m.owner, &drawn(&gm, id, &s, v), &[]).await;
                assert!(sent.get("ok").is_some(), "{sent}");
            }
        }
        let heard = hear(&mut m.bia, 1200, &[]).await;
        bia.take(&heard);
        let all = collab_board::elements(&bia.doc);
        for id in ["dele1", "dele2"] {
            assert_eq!(
                all.get(id)
                    .and_then(|e| e["points"].as_array())
                    .map(Vec::len),
                Some(4),
                "{id} live: {:?}",
                all.keys().collect::<Vec<_>>()
            );
        }
        let told = all["dele1"]["version"].as_i64().unwrap_or_default();
        // He covers it and reveals it again: it goes from her board (her
        // window deletes it one version on) and comes back above that.
        for (id, n, op) in [
            ("nevoa2", 2, json!(["rect", "cover", 150, 50, 250, 200])),
            ("nevoa3", 3, json!(["rect", "reveal", 150, 50, 250, 200])),
        ] {
            let item = crate::tests_board_fog::fog_item(n, op);
            let (sent, _) = send(&mut m.owner, &drawn(&gm, id, &item, 1), &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let heard = hear(&mut m.bia, 1200, &[]).await;
            bia.take(&heard);
            let now = collab_board::elements(&bia.doc);
            if n == 2 {
                assert!(!now.contains_key("dele1"), "hidden under the fog");
            }
        }
        let back = collab_board::elements(&bia.doc);
        let again = back
            .get("dele1")
            .and_then(|e| e["version"].as_i64())
            .unwrap_or_default();
        assert!(again > told + 1, "back at {again}, told {told} before");
    });
}
