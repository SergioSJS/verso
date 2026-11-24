// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;
use serde_json::json;

/// The cell of the test world's grid.
const CELL: f64 = 64.0;

/// The test world (a 2,048 × 1,536 scene at the origin): room A (the top
/// left, x < 1,024, y < 768), room B (the top right) behind a wall at
/// x = 1,024 with a shut door, room C (the bottom) behind a wall at
/// y = 768 with a shut door; pillars to 40 walls.
fn scene_el(vision: Value, extra: &[Value]) -> Value {
    let mut segs = vec![
        json!({ "id": "n", "line": [0, 0, 2048, 0] }),
        json!({ "id": "s", "line": [0, 1536, 2048, 1536] }),
        json!({ "id": "w", "line": [0, 0, 0, 1536] }),
        json!({ "id": "e", "line": [2048, 0, 2048, 1536] }),
        json!({ "id": "ab1", "line": [1024, 0, 1024, 320] }),
        json!({ "id": "ab2", "line": [1024, 448, 1024, 768] }),
        json!({ "id": "dab", "line": [1024, 320, 1024, 448], "door": {} }),
        json!({ "id": "c1", "line": [0, 768, 448, 768] }),
        json!({ "id": "c2", "line": [576, 768, 2048, 768] }),
        json!({ "id": "dc", "line": [448, 768, 576, 768], "door": {} }),
    ];
    // Pillars of four sides in room B and C, away from the tokens.
    let mut k = 0;
    while segs.len() < 40 {
        let (x, y) = (
            1200.0 + f64::from(k % 6) * 128.0,
            900.0 + f64::from(k / 6) * 160.0,
        );
        for (i, l) in [
            [x, y, x + 24.0, y],
            [x + 24.0, y, x + 24.0, y + 24.0],
            [x + 24.0, y + 24.0, x, y + 24.0],
            [x, y + 24.0, x, y],
        ]
        .into_iter()
        .enumerate()
        {
            segs.push(json!({ "id": format!("p{k}-{i}"), "line": l }));
        }
        k += 1;
    }
    segs.extend(extra.iter().cloned());
    let node = json!({ "id": "cena", "type": "group", "x": 0, "y": 0, "width": 2048, "height": 1536,
        "verso": { "scene": { "version": 1,
            "grid": { "type": "square", "size": CELL, "distance": 1.5 },
            "walls": { "version": 1, "segments": segs }, "vision": vision } } });
    json!({ "id": "cena", "type": "frame", "x": 0, "y": 0, "width": 2048, "height": 1536,
        "customData": { "canvas": node } })
}

/// A token card of the note `note`, its box's corner at `(x, y)`, its
/// `verso.token` as given.
fn token(id: &str, note: &str, x: f64, y: f64, tok: Value) -> Value {
    let node = json!({ "id": id, "type": "file", "file": format!("Mundo/{note}.md"),
        "x": x, "y": y, "width": CELL, "height": CELL, "verso": { "token": tok } });
    json!({ "id": id, "type": "rectangle", "x": x, "y": y, "width": CELL, "height": CELL,
        "customData": { "canvas": node } })
}

/// A fog item of the scene: `op` as an item writes it.
fn fog(id: &str, n: i64, op: Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 0, "y": 0, "width": 1, "height": 1,
        "customData": { "verso": { "fog": { "of": "cena", "n": n, "op": op } } } })
}

/// Where everyone stands at first: Ana and Bia (no public name) in room A,
/// a goblin in room A, another in room B, the skeleton in room C.
struct World {
    ana: (f64, f64),
    bia: Option<(f64, f64)>,
    gob1: (f64, f64),
    vision: Value,
    ana_tok: Value,
    gob2_tok: Value,
    extra: Vec<Value>,
}

impl Default for World {
    fn default() -> Self {
        Self {
            ana: (192.0, 192.0),
            bia: Some((320.0, 448.0)),
            gob1: (704.0, 320.0),
            vision: json!({}),
            ana_tok: json!({ "size": 1 }),
            gob2_tok: json!({ "size": 1, "name": "Goblin" }),
            extra: Vec::new(),
        }
    }
}

