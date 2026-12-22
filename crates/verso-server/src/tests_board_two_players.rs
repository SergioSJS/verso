// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Two players at a dark table with the game master in the board's room
//! (the real-device test of 2026-11-22, the Catacumba): Ana carries a
//! flickering torch, Bia has darkvision and no light; they stand two
//! cells apart in one room. Each is served the other's token — in her sight
//! and lit — and each moves her own token with him in the room. A wall the
//! game master makes a door, then opens, lets their sight through it.

use serde_json::{Value, json};
use yrs::Doc;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, access, edited, hear, join, send};
use crate::tests_board_vision::{element, nodes};
use crate::tests_campaign::{Mesa, mesa};

/// What a player is never served of the lighting or the walls.
const NEVER: &[&str] = &[
    "zqlamp",
    "\"lights\"",
    "\"bright\"",
    "\"dim\"",
    "\"flicker\"",
    "darkvision",
    "zqwall",
    "\"segments\"",
];

/// The scene of `tests_board_vision` made dark, `t-ana` (Livre.md, Ana's
/// and Bia's sheet) with a torch, `t-bia` (Aberta.md: nobody's to move)
/// two cells off with darkvision.
pub(crate) fn board() -> Vec<Value> {
    let mut all = nodes(&json!({}));
    for n in &mut all {
        if n["id"] == "s" {
            n["verso"]["scene"]["light"] = json!("dark");
            // A lamp beyond the wall, by the orc.
            n["verso"]["scene"]["lights"] =
                json!([{ "id": "zqlamp", "x": 620, "y": 200, "bright": 60, "dim": 120 }]);
        }
        // The orc no player's to move (in `tests_board_vision` it is of
        // `Aberta.md`, Bia's sheet here).
        if n["id"] == "t-orc" {
            n["file"] = json!("Mundo Zq/Cripta Zq.md");
        }
        if n["id"] == "t-ana" {
            n["verso"]["token"]["light"] = json!({ "bright": 60, "dim": 120, "flicker": true });
        }
    }
    // Unlit: a card in the corridor past the lower wall, within her
    // darkvision, and one far beyond it.
    all.push(json!({ "id": "corredor", "type": "text", "text": "corredor", "x": 410, "y": 300, "width": 20, "height": 20 }));
    all.push(json!({ "id": "zqlonge", "type": "text", "text": "zqlonge", "x": 760, "y": 360, "width": 20, "height": 20 }));
    all.push(json!({ "id": "t-bia", "type": "file", "file": "Aberta.md", "x": 80, "y": 260, "width": 40, "height": 40,
        "verso": { "token": { "size": 1, "name": "Bia", "vision": { "darkvision": 360 } } } }));
    all
}

/// The game master's window: the board drawn into its room.
async fn gm_draws(m: &mut Mesa) -> Doc {
    let (_, gm, _) = join(&mut m.owner, &[]).await;
    let mut ups: Vec<Vec<u8>> = board()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            put(
                &gm.doc,
                n["id"].as_str().unwrap(),
                1,
                5,
                &element(n, &format!("a{i}")),
            )
        })
        .collect();
    ups.push(crate::tests_board_players::seeded(&gm.doc));
    let seed = yrs::merge_updates_v1(ups.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    gm.doc
}

/// The table: Ana and Bia only see the board; Ana edits `Livre.md`
/// (`t-ana`), Bia `Aberta.md` (`t-bia`); the game master draws the board
/// into its room (`staged_dark`), or keeps it on a synced copy of his own
/// and never joins it (`staged_alone`).
pub(crate) async fn staged_alone() -> Mesa {
    let mut m = mesa().await;
    let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
    access(&m, &[]);
    for (note, who) in [("Livre.md", ana_id), ("Aberta.md", bia_id)] {
        let sheet = NodeSet {
            whole: Level::See,
            rows: [(who, Level::Edit)].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, note, sheet).unwrap();
    }
    crate::campaign::forget(&m.r.server, &m.id);
    let file = json!({ "nodes": board(), "edges": [] }).to_string();
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    m
}

/// The board with Bia's token as the maintainer re-added it on 2026-11-22:
/// no vision of its own (in the dark she sees what is lit).
fn without_darkvision(all: &mut [Value]) {
    for n in all.iter_mut() {
        if n["id"] == "t-bia"
            && let Some(t) = n["verso"]["token"].as_object_mut()
        {
            t.remove("vision");
        }
    }
}

pub(crate) async fn staged_dark() -> (Mesa, Doc) {
    let mut m = staged_alone().await;
    let gm = gm_draws(&mut m).await;
    (m, gm)
}

