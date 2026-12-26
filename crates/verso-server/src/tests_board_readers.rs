// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player who only sees a table's board follows it live (ADR 0121 item 6,
//! Q8, step T2), against a real server: Bia, who sees the board and does not
//! edit it, joins a read-only shadow of its room — what a reader is served
//! of the file, the same projection on every message — hears the game
//! master's moves of what she sees and nothing of what she does not, and
//! every edit of hers is refused, by the connection and by the room.
//!
//! Her canaries are the board's hidden things (`tests_board_players::LEAKS`)
//! and, since she only reads, the secret block of a text card (`zqblock`),
//! which a player who edits the board does see (ADR 0087 item 5).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;
use verso_service::lock;
use yrs::Doc;

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::collab_board::{self};
use crate::tests_board_players::{
    Copy, LEAKS, PATH, access, awareness, canvas_of, disk, edited, exchange, hear, join,
    master_seeds, refused, seeded, send, sv,
};
use crate::tests_campaign::{Mesa, mesa};

/// What a player who only reads the board is never told: its hidden things,
/// the secret block of its text card, a link to a hidden note's folder, the
/// secret drawn element the game master adds.
const READER_LEAKS: &[&str] = &[
    "zqpin",
    "zqedge",
    "zqdraw",
    "zqlabel",
    "Barão Zq",
    "zqbody",
    "zqhidcolor",
    "zqblock",
    "Mundo Zq",
    "zqsecretdraw",
    "zqfogitem",
];

/// The game master's room, the board drawn in; Bia only sees it.
async fn table(m: &mut Mesa) -> Doc {
    let ana_id = m.ana_id.clone();
    access(m, &[(&ana_id, Level::Edit)]);
    master_seeds(m).await
}

#[test]
fn a_player_who_only_sees_the_board_follows_it_live_in_a_read_only_shadow() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        assert_eq!(LEAKS.len(), 8);
        let gm = table(&mut m).await;

        let (joined, bia, events) = join(&mut m.bia, READER_LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        assert_eq!(joined["ok"]["kind"], "board");
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(events.iter().all(|e| e["event"] != "collab-update"));
        // What she sees, as a reader reads the file: her cards, the hidden
        // note's card a locked marker, no pin, the text card without its
        // secret block.
        let all = collab_board::elements(&bia.doc);
        let ids: Vec<&String> = all.keys().collect();
        assert_eq!(ids, ["c-hid", "c-open", "free", "note"], "{all:?}");
        assert_eq!(all["c-hid"]["locked"], true);
        let note = all["note"]["customData"]["canvas"]["text"]
            .as_str()
            .unwrap();
        assert!(
            note.contains("palavra") && !note.contains("zqblock"),
            "{note}"
        );
        let base = bia.base();
        assert!(
            base.contains("c-open") && base.contains("palavra"),
            "{base}"
        );
        // The revision she is told is a hash of the file as she reads it.
        let read = m.bia.call("read_text", json!({ "path": PATH })).await;
        assert_eq!(
            joined["ok"]["revision"],
            crate::board_sight::revision_of(read["ok"]["text"].as_str().unwrap()),
            "{read}"
        );

        // The game master moves her card and the text card, moves the pin,
        // adds a secret drawn element, and writes a link to a hidden note's
        // folder in the text card: she hears the moves and the text as a
        // reader reads it, nothing else.
        let el = |id: &str| collab_board::elements(&gm)[id].clone();
        let mut open = el("c-open");
        open["x"] = json!(123);
        let mut text = el("note");
        text["x"] = json!(40);
        text["customData"]["canvas"]["text"] = json!(
            "palavra\n> [!secret] zqblock\n> do mestre\n\nver [[Mundo Zq/Cripta Zq|um lugar]]"
        );
        let mut pin = el("zqpin");
        pin["x"] = json!(700);
        let moves = [
            put(&gm, "c-open", 2, 8, &open),
            put(&gm, "note", 2, 8, &text),
            put(&gm, "zqpin", 2, 8, &pin),
            put(
                &gm,
                "zqsecretdraw",
                1,
                1,
                &json!({ "type": "rectangle", "index": "b1", "x": 3, "customData": { "verso": { "secret": true } } }),
            ),
        ];
        let mut heard = Vec::new();
        for u in &moves {
            let (sent, _) = send(&mut m.owner, u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            heard.extend(hear(&mut m.bia, 150, READER_LEAKS).await);
        }
        assert!(bia.take(&heard) >= 2, "{heard:?}");
        let all = collab_board::elements(&bia.doc);
        assert_eq!(all["c-open"]["x"], 123);
        assert_eq!(all["note"]["x"], 40);
        let note = all["note"]["customData"]["canvas"]["text"]
            .as_str()
            .unwrap();
        assert!(
            note.contains("um lugar") && !note.contains("zqblock"),
            "{note}"
        );
        assert!(!all.contains_key("zqpin") && !all.contains_key("zqsecretdraw"));

        // The game master's selection names only what she sees.
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "pointer": { "x": 1, "y": 2, "tool": "pointer" },
            "selected": ["zqpin", "zqedge", "c-open", "c-hid"],
        });
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": awareness(gm.client_id().get(), &state) }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = hear(&mut m.bia, 400, READER_LEAKS).await;
        let text = told
            .iter()
            .filter(|e| e["event"] == "collab-awareness")
            .map(|e| crate::tests_secret::heard(&e.to_string()))
            .collect::<String>();
        assert!(text.contains("c-open") && text.contains("c-hid"), "{text}");
    });
}

