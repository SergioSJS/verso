// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Who sees through a token (decided by the maintainer 2026-11-18): the
//! game master sets it on the token, `verso.token.vision.who` — absent, the
//! players who edit its note; `"players"`, every player of the table;
//! `"gm"`, no player; a list of accounts, those players only. Against a
//! real server: Ana and Bia both edit `Livre.md`, the note of `t-ana`
//! (west of the wall); the orc (`t-orc`, east, a released note nobody
//! edits) has no vision of its own; his card `dark` lies east. A player
//! not in a token's `who` never receives its sight — no square of it, no
//! token or card it alone shows, no ghost it alone made — and the game
//! master's token view of every token answers.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, hear, join, send};
use crate::tests_board_vision::{door, element, nodes, served_fog, staged};
use crate::tests_campaign::Mesa;

/// The game master's window gives the token `id` (at `index`) the `who`
/// `who` (the token's dialog, a room update of its node).
async fn who_set(
    m: &mut Mesa,
    gm: &Doc,
    vision: &Value,
    (id, index): (&str, &str),
    who: Value,
    version: i64,
) {
    let mut n = nodes(vision)
        .into_iter()
        .find(|n| n["id"] == id)
        .expect("the token");
    n["verso"]["token"]["vision"] = json!({ "who": who });
    let u = put(gm, id, version, 70 + version, &element(&n, index));
    let (sent, _) = send(&mut m.owner, &u, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// How many squares she is served in sight now.
fn in_sight(c: &Copy) -> usize {
    let fog = served_fog(c);
    let Some(bits) = fog["sight"].as_str() else {
        return 0;
    };
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap();
    let mask = json!({ "v": 1, "step": fog["step"], "cols": fog["cols"], "rows": fog["rows"], "bits": bits });
    let b = verso_core::board_fog::start_of(Some(&mask), &ra);
    (0..ra.rows)
        .flat_map(|r| (0..ra.cols).map(move |c| (c, r)))
        .filter(|(c, r)| b.get(*c, *r))
        .count()
}

fn ghosts(c: &Copy) -> String {
    served_fog(c)["ghosts"].to_string()
}

/// Both players joined, all heard.
async fn both(m: &mut Mesa) -> (Copy, Copy) {
    let (_, ana, _) = join(&mut m.ana, &[]).await;
    let (_, bia, _) = join(&mut m.bia, &[]).await;
    (ana, bia)
}

async fn follow(m: &mut Mesa, ana: &Copy, bia: &Copy, bia_canaries: &[&str]) {
    let h = hear(&mut m.ana, 600, &[]).await;
    ana.take(&h);
    let h = hear(&mut m.bia, 600, bia_canaries).await;
    assert!(!h.iter().any(|e| e["event"] == "collab-closed"), "{h:?}");
    bia.take(&h);
}

async fn view(m: &mut Mesa, token: Option<&str>) -> Value {
    let mut args = json!({ "board": PATH, "scene": "s" });
    if let Some(t) = token {
        args["token"] = json!(t);
    }
    m.owner.call("table_sight_view", args).await
}

fn squares(view: &Value) -> usize {
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap();
    let o = &view["ok"];
    let mask = json!({ "v": 1, "step": o["step"], "cols": o["cols"], "rows": o["rows"], "bits": o["sight"] });
    let b = verso_core::board_fog::start_of(Some(&mask), &ra);
    (0..ra.rows)
        .flat_map(|r| (0..ra.cols).map(move |c| (c, r)))
        .filter(|(c, r)| b.get(*c, *r))
        .count()
}

/// What Bia must never be told while she sees through no token: the orc,
/// the cards east and west her sight alone would show.
const BIA_BLIND: &[&str] = &["zqorc", "zqleste", "aberto", "Barão", "\"segments\""];

#[test]
fn a_player_not_in_a_tokens_who_never_receives_its_sight() {
    crate::tests::block_on(async {
        for scope in ["player", "party", "token"] {
            let vision = json!({ "scope": scope });
            let (mut m, gm) = staged(vision.clone()).await;
            let ana_id = m.ana_id.clone();
            who_set(&mut m, &gm, &vision, ("t-ana", "a4"), json!([ana_id]), 2).await;
            let (ana, bia) = both(&mut m).await;
            assert!(in_sight(&ana) > 0, "{scope}: Ana in the list sees");
            assert_eq!(in_sight(&bia), 0, "{scope}: Bia, not in it, sees nothing");
            assert!(ana.element("lit").is_some(), "{scope}: Ana's card in sight");
            assert!(bia.element("lit").is_none(), "{scope}: not Bia's");
            assert!(
                bia.element("t-ana").is_some(),
                "{scope}: her own token still hers"
            );
            crate::tests_board_players::clean("Bia's base", &bia.base(), BIA_BLIND);
            // The door opened: the orc in Ana's sight only; shut, a ghost
            // for Ana only.
            assert!(door(&mut m, true).await.get("ok").is_some());
            follow(&mut m, &ana, &bia, BIA_BLIND).await;
            assert!(ana.element("t-orc").is_some(), "{scope}: through the door");
            assert!(bia.element("t-orc").is_none(), "{scope}");
            assert!(door(&mut m, false).await.get("ok").is_some());
            follow(&mut m, &ana, &bia, BIA_BLIND).await;
            assert!(ghosts(&ana).contains("t-orc"), "{scope}: {}", ghosts(&ana));
            assert!(!ghosts(&bia).contains("t-orc"), "{scope}: {}", ghosts(&bia));
            // The game master's token view of it answers; the players'
            // outline is Ana's.
            assert!(squares(&view(&mut m, Some("t-ana")).await) > 0, "{scope}");
            assert!(squares(&view(&mut m, None).await) > 0, "{scope}");
        }
    });
}

#[test]
fn the_game_master_alone_and_every_player_by_the_tokens_who() {
    crate::tests::block_on(async {
        let vision = json!({});
        let (mut m, gm) = staged(vision.clone()).await;
        // "gm": no player sees through her token; his view of it answers.
        who_set(&mut m, &gm, &vision, ("t-ana", "a4"), json!("gm"), 2).await;
        let (ana, bia) = both(&mut m).await;
        assert_eq!((in_sight(&ana), in_sight(&bia)), (0, 0));
        assert!(ana.element("lit").is_none() && bia.element("lit").is_none());
        assert!(squares(&view(&mut m, Some("t-ana")).await) > 0);
        assert_eq!(squares(&view(&mut m, None).await), 0, "no player's sight");
        // "players" on the orc, whose note nobody edits: every player sees
        // through it, his card east by the orc included.
        who_set(&mut m, &gm, &vision, ("t-orc", "a5"), json!("players"), 2).await;
        follow(&mut m, &ana, &bia, &["Barão", "zqwall", "\"segments\""]).await;
        for (who, c) in [("Ana", &ana), ("Bia", &bia)] {
            assert!(in_sight(c) > 0, "{who} sees through the orc");
            assert!(c.element("dark").is_some(), "{who}: his card by the orc");
            assert!(c.element("lit").is_none(), "{who}: west stays dark");
        }
        assert!(squares(&view(&mut m, None).await) > 0);
    });
}
