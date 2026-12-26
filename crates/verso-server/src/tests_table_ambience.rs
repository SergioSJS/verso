// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Sound per scene (ADR 0124 item 11), against a running server: each
//! window hears the ambience of the scene it plays and of no other — not
//! that another scene has one, nor its file —, told again when it moves;
//! a player who does not see the file hears that something plays and
//! nothing of it; and the positional sources: a player is told only the
//! files she sees that her own tokens hear, and how loud — never a
//! source's place, radius, id or name, nor one out of her reach. The leak
//! canaries are BLOCKING by the reviews' rule.

use base64::Engine;
use serde_json::{Value, json};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests::block_on;
use crate::tests_board_players::{PATH, clean, exchange, join, send};
use crate::tests_board_vision::{element, nodes, staged};
use crate::tests_campaign::{Mesa, Win, mesa};

const BOARD: &str = "Tabuleiro.canvas";
pub(crate) const TAVERN: &str = "Sons/taverna.mp3";
const RIVER: &str = "Sons/rio.mp3";
const FAR: &str = "Sons/distante.mp3";
const HIDDEN: &str = "Segredo Zq/zqsegredo.mp3";

fn mp3() -> String {
    base64::engine::general_purpose::STANDARD.encode(b"ID3\x04\x00\x00\x00\x00\x00\x00 a song")
}

/// The files, the open ones released to the whole table.
pub(crate) async fn tracks(m: &mut Mesa) {
    for path in [TAVERN, RIVER, FAR, HIDDEN] {
        let made = m
            .owner
            .call("create_file", json!({ "path": path, "base64": mp3() }))
            .await;
        assert!(made.get("ok").is_some(), "{made}");
    }
    let walked = m.owner.call("reindex", json!({})).await;
    assert!(walked.get("ok").is_some(), "{walked}");
    let all = json!({ "kind": "set", "set": { "whole": "see", "rows": [] }, "secret_name": null });
    let released = m
        .owner
        .call(
            "access_set",
            json!({ "paths": [TAVERN, RIVER, FAR], "change": all }),
        )
        .await;
    assert!(released.get("ok").is_some(), "{released}");
}

/// The scenes `ids` laid on the board `board` (a scene she says she plays
/// is one of the board, B3 of 2026-11-21).
pub(crate) async fn scenes_on(m: &mut Mesa, board: &str, ids: &[&str]) {
    let read = m.owner.call("read_text", json!({ "path": board })).await;
    let mut v: Value =
        serde_json::from_str(read["ok"]["text"].as_str().expect("the board")).expect("a board");
    for (i, id) in ids.iter().enumerate() {
        let x = 1000 * i64::try_from(i).unwrap_or(0);
        v["nodes"].as_array_mut().expect("nodes").push(json!({
            "id": id, "type": "group", "label": id, "x": x, "y": 2000, "width": 400, "height": 400,
            "verso": { "scene": { "version": 1 } } }));
    }
    let w = m
        .owner
        .call(
            "write_text",
            json!({ "path": board, "text": v.to_string(), "revision": read["ok"]["revision"] }),
        )
        .await;
    assert!(w.get("ok").is_some(), "{w}");
}

pub(crate) async fn at_table(w: &mut Win) {
    let joined = w
        .call("table_join", json!({ "color": null, "styles": null }))
        .await;
    assert!(joined.get("ok").is_some(), "{joined}");
}

pub(crate) fn ambiences(heard: &[Value]) -> Vec<Value> {
    heard
        .iter()
        .filter(|e| e["event"] == "table-playback" && e["payload"]["channel"] == "ambience")
        .map(|e| e["payload"].clone())
        .collect()
}

async fn play_in(m: &mut Mesa, scene: &str, path: &str) -> Value {
    let r = m
        .owner
        .call(
            "table_play_scene",
            json!({ "at": { "board": BOARD, "scene": scene }, "path": path, "looping": true }),
        )
        .await;
    assert_eq!(r["ok"]["playback"]["scene"], scene, "{r}");
    r
}

