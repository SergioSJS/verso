// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players move their own tokens (ADR 0121 item 5, step T10), against a
//! real server: Ana edits the board and her sheet (`Livre.md`), Bia only
//! sees the board and edits the same sheet. Each moves a token of that note
//! — only its place, inside its scene — and the one judge
//! (`verso_core::board_move`) refuses a move through a wall or a shut door,
//! out of the scene, of a token whose note they do not edit, and every move
//! while the game master paused the scene; the game master moves anything.
//! A canary per write path of item 5's table.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use verso_core::board_move::{BLOCKED, PAUSED};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::board_sight::TOKEN;
use crate::collab_board::{self, tests::put};
use crate::tests_board_players::{
    Copy, PATH, access, canvas_of, disk, edited, exchange, hear, join, refused, seeded, send, sv,
};
use crate::tests_campaign::{Mesa, mesa};

/// The walls' ids and the shut door's: never told a player.
const LEAKS: &[&str] = &["zqwall", "zqdoor"];

fn scene() -> Value {
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 700, "height": 700,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
            "walls": { "version": 1, "segments": [
                { "id": "zqwall", "line": [350, 0, 350, 280] },
                { "id": "zqdoor", "line": [350, 280, 350, 350], "door": {} },
                { "id": "zqwall2", "line": [350, 350, 350, 700], "blocks": "move" }
            ] } } } })
}

fn token(id: &str, file: &str, x: i64, y: i64) -> Value {
    json!({ "id": id, "type": "file", "file": file, "x": x, "y": y, "width": 70, "height": 70,
        "verso": { "token": { "size": 1, "name": "Heroína", "bar": false, "state": "badly" } } })
}

fn file() -> String {
    json!({ "nodes": [scene(), token("t-ana", "Livre.md", 70, 280), token("t-aberta", "Aberta.md", 210, 70),
        token("t-out", "Livre.md", 1000, 0)], "edges": [], "verso": { "version": 1 } })
    .to_string()
}

/// The elements the game master's window draws of that file: the scene a
/// frame, the tokens in it.
fn elements() -> Vec<(&'static str, Value)> {
    let card = |n: Value, i: &str, frame: bool| {
        let mut e = json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"],
            "height": n["height"], "index": i, "link": "https://verso.invalid/board-node",
            "customData": { "canvas": n } });
        if frame {
            e["frameId"] = json!("s");
        }
        e
    };
    vec![
        (
            "s",
            json!({ "type": "frame", "x": 0, "y": 0, "width": 700, "height": 700, "name": "Cripta",
                "index": "a0", "customData": { "canvas": scene() } }),
        ),
        (
            "t-ana",
            card(token("t-ana", "Livre.md", 70, 280), "a1", true),
        ),
        (
            "t-aberta",
            card(token("t-aberta", "Aberta.md", 210, 70), "a2", true),
        ),
        (
            "t-out",
            card(token("t-out", "Livre.md", 1000, 0), "a3", false),
        ),
    ]
}

/// The table: Ana edits the board, Bia sees it; both edit the sheet
/// `Livre.md`; the game master's window draws the board into its room.
pub(crate) async fn staged() -> (Mesa, Doc) {
    let mut m = mesa().await;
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
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = elements()
        .into_iter()
        .map(|(id, e)| put(&copy.doc, id, 1, 5, &e))
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

/// A move of `id` in the window's copy to (x, y), at `version`, as a window
/// sends it: without the card's marker, which it drops once the card is
/// drawn and tells nobody (`view.tsx`, `dropMarkers`), so that the room goes
/// on holding it (the live test of 2026-12-22: after the server started
/// again no player's token moved).
pub(crate) fn moved(c: &Copy, id: &str, (x, y): (i64, i64), version: i64) -> Vec<u8> {
    let mut e = c
        .element(id)
        .unwrap_or_else(|| panic!("{id} not in the copy"));
    e["x"] = json!(x);
    e["y"] = json!(y);
    e["link"] = Value::Null;
    let u = put(&c.doc, id, version, 40 + version, &e);
    yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, version).as_slice()]).unwrap()
}

