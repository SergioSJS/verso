// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;
use crate::board_vision::scenes_of;
use serde_json::json;

/// A scene of 800 × 400 with vision and the light level `level`, a wall
/// across it at x = 400 of kind `blocks` with a gap from y = 180 to 220
/// (an open doorway), `lights` placed, Ana's token west at (200, 200)
/// with `ana` merged into her token.
fn board(level: Option<&str>, blocks: &str, lights: Value, ana: Value) -> Value {
    let mut scene = json!({ "version": 1, "vision": {}, "lights": lights,
        "walls": { "segments": [
          { "id": "w1", "line": [400, 0, 400, 180], "blocks": blocks },
          { "id": "w2", "line": [400, 220, 400, 400], "blocks": blocks } ] } });
    if let Some(l) = level {
        scene["light"] = json!(l);
    }
    let mut token = json!({ "name": "Ana" });
    if let (Some(t), Some(a)) = (token.as_object_mut(), ana.as_object()) {
        for (k, v) in a {
            t.insert(k.clone(), v.clone());
        }
    }
    json!({ "nodes": [
        { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 400,
          "verso": { "scene": scene } },
        { "id": "ana", "type": "file", "file": "Ana.md", "x": 160, "y": 160, "width": 80, "height": 80,
          "verso": { "token": token } }
    ], "edges": [] })
}

fn scenes(c: &Value) -> Vec<VisionScene> {
    let nodes: Vec<(String, Value)> = c["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|n| {
            (
                n["id"].as_str().unwrap_or_default().to_owned(),
                json!({ "id": n["id"], "customData": { "canvas": n } }),
            )
        })
        .collect();
    scenes_of(nodes.iter().map(|(id, v)| {
        let scene = Scene::of_node(&v["customData"]["canvas"]).map(Arc::new);
        (id.as_str(), v, scene)
    }))
}

/// What Ana sees on `c`, as a whole raster's bits.
fn ana_sees(c: &Value) -> Bits {
    let all = scenes(c);
    let sc = &all[0];
    let t = sc.tokens.iter().find(|t| t.id == "ana");
    let mut b = Bits::new(sc.raster.cols, sc.raster.rows, false);
    let lit = sc.lit(&|t| t.rect, &|_, _| None);
    if let Some(t) = t
        && let Some(p) = sc.lit_sight(t, &t.rect, &|_, _| None, lit.as_ref().map(|l| &l.any))
    {
        p.or_into(&mut b);
    }
    b
}

fn at(c: &Value, b: &Bits, x: f64, y: f64) -> bool {
    let all = scenes(c);
    all[0]
        .square_at([x, y])
        .is_some_and(|(col, row)| b.get(col, row))
}

#[test]
fn daylight_and_dim_change_nothing() {
    for level in [None, Some("daylight"), Some("dim")] {
        let c = board(level, "sight+light", json!([]), json!({}));
        let b = ana_sees(&c);
        assert!(at(&c, &b, 100.0, 100.0), "{level:?}");
        assert!(at(&c, &b, 600.0, 200.0), "through the doorway, {level:?}");
        let all = scenes(&c);
        assert_eq!(
            all[0].light_walls.is_some(),
            level == Some("dim"),
            "light read only when not daylight (dim: drawn)"
        );
    }
}

#[test]
fn in_the_dark_with_no_light_nothing_is_seen() {
    let c = board(Some("dark"), "sight+light", json!([]), json!({}));
    assert!(!ana_sees(&c).any());
    // A word this build does not know is dark (fails closed).
    let c = board(Some("dusk?"), "sight+light", json!([]), json!({}));
    assert!(!ana_sees(&c).any());
}

