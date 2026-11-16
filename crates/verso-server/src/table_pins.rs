// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A secret pin revealed to chosen players (ADR 0110 item 14, R2).
//!
//! R1 decided that a pin revealed to the whole table is the board's own
//! flag: the game master turns its `secret` mark off and the file says so,
//! in Obsidian too. A pin revealed to some players only needs a state per
//! player, which a flag in the file cannot hold without naming the players
//! in it. Chosen in the code (R2's open half): it is kept **on the server,
//! beside the notes' access** (`campaign_pins`, schema 26), as a note
//! released to some players is (item 4), and read through the one model —
//! the board must be one the player sees, and the players must be players
//! of the board's table (ADR 0113).
//!
//! The board file and its projection do not change for it: a player is
//! served the board without its secret pins as before (`canvas_secret`),
//! and asks `table_pins` for the pins revealed to it — the pin's place,
//! size, colour and key, and the note it opens only when the player sees
//! that note. Never another node, an edge, a drawing, or who else sees it.

use std::collections::BTreeSet;
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{ContractError, TablePin, TablePins};
use verso_service::lock;

use crate::auth::Who;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, audiences, failed, no_pins, refused};

/// The most players a pin is revealed to at once.
const ACCOUNTS_MOST: usize = 200;

/// Whether `node`'s `verso` marks it a pin, and secret.
fn secret_pin(node: &Value) -> bool {
    let verso = &node["verso"];
    let flag = |k: &str| !matches!(verso.get(k), None | Some(Value::Bool(false) | Value::Null));
    node["type"] == "file" && flag("pin") && flag("secret")
}

/// The secret pins of the board text, by id: what can be revealed.
fn secret_pins(text: &str) -> Vec<Value> {
    let Ok(root) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    root["nodes"]
        .as_array()
        .map(|nodes| {
            nodes
                .iter()
                .filter(|n| n["id"].is_string() && secret_pin(n))
                .cloned()
                .collect()
        })
        .unwrap_or_default()
}

fn number(v: &Value) -> f64 {
    v.as_f64().filter(|x| x.is_finite()).unwrap_or(0.0)
}

/// The board at `given`, a board of a table the asker sees, and its text.
fn board(server: &Server, place: &At, given: &str) -> Result<(String, String), ContractError> {
    let full = place.full(given)?;
    if !crate::readers::is_board(&full) || !place.veil.in_table(&full) || !place.sees(server, &full)
    {
        return Err(refused("not a board of a table"));
    }
    let p = full.clone();
    let text = server
        .service
        .with_key(&place.key, move |ws| Ok(ws.read_text(&p)?.text))?;
    Ok((full, text))
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: &Value,
) -> Result<Value, ContractError> {
    let given: String = arg(args, "path")?;
    let (s, w, c, g) = (
        Arc::clone(server),
        Arc::clone(who),
        client.to_owned(),
        given.clone(),
    );
    // The board's table, not one the window names: a board is in one.
    let place = blocking(move || {
        let mut place = crate::table_play::at(&s, &w, &c, None)?;
        let full = place.full(&g)?;
        let root = place
            .veil
            .table(&full)
            .map(|t| t.root.clone())
            .ok_or_else(|| refused("not a board of a table"))?;
        if place.scope.is_none() {
            place.root = root;
        }
        Ok(place)
    })
    .await?;
    if cmd == "table_pin_reveal" {
        if !place.master {
            return Err(refused("only the folder's owner runs its table"));
        }
        let pin: String = arg(args, "pin")?;
        let accounts: Vec<String> = arg(args, "accounts")?;
        return reveal(server, place, &given, &pin, accounts).await;
    }
    let s = Arc::clone(server);
    blocking(move || pins(&s, &place, &given)).await
}