/// A window's move tried as a window makes it after a refusal: the room's
/// state taken in anew, then the move (a refused edit is never in the
/// room's document, and an edit built on it is one the room cannot read).
async fn attempt(
    win: &mut crate::tests_campaign::Win,
    id: &str,
    to: (i64, i64),
    version: i64,
) -> Value {
    let (_, c, _) = join(win, LEAKS).await;
    send(win, &moved(&c, id, to, version), LEAKS).await.0
}

fn said(v: &Value) -> &str {
    v["err"]["message"].as_str().unwrap_or_default()
}

async fn door(m: &mut Mesa, open: bool) {
    let r = m
        .owner
        .call(
            "table_doors_edit",
            json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqdoor", "open": open, "locked": false } }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

async fn pause(m: &mut Mesa, paused: bool) -> Value {
    m.owner
        .call(
            "table_pause_set",
            json!({ "board": PATH, "scene": "s", "paused": paused }),
        )
        .await
}

/// The board's file once the room has written it (a room writes a moment
/// after the last change): its token `id`'s `x`, when it is `want` or the
/// wait ran out.
async fn written_x(m: &mut Mesa, id: &str, want: i64) -> Value {
    let mut x = Value::Null;
    for _ in 0..40 {
        let d = disk(m).await;
        x = d["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|n| n["id"] == id)
            .unwrap()["x"]
            .clone();
        if x == want {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    x
}

/// The game master's copy of the room, after what it heard.
async fn gm_x(m: &mut Mesa, gm: &Doc, id: &str) -> Value {
    let heard = hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    collab_board::elements(gm)[id]["x"].clone()
}

#[test]
fn a_player_moves_her_own_token_and_walls_doors_bounds_and_the_pause_judge_it() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (joined, ana, _) = join(&mut m.ana, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");

        // One cell right, in the open: taken, and the game master's room has it.
        let (got, _) = send(&mut m.ana, &moved(&ana, "t-ana", (140, 280), 2), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_x(&mut m, &gm, "t-ana").await, 140);

        // Through the wall, and through the door the file starts shut:
        // blocked, said as one word, never where.
        for (what, to) in [("the wall", (420, 70)), ("the shut door", (420, 280))] {
            let got = attempt(&mut m.ana, "t-ana", to, 3).await;
            assert!(refused(&got), "{what}: {got}");
            assert_eq!(said(&got), BLOCKED, "{what}");
        }
        // The game master opens the door (the table keeps it): taken.
        door(&mut m, true).await;
        let got = attempt(&mut m.ana, "t-ana", (420, 280), 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_x(&mut m, &gm, "t-ana").await, 420);

        // Out of the scene, a token of hers outside any scene, a token of a
        // note she does not edit, anything but the place: refused.
        let got = attempt(&mut m.ana, "t-ana", (700, 280), 4).await;
        assert_eq!(said(&got), BLOCKED, "out of the scene: {got}");
        let got = attempt(&mut m.ana, "t-out", (1070, 0), 2).await;
        assert_eq!(said(&got), BLOCKED, "in no scene: {got}");
        let got = attempt(&mut m.ana, "t-aberta", (280, 70), 2).await;
        assert_eq!(said(&got), TOKEN, "not her note's token: {got}");
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let mut renamed = ana.element("t-ana").unwrap();
        renamed["x"] = json!(490);
        renamed["customData"]["canvas"]["verso"]["token"]["name"] = json!("Outra");
        let (got, _) = send(&mut m.ana, &put(&ana.doc, "t-ana", 4, 44, &renamed), LEAKS).await;
        assert_eq!(said(&got), TOKEN, "more than the place: {got}");

        // The game master pauses the scene: every viewer is told, her move
        // is refused as paused, she cannot pause or go on herself.
        let p = pause(&mut m, true).await;
        assert_eq!(p["ok"]["scenes"], json!(["s"]), "{p}");
        for win in [&mut m.ana, &mut m.bia] {
            let heard = hear(win, 300, LEAKS).await;
            let told = heard.iter().find(|e| e["event"] == "table-pause");
            assert_eq!(
                told.map(|e| e["payload"]["scenes"].clone()),
                Some(json!(["s"])),
                "{heard:?}"
            );
            let read = win.call("table_pauses", json!({ "board": PATH })).await;
            assert_eq!(read["ok"]["scenes"], json!(["s"]), "{read}");
        }
        let got = attempt(&mut m.ana, "t-ana", (490, 280), 4).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        let mine = m
            .ana
            .call(
                "table_pause_set",
                json!({ "board": PATH, "scene": "s", "paused": false }),
            )
            .await;
        assert!(refused(&mine), "{mine}");
        // The game master moves anything, paused or not.
        let mut e = collab_board::elements(&gm)["t-ana"].clone();
        e["x"] = json!(560);
        let (got, _) = send(&mut m.owner, &put(&gm, "t-ana", 9, 90, &e), &[]).await;
        assert!(got.get("ok").is_some(), "{got}");
        // Going on: her move, from where he put it, is taken.
        let p = pause(&mut m, false).await;
        assert_eq!(p["ok"]["scenes"], json!([]), "{p}");
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        assert_eq!(ana.element("t-ana").unwrap()["x"], 560);
        let (got, _) = send(&mut m.ana, &moved(&ana, "t-ana", (630, 280), 10), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
    });
}

#[test]
fn a_player_who_only_sees_the_board_moves_her_own_token_and_nothing_else() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let before = disk(&mut m).await;
        // The game master changes what she is not shown of her token (its
        // bar's state while the bar is off): the room's versions run ahead
        // of the ones her shadow shows her.
        for (v, state) in [(5, "hurt"), (6, "down"), (7, "badly")] {
            let mut e = collab_board::elements(&gm)["t-ana"].clone();
            e["customData"]["canvas"]["verso"]["token"]["state"] = json!(state);
            let (got, _) = send(&mut m.owner, &put(&gm, "t-ana", v, 50 + v, &e), &[]).await;
            assert!(got.get("ok").is_some(), "{got}");
        }
        let (joined, bia, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        // Her token's place: taken, and the room's winner.
        let (got, _) = send(&mut m.bia, &moved(&bia, "t-ana", (140, 280), 2), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_x(&mut m, &gm, "t-ana").await, 140);
        // A token of a note she does not edit: refused as any player's.
        let got = attempt(&mut m.bia, "t-aberta", (280, 70), 2).await;
        assert_eq!(said(&got), TOKEN, "{got}");
        // Her move and anything else in one edit: refused whole (a scene's
        // put is the annotation judge's to answer since T10c: the game
        // master's).
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        let mut scene = bia.element("s").unwrap();
        scene["x"] = json!(5);
        let both = yrs::merge_updates_v1([
            moved(&bia, "t-ana", (210, 280), 3).as_slice(),
            put(&bia.doc, "s", 2, 70, &scene).as_slice(),
        ])
        .unwrap();
        let (got, _) = send(&mut m.bia, &both, LEAKS).await;
        assert_eq!(said(&got), "a scene is the game master's", "{got}");

        // The game master's window leaves: the file is made of hers, and
        // takes nothing of it but her token's place.
        let left = m.owner.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        let mut theirs = canvas_of(&bia.doc);
        // What her file says of the scene is not taken (she was served it cut).
        theirs["nodes"][0]["label"] = json!("zqrenamed");
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": theirs.to_string() }),
            LEAKS,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(written_x(&mut m, "t-ana", 140).await, 140);
        let after = disk(&mut m).await;
        let node = |c: &Value, id: &str| {
            c["nodes"]
                .as_array()
                .unwrap()
                .iter()
                .find(|n| n["id"] == id)
                .cloned()
                .unwrap()
        };
        assert_eq!(node(&after, "s"), node(&before, "s"));
        assert_eq!(node(&after, "t-aberta"), node(&before, "t-aberta"));
        assert!(!after.to_string().contains("zqrenamed"));
    });
}

#[test]
fn every_write_path_of_a_tokens_place_ends_in_the_judge() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let mut whole = disk(&mut m).await;
        whole["nodes"][1]["x"] = json!(490);

        // A device's move held while the door was shut, arriving after the
        // game master opened it: judged at arrival, taken; and the other way.
        let late = moved(&ana, "t-ana", (420, 280), 2);
        door(&mut m, true).await;
        let (got, _) = send(&mut m.ana, &late, LEAKS).await;
        assert!(
            got.get("ok").is_some(),
            "arriving with the door open: {got}"
        );
        let back = moved(&ana, "t-ana", (280, 280), 3);
        door(&mut m, false).await;
        let (got, _) = send(&mut m.ana, &back, LEAKS).await;
        assert_eq!(said(&got), BLOCKED, "arriving with the door shut: {got}");

        // The whole file, by her window, her device or her history: a board
        // is never written whole by a player (ADR 0113 H), so no position
        // reaches it unjudged (`verso mcp` reaches the server only as these).
        let text = whole.to_string();
        let w = m
            .ana
            .call(
                "write_text",
                json!({ "path": PATH, "text": text, "revision": "x" }),
            )
            .await;
        assert!(w.get("err").is_some(), "write_text: {w}");
        let w = m
            .ana
            .call(
                "write_board",
                json!({ "path": PATH, "text": text, "revision": "x" }),
            )
            .await;
        assert!(w.get("err").is_some(), "write_board: {w}");
        let w = m
            .ana
            .call(
                "history_restore",
                json!({ "path": PATH, "id": "0", "revision": "x" }),
            )
            .await;
        assert!(w.get("err").is_some(), "history_restore: {w}");

        // The file her window makes, the game master away: a place the room
        // never accepted (back through the shut door) is not taken; the
        // place the room accepted is, whatever her file says of it
        // (`board_moves::lay_room`).
        let left = m.owner.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let mut theirs = canvas_of(&ana.doc);
        let at = theirs["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .position(|n| n["id"] == "t-ana")
            .unwrap();
        assert_eq!(theirs["nodes"][at]["x"], 420);
        theirs["nodes"][at]["x"] = json!(210);
        let (got, _) = exchange(
            &mut m.ana,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&ana.doc), "json": theirs.to_string() }),
            LEAKS,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(
            written_x(&mut m, "t-ana", 210).await,
            420,
            "through the shut door, never accepted: the room's place is written"
        );
        // One cell on, in the room: taken; the file of it takes the place.
        let (got, _) = send(&mut m.ana, &moved(&ana, "t-ana", (490, 280), 5), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let theirs = canvas_of(&ana.doc);
        let (got, _) = exchange(
            &mut m.ana,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&ana.doc), "json": theirs.to_string() }),
            LEAKS,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(
            written_x(&mut m, "t-ana", 490).await,
            490,
            "the place the room accepted"
        );
    });
}