/// Bia's window and its folder, as the server knows them.
fn bias_window(m: &Mesa) -> (String, String) {
    let client = lock(&m.r.server.clients)
        .iter()
        .find(|(_, c)| c.account == m.bia_id && c.folder.is_some())
        .map(|(id, _)| id.clone())
        .unwrap();
    let key = m.r.server.service.folder_of(&client).unwrap();
    (client, key)
}

/// A command sent as a binary frame (a header, then bytes), as a device's
/// piece of a file is; the first answer heard with no event in it.
async fn binary(m: &mut Mesa, id: u64, cmd: &str, args: Value, data: &[u8]) -> Value {
    let header = json!({ "id": id, "cmd": cmd, "args": args }).to_string();
    m.bia
        .ws
        .send(Message::Binary(
            verso_core::sync::frame(header.as_bytes(), data).into(),
        ))
        .await
        .unwrap();
    loop {
        let got = tokio::time::timeout(std::time::Duration::from_secs(30), m.bia.ws.next())
            .await
            .expect("an answer in time")
            .unwrap()
            .unwrap();
        let text = match got {
            Message::Text(t) => t.to_string(),
            Message::Binary(b) => String::from_utf8_lossy(&b).into_owned(),
            _ => continue,
        };
        crate::tests_board_players::clean(cmd, &text, READER_LEAKS);
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if v.get("event").is_none() && (v.get("err").is_some() || v.get("ok").is_some()) {
            return v;
        }
    }
}

