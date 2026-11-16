// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The system's own check of the person (ADR 0112 item 1 (b)): on the
//! Mac, LocalAuthentication's "device owner" policy — Touch ID, or the
//! Mac's password where there is no Touch ID or the person chooses it; on
//! Windows, Windows Hello (face, fingerprint, PIN), or the Windows
//! sign-in's password where Hello is not set up. Through Project Robius's
//! crate, whose calls into the system are its own (no `unsafe` here). The
//! dialog is the system's, in the system's language and with its own
//! assistive support (ADR 0112 item 6).
//!
//! Linux and the phones have no check here: their devices prove with the
//! password (ADR 0112: "polkit or nothing on Linux" — polkit needs an
//! action file installed by the package, which an AppImage cannot do). The
//! tests never reach the real system: under `cfg(test)` there is none.

use super::{Presence, Unconfirmed};

/// The check this computer's system has.
pub(crate) struct Os;

#[cfg(all(any(target_os = "macos", windows), not(test)))]
impl Presence for Os {
    fn system(&self) -> Option<&'static str> {
        Some(if cfg!(windows) { "windows" } else { "mac" })
    }

    fn confirm(&self, reason: &str) -> Result<(), Unconfirmed> {
        use robius_authentication::{
            AndroidText, Context, Error, PolicyBuilder, Text, WindowsText,
        };
        // An empty reason is refused by LocalAuthentication.
        let reason = if reason.trim().is_empty() {
            "Verso"
        } else {
            reason
        };
        // Every way the system offers: biometrics and its password.
        let policy = PolicyBuilder::new()
            .build()
            .ok_or_else(|| Unconfirmed::Failed("no policy for this system".to_owned()))?;
        let text = Text {
            android: AndroidText {
                title: "Verso",
                subtitle: None,
                description: None,
            },
            apple: reason,
            windows: WindowsText::new_truncated("Verso", reason),
        };
        let of = |e: Error| match e {
            Error::UserCanceled
            | Error::AppCanceled
            | Error::SystemCanceled
            | Error::UserFallback => Unconfirmed::Cancelled,
            other => Unconfirmed::Failed(format!("{other:?}")),
        };
        let (tx, rx) = std::sync::mpsc::channel();
        Context::new(())
            .authenticate(text, &policy, move |answer| {
                let _ = tx.send(answer);
            })
            .map_err(of)?;
        // The person's answer, however long they take within five minutes;
        // a dialog left open longer is no answer.
        match rx.recv_timeout(std::time::Duration::from_secs(300)) {
            Ok(Ok(())) => Ok(()),
            Ok(Err(e)) => Err(of(e)),
            Err(_) => Err(Unconfirmed::Failed(
                "the system's check gave no answer".to_owned(),
            )),
        }
    }
}

#[cfg(any(not(any(target_os = "macos", windows)), test))]
impl Presence for Os {
    fn system(&self) -> Option<&'static str> {
        None
    }

    fn confirm(&self, _reason: &str) -> Result<(), Unconfirmed> {
        Err(Unconfirmed::Failed("no system check here".to_owned()))
    }
}
