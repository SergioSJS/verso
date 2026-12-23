// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;
use crate::board_sight::{Class, entries_of_canvas, see_seen};
use serde_json::json;

/// A scene of 800 × 400 at the origin, a wall across it at x = 400 (with a
/// door in it from y = 180 to 220 when `door` is `Some(open)`).
fn scene(door: Option<bool>, extra: Vec<Value>) -> Scene {
    let mut segs = vec![
        json!({ "id": "w1", "line": [400, 0, 400, 180] }),
        json!({ "id": "w2", "line": [400, 220, 400, 400] }),
    ];
    if let Some(open) = door {
        segs.push(json!({ "id": "d1", "line": [400, 180, 400, 220], "door": { "open": open } }));
    }
    segs.extend(extra);
    Scene::of(
        "s",
        (0.0, 0.0, 800.0, 400.0),
        Some(&json!({ "walls": { "segments": segs } })),
    )
}

fn raster() -> Raster {
    Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap()
}

fn whole(o: [f64; 2]) -> Reach {
    Reach {
        o,
        range: None,
        angle: 360.0,
        facing: 0.0,
    }
}

fn full(p: &Patch) -> Bits {
    let ra = raster();
    let mut b = Bits::new(ra.cols, ra.rows, false);
    p.or_into(&mut b);
    b
}

fn sees(b: &Bits, x: f64, y: f64) -> bool {
    let ra = raster();
    square_at(&ra, [x, y]).is_some_and(|(c, r)| b.get(c, r))
}

#[test]
fn a_wall_stops_sight_and_a_shut_door_too() {
    let walls = Walls::of(&scene(Some(false), vec![]));
    let (p, doors) = compute(&walls, &raster(), &whole([200.0, 200.0]), &|_| false);
    let b = full(&p.unwrap());
    assert!(sees(&b, 100.0, 100.0));
    assert!(sees(&b, 390.0, 390.0));
    assert!(!sees(&b, 404.0, 200.0), "the square on the wall's line");
    assert!(!sees(&b, 600.0, 200.0), "beyond the shut door");
    assert!(!sees(&b, 700.0, 50.0));
    assert_eq!(doors, vec![0], "the shut door bounds the sight");
    // Open, the floor beyond it is seen through the gap, not beside it.
    let (p, doors) = compute(&walls, &raster(), &whole([200.0, 200.0]), &|_| true);
    let b = full(&p.unwrap());
    assert!(sees(&b, 600.0, 200.0));
    assert!(!sees(&b, 600.0, 20.0), "behind the wall, not the gap");
    assert_eq!(doors, vec![0], "the open door is in sight");
}

#[test]
fn a_door_out_of_sight_does_not_matter() {
    // A second room beyond the first wall, its own door far behind it.
    let walls = Walls::of(&scene(
        Some(false),
        vec![
            json!({ "id": "w3", "line": [600, 0, 600, 180] }),
            json!({ "id": "w4", "line": [600, 220, 600, 400] }),
            json!({ "id": "d2", "line": [600, 180, 600, 220], "door": {} }),
        ],
    ));
    let (_, doors) = compute(&walls, &raster(), &whole([200.0, 200.0]), &|_| false);
    assert_eq!(doors, vec![0], "only the near door: {doors:?}");
    // Kept: the far door toggled asks nothing again.
    let reach = whole([200.0, 201.0]);
    let a = sight_of(&walls, &raster(), &reach, &|_| false);
    let b = sight_of(&walls, &raster(), &reach, &|d| d == 1);
    assert!(Arc::ptr_eq(a.as_ref().unwrap(), b.as_ref().unwrap()));
    let c = sight_of(&walls, &raster(), &reach, &|d| d == 0);
    assert!(!Arc::ptr_eq(a.as_ref().unwrap(), c.as_ref().unwrap()));
}

#[test]
fn only_walls_that_stop_sight_stop_it() {
    for (blocks, stops) in [
        ("light", false),
        ("move", false),
        ("sight", true),
        ("sight+light", true),
        ("zqunknown", true),
    ] {
        let s = Scene::of(
            "s",
            (0.0, 0.0, 800.0, 400.0),
            Some(&json!({ "walls": { "segments": [
                { "id": "w", "line": [400, 0, 400, 400], "blocks": blocks } ] } })),
        );
        let walls = Walls::of(&s);
        let (p, _) = compute(&walls, &raster(), &whole([200.0, 200.0]), &|_| false);
        let b = full(&p.unwrap());
        assert_eq!(!sees(&b, 600.0, 200.0), stops, "{blocks}");
    }
}

