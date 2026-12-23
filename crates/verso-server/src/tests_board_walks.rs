// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players who only see the board walk their tokens at the same time, a key
//! every few tens of milliseconds, faster than the server answers (the
//! review of 2026-12-22: in 3 of 9 such walks a player's own token went from
//! her screen and stayed gone, and steps were refused with words that were
//! not true). Each window here is what `boardRoom.ts` is to a move: it puts
//! its token one version above what its board draws, takes away the entries
//! that one outranks, sends one update at a time, and draws what its
//! document holds — a moment late, as a board does.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;
use yrs::Doc;

use crate::collab_board::elements;
use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, edited, join};
use crate::tests_board_two_players::staged_dark;
use crate::tests_campaign::Win;

static IDS: AtomicU64 = AtomicU64::new(5_000_000);

/// Numbers that look random and are the same in every run (xorshift).
struct Dice(u64);

impl Dice {
    fn next(&mut self, below: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % below
    }
}

/// What a walk left in a window.
struct Walked {
    doc: Doc,
    x: i64,
    refused: Vec<String>,
    /// Steps at which the window's document held no entry of its token.
    gone: usize,
}

/// Where every walk ends: the two side by side, in the torch's light.
const HOME: i64 = 160;

/// `id` walked `steps` squares along its row by the window `win`, out and
/// back, and then home.
async fn walk(win: &mut Win, id: &str, seed: u64, steps: usize) -> Walked {
    let (_, copy, _) = join(win, &[]).await;
    let mut dice = Dice(seed);
    let mut drawn = copy.element(id).expect("her own token");
    let mut out: VecDeque<Vec<u8>> = VecDeque::new();
    let mut flying: Option<u64> = None;
    let mut w = Walked {
        doc: copy.doc,
        x: drawn["x"].as_i64().unwrap(),
        refused: Vec::new(),
        gone: 0,
    };
    let mut step = 0;
    let mut quiet = tokio::time::Instant::now() + Duration::from_millis(40);
    let mut right = true;
    loop {
        if flying.is_none()
            && let Some(u) = out.pop_front()
        {
            let n = IDS.fetch_add(1, Ordering::SeqCst);
            let ask = json!({ "id": n, "cmd": "collab_update",
                "args": { "path": PATH, "update": STANDARD.encode(u) } });
            win.ws
                .send(Message::Text(ask.to_string().into()))
                .await
                .unwrap();
            flying = Some(n);
        }
        match tokio::time::timeout_at(quiet, win.ws.next()).await {
            Ok(Some(Ok(Message::Text(t)))) => {
                let v: Value = serde_json::from_str(&t).unwrap_or(Value::Null);
                if flying.is_some() && v.get("id").and_then(Value::as_u64) == flying {
                    flying = None;
                    if v.get("ok").is_none() {
                        w.refused.push(v["err"].to_string());
                    }
                }
                Copy::take_into(&w.doc, &[v]);
            }
            Ok(Some(Ok(_))) => {}
            Ok(_) => panic!("the socket closed"),
            // Quiet: the next key, or the end.
            Err(_) => {
                if step >= steps && w.x == HOME {
                    if flying.is_none() && out.is_empty() {
                        break;
                    }
                    quiet = tokio::time::Instant::now() + Duration::from_millis(100);
                    continue;
                }
                step += 1;
                // The board draws the room's state a moment late: some keys
                // are pressed on the one before.
                if dice.next(3) > 0 {
                    match elements(&w.doc).remove(id) {
                        Some(e) => drawn = e,
                        None => w.gone += 1,
                    }
                }
                if w.x >= 320 {
                    right = false;
                } else if w.x <= 40 || dice.next(5) == 0 {
                    right = true;
                }
                let from = drawn["x"].as_i64().unwrap();
                if step >= steps {
                    right = from < HOME;
                }
                w.x = (if right { from + 40 } else { from - 40 }).clamp(40, 320);
                drawn["x"] = json!(w.x);
                let version = drawn["version"].as_i64().unwrap_or(1) + 1;
                let nonce = i64::try_from(dice.next(2_000_000_000)).unwrap();
                drawn["version"] = json!(version);
                drawn["versionNonce"] = json!(nonce);
                let u = put(&w.doc, id, version, nonce, &drawn);
                let e = edited(&w.doc, i64::try_from(step).unwrap());
                out.push_back(yrs::merge_updates_v1([u.as_slice(), e.as_slice()]).unwrap());
                quiet = tokio::time::Instant::now() + Duration::from_millis(20 + dice.next(120));
            }
        }
    }
    // The last following of who only sees comes at the readers' pace.
    Copy::take_into(&w.doc, &win.hear(900).await);
    w
}

#[test]
fn two_players_walking_at_once_keep_their_tokens_and_see_each_other_where_they_are() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged_dark().await;
        for round in 1..=4_u64 {
            let (ana, bia) = tokio::join!(
                walk(&mut m.ana, "t-ana", 0x9e37_79b9 * round, 24),
                walk(&mut m.bia, "t-bia", 0x51_7cc1 * round + 7, 24)
            );
            let (_, whole, _) = join(&mut m.owner, &[]).await;
            let at = |doc: &Doc, id: &str| elements(doc).get(id).map(|e| e["x"].clone());
            for (who, w) in [("Ana", &ana), ("Bia", &bia)] {
                assert_eq!(w.refused, Vec::<String>::new(), "round {round}: {who}");
                assert_eq!(w.gone, 0, "round {round}: {who}'s token left her window");
                for id in ["t-ana", "t-bia"] {
                    assert_eq!(
                        at(&w.doc, id),
                        Some(json!(HOME)),
                        "round {round}: {who}'s window draws {id}"
                    );
                }
            }
            for id in ["t-ana", "t-bia"] {
                assert_eq!(at(&whole.doc, id), Some(json!(HOME)), "round {round}: {id}");
            }
        }
    });
}
