// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What the game master shows or hides during play comes and goes in the
//! players' windows as one element (the review of 2026-12-22): the eye on a
//! goblin closed the room of every player who saw it, and her board went
//! black and was made again. Ana edits the board, Bia only sees it; each
//! stays in her room. Nothing of a hidden token reaches either, in any frame,
//! nor a window of theirs that comes later: not in the elements, not in the
//! file the room was made from.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::tests::put;
use crate::tests_board_moves::{moved, staged};
use crate::tests_board_players::{Copy, clean, hear, join, refused, send};
use crate::tests_campaign::{Mesa, Win};

/// The token the game master shows and hides, and its words.
const OGRE: &str = "t-aberta";
const HIDDEN: &[&str] = &["zqogro", "t-aberta"];

/// The ogre at `x`, hidden or not, as the game master's window writes it.
fn ogre(x: i64, secret: bool) -> Value {
    let mut verso = json!({ "token": { "size": 1, "name": "zqogro" } });
    if secret {
        verso["secret"] = json!(true);
    }
    json!({ "type": "embeddable", "x": x, "y": 70, "width": 70, "height": 70, "index": "a2",
        "frameId": "s", "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": OGRE, "type": "file", "file": "Aberta.md",
            "x": x, "y": 70, "width": 70, "height": 70, "verso": verso } } })
}

async fn gm_puts(m: &mut Mesa, gm: &Doc, id: &str, version: i64, e: &Value) {
    let update = put(gm, id, version, 60 + version, e);
    let (sent, _) = send(&mut m.owner, &update, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// `win` follows the room as its window does, never put out of it, and says
/// how many bytes it heard.
async fn follows(win: &mut Win, copy: &Copy, canaries: &[&str]) -> usize {
    let heard = hear(win, 700, canaries).await;
    assert!(
        heard.iter().all(|e| e["event"] != "collab-closed"),
        "put out of the room: {heard:?}"
    );
    copy.take(&heard);
    heard
        .iter()
        .filter(|e| e["event"] == "collab-update")
        .map(|e| e.to_string().len())
        .sum()
}

fn at(copy: &Copy, id: &str) -> Option<Value> {
    copy.element(id)
        .filter(|e| e["isDeleted"] != true)
        .map(|e| e["x"].clone())
}

#[test]
fn a_token_shown_hidden_and_shown_again_comes_and_goes_alone_in_the_same_room() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let (seen, bia, _) = join(&mut m.bia, &[]).await;
        assert_eq!(seen["ok"]["read_only"], true, "{seen}");
        gm_puts(&mut m, &gm, OGRE, 2, &ogre(210, false)).await;
        follows(&mut m.ana, &ana, &[]).await;
        follows(&mut m.bia, &bia, &[]).await;
        assert_eq!(at(&ana, OGRE), Some(json!(210)));
        assert_eq!(at(&bia, OGRE), Some(json!(210)));

        // Hidden: gone from both, and nothing else told anew.
        gm_puts(&mut m, &gm, OGRE, 3, &ogre(210, true)).await;
        let words = &["zqogro"];
        assert!(follows(&mut m.ana, &ana, words).await < 2_000);
        assert!(follows(&mut m.bia, &bia, words).await < 2_000);
        assert_eq!(at(&ana, OGRE), None);
        assert_eq!(at(&bia, OGRE), None);
        // Moved while hidden: silence, to both.
        gm_puts(&mut m, &gm, OGRE, 4, &ogre(140, true)).await;
        assert_eq!(follows(&mut m.ana, &ana, HIDDEN).await, 0);
        assert_eq!(follows(&mut m.bia, &bia, HIDDEN).await, 0);
        // A second window of Ana's joins the shadow the first is in: the file
        // the room was made from still held the ogre where it stood.
        let b = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (mut second, _) = Win::open(&m.r, &b, &m.id).await;
        let (_, later, _) = join(&mut second, words).await;
        assert_eq!(later.epoch, ana.epoch, "the same shadow");
        assert_eq!(at(&later, OGRE), None);
        clean("her second window's file", &later.base(), HIDDEN);
        follows(&mut m.ana, &ana, words).await;
        assert_eq!(ana.base(), later.base(), "both told it");
        // And one made anew (she left it and came back).
        for win in [&mut m.ana, &mut second] {
            win.call(
                "collab_leave",
                json!({ "path": crate::tests_board_players::PATH }),
            )
            .await;
        }
        let (_, ana, _) = join(&mut m.ana, HIDDEN).await;
        clean("her file", &ana.base(), HIDDEN);

        // Shown again: where it stands now, each still in her room.
        gm_puts(&mut m, &gm, OGRE, 5, &ogre(280, false)).await;
        follows(&mut m.ana, &ana, &[]).await;
        follows(&mut m.bia, &bia, &[]).await;
        assert_eq!(at(&ana, OGRE), Some(json!(280)));
        assert_eq!(at(&bia, OGRE), Some(json!(280)));
    });
}

