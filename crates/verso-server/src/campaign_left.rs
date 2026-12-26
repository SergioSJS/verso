// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a table keeps at the name a folder left (ADR 0113 K.2).
//!
//! A window renames, moves or deletes a hidden folder while a computer is
//! away, where a note is being written in it: the note comes later, to the
//! old name, and makes that folder again. The access had gone with the
//! folder, and the new one followed the folder above: a secret came out in
//! the open (the sixth review, 2026-12-25). So the old name keeps what was
//! hidden there, as it does when a folder is renamed on a device or by hand:
//! whoever makes a folder of that name finds it hidden, for the game master
//! to show.
//!
//! The folder of the table itself is no table any more under its old name,
//! where nothing is hidden from anyone who reads the server's folder. What
//! a device sends there is refused, and stays on the device: the folder has
//! another name now, or is in the bin.
//!
//! **The table goes with its folder**, whoever renames it: in a window, on a
//! device ([`emptied`]) and by hand ([`renamed_by_hand`]). Left at the old
//! name, every file of it was in no table, and read by whoever reads the
//! folder. And since outside a table nothing is hidden, **a file kept from
//! someone who would read it there does not leave its table** ([`stay`],
//! `campaign_came::taken_out`).

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json};
use verso_contract::{ContractError, KEPT_AT_TABLE};
use verso_core::Workspace;

use crate::access::NodeSet;
use crate::campaign::{self, Veil};
use crate::campaign_came::hides;
use crate::db::{Known, Recorded, Role};
use crate::state::Server;

/// A folder hidden from someone: its name, its access, and whether its name
/// is secret.
type Hidden = (String, NodeSet, bool);

/// The folders at `path` and under it that `before` hid by a set of their
/// own: asked before they go.
pub fn folders(server: &Server, folder: &str, before: &Veil, path: &str) -> Vec<Hidden> {
    let read = || -> Result<Vec<Hidden>, String> {
        let files = server.db.manifest_paths(folder)?;
        let files: std::collections::HashSet<String> =
            files.iter().map(|p| campaign::key(p)).collect();
        let all = server.db.access_under(folder, path)?.into_iter();
        let all = all.filter(|(p, set)| {
            before.in_table(p) && hides(set) && !files.contains(&campaign::key(p))
        });
        all.map(|(p, set)| {
            let secret = server.db.name_is_secret(folder, &p)?;
            Ok((p, set, secret))
        })
        .collect()
    };
    read().unwrap_or_else(|e| {
        crate::log::warn(&format!("the hidden folders of one that goes: {e}"));
        Vec::new()
    })
}

/// They went from there, each to `to` when it has a name still: the old one
/// keeps what it had.
pub fn keep(server: &Server, folder: &str, hidden: &[Hidden]) {
    for (path, set, secret) in hidden {
        let kept = || -> Result<(), String> {
            server.db.access_put(folder, path, set.clone())?;
            if *secret {
                server.db.campaign_secret_name(folder, path, true)?;
            }
            Ok(())
        };
        if let Err(e) = kept() {
            crate::log::warn(&format!("keeping a hidden folder's old name: {e}"));
        }
    }
    if !hidden.is_empty() {
        campaign::forget(server, folder);
    }
}

/// Whether a new file at `path`, in no table, is sent to where one was, by a
/// device that did not know it is there no more: another name, or the bin.
/// `since`: the last change of the folder's log the device had heard of when
/// it first saw the file; none, one that does not say, and then a folder of
/// that name, made since, is taken for the one it means. What cannot be read
/// is no reason to refuse.
pub fn table_was_there(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (path, since): (&str, Option<i64>),
) -> bool {
    if campaign::veil_of(server, folder).is_some_and(|v| v.in_table(path)) {
        return false;
    }
    let left = server.db.tables_left(folder).unwrap_or_else(|e| {
        crate::log::warn(&format!("whether a table was at {path}: {e}"));
        Vec::new()
    });
    let mut left = left.iter().filter(|(root, _)| campaign::covers(root, path));
    left.any(|(root, seq)| match since {
        Some(known) => known < *seq,
        None => !ws.is_folder(root),
    })
}

