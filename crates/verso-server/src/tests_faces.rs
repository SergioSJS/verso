// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The path of the picture a token wears never reaches a player who does not
//! see its file (`faces`; the review of 2026-12-22: "Criaturas/Goblin
//! token.png" travelled beside the public name "Vulto"). Checked on every
//! way she is handed the board: Ana, who edits it, and Bia, who only sees
//! it. Each is told a name, the picture is served by it, and the game
//! master's window and the file keep the path, whatever they send back.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::{elements, tests::put};
use crate::faces::PREFIX;
use crate::tests::{Browser, Running, get, sign_in};
use crate::tests_board_leaks::sweep;
use crate::tests_board_moves::{moved, staged};
use crate::tests_board_players::{
    Copy, PATH, canvas_of, disk, edited, exchange, hear, join, node, refused, send, sv,
};
use crate::tests_campaign::{Mesa, Win};

/// Words of the pictures' paths, and of the token the game master hid.
const PATHS: &[&str] = &["zqcriaturas", "zqheroina", "zqgoblin", "zqoculto", "zqnovo"];

fn path_of(name: &str) -> String {
    format!("Anexos/zqcriaturas/{name}.png")
}

/// The game master puts the token `id` as he has it, `change`d, at `version`.
async fn gm_puts(m: &mut Mesa, gm: &Doc, id: &str, version: i64, e: &Value) {
    let (was, now) = (put(gm, id, version, 60 + version, e), edited(gm, version));
    let update = yrs::merge_updates_v1([was.as_slice(), now.as_slice()]).unwrap();
    let (sent, _) = send(&mut m.owner, &update, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// [`staged`], with a picture on Ana's own token and on a creature's (a
/// note she does not see), and one on a token the game master hid.
async fn dressed() -> (Mesa, Doc) {
    let (mut m, gm) = staged().await;
    let png = STANDARD.encode(b"\x89PNG\r\n\x1a\n");
    for name in ["zqheroina", "zqgoblin", "zqoculto", "zqnovo", "zqsolto"] {
        let args = json!({ "path": path_of(name), "base64": png });
        let made = m.owner.call("create_file", args).await;
        assert!(made.get("ok").is_some(), "{made}");
    }
    let mut hers = elements(&gm)["t-ana"].clone();
    hers["customData"]["canvas"]["verso"]["token"]["image"] = json!(path_of("zqheroina"));
    gm_puts(&mut m, &gm, "t-ana", 2, &hers).await;
    let mut goblin = elements(&gm)["t-aberta"].clone();
    let card = &mut goblin["customData"]["canvas"];
    card["file"] = json!("Barão Zq.md");
    card["verso"]["token"] = json!({ "size": 1, "name": "Vulto", "image": path_of("zqgoblin") });
    gm_puts(&mut m, &gm, "t-aberta", 2, &goblin).await;
    let mut hid = elements(&gm)["t-out"].clone();
    let card = &mut hid["customData"]["canvas"]["verso"];
    card["secret"] = json!(true);
    card["token"]["image"] = json!(path_of("zqoculto"));
    gm_puts(&mut m, &gm, "t-out", 2, &hid).await;
    (m, gm)
}

/// The file as `win`'s window makes it of the room, written.
async fn writes(win: &mut Win, doc: &Doc, canaries: &[&str]) {
    let json = canvas_of(doc).to_string();
    let args = json!({ "path": PATH, "at": sv(doc), "json": json });
    let (got, _) = exchange(win, "collab_canvas", args, canaries).await;
    assert!(got.get("ok").is_some(), "{got}");
    let (saved, _) = exchange(win, "collab_save", json!({ "path": PATH }), canaries).await;
    assert!(saved.get("ok").is_some(), "{saved}");
}

fn image(copy: &Copy, id: &str) -> String {
    copy.element(id)
        .and_then(|e| {
            e.pointer("/customData/canvas/verso/token/image")?
                .as_str()
                .map(str::to_owned)
        })
        .unwrap_or_default()
}

async fn status(r: &Running, b: &Browser, folder: &str, path: &str) -> u16 {
    get(r, &format!("/f/{folder}/{path}"), Some(b)).await.0
}

#[test]
fn the_path_of_a_tokens_picture_stays_with_the_game_master_and_the_picture_is_served() {
    crate::tests::block_on(async {
        let (mut m, gm) = dressed().await;
        let id = m.id.clone();
        let ana_b = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let bia_b = sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        let (_, ana, _) = join(&mut m.ana, PATHS).await;
        let (seen, bia, _) = join(&mut m.bia, PATHS).await;
        assert_eq!(seen["ok"]["read_only"], true, "{seen}");
        for (copy, b) in [(&ana, &ana_b), (&bia, &bia_b)] {
            for token in ["t-ana", "t-aberta"] {
                let named = image(copy, token);
                assert!(named.starts_with(PREFIX), "{token}: {named}");
                assert_eq!(status(&m.r, b, &id, &named).await, 200, "{token}");
            }
            crate::tests_board_players::clean("the base", &copy.base(), PATHS);
            // By its path it is not there, as any file she does not see: a
            // guess at a creature's name is told nothing.
            for name in ["zqheroina", "zqgoblin", "zqoculto", "zqsolto"] {
                assert_eq!(status(&m.r, b, &id, &path_of(name)).await, 404, "{name}");
            }
        }
        assert_eq!(image(&ana, "t-aberta"), image(&bia, "t-aberta"), "one name");
        // The player window (*See as player*) is served it as she is.
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.ana_id }))
            .await;
        let lens = made["ok"]["link"].as_str().unwrap().to_owned();
        for (path, want) in [(image(&ana, "t-aberta"), 200), (path_of("zqgoblin"), 404)] {
            let (got, _) = get(&m.r, &format!("{lens}/f/{path}"), None).await;
            assert_eq!(got, want, "{path}");
        }
        // A picture no token shown to her wears: its name is not found, nor
        // is one made up.
        let veil = crate::campaign::veil_for_key(
            &m.r.server,
            &crate::access::key(&m.r.server, &m.r.server.db.folder(&id).unwrap().unwrap()).unwrap(),
        )
        .unwrap();
        for name in ["zqoculto", "zqsolto"] {
            let named = crate::faces::name(&veil, &path_of(name)).unwrap();
            assert_eq!(status(&m.r, &ana_b, &id, &named).await, 404, "{name}");
        }
        let made_up = format!("{PREFIX}{}", "0".repeat(32));
        assert_eq!(status(&m.r, &ana_b, &id, &made_up).await, 404);

        // The game master changes a creature's picture: by its name again,
        // and served before the file is written.
        let mut goblin = elements(&gm)["t-aberta"].clone();
        goblin["customData"]["canvas"]["verso"]["token"]["image"] = json!(path_of("zqnovo"));
        gm_puts(&mut m, &gm, "t-aberta", 3, &goblin).await;
        let was = image(&ana, "t-aberta");
        for win in [(&mut m.ana, &ana), (&mut m.bia, &bia)] {
            let heard = hear(win.0, 900, PATHS).await;
            win.1.take(&heard);
        }
        for (copy, b) in [(&ana, &ana_b), (&bia, &bia_b)] {
            let now = image(copy, "t-aberta");
            assert!(now.starts_with(PREFIX) && now != was, "{now}");
            assert_eq!(status(&m.r, b, &id, &now).await, 200);
        }

        // Ana moves her token, the name in it: taken, and the path stays.
        let (moved_it, _) = send(&mut m.ana, &moved(&ana, "t-ana", (140, 280), 3), PATHS).await;
        assert!(moved_it.get("ok").is_some(), "{moved_it}");
        let heard = hear(&mut m.owner, 700, &[]).await;
        Copy::take_into(&gm, &heard);
        let his = &elements(&gm)["t-ana"];
        assert_eq!(his["x"], 140);
        assert_eq!(
            his["customData"]["canvas"]["verso"]["token"]["image"],
            json!(path_of("zqheroina"))
        );
        // Another picture's name on it is a change of a token, refused.
        let mut other = ana.element("t-ana").unwrap();
        other["customData"]["canvas"]["verso"]["token"]["image"] = json!(image(&ana, "t-aberta"));
        let (got, _) = send(&mut m.ana, &put(&ana.doc, "t-ana", 4, 64, &other), PATHS).await;
        assert!(refused(&got), "{got}");

        // The file his window makes, and then hers over it, keep the paths.
        writes(&mut m.owner, &gm, &[]).await;
        let left = m.owner.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (_, ana, _) = join(&mut m.ana, PATHS).await;
        let (back, _) = send(&mut m.ana, &moved(&ana, "t-ana", (210, 280), 5), PATHS).await;
        assert!(back.get("ok").is_some(), "{back}");
        writes(&mut m.ana, &ana.doc, PATHS).await;
        let written = disk(&mut m).await;
        let image_of = |id: &str| node(&written, id).unwrap()["verso"]["token"]["image"].clone();
        assert_eq!(node(&written, "t-ana").unwrap()["x"], 210, "{written}");
        assert_eq!(image_of("t-ana"), json!(path_of("zqheroina")));
        assert_eq!(image_of("t-aberta"), json!(path_of("zqnovo")));
        assert_eq!(image_of("t-out"), json!(path_of("zqoculto")));
        assert!(!written.to_string().contains(PREFIX), "{written}");
    });
}

