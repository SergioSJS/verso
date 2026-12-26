// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Teleport points between scenes (ADR 0121 item 21, step T14), against a
//! real server. A hall (`s`) with a wall down its middle and a door in it,
//! a cellar, a crypt the game master may pause and a vault that is his
//! secret; points in the hall's record lead to each. Ana edits the board
//! and her sheet (`Livre.md`), Bia only sees the board and edits the sheet.
//! Her move onto a point lands at its pair in the other scene, for the
//! game master's room and her own window; a two-way link does not loop;
//! a shown point into a paused scene refuses the move by its name, and one
//! into a scene she does not see is a plain move;
//! walls on the way to a point still block; where a point leads and a
//! hidden point never reach her; with vision on, her sight after the
//! arrival is the far end's. And her key moves, one cell a press, never
//! pass a wall or a shut door (item 5, the maintainer's report of
//! 2026-11-18: players stay judged by the server).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use verso_core::board_move::BLOCKED;
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::{self, tests::put};
use crate::tests_board_players::{
    Copy, PATH, access, canvas_of, disk, edited, exchange, hear, join, refused, seeded, send, sv,
};
use crate::tests_campaign::{Mesa, mesa};

/// Never told a player: where a point leads (`"to"`), the hidden points
/// (every id under `zqtp`), the walls.
pub(crate) const LEAKS: &[&str] = &["zqtp", "\"to\":", "zqwall", "zqdoor"];

fn scene(id: &str, x: i64, label: &str, extra: &Value) -> Value {
    let mut s = json!({ "id": id, "type": "group", "label": label, "x": x, "y": 0, "width": 700, "height": 700,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 } } } });
    if let (Some(sc), Some(more)) = (
        s["verso"]["scene"].as_object_mut(),
        extra.get("scene").and_then(Value::as_object),
    ) {
        for (k, v) in more {
            sc.insert(k.clone(), v.clone());
        }
    }
    if let Some(v) = extra.get("verso").and_then(Value::as_object) {
        for (k, val) in v {
            s["verso"][k] = val.clone();
        }
    }
    s
}

fn nodes(vision: &Value) -> Vec<Value> {
    let with = |mut v: Value| {
        if !vision.is_null() {
            v["scene"]["vision"] = vision.clone();
        }
        v
    };
    vec![
        scene(
            "s",
            0,
            "Salão",
            &with(json!({ "scene": {
                "walls": { "version": 1, "segments": [
                    { "id": "zqwall", "line": [350, 0, 350, 280] },
                    { "id": "zqdoor", "line": [350, 280, 350, 350], "door": {} },
                    { "id": "zqwall2", "line": [350, 350, 350, 700] } ] },
                "teleports": [
                    { "id": "zqtp-down", "at": [105, 105], "to": "zqtp-cellar" },
                    { "id": "tp-shown", "at": [245, 105], "to": "zqtp-cellar2", "shown": true },
                    { "id": "zqtp-east", "at": [455, 105], "to": "zqtp-cellar" },
                    { "id": "zqtp-to-crypt", "at": [105, 385], "to": "zqtp-crypt" },
                    { "id": "zqtp-to-vault", "at": [105, 525], "to": "zqtp-vault" },
                    { "id": "zqfar-east", "at": [525, 105], "shown": true } ] } })),
        ),
        scene(
            "cellar",
            1000,
            "Porão",
            &with(json!({ "scene": { "teleports": [
                { "id": "zqtp-cellar", "at": [105, 105], "to": "zqtp-down" },
                { "id": "zqtp-cellar2", "at": [245, 245] },
                { "id": "zqfar-cellar", "at": [455, 455], "shown": true } ] } })),
        ),
        scene(
            "crypt",
            2000,
            "Cripta",
            &json!({ "scene": { "teleports": [{ "id": "zqtp-crypt", "at": [105, 105] }] } }),
        ),
        scene(
            "vault",
            3000,
            "Cofre",
            &json!({ "scene": { "teleports": [{ "id": "zqtp-vault", "at": [105, 105] }] },
                "verso": { "secret": true } }),
        ),
        json!({ "id": "t-ana", "type": "file", "file": "Livre.md", "x": 70, "y": 140, "width": 70, "height": 70,
            "verso": { "token": { "size": 1, "name": "Heroína" } } }),
    ]
}

