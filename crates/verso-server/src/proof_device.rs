// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A linked device proves who it is with its own key (ADR 0112 items 1
//! (b) and 2, decided 2026-10-28). The app made an Ed25519 key pair when
//! it was linked, sent the public half with its device sign-in
//! (`device.rs`), and keeps the private half in the system's keychain; the
//! session records the public half and loses it when it ends (`db/proof.rs`).
//!
//! The proof: the app asks for a challenge (`POST /api/me/prove/device`),
//! a random value bound to the session that asked, single-use, alive for
//! [`CHALLENGE_LIFE`]; after the system's own check of the person (Touch
//! ID, Windows Hello) it signs [`SIGNED`] and the challenge, and sends the
//! signature to `POST /api/me/prove` — which stamps the session as a
//! password does, for the same ten minutes and the same routes (ADR 0083
//! item 6). The server never sees the system's secret, only a signature it
//! verifies.
//!
//! A wrong one is no cheaper than a wrong password: it waits the sign-in's
//! delay of the address and the account, the server's turn, and is said
//! and counted as a refused sign-in. A challenge is consumed by its first
//! use, right or wrong, so a replay fails; one of another session, an
//! expired one, a session with no key — each is refused the same way. The
//! audit log says a proof by the device's key, a refused one and a
//! challenge left to expire; never the key, the signature or the challenge.
//! Each binds to its server twice: the challenge to the session that asked
//! for it, and the key to the one sign-in that made it — the app makes a
//! key per server it signs in to, so a signature asked by one server is no
//! proof at another.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use axum::http::StatusCode;
use axum::response::Response;
use serde_json::json;
use verso_service::lock;

use crate::auth::{Via, Who};
use crate::db;
use crate::http::{ApiError, ApiResult, Ctx, ok};

/// How long a challenge waits for its signature (ADR 0112 item 2: 60
/// seconds, single-use).
pub const CHALLENGE_LIFE: Duration = Duration::from_secs(60);

/// What the device signs before the challenge: a signature of this key
/// means nothing for any other use.
pub const SIGNED: &[u8] = b"verso device proof v1\n";

struct Challenge {
    session: String,
    account: String,
    address: String,
    made: Instant,
}

/// The challenges handed out and not yet used: the challenge's SHA-256 →
/// the session it was handed to.
#[derive(Default)]
pub struct Challenges(Mutex<HashMap<Vec<u8>, Challenge>>);

/// The challenges past their minute leave, each said in the audit log as
/// one left to expire unused.
fn sweep(ctx: &Ctx, map: &mut HashMap<Vec<u8>, Challenge>) {
    let mut expired = Vec::new();
    map.retain(|_, c| {
        let alive = c.made.elapsed() < CHALLENGE_LIFE;
        if !alive {
            expired.push((c.account.clone(), c.address.clone()));
        }
        alive
    });
    for (account, address) in expired {
        if let Err(e) = ctx.server.db.audit(&db::Audit {
            actor: Some(&account),
            action: "device_proof_expired",
            subject: None,
            folder: None,
            address: Some(&address),
            ok: false,
        }) {
            crate::log::error(&format!("audit log: {e}"));
        }
    }
}

fn device_session(who: &Who) -> ApiResult<String> {
    match &who.via {
        Via::Device { session } => Ok(session.clone()),
        _ => Err(ApiError::forbidden(
            "a device proves with its key from its own session",
        )),
    }
}

/// A device's session asks for a challenge: one at a time per session —
/// a new one replaces the one it had. A session with no key recorded (one
/// linked before this existed, or by an app that could not make one) is
/// told `no_device_key`, and proves with the password.
pub async fn start(ctx: Ctx) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.person()?.clone();
    let session = device_session(&who)?;
    if ctx.server.db.device_key(&session)?.is_none() {
        return Err(ApiError::new(
            StatusCode::NOT_FOUND,
            "no_device_key",
            "this device has no key here: prove with the password",
        ));
    }
    let challenge = crate::crypto::token()?;
    {
        let mut map = lock(&ctx.server.device_proofs.0);
        sweep(&ctx, &mut map);
        map.retain(|_, c| c.session != session);
        crate::limit::make_room(&mut map, crate::limit::PENDING, |c| c.made);
        map.insert(
            crate::crypto::hash(&challenge),
            Challenge {
                session,
                account: who.account.id.clone(),
                address: ctx.address(),
                made: Instant::now(),
            },
        );
    }
    Ok(ok(json!({
        "challenge": challenge,
        "expires": CHALLENGE_LIFE.as_secs(),
    })))
}