#[test]
fn the_file_a_player_reads_and_her_device_keeps_say_no_path_either() {
    crate::tests::block_on(async {
        let (mut m, gm) = dressed().await;
        let id = m.id.clone();
        let heard = hear(&mut m.owner, 500, &[]).await;
        Copy::take_into(&gm, &heard);
        writes(&mut m.owner, &gm, &[]).await;
        let ana_b = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let bia_b = sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        for (win, b) in [(&mut m.ana, &ana_b), (&mut m.bia, &bia_b)] {
            for cmd in ["read_text", "read_file_text"] {
                let (read, _) = exchange(win, cmd, json!({ "path": PATH }), PATHS).await;
                let text = read["ok"]["text"]
                    .as_str()
                    .or_else(|| read["ok"].as_str())
                    .unwrap();
                let board: Value = serde_json::from_str(text).unwrap();
                let named = node(&board, "t-aberta").unwrap()["verso"]["token"]["image"]
                    .as_str()
                    .unwrap()
                    .to_owned();
                assert!(named.starts_with(PREFIX), "{cmd}: {named}");
                assert_eq!(status(&m.r, b, &id, &named).await, 200, "{cmd}");
            }
            sweep(win, &id, PATH, PATHS).await;
        }
        let args = json!({ "path": PATH, "offset": 0 });
        let (piece, _) = exchange(&mut m.bia, "sync_read", args, PATHS).await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap())
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        crate::tests_board_players::clean("her device's copy", &text, PATHS);
        assert!(text.contains(PREFIX), "{text}");
        let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), PATHS).await;
        let files = state["ok"]["files"].as_array().unwrap();
        let listed = files.iter().find(|f| f["path"] == PATH).unwrap();
        assert_eq!(listed["hash"], crate::sync::sha256(text.as_bytes()));
        // His own keep the path.
        assert!(disk(&mut m).await.to_string().contains("zqgoblin"));
    });
}