impl World {
    fn elements(&self) -> Elements {
        let mut els = vec![
            scene_el(self.vision.clone(), &[]),
            token("t-ana", "Ana", self.ana.0, self.ana.1, self.ana_tok.clone()),
            token(
                "t-gob1",
                "Goblin",
                self.gob1.0,
                self.gob1.1,
                json!({ "size": 1, "name": "Goblin" }),
            ),
            token("t-gob2", "Goblin", 1536.0, 320.0, self.gob2_tok.clone()),
            token(
                "t-esq",
                "Esqueleto",
                1024.0,
                1152.0,
                json!({ "size": 1, "name": "Esqueleto" }),
            ),
        ];
        if let Some(b) = self.bia {
            els.push(token("t-bia", "Bia", b.0, b.1, json!({ "size": 1 })));
        }
        els.extend(self.extra.iter().cloned());
        Elements::of(&Value::Array(els).to_string()).unwrap()
    }
}

fn at(b: &Bits, x: f64, y: f64) -> bool {
    let ra = Raster::of(&[0.0, 0.0, 2048.0, 1536.0]).unwrap();
    crate::board_vision::square_at(&ra, [x, y]).is_some_and(|(c, r)| b.get(c, r))
}

fn explore(w: &World, m: &mut Memory) -> SoloView {
    view(&w.elements(), "cena", Ask::Explore, m).unwrap()
}

#[test]
fn the_partys_sight_reveals_its_room_and_not_the_next_behind_a_wall() {
    let mut m = Memory::default();
    let v = explore(&World::default(), &mut m);
    assert_eq!((v.raster.cols, v.raster.rows), (256, 192));
    assert!(at(&v.insight, 500.0, 400.0), "room A in sight");
    assert!(!at(&v.covered, 500.0, 400.0));
    assert!(!at(&v.insight, 1500.0, 400.0), "room B behind the wall");
    assert!(at(&v.covered, 1500.0, 400.0));
    assert!(!at(&v.insight, 500.0, 1100.0), "room C behind the wall");
    // The party drawn always, the goblin of room A while seen, none other.
    assert_eq!(v.seen, ["t-ana", "t-gob1", "t-bia"]);
    assert!(v.wrote);
    // The encoders are the served fog's.
    let served = crate::board_fog::served(&v.raster, &v.covered);
    assert_eq!(served["bits"], json!(v.covered_text()));
}

#[test]
fn explored_is_kept_and_grows_across_calls() {
    let mut m = Memory::default();
    let mut w = World::default();
    explore(&w, &mut m);
    // The party walks into room C (the door is shut: placed there).
    w.ana = (192.0, 1152.0);
    w.bia = Some((320.0, 1152.0));
    let v = explore(&w, &mut m);
    assert!(at(&v.insight, 500.0, 1100.0), "room C in sight now");
    assert!(!at(&v.insight, 500.0, 400.0), "room A out of sight");
    assert!(!at(&v.covered, 500.0, 400.0), "room A explored, shown");
    assert!(!at(&v.covered, 500.0, 1100.0));
    assert!(at(&v.covered, 1500.0, 400.0), "room B never seen");
    let e = m.explored.as_ref().unwrap();
    assert!(at(e, 500.0, 400.0) && at(e, 500.0, 1100.0));
    // Kept as bytes and read back, the same.
    assert_eq!(Memory::of_bytes(&m.to_bytes()), m);
    // Seen again from the same place: nothing new to keep.
    let again = explore(&w, &mut m);
    assert!(!again.wrote, "nothing new explored, nothing written");
}