#[test]
fn range_and_cone_keep_only_whole_squares() {
    let walls = Walls::of(&scene(None, vec![]));
    let o = [200.0, 200.0];
    let mut reach = whole(o);
    reach.range = Some(100.0);
    let (p, _) = compute(&walls, &raster(), &reach, &|_| false);
    let b = full(&p.unwrap());
    let ra = raster();
    for r in 0..ra.rows {
        for c in 0..ra.cols {
            if b.get(c, r) {
                let (x0, y0) = (f64::from(c) * 8.0, f64::from(r) * 8.0);
                for (x, y) in [
                    (x0, y0),
                    (x0 + 8.0, y0),
                    (x0, y0 + 8.0),
                    (x0 + 8.0, y0 + 8.0),
                ] {
                    assert!((x - o[0]).hypot(y - o[1]) <= 100.0 + 1e-9);
                }
            }
        }
    }
    assert!(sees(&b, 260.0, 200.0) && !sees(&b, 310.0, 200.0));
    // A cone of 90 facing east.
    reach.range = None;
    reach.angle = 90.0;
    let (p, _) = compute(&walls, &raster(), &reach, &|_| false);
    let b = full(&p.unwrap());
    assert!(sees(&b, 350.0, 200.0));
    assert!(!sees(&b, 100.0, 200.0), "behind");
    assert!(!sees(&b, 200.0, 350.0), "beside");
    assert!(!sees(&b, 202.0, 202.0), "the centre's own square");
    // Blind: nothing.
    reach.range = Some(0.0);
    assert!(compute(&walls, &raster(), &reach, &|_| false).0.is_none());
}

#[test]
fn a_wall_through_the_centre_hides_nothing_and_crossing_walls_are_cut() {
    let walls = Walls::of(&scene(None, vec![]));
    let (p, _) = compute(&walls, &raster(), &whole([400.0, 100.0]), &|_| false);
    let b = full(&p.unwrap());
    assert!(sees(&b, 300.0, 100.0) && sees(&b, 500.0, 100.0));
    // An X of two walls in the left room: the corner behind it is hidden.
    let walls = Walls::of(&Scene::of(
        "s",
        (0.0, 0.0, 800.0, 400.0),
        Some(&json!({ "walls": { "segments": [
            { "id": "a", "line": [300, 100, 500, 300] },
            { "id": "b", "line": [300, 300, 500, 100] } ] } })),
    ));
    assert_eq!(walls.len(), 4, "cut where they cross");
    let (p, _) = compute(&walls, &raster(), &whole([200.0, 200.0]), &|_| false);
    let b = full(&p.unwrap());
    assert!(!sees(&b, 600.0, 200.0));
    assert!(sees(&b, 100.0, 50.0));
}

#[test]
fn settings_and_vision_fail_closed() {
    assert_eq!(settings_of(&json!({})), None);
    assert_eq!(
        settings_of(&json!({ "vision": "x" })),
        Some(Settings::DEFAULT)
    );
    let s = settings_of(&json!({ "vision": { "scope": "party", "live": true, "ghosts": "off" } }))
        .unwrap();
    assert_eq!((s.scope, s.live, s.ghosts), (Scope::Party, true, false));
    let s = settings_of(&json!({ "vision": { "scope": "zq", "ghosts": false } })).unwrap();
    assert_eq!((s.scope, s.live, s.ghosts), (Scope::Player, false, false));
    let t = |v: Value| json!({ "verso": { "token": { "vision": v } } });
    assert_eq!(
        vision_of(&json!({ "verso": { "token": {} } }), 1.0),
        Vision::WHOLE
    );
    assert_eq!(
        vision_of(&t(json!({ "range": 30 })), 14.0).range,
        Some(420.0)
    );
    assert_eq!(vision_of(&t(json!({ "range": "far" })), 1.0), Vision::BLIND);
    assert_eq!(vision_of(&t(json!(3)), 1.0), Vision::BLIND);
    assert_eq!(
        scale_of(&json!({ "grid": { "size": 70, "distance": 5 } })),
        14.0
    );
}

