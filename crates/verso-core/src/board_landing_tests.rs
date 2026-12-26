// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where a teleport lands (ADR 0121 item 21), on the shared vectors
//! (`board_landing_vectors.json`, the window's mirror reads them too).

use serde_json::Value;

use super::*;

const VECTORS: &str = include_str!("board_landing_vectors.json");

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
fn the_shared_vectors_stand_where_they_say() {
    let v: Value = serde_json::from_str(VECTORS).unwrap();
    let scenes: Vec<Scene> = v["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Scene::of_node)
        .collect();
    for case in v["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let scene = scenes.iter().find(|s| s.id == case["scene"]).unwrap();
        let taken: Vec<Rect> = case["taken"]
            .as_array()
            .into_iter()
            .flatten()
            .map(rect)
            .collect();
        let open = |_: &str, w: &str| {
            case["open"]
                .as_array()
                .is_some_and(|o| o.iter().any(|x| x == w))
                .then_some(true)
        };
        let at = [
            case["at"][0].as_f64().unwrap(),
            case["at"][1].as_f64().unwrap(),
        ];
        let ground = Ground {
            taken: &taken,
            door: &open,
        };
        let got = place(
            &scenes,
            scene,
            at,
            case["cells"].as_f64().unwrap_or(1.0),
            &ground,
        );
        if case["rect"].is_null() {
            assert_eq!(got, None, "{name}");
            continue;
        }
        let got = got.unwrap_or_else(|| panic!("{name}: no room"));
        for (g, w) in got.iter().zip(rect(&case["rect"])) {
            assert!((g - w).abs() < 1e-6, "{name}: {got:?}");
        }
    }
}