#[test]
fn a_goblin_out_of_sight_leaves_a_ghost_that_goes_when_its_place_is_seen() {
    let mut m = Memory::default();
    let mut w = World::default();
    explore(&w, &mut m);
    assert_eq!(m.served.len(), 1, "the goblin of room A served");
    // The party leaves room A: the goblin stays, out of sight now.
    w.ana = (192.0, 1152.0);
    w.bia = Some((320.0, 1152.0));
    let v = explore(&w, &mut m);
    assert!(!v.seen.contains(&"t-gob1".to_owned()));
    assert_eq!(v.ghosts.len(), 1, "{:?}", v.ghosts);
    let g = &v.ghosts[0];
    assert_eq!(g.id, "t-gob1");
    assert_eq!(
        g.at,
        [704.0, 320.0, CELL, CELL],
        "its box then, from the scene's corner"
    );
    assert_eq!(g.face.get("name"), Some(&json!("Goblin")));
    // The goblin moves away meanwhile: the ghost stays where it was seen.
    w.gob1 = (1600.0, 600.0);
    let v = explore(&w, &mut m);
    assert_eq!(v.ghosts.len(), 1);
    assert_eq!(v.ghosts[0].at[0], 704.0);
    // Kept across a restart (the memory's bytes).
    let mut m = Memory::of_bytes(&m.to_bytes());
    // Back in room A: its place seen again, the ghost goes; the skeleton
    // seen in room C is a ghost now.
    w.ana = (192.0, 192.0);
    w.bia = Some((320.0, 448.0));
    let v = explore(&w, &mut m);
    let ids: Vec<&str> = v.ghosts.iter().map(|g| g.id.as_str()).collect();
    assert_eq!(ids, ["t-esq"], "{:?}", v.ghosts);
    assert!(!m.ghosts.iter().any(|g| g.id == "t-gob1"));
}

#[test]
fn a_token_with_no_public_face_leaves_a_ghost_named_as_its_note() {
    let mut m = Memory::default();
    // Party marked: Ana alone; Bia (no public name) is then not of it.
    let mut w = World {
        ana_tok: json!({ "size": 1, "party": true }),
        ..World::default()
    };
    explore(&w, &mut m);
    w.ana = (192.0, 1152.0);
    let v = explore(&w, &mut m);
    let bia = v.ghosts.iter().find(|g| g.id == "t-bia").unwrap();
    assert_eq!(bia.face.get("name"), Some(&json!("Bia")));
}

#[test]
fn with_ghosts_off_none_is_kept() {
    let mut m = Memory::default();
    let mut w = World {
        vision: json!({ "ghosts": "off" }),
        ..World::default()
    };
    explore(&w, &mut m);
    w.ana = (192.0, 1152.0);
    w.bia = Some((320.0, 1152.0));
    let v = explore(&w, &mut m);
    assert!(v.ghosts.is_empty() && m.ghosts.is_empty() && m.served.is_empty());
}

/// Status 11 as decided 2026-11-18 (the maintainer: *"a névoa pintada
/// vencer a visão não faz sentido"*): painted cover hides only what no
/// token sees nor explored.
#[test]
fn painted_cover_does_not_hide_what_the_party_sees() {
    let mut m = Memory::default();
    let w = World {
        // The room's east half painted over, the goblin under it.
        extra: vec![fog("f1", 1, json!(["rect", "cover", 600, 0, 424, 768]))],
        ..World::default()
    };
    let v = explore(&w, &mut m);
    assert!(at(&v.insight, 800.0, 400.0), "in sight");
    assert!(
        !at(&v.covered, 800.0, 400.0),
        "in sight under the paint: shown"
    );
    assert!(!at(&v.covered, 300.0, 400.0));
    assert!(
        v.seen.contains(&"t-gob1".to_owned()),
        "a token in sight under the paint is drawn"
    );
    assert!(at(&v.covered, 1500.0, 400.0), "out of sight: covered");
}

/// What he painted revealed is shown out of sight, the map only; a scene
/// with vision he never painted is covered out of sight.
#[test]
fn what_he_revealed_is_shown_out_of_sight_and_nothing_else() {
    let mut m = Memory::default();
    let v = explore(&World::default(), &mut m);
    assert!(
        at(&v.covered, 1500.0, 400.0),
        "never painted: covered out of sight"
    );
    let w = World {
        extra: vec![fog("f1", 1, json!(["rect", "reveal", 1100, 0, 900, 768]))],
        ..World::default()
    };
    let v = explore(&w, &mut Memory::default());
    assert!(!at(&v.insight, 1500.0, 400.0), "out of sight");
    assert!(!at(&v.covered, 1500.0, 400.0), "revealed: shown");
    assert!(
        !v.seen.iter().any(|s| s == "t-gob2"),
        "a token there only in sight"
    );
}