/// A stretched grid's cell (`sizeY`; A11 of 2026-11-19) measures by its
/// geometric mean, as the window's `scaleOf`: a cell of 80 by 20 is 40.
#[test]
fn a_stretched_cell_measures_by_its_geometric_mean() {
    let s = scale_of(&json!({ "grid": { "size": 80, "sizeY": 20, "distance": 5 } }));
    assert!((s - 8.0).abs() < 1e-12, "{s}");
    let plain =
        scale_of(&json!({ "grid": { "size": 70, "sizeY": 70, "angle": 30, "distance": 5 } }));
    assert!((plain - 14.0).abs() < 1e-12, "{plain}");
}

/// A board: the scene of [`scene`] with vision, a token of Ana's west of the
/// wall, a monster east of it, a card east and a card west, an annotation
/// east, the map node.
fn board() -> Value {
    json!({ "nodes": [
        { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 400,
          "verso": { "scene": { "version": 1, "map": "m", "vision": {},
            "walls": { "segments": [
              { "id": "w1", "line": [400, 0, 400, 180] }, { "id": "w2", "line": [400, 220, 400, 400] },
              { "id": "d1", "line": [400, 180, 400, 220], "door": {} } ] } } } },
        { "id": "m", "type": "file", "file": "Mapa.png", "x": 0, "y": 0, "width": 800, "height": 400 },
        { "id": "ana", "type": "file", "file": "Ana.md", "x": 160, "y": 160, "width": 80, "height": 80,
          "verso": { "token": { "name": "Ana" } } },
        { "id": "zqmonster", "type": "file", "file": "Monstro.md", "x": 560, "y": 160, "width": 80, "height": 80,
          "verso": { "token": { "name": "Zqvulto" } } },
        { "id": "zqcardeast", "type": "text", "text": "zqeast", "x": 600, "y": 300, "width": 40, "height": 40 },
        { "id": "west", "type": "text", "text": "west", "x": 40, "y": 300, "width": 40, "height": 40 },
        { "id": "noteeast", "type": "text", "text": "hers", "x": 520, "y": 40, "width": 40, "height": 40,
          "verso": { "by": "acct-bia" } }
    ], "edges": [] })
}

fn vision_scenes(c: &Value) -> Vec<VisionScene> {
    let nodes: Vec<(String, Value)> = c["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| {
            (
                n["id"].as_str().unwrap().to_owned(),
                json!({ "id": n["id"], "customData": { "canvas": n } }),
            )
        })
        .collect();
    scenes_of(nodes.iter().map(|(id, v)| {
        let scene = crate::board_move::Scene::of_node(&v["customData"]["canvas"]).map(Arc::new);
        (id.as_str(), v, scene)
    }))
}

/// Ana's eyes: her token's sight, and `explored`.
fn eyes(c: &Value, door_open: bool, explored: Option<&Bits>, ghosts: Vec<Ghost>) -> Arc<Eyes> {
    let scenes = vision_scenes(c);
    let sc = &scenes[0];
    let mut insight = Bits::new(sc.raster.cols, sc.raster.rows, false);
    for t in sc.tokens.iter().filter(|t| t.id == "ana") {
        if let Some(p) = sc.sight(t, &t.rect, &|_, _| Some(door_open)) {
            p.or_into(&mut insight);
        }
    }
    let mut e = Eyes::default();
    e.scenes.insert(
        "s".to_owned(),
        Arc::new(SceneView::new(insight, explored, ghosts)),
    );
    Arc::new(e)
}

fn seen_as_ana(c: &Value, e: &Arc<Eyes>) -> (crate::board_sight::Sight, String) {
    let own = |n: &str| n == "Ana.md";
    let s = see_seen(&entries_of_canvas(c), &|_| None, &own, e);
    let text: String = s.shown.values().cloned().collect::<Vec<_>>().join("\n");
    (s, text)
}