#[test]
fn a_placed_light_shows_only_what_it_lights_inside_sight() {
    // A light east of the wall, 2 units a cell (no grid: board units).
    let lights = json!([{ "id": "l1", "x": 600, "y": 200, "bright": 60, "dim": 120 }]);
    let c = board(Some("dark"), "sight+light", lights, json!({}));
    let b = ana_sees(&c);
    assert!(at(&c, &b, 600.0, 200.0), "lit and seen through the doorway");
    assert!(
        !at(&c, &b, 600.0, 330.0),
        "lit but behind the wall from her"
    );
    assert!(
        !at(&c, &b, 760.0, 200.0),
        "in sight, past the light's reach"
    );
    assert!(!at(&c, &b, 200.0, 200.0), "her own square is dark");
    // An unreadable light gives none.
    let bad = json!([{ "id": "l1", "x": 600, "y": 200, "bright": "far" }]);
    assert!(!ana_sees(&board(Some("dark"), "sight+light", bad, json!({}))).any());
}

#[test]
fn a_carried_torch_lights_around_its_token() {
    let c = board(
        Some("dark"),
        "sight+light",
        json!([]),
        json!({ "light": { "bright": 40, "dim": 80 } }),
    );
    let b = ana_sees(&c);
    assert!(at(&c, &b, 200.0, 200.0));
    assert!(at(&c, &b, 250.0, 200.0));
    assert!(!at(&c, &b, 100.0, 50.0), "past the torch's 80 units");
}

#[test]
fn darkvision_sees_unlit_within_its_range() {
    let c = board(
        Some("dark"),
        "sight+light",
        json!([]),
        json!({ "vision": { "darkvision": 100 } }),
    );
    let b = ana_sees(&c);
    assert!(at(&c, &b, 200.0, 200.0));
    assert!(at(&c, &b, 260.0, 200.0));
    assert!(!at(&c, &b, 40.0, 40.0), "past 100 units");
    // Never past the token's own range.
    let c = board(
        Some("dark"),
        "sight+light",
        json!([]),
        json!({ "vision": { "range": 40, "darkvision": 100 } }),
    );
    let b = ana_sees(&c);
    assert!(at(&c, &b, 200.0, 200.0));
    assert!(!at(&c, &b, 260.0, 200.0));
}

#[test]
fn a_sight_wall_lets_light_by_and_a_light_wall_stops_it() {
    // A light west of the wall, close to it; Ana west too. Probing east,
    // past the wall, under a light whose reach crosses it.
    let lights = json!([{ "id": "l1", "x": 380, "y": 100, "dim": 120 }]);
    // `light`: sight passes (she would see east), light stops: dark east.
    let c = board(Some("dark"), "light", lights.clone(), json!({}));
    let b = ana_sees(&c);
    assert!(at(&c, &b, 360.0, 100.0), "lit on her side");
    assert!(!at(&c, &b, 440.0, 60.0), "the light wall stops the light");
    // `sight`: sight stops at the wall, light passes, but she cannot see it.
    let c = board(Some("dark"), "sight", lights.clone(), json!({}));
    let b = ana_sees(&c);
    assert!(!at(&c, &b, 440.0, 60.0), "her sight stops at the wall");
    // `move`: neither stopped.
    let c = board(Some("dark"), "move", lights, json!({}));
    let b = ana_sees(&c);
    assert!(at(&c, &b, 440.0, 60.0));
}

#[test]
fn a_light_outside_the_scene_gives_none() {
    let lights = json!([{ "id": "l1", "x": 900, "y": 200, "dim": 800 }]);
    assert!(!ana_sees(&board(Some("dark"), "sight+light", lights, json!({}))).any());
}

#[test]
fn radii_are_in_the_grids_units() {
    // A grid of 50 units a cell, 5 feet a cell: a light of 10 feet is 100.
    let mut c = board(
        Some("dark"),
        "sight+light",
        json!([{ "id": "l1", "x": 200, "y": 200, "dim": 10 }]),
        json!({}),
    );
    c["nodes"][0]["verso"]["scene"]["grid"] = json!({ "size": 50, "distance": 5 });
    let b = ana_sees(&c);
    assert!(at(&c, &b, 260.0, 200.0));
    assert!(!at(&c, &b, 330.0, 200.0));
}