#[test]
fn every_edit_of_a_player_who_only_sees_the_board_is_refused() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let gm = table(&mut m).await;
        let before_disk = disk(&mut m).await;
        let before_room = collab_board::elements(&gm);
        let (joined, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");

        // Her card moved, a shape of hers, drawing the board in: each sent
        // as the room's commands, as text.
        let mut open = bia.element("c-open").unwrap();
        open["x"] = json!(5);
        let moved = yrs::merge_updates_v1([
            put(&bia.doc, "c-open", 2, 40, &open).as_slice(),
            edited(&bia.doc, 1).as_slice(),
        ])
        .unwrap();
        let drawn = put(
            &bia.doc,
            "hers",
            1,
            41,
            &json!({ "type": "rectangle", "index": "c0", "x": 5 }),
        );
        for (what, u) in [
            ("a move of her card", moved.clone()),
            ("a shape of hers", drawn),
            ("drawing the board in", seeded(&Doc::new())),
        ] {
            let (sent, _) = send(&mut m.bia, &u, READER_LEAKS).await;
            assert!(refused(&sent), "{what}: {sent}");
        }
        // The file her window makes of the room is taken for her tokens'
        // places alone (ADR 0121 T10): answered, and it changes nothing
        // (the file is checked unchanged below).
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": canvas_of(&bia.doc).to_string() }),
            READER_LEAKS,
        )
        .await;
        assert!(got.get("err").is_none(), "collab_canvas: {got}");
        for (cmd, args) in [
            ("collab_save", json!({ "path": PATH })),
            ("collab_resolve", json!({ "path": PATH, "keep": "mine" })),
            (
                "write_text",
                json!({ "path": PATH, "text": canvas_of(&bia.doc).to_string(), "revision": "x" }),
            ),
        ] {
            let (got, _) = exchange(&mut m.bia, cmd, args, READER_LEAKS).await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
        // As binary frames: a room's command is no request there, and a
        // piece of the board's file is refused her.
        let update = STANDARD.encode(&moved);
        let got = binary(
            &mut m,
            70_001,
            "collab_update",
            json!({ "path": PATH, "update": update }),
            b"",
        )
        .await;
        assert!(got.get("err").is_some(), "{got}");
        let piece = canvas_of(&bia.doc).to_string();
        let got = binary(
            &mut m,
            70_002,
            "sync_put",
            json!({ "path": PATH, "offset": 0, "size": piece.len(), "last": true }),
            piece.as_bytes(),
        )
        .await;
        assert!(got.get("err").is_some(), "{got}");

        // The room itself refuses her too, past the connection's check: her
        // shadow is read-only, and lets through only a move of her own
        // token's place (ADR 0121 T10).
        let (client, key) = bias_window(&m);
        let server = std::sync::Arc::clone(&m.r.server);
        let direct = crate::collab::update(
            &server,
            (&client, &m.bia_id),
            &key,
            PATH,
            &STANDARD.encode(&moved),
        );
        assert_eq!(
            direct.err().map(|e| e.message),
            Some(crate::collab::players::READS_ONLY.to_owned())
        );
        let made = crate::collab::canvas(
            &server,
            &client,
            &key,
            PATH,
            &sv(&bia.doc),
            canvas_of(&bia.doc).to_string(),
        );
        // Her file is the tokens' places only, and the game master's
        // window is in the room to make the file itself: nothing taken.
        assert!(made.is_ok(), "{made:?}");

        // Every command of the contract, swept: no canary in what she hears.
        let id = m.id.clone();
        crate::tests_board_leaks::sweep(&mut m.bia, &id, PATH, READER_LEAKS).await;

        // Nothing of it reached the game master's room, nor the file.
        let told = hear(&mut m.owner, 400, &[]).await;
        assert!(
            told.iter().all(|e| e["event"] != "collab-update"),
            "{told:?}"
        );
        assert_eq!(collab_board::elements(&gm), before_room);
        assert_eq!(disk(&mut m).await, before_disk);
        assert_eq!(bia.element("c-open").unwrap()["x"], 5);
    });
}

#[test]
fn what_she_may_do_with_the_board_changing_moves_her_between_the_shadows() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let _gm = table(&mut m).await;
        let (joined, _, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        // Given *Edits*: out of the read-only shadow, into one she edits.
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let set = |bia: &str| {
            json!({ "kind": "set", "set": { "whole": "see", "rows": [
                { "account": ana_id, "level": "edit" }, { "account": bia_id, "level": bia } ] }, "secret_name": null })
        };
        let done = m
            .owner
            .call(
                "access_set",
                json!({ "paths": [PATH], "change": set("edit") }),
            )
            .await;
        assert!(done.get("ok").is_some(), "{done}");
        let told = hear(&mut m.bia, 500, LEAKS).await;
        assert!(
            told.iter().any(|e| e["event"] == "collab-closed"),
            "{told:?}"
        );
        let (joined, _, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");
        // Taken back to *sees*: read-only again.
        let done = m
            .owner
            .call(
                "access_set",
                json!({ "paths": [PATH], "change": set("see") }),
            )
            .await;
        assert!(done.get("ok").is_some(), "{done}");
        let told = hear(&mut m.bia, 500, READER_LEAKS).await;
        assert!(
            told.iter().any(|e| e["event"] == "collab-closed"),
            "{told:?}"
        );
        let (joined, _, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
    });
}