/// What the table keeps of `moves`, each from one path to the other, carried
/// along: a file moved keeps the access it had (ADR 0113 K.2). One that had a
/// set of its own takes it along with its path; one that followed its folder
/// takes along what it followed, as a set of its own, so that a move never
/// changes who sees it. `before` is the table as it was. Whether anything was
/// written.
pub fn moved(server: &Server, folder: &str, before: &Veil, moves: &[(String, String)]) -> bool {
    let db = &server.db;
    let mut touched = false;
    for (from, to) in moves {
        touched |= db.campaign_move(folder, from, to).unwrap_or(0) > 0;
    }
    if touched {
        campaign::forget(server, folder);
    }
    let Some(after) = campaign::veil_of(server, folder) else {
        return touched;
    };
    for (from, to) in moves {
        let done = if out_of_a_closed_table(before, &after, from, to) {
            let done = db.access_replace_under(folder, to, NodeSet::default(), false);
            // Where it is the table that follows, what followed its folder
            // does still (`emptied`).
            let waits = !after.in_table(to) && before.own_set(from).is_none();
            done.and_then(|()| match waits {
                true => db.access_shut(folder, to),
                false => Ok(()),
            })
        } else {
            // Out of every table nothing is hidden, and the set waits: the
            // table may follow (`emptied`), or the file be brought back.
            let differs = |set: &NodeSet| match after.in_table(to) {
                true => after.effective_set(to) != *set,
                false => hides(set),
            };
            // One that waited so in a folder takes along what that one keeps.
            let had = before.inherited_set(from);
            match had.or_else(|| before.set_aside(from)).filter(differs) {
                Some(set) => db.access_put(folder, to, set),
                None => continue,
            }
        };
        match done {
            Ok(()) => touched = true,
            Err(e) => crate::log::warn(&format!("keeping the access of a moved file: {e}")),
        }
    }
    touched
}

/// Whether what moved from `from` to `to` went out of a table closed to its
/// players, into another one or none: nobody saw it there, and a move never
/// changes who sees a file.
fn out_of_a_closed_table(before: &Veil, after: &Veil, from: &str, to: &str) -> bool {
    // The table's own folder moved is the same table.
    before.table(from).is_some_and(|old| {
        let same = after.table(to).is_some_and(|new| old.root == new.root);
        !old.open && !same && !campaign::covers(from, &old.root)
    })
}

/// Who reads what is at `path`, in no table: the folder's readers and
/// editors, the people of a share that holds it, and (none) whoever has a
/// read link to it. Never the folder's owner.
pub fn readers_outside(
    server: &Server,
    folder: &str,
    path: &str,
) -> Result<Vec<Option<String>>, String> {
    let db = &server.db;
    let mut people = db.members(folder)?;
    for share in db.shares_of(folder)? {
        if campaign::covers(&share.path, path) {
            people.extend(db.share_people(&share.id)?);
        }
    }
    let players = people.into_iter().filter(|(_, role)| *role != Role::Owner);
    let mut out: Vec<Option<String>> = players.map(|(a, _)| Some(a.id)).collect();
    out.sort();
    out.dedup();
    let linked = |l: &crate::db::ReadLink| campaign::covers(&l.path, path);
    if db.read_links_on()? && db.read_links_of(folder)?.iter().any(linked) {
        out.push(None);
    }
    Ok(out)
}