#[test]
fn the_party_is_the_tokens_marked_else_those_with_no_public_name() {
    // No mark: Ana and Bia, not the named goblins nor the skeleton.
    let w = World::default();
    let v = view(&w.elements(), "cena", Ask::Outline, &mut Memory::default()).unwrap();
    assert!(at(&v.insight, 500.0, 400.0));
    assert!(
        !at(&v.insight, 1500.0, 400.0),
        "the goblin of room B reveals nothing"
    );
    assert!(!at(&v.insight, 1100.0, 1200.0), "nor the skeleton");
    // The goblin of room B marked: the party is it alone.
    let w = World {
        gob2_tok: json!({ "size": 1, "name": "Goblin", "party": true }),
        ..World::default()
    };
    let v = view(&w.elements(), "cena", Ask::Outline, &mut Memory::default()).unwrap();
    assert!(at(&v.insight, 1500.0, 400.0));
    assert!(
        !at(&v.insight, 500.0, 400.0),
        "Ana is no longer of the party"
    );
    assert_eq!(v.seen, ["t-gob2"]);
}

#[test]
fn a_tokens_view_and_the_outline_write_nothing() {
    let mut m = Memory::default();
    let mut w = World::default();
    explore(&w, &mut m);
    let kept = m.clone();
    w.ana = (192.0, 1152.0);
    w.bia = Some((320.0, 1152.0));
    let els = w.elements();
    let v = view(&els, "cena", Ask::Token("t-ana"), &mut m).unwrap();
    assert!(!v.wrote);
    assert!(at(&v.insight, 300.0, 1100.0), "her sight in room C");
    assert!(
        !at(&v.covered, 500.0, 400.0),
        "the party's explored, shown to her"
    );
    assert_eq!(m, kept, "nothing written");
    let v = view(&els, "cena", Ask::Outline, &mut m).unwrap();
    assert!(!v.wrote);
    assert_eq!(m, kept, "nothing written");
    // A goblin's view: its sight alone, no memory, no ghosts.
    let v = view(&els, "cena", Ask::Token("t-gob2"), &mut m).unwrap();
    assert!(at(&v.insight, 1500.0, 400.0));
    assert!(
        at(&v.covered, 500.0, 400.0),
        "the party's explored is not the goblin's"
    );
    assert!(v.ghosts.is_empty());
    assert_eq!(v.seen, ["t-gob2"]);
    assert_eq!(m, kept);
    assert_eq!(
        view(&els, "cena", Ask::Token("t-zq"), &mut m).unwrap_err(),
        SoloError::NoToken
    );
}

#[test]
fn a_range_of_zero_sees_nothing() {
    let w = World {
        ana_tok: json!({ "size": 1, "vision": { "range": 0 } }),
        bia: None,
        ..World::default()
    };
    let mut m = Memory::default();
    let v = view(&w.elements(), "cena", Ask::Explore, &mut m).unwrap();
    assert!(!v.insight.any());
    assert!(v.covered.count() == (v.raster.cols * v.raster.rows) as usize);
    assert_eq!(v.seen, ["t-ana"]);
    // A range of two cells (3 units of 1.5 a cell) in daylight: her whole
    // line of sight, past her range (the maintainer, 2026-11-21: only a
    // wall hides by day).
    let w = World {
        ana_tok: json!({ "size": 1, "vision": { "range": 3 } }),
        bia: None,
        ..World::default()
    };
    let v = view(&w.elements(), "cena", Ask::Explore, &mut m).unwrap();
    assert!(at(&v.insight, 224.0, 224.0));
    assert!(at(&v.insight, 600.0, 224.0), "beyond two cells, by day");
}