fn element(n: &Value, index: &str) -> Value {
    let mut e = json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
        "index": index, "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
    if n["type"] == "group" {
        e["type"] = json!("frame");
        e["name"] = n["label"].clone();
    } else {
        e["frameId"] = json!("s");
    }
    e
}

/// The table: Ana edits the board, Bia only sees it; both edit `Livre.md`;
/// the game master's window draws the board into its room.
pub(crate) async fn staged(vision: Value) -> (Mesa, Doc) {
    staged_with(nodes(&vision)).await
}

/// The table's board with a tower of cells three times the hall's (210
/// against 70), a hidden point in the hall leading to it (the maintainer's
/// case of 2026-11-19: his own scene, then a pasted Torre of bigger cells,
/// a teleport between them).
pub(crate) fn with_tower() -> Vec<Value> {
    let mut all = nodes(&Value::Null);
    all[0]["verso"]["scene"]["teleports"]
        .as_array_mut()
        .unwrap()
        .push(json!({ "id": "zqtp-to-tower", "at": [245, 525], "to": "zqtp-tower" }));
    let mut tower = scene(
        "tower",
        4000,
        "Torre",
        &json!({ "scene": { "teleports": [{ "id": "zqtp-tower", "at": [315, 315] }] } }),
    );
    tower["width"] = json!(2100);
    tower["height"] = json!(2100);
    tower["verso"]["scene"]["grid"]["size"] = json!(210);
    all.insert(4, tower);
    all
}

/// The table on the board `all`.
pub(crate) async fn staged_with(all: Vec<Value>) -> (Mesa, Doc) {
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
    let file = json!({ "nodes": all, "edges": [], "verso": { "version": 1 } }).to_string();
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = all
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}")))
        })
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

/// A move of `id` in the window's copy to (x, y), at `version`.
pub(crate) fn moved(c: &Copy, id: &str, (x, y): (i64, i64), version: i64) -> Vec<u8> {
    let mut e = c
        .element(id)
        .unwrap_or_else(|| panic!("{id} not in the copy"));
    e["x"] = json!(x);
    e["y"] = json!(y);
    let u = put(&c.doc, id, version, 40 + version, &e);
    yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, version).as_slice()]).unwrap()
}

/// Her move from her copy as the room has it now (joined anew).
pub(crate) async fn step(
    win: &mut crate::tests_campaign::Win,
    to: (i64, i64),
    version: i64,
) -> (Value, Copy) {
    let (_, c, _) = join(win, LEAKS).await;
    let (got, events) = send(win, &moved(&c, "t-ana", to, version), LEAKS).await;
    c.take(&events);
    (got, c)
}

pub(crate) fn place(e: &Value) -> (Value, Value) {
    (e["x"].clone(), e["y"].clone())
}

pub(crate) fn at(x: i64, y: i64) -> (Value, Value) {
    (json!(x), json!(y))
}

/// Where the game master's room has the token, after what it heard.
pub(crate) async fn gm_at(m: &mut Mesa, gm: &Doc) -> (Value, Value) {
    let heard = hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    place(&collab_board::elements(gm)["t-ana"])
}

/// Where her window has the token, after what it heard.
pub(crate) async fn hers_at(win: &mut crate::tests_campaign::Win, c: &Copy) -> (Value, Value) {
    let heard = hear(win, 300, LEAKS).await;
    c.take(&heard);
    place(&c.element("t-ana").expect("her token"))
}

pub(crate) fn said(v: &Value) -> &str {
    v["err"]["message"].as_str().unwrap_or_default()
}

