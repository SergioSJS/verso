// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A linked device proves with its own key (ADR 0112 items 1 (b) and 2;
//! the guardrail of item 5): the key sent with the device's sign-in is
//! recorded with the session its approval makes; a fresh signature over a
//! challenge stamps the session as the password does and opens the same
//! sensitive routes; a replayed challenge, another device's signature, an
//! expired challenge and a session with no key are each refused, counted
//! as a refused sign-in; the key ends with the session.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{Ed25519KeyPair, KeyPair as _};
use serde_json::{Value, json};

use crate::proof_device::{CHALLENGE_LIFE, SIGNED};
use crate::tests::{Browser, Running, block_on, post, sign_in, start};
use crate::tests_prove::{prove_first, stale};

/// A device's key pair, as the app makes one.
fn key() -> Ed25519KeyPair {
    let rng = ring::rand::SystemRandom::new();
    let pkcs8 = Ed25519KeyPair::generate_pkcs8(&rng).unwrap();
    Ed25519KeyPair::from_pkcs8(pkcs8.as_ref()).unwrap()
}

fn public(k: &Ed25519KeyPair) -> String {
    STANDARD.encode(k.public_key().as_ref())
}

/// `k`'s signature of `challenge`, as the app sends it.
fn sign(k: &Ed25519KeyPair, challenge: &str) -> String {
    let mut signed = SIGNED.to_vec();
    signed.extend_from_slice(challenge.as_bytes());
    STANDARD.encode(k.sign(&signed).as_ref())
}

/// A request with a device's bearer.
async fn bearer(
    r: &Running,
    token: &str,
    method: reqwest::Method,
    path: &str,
    body: Value,
) -> (u16, Value) {
    let res = reqwest::Client::new()
        .request(method, r.url(path))
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .unwrap();
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}

/// The device flow from start to token, approved by `admin`'s browser,
/// with `key` sent at the start: the token, and what the start answered.
async fn linked(r: &Running, admin: &Browser, key: Option<String>) -> (String, Value) {
    let mut body = json!({ "device": "Verso · Mac" });
    if let Some(key) = key {
        body["key"] = json!(key);
    }
    let (status, started) = post(r, "/api/device/start", body, None).await;
    assert_eq!(status, 200, "{started}");
    let code = started["code"].as_str().unwrap().to_owned();
    let (status, approved) = post(
        r,
        "/api/device/approve",
        json!({ "code": code }),
        Some(admin),
    )
    .await;
    assert_eq!(status, 200, "{approved}");
    let (_, done) = post(
        r,
        "/api/device/poll",
        json!({ "code": code, "poll": started["poll"] }),
        None,
    )
    .await;
    (done["token"].as_str().unwrap().to_owned(), started)
}

async fn challenge(r: &Running, token: &str) -> (u16, Value) {
    bearer(
        r,
        token,
        reqwest::Method::POST,
        "/api/me/prove/device",
        json!({}),
    )
    .await
}

async fn answer(r: &Running, token: &str, challenge: &str, signature: &str) -> (u16, Value) {
    bearer(
        r,
        token,
        reqwest::Method::POST,
        "/api/me/prove",
        json!({ "challenge": challenge, "signature": signature }),
    )
    .await
}

fn admin_id(r: &Running) -> String {
    r.server
        .db
        .account_by_email("admin@casa.lan")
        .unwrap()
        .unwrap()
        .id
}

fn session_id(r: &Running, token: &str) -> String {
    r.server.db.session(token).unwrap().unwrap().id
}

/// The audit log's entries of `action`, newest first: whether each held.
fn audited(r: &Running, action: &str) -> Vec<bool> {
    r.server
        .db
        .audit_log(None, 500)
        .unwrap()
        .into_iter()
        .filter(|a| a.action == action)
        .map(|a| a.ok)
        .collect()
}