#[test]
fn a_token_behind_a_wall_is_never_served() {
    let c = board();
    let (s, text) = seen_as_ana(&c, &eyes(&c, false, None, vec![]));
    assert_eq!(s.class.get("zqmonster"), Some(&Class::Gone));
    assert_eq!(s.class.get("zqcardeast"), Some(&Class::Gone));
    assert_eq!(s.class.get("ana"), Some(&Class::Open), "her own");
    assert_eq!(s.class.get("west"), Some(&Class::Open), "in sight");
    assert_eq!(
        s.class.get("m"),
        Some(&Class::Gone),
        "the map only as tiles"
    );
    assert!(
        !text.contains("zqvulto") && !text.contains("zqeast"),
        "{text}"
    );
    assert!(s.fogged.contains("zqmonster"), "a change by sight alone");
    // The door opened: the monster is in sight.
    let (s, _) = seen_as_ana(&c, &eyes(&c, true, None, vec![]));
    assert_eq!(s.class.get("zqmonster"), Some(&Class::Open));
}

#[test]
fn no_eyes_serve_a_scene_with_vision_covered() {
    let c = board();
    let (s, text) = seen_as_ana(&c, &Eyes::none());
    for id in ["zqmonster", "zqcardeast", "west", "m", "noteeast"] {
        assert_eq!(s.class.get(id), Some(&Class::Gone), "{id}");
    }
    assert_eq!(s.class.get("ana"), Some(&Class::Open));
    assert_eq!(s.class.get("s"), Some(&Class::Open));
    assert!(!text.contains("\"sight\""), "{text}");
    // A reader's projection is served the same.
    let text = c.to_string();
    let reader = crate::canvas_secret::project(&text);
    for word in ["zqvulto", "zqeast", "Mapa.png"] {
        assert!(!reader.contains(word), "{word}: {reader}");
    }
}

#[test]
fn explored_keeps_the_map_and_annotations_not_tokens_nor_his_cards() {
    let c = board();
    let ra = raster();
    let mut explored = Bits::new(ra.cols, ra.rows, false);
    // The east room explored whole (as if she had stood there).
    for r in 0..ra.rows {
        explored.fill(r, 51, ra.cols - 1, true);
    }
    let (s, text) = seen_as_ana(&c, &eyes(&c, false, Some(&explored), vec![]));
    assert_eq!(
        s.class.get("zqmonster"),
        Some(&Class::Gone),
        "no live token"
    );
    assert_eq!(
        s.class.get("zqcardeast"),
        Some(&Class::Gone),
        "nothing that may have changed"
    );
    assert_eq!(
        s.class.get("noteeast"),
        Some(&Class::Open),
        "a players' annotation"
    );
    // The squares served: the east room uncovered (its map's tiles).
    let fog = text
        .lines()
        .find(|l| l.contains("\"vision\""))
        .and_then(|l| serde_json::from_str::<Value>(l).ok())
        .unwrap();
    let served = &fog["customData"]["canvas"]["verso"]["scene"]["fog"];
    let start = crate::board_fog::start_of(Some(served), &ra);
    assert!(!start.get(80, 25), "explored, uncovered");
    assert!(!start.get(10, 25), "in sight, uncovered");
    assert!(start.get(50, 2), "the wall's square, covered");
    assert!(served.get("sight").is_some());
    let keys: Vec<&String> = fog["customData"]["canvas"]["verso"]["scene"]
        .as_object()
        .unwrap()
        .keys()
        .collect();
    assert!(
        !keys.iter().any(|k| *k == "walls" || *k == "map"),
        "{keys:?}"
    );
}

#[test]
fn a_ghost_carries_only_its_frozen_face() {
    let c = board();
    let face: Map<String, Value> = [("name".to_owned(), json!("Vulto"))].into_iter().collect();
    let g = Ghost {
        id: "zqmonster".to_owned(),
        at: [560.0, 160.0, 80.0, 80.0],
        face,
    };
    let (_, text) = seen_as_ana(&c, &eyes(&c, false, None, vec![g]));
    let line = text.lines().find(|l| l.contains("\"ghosts\"")).unwrap();
    assert!(
        line.contains("Vulto") && !line.contains("Zqvulto") && !line.contains("Monstro"),
        "{line}"
    );
    assert!(!line.contains("bar") && !line.contains("Monstro.md"));
}

