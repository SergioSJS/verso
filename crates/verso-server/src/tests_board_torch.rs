// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player lights and puts out the torch her own token carries (the
//! maintainer, 2026-12-23), against a real server: she is told it is lit or
//! out and nothing else of it, whoever does not own the token is told
//! nothing at all, what she sees follows, a paused scene refuses it, the
//! game master's light keeps every key he wrote, and the file has it, with
//! his window on the board or not.

use serde_json::{Value, json};

use crate::collab_board::tests::put;
use crate::tests_board_alone::alone;
use crate::tests_board_light::in_sight;
use crate::tests_board_players::{
    Copy, PATH, canvas_of, disk, edited, exchange, hear, join, refused, send, sv,
};
use crate::tests_board_vision::{element, staged_with};
use crate::tests_campaign::{Mesa, Win};

/// What no player is served of a light, hers or not.
const LIGHT: &[&str] = &["\"light\"", "\"bright\"", "\"dim\"", "\"off\"", "zq1234"];

fn torch(c: &Copy, id: &str) -> Value {
    let e = c.element(id).expect("the token");
    e["customData"]["canvas"]["verso"]["token"]["torch"].clone()
}

/// Her token's light said to be `word`, by a put that stays in place.
async fn turns(win: &mut Win, c: &Copy, (word, v): (&str, i64), never: &[&str]) -> Value {
    let mut e = c.element("t-ana").unwrap_or_else(|| {
        let base: Value = serde_json::from_str(&c.base()).expect("a base");
        let all = base["nodes"].as_array().expect("nodes").clone();
        element(all.iter().find(|n| n["id"] == "t-ana").unwrap(), "a4")
    });
    assert!(e["customData"]["canvas"]["verso"]["token"]["torch"].is_string());
    e["customData"]["canvas"]["verso"]["token"]["torch"] = json!(word);
    let u = put(&c.doc, "t-ana", v, 40 + v, &e);
    let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, v).as_slice()]).unwrap();
    let (r, heard) = send(win, &u, never).await;
    c.take(&heard);
    let heard = hear(win, 600, never).await;
    c.take(&heard);
    r
}

async fn light_in_the_room(m: &mut Mesa) -> Value {
    let (_, room, _) = join(&mut m.owner, &[]).await;
    room.element("t-ana").expect("the token")["customData"]["canvas"]["verso"]["token"]["light"]
        .clone()
}

#[test]
fn she_lights_and_puts_out_her_own_torch_and_what_she_sees_follows() {
    crate::tests::block_on(async {
        let hers = json!({ "bright": 60, "dim": 120, "color": "#zq1234", "angle": 300 });
        let (mut m, gm) = staged_with(json!({}), &[("light", hers.clone())]).await;
        let mut scene = crate::tests_board_vision::nodes(&json!({}))
            .into_iter()
            .find(|n| n["id"] == "s")
            .unwrap();
        scene["verso"]["scene"]["light"] = json!("dark");
        let u = put(&gm, "s", 2, 92, &element(&scene, "a0"));
        assert!(send(&mut m.owner, &u, &[]).await.0.get("ok").is_some());
        let (_, ana, _) = join(&mut m.ana, LIGHT).await;
        assert_eq!(torch(&ana, "t-ana"), json!("lit"));
        let lit = in_sight(&ana);
        assert!(lit > 0, "by her own torch");
        // Put out: in the dark she sees no more; the light is his, whole.
        let r = turns(&mut m.ana, &ana, ("out", 7), LIGHT).await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(torch(&ana, "t-ana"), json!("out"));
        assert!(in_sight(&ana) < lit, "{} of {lit}", in_sight(&ana));
        let mut out = hers.clone();
        out["off"] = json!(true);
        assert_eq!(light_in_the_room(&mut m).await, out);
        // The scene paused: as any move of hers, refused.
        let pause = |paused: bool| json!({ "board": PATH, "scene": "s", "paused": paused });
        let p = m.owner.call("table_pause_set", pause(true)).await;
        assert!(p.get("ok").is_some(), "{p}");
        let r = turns(&mut m.ana, &ana, ("lit", 8), LIGHT).await;
        assert!(refused(&r) && r.to_string().contains("paused"), "{r}");
        assert_eq!(light_in_the_room(&mut m).await, out);
        let p = m.owner.call("table_pause_set", pause(false)).await;
        assert!(p.get("ok").is_some(), "{p}");
        // Lit again, after joining anew (a refusal takes the room's state).
        let (_, ana, _) = join(&mut m.ana, LIGHT).await;
        let r = turns(&mut m.ana, &ana, ("lit", 9), LIGHT).await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(in_sight(&ana), lit);
        assert_eq!(light_in_the_room(&mut m).await, hers);
    });
}