#[test]
fn a_ghosts_picture_is_told_by_its_name_and_no_picture_she_sees_is() {
    let veil = crate::campaign::unreadable("f");
    // With no key there is no name to tell: the face goes without a picture.
    let hides = |p: &str| p.starts_with("Criaturas/");
    let board = || {
        json!({ "nodes": [
            { "id": "a", "verso": { "token": { "image": "Criaturas/orc.png" } } },
            { "id": "b", "verso": { "token": { "image": "Anexos/ana.png" } } },
            { "id": "s", "verso": { "scene": { "fog": { "ghosts": [
                { "id": "a", "face": { "name": "Vulto", "image": "Criaturas/orc.png" } } ] } } } }
        ] })
    };
    let mut told = crate::faces::Told::new();
    let mut v = board();
    crate::faces::canvas_out(Some(&veil), &hides, &mut v, &mut told);
    assert!(!v.to_string().contains("Criaturas"), "{v}");
    assert!(v.to_string().contains("Anexos/ana.png"), "{v}");
    assert!(told.is_empty());
    crate::tests::block_on(async {
        let (m, _) = staged().await;
        let found = m.r.server.db.folder(&m.id).unwrap().unwrap();
        let key = crate::access::key(&m.r.server, &found).unwrap();
        let veil = crate::campaign::veil_for_key(&m.r.server, &key).unwrap();
        let (mut told, mut v) = (crate::faces::Told::new(), board());
        crate::faces::canvas_out(Some(&veil), &hides, &mut v, &mut told);
        assert!(!v.to_string().contains("Criaturas"), "{v}");
        let ghost = v["nodes"][2]["verso"]["scene"]["fog"]["ghosts"][0]["face"]["image"]
            .as_str()
            .unwrap();
        assert_eq!(told.get(ghost).unwrap(), "Criaturas/orc.png");
        assert_eq!(v["nodes"][1]["verso"]["token"]["image"], "Anexos/ana.png");
        // The same on another day, and another for another folder's.
        crate::campaign::forget(&m.r.server, &m.id);
        let again = crate::campaign::veil_for_key(&m.r.server, &key).unwrap();
        assert_eq!(
            crate::faces::name(&again, "criaturas/ORC.png").as_deref(),
            Some(ghost)
        );
    });
}