/// The command `cmd` with `args` is about to move `named`: a file that would
/// be read outside its table by someone it is kept from is refused, and stays
/// (ADR 0113 K.2: a move never changes who sees a file).
pub fn stay(
    server: &Server,
    (folder, key): (&str, &str),
    (cmd, args): (&str, &Value),
    named: &[String],
) -> Result<(), ContractError> {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return Ok(());
    };
    let to = |from: &str| match cmd {
        "move_entries" => {
            let name = from.rsplit('/').next().unwrap_or(from);
            Some(format!("{}/{name}", args["folder"].as_str()?))
        }
        _ => args["to"].as_str().map(str::to_owned),
    };
    let moves = named.iter().filter_map(|from| Some((from, to(from)?)));
    for (from, to) in moves {
        let to = to.as_str();
        if veil.in_table(to) {
            continue;
        }
        let readers = readers_outside(server, folder, to).map_err(verso_service::failed)?;
        if readers.is_empty() {
            continue;
        }
        let told = server.service.with_key(key, |ws| {
            let mut files = crate::campaign_serve::all_files(ws);
            // One whose table's own folder moves goes with its table.
            files.retain(|f| {
                let table = veil.table(f);
                campaign::covers(from, f) && table.is_some_and(|t| !campaign::covers(from, &t.root))
            });
            Ok(files.iter().any(|f| {
                readers.iter().any(|who| match who {
                    Some(who) => crate::campaign_serve::is_hidden_in(ws, &veil.view(who), f),
                    None => crate::campaign_serve::is_hidden_in(ws, &veil, f),
                })
            }))
        })?;
        if told {
            return Err(verso_service::refused(KEPT_AT_TABLE));
        }
    }
    Ok(())
}

/// Whether nothing is at `root` any more, nor in it.
fn gone(server: &Server, key: &str, root: &str) -> bool {
    let root = root.to_owned();
    let there = server
        .service
        .with_key(key, move |ws| Ok(ws.is_folder(&root)));
    !there.unwrap_or(true)
}

/// A device renamed `from` to `to`, a file: where that was the last one of a
/// table's folder, renamed there, the table follows to where its files went,
/// as a share does (`shares::synced_rename`, which calls this first: the
/// players must not come to the new folder before the table).
/// `there`: whether a folder is there still.
pub fn emptied(
    server: &Server,
    folder: &str,
    (from, to): (&str, &str),
    there: impl Fn(&str) -> bool,
) {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return;
    };
    let Some(table) = veil.table(from).filter(|t| !t.root.is_empty()) else {
        return;
    };
    let root = table.root.as_str();
    let rest = from.get(root.len()..).unwrap_or_default();
    let new = to.strip_suffix(rest).filter(|new| !new.is_empty());
    if let Some(new) = new
        && free_for(&veil, root, new)
        && !there(root)
        && came_whole(server, folder, root, new)
    {
        // What each file brought there goes with the table's own.
        let gathered = (server.db.access_shut_no_more(folder, root, new))
            .and_then(|()| server.db.campaign_gathered(folder, root, new));
        follows(server, folder, root, new);
        let known = gathered.and_then(|()| server.db.table_left_by_now(folder, root));
        if let Err(e) = known {
            crate::log::warn(&format!("a table that follows its folder: {e}"));
        }
    }
}

/// Whether the files that were in the folder `root`, which is not there any
/// more, are the ones in `new`: a common folder the last of them was put in is
/// not that folder renamed, and what is in it is nobody else's to be given.
pub fn came_whole(server: &Server, folder: &str, root: &str, new: &str) -> bool {
    let at = crate::campaign_folders::just_now();
    let whole = server.db.came_whole(folder, (root, new), at);
    whole.unwrap_or_else(|e| {
        crate::log::warn(&format!("whether a folder was renamed: {e}"));
        false
    })
}

/// Whether the table at `root` may be the one at `new` now: another folder,
/// of no table and with none in it.
fn free_for(veil: &Veil, root: &str, new: &str) -> bool {
    let mut tables = veil.facts().tables.iter();
    !veil.in_table(new)
        && !campaign::covers(new, root)
        && !tables.any(|t| campaign::covers(new, &t.root))
}

/// The table at `root`, its shares and its read links are at `new` now.
fn follows(server: &Server, folder: &str, root: &str, new: &str) {
    crate::log::line(
        "INFO",
        &format!("a table's folder was renamed outside a window in {folder}: the table follows"),
    );
    let (from, to) = (json!({ "from": root }), json!({ "path": new }));
    crate::shares::followed(server, folder, "rename_entry", &from, &to);
    campaign::forget(server, folder);
}

