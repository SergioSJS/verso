// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board no window of the game master's drew into its room (the
//! real-phone test of 2026-11-22: the players on it before him), against a
//! real server. The room holds none of the file then — only what players
//! changed over it — and a player is served the file with the room laid
//! over, never the room alone: in a dark scene her torch's light and what
//! it shows (her board was all black), and after her own move the scene
//! and the rest of the board still (it went all white, her token alone).
//! The game master joining later draws the whole file in, her move kept,
//! and the file written from his window keeps every node and every key.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::collab_board::{self, tests::put};
use crate::tests_board_players::{
    Copy, PATH, access, canvas_of, clean, disk, edited, exchange, hear, join, seeded, send, sv,
};
use crate::tests_board_vision::{SHUT, element, nodes};
use crate::tests_campaign::{Mesa, Win, mesa};

/// What a player is never served of the lighting (`tests_board_light`).
const LIGHTING: &[&str] = &[
    "\"lights\"",
    "\"light\"",
    "\"bright\"",
    "\"dim\"",
    "\"flicker\"",
];

fn canaries() -> Vec<&'static str> {
    let mut all = SHUT.to_vec();
    all.extend(LIGHTING);
    all
}

/// The board of `tests_board_vision` made dark, `t-ana` (Livre.md) with a
/// flickering torch, a card in its reach.
fn board() -> Vec<Value> {
    let mut all = nodes(&json!({}));
    for n in &mut all {
        if n["id"] == "s" {
            n["verso"]["scene"]["light"] = json!("dark");
        }
        if n["id"] == "t-ana" {
            n["verso"]["token"]["light"] = json!({ "bright": 60, "dim": 120, "flicker": true });
        }
    }
    all.push(json!({ "id": "perto", "type": "text", "text": "perto", "x": 160, "y": 240, "width": 40, "height": 40 }));
    all
}

/// The table: Ana edits the board, Bia only sees it; both edit `Livre.md`.
/// No window of the game master's opens the board.
pub(crate) async fn alone() -> Mesa {
    let m = mesa().await;
    let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
    access(&m, &[(&ana_id, Level::Edit)]);
    let sheet = NodeSet {
        whole: Level::See,
        rows: [(ana_id, Level::Edit), (bia_id, Level::Edit)]
            .into_iter()
            .collect(),
    };
    m.r.server.db.access_put(&m.id, "Livre.md", sheet).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let file = json!({ "nodes": board(), "edges": [] }).to_string();
    let mut m = m;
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

/// The scene as her base serves it.
fn scene_of(c: &Copy) -> Value {
    node_of(&base_of(c), "s").expect("the scene in her base")["verso"]["scene"].clone()
}

/// Whether the square at a board point is set in the served bits `g[key]`.
fn bit_at(g: &Value, key: &str, (x, y): (f64, f64)) -> bool {
    let Some(bits) = g[key].as_str() else {
        return false;
    };
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).expect("raster");
    let mask =
        json!({ "v": 1, "step": g["step"], "cols": g["cols"], "rows": g["rows"], "bits": bits });
    let on = verso_core::board_fog::start_of(Some(&mask), &ra);
    verso_core::board_vision::square_at(&ra, [x, y]).is_some_and(|(c, r)| on.get(c, r))
}

/// What she must be served of the dark scene with her token at `(x, y)`:
/// the scene, its darkness, her torch's glow and her sight around her token
/// (not past the wall), the card in its reach, nothing of the lighting.
fn lit_around(c: &Copy, (x, y): (f64, f64), who: &str) {
    let sc = scene_of(c);
    assert_eq!(sc["gloom"], json!(2), "{who}: the darkness level: {sc}");
    let mid = (x + 20.0, y + 20.0);
    assert!(
        bit_at(&sc["glow"], "lit", mid),
        "{who}: her torch's glow: {sc}"
    );
    assert!(bit_at(&sc["fog"], "sight", mid), "{who}: her sight: {sc}");
    // Its bright core goes with her token: 50 units left of its centre,
    // never 70 to its right.
    assert!(
        bit_at(&sc["glow"], "core", (x - 30.0, y + 20.0)),
        "{who}: its core: {sc}"
    );
    assert!(
        !bit_at(&sc["glow"], "core", (x + 90.0, y + 20.0)),
        "{who}: where it was: {sc}"
    );
    assert!(
        !bit_at(&sc["fog"], "sight", (600.0, 200.0)),
        "{who}: never past the wall"
    );
    assert!(
        node_of(&base_of(c), "perto").is_some(),
        "{who}: the lit card"
    );
    assert!(
        node_of(&base_of(c), "dark").is_none(),
        "{who}: the card past the wall"
    );
    clean(who, &c.base(), &canaries());
}

/// Her window's element of `t-ana` at `(x, y)`, drawn from her base or her
/// shadow (once the room holds her token).
fn token_at(c: &Copy, (x, y): (i64, i64)) -> Value {
    let mut e = c
        .element("t-ana")
        .unwrap_or_else(|| element(&node_of(&base_of(c), "t-ana").expect("her token"), "a4"));
    e["x"] = json!(x);
    e["y"] = json!(y);
    e
}

