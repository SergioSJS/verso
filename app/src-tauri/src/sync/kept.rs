// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a folder's sync keeps between its runs, as the window and the
//! commands ask for it: whether it is on, off and why, whose account made
//! the copy, and the name each problem has for the window.

use super::*;

/// The state, as last saved, of a folder that syncs.
pub(crate) fn synced(config: Option<&Path>, key: &str) -> Option<engine::State> {
    engine::load(config, key)
        .ok()
        .flatten()
        .filter(|s| !s.server.is_empty() && !s.off)
}

/// Whether the folder's saved sync is with a cloud (on or off).
pub(crate) fn cloud_of(config: Option<&Path>, key: &str) -> bool {
    engine::load(config, key)
        .ok()
        .flatten()
        .is_some_and(|s| s.cloud.is_some())
}

/// The folder's sync marked off, its base kept for turning it on again.
pub(crate) fn off(config: Option<&Path>, key: &str) -> Result<(), ContractError> {
    marked_off(config, key, None)
}

/// [`off`], and why when it is a share revoked by its owner — otherwise
/// a revocation said before is forgotten: the person turned it off.
pub(super) fn marked_off(
    config: Option<&Path>,
    key: &str,
    revoked: Option<engine::Revoked>,
) -> Result<(), ContractError> {
    let mut state = engine::load(config, key)
        .map_err(verso_service::convert)?
        .unwrap_or_default();
    state.off = true;
    state.paused = false;
    state.revoked = revoked;
    engine::save(config, key, &state).map_err(verso_service::convert)
}

/// A folder whose sync is off, as the window shows it: with the share's
/// revocation when that is why it is off (ADR 0081 item 8).
pub(crate) fn off_status(config: Option<&Path>, key: &str) -> SyncStatus {
    let mut status = SyncStatus {
        key: key.to_owned(),
        state: "off".to_owned(),
        ..SyncStatus::default()
    };
    let kept = match engine::load_checked(config, key) {
        Ok(engine::Loaded::Found(state)) => Some(*state).filter(|s| s.off),
        // What was saved did not read (review I5): set aside, sync off until
        // the person turns it on again — said as that, not as never synced.
        Ok(engine::Loaded::Unreadable(u)) => {
            status.problem = Some("state_unreadable".to_owned());
            status.message = Some(format!(
                "the sync's saved state did not read: sync is off; set aside as {}",
                u.aside
            ));
            None
        }
        _ => None,
    };
    if let Some(state) = kept
        && let Some(revoked) = state.revoked
    {
        status.server = state.server;
        status.folder = state.folder;
        status.folder_name = revoked.name;
        // The folder itself deleted from the server (ADR 0123).
        let (problem, words) = if revoked.deleted {
            (
                verso_contract::FOLDER_DELETED,
                "the folder was deleted from the server: sync is off, the files here are kept",
            )
        } else {
            (
                "revoked",
                "the folder's owner revoked the share: sync is off",
            )
        };
        status.problem = Some(problem.to_owned());
        status.message = Some(words.to_owned());
        status.revoked = Some(revoked.at);
    }
    status
}

/// What a sync error is, for the window to say in its language
/// (`SyncStatus::problem`); the message stays for the log.
pub(crate) fn problem_of(e: &ContractError, cloud: bool) -> &'static str {
    match e.kind {
        ErrorKind::NotFound => "folder_gone",
        // Offline, because the server did not answer: the window names it.
        ErrorKind::Unreachable => "unreachable",
        ErrorKind::Refused if e.message.starts_with("not signed in") => "not_signed_in",
        ErrorKind::Refused if e.message == OTHER_ACCOUNT => "other_account",
        ErrorKind::Refused if e.message == UNKNOWN_ACCOUNT => "unknown_account",
        // A computer at home showed another key (paired/mod.rs).
        ErrorKind::Refused if e.message.starts_with(crate::paired::CHANGED) => "identity_changed",
        // The game master closed the table, or moved it (ADR 0117 R9): sync waits.
        ErrorKind::Refused if e.message.contains(verso_contract::TABLE_MOVED) => "table_moved",
        ErrorKind::Refused if e.message.contains(verso_contract::TABLE_CLOSED) => "table_closed",
        // A cloud (ADR 0104): the sign-in, the keyring, the service that
        // cannot keep a write safe.
        ErrorKind::Refused if e.message.starts_with("cloud sign-in refused") => "cloud_auth",
        ErrorKind::Refused if e.message.starts_with(crate::secrets::NO_KEYRING) => "no_keyring",
        ErrorKind::Refused if cloud => "cloud_refused",
        ErrorKind::Refused if e.message.contains(crate::compat::BEHIND) => "version",
        ErrorKind::Refused => "signed_out",
        _ => "failed",
    }
}

/// What a copy says that another account of its server made: nothing of it
/// crosses as the one signed in now.
pub(super) const OTHER_ACCOUNT: &str =
    "another account made this copy: sign in as it, or make a copy of your own";

/// The same of a copy made before its account was kept, with nobody signed
/// in since: whose it is, is not known. Turning its sync off and on again
/// takes it (`folder_sync_start`).
pub(super) const UNKNOWN_ACCOUNT: &str = "which account made this copy is not known: turn sync on again if it is yours, or make a copy of your own";

/// The folder's account kept from its first connection: one bound before
/// the account was recorded is of the one signed in then and now — had
/// another come or gone meanwhile, `servers::keep` and `forget` would have
/// said whose it was. Not over a sync turned off this very moment.
pub(super) fn keep_account(ctx: &Ctx, s: &Syncer, email: &str) {
    let _one = lock(&s.disk);
    let config = ctx.config.as_deref();
    let Some(mut state) = synced(config, &s.key).filter(|st| st.account.is_none()) else {
        return;
    };
    state.account = engine::State::account_of(email);
    if state.account.is_some()
        && let Err(e) = engine::save(config, &s.key, &state)
    {
        log::write("WARN", "sync", &format!("the folder's account: {e}"));
    }
}
