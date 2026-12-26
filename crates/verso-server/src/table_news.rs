// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The *new* notices (ADR 0110 item 11, A1 = b): when the game master
//! releases notes, each player who **gained** some is told so once for the
//! action, however many notes it released ("Liberar tudo" is one notice),
//! and each note is a line of that player's *Novidades*.
//!
//! What a player gained is what the release's own events say (the players
//! who did not see a note before and see it now, `campaign_cmds::Event`),
//! the same answer that moves its device's sync: a player is never named a
//! note it does not see, never told how many others got, and hears nothing
//! when it gained nothing. A note hidden again is not news (its line stays,
//! and the dashboard reads every line through the veil again).

use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::json;
use verso_service::lock;

use crate::campaign;
use crate::campaign_cmds::Event;
use crate::rpc::blocking;
use crate::state::Server;

/// The notes each player gained in `events`, by account.
#[must_use]
pub fn gained(events: &[Event]) -> BTreeMap<String, Vec<String>> {
    let mut by: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for e in events {
        for a in &e.gained {
            by.entry(a.clone()).or_default().push(e.path.clone());
        }
    }
    for paths in by.values_mut() {
        paths.sort();
        paths.dedup();
    }
    by
}

/// Notes were released in `folder` (`events`, after the change): kept as
/// news and told to the players who gained them.
pub async fn released(server: &Arc<Server>, folder: &str, events: &[Event]) {
    let by = gained(events);
    if by.is_empty() {
        return;
    }
    let (s, f) = (Arc::clone(server), folder.to_owned());
    let _ = blocking(move || {
        for (account, paths) in &by {
            if let Err(e) = s.db.news_add(&f, account, paths) {
                crate::log::warn(&format!("a table's news: {e}"));
            }
        }
        tell(&s, &f, &by);
        Ok(())
    })
    .await;
}

/// Each window of a player who gained notes hears `table-news`: per table,
/// the notes as it names them. A window on a share hears only the notes of
/// its share, its table being `""`.
fn tell(server: &Server, folder: &str, by: &BTreeMap<String, Vec<String>>) {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return;
    };
    let windows: Vec<(String, String, Option<crate::scope::Scope>)> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| f == folder))
        .filter(|(_, c)| by.contains_key(&c.account))
        .map(|(id, c)| (id.clone(), c.account.clone(), c.scope.clone()))
        .collect();
    for (id, account, scope) in windows {
        let Some(paths) = by.get(&account) else {
            continue;
        };
        // By table, as this window names its tables and paths.
        let mut tables: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for p in paths {
            let Some(root) = veil.table(p).map(|t| t.root.clone()) else {
                continue;
            };
            match &scope {
                Some(s) => {
                    if let Some(rel) = s.to_rel(p) {
                        tables.entry(String::new()).or_default().push(rel);
                    }
                }
                None => tables.entry(root).or_default().push(p.clone()),
            }
        }
        for (table, paths) in tables {
            server.push(
                std::slice::from_ref(&id),
                &json!({ "event": "table-news", "payload": { "table": table, "paths": paths } }),
            );
        }
    }
}