/// Whether `signature` (base64, 64 bytes) is `key`'s over [`SIGNED`] and
/// `challenge`.
fn holds(key: &[u8], challenge: &str, signature: &str) -> bool {
    use base64::Engine as _;
    use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
    let signature = signature.trim();
    let Ok(signature) = STANDARD
        .decode(signature)
        .or_else(|_| URL_SAFE_NO_PAD.decode(signature.trim_end_matches('=')))
    else {
        return false;
    };
    let mut signed = SIGNED.to_vec();
    signed.extend_from_slice(challenge.as_bytes());
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, key)
        .verify(&signed, &signature)
        .is_ok()
}

/// The device's answer to its challenge, checked as a password is: the
/// sign-in's keys of delay and the server's turn first, the challenge
/// consumed whatever the answer, and a refusal said and counted as a
/// refused sign-in.
pub(crate) async fn finish(
    ctx: &Ctx,
    who: &Who,
    challenge: &str,
    signature: &str,
) -> ApiResult<()> {
    let by_address = format!("in:{}", ctx.peer.key());
    let by_account = format!("in:{}", db::fold_email(&who.account.email));
    crate::api::limited(ctx, &[&by_address, &by_account])?;
    let turn = ctx.server.signins.turn();
    if !turn.is_zero() {
        tokio::time::sleep(turn).await;
    }
    let session = device_session(who)?;
    let taken = {
        let mut map = lock(&ctx.server.device_proofs.0);
        let taken = map.remove(&crate::crypto::hash(challenge));
        sweep(ctx, &mut map);
        taken
    };
    let fresh = taken.is_some_and(|c| c.made.elapsed() < CHALLENGE_LIFE && c.session == session);
    let key = if fresh {
        ctx.server.db.device_key(&session)?
    } else {
        None
    };
    if !key.is_some_and(|k| holds(&k, challenge, signature)) {
        ctx.server.limiter.failed(&by_address);
        ctx.server.limiter.failed(&by_account);
        crate::signin::refused(
            &ctx.server,
            &ctx.peer.key(),
            Some(&who.account.email),
            Some(&who.account),
        );
        ctx.audit("proved_device", None, None, false);
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "signin_failed",
            "the device's proof did not hold",
        ));
    }
    ctx.server.limiter.succeeded(&by_address);
    ctx.server.limiter.succeeded(&by_account);
    ctx.server
        .signins
        .succeeded(&ctx.peer.key(), Some(&who.account.email));
    Ok(())
}

/// The tests' way to move every challenge past its minute (no route
/// does this).
#[cfg(test)]
impl Challenges {
    pub(crate) fn age(&self, by: Duration) {
        for c in lock(&self.0).values_mut() {
            if let Some(earlier) = c.made.checked_sub(by) {
                c.made = earlier;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The signature is over the prefix and the challenge: the key's
    /// signature of the challenge alone, or of another challenge, holds
    /// nothing.
    #[test]
    fn a_signature_holds_only_over_the_prefix_and_its_challenge() {
        use base64::Engine as _;
        use ring::signature::KeyPair as _;
        let rng = ring::rand::SystemRandom::new();
        let pkcs8 = ring::signature::Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
        let pair = ring::signature::Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap();
        let public = pair.public_key().as_ref().to_vec();
        let b64 = |b: &[u8]| base64::engine::general_purpose::STANDARD.encode(b);
        let mut signed = SIGNED.to_vec();
        signed.extend_from_slice(b"um-desafio");
        let right = b64(pair.sign(&signed).as_ref());
        assert!(holds(&public, "um-desafio", &right));
        assert!(!holds(&public, "outro-desafio", &right));
        let bare = b64(pair.sign(b"um-desafio").as_ref());
        assert!(!holds(&public, "um-desafio", &bare), "no prefix");
        assert!(!holds(&public, "um-desafio", "não é base64"));
        assert!(!holds(&public[..31], "um-desafio", &right), "a short key");
    }
}
