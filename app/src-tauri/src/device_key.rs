// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! This device proves to a server that it is the person with the system's
//! own check and a key of its own (ADR 0112 items 1 (b) and 2, decided
//! 2026-10-28), so that a computer linked by the device code never has to
//! know the account's password for a sensitive action.
//!
//! At the device's sign-in (`remote::server_sign_in`), where this computer
//! has a system check ([`Presence`]) and a keychain, an Ed25519 key pair
//! is made; the public half goes with the sign-in's start, and the server
//! records it with the session the approval makes. The private half is
//! kept in the system's keychain (`secrets.rs`) under the server's
//! address, once the sign-in is done and the server said it took the key.
//!
//! A proof: the system's check first (Touch ID or the Mac's password,
//! Windows Hello), then a challenge asked of the server, signed here, and
//! sent to `/api/me/prove`, which stamps the session as the password does
//! (`verso_server::proof_device`). The window never sees the key, the
//! challenge or the signature: it asks how ([`server_proof_way`]) and asks
//! for the proof ([`server_prove_device`]), and keeps the password as the
//! way back at every step (ADR 0112 item 1, the fallback decided
//! 2026-10-29).
//!
//! The key is forgotten when the app learns the session ended: signing
//! out, the server's word that it ended the session (`sync/task.rs`), a
//! server that says it has no key for this device.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{Ed25519KeyPair, KeyPair as _};
use serde_json::{Value, json};
use verso_contract::{DeviceProof, ServerProofWay};
use verso_core::servers::ServerLogin;

use super::*;
use crate::dns::SendRetrying;
use crate::secrets::{SecretError, Secrets};

mod os;
pub(crate) use os::Os;

#[cfg(test)]
mod tests;

/// What the device signs before the server's challenge: the server's own
/// prefix, so that the two never drift.
const SIGNED: &[u8] = verso_server::proof_device::SIGNED;

/// The keychain's name for the key of the server at `url`: one per
/// server, so that a signature one server asked for proves nothing at
/// another.
fn account(url: &str) -> String {
    format!("device-key:{url}")
}

/// A key pair made for one sign-in: its private half as PKCS#8, to keep,
/// and its public half in base64, to send.
pub(crate) struct Made {
    pkcs8: Vec<u8>,
    pub(crate) public: String,
}

fn make() -> Option<Made> {
    let rng = ring::rand::SystemRandom::new();
    let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng).ok()?;
    let pair = Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).ok()?;
    Some(Made {
        public: STANDARD.encode(pair.public_key().as_ref()),
        pkcs8: pkcs8.as_ref().to_vec(),
    })
}

/// A key for a sign-in, when this computer can use one: a system check to
/// ask first, and a keychain to keep it in. None — a Linux computer, a
/// phone, no keychain running — and the device proves with the password.
pub(crate) fn for_sign_in(secrets: &dyn Secrets, presence: &dyn Presence) -> Option<Made> {
    presence.system()?;
    secrets.available().ok()?;
    make()
}

/// Keep `made` as the key of the server at `url`, replacing the one a
/// sign-in before kept.
pub(crate) fn keep(secrets: &dyn Secrets, url: &str, made: &Made) -> Result<(), SecretError> {
    secrets.set(&account(url), &STANDARD.encode(&made.pkcs8))
}

/// Forget the key of the server at `url`; a key not there is forgotten.
pub(crate) fn forget(secrets: &dyn Secrets, url: &str) {
    if let Err(e) = secrets.delete(&account(url)) {
        log::write(
            "WARN",
            "host",
            &format!("forgetting this device's key for {url}: {}", e.message()),
        );
    }
}

fn held(secrets: &dyn Secrets, url: &str) -> Option<Ed25519KeyPair> {
    let text = secrets.get(&account(url)).ok()??;
    let bytes = STANDARD.decode(text).ok()?;
    Ed25519KeyPair::from_pkcs8(&bytes).ok()
}

fn signature(pair: &Ed25519KeyPair, challenge: &str) -> String {
    let mut signed = SIGNED.to_vec();
    signed.extend_from_slice(challenge.as_bytes());
    STANDARD.encode(pair.sign(&signed).as_ref())
}

/// Why the system's check did not confirm the person.
#[derive(Debug)]
pub(crate) enum Unconfirmed {
    /// The person cancelled it, or chose the password instead. Only the
    /// Mac's and Windows' check can be cancelled (and the tests' own).
    #[cfg(any(target_os = "macos", windows, test))]
    Cancelled,
    /// It failed, or could not be shown: why, for the log.
    Failed(String),
}

/// The system's own check of the person at the keyboard (ADR 0112 item
/// 1 (b)). The tests have their own; the app's is [`Os`].
pub(crate) trait Presence: Send + Sync {
    /// Which check this computer has — `mac`, `windows` — or none.
    fn system(&self) -> Option<&'static str>;
    /// Ask it, saying `reason`; waits for the person's answer.
    fn confirm(&self, reason: &str) -> Result<(), Unconfirmed>;
}