/// What the asker is told of the pins of the board at `given`.
fn pins(server: &Server, place: &At, given: &str) -> Result<Value, ContractError> {
    let (full, text) = board(server, place, given)?;
    let rows = server.db.pins_of(&place.folder, &full).map_err(failed)?;
    if place.master {
        return to_value(TablePins {
            pins: Vec::new(),
            audiences: audiences(rows),
        });
    }
    let mine: BTreeSet<String> = rows
        .into_iter()
        .filter(|(_, a)| *a == place.account)
        .map(|(pin, _)| pin)
        .collect();
    if mine.is_empty() {
        return to_value(no_pins());
    }
    let mut out = Vec::new();
    for node in secret_pins(&text) {
        let Some(id) = node["id"].as_str() else {
            continue;
        };
        if !mine.contains(id) {
            continue;
        }
        // The note it opens, only when the player sees it (else the pin is
        // a mark with no name).
        let file = node["file"]
            .as_str()
            .filter(|f| crate::scope::checked(f).is_ok() && place.sees(server, f))
            .and_then(|f| place.rel(f));
        let key = node["verso"]["key"]
            .as_str()
            .map(str::trim)
            .filter(|k| !k.is_empty() && k.chars().count() <= 8)
            .map(str::to_owned);
        let color = node["color"]
            .as_str()
            .filter(|c| {
                c.len() <= 16 && c.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '#')
            })
            .map(str::to_owned);
        out.push(TablePin {
            id: id.to_owned(),
            x: number(&node["x"]),
            y: number(&node["y"]),
            width: number(&node["width"]),
            height: number(&node["height"]),
            file,
            key,
            color,
        });
    }
    to_value(TablePins {
        pins: out,
        audiences: Vec::new(),
    })
}

async fn reveal(
    server: &Arc<Server>,
    place: At,
    given: &str,
    pin: &str,
    accounts: Vec<String>,
) -> Result<Value, ContractError> {
    if accounts.len() > ACCOUNTS_MOST {
        return Err(refused("too many at once"));
    }
    let s = Arc::clone(server);
    let (given, pin) = (given.to_owned(), pin.to_owned());
    blocking(move || {
        let (full, text) = board(&s, &place, &given)?;
        if !secret_pins(&text).iter().any(|n| n["id"] == pin.as_str()) {
            return Err(refused("not a secret pin of this board"));
        }
        let players: BTreeSet<String> =
            crate::campaign_cmds::players_in(&s, &place.folder, &place.root)?
                .into_iter()
                .map(|p| p.id)
                .collect();
        let wanted: BTreeSet<String> = accounts.into_iter().collect();
        if wanted.iter().any(|a| !players.contains(a)) {
            return Err(refused("not a player of this table"));
        }
        let before: BTreeSet<String> =
            s.db.pins_of(&place.folder, &full)
                .map_err(failed)?
                .into_iter()
                .filter(|(p, _)| *p == pin)
                .map(|(_, a)| a)
                .collect();
        let list: Vec<String> = wanted.iter().cloned().collect();
        s.db.pin_reveal(&place.folder, &full, &pin, &list)
            .map_err(failed)?;
        let (s2, actor, f) = (&s, place.account.clone(), place.folder.clone());
        let subject = format!("{pin}:{}", list.join(","));
        let _ = s2.db.audit(&crate::db::Audit {
            actor: Some(&actor),
            action: "table_pin_reveal",
            subject: Some(&subject),
            folder: Some(&f),
            address: None,
            ok: true,
        });
        // Who gained or lost the pin is told the board's pins changed; no
        // one else hears of it.
        let told: BTreeSet<&String> = before.symmetric_difference(&wanted).collect();
        tell(&s, &place, &full, &told);
        pins(&s, &place, &given)
    })
    .await
}

/// The windows of `accounts` on the folder that see the board hear
/// `table-pins`, the board written as each names it.
fn tell(server: &Server, place: &At, full: &str, accounts: &BTreeSet<&String>) {
    if accounts.is_empty() {
        return;
    }
    let windows: Vec<(String, String, Option<crate::scope::Scope>)> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .filter(|(_, c)| accounts.contains(&c.account))
        .map(|(id, c)| (id.clone(), c.account.clone(), c.scope.clone()))
        .collect();
    for (id, account, scope) in windows {
        if crate::campaign_serve::is_hidden(server, &place.key, Some(&account), full) {
            continue;
        }
        let path = match &scope {
            Some(s) => match s.to_rel(full) {
                Some(rel) => rel,
                None => continue,
            },
            None => full.to_owned(),
        };
        server.push(
            &[id],
            &json!({ "event": "table-pins", "payload": { "path": path } }),
        );
    }
}
