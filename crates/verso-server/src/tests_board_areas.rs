// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Area templates, *Área* (ADR 0121 item 3, amended 2026-11-20; the
//! maintainer's answers of 2026-11-19), against a real server: Ana and Bia
//! edit the board. Ana places an area in her name; the server takes it with
//! her account as its author (never served) and her name as `who` (served:
//! answer 7); Bia sees it — over the fog the game master paints (answer 5)
//! — and cannot change it (answer 1); the pause refuses it (answer 6).

use serde_json::{Value, json};
use verso_core::board_move::PAUSED;

use crate::board_annotate::{NOT_YOUR_AREA, NOT_YOUR_NAME};
use crate::collab_board::tests::put;
use crate::tests_board_annotations::{
    attempt, author, changed, drawn, gm_heard, pause, said, staged, stroke,
};
use crate::tests_board_players::{join, send};

/// An area of the scene `s`, in `who`'s name.
fn area(who: &str) -> Value {
    json!({ "type": "rectangle", "x": 100, "y": 100, "width": 150, "height": 80, "index": "b2",
        "opacity": 0, "locked": true, "frameId": "s",
        "customData": { "verso": { "area": { "of": "s", "shape": "circle", "at": [175, 140],
            "size": 2, "from": "corner", "color": "#e8590c", "who": who } } } })
}

#[test]
fn a_player_places_an_area_everyone_sees_it_over_the_fog_and_only_she_changes_it() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let name = |id: &str| m.r.server.db.account(id).unwrap().unwrap().name;
        let (ana_name, bia_name) = (name(&ana_id), name(&bia_id));
        // Neither is ever told an account id; Bia never the hidden note.
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        let to_bia: &[&str] = &[&ana_id, &bia_id, "Barão Zq", "zqbody"];
        let (_, ana, _) = join(&mut m.ana, to_ana).await;

        // In another's name: refused. In hers: taken, her account stamped.
        let (got, _) = send(
            &mut m.ana,
            &drawn(&ana.doc, "ar", &area(&bia_name), 1),
            to_ana,
        )
        .await;
        assert_eq!(said(&got), NOT_YOUR_NAME, "{got}");
        let got = attempt(&mut m.ana, to_ana, |c| {
            drawn(&c.doc, "ar", &area(&ana_name), 1)
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(author(&held["ar"]), Some(ana_id.as_str()));
        assert_eq!(
            held["ar"]["customData"]["verso"]["area"]["who"],
            json!(ana_name)
        );

        // The game master covers the scene with fog and draws a stroke in
        // it: Bia is served the area over the fog, never his stroke.
        let fog = json!({ "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8, "index": "c1",
            "locked": true, "opacity": 0,
            "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["all", "cover"] } } } });
        let mut his = stroke(300);
        his["index"] = json!("c2");
        for (id, v) in [("f1", &fog), ("gms", &his)] {
            let (got, _) = send(&mut m.owner, &put(&gm, id, 1, 3, v), &[]).await;
            assert!(got.get("ok").is_some(), "{id}: {got}");
        }
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        let seen = bia.element("ar").expect("the area, over the fog");
        assert_eq!(seen["customData"]["verso"]["area"]["who"], json!(ana_name));
        assert!(bia.element("gms").is_none(), "his stroke under the fog");

        // Bia moves or deletes Ana's area: refused (answer 1).
        let got = attempt(&mut m.bia, to_bia, |c| {
            changed(c, "ar", 2, |e| {
                e["x"] = json!(120);
                e["customData"]["verso"]["area"]["who"] = json!(bia_name);
            })
        })
        .await;
        assert_eq!(said(&got), NOT_YOUR_AREA, "{got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            changed(c, "ar", 2, |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert_eq!(said(&got), NOT_YOUR_AREA, "{got}");

        // Ana turns hers in the fog: taken, its author kept.
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "ar", 2, |e| {
                e["customData"]["verso"]["area"]["size"] = json!(4)
            })
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["ar"]["customData"]["verso"]["area"]["size"], 4);
        assert_eq!(author(&held["ar"]), Some(ana_id.as_str()));

        // The pause refuses it (answer 6: only the pause).
        pause(&mut m, true).await;
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "ar", 3, |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert_eq!(said(&got), PAUSED, "{got}");
        pause(&mut m, false).await;
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "ar", 3, |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert!(got.get("ok").is_some(), "her own, deleted: {got}");
    });
}

/// Fable 2026-11-21 server I1: an area is judged by the scene it names,
/// wherever its box lies. Placed far from every scene, naming the scene
/// `s` and another's name: refused; in her name but far from it: refused
/// too (an area lies in the scene it names).
#[test]
fn an_area_far_from_its_scene_is_judged_by_the_scene_it_names() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let name = |id: &str| m.r.server.db.account(id).unwrap().unwrap().name;
        let (ana_name, bia_name) = (name(&ana_id), name(&bia_id));
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        let far = |who: &str| {
            let mut a = area(who);
            a["x"] = json!(9000);
            a["y"] = json!(9000);
            a.as_object_mut().map(|o| o.remove("frameId"));
            a
        };
        let got = attempt(&mut m.ana, to_ana, |c| {
            drawn(&c.doc, "zf", &far(&bia_name), 1)
        })
        .await;
        assert_eq!(said(&got), NOT_YOUR_NAME, "{got}");
        let got = attempt(&mut m.ana, to_ana, |c| {
            drawn(&c.doc, "zf", &far(&ana_name), 1)
        })
        .await;
        assert_eq!(said(&got), verso_core::board_area::NOT_AN_AREA, "{got}");
    });
}

/// Fable 2026-11-21 server M8: her own area keeps the name it was placed
/// in; after she renames her account she still changes it.
#[test]
fn her_own_area_is_hers_to_change_after_she_renames_her_account() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let ana_name = m.r.server.db.account(&ana_id).unwrap().unwrap().name;
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        let got = attempt(&mut m.ana, to_ana, |c| {
            drawn(&c.doc, "ar", &area(&ana_name), 1)
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        m.r.server
            .db
            .set_profile(&ana_id, "Ana Renomeada", "pt")
            .unwrap();
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "ar", 2, |e| {
                e["customData"]["verso"]["area"]["size"] = json!(3)
            })
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        // A new name of another's is still refused on a change.
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "ar", 3, |e| {
                e["customData"]["verso"]["area"]["who"] = json!("Bia")
            })
        })
        .await;
        assert_eq!(said(&got), NOT_YOUR_NAME, "{got}");
    });
}