#[test]
fn a_ghost_face_is_name_picture_and_size_only() {
    let node = json!({ "file": "Zq.md", "verso": { "token": {
        "name": "Vulto", "image": "a.webp", "size": 2, "bar": true, "state": "hurt", "vision": { "range": 3 } } } });
    let f = ghost_face(&node).unwrap();
    let mut keys: Vec<&String> = f.keys().collect();
    keys.sort();
    assert_eq!(keys, ["image", "name", "size"]);
    assert!(ghost_face(&json!({ "verso": { "token": { "size": 1 } } })).is_none());
}

#[test]
fn bits_or_at_and_not() {
    let mut b = Bits::new(70, 3, false);
    let mut p = Bits::new(10, 2, false);
    p.fill(0, 0, 9, true);
    p.fill(1, 3, 3, true);
    b.or_at(1, 60, &p);
    assert!(b.get(60, 1) && b.get(69, 1) && !b.get(59, 1));
    assert!(b.get(63, 2) && !b.get(62, 2));
    assert_eq!(b.count(), 11);
    b.not();
    assert_eq!(b.count(), 70 * 3 - 11);
}

#[test]
fn through_an_open_door_only_its_cone() {
    let walls = Walls::of(&scene(Some(true), vec![]));
    let (p, _) = compute(&walls, &raster(), &whole([180.0, 40.0]), &|_| true);
    let b = full(&p.unwrap());
    assert!(!sees(&b, 620.0, 200.0));
    assert!(sees(&b, 620.0, 370.0));
}

#[test]
fn who_sees_through_a_token_is_its_vision_who_and_fails_closed() {
    let t = |v: Value| json!({ "verso": { "token": { "vision": v } } });
    assert_eq!(
        through_of(&json!({ "verso": { "token": {} } })),
        Through::Editors
    );
    assert_eq!(through_of(&t(json!({ "range": 18 }))), Through::Editors);
    assert_eq!(
        through_of(&t(json!({ "who": "players" }))),
        Through::Players
    );
    assert_eq!(through_of(&t(json!({ "who": "gm" }))), Through::Master);
    assert_eq!(
        through_of(&t(json!({ "who": ["bia", "ana", "ana"] }))),
        Through::Chosen(vec!["ana".to_owned(), "bia".to_owned()])
    );
    // Fails closed: a word unknown, a list with anything but ids, a list
    // too long, a vision that is no object.
    for bad in [
        json!({ "who": "all" }),
        json!({ "who": ["ana", 3] }),
        json!({ "who": [""] }),
        json!({ "who": 1 }),
        json!({ "who": null }),
        json!({ "who": vec!["a"; WHO_MOST + 1] }),
    ] {
        assert_eq!(through_of(&t(bad.clone())), Through::Master, "{bad}");
    }
    assert_eq!(through_of(&t(json!(3))), Through::Master);
    let ana = |w: &Through, edits| w.lets("ana", edits);
    assert!(ana(&Through::Editors, true) && !ana(&Through::Editors, false));
    assert!(ana(&Through::Players, false) && !ana(&Through::Master, true));
    let chosen = Through::Chosen(vec!["ana".to_owned()]);
    assert!(ana(&chosen, false) && !chosen.lets("bia", true));
}

/// [`board`] with the fog items `ops` laid on its scene, in their order.
fn painted(ops: &[Value]) -> Value {
    let mut c = board();
    let items: Vec<Value> = ops
        .iter()
        .enumerate()
        .map(|(i, op)| {
            json!({ "id": format!("zqfog{i}"), "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8,
                "version": 1, "versionNonce": 1, "isDeleted": false, "locked": true, "opacity": 0,
                "customData": { "verso": { "fog": { "of": "s", "n": i + 1, "op": op } } } })
        })
        .collect();
    c["verso"] = json!({ "drawing": items });
    c
}

/// The squares the scene's node is served covered, from the projection's
/// text.
fn served_covered(text: &str) -> Bits {
    let node = text
        .lines()
        .find(|l| l.contains("\"vision\""))
        .and_then(|l| serde_json::from_str::<Value>(l).ok())
        .unwrap();
    crate::board_fog::start_of(
        Some(&node["customData"]["canvas"]["verso"]["scene"]["fog"]),
        &raster(),
    )
}

