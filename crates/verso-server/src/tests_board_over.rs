// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player who edits the board sets a card down where a hidden group or
//! scene stands (decided 2026-12-23), against a real server: it is taken,
//! she goes on seeing it, and nothing she is answered or hears says that
//! something is there — the refusal it was, "an element they would not
//! see", drew the hidden group's outline for whoever tried square by
//! square. The game master moves it, and it is hidden with the rest.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::tests_board_players::{
    Copy, PATH, access, canvas_of, disk, edited, exchange, hear, join, node, seeded, send, sv,
};
use crate::tests_campaign::{Mesa, Win, mesa};

/// What only the hidden holds, and the server's own word on her card.
const HIDDEN: &[&str] = &[
    "zqgrupo",
    "zqplano",
    "zqcripta",
    "zqtesouro",
    "\"over\"",
    "\"secret\"",
];

fn board() -> Value {
    json!({ "nodes": [
        { "id": "livre", "type": "text", "text": "livre", "x": 0, "y": 0, "width": 200, "height": 100 },
        { "id": "g1", "type": "group", "label": "zqgrupo", "x": 1000, "y": 0, "width": 400, "height": 400,
          "verso": { "secret": true } },
        { "id": "p1", "type": "text", "text": "zqplano", "x": 1050, "y": 50, "width": 100, "height": 40 },
        { "id": "s1", "type": "group", "label": "zqcripta", "x": 2000, "y": 0, "width": 400, "height": 400,
          "verso": { "secret": true, "scene": { "version": 1, "fogged": true, "grid": { "size": 40 } } } },
        { "id": "p2", "type": "text", "text": "zqtesouro", "x": 2050, "y": 50, "width": 100, "height": 40 },
    ], "edges": [] })
}

fn card(id: &str, words: &str, (x, y): (i64, i64)) -> Value {
    json!({ "type": "embeddable", "index": format!("c-{id}"), "x": x, "y": y, "width": 100, "height": 40,
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": id, "type": "text", "text": words,
            "x": x, "y": y, "width": 100, "height": 40 } } })
}

/// The table, the board made; Ana edits it, Bia only sees it.
async fn staged() -> Mesa {
    let mut m = mesa().await;
    let ana_id = m.ana_id.clone();
    access(&m, &[(&ana_id, Level::Edit)]);
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(board().to_string()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    m
}

/// The game master's window draws the board in, each card in its frame.
async fn drawn(m: &mut Mesa) -> Copy {
    let (_, gm, _) = join(&mut m.owner, &[]).await;
    let mut all: Vec<Vec<u8>> = Vec::new();
    for (i, n) in board()["nodes"].as_array().unwrap().iter().enumerate() {
        let mut e = json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
            "index": format!("a{i}"), "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
        match n["id"].as_str().unwrap() {
            "p1" => e["frameId"] = json!("g1"),
            "p2" => e["frameId"] = json!("s1"),
            "g1" | "s1" => {
                e["type"] = json!("frame");
                e["name"] = n["label"].clone();
            }
            _ => {}
        }
        all.push(put(&gm.doc, n["id"].as_str().unwrap(), 1, 5, &e));
    }
    all.push(seeded(&gm.doc));
    let u = yrs::merge_updates_v1(all.iter().map(Vec::as_slice)).unwrap();
    assert!(send(&mut m.owner, &u, &[]).await.0.get("ok").is_some());
    gm
}

/// `id` put by a window; the answer, and what it heard since.
async fn puts(win: &mut Win, c: &Copy, (id, v): (&str, i64), e: &Value, never: &[&str]) -> Value {
    let u = put(&c.doc, id, v, 40 + v, e);
    let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, v).as_slice()]).unwrap();
    let (r, heard) = send(win, &u, never).await;
    c.take(&heard);
    c.take(&hear(win, 500, never).await);
    r
}