/// The key sent with the start is the session's; a start without one
/// makes a session with none; a key that is not 32 bytes is refused.
#[test]
fn the_key_sent_at_the_start_is_recorded_with_the_session() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let k = key();
        let (token, started) = linked(&r, &admin, Some(public(&k))).await;
        assert_eq!(started["key"], true, "{started}");
        let recorded = r.server.db.device_key(&session_id(&r, &token)).unwrap();
        assert_eq!(recorded.as_deref(), Some(k.public_key().as_ref()));
        let (plain, started) = linked(&r, &admin, None).await;
        assert_eq!(started["key"], false, "{started}");
        assert_eq!(
            r.server.db.device_key(&session_id(&r, &plain)).unwrap(),
            None
        );
        for wrong in ["", "AAAA", "não é base64", &STANDARD.encode([7_u8; 33])] {
            let (status, said) = post(
                &r,
                "/api/device/start",
                json!({ "device": "Verso", "key": wrong }),
                None,
            )
            .await;
            assert_eq!(
                (status, &said["error"]),
                (400, &json!("bad_request")),
                "{wrong:?}"
            );
        }
        // A key is the session's from its approval alone: no second one.
        let other = key();
        assert!(
            !r.server
                .db
                .keep_device_key(&token, other.public_key().as_ref())
                .unwrap()
        );
    });
}

/// The whole proof: the device's sensitive action answers `prove_first`;
/// a challenge, signed, stamps the session; the action goes through, and
/// the audit log says a proof by the device's key — never the challenge.
#[test]
fn a_fresh_device_signature_proves_and_opens_the_sensitive_routes() {
    use reqwest::Method;
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let folder = crate::tests::folder_id(&r, &admin).await;
        let k = key();
        let (token, _) = linked(&r, &admin, Some(public(&k))).await;
        stale(&r, &admin_id(&r));
        r.server
            .db
            .create_account(
                "leitora@casa.lan",
                "Leitora",
                "pt",
                Some("a senha da leitora"),
                false,
            )
            .unwrap();
        let shares = format!("/api/folders/{folder}/shares");
        let grant = json!({ "path": "", "email": "leitora@casa.lan", "role": "reader" });
        let said = bearer(&r, &token, Method::PUT, &shares, grant.clone()).await;
        assert_eq!(said, prove_first(), "unproved");
        let (status, c) = challenge(&r, &token).await;
        assert_eq!(status, 200, "{c}");
        assert_eq!(c["expires"], CHALLENGE_LIFE.as_secs());
        let ch = c["challenge"].as_str().unwrap().to_owned();
        let (status, proved) = answer(&r, &token, &ch, &sign(&k, &ch)).await;
        assert_eq!(status, 200, "{proved}");
        let (status, shared) = bearer(&r, &token, Method::PUT, &shares, grant).await;
        assert_eq!(status, 200, "{shared}");
        // The admin's routes too: ending another account's sessions.
        let other = r
            .server
            .db
            .create_account(
                "outra@casa.lan",
                "Outra",
                "pt",
                Some("a senha da outra"),
                false,
            )
            .unwrap();
        let (status, ended) = bearer(
            &r,
            &token,
            Method::DELETE,
            &format!("/api/admin/accounts/{}/sessions", other.id),
            json!({}),
        )
        .await;
        assert_eq!(status, 200, "{ended}");
        assert_eq!(audited(&r, "proved_device"), vec![true]);
        let log = serde_json::to_string(&r.server.db.audit_log(None, 500).unwrap()).unwrap();
        assert!(!log.contains(&ch), "the challenge is never in the log");
        // The browser's session of the same account keeps its own mark.
        let said =
            crate::tests_prove::send(&r, Method::DELETE, "/api/me/passkeys/nobody", None, &admin)
                .await;
        assert_eq!(said, prove_first());
    });
}

/// A challenge is used once: its second answer, the same signature, is
/// refused and counted as a refused sign-in.
#[test]
fn a_replayed_challenge_is_refused() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let k = key();
        let (token, _) = linked(&r, &admin, Some(public(&k))).await;
        let (_, c) = challenge(&r, &token).await;
        let ch = c["challenge"].as_str().unwrap().to_owned();
        let signature = sign(&k, &ch);
        assert_eq!(answer(&r, &token, &ch, &signature).await.0, 200);
        stale(&r, &admin_id(&r));
        let (status, said) = answer(&r, &token, &ch, &signature).await;
        assert_eq!(
            (status, &said["error"]),
            (403, &json!("signin_failed")),
            "{said}"
        );
        assert_eq!(audited(&r, "proved_device"), vec![false, true]);
        // Still unproved.
        let other = r
            .server
            .db
            .create_account(
                "outra@casa.lan",
                "Outra",
                "pt",
                Some("a senha da outra"),
                false,
            )
            .unwrap();
        let said = bearer(
            &r,
            &token,
            reqwest::Method::DELETE,
            &format!("/api/admin/accounts/{}/sessions", other.id),
            json!({}),
        )
        .await;
        assert_eq!(said, prove_first());
    });
}