#[test]
fn a_board_nobody_drew_in_yet_is_followed_from_the_file_as_she_reads_it() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": PATH, "base64": STANDARD.encode(crate::tests_board_players::file()) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        access(&m, &[]);
        // Alone in the room: nothing drawn in, her board is the file as she
        // reads it — and she cannot draw it in for anyone.
        let (joined, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(collab_board::elements(&bia.doc).is_empty());
        let read = m.bia.call("read_text", json!({ "path": PATH })).await;
        let theirs: Value = serde_json::from_str(read["ok"]["text"].as_str().unwrap()).unwrap();
        let base: Value = serde_json::from_str(&bia.base()).unwrap();
        assert_eq!(base["nodes"], theirs["nodes"], "{base}");
        let (sent, _) = send(&mut m.bia, &seeded(&bia.doc), READER_LEAKS).await;
        assert!(refused(&sent), "{sent}");
        // The game master comes and draws it in: she hears it.
        let (_, gm, _) = join(&mut m.owner, &[]).await;
        let mut updates: Vec<Vec<u8>> = crate::tests_board_players::elements()
            .into_iter()
            .map(|(id, e)| put(&gm.doc, id, 1, 5, &e))
            .collect();
        updates.push(seeded(&gm.doc));
        let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &seed, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.bia, 400, READER_LEAKS).await;
        assert!(bia.take(&heard) >= 1, "{heard:?}");
        let all = collab_board::elements(&bia.doc);
        assert!(
            all.contains_key("c-open") && all.contains_key("note"),
            "{all:?}"
        );
    });
}

/// A text card the game master locked in its place carries `verso.locked`,
/// as a locked card does: taken for one, its secret block was served whole to
/// a player who opened the board before his window drew it in (2026-12-22).
#[test]
fn a_text_card_locked_in_its_place_loses_its_secret_block_before_anyone_drew_the_board_in() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let board = json!({ "nodes": [
            { "id": "note", "type": "text", "text": "palavra\n> [!secret] zqblock\n> do mestre", "x": 0, "y": 200, "width": 200, "height": 100, "verso": { "locked": true } },
        ], "edges": [] })
        .to_string();
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": PATH, "base64": STANDARD.encode(board) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        access(&m, &[]);
        let (joined, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let base: Value = serde_json::from_str(&bia.base()).unwrap();
        assert_eq!(base["nodes"][0]["text"], "palavra\n", "{base}");
    });
}

