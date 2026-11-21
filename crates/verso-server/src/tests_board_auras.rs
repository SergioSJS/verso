// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's auras (ADR 0121 item 3's answer 8, built 2026-11-21), against a
//! real server: each aura is served by who sees it (`verso_core::token_aura`)
//! and only with its token. The scene's right half is under the fog. Ana
//! owns `t-ana` (she edits its note), Bia only sees the board:
//!
//! - everyone's aura (`a11a11`, the orc's) reaches both;
//! - the owner's (`b22b22`, Ana's) reaches Ana, never Bia;
//! - the game master's (`c33c33` the orc's, `f70f70` Ana's) reaches neither;
//! - the fogged token's everyone's aura (`e55e55`) reaches neither.
//!
//! On every path a player has: her shadow, its base, the file read. Her move
//! of her own token keeps every aura the game master wrote.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_fog::{element, fog_item, scene};
use crate::tests_board_players::{Copy, PATH, access, edited, exchange, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What Ana is never served.
const ANA_NOT: &[&str] = &["c33c33", "f70f70", "e55e55", "zqhid"];
/// What Bia is never served: Ana's owner aura too.
const BIA_NOT: &[&str] = &["c33c33", "f70f70", "e55e55", "zqhid", "b22b22"];

fn aura(radius: f64, color: &str, seen: &str) -> Value {
    json!({ "radius": radius, "color": color, "seen": seen })
}

fn token(id: &str, file: &str, x: i64, name: &str, auras: Value) -> Value {
    json!({ "id": id, "type": "file", "file": file, "x": x, "y": 100, "width": 50, "height": 50,
        "verso": { "token": { "size": 1, "name": name, "auras": auras, "vision": { "range": 6 } } } })
}

fn nodes() -> Vec<Value> {
    vec![
        scene(),
        token(
            "t-ana",
            "Livre.md",
            100,
            "Heroína",
            json!([aura(3.25, "#b22b22", "owner"), aura(2.0, "#f70f70", "gm")]),
        ),
        token(
            "t-orc",
            "Aberta.md",
            200,
            "Orc",
            json!([aura(4.0, "#c33c33", "gm"), aura(1.0, "#a11a11", "all")]),
        ),
        token(
            "t-hid",
            "Aberta.md",
            600,
            "zqhid",
            json!([aura(2.0, "#e55e55", "all")]),
        ),
    ]
}

fn fog() -> (&'static str, Value) {
    (
        "zqfog1",
        fog_item(1, json!(["rect", "cover", 400, 0, 400, 600])),
    )
}

fn file() -> String {
    let (id, mut f) = fog();
    f["id"] = json!(id);
    json!({ "nodes": nodes(), "edges": [], "verso": { "version": 1, "drawing": [f] } }).to_string()
}

async fn staged() -> (Mesa, Doc) {
    let mut m = mesa().await;
    let ana_id = m.ana_id.clone();
    access(&m, &[(&ana_id, Level::Edit)]);
    let sheet = NodeSet {
        whole: Level::See,
        rows: [(ana_id, Level::Edit)].into_iter().collect(),
    };
    m.r.server.db.access_put(&m.id, "Livre.md", sheet).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = nodes()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}")))
        })
        .collect();
    let (id, f) = fog();
    updates.push(put(&copy.doc, id, 1, 5, &f));
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

fn text_of(read: &Value) -> String {
    read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default()
        .to_owned()
}

#[test]
fn each_aura_reaches_only_who_sees_it_on_every_path() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        for all in ["a11a11", "b22b22", "c33c33", "f70f70", "e55e55"] {
            assert!(text_of(&whole).contains(all), "the game master's: {all}");
        }
        // Ana: her shadow, its base, the file read.
        let (_, ana, _) = join(&mut m.ana, ANA_NOT).await;
        assert!(ana.element("t-hid").is_none(), "under the fog");
        let mine = ana.element("t-ana").expect("her token").to_string();
        assert!(mine.contains("b22b22"), "{mine}");
        let orc = ana.element("t-orc").expect("the orc").to_string();
        assert!(orc.contains("a11a11"), "{orc}");
        crate::tests_board_players::clean("her base", &ana.base(), ANA_NOT);
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), ANA_NOT).await;
            let text = text_of(&read);
            assert!(
                text.contains("b22b22") && text.contains("a11a11"),
                "{cmd}: {text}"
            );
        }
        // Bia: everyone's alone.
        let (joined, bia, _) = join(&mut m.bia, BIA_NOT).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(bia.element("t-ana").is_some(), "Ana's token");
        let orc = bia.element("t-orc").expect("the orc").to_string();
        assert!(orc.contains("a11a11"), "{orc}");
        crate::tests_board_players::clean("her base", &bia.base(), BIA_NOT);
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), BIA_NOT).await;
            assert!(text_of(&read).contains("a11a11"), "{cmd}: {read}");
        }
    });
}

#[test]
fn her_move_of_her_own_token_keeps_every_aura_the_game_master_wrote() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, ANA_NOT).await;
        let c = Copy {
            doc: ana.doc,
            epoch: ana.epoch,
        };
        let mut e = c.element("t-ana").expect("her token");
        e["x"] = json!(150);
        let u = put(&c.doc, "t-ana", 7, 47, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, 7).as_slice()]).unwrap();
        let (r, _) = send(&mut m.ana, &u, ANA_NOT).await;
        assert!(r.get("ok").is_some(), "{r}");
        // The room's token: moved, its auras as he wrote them.
        let (_, room, _) = join(&mut m.owner, &[]).await;
        let t = room.element("t-ana").expect("the token");
        assert_eq!(t["x"], json!(150), "{t}");
        // Nor any other key of the token she was never served (its sight).
        assert_eq!(
            t["customData"]["canvas"]["verso"]["token"]["vision"],
            json!({ "range": 6 }),
            "{t}"
        );
        let auras = &t["customData"]["canvas"]["verso"]["token"]["auras"];
        assert_eq!(
            auras,
            &json!([aura(3.25, "#b22b22", "owner"), aura(2.0, "#f70f70", "gm")])
        );
        // She cannot add one: an aura is the game master's to write.
        let mut e = c.element("t-ana").expect("her token");
        e["customData"]["canvas"]["verso"]["token"]["auras"] = json!([aura(9.0, "#f66f66", "all")]);
        let u = put(&c.doc, "t-ana", 9, 49, &e);
        let (r, _) = send(&mut m.ana, &u, ANA_NOT).await;
        assert!(crate::tests_board_players::refused(&r), "{r}");
    });
}
