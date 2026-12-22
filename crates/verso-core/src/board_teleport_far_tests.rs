// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A teleport to another board: the shared vectors
//! (`board_teleport_far_vectors.json`, the window's mirror reads them too)
//! and the board paths a point may name.

use serde_json::Value;

use super::*;
use crate::board_teleport::landing_after;

const VECTORS: &str = include_str!("board_teleport_far_vectors.json");

fn vectors() -> Value {
    serde_json::from_str(VECTORS).unwrap()
}

fn scenes(v: &Value) -> Vec<Scene> {
    v.as_array()
        .unwrap()
        .iter()
        .filter_map(Scene::of_node)
        .collect()
}

fn rect(v: &Value) -> Rect {
    let n: Vec<f64> = v
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .collect();
    [n[0], n[1], n[2], n[3]]
}

#[test]
fn the_shared_vectors_find_the_far_end_where_they_say() {
    let v = vectors();
    let (here, there) = (scenes(&v["here"]), scenes(&v["there"]));
    for case in v["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let cells = case["cells"].as_f64().unwrap_or(1.0);
        let (from, to) = (rect(&case["from"]), rect(&case["to"]));
        let far = far_after(&here, &from, &to);
        match case["far"].as_object() {
            None => assert_eq!(far, None, "{name}"),
            Some(want) => {
                let far = far.clone().unwrap_or_else(|| panic!("{name}: no far end"));
                assert_eq!(far.point, want["point"], "{name}");
                assert_eq!(far.board, want["board"], "{name}");
                assert_eq!(far.to, want["to"], "{name}");
                assert_eq!(far.shown, want["shown"], "{name}");
            }
        }
        if case.get("landing").is_some() {
            let l = landing_after(&here, &from, &to, cells, &Ground::BARE);
            assert_eq!(l, None, "{name}: landed here");
        }
        let Some(want) = case.get("there") else {
            continue;
        };
        let got = far.and_then(|f| landing_there(&there, &f.to, cells, &Ground::BARE));
        match want.as_object() {
            None => assert_eq!(got, None, "{name}"),
            Some(w) => {
                let (scene, r) = got.unwrap_or_else(|| panic!("{name}: lands nowhere"));
                assert_eq!(scene, w["scene"], "{name}");
                assert_eq!(r, Some(rect(&w["rect"])), "{name}");
            }
        }
    }
}

#[test]
fn a_board_path_is_a_board_from_the_folder_root_that_climbs_nowhere() {
    let v = vectors();
    for (path, ok) in v["paths"].as_object().unwrap() {
        assert_eq!(path_ok(path), ok.as_bool().unwrap(), "{path:?}");
    }
    assert!(!path_ok(&format!("{}.canvas", "a".repeat(PATH_MOST))));
}

#[test]
fn a_far_point_keeps_its_board_and_an_arrival_there_fires_nothing() {
    let v = vectors();
    let here = scenes(&v["here"]);
    let p = here[0].points.iter().find(|p| p.id == "tp-f1").unwrap();
    assert_eq!(p.board.as_deref(), Some("Mesa/Torre.canvas"));
    // A point whose board names no board is an arrival only.
    let bad = here[0].points.iter().find(|p| p.id == "tp-f2").unwrap();
    assert_eq!((bad.to.as_deref(), bad.board.as_deref()), (None, None));
    // Standing on the far point (the arrival's box) is no move.
    let there = scenes(&v["there"]);
    let land = |cells: f64| landing_there(&there, "tp-t1", cells, &Ground::BARE);
    let at = land(1.0).unwrap().1.unwrap();
    assert_eq!(far_after(&there, &at, &at), None);
    // A token of half a cell keeps its fraction there (the decision of
    // 2026-11-26): half of 210, on a corner of one of its cell's quarters.
    let half = land(0.5).unwrap().1;
    assert_eq!(half, Some([1315.0, 315.0, 1420.0, 420.0]));
}

/// The leak canary (BLOCKING if it fails): a shown point leading to another
/// board is served a player as `id`, `at` and `shown` only — never the
/// other board's path, nor its far point's id — on both of the cut's paths
/// (the file's tree and serde's value).
#[test]
fn a_player_is_never_served_the_other_board_of_a_point() {
    use crate::canvas::{Canvas, Json};
    let text = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"teleports":[
        {"id":"tp-shown","at":[35,35],"to":"zqfarpoint","board":"Zq Segredo/Zqcripta.canvas","shown":true},
        {"id":"zqhidden","at":[105,35],"to":"zqfar2","board":"Zqoutro.canvas"}]}}}]}"#;
    let mut c = Canvas::parse(text).unwrap();
    let Json::Object(root) = &mut c.root else {
        panic!("not an object")
    };
    let Some((_, Json::Array(nodes))) = root.iter_mut().find(|(k, _)| k == "nodes") else {
        panic!("no nodes")
    };
    assert!(crate::canvas_scene::needs_cut(&nodes[0]));
    crate::canvas_scene::cut(&mut nodes[0]);
    let served = c.write();
    let mut v: Value = serde_json::from_str(text).unwrap();
    crate::canvas_scene::cut_value(&mut v["nodes"][0]);
    let value = v.to_string();
    for out in [&served, &value] {
        for word in ["zq", "Segredo", "board", "\"to\""] {
            assert!(!out.contains(word), "{word} served: {out}");
        }
        assert!(out.contains("tp-shown"), "{out}");
    }
}
