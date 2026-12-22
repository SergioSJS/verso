// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What was renamed, moved or deleted, told to the windows of the folder
//! that did not do it (the review of 2026-12-22). The watcher does not
//! report what the server wrote itself, so the others were told nothing:
//! the old name stayed in every other list, and the room of a renamed
//! board closed under its players with "no longer shared".
//!
//! Who may write hears it whole. A player of a table hears what she may
//! know (ADR 0110), judged on both sides of the move: the old name only
//! when she saw something of it before ([`before`]), the new one only when
//! she sees something of it now. A file renamed out of her sight is gone,
//! to her; one she never saw is not told at all.

use std::collections::HashSet;

use serde_json::{Value, json};

use crate::campaign::key as folded;
use crate::state::Server;

/// The windows told through a table's veil which saw something at a path
/// about to go: window and path.
#[derive(Default)]
pub(crate) struct Before(HashSet<(String, String)>);

/// Who sees the files at `paths`, about to go: a device's rename or deletion
/// ([`before`] for a window's).
pub(crate) fn before_of(server: &Server, key: &str, paths: &[String]) -> Before {
    if paths.is_empty() {
        return Before::default();
    }
    let (cut, _) = crate::readers::split(server, &server.service.clients_of(key));
    Before(seen(server, key, &cut, paths))
}

/// Who sees what the command `cmd` with `args` is about to rename, move or
/// delete, asked while it is still there.
pub(crate) fn before(server: &Server, key: &str, cmd: &str, args: &Value) -> Before {
    let mut paths = named(cmd, args);
    // A folder's own note takes the folder's new name with it (ADR 0060).
    if cmd == "rename_entry" {
        for i in 0..paths.len() {
            let name = paths[i].rsplit('/').next().unwrap_or_default();
            paths.push(format!("{}/{name}.md", paths[i]));
        }
    }
    before_of(server, key, &paths)
}

/// The paths the command names, a note's with its `.md`.
fn named(cmd: &str, args: &Value) -> Vec<String> {
    let mut paths = crate::campaign_cmds::losing(cmd, args);
    if matches!(cmd, "rename_note" | "delete_note") {
        for p in &mut paths {
            if !p.ends_with(".md") {
                p.push_str(".md");
            }
        }
    }
    paths
}

/// Which of `clients` see a file at or under each of `paths` now; every
/// path, for a window no veil is over. The folder's files are walked once,
/// and a window is asked of a path only until it sees something there.
fn seen(
    server: &Server,
    key: &str,
    clients: &[String],
    paths: &[String],
) -> HashSet<(String, String)> {
    let mut out = HashSet::new();
    let mut veiled = Vec::new();
    for client in clients {
        match crate::campaign::veil_for_client(server, key, client) {
            Some(veil) => veiled.push((client.clone(), veil)),
            None => out.extend(paths.iter().map(|p| (client.clone(), p.clone()))),
        }
    }
    if veiled.is_empty() || paths.is_empty() {
        return out;
    }
    let roots: Vec<(String, String)> = paths.iter().map(|p| (folded(p), p.clone())).collect();
    let found = server.service.with_key(key, move |ws| {
        let mut found: HashSet<(String, String)> = HashSet::new();
        for file in crate::campaign_serve::all_files(ws) {
            let k = folded(&file);
            for (root, path) in &roots {
                let under = k
                    .strip_prefix(root.as_str())
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'));
                if !under {
                    continue;
                }
                for (client, veil) in &veiled {
                    let at = (client.clone(), path.clone());
                    if !found.contains(&at) && !crate::campaign_serve::is_hidden_in(ws, veil, &file)
                    {
                        found.insert(at);
                    }
                }
            }
        }
        Ok(found)
    });
    // A folder that cannot be read says nothing of its names.
    out.extend(found.unwrap_or_default());
    out
}