/// Another device's key — signing this device's challenge — proves
/// nothing; nor does a challenge handed to another session, answered with
/// the right key of the session it was handed to.
#[test]
fn another_devices_signature_or_challenge_is_refused() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let (k1, k2) = (key(), key());
        let (one, _) = linked(&r, &admin, Some(public(&k1))).await;
        let (two, _) = linked(&r, &admin, Some(public(&k2))).await;
        let (_, c) = challenge(&r, &one).await;
        let ch = c["challenge"].as_str().unwrap().to_owned();
        let (status, said) = answer(&r, &one, &ch, &sign(&k2, &ch)).await;
        assert_eq!(
            (status, &said["error"]),
            (403, &json!("signin_failed")),
            "{said}"
        );
        // The first device's challenge, presented by the second with its
        // own key: not its challenge.
        let (_, c) = challenge(&r, &one).await;
        let ch = c["challenge"].as_str().unwrap().to_owned();
        let (status, said) = answer(&r, &two, &ch, &sign(&k2, &ch)).await;
        assert_eq!(
            (status, &said["error"]),
            (403, &json!("signin_failed")),
            "{said}"
        );
        assert_eq!(audited(&r, "proved_device"), vec![false, false]);
    });
}

/// Past its minute a challenge proves nothing, even rightly signed; a
/// challenge left to expire is said in the audit log.
#[test]
fn an_expired_challenge_is_refused_and_said() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let k = key();
        let (token, _) = linked(&r, &admin, Some(public(&k))).await;
        let (_, c) = challenge(&r, &token).await;
        let late = c["challenge"].as_str().unwrap().to_owned();
        r.server.device_proofs.age(CHALLENGE_LIFE);
        let (status, said) = answer(&r, &token, &late, &sign(&k, &late)).await;
        assert_eq!(
            (status, &said["error"]),
            (403, &json!("signin_failed")),
            "{said}"
        );
        // One handed out and never answered: said when the next is asked.
        let (_, c) = challenge(&r, &token).await;
        assert!(c["challenge"].is_string());
        r.server.device_proofs.age(CHALLENGE_LIFE);
        let (status, _) = challenge(&r, &token).await;
        assert_eq!(status, 200);
        assert_eq!(audited(&r, "device_proof_expired"), vec![false]);
    });
}

/// A session with no key — linked before this existed, or by an app that
/// made none — is told so, and still proves with the password; a browser
/// asks for no device challenge.
#[test]
fn without_a_key_the_password_stays() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let (token, _) = linked(&r, &admin, None).await;
        let (status, said) = challenge(&r, &token).await;
        assert_eq!(
            (status, &said["error"]),
            (404, &json!("no_device_key")),
            "{said}"
        );
        let (status, _) = bearer(
            &r,
            &token,
            reqwest::Method::POST,
            "/api/me/prove",
            json!({ "password": "senha muito longa" }),
        )
        .await;
        assert_eq!(status, 200);
        let (status, said) = post(&r, "/api/me/prove/device", json!({}), Some(&admin)).await;
        assert_eq!(status, 403, "{said}");
        // A signature with no challenge asked: refused, counted.
        let (status, said) = answer(&r, &token, "nenhum", "AAAA").await;
        assert_eq!(
            (status, &said["error"]),
            (403, &json!("signin_failed")),
            "{said}"
        );
    });
}

/// The key ends with the session (ADR 0112 item 2): the person ends the
/// device's session, and its key is gone with it; its token proves nothing.
#[test]
fn the_key_is_gone_with_the_session() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let k = key();
        let (token, _) = linked(&r, &admin, Some(public(&k))).await;
        let id = session_id(&r, &token);
        let (_, c) = challenge(&r, &token).await;
        let ch = c["challenge"].as_str().unwrap().to_owned();
        assert!(r.server.db.end_session(&admin_id(&r), &id).unwrap());
        assert_eq!(r.server.db.device_key(&id).unwrap(), None);
        // An ended session's token is no one's: refused before anything.
        let (status, said) = answer(&r, &token, &ch, &sign(&k, &ch)).await;
        assert!(matches!(status, 401 | 403), "{status} {said}");
        let (status, said) = challenge(&r, &token).await;
        assert!(matches!(status, 401 | 403), "{status} {said}");
    });
}
