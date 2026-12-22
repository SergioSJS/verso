// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Dynamic lighting (ADR 0121 item 11, step T13), against a real server:
//! the leak canary of item 14's row *Lights, darkness, darkvision*. The
//! vision scene of `tests_board_vision` made dark by the game master, a
//! lamp of his placed and moved, a torch on the orc behind the shut door.
//! A player is served only what her token sees lit — never a light, its
//! place, radius or colour, the scene's level, another token's light, nor
//! what lies in her sight unlit — and the game master's token view shows
//! her the same.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, clean, hear, join, send};
use crate::tests_board_vision::{SHUT, door, element, nodes, served_fog, staged};
use crate::tests_campaign::Mesa;

/// What a player is never served of the lighting, whatever she sees.
const LIGHTING: &[&str] = &[
    "zqlamp",
    "#zq1234",
    "\"lights\"",
    "\"light\"",
    "\"bright\"",
    "\"dim\"",
    "darkvision",
];

fn never() -> Vec<&'static str> {
    let mut all: Vec<&str> = LIGHTING.to_vec();
    all.extend(["zqleste", "zqmapa", "Barão", "zqwall", "\"segments\""]);
    all
}

fn shut() -> Vec<&'static str> {
    let mut all: Vec<&str> = LIGHTING.to_vec();
    all.extend(SHUT);
    all
}

/// The game master's window writes the node `id` (at `index`) of the
/// board changed by `change`.
async fn gm_puts(
    m: &mut Mesa,
    gm: &Doc,
    (id, index): (&str, &str),
    version: i64,
    change: impl Fn(&mut Value),
) {
    let mut n = nodes(&json!({}))
        .into_iter()
        .find(|n| n["id"] == id)
        .expect("the node");
    change(&mut n);
    let u = put(gm, id, version, 90 + version, &element(&n, index));
    let (sent, _) = send(&mut m.owner, &u, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// The scene made dark, `lights` placed (the orc's torch set apart).
fn dark(lights: Value) -> impl Fn(&mut Value) {
    move |n: &mut Value| {
        n["verso"]["scene"]["light"] = json!("dark");
        n["verso"]["scene"]["lights"] = lights.clone();
    }
}

fn lamp(x: i64, y: i64) -> Value {
    json!([{ "id": "zqlamp", "x": x, "y": y, "bright": 40, "dim": 100, "color": "#zq1234" }])
}

/// How many squares she is served in sight now.
pub(crate) fn in_sight(c: &Copy) -> usize {
    let fog = served_fog(c);
    let Some(bits) = fog["sight"].as_str() else {
        return 0;
    };
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).expect("raster");
    let mask = json!({ "v": 1, "step": fog["step"], "cols": fog["cols"], "rows": fog["rows"], "bits": bits });
    verso_core::board_fog::start_of(Some(&mask), &ra).count()
}

fn view_squares(view: &Value) -> usize {
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).expect("raster");
    let o = &view["ok"];
    let mask = json!({ "v": 1, "step": o["step"], "cols": o["cols"], "rows": o["rows"], "bits": o["sight"] });
    verso_core::board_fog::start_of(Some(&mask), &ra).count()
}

async fn follow(m: &mut Mesa, ana: &Copy, canaries: &[&str]) {
    let h = hear(&mut m.ana, 600, canaries).await;
    assert!(!h.iter().any(|e| e["event"] == "collab-closed"), "{h:?}");
    ana.take(&h);
}