/// Status 11 as decided 2026-11-18 (the maintainer: *"a névoa pintada
/// vencer a visão não faz sentido"*): painted cover does not hide what a
/// token sees; it covers only what no token sees nor explored.
#[test]
fn painted_cover_does_not_hide_what_a_token_sees() {
    let c = painted(&[json!(["all", "cover"])]);
    let (s, text) = seen_as_ana(&c, &eyes(&c, false, None, vec![]));
    let covered = served_covered(&text);
    assert!(!covered.get(10, 25), "in sight under the paint: served");
    assert!(
        covered.get(80, 25),
        "painted, not seen nor explored: covered"
    );
    assert_eq!(s.class.get("west"), Some(&Class::Open), "his card in sight");
    assert_eq!(
        s.class.get("zqmonster"),
        Some(&Class::Gone),
        "behind the wall"
    );
    assert_eq!(s.class.get("zqcardeast"), Some(&Class::Gone));
    assert!(
        !text.contains("zqvulto") && !text.contains("zqeast"),
        "{text}"
    );
    // The door opened: the monster under the paint, in sight, is served.
    let (s, _) = seen_as_ana(&c, &eyes(&c, true, None, vec![]));
    assert_eq!(s.class.get("zqmonster"), Some(&Class::Open));
    // Explored under the paint: the map served, never a token nor his card.
    let ra = raster();
    let mut explored = Bits::new(ra.cols, ra.rows, false);
    for r in 0..ra.rows {
        explored.fill(r, 51, ra.cols - 1, true);
    }
    let (s, text) = seen_as_ana(&c, &eyes(&c, false, Some(&explored), vec![]));
    assert!(
        !served_covered(&text).get(80, 25),
        "explored under the paint"
    );
    assert_eq!(s.class.get("zqmonster"), Some(&Class::Gone));
    assert_eq!(s.class.get("zqcardeast"), Some(&Class::Gone));
}

/// What the game master painted revealed is shown out of sight — the map;
/// a token there only in sight, his card only in sight (item 15).
#[test]
fn what_he_revealed_is_shown_out_of_sight_the_map_only() {
    let c = painted(&[
        json!(["all", "cover"]),
        json!(["rect", "reveal", 408, 0, 392, 400]),
    ]);
    let (s, text) = seen_as_ana(&c, &eyes(&c, false, None, vec![]));
    let covered = served_covered(&text);
    assert!(!covered.get(80, 25), "revealed, out of sight: served");
    assert!(!covered.get(10, 25), "in sight");
    assert_eq!(
        s.class.get("zqmonster"),
        Some(&Class::Gone),
        "no sight, no token"
    );
    assert_eq!(
        s.class.get("zqcardeast"),
        Some(&Class::Gone),
        "his card: sight only"
    );
    assert_eq!(
        s.class.get("noteeast"),
        Some(&Class::Open),
        "an annotation in what is shown"
    );
    // With no eyes (a reader), the revealed map and nothing else.
    let (s, text) = seen_as_ana(&c, &Eyes::none());
    let covered = served_covered(&text);
    assert!(
        !covered.get(80, 25) && covered.get(10, 25),
        "only what he revealed"
    );
    for id in ["zqmonster", "zqcardeast", "west", "m"] {
        assert_eq!(s.class.get(id), Some(&Class::Gone), "{id}");
    }
}

/// A scene with vision that he never painted starts covered (`Fogs::of_seen`):
/// out of sight and not explored, nothing of its map is served — the same
/// as before 2026-11-18; only what he painted revealed is shown out of sight.
#[test]
fn a_scene_with_vision_never_painted_is_covered_out_of_sight() {
    for c in [board(), painted(&[json!(["rect", "cover", 0, 0, 40, 40])])] {
        let (_, text) = seen_as_ana(&c, &eyes(&c, false, None, vec![]));
        let covered = served_covered(&text);
        assert!(covered.get(80, 25), "out of sight, never revealed");
        assert!(!covered.get(10, 25), "in sight");
        let (_, text) = seen_as_ana(&c, &Eyes::none());
        assert_eq!(
            served_covered(&text).count(),
            (raster().cols * raster().rows) as usize
        );
    }
}