#[test]
fn narrowing_keeps_a_patch_in_its_window() {
    let ra = Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap_or(Raster {
        x: 0.0,
        y: 0.0,
        step: 8.0,
        cols: 100,
        rows: 50,
    });
    let mut sight = Bits::new(70, 10, false);
    for r in 0..10 {
        sight.fill(r, 0, 69, true);
    }
    let p = Patch {
        r0: 5,
        c0: 13,
        bits: sight,
    };
    let mut lit = Bits::new(ra.cols, ra.rows, false);
    lit.fill(7, 20, 90, true);
    let n = narrow(&p, &lit, None).map(|n| n.bits);
    let n = n.unwrap_or_else(|| Bits::new(1, 1, false));
    assert_eq!(
        n.count(),
        63,
        "row 7, columns 20..=82 of the patch's 13..=82"
    );
    assert!(n.get(7, 2) && !n.get(6, 2) && n.get(69, 2));
    assert!(narrow(&p, &Bits::new(ra.cols, ra.rows, false), None).is_none());
}

/// The maintainer's rule A of 2026-11-20: a lit place is hidden only by a
/// wall; a light shows what it lights to a token that has it in line of
/// sight even beyond the token's own range; unlit, only darkvision.
#[test]
fn a_lit_place_beyond_her_range_is_seen_down_the_line_of_sight() {
    // A lamp east of the doorway, Ana west with a range of 60 units only.
    let lights = json!([{ "id": "l1", "x": 600, "y": 200, "bright": 60, "dim": 120 }]);
    let c = board(
        Some("dark"),
        "sight+light",
        lights.clone(),
        json!({ "vision": { "range": 60 } }),
    );
    let b = ana_sees(&c);
    assert!(
        at(&c, &b, 600.0, 200.0),
        "lit, 400 units off, past her range of 60: seen through the doorway"
    );
    assert!(
        !at(&c, &b, 600.0, 330.0),
        "lit but behind the wall from her"
    );
    assert!(!at(&c, &b, 200.0, 200.0), "her own square is unlit");
}

/// The maintainer, 2026-11-21: in daylight a token sees everything in its
/// line of sight, with no range; only a wall hides (in a scene with
/// character vision). Dim shows what daylight shows.
#[test]
fn in_daylight_and_dim_she_sees_past_her_range_and_never_behind_a_wall() {
    for level in [None, Some("daylight"), Some("dim")] {
        let c = board(
            level,
            "sight+light",
            json!([]),
            json!({ "vision": { "range": 60 } }),
        );
        let b = ana_sees(&c);
        assert!(at(&c, &b, 200.0, 200.0), "her own square, {level:?}");
        assert!(
            at(&c, &b, 380.0, 60.0),
            "her side, past her range of 60, {level:?}"
        );
        assert!(
            at(&c, &b, 600.0, 200.0),
            "through the doorway, 400 units off, {level:?}"
        );
        assert!(
            !at(&c, &b, 600.0, 330.0),
            "behind the wall from her, {level:?}"
        );
        // Her cone still turns her sight: facing west, not east.
        let c = board(
            level,
            "sight+light",
            json!([]),
            json!({ "vision": { "range": 60, "angle": 90, "facing": 180 } }),
        );
        let b = ana_sees(&c);
        assert!(at(&c, &b, 20.0, 200.0), "west, in her cone, {level:?}");
        assert!(!at(&c, &b, 380.0, 200.0), "east, behind her, {level:?}");
        // A range of 0, a vision it cannot read: she sees nothing.
        for blind in [json!({ "range": 0 }), json!({ "range": "far" })] {
            let c = board(level, "sight+light", json!([]), json!({ "vision": blind }));
            assert!(!ana_sees(&c).any(), "{blind}, {level:?}");
        }
    }
}