/// What a step found, told as if the tables whose folders were renamed by
/// hand had been at the new names: the changes, what went, what was known.
pub type Step = (Vec<Recorded>, Vec<(String, String)>, HashMap<String, Known>);

/// The folder of a table renamed by hand, on the server's disk: the table
/// follows, when its folder is not there any more and most of its files are
/// at their names in one new folder, one with its own bytes at least. `went`:
/// the files of it a step before saw go. None: no table's was.
pub fn renamed_by_hand(
    server: &Server,
    (folder, key): (&str, &str),
    (changes, gone_now, written): (&[Recorded], &[(String, String)], &HashSet<&str>),
    known: &HashMap<String, Known>,
    went: &[(String, String)],
) -> Option<Step> {
    let veil = campaign::veil_of(server, folder)?;
    let new: Vec<(&str, &str)> = changes
        .iter()
        .filter_map(|(p, now, _)| Some((p.as_str(), now.as_ref()?.0.as_str())))
        .filter(|(p, _)| {
            !known.contains_key(*p) && !written.contains(p) && !veil.in_table(p) && p.contains('/')
        })
        .collect();
    if new.is_empty() {
        return None;
    }
    let mut step: Option<Step> = None;
    for table in veil.facts().tables.iter().filter(|t| !t.root.is_empty()) {
        let root = table.root.as_str();
        let of_it = |p: &str| Some(p.get(root.len() + 1..)?.to_owned());
        // What each has now, over what was there a while ago.
        let olds = went.iter().chain(gone_now);
        let olds = olds.filter(|(p, _)| campaign::covers(root, p));
        let olds: HashMap<String, &str> = olds
            .filter_map(|(p, hash)| Some((of_it(p)?, hash.as_str())))
            .collect();
        let left = |p: &String| campaign::covers(root, p) && !gone_now.iter().any(|(g, _)| g == p);
        if olds.is_empty() || known.keys().any(left) || !gone(server, key, root) {
            continue;
        }
        // Where each new file would have the folder be.
        let mut there: HashMap<&str, (usize, bool)> = HashMap::new();
        for (path, hash) in &new {
            for (at, _) in path.match_indices('/') {
                if let Some(old) = olds.get(&path[at + 1..]) {
                    let n = there.entry(&path[..at]).or_default();
                    *n = (n.0 + 1, n.1 || old == hash);
                }
            }
        }
        let most = there.iter().max_by_key(|(_, n)| **n);
        let Some((to, (n, same))) = most.map(|(to, n)| (*to, *n)) else {
            continue;
        };
        let older = known.keys().any(|p| campaign::covers(to, p));
        if !same || n * 2 < olds.len() || older || !free_for(&veil, root, to) {
            continue;
        }
        follows(server, folder, root, to);
        let (changes, gone_now, known) =
            step.unwrap_or_else(|| (changes.to_vec(), gone_now.to_vec(), known.clone()));
        step = Some(as_at((changes, gone_now, known), root, to));
    }
    step
}

/// `step` with what was in the folder `root` in the folder `to`.
fn as_at((changes, gone, known): Step, root: &str, to: &str) -> Step {
    let at = |p: String| match p.get(root.len()..) {
        Some(rest) if campaign::covers(root, &p) => format!("{to}{rest}"),
        _ => p,
    };
    let there: HashSet<String> = (changes.iter())
        .filter(|(_, now, _)| now.is_some())
        .map(|(p, _, _)| p.clone())
        .collect();
    let went = |p: &String| !there.contains(p);
    let changes = changes.into_iter().filter_map(|(p, now, from)| {
        let p = if now.is_none() { at(p) } else { p };
        (now.is_some() || went(&p)).then(|| (p, now, from.map(at)))
    });
    let gone = gone.into_iter().map(|(p, hash)| (at(p), hash));
    (
        changes.collect(),
        gone.filter(|(p, _)| went(p)).collect(),
        known.into_iter().map(|(p, k)| (at(p), k)).collect(),
    )
}