#[test]
fn her_card_over_something_hidden_is_taken_and_says_nothing_of_it() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let gm = drawn(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, HIDDEN).await;
        let (seen, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), HIDDEN).await;
        assert_eq!(seen["ok"]["read_only"], true, "{seen}");
        // Over the hidden group, over the hidden scene, across its edge, and
        // a stroke over it: each as anywhere on the board.
        for (id, at) in [
            ("c1", (1150, 200)),
            ("c2", (2150, 200)),
            ("c3", (1950, 300)),
        ] {
            let words = format!("dela-{id}");
            let r = puts(&mut m.ana, &ana, (id, 3), &card(id, &words, at), HIDDEN).await;
            assert!(r.get("ok").is_some(), "{id}: {r}");
            assert!(ana.has_text(&words), "{id} stays with her");
        }
        let pen = json!({ "type": "freedraw", "x": 2100, "y": 100, "width": 50, "height": 10, "index": "d1",
            "points": [[0, 0], [50, 10]], "strokeWidth": 2 });
        let r = puts(&mut m.ana, &ana, ("pen", 3), &pen, HIDDEN).await;
        assert!(r.get("ok").is_some(), "{r}");
        let told = hear(&mut m.bia, 600, HIDDEN).await;
        assert!(json!(told).to_string().contains("collab-update"));
        // She goes on with it: moved over the group, reworded, taken off.
        let mut moved = card("c1", "dela-c1 outra", (1250, 300));
        moved["customData"]["canvas"]["color"] = json!("4");
        let r = puts(&mut m.ana, &ana, ("c1", 5), &moved, HIDDEN).await;
        assert!(r.get("ok").is_some(), "{r}");
        let mut off = card("c3", "dela-c3", (1950, 300));
        off["isDeleted"] = json!(true);
        let r = puts(&mut m.ana, &ana, ("c3", 6), &off, HIDDEN).await;
        assert!(r.get("ok").is_some(), "{r}");
        // Who joins since is served it, and nothing else.
        let (_, again, _) = join(&mut m.ana, HIDDEN).await;
        assert!(again.has_text("dela-c1 outra") && again.has_text("dela-c2"));
        assert!(again.element("pen").is_some());
        // The game master takes her card into the group: hidden with it.
        gm.take(&hear(&mut m.owner, 300, &[]).await);
        let mut his = gm.element("c1").expect("her card");
        his["x"] = json!(1100);
        his["frameId"] = json!("g1");
        let r = puts(&mut m.owner, &gm, ("c1", 9), &his, &[]).await;
        assert!(r.get("ok").is_some(), "{r}");
        again.take(&hear(&mut m.ana, 600, HIDDEN).await);
        assert!(!again.has_text("dela-c1"), "his now, and hidden");
        assert!(again.has_text("dela-c2"));
    });
}

#[test]
fn the_file_keeps_it_hers_whoever_writes_it() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        // Alone: her window draws what it was served, and writes the file.
        let (_, ana, _) = join(&mut m.ana, HIDDEN).await;
        let base: Value = serde_json::from_str(&ana.base()).unwrap();
        assert_eq!(base["nodes"].as_array().unwrap().len(), 1, "{base}");
        let u = yrs::merge_updates_v1([
            put(&ana.doc, "livre", 1, 5, &card("livre", "livre", (0, 0))).as_slice(),
            seeded(&ana.doc).as_slice(),
        ])
        .unwrap();
        let r = send(&mut m.ana, &u, HIDDEN).await.0;
        assert!(r.get("ok").is_some(), "{r}");
        for (id, at) in [("c1", (1150, 200)), ("c2", (2150, 200))] {
            let e = card(id, &format!("dela-{id}"), at);
            let r = puts(&mut m.ana, &ana, (id, 3), &e, HIDDEN).await;
            assert!(r.get("ok").is_some(), "{id}: {r}");
        }
        let made = canvas_of(&ana.doc).to_string();
        let args = json!({ "path": PATH, "at": sv(&ana.doc), "json": made });
        let (given, _) = exchange(&mut m.ana, "collab_canvas", args, HIDDEN).await;
        assert!(given.get("ok").is_some(), "{given}");
        let (saved, _) = exchange(&mut m.ana, "collab_save", json!({ "path": PATH }), HIDDEN).await;
        assert!(saved.get("ok").is_some(), "{saved}");
        let now = disk(&mut m).await;
        for id in ["c1", "c2", "g1", "p1", "s1", "p2"] {
            assert!(node(&now, id).is_some(), "{id}: {now}");
        }
        // Read back by both players: hers, and nothing of what is under it.
        for win in [&mut m.ana, &mut m.bia] {
            let (read, _) = exchange(win, "read_text", json!({ "path": PATH }), HIDDEN).await;
            let text = read["ok"]["text"].as_str().unwrap_or_default().to_owned();
            assert!(
                text.contains("dela-c1") && text.contains("dela-c2"),
                "{read}"
            );
        }
    });
}