#[test]
fn a_blind_token_sees_nothing_lit_in_the_dark_either() {
    let lights = json!([{ "id": "l1", "x": 600, "y": 200, "dim": 120 }]);
    let c = board(
        Some("dark"),
        "sight+light",
        lights,
        json!({ "vision": { "range": 0, "darkvision": 60 } }),
    );
    assert!(!ana_sees(&c).any());
}

#[test]
fn unlit_past_her_darkvision_is_not_seen_and_lit_past_it_is() {
    // Darkvision of 60, no range; a lamp far east lights round itself.
    let lights = json!([{ "id": "l1", "x": 600, "y": 200, "dim": 60 }]);
    let c = board(
        Some("dark"),
        "sight+light",
        lights,
        json!({ "vision": { "darkvision": 60 } }),
    );
    let b = ana_sees(&c);
    assert!(at(&c, &b, 210.0, 200.0), "within darkvision");
    assert!(!at(&c, &b, 330.0, 200.0), "unlit, past darkvision");
    assert!(at(&c, &b, 600.0, 200.0), "lit, far past darkvision");
}

/// Decided 2026-11-21 (one field, darkvision): a token given darkvision
/// and no range sees, in daylight and dim, its whole line of sight; the
/// darkvision bounds only what is unlit in the dark.
#[test]
fn with_darkvision_and_no_range_she_sees_her_whole_line_of_sight_by_day() {
    for level in [None, Some("dim")] {
        let c = board(
            level,
            "sight+light",
            json!([]),
            json!({ "vision": { "darkvision": 60 } }),
        );
        let b = ana_sees(&c);
        assert!(at(&c, &b, 380.0, 60.0), "past her darkvision, {level:?}");
        assert!(at(&c, &b, 600.0, 200.0), "through the doorway, {level:?}");
        assert!(!at(&c, &b, 600.0, 330.0), "behind the wall, {level:?}");
    }
}

#[test]
fn the_lit_squares_carry_a_bright_core_and_the_flicker() {
    let lights = json!([
        { "id": "l1", "x": 600, "y": 200, "bright": 40, "dim": 120, "flicker": true },
        { "id": "l2", "x": 100, "y": 100, "dim": 40 }
    ]);
    let c = board(Some("dark"), "sight+light", lights, json!({}));
    let all = scenes(&c);
    let sc = &all[0];
    let lit = sc.lit(&|t| t.rect, &|_, _| None).unwrap_or_else(|| Lit {
        any: Bits::new(1, 1, false),
        core: Bits::new(1, 1, false),
        waver: Bits::new(1, 1, false),
        rings: Vec::new(),
        hues: Vec::new(),
    });
    let on = |b: &Bits, x: f64, y: f64| sc.square_at([x, y]).is_some_and(|(c, r)| b.get(c, r));
    assert!(on(&lit.core, 600.0, 200.0) && on(&lit.any, 600.0, 200.0));
    assert!(
        on(&lit.any, 690.0, 200.0) && !on(&lit.core, 690.0, 200.0),
        "dim only"
    );
    assert!(on(&lit.waver, 600.0, 200.0), "the flickering lamp");
    assert!(
        on(&lit.any, 100.0, 100.0) && !on(&lit.waver, 100.0, 100.0),
        "a steady lamp"
    );
    assert!(!on(&lit.core, 100.0, 100.0), "no bright radius: no core");
    // What a viewer is drawn: only what she sees, and the flicker as one bit.
    let mut half = Bits::new(sc.raster.cols, sc.raster.rows, false);
    for r in 0..sc.raster.rows {
        half.fill(r, 0, sc.raster.cols / 2 - 1, true);
    }
    let g = lit.seen_by(&half).unwrap_or_else(|| Glow {
        lit: Bits::new(1, 1, false),
        core: Bits::new(1, 1, false),
        waver: true,
        rings: Vec::new(),
        hues: Vec::new(),
    });
    assert!(on(&g.lit, 100.0, 100.0) && !on(&g.lit, 600.0, 200.0));
    assert!(
        !g.waver,
        "the flickering lamp's squares are out of her sight"
    );
    let served = g.served(&sc.raster).to_string();
    for word in [
        "\"light\"",
        "\"lights\"",
        "\"bright\"",
        "\"dim\"",
        "l1",
        "l2",
        "flicker",
    ] {
        assert!(!served.contains(word), "{word} in {served}");
    }
}

