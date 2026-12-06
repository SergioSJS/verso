// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The random table a roll names (`DiceRoll::source`, `[[Tabelas#^id]]`)
//! as a player may be told it (ADR 0110 item 7; review of 2026-12-06,
//! finding 3). The table lives in a note, which may be one the player does
//! not see though the note the roll was made in is: then she is told the
//! roll without its source — never the note's folder, name, heading or
//! block id — in the table's log (told, paged, at a join) and in a room
//! (relayed, kept for whoever joins). A table she sees is named as before.
//!
//! What the source reaches is read when the roll is made (`source_at` in
//! the log's row, the room asks again); a row without it is from before
//! and is told without its source (fails closed).

use verso_contract::DiceRoll;

use crate::campaign::Veil;
use crate::db::Role;
use crate::state::Server;

/// The note a source names: `[[Folder/Note#^id|alias]]` → `Folder/Note`.
fn target(source: &str) -> &str {
    let inner = source.trim();
    let inner = inner.strip_prefix("[[").unwrap_or(inner);
    let inner = inner.strip_suffix("]]").unwrap_or(inner);
    let before = inner.split('|').next().unwrap_or(inner);
    before.split('#').next().unwrap_or(before).trim()
}

/// The file `source` reaches, read from the note at `from` (`None`: the
/// folder's root) in the folder behind `key`: `Some("")` when it reaches
/// none, `None` when it could not be asked.
pub(crate) fn reached(
    server: &Server,
    key: &str,
    from: Option<&str>,
    source: &str,
) -> Option<String> {
    let target = target(source).to_owned();
    let from = from.unwrap_or_default().to_owned();
    if target.is_empty() {
        // The note's own table.
        return Some(from);
    }
    server
        .service
        .with_key(key, move |ws| {
            Ok(ws.reached_path(&from, &target).unwrap_or_default())
        })
        .ok()
}

/// The file at `path` of the folder behind `key` (an oracle table's note,
/// named by its path, `table_oracle`), as the folder has it; `path` itself
/// when it is none or the folder cannot be asked, for the veil to judge.
pub(crate) fn reached_exact(server: &Server, key: &str, path: &str) -> String {
    let p = path.to_owned();
    server
        .service
        .with_key(key, move |ws| Ok(ws.reached_exact(&p)))
        .ok()
        .flatten()
        .unwrap_or_else(|| path.to_owned())
}

/// Whether `account`, a player, is kept from the table that `reached`
/// (as [`reached`] says) names: unknown, kept.
pub(crate) fn kept_from(veil: &Veil, account: &str, reached: Option<&str>) -> bool {
    match reached {
        None => true,
        Some("") => false,
        Some(p) => veil.hides_note_from(p, account),
    }
}

/// Whether the window `client`, in the folder behind `key`, is a player
/// kept from the table `reached` names. A folder with no table keeps
/// nothing; a window the server does not know is kept.
pub(crate) fn kept_from_client(
    server: &Server,
    key: &str,
    client: &str,
    reached: Option<&str>,
) -> bool {
    let Some(folder) = crate::campaign::folder_of_key(server, key) else {
        return false;
    };
    let Some(veil) = crate::campaign::veil_of(server, &folder) else {
        return false;
    };
    match crate::table::viewer_of(server, client, &folder) {
        Some((account, role, _)) => role == Role::Reader && kept_from(&veil, &account, reached),
        None => true,
    }
}

/// The rolls a room keeps, as the window `client` joining it may be told
/// them: the source of a table it is kept from taken out. Asked of the
/// workspace only for a player of a folder with a table.
pub(crate) fn told<'a>(
    server: &Server,
    (key, path): (&str, &str),
    client: &str,
    rolls: impl Iterator<Item = &'a DiceRoll>,
) -> Vec<DiceRoll> {
    let player = crate::campaign::folder_of_key(server, key).is_some_and(|f| {
        crate::campaign::veil_of(server, &f).is_some()
            && crate::table::viewer_of(server, client, &f).is_none_or(|(_, r, _)| r == Role::Reader)
    });
    rolls
        .map(|roll| {
            let mut roll = roll.clone();
            if player
                && let Some(source) = roll.source.as_deref()
                && kept_from_client(
                    server,
                    key,
                    client,
                    reached(server, key, Some(path), source).as_deref(),
                )
            {
                roll.source = None;
            }
            roll
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::target;

    #[test]
    fn a_sources_note_is_its_link_without_heading_block_or_alias() {
        assert_eq!(target("[[Tabelas#^enc]]"), "Tabelas");
        assert_eq!(target("[[A/B#^x|y]]"), "A/B");
        assert_eq!(target("[[#^x]]"), "");
        assert_eq!(target("[[Só]]"), "Só");
    }
}