/// The table of [`staged`], but no window of the game master's ever opens
/// the board: its room holds nothing of the file (the real-phone test of
/// 2026-11-22, the players at the table before the game master).
async fn alone() -> Mesa {
    let mut m = mesa().await;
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
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    m
}

/// The element a window draws of the node `id` of the board it was served
/// (`base`), as the game master's draws it (`elements`), at (x, y).
fn drawn(c: &Copy, id: &str, (x, y): (i64, i64)) -> Value {
    let base: Value = serde_json::from_str(&c.base()).unwrap();
    let n = base["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == id)
        .unwrap_or_else(|| panic!("{id} not served"))
        .clone();
    let mut e = json!({ "type": "embeddable", "x": x, "y": y, "width": n["width"],
        "height": n["height"], "index": "a1", "link": "https://verso.invalid/board-node",
        "customData": { "canvas": n } });
    if id.starts_with("t-") && id != "t-out" {
        e["frameId"] = json!("s");
    }
    e
}

/// Her move of `id` to `to` in a room no window drew the file into, her
/// window's element of it drawn from the board it was served (the room's,
/// once it took one).
async fn alone_move(
    win: &mut crate::tests_campaign::Win,
    id: &str,
    to: (i64, i64),
    v: i64,
) -> Value {
    let (_, c, _) = join(win, LEAKS).await;
    let mut e = c.element(id).unwrap_or_else(|| drawn(&c, id, to));
    e["x"] = json!(to.0);
    e["y"] = json!(to.1);
    let u = put(&c.doc, id, v, 40 + v, &e);
    let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, v).as_slice()]).unwrap();
    send(win, &u, LEAKS).await.0
}