#[test]
fn a_player_is_served_only_what_her_token_sees_lit() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        // In daylight (T12): her room in sight, her card west shown.
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let day = in_sight(&ana);
        assert!(day > 0 && ana.element("lit").is_some());
        // Dark, a lamp far from her card, a torch on the orc behind the
        // shut door: her sight narrows to the lamp's reach, her card goes.
        gm_puts(&mut m, &gm, ("s", "a0"), 2, dark(lamp(300, 60))).await;
        gm_puts(&mut m, &gm, ("t-orc", "a5"), 2, |n| {
            n["verso"]["token"]["light"] = json!({ "dim": 80, "color": "#zq1234" });
        })
        .await;
        follow(&mut m, &ana, &shut()).await;
        let lamp_lit = in_sight(&ana);
        assert!(lamp_lit > 0 && lamp_lit < day, "{lamp_lit} of {day}");
        assert!(ana.element("lit").is_none(), "her card is unlit");
        assert!(ana.element("t-ana").is_some(), "her own token stays hers");
        clean("her base", &ana.base(), &shut());
        // The game master's token view shows him what she is served.
        let view = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            )
            .await;
        assert_eq!(view_squares(&view), lamp_lit, "{view}");
        // He moves the lamp onto her card: it comes, the lamp does not.
        gm_puts(&mut m, &gm, ("s", "a0"), 3, dark(lamp(60, 320))).await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("lit").is_some(), "lit now");
        // The door opened: the orc stands in his own torch's light, seen
        // through the gap; his card east, unlit, never comes; his torch is
        // cut from the token she is served.
        assert!(door(&mut m, true).await.get("ok").is_some());
        follow(&mut m, &ana, &never()).await;
        let orc = ana.element("t-orc").expect("the orc, lit by its torch");
        assert!(!orc.to_string().contains("zq1234"), "{orc}");
        assert!(ana.element("dark").is_none(), "his card east is unlit");
        clean("her base", &ana.base(), &never());
        // Daylight again: everything in sight is shown again.
        gm_puts(&mut m, &gm, ("s", "a0"), 4, |n| {
            n["verso"]["scene"]["light"] = json!("daylight");
        })
        .await;
        follow(&mut m, &ana, &never()).await;
        assert!(in_sight(&ana) >= day, "daylight shows her room again");
    });
}

#[test]
fn darkvision_shows_her_the_dark_near_her_token_only() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        gm_puts(&mut m, &gm, ("s", "a0"), 2, dark(json!([]))).await;
        let (_, ana, _) = join(&mut m.ana, &shut()).await;
        assert_eq!(in_sight(&ana), 0, "dark, no light, no darkvision");
        // Her token given darkvision of 60 (the grid has no distance: board
        // units): she sees around her, not her card 140 units away.
        gm_puts(&mut m, &gm, ("t-ana", "a4"), 2, |n| {
            n["verso"]["token"]["vision"] = json!({ "darkvision": 60 });
        })
        .await;
        follow(&mut m, &ana, &shut()).await;
        assert!(in_sight(&ana) > 0);
        assert!(ana.element("lit").is_none());
        let mine = ana.element("t-ana").expect("her token");
        assert!(!mine.to_string().contains("darkvision"), "{mine}");
        // A lamp on her card, past her darkvision, her token with no range
        // (2026-11-21: one field, darkvision): lit, it comes.
        gm_puts(&mut m, &gm, ("s", "a0"), 3, dark(lamp(60, 320))).await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("lit").is_some(), "lit, past her darkvision");
    });
}

/// The scene as she is served it (its `verso.scene`).
fn served_scene(c: &Copy) -> Value {
    c.element("s").expect("the scene")["customData"]["canvas"]["verso"]["scene"].clone()
}

/// Whether the square at a board point is lit in the glow she is served
/// (C of 2026-11-20); `key` is `lit` or `core`.
fn glow_at(c: &Copy, key: &str, x: f64, y: f64) -> bool {
    let g = &served_scene(c)["glow"];
    let Some(bits) = g[key].as_str() else {
        return false;
    };
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).expect("raster");
    let mask =
        json!({ "v": 1, "step": g["step"], "cols": g["cols"], "rows": g["rows"], "bits": bits });
    let on = verso_core::board_fog::start_of(Some(&mask), &ra);
    verso_core::board_vision::square_at(&ra, [x, y]).is_some_and(|(col, row)| on.get(col, row))
}

/// The maintainer's rule A of 2026-11-20: a lit place is hidden only by a
/// wall; a light shows what it lights to a token that has it in line of
/// sight, beyond the token's own range. Her token sees 40 units only; the
/// lamp lights her card 160 units off: it comes, and the glow with it.
#[test]
fn a_lit_card_beyond_her_range_is_served_with_its_glow() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged_with(
            json!({}),
            &[("vision", json!({ "range": 40 }))],
        )
        .await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(
            served_scene(&ana).get("gloom").is_none(),
            "daylight: no darkness"
        );
        // Dark, no light: her card past her range, unlit, goes.
        gm_puts(&mut m, &gm, ("s", "a0"), 2, dark(json!([]))).await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("lit").is_none(), "dark, unlit: not seen");
        gm_puts(&mut m, &gm, ("s", "a0"), 3, dark(lamp(60, 320))).await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("lit").is_some(), "lit, past her range: seen");
        let sc = served_scene(&ana);
        assert_eq!(sc["gloom"], json!(2), "{sc}");
        assert!(glow_at(&ana, "lit", 60.0, 320.0) && glow_at(&ana, "core", 60.0, 320.0));
        assert!(!glow_at(&ana, "lit", 600.0, 320.0), "never past the wall");
        clean("her base", &ana.base(), &shut());
        // The lamp moved behind the shut door: nothing lit she sees, no
        // glow at all (a glow would say where the light stands).
        gm_puts(&mut m, &gm, ("s", "a0"), 4, dark(lamp(600, 320))).await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("lit").is_none());
        assert!(
            served_scene(&ana).get("glow").is_none(),
            "{}",
            served_scene(&ana)
        );
        clean("her base", &ana.base(), &shut());
    });
}