pub(crate) async fn pause(m: &mut Mesa, scene: &str, paused: bool) {
    let r = m
        .owner
        .call(
            "table_pause_set",
            json!({ "board": PATH, "scene": scene, "paused": paused }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

#[test]
fn her_move_onto_a_point_lands_at_its_pair_and_a_two_way_link_never_loops() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        // She is served the shown point alone, cut to its id and place.
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let hall = ana.element("s").expect("the hall");
        assert_eq!(
            hall["customData"]["canvas"]["verso"]["scene"]["teleports"],
            json!([{ "id": "tp-shown", "at": [245, 105], "shown": true },
                { "id": "zqfar-east", "at": [525, 105], "shown": true }])
        );
        assert!(ana.element("vault").is_none(), "the secret vault served");
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), LEAKS).await;
            assert!(read.get("ok").is_some(), "{cmd}: {read}");
        }

        // One cell up, onto the hidden point: she lands in the cellar, for
        // the room and for her own window.
        let (got, c) = step(&mut m.ana, (70, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        assert_eq!(hers_at(&mut m.ana, &c).await, at(1070, 70));
        // The arrival is on a point leading back: it does not fire again.
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        // A plain move in the cellar, then back onto its point: home again.
        let (got, _) = step(&mut m.ana, (1140, 70), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1140, 70));
        let (got, _) = step(&mut m.ana, (1070, 70), 5).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 70));

        // The shown point leads too (to an arrival only).
        let (got, _) = step(&mut m.ana, (210, 70), 7).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let (got, _) = step(&mut m.ana, (1070, 70), 9).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 70));

        // A point beyond the wall: the wall on the way blocks, plainly.
        let (got, _) = step(&mut m.ana, (420, 70), 11).await;
        assert_eq!(said(&got), BLOCKED, "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 70));
    });
}

/// Stairs she sees into a scene the game master hides (2026-12-22: "blocked"
/// read as a wall): an ordinary cell for her, paused or not. The token stands
/// on it and moves on, and nothing says there is a scene there.
#[test]
fn a_shown_point_into_a_hidden_scene_is_an_ordinary_cell() {
    crate::tests::block_on(async {
        const VAULT: &[&str] = &["zqtp", "\"to\":", "vault", "Cofre", "blocked", "paused"];
        let mut all = nodes(&Value::Null);
        all[0]["verso"]["scene"]["teleports"]
            .as_array_mut()
            .unwrap()
            .push(
                json!({ "id": "tp-stairs", "at": [245, 525], "to": "zqtp-vault", "shown": true }),
            );
        let (mut m, gm) = staged_with(all).await;
        for (n, on) in [false, true].into_iter().enumerate() {
            let set = json!({ "board": PATH, "scene": "vault", "paused": on });
            let r = m.owner.call("table_pause_set", set).await;
            assert!(r.get("ok").is_some(), "{r}");
            let v = 2 + 10 * n as i64;
            for (i, to) in [(210, 490), (210, 420)].into_iter().enumerate() {
                let (_, c, _) = join(&mut m.ana, VAULT).await;
                assert!(c.has_text("tp-stairs"), "the stairs are hers to see");
                let put = moved(&c, "t-ana", to, v + 2 * i as i64);
                let (got, events) = send(&mut m.ana, &put, VAULT).await;
                assert!(got.get("ok").is_some(), "{on}: {got}");
                c.take(&events);
                assert_eq!(gm_at(&mut m, &gm).await, at(to.0, to.1), "{on}");
                hear(&mut m.ana, 200, VAULT).await;
            }
        }
    });
}

/// The token's box as an element has it.
pub(crate) fn boxed(e: &Value) -> [i64; 4] {
    ["x", "y", "width", "height"].map(|k| e[k].as_f64().map_or(-1, |v| v.round() as i64))
}

