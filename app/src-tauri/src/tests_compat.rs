// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! This app and a server of another release (ADR 0073 item 2, ADR 0079
//! item 5; `compat.rs`): what is refused, what is said of a command an
//! older server lacks, and what is never sent to one.

use serde_json::json;

use super::tests_sync::{changed, device, kept, on, read, serve, write};

/// A server of another release (ADR 0073 item 2, revised 2026-11-02; the
/// Mac's beta stopped syncing with VM 107 on 2026-11-02 over a hash): the
/// contract's hash never refuses; its version does, only when the two are
/// more than one apart, and the refusal names the version, build and
/// contract version of each side. A release before 0.8.5 says no version
/// and speaks 0, the one before the first.
#[test]
fn only_a_contract_two_versions_apart_is_refused() {
    use verso_contract::compat::VERSION;
    let other_hash =
        json!({ "version": "0.8.4-beta.1", "commit": "160f328", "contract": "890c5268614da763" });
    assert!(crate::compat::contract_refused(&other_hash).is_none());
    let same =
        json!({ "version": "9.0.0", "contract": "0123456789abcdef", "contractVersion": VERSION });
    assert!(crate::compat::contract_refused(&same).is_none());
    let next = json!({ "version": "9.0.0", "contractVersion": VERSION + 1 });
    assert!(crate::compat::contract_refused(&next).is_none());
    let far = json!({ "version": "9.0.0", "commit": "abc1234", "contractVersion": VERSION + 2 });
    assert_eq!(
        crate::compat::contract_refused(&far).unwrap().message,
        format!(
            "the server runs Verso 9.0.0 (build abc1234, contract {}), this app {} (build {}, contract {VERSION}): update the one that is behind",
            VERSION + 2,
            env!("CARGO_PKG_VERSION"),
            env!("VERSO_COMMIT"),
        )
    );
}

/// A command a server of an older release does not know yet is said as
/// that, not as "no such command"; any other error is left as it came.
#[test]
fn a_command_the_older_server_lacks_says_update_the_server() {
    let said = crate::compat::older_server(
        json!({ "kind": "refused", "message": "no such command: table_wipe" }),
        "0.8.4-beta.1",
    );
    assert_eq!(said["kind"], "refused");
    assert_eq!(
        said["message"],
        "the server runs Verso 0.8.4-beta.1, which does not do this yet: update the server"
    );
    let other = json!({ "kind": "not_found", "message": "no such file" });
    assert_eq!(crate::compat::older_server(other.clone(), "0.8.4"), other);
    // A family of commands the older server has never heard of; from one of
    // this release, or a later one, it is a command no server has.
    let family = json!({ "kind": "refused", "message": "not on a server" });
    let said = crate::compat::older_server(family.clone(), "0.9.0-beta.1");
    assert_eq!(
        said["message"],
        "the server runs Verso 0.9.0-beta.1, which does not do this yet: update the server"
    );
    for same in [env!("CARGO_PKG_VERSION"), "99.0.0", "?"] {
        assert_eq!(crate::compat::older_server(family.clone(), same), family);
    }
}

/// A board as the window writes one: a fogged scene over a map.
const SCENE: &str = r#"{"nodes":[{"id":"s","type":"group","x":0,"y":0,"width":800,"height":600,"label":"Cripta","verso":{"scene":{"version":1,"fogged":true}}}],"edges":[]}"#;
const PLAIN: &str = r#"{"nodes":[{"id":"a","type":"text","x":0,"y":0,"width":200,"height":80,"text":"oi"}],"edges":[]}"#;