#[test]
fn a_player_alone_on_a_board_no_game_master_opened_moves_her_own_token_and_nothing_else() {
    crate::tests::block_on(async {
        let mut m = alone().await;
        let (joined, bia, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(collab_board::elements(&bia.doc).is_empty());
        // A token of a note she does not edit, her own through the wall:
        // refused as in a room the game master drew in.
        let got = alone_move(&mut m.bia, "t-aberta", (280, 70), 2).await;
        assert_eq!(said(&got), TOKEN, "not her note's token: {got}");
        let got = alone_move(&mut m.bia, "t-ana", (420, 70), 2).await;
        assert_eq!(said(&got), BLOCKED, "through the wall: {got}");
        // Her own token, one cell on: taken, and the file has it.
        let got = alone_move(&mut m.bia, "t-ana", (140, 280), 2).await;
        assert!(got.get("ok").is_some(), "her own token: {got}");
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(
            bia.element("t-ana").map(|e| e["x"].clone()),
            Some(json!(140))
        );
        // Held by the room now, her token is judged by the file's walls all
        // the same.
        let got = alone_move(&mut m.bia, "t-ana", (420, 70), 9).await;
        assert_eq!(said(&got), BLOCKED, "through the wall, held: {got}");
        // The file her window makes of it takes the place the room accepted.
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": canvas_of(&bia.doc).to_string() }),
            LEAKS,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(written_x(&mut m, "t-ana", 140).await, 140);
        // The game master opens the board later: her token is where she put it.
        let (_, gm, _) = join(&mut m.owner, &[]).await;
        assert_eq!(
            gm.element("t-ana").map(|e| e["x"].clone()),
            Some(json!(140))
        );
    });
}

#[test]
fn a_player_who_edits_the_board_alone_on_it_moves_her_own_token_and_nothing_else() {
    crate::tests::block_on(async {
        let mut m = alone().await;
        for (id, to, want) in [
            ("t-aberta", (280, 70), Some(TOKEN)),
            ("t-ana", (420, 70), Some(BLOCKED)),
            ("t-ana", (140, 280), None),
        ] {
            let ana = draws_in(&mut m.ana).await;
            let got = send(&mut m.ana, &moved(&ana, id, to, 2), LEAKS).await.0;
            match want {
                Some(why) => assert_eq!(said(&got), why, "{id} to {to:?}: {got}"),
                None => assert!(got.get("ok").is_some(), "{id} to {to:?}: {got}"),
            }
        }
    });
}

/// Her window joins a room no window drew the file into and draws the board
/// it was served in, into her shadow alone (a window that edits the board).
async fn draws_in(win: &mut crate::tests_campaign::Win) -> Copy {
    let (joined, c, _) = join(win, LEAKS).await;
    assert_eq!(joined["ok"]["read_only"], false, "{joined}");
    let base: Value = serde_json::from_str(&c.base()).unwrap();
    let mut drew: Vec<Vec<u8>> = base["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| {
            let id = n["id"].as_str().unwrap();
            let at = (n["x"].as_i64().unwrap(), n["y"].as_i64().unwrap());
            put(&c.doc, id, 1, 5, &drawn(&c, id, at))
        })
        .collect();
    drew.push(seeded(&c.doc));
    let seed = yrs::merge_updates_v1(drew.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(win, &seed, LEAKS).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    c
}

/// The live test of 2026-11-22: a token teleported onto another board lands
/// in its room in no frame and at the index it had there (`board_far`); her
/// window, moving it, puts it in the scene's frame and at the index the
/// board repaired, and the table refused her own token as "the game
/// master's" until he moved it once. Neither is a change of the token: her
/// move is taken.
#[test]
fn her_token_landed_out_of_its_frame_and_index_moves_at_once() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let mut landed = collab_board::elements(&gm)["t-ana"].clone();
        landed["frameId"] = Value::Null;
        landed["index"] = json!("zz");
        landed["customData"]["canvas"]["verso"]["token"]["vision"] = json!({ "darkvision": 18 });
        let (got, _) = send(&mut m.owner, &put(&gm, "t-ana", 4, 54, &landed), &[]).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        let mut e = bia.element("t-ana").expect("her token");
        assert!(!e.to_string().contains("darkvision"), "{e}");
        e["x"] = json!(140);
        e["frameId"] = json!("s");
        e["index"] = json!("a1");
        let u = put(&bia.doc, "t-ana", 2, 42, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&bia.doc, 2).as_slice()]).unwrap();
        let (got, _) = send(&mut m.bia, &u, LEAKS).await;
        assert!(got.get("ok").is_some(), "her own token, at once: {got}");
        assert_eq!(gm_x(&mut m, &gm, "t-ana").await, 140);
        // Her move keeps what she was not served of it.
        let now = collab_board::elements(&gm)["t-ana"].clone();
        assert_eq!(
            now["customData"]["canvas"]["verso"]["token"]["vision"],
            json!({ "darkvision": 18 }),
            "{now}"
        );
    });
}