#[test]
fn a_square_is_lit_when_the_lights_disc_touches_it() {
    // ADR 0121 item 11: DECIDED 2026-11-21 by the centre (no longer the
    // whole square); since 2026-11-23 the light's disc touching the square
    // (its centre still in the light's line of sight). Named
    // `a_square_is_lit_when_its_centre_is_inside_the_lights_radius` until
    // 2026-11-24.
    let lights = json!([{ "id": "l1", "x": 600, "y": 200, "dim": 120 },
        { "id": "l2", "x": 440, "y": 100, "dim": 60 }]);
    let c = board(Some("dark"), "sight+light", lights, json!({}));
    let all = scenes(&c);
    let lit = all[0].lit(&|t| t.rect, &|_, _| None).map(|l| l.any);
    let lit = lit.unwrap_or_else(|| Bits::new(1, 1, false));
    // The square of x 712–720: its centre 116 off, its far corner past 120.
    assert!(at(&c, &lit, 716.0, 200.0), "its centre inside: lit");
    // The square of x 720–728: its near edge at 120 exactly, its centre 124
    // off: the disc does not reach into it.
    assert!(
        !at(&c, &lit, 724.0, 200.0),
        "the disc only meets its edge: dark"
    );
    // The square of x 680–688, y 288–296: its centre 124.6 off, its near
    // corner (680, 288) 118.9 off — the disc touches it.
    assert!(
        at(&c, &lit, 684.0, 292.0),
        "its centre outside, the disc touching it: lit"
    );
    // Her sight is still wholly in (N-B4): she sees the lit square through
    // the doorway, and never a square the wall crosses.
    let b = ana_sees(&c);
    assert!(at(&c, &b, 716.0, 200.0));
    // The square the wall at x = 400 runs along is lit by l2 (its centre
    // east of the wall), and still not hers: the wall stops her sight.
    assert!(at(&c, &lit, 404.0, 100.0));
    assert!(
        !at(&c, &b, 404.0, 100.0),
        "the wall's own squares are not hers"
    );
}

#[test]
fn a_bright_core_is_a_square_whose_centre_is_inside_its_radius() {
    let ra = Raster {
        x: 0.0,
        y: 0.0,
        step: 8.0,
        cols: 20,
        rows: 20,
    };
    let mut all = Bits::new(20, 20, false);
    for r in 0..20 {
        all.fill(r, 0, 19, true);
    }
    let p = Patch {
        r0: 0,
        c0: 0,
        bits: all,
    };
    // Round (80, 80) the centres lie 4 and 12 off on each axis: the 2 × 2
    // squares touching it at √(4²+4²) ≈ 5.7, the next eight at
    // √(4²+12²) ≈ 12.6, the four corners of that ring at √(12²+12²) ≈ 17.
    let w = within(&p, &ra, [80.0, 80.0], 12.0);
    assert!(w.bits.get(9, 9) && w.bits.get(10, 10) && w.bits.get(9, 10));
    assert!(!w.bits.get(9, 8) && !w.bits.get(11, 9));
    assert_eq!(w.bits.count(), 4);
    let w = within(&p, &ra, [80.0, 80.0], 16.0);
    assert!(
        w.bits.get(9, 8) && w.bits.get(11, 9),
        "a centre inside, a corner out"
    );
    assert!(!w.bits.get(8, 8));
    assert_eq!(w.bits.count(), 12);
    assert_eq!(within(&p, &ra, [80.0, 80.0], 17.0).bits.count(), 16);
}