/// How the server at `url` can be proved to from here: the device's key
/// when one is kept for it and the system has a check, else the password.
pub(crate) fn way(secrets: &dyn Secrets, presence: &dyn Presence, url: &str) -> ServerProofWay {
    match presence.system() {
        Some(system) if matches!(secrets.get(&account(url)), Ok(Some(_))) => ServerProofWay {
            way: "device".to_owned(),
            system: system.to_owned(),
        },
        _ => password(),
    }
}

fn password() -> ServerProofWay {
    ServerProofWay {
        way: "password".to_owned(),
        system: String::new(),
    }
}

fn outcome(outcome: &str) -> DeviceProof {
    DeviceProof {
        outcome: outcome.to_owned(),
    }
}

/// One request to the server with the device's token: its status and its
/// body, for this module to read the server's own codes.
fn call(
    login: &ServerLogin,
    path: &str,
    body: &Value,
    retrying: bool,
) -> Result<(u16, Value), ContractError> {
    let client = crate::paired::http_to(&login.url)?;
    let request = client
        .post(format!("{}{path}", login.url))
        .bearer_auth(&login.token)
        .json(body);
    // The signed answer is sent once: sent again, its challenge is used.
    let sent = if retrying {
        request.send_retrying()
    } else {
        request.send()
    };
    let response = sent.map_err(|e| reach::unsent(&login.url, &e))?;
    let status = response.status().as_u16();
    Ok((status, response.json().unwrap_or(Value::Null)))
}

fn ended(secrets: &dyn Secrets, url: &str) -> ContractError {
    forget(secrets, url);
    refused("the server ended this device's session: sign in again")
}

/// The whole proof by this device's key: the system's check, a challenge,
/// its signature, the server's stamp. Every end but a server out of reach
/// or a session it ended is an outcome, for the window to say and to offer
/// the password after.
pub(crate) fn prove(
    login: &ServerLogin,
    secrets: &dyn Secrets,
    presence: &dyn Presence,
    reason: &str,
) -> Result<DeviceProof, ContractError> {
    let Some(pair) = held(secrets, &login.url) else {
        return Ok(outcome("no_key"));
    };
    // The check before the challenge: the challenge lives a minute, the
    // person may take longer.
    match presence.confirm(reason) {
        Ok(()) => {}
        #[cfg(any(target_os = "macos", windows, test))]
        Err(Unconfirmed::Cancelled) => return Ok(outcome("cancelled")),
        Err(Unconfirmed::Failed(why)) => {
            log::write(
                "WARN",
                "host",
                &format!("the system's check of the person: {why}"),
            );
            return Ok(outcome("unconfirmed"));
        }
    }
    let (status, started) = call(login, "/api/me/prove/device", &json!({}), true)?;
    match status {
        200 => {}
        // The server has no key for this device — a session from before,
        // or a server that lost it: this one is of no use.
        404 => {
            forget(secrets, &login.url);
            return Ok(outcome("no_key"));
        }
        401 => return Err(ended(secrets, &login.url)),
        _ => return Err(remote::error_of(status, &started)),
    }
    let challenge = started["challenge"].as_str().unwrap_or_default();
    let body = json!({ "challenge": challenge, "signature": signature(&pair, challenge) });
    let (status, answered) = call(login, "/api/me/prove", &body, false)?;
    match status {
        200 => {
            log::write(
                "INFO",
                "host",
                &format!("proved to {} with this device's key", login.url),
            );
            Ok(outcome("proved"))
        }
        401 => Err(ended(secrets, &login.url)),
        403 if answered["error"] == "signin_failed" => {
            log::write(
                "WARN",
                "host",
                &format!("{} refused this device's key", login.url),
            );
            Ok(outcome("refused"))
        }
        _ => Err(remote::error_of(status, &answered)),
    }
}

/// How the window's server can be proved to from here (ADR 0112): the
/// dialog names the system's check, or asks for the password alone. This
/// computer's own server, at the owner's seat, has no device key.
#[tauri::command]
#[specta::specta]
pub(crate) fn server_proof_way<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Window<R>,
) -> Result<ServerProofWay, ContractError> {
    let Some(login) = crate::shares::login_behind(&app, &window)? else {
        return Ok(password());
    };
    let secrets = Arc::clone(&app.state::<App>().secrets);
    Ok(way(&*secrets, &Os, &login.url))
}

/// Prove to the window's server with the system's check and this device's
/// key (ADR 0112): `reason` is what the system's dialog says the app is
/// trying to do, in the window's language.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_prove_device<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    window: tauri::Window<R>,
    reason: String,
) -> Result<DeviceProof, ContractError> {
    let Some(login) = crate::shares::login_behind(&app, &window)? else {
        return Ok(outcome("no_key"));
    };
    let secrets = Arc::clone(&app.state::<App>().secrets);
    tauri::async_runtime::spawn_blocking(move || prove(&login, &*secrets, &Os, &reason))
        .await
        .map_err(|e| verso_service::failed(e.to_string()))?
}