/// Into a scene whose cells are three times bigger, her token lands three
/// times wider and taller, centred on the far point — for the room and her
/// window — never at its old 70 × 70 (the maintainer's bug of 2026-11-19).
#[test]
fn a_teleport_into_bigger_cells_lands_her_token_at_its_size_in_cells_there() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_with(with_tower()).await;
        let (got, c) = step(&mut m.ana, (210, 490), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        let mine = boxed(&collab_board::elements(&gm)["t-ana"]);
        // The far point (4315, 315), a cell of 210: 4210..4420.
        assert_eq!(mine, [4210, 210, 210, 210], "the room's token");
        assert_eq!(
            [mine[0] + mine[2] / 2, mine[1] + mine[3] / 2],
            [4315, 315],
            "centred on the far point"
        );
        let _ = hers_at(&mut m.ana, &c).await;
        assert_eq!(
            boxed(&c.element("t-ana").unwrap()),
            [4210, 210, 210, 210],
            "her window's"
        );
        // Bia, who only sees the board, is served it so too.
        let (_, bia, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(boxed(&bia.element("t-ana").unwrap()), [4210, 210, 210, 210]);
        // A plain move in the tower keeps its size; a resize of her own is
        // not a move (refused, the token as it was).
        let (got, c) = step(&mut m.ana, (4420, 210), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = hers_at(&mut m.ana, &c).await;
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [4420, 210, 210, 210]
        );
        let mut e = c.element("t-ana").unwrap();
        e["width"] = json!(420);
        e["height"] = json!(420);
        let u = put(&c.doc, "t-ana", 6, 46, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, 6).as_slice()]).unwrap();
        let (got, _) = send(&mut m.ana, &u, LEAKS).await;
        assert!(refused(&got), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [4420, 210, 210, 210]
        );
        // No oracle: sized for the secret vault (70) or not (140, 420),
        // a move into it is answered alike, byte for byte.
        let mut answers = Vec::new();
        for (i, side) in [70, 140, 420].into_iter().enumerate() {
            let (_, c, _) = join(&mut m.ana, LEAKS).await;
            let mut e = c.element("t-ana").unwrap();
            e["x"] = json!(3070);
            e["y"] = json!(70);
            e["width"] = json!(side);
            e["height"] = json!(side);
            let v = 10 + i as i64;
            let u = put(&c.doc, "t-ana", v, 40 + v, &e);
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, v).as_slice()]).unwrap();
            let (got, _) = send(&mut m.ana, &u, LEAKS).await;
            assert!(refused(&got), "{got}");
            answers.push(answer_of(&got));
        }
        assert!(answers.windows(2).all(|w| w[0] == w[1]), "{answers:?}");
    });
}

/// Her answer without its request's number: what tells one answer from
/// another.
pub(crate) fn answer_of(v: &Value) -> String {
    let mut v = v.clone();
    if let Some(o) = v.as_object_mut() {
        o.remove("id");
    }
    v.to_string()
}

#[test]
fn a_hidden_point_whose_teleport_cannot_happen_is_a_plain_move() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        // An ordinary square first: the answer to compare with.
        let (plain, _) = step(&mut m.ana, (70, 210), 2).await;
        assert!(plain.get("ok").is_some(), "{plain}");
        // The vault is the game master's secret, behind a HIDDEN point: no
        // refusal, no word — the token stands on the point, and her answer
        // is byte for byte an ordinary square's (any other would tell her a
        // point is there; the coordinator's word of 2026-11-18).
        let (got, _) = step(&mut m.ana, (70, 490), 3).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        for word in ["zqtp", "blocked", "paused", "vault", "Cofre"] {
            assert!(!got.to_string().contains(word), "{word}: {got}");
        }
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 490));
        // The crypt paused, behind a hidden point (Status 15, decided
        // 2026-11-18): the same — it stands on the point.
        pause(&mut m, "crypt", true).await;
        let (got, _) = step(&mut m.ana, (70, 350), 4).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 350));
        // Going on: a move onto the point again lands in the crypt.
        pause(&mut m, "crypt", false).await;
        let (got, _) = step(&mut m.ana, (70, 280), 5).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = step(&mut m.ana, (70, 350), 6).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(2070, 70));
    });
}

/// Status 15, decided 2026-11-18: a SHOWN point whose far end's scene is
/// paused refuses the move, naming that scene; the token stays.
#[test]
fn a_shown_point_to_a_paused_scene_says_which_and_the_token_stays() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        pause(&mut m, "cellar", true).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(refused(&got), "{got}");
        assert_eq!(
            said(&got),
            format!("{}cellar", verso_core::board_move::PAUSED_THERE),
            "{got}"
        );
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
        pause(&mut m, "cellar", false).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
    });
}

#[test]
fn one_who_only_sees_the_board_lands_too() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (joined, _, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (got, c) = step(&mut m.bia, (70, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        // She follows the room at a reader's pace (a quarter second).
        let heard = hear(&mut m.bia, 800, LEAKS).await;
        c.take(&heard);
        assert_eq!(place(&c.element("t-ana").expect("her token")), at(1070, 70));
    });
}