/// The game master puts her torch out while she walks: the step she had made
/// already said "lit", and lit it again (the review of 2026-12-23).
#[test]
fn a_step_made_before_she_heard_of_it_does_not_light_it_again() {
    crate::tests::block_on(async {
        let hers = json!({ "bright": 60, "dim": 120 });
        let (mut m, _) = staged_with(json!({}), &[("light", hers.clone())]).await;
        let (_, ana, _) = join(&mut m.ana, LIGHT).await;
        assert_eq!(torch(&ana, "t-ana"), json!("lit"));
        let (_, gm, _) = join(&mut m.owner, &[]).await;
        let mut his = gm.element("t-ana").expect("her token");
        let v = his["version"].as_i64().unwrap() + 1;
        his["customData"]["canvas"]["verso"]["token"]["light"]["off"] = json!(true);
        let u = put(&gm.doc, "t-ana", v, 90, &his);
        assert!(send(&mut m.owner, &u, &[]).await.0.get("ok").is_some());
        // Her step, made of what she had: not told of it yet.
        let mut e = ana.element("t-ana").expect("her token");
        let (x, y) = (e["x"].as_i64().unwrap(), e["y"].as_i64().unwrap());
        e["x"] = json!(x + 40);
        let u = put(&ana.doc, "t-ana", v + 1, 91, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, 4).as_slice()]).unwrap();
        let (r, heard) = send(&mut m.ana, &u, LIGHT).await;
        assert!(r.get("ok").is_some(), "{r}");
        ana.take(&heard);
        ana.take(&hear(&mut m.ana, 900, LIGHT).await);
        let mut out = hers.clone();
        out["off"] = json!(true);
        assert_eq!(light_in_the_room(&mut m).await, out);
        assert_eq!(torch(&ana, "t-ana"), json!("out"), "and she is told");
        let now = ana.element("t-ana").unwrap();
        assert_eq!(
            (now["x"].as_i64(), now["y"].as_i64()),
            (Some(x + 40), Some(y))
        );
    });
}

#[test]
fn who_does_not_own_the_token_is_told_nothing_of_its_torch_nor_turns_it() {
    crate::tests::block_on(async {
        let hers = json!({ "bright": 60, "dim": 120 });
        let (mut m, gm) = staged_with(json!({}), &[("light", hers.clone())]).await;
        // No character's sight on this scene: Bia sees every token of it.
        let mut scene = crate::tests_board_vision::nodes(&json!({}))
            .into_iter()
            .find(|n| n["id"] == "s")
            .unwrap();
        scene["verso"]["scene"]
            .as_object_mut()
            .unwrap()
            .remove("vision");
        let u = put(&gm, "s", 2, 92, &element(&scene, "a0"));
        assert!(send(&mut m.owner, &u, &[]).await.0.get("ok").is_some());
        // She only reads Ana's sheet from now on.
        let sheet = crate::access::NodeSet {
            whole: crate::access::Level::See,
            rows: [(m.ana_id.clone(), crate::access::Level::Edit)]
                .into_iter()
                .collect(),
        };
        m.r.server.db.access_put(&m.id, "Livre.md", sheet).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        let mut never = LIGHT.to_vec();
        never.push("\"torch\"");
        let (_, bia, _) = join(&mut m.bia, &never).await;
        let mut e = bia.element("t-ana").expect("Ana's token");
        e["customData"]["canvas"]["verso"]["token"]["torch"] = json!("out");
        let u = put(&bia.doc, "t-ana", 7, 47, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&bia.doc, 7).as_slice()]).unwrap();
        let (r, _) = send(&mut m.bia, &u, &never).await;
        assert!(refused(&r), "{r}");
        assert_eq!(light_in_the_room(&mut m).await, hers);
    });
}

#[test]
fn her_torch_is_written_with_no_window_of_the_game_master_there() {
    crate::tests::block_on(async {
        let mut m = alone().await;
        let (_, bia, _) = join(&mut m.bia, LIGHT).await;
        let r = turns(&mut m.bia, &bia, ("out", 2), LIGHT).await;
        assert!(r.get("ok").is_some(), "{r}");
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": canvas_of(&bia.doc).to_string() }),
            LIGHT,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = m.bia.call("collab_save", json!({ "path": PATH })).await;
        let mut light = Value::Null;
        for _ in 0..40 {
            let file = disk(&mut m).await;
            let t = crate::tests_board_players::node(&file, "t-ana").expect("her token");
            light = t["verso"]["token"]["light"].clone();
            assert!(t["verso"]["token"].get("torch").is_none(), "{t}");
            if light.get("off").is_some() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert_eq!(
            light,
            json!({ "bright": 60, "dim": 120, "flicker": true, "off": true })
        );
    });
}