#[test]
fn an_edit_of_what_she_does_not_see_sends_her_nothing() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let gm = table(&mut m).await;
        // The file written once as the room writes it (its layout), before
        // she comes in.
        let mut pin = collab_board::elements(&gm)["zqpin"].clone();
        pin["x"] = json!(599);
        let first = yrs::merge_updates_v1([
            put(&gm, "zqpin", 2, 60, &pin).as_slice(),
            edited(&gm, 1).as_slice(),
        ])
        .unwrap();
        let (sent, _) = send(&mut m.owner, &first, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        save(&mut m, &gm).await;
        let (joined, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let shown = collab_board::elements(&bia.doc);
        // The game master works on what she does not see, ten times over:
        // the secret block of the text card, the hidden note's card's colour,
        // the pin — each a new version of an element in the room.
        let el = |id: &str| collab_board::elements(&gm)[id].clone();
        for i in 0..10_i64 {
            let mut note = el("note");
            note["customData"]["canvas"]["text"] =
                json!(format!("palavra\n> [!secret] zqblock {i}\n> do mestre"));
            let mut hid = el("c-hid");
            hid["customData"]["canvas"]["color"] = json!(format!("zqhidcolor{i}"));
            let mut pin = el("zqpin");
            pin["x"] = json!(600 + i);
            let edit = yrs::merge_updates_v1([
                put(&gm, "note", 3 + i, 70 + i, &note).as_slice(),
                put(&gm, "c-hid", 3 + i, 70 + i, &hid).as_slice(),
                put(&gm, "zqpin", 3 + i, 70 + i, &pin).as_slice(),
                edited(&gm, 2 + i).as_slice(),
            ])
            .unwrap();
            let (sent, _) = send(&mut m.owner, &edit, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
        }
        // And writes the file of it.
        save(&mut m, &gm).await;
        assert!(
            disk(&mut m).await.to_string().contains("zqblock 9"),
            "the file was written"
        );
        // Not one message of the room to her: no update, no save. (That the
        // folder's file changed is the folder's news, as before T2.)
        let told = hear(&mut m.bia, 1500, READER_LEAKS).await;
        let room: Vec<&Value> = told
            .iter()
            .filter(|e| {
                e["event"]
                    .as_str()
                    .is_some_and(|n| n.starts_with("collab-"))
            })
            .collect();
        assert!(room.is_empty(), "{room:?}");
        assert_eq!(collab_board::elements(&bia.doc), shown);
        // A move she sees, after it: one update, its version her shadow's own
        // — the hidden edits are not counted in it.
        let mut open = el("c-open");
        open["x"] = json!(321);
        let (sent, _) = send(&mut m.owner, &put(&gm, "c-open", 30, 99, &open), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = hear(&mut m.bia, 400, READER_LEAKS).await;
        assert!(bia.take(&told) >= 1, "{told:?}");
        let after = collab_board::elements(&bia.doc);
        assert_eq!(after["c-open"]["x"], 321);
        assert_eq!(after["c-open"]["version"], 2, "{after:?}");
        assert_eq!(after["note"], shown["note"]);
    });
}

/// The game master's window hands the room the file of its state and asks
/// it to write it.
async fn save(m: &mut Mesa, gm: &Doc) {
    // What the room told the window first (the facts it keeps), as a window
    // takes it in.
    let heard = hear(&mut m.owner, 200, &[]).await;
    Copy::take_into(gm, &heard);
    let (given, _) = exchange(
        &mut m.owner,
        "collab_canvas",
        json!({ "path": PATH, "at": sv(gm), "json": canvas_of(gm).to_string() }),
        &[],
    )
    .await;
    assert!(given.get("ok").is_some(), "{given}");
    // As the window does: once more while the room has not its file yet.
    for _ in 0..30 {
        let (saved, events) =
            exchange(&mut m.owner, "collab_save", json!({ "path": PATH }), &[]).await;
        Copy::take_into(gm, &events);
        if saved.get("ok").is_some() {
            let heard = hear(&mut m.owner, 200, &[]).await;
            Copy::take_into(gm, &heard);
            return;
        }
        assert_eq!(saved["err"]["kind"], "unavailable", "{saved}");
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    panic!("the room never wrote the file");
}

/// A board of `cards` cards and `strokes` drawn strokes, as a window draws
/// it: its elements.
fn big_board(cards: usize, strokes: usize) -> Vec<(String, Value)> {
    let mut out = Vec::new();
    for i in 0..cards {
        let n = json!({ "id": format!("card{i}"), "type": "text", "text": format!("Uma sala {i}, com uma descrição de algumas palavras."),
            "x": (i % 30) * 260, "y": (i / 30) * 120, "width": 250, "height": 100 });
        out.push((
            format!("card{i}"),
            json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": 250, "height": 100, "index": format!("a{i:05}"),
                "link": "https://verso.invalid/board-node", "customData": { "canvas": n } }),
        ));
    }
    for i in 0..strokes {
        out.push((format!("stroke{i}"), stroke(i, 0)));
    }
    out
}