/// [`board`] with three shown teleport points in the scene's record: one
/// west of the wall (in her sight), one east of it under the explored
/// corner, one east out of sight and never explored (the canary).
fn board_with_points() -> Value {
    let mut c = board();
    c["nodes"][0]["verso"]["scene"]["teleports"] = json!([
        { "id": "tp-west", "at": [100, 100], "shown": true },
        { "id": "tp-explored", "at": [740, 360], "shown": true },
        { "id": "zqtp-far", "at": [600, 200], "to": "tp-west", "shown": true }
    ]);
    c
}

#[test]
fn a_shown_point_is_served_only_in_sight_or_explored() {
    // The gate of 2026-11-18, B2: a shown point's place is served only
    // where she is shown the floor, on every path.
    let c = board_with_points();
    let ra = raster();
    let mut explored = Bits::new(ra.cols, ra.rows, false);
    let (col, row) = square_at(&ra, [740.0, 360.0]).unwrap();
    explored.fill(row, col, col, true);
    let e = eyes(&c, false, Some(&explored), vec![]);
    // The room: her shadow's scene node.
    let (_, text) = seen_as_ana(&c, &e);
    assert!(
        text.contains("tp-west") && text.contains("tp-explored"),
        "{text}"
    );
    assert!(!text.contains("zqtp"), "{text}");
    // The file read with her eyes.
    let own = |n: &str| n == "Ana.md";
    let file = crate::board_sight::shape_canvas_eyes(&c, &|_| None, &own, &e).to_string();
    assert!(
        file.contains("tp-west") && file.contains("tp-explored"),
        "{file}"
    );
    assert!(!file.contains("zqtp"), "{file}");
    // No eyes (a reader with no token, the plain projection): none.
    let (_, text) = seen_as_ana(&c, &Eyes::none());
    assert!(!text.contains("tp-") && !text.contains("zqtp"), "{text}");
    let reader = crate::canvas_secret::project(&c.to_string()).into_owned();
    assert!(
        !reader.contains("tp-") && !reader.contains("zqtp"),
        "{reader}"
    );
    // The door opened: the far point is in sight, and served.
    let (_, text) = seen_as_ana(&c, &eyes(&c, true, None, vec![]));
    assert!(
        text.contains("zqtp-far") && !text.contains("tp-explored"),
        "{text}"
    );
}

/// The doors one standing at `at` sees of a scene of cells of `cell`: a wall
/// from top to bottom after ten columns with the door `near` in its sixth
/// row; on its right a wall that meets it, with the door `far` in its first
/// cell; and a cell beyond the first wall one more, with the door `behind`.
fn doors_seen(cell: f64, at: [f64; 2], open: &[&str]) -> Vec<&'static str> {
    let c = |n: f64| n * cell;
    let doors = [
        ("near", [c(10.0), c(5.0), c(10.0), c(6.0)]),
        ("far", [c(10.0), c(4.0), c(11.0), c(4.0)]),
        ("behind", [c(11.0), c(7.0), c(11.0), c(8.0)]),
    ];
    let mut segs = vec![
        json!({ "id": "w1", "line": [c(10.0), 0, c(10.0), c(5.0)] }),
        json!({ "id": "w2", "line": [c(10.0), c(6.0), c(10.0), c(12.0)] }),
        json!({ "id": "w3", "line": [c(11.0), c(4.0), c(20.0), c(4.0)] }),
        json!({ "id": "w4", "line": [c(11.0), c(8.0), c(11.0), c(12.0)] }),
    ];
    segs.extend(
        doors
            .iter()
            .map(|(id, line)| json!({ "id": id, "line": line, "door": {} })),
    );
    let rect = (0.0, 0.0, c(20.0), c(12.0));
    let played = Scene::of("s", rect, Some(&json!({ "walls": { "segments": segs } })));
    let ra = Raster::of(&[0.0, 0.0, c(20.0), c(12.0)]).unwrap();
    let walls = Walls::of(&played);
    let opened = |id: &str, _: bool| open.contains(&id);
    let names: Vec<String> = played
        .walls
        .iter()
        .filter(|w| w.door.is_some())
        .map(|w| w.id.clone())
        .collect();
    let (p, _) = compute(&walls, &ra, &whole([c(at[0]), c(at[1])]), &|i| {
        opened(&names[i as usize], false)
    });
    let mut b = Bits::new(ra.cols, ra.rows, false);
    if let Some(p) = p {
        p.or_into(&mut b);
    }
    doors
        .iter()
        .filter(|(_, line)| faces(&played, line, (&ra, &b), &opened))
        .map(|(id, _)| *id)
        .collect()
}

