// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The person's settings with the account (ADR 0073 item 5) written by
//! several browsers (Atlas bug hunt 2026-12-03): each write names the
//! revision it was made over, and one made over a revision that is no
//! longer the account's is refused with the account's settings, so a
//! browser holding its start-up copy never undoes what another changed
//! since (an embed origin revoked on the phone, approved again by the
//! laptop's next change of language).

use serde_json::{Value, json};

use crate::tests::{block_on, get, put, sign_in, start};

#[test]
fn a_write_over_a_stale_revision_is_refused_with_the_accounts_settings() {
    block_on(async {
        let r = start().await;
        let phone = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let laptop = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        // Nothing kept yet: the revision of nothing.
        let (_, first) = get(&r, "/api/me/settings", Some(&laptop)).await;
        assert_eq!(first["settings"], Value::Null, "{first}");
        let none = first["revision"].clone();
        assert!(none.is_string(), "{first}");
        // The phone revokes an origin, over the revision it read.
        let (status, wrote) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": "{\"origins\":[],\"lang\":\"pt\"}", "base": none }),
            &phone,
        )
        .await;
        assert_eq!(status, 200, "{wrote}");
        let after_phone = wrote["revision"].clone();
        assert!(after_phone.is_string() && after_phone != none, "{wrote}");
        // The laptop, still on its start-up copy, changes the language:
        // refused, and told what the account holds now.
        let (status, refused) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": "{\"origins\":[\"https://zq.example\"],\"lang\":\"en\"}", "base": none }),
            &laptop,
        )
        .await;
        assert_eq!(status, 409, "{refused}");
        let (_, now) = get(&r, "/api/me/settings", Some(&laptop)).await;
        assert_eq!(now["settings"], "{\"origins\":[],\"lang\":\"pt\"}", "{now}");
        assert_eq!(now["revision"], after_phone, "{now}");
        // Over the account's revision: written.
        let (status, wrote) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": "{\"origins\":[],\"lang\":\"en\"}", "base": after_phone }),
            &laptop,
        )
        .await;
        assert_eq!(status, 200, "{wrote}");
        let (_, now) = get(&r, "/api/me/settings", Some(&phone)).await;
        assert_eq!(now["settings"], "{\"origins\":[],\"lang\":\"en\"}", "{now}");
        assert_eq!(now["revision"], wrote["revision"], "{now}");
    });
}

/// Review 2026-12-06: the phone revokes an embed origin; the laptop, never
/// reloaded, approves another — over its stale revision, or naming none at
/// all (a page from before revisions, kept in the browser's cache). Both
/// are refused: the account keeps the revocation, and the page reads the
/// account's settings again before it writes.
#[test]
fn a_stale_approval_never_brings_back_a_revoked_origin() {
    block_on(async {
        let r = start().await;
        let phone = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let laptop = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let both = "{\"embedOrigins\":[\"http://a.lan\",\"http://b.lan\"]}";
        let (_, first) = get(&r, "/api/me/settings", Some(&phone)).await;
        let (status, wrote) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": both, "base": first["revision"] }),
            &phone,
        )
        .await;
        assert_eq!(status, 200, "{wrote}");
        let read = wrote["revision"].clone();
        // The phone revokes a.lan.
        let revoked = "{\"embedOrigins\":[\"http://b.lan\"]}";
        let (status, wrote) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": revoked, "base": read }),
            &phone,
        )
        .await;
        assert_eq!(status, 200, "{wrote}");
        // The laptop approves c.lan over its start-up copy.
        let stale = "{\"embedOrigins\":[\"http://a.lan\",\"http://b.lan\",\"http://c.lan\"]}";
        let (status, refused) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": stale, "base": read }),
            &laptop,
        )
        .await;
        assert_eq!(status, 409, "{refused}");
        assert_eq!(refused["error"], "stale", "{refused}");
        // A page that names no revision at all.
        let (status, refused) = put(
            &r,
            "/api/me/settings",
            json!({ "settings": stale }),
            &laptop,
        )
        .await;
        assert_eq!(status, 409, "{refused}");
        assert_eq!(refused["error"], "stale", "{refused}");
        let (_, now) = get(&r, "/api/me/settings", Some(&laptop)).await;
        assert_eq!(
            now["settings"], revoked,
            "the revoked origin came back: {now}"
        );
    });
}
