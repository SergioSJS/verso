// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player who opens a board already in play is sent (the play test of
//! 2026-12-22): the room is made of the file as it was when the first window
//! opened it, and every player who came later was sent that file, with what
//! the game master had hidden since. Three ways to hide during play — a
//! token and a card by their eye, a whole scene, the fog over everything —
//! and nothing of any reaches a window that joins after, of one who edits the
//! board (Ana) or only sees it (Bia), whether she had the board open before,
//! left it and came back, or opens it a second time.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::{elements, tests::put};
use crate::tests_board_players::{PATH, clean, hear, join, send};
use crate::tests_board_teleport::staged_with;
use crate::tests_campaign::{Mesa, Win};

fn scene(id: &str, x: i64, label: &str) -> Value {
    json!({ "id": id, "type": "group", "label": label, "x": x, "y": 0, "width": 700, "height": 700,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70, "color": format!("{id}-cor") } } } })
}

/// The board: her hall, with a creature and a card in it, and a second scene
/// with a card, all shown when the game master opens it.
fn nodes() -> Vec<Value> {
    let token = |id: &str, file: &str, x: i64, name: &str| {
        json!({ "id": id, "type": "file", "file": file, "x": x, "y": 140, "width": 70, "height": 70,
            "verso": { "token": { "size": 1, "name": name } } })
    };
    let card = |id: &str, x: i64, text: &str| json!({ "id": id, "type": "text", "text": text, "x": x, "y": 350, "width": 140, "height": 70 });
    vec![
        scene("s", 0, "Salão"),
        scene("zqtorre", 1000, "zqnometorre"),
        token("zqrei", "Aberta.md", 280, "zqdisfarce"),
        card("zqplano", 210, "zqtraidor é o ogro"),
        card("zqcarta", 1210, "zqnatorre"),
        token("t-ana", "Livre.md", 70, "Heroína"),
    ]
}

#[derive(Clone, Copy, Debug)]
enum Hide {
    Eye,
    Scene,
    Fog,
}

/// The words of what the way hides, then its ids: a window that was told of
/// it is told, by its id, that it is gone.
const fn hidden(way: Hide) -> (&'static [&'static str], &'static [&'static str]) {
    match way {
        Hide::Eye => (&["zqdisfarce", "zqtraidor"], &["zqrei", "zqplano"]),
        Hide::Scene => (
            &["zqnometorre", "zqnatorre", "zqtorre-cor"],
            &["zqtorre", "zqcarta"],
        ),
        Hide::Fog => (&["zqdisfarce", "zqtraidor"], &["zqrei", "zqplano"]),
    }
}

/// The table on the board, the second scene's card in its frame as the
/// window draws it (`staged_with` puts every card in the hall's).
async fn staged() -> (Mesa, Doc) {
    let (mut m, gm) = staged_with(nodes()).await;
    let mut e = elements(&gm)["zqcarta"].clone();
    e["frameId"] = json!("zqtorre");
    let (sent, _) = send(&mut m.owner, &put(&gm, "zqcarta", 2, 60, &e), &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, gm)
}

/// The game master's window hides it, as its eye or *Cobrir tudo* does.
async fn hide(m: &mut Mesa, gm: &Doc, way: Hide) {
    let secret = |id: &str| {
        let mut e = elements(gm)[id].clone();
        e["customData"]["canvas"]["verso"]["secret"] = json!(true);
        (id.to_owned(), e)
    };
    let changes = match way {
        Hide::Eye => vec![secret("zqrei"), secret("zqplano")],
        Hide::Scene => vec![secret("zqtorre")],
        Hide::Fog => vec![(
            "fogall".to_owned(),
            crate::tests_board_fog::fog_item(1, json!(["all", "cover"])),
        )],
    };
    for (id, e) in changes {
        let (sent, _) = send(&mut m.owner, &put(gm, &id, 2, 60, &e), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
    }
}

/// A window that joins, and everything it is sent for a while.
async fn joins(what: &str, win: &mut Win, canaries: &[&str]) {
    let (seen, copy, _) = join(win, canaries).await;
    assert!(seen.get("ok").is_some(), "{what}: {seen}");
    hear(win, 300, canaries).await;
    clean(what, &copy.base(), canaries);
    // The board itself is there.
    assert!(copy.base().contains("Heroína"), "{what}: {}", copy.base());
}

async fn leave(win: &mut Win) {
    let left = win.call("collab_leave", json!({ "path": PATH })).await;
    assert!(left.get("ok").is_some(), "{left}");
}

#[test]
fn what_was_hidden_since_the_board_was_opened_is_sent_to_nobody_who_joins_after() {
    crate::tests::block_on(async {
        for way in [Hide::Eye, Hide::Scene, Hide::Fog] {
            let (words, ids) = hidden(way);
            let all = &[words, ids].concat()[..];
            let (mut m, gm) = staged().await;
            hide(&mut m, &gm, way).await;
            joins("Ana's first join", &mut m.ana, all).await;
            joins("Bia's first join", &mut m.bia, all).await;
            // Left and come back, alone in her shadow.
            for win in [&mut m.ana, &mut m.bia] {
                leave(win).await;
                joins("back", win, all).await;
            }
        }
    });
}

#[test]
fn who_had_the_board_open_is_sent_it_no_more_once_it_is_hidden() {
    crate::tests::block_on(async {
        for way in [Hide::Eye, Hide::Scene, Hide::Fog] {
            let (words, ids) = hidden(way);
            let all = &[words, ids].concat()[..];
            let (mut m, gm) = staged().await;
            for win in [&mut m.ana, &mut m.bia] {
                let (_, copy, _) = join(win, &[]).await;
                for w in words {
                    assert!(
                        copy.base().contains(w) || copy.has_text(w),
                        "{way:?}: {w} was not hers before"
                    );
                }
            }
            hide(&mut m, &gm, way).await;
            for win in [&mut m.ana, &mut m.bia] {
                hear(win, 700, words).await;
            }
            // A second window of each, into the shadow the first is in; then
            // the shadow made anew.
            for who in [
                ("ana@casa.lan", "a senha da ana"),
                ("bia@casa.lan", "a senha da bia"),
            ] {
                let b = crate::tests::sign_in(&m.r, who.0, who.1).await;
                let (mut second, _) = Win::open(&m.r, &b, &m.id).await;
                joins("a second window", &mut second, words).await;
                leave(&mut second).await;
            }
            for win in [&mut m.ana, &mut m.bia] {
                leave(win).await;
                joins("back", win, all).await;
            }
        }
    });
}