#[test]
fn two_players_in_one_dark_room_see_each_other_and_move_their_own() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged_dark().await;
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        let (joined, bia, _) = join(&mut m.bia, NEVER).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(
            ana.element("t-bia").is_some(),
            "Ana sees Bia, lit by her torch"
        );
        assert!(
            bia.element("t-ana").is_some(),
            "Bia sees Ana, by her darkvision and the torch"
        );
        // Bia moves the token of her sheet with the game master in the room.
        let mut e = bia.element("t-bia").unwrap();
        e["x"] = json!(120);
        let u = put(&bia.doc, "t-bia", 7, 47, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&bia.doc, 1).as_slice()]).unwrap();
        let (got, _) = send(&mut m.bia, &u, NEVER).await;
        assert!(got.get("ok").is_some(), "{got}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        ana.take(&heard);
        assert_eq!(
            ana.element("t-bia").map(|e| e["x"].clone()),
            Some(json!(120)),
            "Ana sees Bia's move"
        );
    });
}

#[test]
fn a_wall_the_game_master_makes_a_door_and_opens_lets_their_sight_through() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        // A wall opened as if it were a door stays a wall.
        let opened = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqwall2", "open": true, "locked": false } }),
            )
            .await;
        assert!(opened.get("ok").is_some(), "{opened}");
        let (_, bia, _) = join(&mut m.bia, NEVER).await;
        assert!(bia.element("t-orc").is_none(), "behind the wall");
        assert!(bia.element("corredor").is_none(), "behind the wall");
        // The lower wall made a door (Paredes), shut, then opened.
        let mut sc = board().remove(0);
        sc["verso"]["scene"]["walls"]["segments"][1]["door"] = json!({});
        let u = put(&gm, "s", 2, 9, &element(&sc, "a0"));
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        for open in [false, true] {
            let r = m
                .owner
                .call(
                    "table_doors_edit",
                    json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqwall2", "open": open, "locked": false } }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let heard = hear(&mut m.bia, 800, &["\"segments\"", "zqwall"]).await;
        let bia = follow(bia, &heard, &mut m).await;
        assert!(
            bia.element("t-orc").is_some(),
            "through the opened door: {:?}",
            heard.iter().map(|e| e["event"].clone()).collect::<Vec<_>>()
        );
        // Her darkvision past the door (the live report of 2026-11-22): the
        // unlit corridor within its reach, never beyond it.
        assert!(
            bia.element("corredor").is_some(),
            "the unlit corridor, within her darkvision"
        );
        assert!(
            bia.element("zqlonge").is_none(),
            "unlit, past her darkvision"
        );
    });
}

/// Her copy after what she heard; joined again when her shadow closed.
async fn follow(c: Copy, heard: &[Value], m: &mut Mesa) -> Copy {
    if heard.iter().any(|e| e["event"] == "collab-closed") {
        return join(&mut m.bia, NEVER).await.1;
    }
    c.take(heard);
    c
}

/// The board a window in a shadow draws of the file (`meta.base`).
fn base_of(c: &Copy) -> Value {
    serde_json::from_str(&c.base()).expect("a base")
}

fn node_of(canvas: &Value, id: &str) -> Option<Value> {
    canvas["nodes"]
        .as_array()?
        .iter()
        .find(|n| n["id"] == id)
        .cloned()
}