/// A server of 0.9.0-beta.4 or before keeps a board's scene and serves it
/// whole to the players: the fogged map, the walls, the tokens' numbers
/// (the upgrade test of 2026-12-24). The app sends it none — by the sync,
/// whatever the size of the file, by a live edit, by a write — says which
/// server and why, and sends it once the server is updated.
#[test]
fn a_scene_never_goes_to_a_server_that_would_show_it_whole() {
    let r = serve(&[]);
    r.server.upgrade().unwrap().speak_of_scenes(false);
    let a = device(&r, &r.owner, &[]);
    write(&a, "Mapa.canvas", PLAIN.as_bytes());
    let mut la = kept(&a);
    on(&a, &mut la);
    let b = device(&r, &r.owner, &[]);
    let mut lb = kept(&b);
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas").as_deref(), Some(PLAIN.as_bytes()));

    // The scene made here, and one whose key falls across two pieces of a
    // larger file: both stay, listed with their reason; the rest goes on.
    write(&a, "Mapa.canvas", SCENE.as_bytes());
    let at = SCENE.find("\"scene\"").unwrap() + 3;
    let mut far = vec![b' '; (1 << 20) - at];
    far.extend_from_slice(SCENE.as_bytes());
    write(&a, "Longe.canvas", &far);
    write(&a, "Nota.md", b"# Nota\n");
    changed(&a, &[]);
    on(&a, &mut la);
    let status = a.s.status();
    let held: Vec<(&str, &str)> = status
        .refused
        .iter()
        .map(|f| (f.path.as_str(), f.reason.as_str()))
        .collect();
    assert_eq!(
        held,
        [
            ("Longe.canvas", "scene_old_server"),
            ("Mapa.canvas", "scene_old_server")
        ]
    );
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas").as_deref(), Some(PLAIN.as_bytes()));
    assert_eq!(read(&b, "Longe.canvas"), None);
    assert_eq!(read(&b, "Nota.md").as_deref(), Some(b"# Nota\n".as_slice()));
    // Nothing of it lost here.
    assert_eq!(read(&a, "Mapa.canvas").as_deref(), Some(SCENE.as_bytes()));

    // What a window on the server's folder sends.
    let socket = std::sync::Arc::clone(la.socket.as_ref().unwrap());
    let call =
        |cmd: &str, args: serde_json::Value| tauri::async_runtime::block_on(socket.call(cmd, args));
    use base64::Engine as _;
    let b64 = base64::engine::general_purpose::STANDARD.encode(SCENE);
    for (cmd, args) in [
        (
            "write_board",
            json!({ "path": "Mapa.canvas", "canvas": SCENE, "revision": "x" }),
        ),
        (
            "collab_update",
            json!({ "path": "Mapa.canvas", "update": b64 }),
        ),
        (
            "create_file",
            json!({ "path": "Outro.canvas", "base64": b64 }),
        ),
    ] {
        let said = call(cmd, args).unwrap_err();
        assert_eq!(said["kind"], "refused", "{cmd}: {said}");
        assert_eq!(
            said["message"],
            format!(
                "the server runs Verso {}, which would show its players what a scene hides: update the server",
                env!("CARGO_PKG_VERSION")
            ),
            "{cmd}"
        );
    }

    // The tab of the board that waits: on this computer, not in the room.
    let joined = tauri::async_runtime::block_on(super::sync::live::command(
        &a.ctx,
        &a.s,
        "w",
        "collab_join",
        json!({ "path": "Mapa.canvas" }),
    ));
    assert_eq!(joined.unwrap_err()["kind"], "unavailable");

    // The server updated: what waited goes on its own, on the next link.
    r.server.upgrade().unwrap().speak_of_scenes(true);
    let mut la = kept(&a);
    on(&a, &mut la);
    assert!(
        a.s.status().refused.is_empty(),
        "{:?}",
        a.s.status().refused
    );
    let mut lb = kept(&b);
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas").as_deref(), Some(SCENE.as_bytes()));
    assert_eq!(read(&b, "Longe.canvas").as_deref(), Some(far.as_slice()));
}

/// A file of another kind that holds a scene is on the server already, and
/// a new name makes a board of it there: that waits for the update as well.
#[test]
fn a_file_with_a_scene_renamed_a_board_waits_for_the_server_too() {
    let r = serve(&[]);
    r.server.upgrade().unwrap().speak_of_scenes(false);
    let a = device(&r, &r.owner, &[]);
    write(&a, "Mapa.txt", SCENE.as_bytes());
    let mut la = kept(&a);
    on(&a, &mut la);
    a.ctx
        .service
        .with_key(&a.key, |ws| {
            Ok(ws.rename_entry("Mapa.txt", "Mapa.canvas").map(|_| ())?)
        })
        .unwrap();
    changed(&a, &["Mapa.txt", "Mapa.canvas"]);
    on(&a, &mut la);
    let b = device(&r, &r.owner, &[]);
    let mut lb = kept(&b);
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas"), None);
    let status = a.s.status();
    assert!(
        status
            .refused
            .iter()
            .any(|f| f.reason == "scene_old_server"),
        "{:?}",
        status.refused
    );
    assert_eq!(read(&a, "Mapa.canvas").as_deref(), Some(SCENE.as_bytes()));

    r.server.upgrade().unwrap().speak_of_scenes(true);
    let mut la = kept(&a);
    on(&a, &mut la);
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas").as_deref(), Some(SCENE.as_bytes()));
    assert_eq!(read(&b, "Mapa.txt"), None);
}

/// The same server, of this release: the scene crosses.
#[test]
fn a_scene_goes_to_a_server_that_cuts_it() {
    let r = serve(&[]);
    let a = device(&r, &r.owner, &[]);
    write(&a, "Mapa.canvas", SCENE.as_bytes());
    let mut la = kept(&a);
    on(&a, &mut la);
    assert!(
        a.s.status().refused.is_empty(),
        "{:?}",
        a.s.status().refused
    );
    let b = device(&r, &r.owner, &[]);
    let mut lb = kept(&b);
    on(&b, &mut lb);
    assert_eq!(read(&b, "Mapa.canvas").as_deref(), Some(SCENE.as_bytes()));
}