/// Rule A's other half: in a scene with no character vision the light is
/// drawn only — the darkness and the glow, stopped by a wall that stops
/// light — and hides nothing; never a light's id, place, radius or colour.
#[test]
fn a_scene_without_vision_draws_its_light_and_hides_nothing() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged(Value::Null).await;
        gm_puts(&mut m, &gm, ("s", "a0"), 2, |n| {
            n["verso"]["scene"]
                .as_object_mut()
                .map(|o| o.remove("vision"));
            dark(lamp(360, 60))(n);
        })
        .await;
        let (_, ana, _) = join(&mut m.ana, LIGHTING).await;
        for id in ["lit", "dark", "t-orc"] {
            assert!(ana.element(id).is_some(), "{id}: nothing hidden");
        }
        let sc = served_scene(&ana);
        assert_eq!(sc["gloom"], json!(2), "{sc}");
        assert!(sc.get("fog").is_none(), "{sc}");
        assert!(glow_at(&ana, "lit", 360.0, 60.0), "{sc}");
        assert!(
            !glow_at(&ana, "lit", 440.0, 60.0),
            "the wall stops the glow"
        );
        clean("her base", &ana.base(), LIGHTING);
        // Penumbra: a little darkness, the glow kept.
        gm_puts(&mut m, &gm, ("s", "a0"), 3, |n| {
            n["verso"]["scene"]
                .as_object_mut()
                .map(|o| o.remove("vision"));
            dark(lamp(360, 60))(n);
            n["verso"]["scene"]["light"] = json!("dim");
        })
        .await;
        follow(&mut m, &ana, LIGHTING).await;
        assert_eq!(served_scene(&ana)["gloom"], json!(1));
        assert!(glow_at(&ana, "lit", 360.0, 60.0));
    });
}

/// The leak canary of the maintainer's daylight rule (2026-11-21: *"ver
/// tudo, mas se tiver com visão de tokens ativo e tiver uma parede, aí
/// tampa"*): by day, in a scene with character vision, her token of 40
/// units' sight is served her card 160 units off in the open, and never
/// what lies behind the shut door — the orc, his card, the wall's words;
/// dim shows what daylight shows. With the door opened, what was behind it
/// comes, as far as it lies.
#[test]
fn by_day_she_is_served_everything_in_her_line_of_sight_and_nothing_behind_a_wall() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged_with(
            json!({}),
            &[("vision", json!({ "range": 40 }))],
        )
        .await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(ana.element("lit").is_some(), "far, in the open: served");
        for id in ["dark", "t-orc", "t-vulto"] {
            assert!(ana.element(id).is_none(), "{id}: behind the wall");
        }
        clean("her base", &ana.base(), SHUT);
        let day = in_sight(&ana);
        // Dim: the same.
        gm_puts(&mut m, &gm, ("s", "a0"), 2, |n| {
            n["verso"]["scene"]["light"] = json!("dim");
        })
        .await;
        follow(&mut m, &ana, &shut()).await;
        assert_eq!(in_sight(&ana), day, "dim shows what daylight shows");
        assert!(ana.element("lit").is_some() && ana.element("dark").is_none());
        clean("her base", &ana.base(), &shut());
        // The game master's token view: the same squares.
        let view = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            )
            .await;
        assert_eq!(view_squares(&view), day, "{view}");
        // The door opened: the orc, past her range, comes through it.
        assert!(door(&mut m, true).await.get("ok").is_some());
        let h = hear(&mut m.ana, 600, &["zqwall", "\"segments\""]).await;
        ana.take(&h);
        assert!(ana.element("t-orc").is_some(), "through the open door");
        assert!(in_sight(&ana) > day);
    });
}

/// A torch-bearer the game master withholds (a secret token, or one under
/// his painted fog), its torch `dim` units, standing at (`x`, `y`).
fn withheld_bearer(id: &str, x: i64, y: i64, dim: i64, secret: bool) -> Value {
    let mut n = crate::tests_board_vision::token(id, "Aberta.md", x, y, "zqspy");
    n["verso"]["token"]["light"] = json!({ "dim": dim, "bright": 20, "color": "#zq1234" });
    if secret {
        n["verso"]["secret"] = json!(true);
    }
    n
}

