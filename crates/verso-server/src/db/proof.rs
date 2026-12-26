// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! When each session last proved who it is (ADR 0083 item 6): its sign-in
//! — a password, a passkey, a link — or its last `POST /api/me/prove`. A
//! device's session is born unproved (0): its approval, which itself needs
//! a fresh proof, proved the browser that approved it, not the app that
//! holds the token; the app proves like any other session before a
//! sensitive action. The mark lives here, on the server, and only here: the
//! window is told `prove_first`, never the time.

use rusqlite::{OptionalExtension, params};

use super::{Db, R, e, now};

/// Schema 9: the session's last proof, in seconds since the epoch. A
/// session from before it has 0, and proves before its next sensitive
/// action.
pub(super) const PROOF: &str = r"
ALTER TABLE sessions ADD COLUMN proved_at INTEGER NOT NULL DEFAULT 0;
";

/// Schema 24: a device session's public key (ADR 0112 item 1 (b)), the
/// raw 32 bytes of an Ed25519 key the app made when it was linked and keeps
/// in the system's keychain. It lives on the session's own row, so it ends
/// with the session in the same step — the person removes the device, an
/// admin ends its sessions, a reset revokes them (ADR 0112 item 2). A
/// session from before it has none and proves with the password.
pub(super) const DEVICE_KEY: &str = r"
ALTER TABLE sessions ADD COLUMN device_key BLOB;
";

impl Db {
    /// When session `id` last proved who it is; `None` when there is no
    /// such session.
    pub fn proved_at(&self, id: &str) -> R<Option<i64>> {
        self.reader()
            .query_row("SELECT proved_at FROM sessions WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(e)
    }

    /// Session `id` proved who it is, now; false when it is gone.
    pub fn prove(&self, id: &str) -> R<bool> {
        Ok(self
            .conn()
            .execute(
                "UPDATE sessions SET proved_at = ?2 WHERE id = ?1",
                params![id, now()],
            )
            .map_err(e)?
            > 0)
    }

    /// The device session that token `token` opens records `key`, its
    /// public key — once: a session that has one keeps it, and only a
    /// device's session takes one. Called when the device's approval made
    /// the session, never by a route of its own: a stolen token cannot
    /// give its session a key of the thief's. False when nothing took it.
    pub fn keep_device_key(&self, token: &str, key: &[u8]) -> R<bool> {
        Ok(self
            .conn()
            .execute(
                "UPDATE sessions SET device_key = ?2
                 WHERE hash = ?1 AND kind = 'device' AND device_key IS NULL",
                params![crate::crypto::hash(token), key],
            )
            .map_err(e)?
            > 0)
    }

    /// The public key session `id` recorded at its linking, if any.
    pub fn device_key(&self, id: &str) -> R<Option<Vec<u8>>> {
        Ok(self
            .reader()
            .query_row("SELECT device_key FROM sessions WHERE id = ?1", [id], |r| {
                r.get::<_, Option<Vec<u8>>>(0)
            })
            .optional()
            .map_err(e)?
            .flatten())
    }

    /// Every session of `account` proved `seconds` earlier than it did: the
    /// tests' way to move the mark past the window (no route does this).
    #[cfg(test)]
    pub fn age_proofs(&self, account: &str, seconds: i64) -> R<()> {
        self.conn()
            .execute(
                "UPDATE sessions SET proved_at = proved_at - ?2 WHERE account = ?1",
                params![account, seconds],
            )
            .map_err(e)?;
        Ok(())
    }
}