/// The glow she is served of a dark scene, seen through `shown`.
fn served_glow(c: &Value, shown: impl Fn(u32, u32) -> bool) -> String {
    let all = scenes(c);
    let sc = &all[0];
    let Some(lit) = sc.lit(&|t| t.rect, &|_, _| None) else {
        return String::new();
    };
    let mut b = Bits::new(sc.raster.cols, sc.raster.rows, false);
    for r in 0..sc.raster.rows {
        for col in 0..sc.raster.cols {
            if shown(col, r) {
                b.fill(r, col, col, true);
            }
        }
    }
    lit.seen_by(&b)
        .map(|g| g.served(&sc.raster).to_string())
        .unwrap_or_default()
}

#[test]
fn each_light_in_its_colour_only_when_the_scene_says_so_and_only_where_she_sees() {
    // ADR 0121 item 11, DECIDED 2026-11-21: off (the default) her glow is
    // warm and no light's colour is served; on, her lit squares carry the
    // colour of their nearest light — never a light she sees no square of.
    let lights = json!([
        { "id": "l1", "x": 600, "y": 200, "dim": 120, "color": "#a1b2c3" },
        { "id": "l2", "x": 100, "y": 100, "dim": 40, "color": "#0d0e0f" }
    ]);
    let mut c = board(Some("dark"), "sight+light", lights, json!({}));
    let off = served_glow(&c, |_, _| true);
    assert!(off.contains("\"lit\""), "{off}");
    assert!(
        !off.contains("a1b2c3") && !off.contains("0d0e0f") && !off.contains("tint"),
        "the switch off: no colour, {off}"
    );
    c["nodes"][0]["verso"]["scene"]["hues"] = json!(true);
    let on = served_glow(&c, |_, _| true);
    assert!(
        on.contains("#a1b2c3") && on.contains("#0d0e0f"),
        "on: each light's colour, {on}"
    );
    // She sees only the west half: the east lamp's colour is never served.
    let cols = scenes(&c)[0].raster.cols;
    let west = served_glow(&c, |col, _| col < cols / 2);
    assert!(west.contains("#0d0e0f"), "{west}");
    assert!(
        !west.contains("a1b2c3"),
        "a light she sees no square of: {west}"
    );
    for word in [
        "\"light\"",
        "\"lights\"",
        "\"dim\"",
        "\"color\"",
        // An id as it would be sent, a string: the packed squares may hold
        // the letters by chance (they did once the light's disc touched
        // more squares, 2026-11-23).
        "\"l1\"",
        "\"l2\"",
    ] {
        assert!(!on.contains(word), "{word} in {on}");
    }
}

#[test]
fn a_secret_tokens_light_gives_no_colour_even_with_the_colours_on() {
    let mut c = board(
        Some("dark"),
        "sight+light",
        json!([]),
        json!({ "light": { "dim": 80, "color": "#a1b2c3" } }),
    );
    c["nodes"][0]["verso"]["scene"]["hues"] = json!(true);
    assert!(served_glow(&c, |_, _| true).contains("#a1b2c3"));
    c["nodes"][1]["verso"]["secret"] = json!(true);
    let secret = served_glow(&c, |_, _| true);
    assert!(!secret.contains("a1b2c3"), "{secret}");
}

#[test]
fn a_tokens_light_put_out_lights_nothing_and_keeps_its_radii() {
    let lit = json!({ "verso": { "token": { "light": { "bright": 2, "dim": 4 } } } });
    assert!(carried_of(&lit, 10.0).is_some());
    let out = json!({ "verso": { "token": { "light": { "bright": 2, "dim": 4, "off": true } } } });
    assert!(carried_of(&out, 10.0).is_none(), "put out");
    let on = json!({ "verso": { "token": { "light": { "bright": 2, "dim": 4, "off": false } } } });
    assert_eq!(carried_of(&on, 10.0).map(|c| c.range), Some(40.0));
}