/// The command `cmd` with `args` answered `answer` in the window `by`: the
/// folder's other windows hear what it moved or deleted, before the rooms of
/// the old names close, so that a tab knows by then where its file went.
pub(crate) fn told(
    server: &Server,
    (key, by): (&str, &str),
    (cmd, args): (&str, &Value),
    answer: &Value,
    before: &Before,
) {
    let moved = crate::sync::moves_of(cmd, args, answer);
    let removed = match cmd {
        "delete_note" | "delete_entry" => named(cmd, args),
        _ => Vec::new(),
    };
    tell(server, (key, Some(by)), moved, removed, before);
}

/// A device's rename (`to`) or deletion (`None`) of the file at `path`, told
/// to every window; then its room follows, as after any change of a device
/// (`sync::told`).
pub(crate) fn told_of_device(
    server: &Server,
    key: &str,
    (path, to): (&str, Option<&str>),
    before: &Before,
) {
    let gone = [path.to_owned()];
    match to {
        Some(to) => {
            let moved = vec![(path.to_owned(), to.to_owned())];
            tell(server, (key, None), moved, Vec::new(), before);
            crate::collab::changed_outside(server, key, &[to.to_owned()], &gone);
        }
        None => {
            tell(server, (key, None), Vec::new(), gone.to_vec(), before);
            crate::collab::changed_outside(server, key, &[], &gone);
        }
    }
}

fn tell(
    server: &Server,
    (key, by): (&str, Option<&str>),
    mut moved: Vec<(String, String)>,
    removed: Vec<String>,
    before: &Before,
) {
    if moved.is_empty() && removed.is_empty() {
        return;
    }
    let clients: Vec<String> = server
        .service
        .clients_of(key)
        .into_iter()
        .filter(|c| Some(c.as_str()) != by)
        .collect();
    let Some(index) = clients
        .first()
        .and_then(|c| server.service.current_folder(c))
        .map(|f| f.index)
    else {
        return;
    };
    // What moved by a rule of its own — a folder's note taking the folder's
    // new name — before the folder it was in: a tab follows its first match.
    moved.sort_by_key(|(from, _)| std::cmp::Reverse(from.len()));
    let event =
        |changed: &[&String], removed: &[&String], moved: &[&(String, String)], index: &Value| {
            let moved: Vec<Value> = moved
                .iter()
                .map(|(from, to)| json!({ "from": from, "to": to }))
                .collect();
            json!({ "event": "folder-changed", "payload": {
            "key": key, "changed": changed, "removed": removed, "moved": moved,
            "listing": true, "index": index } })
        };
    let (cut, whole) = crate::readers::split(server, &clients);
    let new: Vec<&String> = moved.iter().map(|(_, to)| to).collect();
    let old: Vec<&String> = moved.iter().map(|(from, _)| from).chain(&removed).collect();
    server.push(
        &whole,
        &event(&new, &old, &moved.iter().collect::<Vec<_>>(), &json!(index)),
    );
    if cut.is_empty() {
        return;
    }
    let targets: Vec<String> = new.iter().map(|p| (*p).clone()).collect();
    let now = seen(server, key, &cut, &targets);
    // The run's counts and problems name what she may not know: none.
    let none = json!({ "indexed": 0, "unchanged": 0, "removed": 0, "placeholders": 0,
        "problems": [], "unwatched": null, "unindexed": null });
    for client in &cut {
        let saw = |p: &String| before.0.contains(&(client.clone(), p.clone()));
        let sees = |p: &String| now.contains(&(client.clone(), p.clone()));
        let changed: Vec<&String> = new.iter().copied().filter(|p| sees(p)).collect();
        let gone: Vec<&String> = old.iter().copied().filter(|p| saw(p)).collect();
        let followed: Vec<&(String, String)> = moved
            .iter()
            .filter(|(from, to)| saw(from) && sees(to))
            .collect();
        if changed.is_empty() && gone.is_empty() {
            continue;
        }
        server.push(
            std::slice::from_ref(client),
            &event(&changed, &gone, &followed, &none),
        );
    }
}