/// A drawn stroke of forty points, as Excalidraw's free draw keeps it.
fn stroke(i: usize, at: usize) -> Value {
    let points: Vec<Value> = (0..40).map(|p| json!([p * 3, (p * 7 + i) % 50])).collect();
    json!({ "type": "freedraw", "x": i * 11 + at, "y": 900, "width": 120, "height": 50, "index": format!("b{i:05}"),
        "strokeColor": "#1e1e1e", "strokeWidth": 2, "points": points, "pressures": [], "simulatePressure": true })
}

/// The measuring of T2 (the second reading's N-I6): six read-only shadows
/// (two players on three boards of 300 cards and 300 strokes) — their
/// memory, their join, the game master's stroke-by-stroke work with and
/// without them, and what reaches a reader. Printed, not asserted: run with
/// `cargo test -p verso-server --release --lib measure_read_only_shadows -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement, run by hand"]
fn measure_read_only_shadows() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let boards = ["Mapa 1.canvas", "Mapa 2.canvas", "Mapa 3.canvas"];
        let elements = big_board(300, 300);
        let file = json!({ "nodes": [], "edges": [] }).to_string();
        let mut gms = Vec::new();
        for b in boards {
            let made = m
                .owner
                .call(
                    "create_file",
                    json!({ "path": b, "base64": STANDARD.encode(&file) }),
                )
                .await;
            assert!(made.get("ok").is_some(), "{made}");
            let set = json!({ "kind": "set", "set": { "whole": "see", "rows": [] }, "secret_name": null });
            let done = m
                .owner
                .call("access_set", json!({ "paths": [b], "change": set }))
                .await;
            assert!(done.get("ok").is_some(), "{done}");
            let joined = m.owner.call("collab_join", json!({ "path": b })).await;
            let gm = Doc::new();
            crate::tests_board_players::apply(
                &gm,
                &crate::tests_board_players::bytes(joined["ok"]["update"].as_str().unwrap()),
            );
            let mut ups: Vec<Vec<u8>> = elements
                .iter()
                .map(|(id, e)| put(&gm, id, 1, 5, e))
                .collect();
            ups.push(seeded(&gm));
            let seed = yrs::merge_updates_v1(ups.iter().map(Vec::as_slice)).unwrap();
            let sent = m
                .owner
                .call(
                    "collab_update",
                    json!({ "path": b, "update": STANDARD.encode(&seed) }),
                )
                .await;
            assert!(sent.get("ok").is_some(), "{sent}");
            gms.push(gm);
        }
        let room_bytes = collab_board::elements(&gms[0])
            .values()
            .map(|v| v.to_string().len())
            .sum::<usize>();
        let admin =
            m.r.server
                .db
                .account_by_email("admin@casa.lan")
                .unwrap()
                .unwrap();
        let gm_client = lock(&m.r.server.clients)
            .iter()
            .find(|(_, c)| c.account == admin.id && c.folder.is_some())
            .map(|(id, _)| id.clone())
            .unwrap();
        let key = m.r.server.service.folder_of(&gm_client).unwrap();
        let server = std::sync::Arc::clone(&m.r.server);
        let strokes = |gm: &Doc, from: usize, n: usize| -> Vec<String> {
            (0..n)
                .map(|i| {
                    let id = format!("new{}", from + i);
                    STANDARD.encode(put(gm, &id, 1, 1, &stroke(from + i, 5)))
                })
                .collect()
        };
        let time = |ups: &[String]| {
            let start = std::time::Instant::now();
            for u in ups {
                crate::collab::update(&server, (&gm_client, &admin.id), &key, boards[0], u)
                    .unwrap();
            }
            start.elapsed() / u32::try_from(ups.len()).unwrap()
        };
        let alone = time(&strokes(&gms[0], 0, 200));
        // The readers come in: each joins the three boards.
        let mut joins = Vec::new();
        for b in boards {
            for w in [&mut m.ana, &mut m.bia] {
                let start = std::time::Instant::now();
                let (joined, _) = exchange(w, "collab_join", json!({ "path": b }), &[]).await;
                joins.push(start.elapsed());
                assert_eq!(joined["ok"]["read_only"], true, "{joined}");
            }
        }
        let (count, held) = crate::collab::players::held(&m.r.server);
        let watched = time(&strokes(&gms[0], 200, 200));
        // And at a person's pace, a stroke every 50 ms.
        let paced_start = std::time::Instant::now();
        for u in strokes(&gms[0], 400, 40) {
            crate::collab::update(&server, (&gm_client, &admin.id), &key, boards[0], &u).unwrap();
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        let paced = paced_start.elapsed();
        let heard = hear(&mut m.bia, 1500, &[]).await;
        let updates: Vec<&Value> = heard
            .iter()
            .filter(|e| e["event"] == "collab-update")
            .collect();
        let bytes: usize = updates.iter().map(|e| e.to_string().len()).sum();
        println!(
            "T2 measure: room of {} elements, {} KB of elements; {count} read-only shadows hold {} KB ({} KB each); join {:?} (slowest {:?}); a stroke of the game master {:?} with no reader, {:?} with two readers on its board and four on the others; one reader heard {} updates, {} KB, for those 200 strokes and 40 more drawn one every 50 ms (over {:?})",
            elements.len(),
            room_bytes / 1024,
            held / 1024,
            held / count.max(1) / 1024,
            joins.iter().sum::<std::time::Duration>() / u32::try_from(joins.len()).unwrap(),
            joins.iter().max().unwrap(),
            alone,
            watched,
            updates.len(),
            bytes / 1024,
            paced,
        );
    });
}