async fn gm_adds(m: &mut Mesa, gm: &Doc, n: &Value, index: &str) {
    let id = n["id"].as_str().expect("an id");
    let u = put(gm, id, 1, 91, &element(n, index));
    let (sent, _) = send(&mut m.owner, &u, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// Fable 2026-11-21 server B1 (`[PROPOSED]` in ADR 0121 item 11): a light
/// carried by a token a player is not served lights nothing of hers. A
/// secret orc with a torch beside her card, in the dark: no square more in
/// her sight, no glow (its bright core would be centred on his place), the
/// card it would light not served; the game master still has it all.
#[test]
fn a_secret_tokens_torch_lights_nothing_a_player_is_served() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        gm_puts(&mut m, &gm, ("s", "a0"), 2, dark(json!([]))).await;
        let (_, ana, _) = join(&mut m.ana, &shut()).await;
        assert_eq!(in_sight(&ana), 0, "dark, no light");
        gm_adds(
            &mut m,
            &gm,
            &withheld_bearer("t-spy", 40, 260, 120, true),
            "a9",
        )
        .await;
        follow(&mut m, &ana, &shut()).await;
        assert!(ana.element("t-spy").is_none(), "the secret orc");
        assert_eq!(in_sight(&ana), 0, "his torch lights nothing of hers");
        assert!(ana.element("lit").is_none(), "the card he stands by");
        let sc = served_scene(&ana);
        assert!(sc.get("glow").is_none(), "{sc}");
        clean("her base", &ana.base(), &shut());
        // The game master's token view of her shows her the same.
        let view = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            )
            .await;
        assert_eq!(view_squares(&view), 0, "{view}");
    });
}

/// B1's other half: in a scene without vision, a secret bearer's torch and
/// a torch under the painted fog draw no glow outside it (the glow is cut
/// to what the fog leaves, but its edge would still say where he stands).
#[test]
fn a_withheld_tokens_torch_draws_no_glow_in_a_scene_without_vision() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        gm_puts(&mut m, &gm, ("s", "a0"), 2, |n| {
            n["verso"]["scene"]
                .as_object_mut()
                .map(|o| o.remove("vision"));
            dark(json!([]))(n);
        })
        .await;
        let (_, ana, _) = join(&mut m.ana, LIGHTING).await;
        assert!(served_scene(&ana).get("glow").is_none());
        gm_adds(
            &mut m,
            &gm,
            &withheld_bearer("t-spy", 340, 40, 120, true),
            "a9",
        )
        .await;
        follow(&mut m, &ana, LIGHTING).await;
        assert!(ana.element("t-spy").is_none(), "the secret orc");
        let sc = served_scene(&ana);
        assert!(sc.get("glow").is_none(), "secret: {sc}");
        // Not secret, but under the game master's painted fog.
        let mut fog =
            crate::tests_board_fog::fog_item(1, json!(["rect", "cover", 320, 0, 80, 120]));
        fog["id"] = json!("zqfog1");
        let u = put(&gm, "zqfog1", 1, 5, &fog);
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        gm_adds(
            &mut m,
            &gm,
            &withheld_bearer("t-hid", 340, 40, 120, false),
            "b1",
        )
        .await;
        follow(&mut m, &ana, LIGHTING).await;
        assert!(ana.element("t-hid").is_none(), "under the fog");
        let sc = served_scene(&ana);
        assert!(sc.get("glow").is_none(), "fogged: {sc}");
        clean("her base", &ana.base(), LIGHTING);
    });
}