/// Her token's note renamed in the middle of a session (the play test of
/// 2026-12-22): the access goes with the file and the token stays hers to
/// move, though the file the room was made from names a note that is gone.
#[test]
fn her_token_stays_hers_when_its_note_is_renamed() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let r = m
            .owner
            .call(
                "rename_note",
                json!({ "from": "Livre.md", "to": "Solta.md" }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        // The game master's window writes the new name on the card.
        let heard = hear(&mut m.owner, 200, &[]).await;
        Copy::take_into(&gm, &heard);
        let mut e = collab_board::elements(&gm)["t-ana"].clone();
        e["customData"]["canvas"]["file"] = json!("Solta.md");
        let u = put(&gm, "t-ana", 3, 43, &e);
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let r = attempt(&mut m.ana, "t-ana", (140, 280), 4).await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(gm_x(&mut m, &gm, "t-ana").await, 140);
        // One she never saw stays so, whatever the room holds.
        let r = attempt(&mut m.ana, "t-aberta", (210, 140), 2).await;
        assert_eq!(said(&r), TOKEN, "{r}");
    });
}

/// What the server is indexing is the folder's: a player hears that a walk
/// is on, with no name of a file and no count (the play test of 2026-12-22:
/// the name of a hidden note just made crossed to every player).
#[test]
fn a_player_is_not_told_the_name_of_the_file_being_indexed() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let _ = hear(&mut m.ana, 200, &[]).await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Pistas/zqsussurros.md", "base64": STANDARD.encode("# zq\n") }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let walked = m.owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let walk = |heard: &[Value]| {
            heard
                .iter()
                .filter(|e| e["event"] == "index-progress")
                .cloned()
                .collect::<Vec<_>>()
        };
        let hers = walk(&hear(&mut m.ana, 600, &["zqsussurros"]).await);
        assert!(!hers.is_empty(), "she hears that a walk is on");
        for e in &hers {
            assert_eq!(e["payload"]["file"], Value::Null, "{e}");
            assert!(e["payload"].get("total").is_none(), "{e}");
        }
        let his = walk(&hear(&mut m.owner, 200, &[]).await);
        assert!(his.iter().all(|e| e["payload"].get("total").is_some()));
    });
}
