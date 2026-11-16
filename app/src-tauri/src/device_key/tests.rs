// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The proof by this device's key against a real `verso serve` on this
//! machine (ADR 0112): the system's check stood in for, the keychain held
//! in memory — the tests never touch the real ones.

use super::*;
use crate::secrets::Memory;
use crate::tests_sync::{Running, serve};

/// A system check that answers as told.
struct Check(Option<&'static str>, fn() -> Result<(), Unconfirmed>);

impl Presence for Check {
    fn system(&self) -> Option<&'static str> {
        self.0
    }
    fn confirm(&self, _reason: &str) -> Result<(), Unconfirmed> {
        (self.1)()
    }
}

const YES: Check = Check(Some("mac"), || Ok(()));
const CANCELLED: Check = Check(Some("mac"), || Err(Unconfirmed::Cancelled));
const NONE: Check = Check(None, || Err(Unconfirmed::Failed("none".into())));

fn server(r: &Running) -> std::sync::Arc<verso_server::state::Server> {
    r.server.upgrade().unwrap()
}

/// Ana's device: her session's token, with `made`'s key recorded on the
/// server and kept here.
fn linked(r: &Running, secrets: &Memory, made: &Made) -> ServerLogin {
    let public = STANDARD.decode(&made.public).unwrap();
    assert!(server(r).db.keep_device_key(&r.owner, &public).unwrap());
    keep(secrets, &r.url, made).unwrap();
    ServerLogin {
        url: r.url.clone(),
        token: r.owner.clone(),
        email: "ana@casa.lan".into(),
        name: "Ana".into(),
    }
}

/// A sensitive route of the admin, with Ana's device's token: 403
/// `prove_first` until the device proves.
fn sensitive(r: &Running) -> u16 {
    let bia = server(r)
        .db
        .account_by_email("bia@casa.lan")
        .unwrap()
        .unwrap()
        .id;
    remote::http()
        .unwrap()
        .delete(format!("{}/api/admin/accounts/{bia}/sessions", r.url))
        .bearer_auth(&r.owner)
        .send()
        .unwrap()
        .status()
        .as_u16()
}

#[test]
fn the_system_check_and_the_key_prove_and_open_a_sensitive_route() {
    let r = serve(&[]);
    let secrets = Memory::default();
    let login = linked(&r, &secrets, &make().unwrap());
    assert_eq!(sensitive(&r), 403, "unproved");
    assert_eq!(way(&secrets, &YES, &r.url).way, "device");
    assert_eq!(way(&secrets, &YES, &r.url).system, "mac");
    let done = prove(&login, &secrets, &YES, "confirmar").unwrap();
    assert_eq!(done.outcome, "proved");
    assert_eq!(sensitive(&r), 200, "proved by the device's key");
}

#[test]
fn a_cancelled_check_sends_nothing_and_leaves_the_password() {
    let r = serve(&[]);
    let secrets = Memory::default();
    let login = linked(&r, &secrets, &make().unwrap());
    let done = prove(&login, &secrets, &CANCELLED, "confirmar").unwrap();
    assert_eq!(done.outcome, "cancelled");
    assert_eq!(sensitive(&r), 403);
    // The key stays: the next time, the person may confirm.
    assert_eq!(way(&secrets, &YES, &r.url).way, "device");
}

/// A key the server does not have for this session — a device linked
/// before this existed, whose keychain holds a key of an older sign-in —
/// is forgotten here, and the password stays.
#[test]
fn a_key_the_server_does_not_know_is_forgotten() {
    let r = serve(&[]);
    let secrets = Memory::default();
    keep(&secrets, &r.url, &make().unwrap()).unwrap();
    let login = ServerLogin {
        url: r.url.clone(),
        token: r.owner.clone(),
        email: "ana@casa.lan".into(),
        name: "Ana".into(),
    };
    let done = prove(&login, &secrets, &YES, "confirmar").unwrap();
    assert_eq!(done.outcome, "no_key");
    assert!(secrets.accounts().is_empty(), "{:?}", secrets.accounts());
    assert_eq!(way(&secrets, &YES, &r.url).way, "password");
    assert_eq!(sensitive(&r), 403);
}

/// The keychain's key is not the one the server recorded: the server
/// refuses its signature, and the device is not proved.
#[test]
fn another_key_is_refused() {
    let r = serve(&[]);
    let secrets = Memory::default();
    let login = linked(&r, &secrets, &make().unwrap());
    keep(&secrets, &r.url, &make().unwrap()).unwrap();
    let done = prove(&login, &secrets, &YES, "confirmar").unwrap();
    assert_eq!(done.outcome, "refused");
    assert_eq!(sensitive(&r), 403);
}

/// No system check (Linux, a phone) or no keychain: no key is made at the
/// sign-in, and the way is the password.
#[test]
fn without_a_check_or_a_keychain_no_key_is_made() {
    assert!(for_sign_in(&Memory::default(), &NONE).is_none());
    assert!(for_sign_in(&Memory::without_keyring(), &YES).is_none());
    let made = for_sign_in(&Memory::default(), &YES).unwrap();
    assert_eq!(STANDARD.decode(&made.public).unwrap().len(), 32);
    let secrets = Memory::default();
    keep(&secrets, "https://casa.lan", &made).unwrap();
    assert_eq!(way(&secrets, &NONE, "https://casa.lan").way, "password");
    // The app's own check, in the tests, is none: they never reach the
    // real Touch ID or Windows Hello.
    assert_eq!(Os.system(), None);
    // One key per server: another server's way is the password.
    assert_eq!(way(&secrets, &YES, "https://outra.lan").way, "password");
    forget(&secrets, "https://casa.lan");
    assert!(secrets.accounts().is_empty());
}

/// The device's signature is over the server's own prefix.
#[test]
fn the_signed_text_is_the_servers() {
    let made = make().unwrap();
    let pair = Ed25519KeyPair::from_pkcs8(&made.pkcs8).unwrap();
    let signed = STANDARD.decode(signature(&pair, "desafio")).unwrap();
    let mut text = verso_server::proof_device::SIGNED.to_vec();
    text.extend_from_slice(b"desafio");
    let public = STANDARD.decode(&made.public).unwrap();
    ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, &public)
        .verify(&text, &signed)
        .unwrap();
}