/// Each light in its own colour (ADR 0121 item 11, DECIDED 2026-11-21 by
/// the maintainer): the scene's switch off (the default), her glow carries
/// no colour at all — no message, no base holds a light's colour; on, her
/// lit squares carry the colour of their nearest light, and a light she
/// sees no square of (behind the shut door) gives her nothing still; the
/// switch itself is never served.
#[test]
fn a_lights_colour_is_served_only_with_the_scenes_switch_and_only_where_she_sees() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged_with(
            json!({}),
            &[("vision", json!({ "range": 40 }))],
        )
        .await;
        let lamps = |hues: bool| {
            move |n: &mut Value| {
                n["verso"]["scene"]["light"] = json!("dark");
                n["verso"]["scene"]["lights"] = json!([
                    { "id": "zqlamp", "x": 60, "y": 320, "bright": 40, "dim": 100, "color": "#a1b2c3" },
                    { "id": "zqfar", "x": 600, "y": 320, "bright": 40, "dim": 100, "color": "#b4c5d6" }
                ]);
                if hues {
                    n["verso"]["scene"]["hues"] = json!(true);
                }
            }
        };
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let mut off = shut();
        off.extend(["zqfar", "a1b2c3", "b4c5d6", "\"tint\"", "\"hues\""]);
        gm_puts(&mut m, &gm, ("s", "a0"), 2, lamps(false)).await;
        follow(&mut m, &ana, &off).await;
        assert!(glow_at(&ana, "lit", 60.0, 320.0), "{}", served_scene(&ana));
        clean("her base", &ana.base(), &off);
        let mut on = shut();
        on.extend(["zqfar", "b4c5d6", "\"hues\""]);
        gm_puts(&mut m, &gm, ("s", "a0"), 3, lamps(true)).await;
        follow(&mut m, &ana, &on).await;
        let sc = served_scene(&ana);
        assert!(
            sc["glow"]["tint"].to_string().contains("#a1b2c3"),
            "her lamp's colour: {sc}"
        );
        clean("her base", &ana.base(), &on);
    });
}

/// The squares of `key` (`lit`, `sight`) of `o`, a served glow or a view's
/// answer (its `step`, `cols`, `rows` beside them), on the scene's raster.
fn squares(o: &Value, bits: &Value) -> verso_core::board_fog::Bits {
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).expect("raster");
    let mask =
        json!({ "v": 1, "step": o["step"], "cols": o["cols"], "rows": o["rows"], "bits": bits });
    verso_core::board_fog::start_of(Some(&mask), &ra)
}

/// One rule for the light a mask is drawn round from (2026-11-24: the
/// window no longer works it out again for the game master): his view of
/// her token answers the very glow she is served — the lit squares and the
/// lamp's reach, its circle cut by the wall beside it; the players' sight
/// put together answers the same rule over that union; no light, none.
#[test]
fn the_game_masters_view_answers_the_glow_her_player_is_served() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let by_wall = json!([{ "id": "zqlamp", "x": 340, "y": 100, "bright": 40, "dim": 100 }]);
        gm_puts(&mut m, &gm, ("s", "a0"), 2, dark(by_wall)).await;
        follow(&mut m, &ana, &shut()).await;
        let served = served_scene(&ana)["glow"].clone();
        let rings = served["rings"].as_array().expect("the lamp's reach");
        assert_eq!(rings.len(), 1, "{served}");
        let step = served["step"].as_f64().expect("a step");
        let [x, dim] = [rings[0][0].as_f64(), rings[0][3].as_f64()].map(Option::unwrap_or_default);
        assert!(
            (x + dim) * step > 400.0,
            "the circle crosses the wall: {served}"
        );
        assert!(glow_at(&ana, "lit", 380.0, 100.0), "{served}");
        assert!(!glow_at(&ana, "lit", 420.0, 100.0), "the wall cuts it");
        let one = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            )
            .await;
        let g = &one["ok"]["glow"];
        assert_eq!(g["lit"], served["lit"], "{one}");
        assert_eq!(g["rings"], served["rings"], "{one}");
        assert_eq!(g.as_object().map(|o| o.len()), Some(2), "nothing else: {g}");
        // Every player's sight: the rule over the union, which holds hers.
        let all = m
            .owner
            .call("table_sight_view", json!({ "board": PATH, "scene": "s" }))
            .await;
        let o = &all["ok"];
        assert_eq!(o["glow"]["rings"], served["rings"], "{all}");
        let (lit, sight) = (squares(o, &o["glow"]["lit"]), squares(o, &o["sight"]));
        let mut beyond = lit.clone();
        beyond.clear_where(&sight);
        assert!(
            lit.any() && !beyond.any(),
            "lit within the players' sight: {all}"
        );
        let mut hers_left = squares(&served, &served["lit"]);
        hers_left.clear_where(&lit);
        assert!(!hers_left.any(), "her lit squares are in it: {all}");
        // Daylight: no glow, in either view.
        gm_puts(&mut m, &gm, ("s", "a0"), 3, |n| {
            n["verso"]["scene"]["light"] = json!("daylight");
        })
        .await;
        for args in [
            json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            json!({ "board": PATH, "scene": "s" }),
        ] {
            let v = m.owner.call("table_sight_view", args).await;
            assert!(v["ok"].is_object() && v["ok"].get("glow").is_none(), "{v}");
        }
    });
}