/// Ana's own token as the game master's window writes it, hidden or not.
fn hers(gm: &Doc, secret: bool) -> Value {
    let mut e = crate::collab_board::elements(gm)["t-ana"].clone();
    match secret {
        true => e["customData"]["canvas"]["verso"]["secret"] = json!(true),
        false => {
            e["customData"]["canvas"]["verso"]
                .as_object_mut()
                .unwrap()
                .remove("secret");
        }
    }
    e
}

#[test]
fn a_token_hidden_while_she_drags_it_is_refused_and_hers_again_once_shown() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        // Hidden while it is in her hand: her drop is judged after.
        let e = hers(&gm, true);
        gm_puts(&mut m, &gm, "t-ana", 2, &e).await;
        let (sent, _) = send(&mut m.ana, &moved(&ana, "t-ana", (140, 280), 3), &[]).await;
        assert!(refused(&sent), "{sent}");
        // The refusal says nothing of where or what.
        clean("the refusal", &sent.to_string(), &["t-ana", "Cripta"]);
        assert_eq!(
            crate::collab_board::elements(&gm)["t-ana"]["x"],
            json!(70),
            "the room keeps it where it was"
        );
        // Her window takes the room's state in again, in place.
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert_eq!(at(&ana, "t-ana"), None);
        // Shown again: hers, and it moves.
        let e = hers(&gm, false);
        gm_puts(&mut m, &gm, "t-ana", 4, &e).await;
        follows(&mut m.ana, &ana, &[]).await;
        assert_eq!(at(&ana, "t-ana"), Some(json!(70)));
        let (sent, _) = send(&mut m.ana, &moved(&ana, "t-ana", (140, 280), 9), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
    });
}

#[test]
fn a_move_of_hers_stands_over_a_change_of_the_token_she_is_not_told() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        // The game master changes, many times over, what she is not served of
        // her token: her window's version of it stays behind the room's.
        let mut e = crate::collab_board::elements(&gm)["t-ana"].clone();
        e["customData"]["canvas"]["verso"]["token"]["zqsecretkey"] = json!(1);
        gm_puts(&mut m, &gm, "t-ana", 30, &e).await;
        assert_eq!(follows(&mut m.ana, &ana, &["zqsecretkey"]).await, 0);
        let (sent, _) = send(&mut m.ana, &moved(&ana, "t-ana", (140, 280), 2), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        follows(&mut m.ana, &ana, &["zqsecretkey"]).await;
        assert_eq!(at(&ana, "t-ana"), Some(json!(140)), "taken back in silence");
        let (_, whole, _) = join(&mut m.owner, &[]).await;
        let now = whole.element("t-ana").unwrap();
        assert_eq!(now["x"], 140, "{now}");
        assert_eq!(
            now["customData"]["canvas"]["verso"]["token"]["zqsecretkey"],
            1
        );
    });
}