/// The game master on a synced copy of the folder (the desktop app, the
/// real-device test of 2026-11-22): he never joins the board's room, and
/// his saves reach the server as the device's puts. The players alone in
/// the room are served the file with the room laid over it: each other's
/// tokens, her move; and his save, drawn again.
#[test]
fn players_with_the_game_master_on_a_synced_copy_are_served_his_saves_and_each_other() {
    crate::tests::block_on(async {
        let mut m = staged_alone().await;
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        let (_, bia, _) = join(&mut m.bia, NEVER).await;
        assert!(node_of(&base_of(&bia), "t-ana").is_some(), "Bia sees Ana");
        assert!(node_of(&base_of(&ana), "t-bia").is_some(), "Ana sees Bia");
        // Ana moves her token a cell: Bia's board follows.
        let mut e = element(&node_of(&base_of(&ana), "t-ana").unwrap(), "a4");
        e["x"] = json!(120);
        let u = put(&ana.doc, "t-ana", 2, 42, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, 1).as_slice()]).unwrap();
        let (got, mut mine) = send(&mut m.ana, &u, NEVER).await;
        assert!(got.get("ok").is_some(), "{got}");
        mine.extend(hear(&mut m.ana, 400, NEVER).await);
        ana.take(&mine);
        let heard = hear(&mut m.bia, 600, NEVER).await;
        bia.take(&heard);
        assert_eq!(
            bia.element("t-ana").map(|e| e["x"].clone()),
            Some(json!(120))
        );
        assert!(
            node_of(&base_of(&bia), "s").is_some(),
            "the scene stays hers"
        );
        // Her window makes the file of it: written.
        let (got, _) = crate::tests_board_players::exchange(
            &mut m.ana,
            "collab_canvas",
            json!({ "path": PATH, "at": crate::tests_board_players::sv(&ana.doc), "json": crate::tests_board_players::canvas_of(&ana.doc).to_string() }),
            NEVER,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let mut file = Value::Null;
        for _ in 0..40 {
            file = crate::tests_board_players::disk(&mut m).await;
            if node_of(&file, "t-ana").is_some_and(|n| n["x"] == json!(120)) {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert_eq!(node_of(&file, "t-ana").unwrap()["x"], json!(120), "{file}");
        // His synced copy saves the scene dim: put by his device.
        let was = m.owner.call("read_text", json!({ "path": PATH })).await;
        let old = was["ok"]["text"]
            .as_str()
            .unwrap_or_default()
            .as_bytes()
            .to_vec();
        for n in file["nodes"].as_array_mut().unwrap() {
            if n["id"] == "s" {
                n["verso"]["scene"]["light"] = json!("dim");
            }
        }
        let bytes = file.to_string().into_bytes();
        let put = m
            .owner
            .call(
                "sync_put",
                json!({ "path": PATH, "offset": 0, "size": bytes.len(), "hash": crate::sync::sha256(&bytes),
                    "base": crate::sync::sha256(&old), "data": STANDARD.encode(&bytes) }),
            )
            .await;
        assert!(put.get("ok").is_some(), "{put}");
        // Her window is told to draw the board again: the dim scene, her
        // move, Ana's token.
        let heard = hear(&mut m.bia, 600, NEVER).await;
        assert!(
            heard.iter().any(|e| e["event"] == "collab-closed"),
            "{heard:?}"
        );
        let (_, bia, _) = join(&mut m.bia, NEVER).await;
        let base = base_of(&bia);
        let sc = node_of(&base, "s").expect("the scene");
        assert_eq!(sc["verso"]["scene"]["gloom"], json!(1), "{sc}");
        assert_eq!(
            node_of(&base, "t-ana").map(|n| n["x"].clone()),
            Some(json!(120))
        );
    });
}

#[test]
fn bia_with_no_darkvision_sees_ana_lit_by_her_torch_in_the_same_room() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        // Bia's token as re-added: no vision of its own.
        let mut all = board();
        without_darkvision(&mut all);
        let bia_node = all.iter().find(|n| n["id"] == "t-bia").unwrap().clone();
        let u = put(&gm, "t-bia", 2, 9, &element(&bia_node, "z9"));
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, bia, _) = join(&mut m.bia, NEVER).await;
        assert!(
            bia.element("t-ana").is_some(),
            "Ana's torch lights Ana: Bia sees her"
        );
        assert!(
            bia.element("corredor").is_none(),
            "the unlit corridor stays dark to her"
        );
    });
}

/// Two players who walked apart see each other again when one walks back
/// into the other's sight by herself (the play test of 2026-12-22): each of
/// her steps left its entry in the room, and one old place out of the
/// other's sight kept her token from her for good, a reload included, until
/// the game master touched it.
#[test]
fn a_player_who_walks_into_anothers_sight_is_seen_with_no_help_of_the_game_masters() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        // Bia's token past the wall, out of Ana's sight.
        let mut e = crate::collab_board::elements(&gm)["t-bia"].clone();
        e["x"] = json!(600);
        e["y"] = json!(300);
        e["customData"]["canvas"]["x"] = json!(600);
        e["customData"]["canvas"]["y"] = json!(300);
        let u = put(&gm, "t-bia", 2, 9, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "d1", "open": true, "locked": false } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        assert!(ana.element("t-bia").is_none(), "past the wall");
        for (i, (x, y)) in [(480, 180), (320, 180), (240, 180)].into_iter().enumerate() {
            let (_, bia, _) = join(&mut m.bia, NEVER).await;
            let mut e = bia.element("t-bia").expect("her own token");
            e["x"] = json!(x);
            e["y"] = json!(y);
            let n = 7 + i as i64;
            let u = put(&bia.doc, "t-bia", n, 40 + n, &e);
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&bia.doc, n).as_slice()]).unwrap();
            let (got, _) = send(&mut m.bia, &u, NEVER).await;
            assert!(got.get("ok").is_some(), "step {i}: {got}");
        }
        // Who only sees follows at the readers' pace.
        let _ = hear(&mut m.ana, 600, NEVER).await;
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        assert_eq!(
            ana.element("t-bia").map(|e| e["x"].clone()),
            Some(json!(240)),
            "Ana sees Bia, come into her torch's light"
        );
        // Each step took the last one's entry away: the room does not grow.
        let (_, whole, _) = join(&mut m.owner, &[]).await;
        let kept = {
            use yrs::{Map, Transact};
            let map = whole.doc.get_or_insert_map("elements");
            let txn = whole.doc.transact();
            let of =
                |k: &str| crate::collab_board::parse_key(k).is_some_and(|(i, _, _)| i == "t-bia");
            map.keys(&txn).filter(|k| of(k)).count()
        };
        assert_eq!(kept, 1);
    });
}