#[test]
fn a_game_master_drawing_fast_reaches_her_at_a_bounded_pace_and_whole() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let gm = table(&mut m).await;
        let (_, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        // Thirty strokes as fast as the window sends them.
        let start = std::time::Instant::now();
        for i in 0..30_i64 {
            let u = put(
                &gm,
                &format!("risco{i}"),
                1,
                1,
                &json!({ "type": "freedraw", "index": format!("c{i:03}"), "x": i, "points": [[0, 0], [i, i]] }),
            );
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
        }
        let took = start.elapsed();
        let heard = hear(&mut m.bia, 800, READER_LEAKS).await;
        let updates = bia.take(&heard);
        // Every stroke is on her board, in fewer messages than strokes: at
        // most one per `READERS_EVERY` while they came, and the last.
        let all = collab_board::elements(&bia.doc);
        assert!(
            (0..30).all(|i| all.contains_key(&format!("risco{i}"))),
            "{all:?}"
        );
        let most = took.as_millis() / 250 + 2;
        assert!(updates as u128 <= most, "{updates} updates in {took:?}");
    });
}

/// What a player who edits the board draws reaches one who only sees it:
/// live, and on joining after (e2e-server/board-players.spec.mjs, Bruno).
#[test]
fn what_a_player_who_edits_draws_reaches_one_who_only_sees() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let _gm = table(&mut m).await;
        let (joined, ana, _) = join(&mut m.ana, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");
        let (_, bia, _) = join(&mut m.bia, READER_LEAKS).await;
        let text = json!({
            "type": "text", "index": "b9", "x": 0, "y": 300, "width": 50, "height": 25,
            "text": "da Ana", "originalText": "da Ana", "containerId": null,
            "frameId": null, "boundElements": null, "groupIds": [], "isDeleted": false,
        });
        let u = put(&ana.doc, "anatext", 1, 3, &text);
        let (sent, _) = send(&mut m.ana, &u, LEAKS).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.bia, 400, READER_LEAKS).await;
        bia.take(&heard);
        let seen = collab_board::elements(&bia.doc);
        assert_eq!(seen["anatext"]["text"], "da Ana", "live: {seen:?}");
        // Joined again, as a window that opens the board anew.
        let (_, late, _) = join(&mut m.bia, READER_LEAKS).await;
        let seen = collab_board::elements(&late.doc);
        assert_eq!(seen["anatext"]["text"], "da Ana", "on joining: {seen:?}");
    });
}
