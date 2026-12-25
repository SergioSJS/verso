// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The folder of a campaign table renamed here, renamed whole on the server
//! before any of its files crosses (ADR 0113 K.2; `engine::folder_now`): its
//! files arriving one by one at another name were in no table there, and what
//! the table hides was read by whoever reads the folder.

use super::*;

/// The tables whose folders were renamed here, renamed there, and what both
/// sides had (`state.base`) at their new names. Whether any was: the pass
/// starts again. One the server refuses is left to its files, one by one,
/// and the server keeps in the table what may not leave it.
pub(super) fn follow(
    remote: &dyn rem::Remote,
    (state, local): (&mut engine::State, &Files),
    actions: &[Action],
) -> rem::Result<bool> {
    let goes = |a: &Action| match a {
        Action::RenameRemote { from: p, .. } | Action::DeleteRemote { path: p, .. } => {
            p.contains('/')
        }
        _ => false,
    };
    if !actions.iter().any(goes) {
        return Ok(false);
    }
    let gone = engine::folders_gone(&state.base, local);
    if gone.is_empty() {
        return Ok(false);
    }
    let tables = match remote.tables() {
        Ok(tables) => tables,
        Err(e) if e.kind == rem::RemoteErrorKind::Unreachable => return Err(e),
        // Its files go one by one: the last takes the table along there.
        Err(e) => {
            let why = format!("the tables of the folder were not told: {}", e.message);
            log::write("WARN", "sync", &why);
            return Ok(false);
        }
    };
    let mut any = false;
    for root in tables {
        if root.is_empty() || !gone.contains(&engine::folded_form(&root)) {
            continue;
        }
        let Some(to) = engine::folder_now(&root, &state.base, local) else {
            continue;
        };
        match remote.rename_table(&root, &to) {
            Ok(landed) => {
                log::write(
                    "INFO",
                    "sync",
                    &format!("a table's folder was renamed here: {root} is {landed} on the server"),
                );
                state.base = engine::base_at(&state.base, &root, &landed);
                any = true;
            }
            Err(e) if e.kind == rem::RemoteErrorKind::Unreachable => return Err(e),
            Err(e) => log::write(
                "WARN",
                "sync",
                &format!("the table at {root} was not renamed: {}", e.message),
            ),
        }
    }
    Ok(any)
}