/// The play test of 2026-12-22: on a map of small cells a door was told, and
/// opened, on the other side of a wall.
#[test]
fn a_door_is_seen_from_its_own_sides_and_never_through_a_wall_at_any_cell() {
    for cell in 16..=64 {
        let cell = f64::from(cell);
        let seen = |at, open: &[&str]| doors_seen(cell, at, open);
        // From the left, near and far, straight and aslant: her own door.
        for at in [[9.5, 5.5], [2.5, 5.5], [9.5, 3.5], [9.5, 8.5], [1.5, 1.5]] {
            assert_eq!(seen(at, &[]), ["near"], "cells of {cell}, from {at:?}");
        }
        // Hers still once it stands open.
        assert!(seen([9.5, 5.5], &["near"]).contains(&"near"), "{cell}");
        // From the room on the right, its three doors; from above the wall,
        // the door in it alone.
        assert_eq!(seen([10.5, 5.5], &[]), ["near", "far", "behind"], "{cell}");
        assert_eq!(seen([10.5, 3.5], &[]), ["far"], "cells of {cell}");
        assert_eq!(seen([15.5, 2.5], &[]), ["far"], "cells of {cell}");
    }
}

/// A door is found by hand in the dark (the maintainer, 2026-12-23): by a
/// token beside it, whatever its size, never by a corner, from a cell away
/// nor through a wall.
#[test]
fn a_token_touches_the_door_beside_it_alone() {
    for cell in [16.0, 40.0, 70.0] {
        let c = |n: f64| n * cell;
        let played = Scene::of(
            "s",
            (0.0, 0.0, c(20.0), c(12.0)),
            Some(
                &json!({ "grid": { "type": "square", "size": cell }, "walls": { "segments": [
                { "id": "w1", "line": [c(10.0), 0, c(10.0), c(5.0)] },
                { "id": "door", "line": [c(10.0), c(5.0), c(10.0), c(6.0)], "door": {} },
                { "id": "w2", "line": [c(10.0), c(6.0), c(10.0), c(12.0)] },
                // A second wall a hair past the first, its own door shut.
                { "id": "w3", "line": [c(3.0), c(2.0), c(3.0), c(3.0)] },
                { "id": "past", "line": [c(3.15), c(2.0), c(3.15), c(3.0)], "door": {} },
                { "id": "wide", "line": [c(14.0), c(8.0), c(17.0), c(8.0)], "door": {} } ] } }),
            ),
        );
        let shut = |_: &str, _: bool| false;
        let felt = |x: f64, y: f64, size: f64| -> Vec<&str> {
            let body = [c(x), c(y), c(x + size), c(y + size)];
            played
                .walls
                .iter()
                .filter(|w| w.door.is_some() && touches(&played, &w.line, &body, &shut))
                .map(|w| w.id.as_str())
                .collect()
        };
        assert_eq!(felt(9.0, 5.0, 1.0), ["door"], "beside it, cells of {cell}");
        assert_eq!(felt(10.0, 5.0, 1.0), ["door"], "on its other side");
        assert_eq!(felt(9.5, 5.25, 0.5), ["door"], "a small token");
        for y in [3.0, 4.0, 5.0] {
            assert_eq!(felt(7.0, y, 3.0), ["door"], "a big one, from {y}");
        }
        for (x, y) in [(9.0, 4.0), (9.0, 6.0), (10.0, 4.0), (8.0, 5.0), (11.0, 5.0)] {
            assert!(
                felt(x, y, 1.0).is_empty(),
                "by a corner or a cell away: {x},{y}"
            );
        }
        assert!(felt(2.0, 2.0, 1.0).is_empty(), "behind another wall");
        assert_eq!(felt(3.15, 2.0, 1.0), ["past"], "on its own side");
        for x in [14.0, 15.0, 16.0] {
            assert_eq!(felt(x, 7.0, 1.0), ["wide"], "along a wide door, at {x}");
        }
    }
}