#[test]
fn bounds_and_bad_elements_are_refused() {
    assert_eq!(Elements::of("{}").unwrap_err(), SoloError::NotElements);
    assert_eq!(Elements::of("[1]").unwrap_err(), SoloError::NotElements);
    let many = format!("[{}]", vec!["{}"; ELEMENTS_MOST + 1].join(","));
    assert_eq!(Elements::of(&many).unwrap_err(), SoloError::TooMany);
    let big = format!("[\"{}\"]", "x".repeat(ELEMENTS_BYTES_MOST));
    assert_eq!(Elements::of(&big).unwrap_err(), SoloError::TooBig);
    let els = World::default().elements();
    assert_eq!(
        view(&els, "zq", Ask::Explore, &mut Memory::default()).unwrap_err(),
        SoloError::NoScene
    );
    // A scene with no vision is no scene of solo play.
    let plain = json!([{ "id": "s", "type": "frame", "x": 0, "y": 0, "width": 100, "height": 100,
        "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "version": 1 } } } } }]);
    let els = Elements::of(&plain.to_string()).unwrap();
    assert_eq!(
        view(&els, "s", Ask::Explore, &mut Memory::default()).unwrap_err(),
        SoloError::NoScene
    );
}

#[test]
fn a_memory_is_cleared_as_asked_and_bad_bytes_read_as_none() {
    let mut m = Memory::default();
    let mut w = World::default();
    explore(&w, &mut m);
    w.ana = (192.0, 1152.0);
    w.bia = Some((320.0, 1152.0));
    explore(&w, &mut m);
    assert_eq!(m.ghosts.len(), 1);
    let mut f = m.clone();
    assert_eq!(f.clear(Clear::Forget), 1);
    assert!(f.explored.is_none() && f.ghosts.len() == 1);
    let mut g = m.clone();
    assert_eq!(g.clear(Clear::Ghost("t-zq")), 0);
    assert_eq!(g.clear(Clear::Ghost("t-gob1")), 1);
    assert!(g.ghosts.is_empty() && g.explored.is_some());
    assert_eq!(m.clear(Clear::Reset), 2);
    assert!(m.is_empty());
    assert_eq!(Memory::of_bytes(b"not json"), Memory::default());
    assert_eq!(Memory::of_bytes(br#"{"v":2}"#), Memory::default());
    // A deflated bomb stops at the squares' bytes.
    let bomb = {
        use base64::Engine;
        let z = miniz_oxide::deflate::compress_to_vec_zlib(&vec![0_u8; 1 << 20], 6);
        base64::engine::general_purpose::STANDARD.encode(z)
    };
    let bytes = json!({ "v": 1, "explored": { "cols": 8, "rows": 8, "bits": bomb }, "ghosts": [], "served": [] });
    assert_eq!(
        Memory::of_bytes(bytes.to_string().as_bytes()),
        Memory::default()
    );
}

/// A dark scene's solo view carries the light over its squares in sight by
/// the rule a player's served glow is made by (`Lit::seen_by`), from the
/// lit squares the sight was narrowed by; by day, none (2026-11-24: the
/// window no longer works it out again).
#[test]
fn a_dark_scenes_view_carries_the_glow_a_player_would_be_served() {
    let torch = json!({ "size": 1, "light": { "bright": 3, "dim": 6 } });
    let els = |level: &str| {
        let mut scene = scene_el(json!({}), &[]);
        scene["customData"]["canvas"]["verso"]["scene"]["light"] = json!(level);
        let all = json!([scene, token("t-ana", "Ana", 192.0, 192.0, torch.clone())]);
        Elements::of(&all.to_string()).unwrap()
    };
    let dark = els("dark");
    let mut m = Memory::default();
    for ask in [Ask::Token("t-ana"), Ask::Outline] {
        let v = view(&dark, "cena", ask, &mut m).unwrap();
        let sc = scenes_of(
            dark.els
                .iter()
                .map(|(id, v, s)| (id.as_str(), &**v, s.clone())),
        )
        .into_iter()
        .find(|s| s.id == "cena")
        .unwrap();
        let want = sc
            .lit(&|t| t.rect, &|_, _| None)
            .and_then(|l| l.seen_by(&v.insight));
        let g = v.glow.as_ref().expect("her torch's glow");
        assert_eq!(v.glow, want, "{ask:?}");
        assert_eq!(g.rings.len(), 1);
        assert_eq!(g.lit, v.insight, "in the dark she sees what is lit");
        assert!(at(&g.lit, 224.0, 400.0) && !at(&g.lit, 224.0, 600.0));
    }
    let v = view(&els("daylight"), "cena", Ask::Token("t-ana"), &mut m).unwrap();
    assert!(v.insight.any() && v.glow.is_none(), "by day no glow");
}