/// Her move of her token to `to`: the answer, and what her window heard
/// meanwhile.
async fn moves(win: &mut Win, c: &Copy, to: (i64, i64), v: i64) -> (Value, Vec<Value>) {
    let u = put(&c.doc, "t-ana", v, 40 + v, &token_at(c, to));
    let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, v).as_slice()]).unwrap();
    send(win, &u, &canaries()).await
}

#[test]
fn a_reader_alone_on_a_dark_board_is_served_her_torch_and_her_sight() {
    crate::tests::block_on(async {
        let mut m = alone().await;
        let (joined, bia, _) = join(&mut m.bia, &canaries()).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        lit_around(&bia, (160.0, 180.0), "the reader");
        let (joined, ana, _) = join(&mut m.ana, &canaries()).await;
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");
        lit_around(&ana, (160.0, 180.0), "the editor");
    });
}

#[test]
fn her_move_alone_keeps_the_board_and_the_game_master_joining_later_writes_it_whole() {
    crate::tests::block_on(async {
        let mut m = alone().await;
        let (_, bia, _) = join(&mut m.bia, &canaries()).await;
        // One cell left: taken.
        let (got, mut heard) = moves(&mut m.bia, &bia, (120, 180), 2).await;
        assert!(got.get("ok").is_some(), "her own token: {got}");
        heard.extend(hear(&mut m.bia, 800, &canaries()).await);
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-closed"),
            "{heard:?}"
        );
        bia.take(&heard);
        // Her board as her window holds it: the file she was served, her
        // token's move laid over, and her light gone with her.
        assert_eq!(
            bia.element("t-ana").map(|e| e["x"].clone()),
            Some(json!(120))
        );
        lit_around(&bia, (120.0, 180.0), "after her move");
        // Her window joins again (a reload): the same.
        let (_, bia, _) = join(&mut m.bia, &canaries()).await;
        assert_eq!(
            bia.element("t-ana").map(|e| e["x"].clone()),
            Some(json!(120))
        );
        lit_around(&bia, (120.0, 180.0), "after a reload");
        assert!(node_of(&base_of(&bia), "s").is_some(), "the scene");
        // Her window makes the file of what it holds: her token's place.
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": canvas_of(&bia.doc).to_string() }),
            &canaries(),
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = m.bia.call("collab_save", json!({ "path": PATH })).await;
        // The game master opens the board: his window draws the file the
        // room was made from into it (as the board's `seed` does).
        let (_, gm, _) = join(&mut m.owner, &[]).await;
        assert!(
            collab_board::elements(&gm.doc).len() <= 1,
            "the room holds her move alone"
        );
        let mut drew: Vec<Vec<u8>> = board()
            .iter()
            .enumerate()
            .map(|(i, n)| {
                let id = n["id"].as_str().unwrap();
                put(&gm.doc, id, 1, 5, &element(n, &format!("a{i}")))
            })
            .collect();
        drew.push(seeded(&gm.doc));
        let seed = yrs::merge_updates_v1(drew.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &seed, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // The whole board in his window, her token where she put it.
        let els = collab_board::elements(&gm.doc);
        for n in board() {
            assert!(
                els.contains_key(n["id"].as_str().unwrap()),
                "{} in the room",
                n["id"]
            );
        }
        assert_eq!(els["t-ana"]["x"], json!(120), "her move: {}", els["t-ana"]);
        // He moves a card: the file written keeps every node, her move,
        // and every key of her token and of the scene she was not served.
        let mut far = els["dark"].clone();
        far["x"] = json!(520);
        let u = put(&gm.doc, "dark", 2, 7, &far);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm.doc, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (got, _) = exchange(
            &mut m.owner,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&gm.doc), "json": canvas_of(&gm.doc).to_string() }),
            &[],
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let saved = m.owner.call("collab_save", json!({ "path": PATH })).await;
        assert!(saved.get("ok").is_some(), "{saved}");
        let file = disk(&mut m).await;
        let mut ids: Vec<String> = file["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|n| n["id"].as_str().unwrap().to_owned())
            .collect();
        ids.sort();
        let mut want: Vec<String> = board()
            .iter()
            .map(|n| n["id"].as_str().unwrap().to_owned())
            .collect();
        want.sort();
        assert_eq!(ids, want, "{file}");
        let hers = node_of(&file, "t-ana").unwrap();
        assert_eq!(hers["x"], json!(120), "{hers}");
        assert_eq!(
            hers["verso"]["token"]["light"],
            json!({ "bright": 60, "dim": 120, "flicker": true }),
            "her torch: {hers}"
        );
        let scene = node_of(&file, "s").unwrap();
        assert_eq!(scene["verso"]["scene"]["light"], json!("dark"), "{scene}");
        assert!(scene.to_string().contains("zqwall1"), "{scene}");
        assert_eq!(node_of(&file, "dark").unwrap()["x"], json!(520));
    });
}