#[test]
fn a_file_never_teleports_the_room_does() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(Value::Null).await;
        // The game master away (her window in the room first: a room no
        // window holds is made again from the file), she moves a cell in
        // the room; then her file puts the token on the hidden point
        // instead: not taken (the room teleports; a file would leave it on
        // the point), the room's place is what is written
        // (`board_moves::lay_room`).
        join(&mut m.ana, LEAKS).await;
        let left = m.owner.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (got, _) = step(&mut m.ana, (140, 140), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let file = |c: &Copy, to: (i64, i64)| {
            let mut theirs = canvas_of(&c.doc);
            let t = theirs["nodes"]
                .as_array()
                .unwrap()
                .iter()
                .position(|n| n["id"] == "t-ana")
                .unwrap();
            theirs["nodes"][t]["x"] = json!(to.0);
            theirs["nodes"][t]["y"] = json!(to.1);
            theirs.to_string()
        };
        let send_file = async |m: &mut Mesa, to: (i64, i64)| {
            let (_, ana, _) = join(&mut m.ana, LEAKS).await;
            let (got, _) = exchange(
                &mut m.ana,
                "collab_canvas",
                json!({ "path": PATH, "at": sv(&ana.doc), "json": file(&ana, to) }),
                LEAKS,
            )
            .await;
            assert!(got.get("ok").is_some(), "{got}");
        };
        send_file(&mut m, (70, 70)).await;
        // Never written on the point, however long the room takes.
        assert_eq!(written(&mut m, (70, 70)).await, at(140, 140));
        // A plain move, room and file alike: written as before T14.
        let (got, _) = step(&mut m.ana, (210, 140), 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        send_file(&mut m, (210, 140)).await;
        assert_eq!(written(&mut m, (210, 140)).await, at(210, 140));
    });
}

/// The board's file once the room has written it: the token's place, when
/// it is `want` or the wait ran out.
async fn written(m: &mut Mesa, want: (i64, i64)) -> (Value, Value) {
    let mut got = (Value::Null, Value::Null);
    for _ in 0..60 {
        let d = disk(m).await;
        got = place(crate::tests_board_players::node(&d, "t-ana").unwrap());
        if got == at(want.0, want.1) {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    got
}

/// Whether the square at a board point of the scene `id` (its box `rect`)
/// is covered in what her copy is served.
fn covered(c: &Copy, id: &str, rect: [f64; 4], x: f64, y: f64) -> bool {
    let e = c.element(id).expect("the scene");
    let fog = &e["customData"]["canvas"]["verso"]["scene"]["fog"];
    let ra = verso_core::board_fog::Raster::of(&rect).unwrap();
    let bits = verso_core::board_fog::start_of(Some(fog), &ra);
    let (col, row) = verso_core::board_vision::square_at(&ra, [x, y]).unwrap();
    bits.get(col, row)
}

/// Whether the square at a board point of the hall is in her sight now
/// (the served `sight`, the fog's encoding).
fn in_sight(c: &Copy, id: &str, x: f64, y: f64) -> bool {
    let e = c.element(id).expect("the scene");
    let mut fog = e["customData"]["canvas"]["verso"]["scene"]["fog"].clone();
    let Some(sight) = fog.get("sight").cloned().filter(Value::is_string) else {
        return false;
    };
    fog["bits"] = sight;
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 700.0, 700.0]).unwrap();
    let bits = verso_core::board_fog::start_of(Some(&fog), &ra);
    let (col, row) = verso_core::board_vision::square_at(&ra, [x, y]).unwrap();
    bits.get(col, row)
}

#[test]
fn with_vision_on_her_sight_after_the_arrival_is_the_far_ends() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        const CELLAR: [f64; 4] = [1000.0, 0.0, 1700.0, 700.0];
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        assert!(covered(&ana, "cellar", CELLAR, 1300.0, 300.0), "before");
        assert!(!covered(&ana, "s", [0.0, 0.0, 700.0, 700.0], 105.0, 300.0));
        assert!(
            in_sight(&ana, "s", 105.0, 300.0),
            "the hall in sight before"
        );
        let (got, events) = send(&mut m.ana, &moved(&ana, "t-ana", (70, 70), 2), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        ana.take(&events);
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        assert_eq!(hers_at(&mut m.ana, &ana).await, at(1070, 70));
        assert!(!covered(&ana, "cellar", CELLAR, 1300.0, 300.0), "after");
        // Her sight is the cellar's now: the hall's floor beside her old
        // place, in sight before, is not any more (explored only).
        assert!(
            !in_sight(&ana, "s", 105.0, 300.0),
            "the hall still in sight"
        );
    });
}