/// Ana in `s1`, Bia in `s2` of a board both see; the master plays the
/// tavern in `s1` and the river in `s2`.
#[test]
fn each_window_hears_the_ambience_of_its_own_scene_and_no_other() {
    block_on(async {
        let mut m = mesa().await;
        let set = NodeSet {
            whole: Level::None,
            rows: [
                (m.ana_id.clone(), Level::See),
                (m.bia_id.clone(), Level::See),
            ]
            .into_iter()
            .collect(),
        };
        m.r.server.db.access_put(&m.id, BOARD, set).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        tracks(&mut m).await;
        scenes_on(&mut m, BOARD, &["s1", "s2"]).await;
        for w in [&mut m.owner, &mut m.ana, &mut m.bia] {
            at_table(w).await;
        }
        for (w, scene) in [(&mut m.ana, "s1"), (&mut m.bia, "s2")] {
            let r = w
                .call("table_here", json!({ "board": BOARD, "scene": scene }))
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        // A player plays nothing.
        let no = m
            .ana
            .call(
                "table_play_scene",
                json!({ "at": { "board": BOARD, "scene": "s1" }, "path": TAVERN }),
            )
            .await;
        assert_eq!(no["err"]["kind"], "refused", "{no}");
        // An ambience names its scene.
        let no = m
            .owner
            .call(
                "table_play",
                json!({ "channel": "ambience", "path": TAVERN }),
            )
            .await;
        assert_eq!(no["err"]["kind"], "refused", "{no}");
        play_in(&mut m, "s1", TAVERN).await;
        play_in(&mut m, "s2", RIVER).await;
        let ana = ambiences(&m.ana.hear(400).await);
        let bia = ambiences(&m.bia.hear(400).await);
        assert_eq!(ana.len(), 1, "{ana:?}");
        assert_eq!(ana[0]["source"]["path"], TAVERN);
        assert_eq!(ana[0]["board"], BOARD);
        assert_eq!(bia.len(), 1, "{bia:?}");
        assert_eq!(bia[0]["source"]["path"], RIVER);
        // In quotes: an account's id is drawn at random, and may have "s2".
        let ana_text = serde_json::to_string(&ana).unwrap();
        let bia_text = serde_json::to_string(&bia).unwrap();
        assert!(
            !ana_text.contains(RIVER) && !ana_text.contains("\"s2\""),
            "{ana_text}"
        );
        assert!(
            !bia_text.contains(TAVERN) && !bia_text.contains("\"s1\""),
            "{bia_text}"
        );
        // The master is told both, to run them.
        let joined = m
            .owner
            .call("table_join", json!({ "color": null, "styles": null }))
            .await;
        let gm = joined["ok"]["playback"].as_array().unwrap();
        assert!(
            gm.iter().any(|p| p["scene"] == "s1") && gm.iter().any(|p| p["scene"] == "s2"),
            "{joined}"
        );
        // A join answers only her place's.
        let joined = m
            .ana
            .call("table_join", json!({ "color": null, "styles": null }))
            .await;
        let pb = joined["ok"]["playback"].as_array().unwrap();
        assert_eq!(pb.len(), 1, "{joined}");
        assert_eq!(pb[0]["scene"], "s1");

        // Ana goes to s2: told the river there, at once.
        let (r, heard) = exchange(
            &mut m.ana,
            "table_here",
            json!({ "board": BOARD, "scene": "s2" }),
            &[],
        )
        .await;
        assert!(r.get("ok").is_some(), "{r}");
        let mut heard = heard;
        heard.extend(m.ana.hear(300).await);
        let told = ambiences(&heard);
        assert_eq!(told.len(), 1, "{told:?}");
        assert_eq!(told[0]["source"]["path"], RIVER);

        // A hidden file in s1 while she is away: nothing reaches her; back
        // in s1 she is told something plays, and nothing of it.
        let played = play_in(&mut m, "s1", HIDDEN).await;
        assert!(
            played["ok"]["playback"]["unheard"][0].as_str().is_some(),
            "the master is told who does not hear: {played}"
        );
        let away = m.ana.hear(300).await;
        assert!(ambiences(&away).is_empty(), "{away:?}");
        let (_, mut back) = exchange(
            &mut m.ana,
            "table_here",
            json!({ "board": BOARD, "scene": "s1" }),
            &["zqsegredo", "Segredo Zq"],
        )
        .await;
        back.extend(m.ana.hear(300).await);
        let told = ambiences(&back);
        assert_eq!(told.len(), 1, "{told:?}");
        assert_eq!(told[0]["unseen"], true);
        assert!(told[0]["source"].is_null());
        clean(
            "her ambience",
            &serde_json::to_string(&back).unwrap(),
            &["zqsegredo", "Segredo Zq"],
        );
        // Out of any scene: nothing more.
        let (_, out) = exchange(&mut m.ana, "table_here", json!({ "board": BOARD }), &[]).await;
        assert!(ambiences(&out).is_empty(), "{out:?}");
    });
}

/// A player who does not see the board never says she is there, so she is
/// never told its ambience.
#[test]
fn a_player_who_does_not_see_the_board_hears_none_of_its_scenes() {
    block_on(async {
        let mut m = mesa().await;
        let set = NodeSet {
            whole: Level::None,
            rows: [(m.ana_id.clone(), Level::See)].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, BOARD, set).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        tracks(&mut m).await;
        for w in [&mut m.owner, &mut m.ana, &mut m.bia] {
            at_table(w).await;
        }
        let no = m
            .bia
            .call("table_here", json!({ "board": BOARD, "scene": "s1" }))
            .await;
        assert_eq!(no["err"]["kind"], "refused", "{no}");
        play_in(&mut m, "s1", TAVERN).await;
        let bia = m.bia.hear(400).await;
        assert!(ambiences(&bia).is_empty(), "{bia:?}");
        clean(
            "hers",
            &serde_json::to_string(&bia).unwrap(),
            &[BOARD, "taverna"],
        );
    });
}

/// The game master's window writes the scene node `s` with `sounds`.
async fn gm_sounds(m: &mut Mesa, gm: &Doc, sounds: Value) {
    let mut n = nodes(&json!({}))
        .into_iter()
        .find(|n| n["id"] == "s")
        .expect("the scene");
    n["verso"]["scene"]["sounds"] = sounds;
    let u = put(gm, "s", 2, 92, &element(&n, "a0"));
    let (sent, _) = send(&mut m.owner, &u, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// What a player must never be told of the sources.
const SOURCES: &[&str] = &[
    "zqperto",
    "zqatras",
    "zqoculto",
    "zqlonge",
    "zqsegredo",
    "radius",
];

/// The vision scene of `tests_board_vision`: Ana's token west of the wall,
/// the shut door between; the master's four sources.
#[test]
fn a_player_hears_only_files_she_sees_from_her_own_tokens_and_never_where() {
    block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        tracks(&mut m).await;
        gm_sounds(
            &mut m,
            &gm,
            json!([
                { "id": "zqperto", "x": 200, "y": 200, "radius": 300, "src": TAVERN },
                { "id": "zqatras", "x": 600, "y": 200, "radius": 600, "src": RIVER, "volume": 100 },
                { "id": "zqoculto", "x": 220, "y": 200, "radius": 300, "src": HIDDEN },
                { "id": "zqlonge", "x": 780, "y": 20, "radius": 50, "src": FAR }
            ]),
        )
        .await;
        // Her copy of the board holds none of it.
        let (_, ana, _) = join(&mut m.ana, SOURCES).await;
        clean("her board", &ana.base(), SOURCES);
        assert!(!ana.base().contains("\"sounds\""), "the key served");
        at_table(&mut m.ana).await;
        at_table(&mut m.owner).await;
        let r = m
            .ana
            .ask("table_hear", json!({ "board": PATH, "scene": "s" }))
            .await;
        let text = r.to_string();
        clean("her hearing", &text, SOURCES);
        assert!(!text.contains("\"x\"") && !text.contains("\"y\""), "{text}");
        let sounds = r["ok"]["sounds"].as_array().expect("sounds");
        // The tavern beside her token (20 units of 300), the river through
        // the shut door (420 of 600, halved); the hidden file and the far
        // one not told.
        assert_eq!(
            sounds,
            &vec![
                json!({ "path": TAVERN, "gain": 0.93 }),
                json!({ "path": RIVER, "gain": 0.15 })
            ],
            "{text}"
        );
        // The master's window works its own out: answered nothing.
        let gm_r = m
            .owner
            .call("table_hear", json!({ "board": PATH, "scene": "s" }))
            .await;
        assert_eq!(gm_r["ok"]["sounds"], json!([]), "{gm_r}");
        // A scene that is not one is heard as nothing; a scene id with a
        // control character is refused.
        let none = m
            .ana
            .call("table_hear", json!({ "board": PATH, "scene": "lit" }))
            .await;
        assert_eq!(none["ok"]["sounds"], json!([]), "{none}");
        let bad = m
            .ana
            .call("table_hear", json!({ "board": PATH, "scene": "a\nb" }))
            .await;
        assert_eq!(bad["err"]["kind"], "refused", "{bad}");
    });
}

/// Verso's own sounds (2026-11-21, `table_sound_builtin.rs`): a scene's
/// sound by its name, told to the player in that scene as a source of kind
/// `builtin`, nothing veiled and nobody unheard; only a name of the list
/// (never a path through it), and never as the table's music.
#[test]
fn a_scene_plays_one_of_versos_own_sounds_and_only_a_name_of_the_list() {
    block_on(async {
        let mut m = mesa().await;
        let set = NodeSet {
            whole: Level::None,
            rows: [(m.ana_id.clone(), Level::See)].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, BOARD, set).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        scenes_on(&mut m, BOARD, &["s1"]).await;
        for w in [&mut m.owner, &mut m.ana] {
            at_table(w).await;
        }
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "s1" }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        // (`verso:sound/fogueira.mp3` would be a file of a folder of that
        // name: a track as any other, judged as a file.)
        for bad in ["verso:sound/nada", "verso:sound/../web.html"] {
            let no = m
                .owner
                .call(
                    "table_play_scene",
                    json!({ "at": { "board": BOARD, "scene": "s1" }, "path": bad }),
                )
                .await;
            assert_eq!(no["err"]["kind"], "refused", "{bad}: {no}");
        }
        let no = m
            .owner
            .call("table_play", json!({ "path": "verso:sound/fogueira" }))
            .await;
        assert_eq!(no["err"]["kind"], "refused", "the music: {no}");
        let played = play_in(&mut m, "s1", "verso:sound/fogueira").await;
        assert_eq!(played["ok"]["unheard"], json!([]), "{played}");
        assert_eq!(played["ok"]["playback"]["source"]["kind"], "builtin");
        let ana = ambiences(&m.ana.hear(400).await);
        assert_eq!(ana.len(), 1, "{ana:?}");
        assert_eq!(
            ana[0]["source"],
            json!({ "kind": "builtin", "path": "verso:sound/fogueira" })
        );
        assert_eq!(ana[0]["unseen"], false);
    });
}

