// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The folder of a campaign table renamed here, renamed whole on the server
//! before any of its files crosses (ADR 0113 K.2; `engine::folder_now`): its
//! files arriving one by one at another name were in no table there, and what
//! the table hides was read by whoever reads the folder.

use super::*;

/// What came of the tables whose folders were renamed here.
#[derive(Default)]
pub(super) struct Followed {
    /// One was renamed there: the pass starts again.
    pub(super) again: bool,
    /// The old name and the new of each that waits, since the server has
    /// another folder of the new one, as names are compared.
    waits: Vec<(String, String)>,
}

fn within(dir: &str, path: &str) -> bool {
    let rest = path.strip_prefix(dir);
    rest.is_some_and(|rest| rest.starts_with('/'))
}

impl Followed {
    /// Whether the file at `path` is in a folder that waits, by either name:
    /// nothing is done to it.
    pub(super) fn holds(&self, path: &str) -> bool {
        let path = engine::folded(path);
        let mut names = self.waits.iter().flat_map(|(old, new)| [old, new]);
        !self.waits.is_empty() && names.any(|dir| within(dir, &path))
    }

    /// The files here of the folders that wait are said, and the question of
    /// so many deletions is not of them.
    pub(super) fn wait(
        &self,
        local: &Files,
        there: &Files,
        apart: &mut BTreeMap<String, SyncRefused>,
        plan: &mut engine::Plan,
    ) {
        if self.waits.is_empty() {
            return;
        }
        let new = |p: &str| self.waits.iter().any(|(_, new)| within(new, p));
        // And one of the table put out of it here.
        let out = plan.actions.iter().filter_map(|a| match a {
            Action::RenameRemote { from, to, .. } if self.holds(from) => Some(to.as_str()),
            _ => None,
        });
        let out: BTreeSet<&str> = out.collect();
        for path in local.keys().filter(|p| !there.contains_key(*p)) {
            if new(&engine::folded(path)) || out.contains(path.as_str()) {
                apart.entry(path.clone()).or_insert_with(|| SyncRefused {
                    path: path.clone(),
                    reason: "table_name_taken".to_owned(),
                    message:
                        "the server has another folder of the name this table's was given here"
                            .to_owned(),
                });
            }
        }
        let goes = |a: &&Action| match a {
            Action::DeleteRemote { path, .. } | Action::DeleteLocal { path } => !self.holds(path),
            _ => false,
        };
        let left = plan.actions.iter().filter(goes).count();
        plan.pause = plan
            .pause
            .map(|_| left)
            .filter(|n| *n >= engine::PAUSE_FLOOR);
    }
}

/// What both sides had (`state.base`), after the server renamed the table at
/// `root` to `landed` and, by a rule of its own, what was in it (`also`): its
/// folder's note took the folder's name. Here the note has that name too,
/// when Verso renamed the folder; or it has its own still, and written in it
/// keeps it, there as well, or the two would be two notes.
fn renamed(
    remote: &dyn rem::Remote,
    (state, local): (&mut engine::State, &Files),
    root: &str,
    (landed, also): (&str, &[engine::Was]),
) {
    state.base = engine::base_at(&state.base, root, landed);
    engine::now_at(&mut state.from, root, landed);
    for (from, to) in also {
        let rest = from.get(root.len()..).filter(|_| {
            let within = format!("{}/", engine::folded_form(root));
            engine::folded_form(from).starts_with(&within)
        });
        let at = rest.map_or_else(|| from.clone(), |rest| format!("{landed}{rest}"));
        let Some(hash) = state.base.get(&at).cloned() else {
            continue;
        };
        let written = local.get(&at).is_some_and(|f| f.hash != hash);
        let back = || remote.rename(to, &at, &rem::Condition::Version(hash.clone()));
        if local.contains_key(to) || written && back().is_err() {
            state.base.remove(&at);
            state.base.insert(to.clone(), hash);
        }
    }
}

/// What this computer had heard of the server's changes when each new file
/// was made here, said once, the first time the file is seen.
pub(super) fn since(ctx: &Ctx, s: &Syncer, heard: engine::Heard, of: &mut engine::Sources) {
    let mut new: Vec<(&String, &mut engine::Came)> = (of.iter_mut())
        .filter(|(_, c)| c.since.is_none() && c.over.is_none())
        .collect();
    if new.is_empty() {
        return;
    }
    let written = ctx.service.with_key(&s.key, |ws| {
        let all = ws.entries().iter().map(|e| (e.path.clone(), e.modified));
        Ok(all.collect::<HashMap<String, i64>>())
    });
    let written = written.unwrap_or_default();
    for (path, came) in &mut new {
        // One that cannot be told is older than all that was heard.
        came.since = Some(heard.by(written.get(*path).copied().unwrap_or(0)));
    }
}

/// The tables whose folders were renamed here, renamed there, and what both
/// sides had (`state.base`) at their new names. Whether any was: the pass
/// starts again. One whose new name another folder has there (`there`) waits,
/// whole, unless all that one has is here too, sent by another computer; one
/// refused for anything else is left to its files, one by one, and the
/// server keeps in the table what may not leave it.
pub(super) fn follow(
    remote: &dyn rem::Remote,
    (state, local): (&mut engine::State, &Files),
    there: &Files,
    actions: &[Action],
) -> rem::Result<Followed> {
    let mut out = Followed::default();
    let goes = |a: &Action| match a {
        Action::RenameRemote { from: p, .. } | Action::DeleteRemote { path: p, .. } => {
            p.contains('/')
        }
        _ => false,
    };
    if !actions.iter().any(goes) {
        return Ok(out);
    }
    let gone = engine::folders_gone(&state.base, local);
    if gone.is_empty() {
        return Ok(out);
    }
    let tables = match remote.tables() {
        Ok(tables) => tables,
        Err(e) if e.kind == rem::RemoteErrorKind::Unreachable => return Err(e),
        // Its files go one by one: the last takes the table along there.
        Err(e) => {
            let why = format!("the tables of the folder were not told: {}", e.message);
            log::write("WARN", "sync", &why);
            return Ok(out);
        }
    };
    for root in tables {
        if root.is_empty() || !gone.contains(&engine::folded_form(&root)) {
            continue;
        }
        let Some(to) = engine::folder_now(&root, &state.base, local) else {
            continue;
        };
        match remote.rename_table(&root, &to) {
            Ok((landed, also)) => {
                log::write(
                    "INFO",
                    "sync",
                    &format!("a table's folder was renamed here: {root} is {landed} on the server"),
                );
                renamed(remote, (state, local), &root, (&landed, &also));
                out.again = true;
            }
            Err(e) if e.kind == rem::RemoteErrorKind::Unreachable => return Err(e),
            Err(e)
                if matches!(
                    e.kind,
                    rem::RemoteErrorKind::Exists | rem::RemoteErrorKind::CaseTwin
                ) =>
            {
                let (old, new) = (engine::folded(&root), engine::folded(&to));
                let mut all = there
                    .iter()
                    .filter(|(p, _)| within(&new, &engine::folded(p)));
                let mine = |p: &str, f: &FileState| local.get(p).is_some_and(|m| m.hash == f.hash);
                if !all.all(|(p, f)| mine(p, f)) {
                    out.waits.push((old, new));
                }
            }
            Err(e) => log::write(
                "WARN",
                "sync",
                &format!("the table at {root} was not renamed: {}", e.message),
            ),
        }
    }
    Ok(out)
}