#[test]
fn her_key_moves_one_cell_a_press_never_pass_a_wall_or_a_shut_door() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let mut v = 2;
        // East along the row: the wall stops the fourth press.
        for x in [140, 210, 280] {
            let (got, _) = step(&mut m.ana, (x, 140), v).await;
            assert!(got.get("ok").is_some(), "to {x}: {got}");
            v += 1;
        }
        let (got, _) = step(&mut m.ana, (350, 140), v).await;
        assert_eq!(said(&got), BLOCKED, "through the wall: {got}");
        // Down to the door's row, then east: the shut door stops it.
        for y in [210, 280] {
            let (got, _) = step(&mut m.ana, (280, y), v).await;
            assert!(got.get("ok").is_some(), "to {y}: {got}");
            v += 1;
        }
        let (got, _) = step(&mut m.ana, (350, 280), v).await;
        assert_eq!(said(&got), BLOCKED, "through the shut door: {got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(280, 280));
        // Opened by the game master: the same press is taken.
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqdoor", "open": true, "locked": false } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let (got, _) = step(&mut m.ana, (350, 280), v).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(350, 280));
    });
}

/// The gate of 2026-11-18, B2: a shown point is served only where she is
/// shown the floor. With vision on, the hall's east room (behind the wall)
/// and the cellar are out of her sight and never explored: their shown
/// points reach her on no path; the one west of the wall does.
#[test]
fn a_shown_point_out_of_her_sight_reaches_her_on_no_path() {
    crate::tests::block_on(async {
        const FAR: &[&str] = &["zqtp", "\"to\":", "zqwall", "zqdoor", "zqfar"];
        let (mut m, _gm) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, FAR).await;
        let hall = ana.element("s").expect("the hall");
        assert!(hall.to_string().contains("tp-shown"), "{hall}");
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), FAR).await;
            // Never a far point; the near one as her sight is known then.
            assert!(read.get("ok").is_some(), "{cmd}: {read}");
        }
        // Bia, who only sees the board: her read-only shadow and the file.
        let (joined, _, _) = join(&mut m.bia, FAR).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (read, _) = exchange(&mut m.bia, "read_text", json!({ "path": PATH }), FAR).await;
        assert!(read.get("ok").is_some(), "{read}");
        // With no vision and no fog, every shown point is hers.
        let (mut m, _gm) = staged(Value::Null).await;
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let hall = ana.element("s").expect("the hall").to_string();
        assert!(hall.contains("zqfar-east"), "{hall}");
    });
}

/// The gate of 2026-11-19 (I2), through the room: her token's box is not
/// one cell of its scene (100 in a hall of 70: teleported before the size
/// in cells); her window sets it down at one cell on a plain move. Taken,
/// for the room and the game master; the size alone of any other is not.
#[test]
fn her_plain_move_of_a_token_of_the_wrong_size_is_taken_at_one_cell() {
    crate::tests::block_on(async {
        let mut all = nodes(&Value::Null);
        let t = all.iter_mut().find(|n| n["id"] == "t-ana").unwrap();
        for (k, v) in [("x", 420), ("y", 560), ("width", 100), ("height", 100)] {
            t[k] = json!(v);
        }
        let (mut m, gm) = staged_with(all).await;
        let (_, c, _) = join(&mut m.ana, LEAKS).await;
        let mut e = c.element("t-ana").unwrap();
        assert_eq!(boxed(&e), [420, 560, 100, 100]);
        for (k, v) in [("x", 490), ("y", 560), ("width", 70), ("height", 70)] {
            e[k] = json!(v);
        }
        let u = put(&c.doc, "t-ana", 2, 42, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, 2).as_slice()]).unwrap();
        let (got, _) = send(&mut m.ana, &u, LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [490, 560, 70, 70]
        );
    });
}