/// A source of Verso's own sound is heard by its name, as a file she sees.
#[test]
fn a_source_of_versos_own_sound_is_heard_by_its_name() {
    block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        gm_sounds(
            &mut m,
            &gm,
            json!([{ "id": "zqperto", "x": 200, "y": 200, "radius": 300, "src": "verso:sound/rio" },
                   { "id": "zqatras", "x": 210, "y": 200, "radius": 300, "src": "verso:sound/nada" }]),
        )
        .await;
        at_table(&mut m.ana).await;
        at_table(&mut m.owner).await;
        let r = m
            .ana
            .ask("table_hear", json!({ "board": PATH, "scene": "s" }))
            .await;
        clean("her hearing", &r.to_string(), SOURCES);
        assert_eq!(
            r["ok"]["sounds"],
            json!([{ "path": "verso:sound/rio", "gain": 0.93 }]),
            "{r}"
        );
    });
}

/// Fable 2026-11-21 server I3: a board with no source is answered nothing
/// without being read again while it stands; the game master places a
/// source and the next ask hears it (what was kept does not outlive the
/// change).
#[test]
fn a_board_with_no_source_is_heard_as_nothing_until_one_is_placed() {
    block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        tracks(&mut m).await;
        at_table(&mut m.ana).await;
        at_table(&mut m.owner).await;
        let args = json!({ "board": PATH, "scene": "s" });
        for _ in 0..2 {
            let r = m.ana.ask("table_hear", args.clone()).await;
            assert_eq!(r["ok"]["sounds"], json!([]), "{r}");
        }
        gm_sounds(
            &mut m,
            &gm,
            json!([{ "id": "zqperto", "x": 200, "y": 200, "radius": 300, "src": TAVERN }]),
        )
        .await;
        let r = m.ana.ask("table_hear", args).await;
        assert_eq!(
            r["ok"]["sounds"],
            json!([{ "path": TAVERN, "gain": 0.93 }]),
            "{r}"
        );
    });
}
