// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Solo play's sight through the host (ADR 0121 item 10, no server): the
//! commands as the window calls them, through the app's own capability, on
//! a folder of this computer — what was explored kept outside the folder,
//! across a new app on the same configuration — and refused on a window
//! on a server's folder.

use serde_json::{Value, json};
use tauri::test::{MockRuntime, mock_builder};

use super::tests::{call, note};
use super::*;

/// The app on the configuration directory `config`, the folder `initial`
/// opened by its main window.
fn app_on(
    config: &Path,
    initial: &Path,
) -> (tauri::App<MockRuntime>, tauri::WebviewWindow<MockRuntime>) {
    let app = mock_builder()
        .plugin(navigation_guard())
        .manage(App {
            service: Service::new(Some(config.to_path_buf())),
            ..App::new(Some(initial.to_path_buf()))
        })
        .invoke_handler(commands_for!(MockRuntime).invoke_handler())
        .build(context())
        .unwrap();
    hear(app.handle());
    let main = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    assert!(
        call(&main, "open_initial", json!({})).unwrap()["info"].is_object(),
        "the folder opened"
    );
    (app, main)
}

/// A scene of 2,048 × 1,536 with vision: room A (x < 1,024) behind a wall
/// with a shut door from room B; Ana (no public name: the party) where
/// told, a goblin in room B.
fn elements(ana: (f64, f64)) -> String {
    let segs = json!([
        { "id": "ab1", "line": [1024, 0, 1024, 320] },
        { "id": "ab2", "line": [1024, 448, 1024, 1536] },
        { "id": "dab", "line": [1024, 320, 1024, 448], "door": {} },
    ]);
    let node = json!({ "id": "cena", "type": "group", "x": 0, "y": 0, "width": 2048, "height": 1536,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 64, "distance": 1.5 },
            "walls": { "version": 1, "segments": segs }, "vision": {} } } });
    let token = |id: &str, note: &str, x: f64, y: f64, tok: Value| {
        let n = json!({ "id": id, "type": "file", "file": note, "x": x, "y": y,
            "width": 64, "height": 64, "verso": { "token": tok } });
        json!({ "id": id, "type": "rectangle", "x": x, "y": y, "width": 64, "height": 64,
            "customData": { "canvas": n } })
    };
    json!([
        { "id": "cena", "type": "frame", "x": 0, "y": 0, "width": 2048, "height": 1536,
          "customData": { "canvas": node } },
        token("t-ana", "Ana.md", ana.0, ana.1, json!({ "size": 1 })),
        token("t-gob", "Goblin.md", 1536.0, 320.0, json!({ "size": 1, "name": "Goblin" })),
    ])
    .to_string()
}

/// How many squares an answer covers (its bits read as a served fog).
fn covered(answer: &Value) -> usize {
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 2048.0, 1536.0]).unwrap();
    let served = json!({ "v": 1, "step": answer["step"], "cols": answer["cols"],
        "rows": answer["rows"], "bits": answer["covered"] });
    verso_core::board_fog::start_of(Some(&served), &ra).count()
}

/// The folder's files, by their path in it, with their bytes.
fn files_of(dir: &Path) -> Vec<(String, Vec<u8>)> {
    let mut root = verso_fs::Root::open(dir, Vec::new()).unwrap();
    let entries = root.walk().entries;
    entries
        .into_iter()
        .map(|e| {
            let h = root.handle(&e.relative).unwrap();
            let bytes = root.read(h).map(|r| r.0).unwrap_or_default();
            (e.relative.to_string_lossy().into_owned(), bytes)
        })
        .collect()
}

const BOARD: &str = "{\"nodes\":[],\"edges\":[]}\n";

#[test]
fn solo_sight_explores_keeps_it_outside_the_folder_and_clears_it() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _board = note(vault.path(), "Cena.canvas", BOARD);
    let _ana = note(vault.path(), "Ana.md", "# Ana\n");
    let before = files_of(vault.path());
    let ask =
        |w: &tauri::WebviewWindow<MockRuntime>, at: (f64, f64), token: Value, explore: bool| {
            call(
                w,
                "board_solo_sight",
                json!({ "path": "Cena.canvas", "scene": "cena", "elements": elements(at),
                "token": token, "explore": explore }),
            )
        };
    let all = 256 * 192;
    {
        let (_app, main) = app_on(config.path(), vault.path());
        // Ana in room A: room A shown, room B covered, the goblin not seen.
        let one = ask(&main, (192.0, 192.0), Value::Null, true).unwrap();
        assert_eq!(
            (one["cols"].as_u64(), one["rows"].as_u64()),
            (Some(256), Some(192))
        );
        assert_eq!(one["seen"], json!(["t-ana"]), "{one}");
        let a = covered(&one);
        assert!(a > all / 3 && a < all, "{a} of {all}");
        // She walks through to room B: room A stays shown, room B too now.
        let two = ask(&main, (1536.0, 800.0), Value::Null, true).unwrap();
        let b = covered(&two);
        assert!(b < a / 4, "explored grew: {b} covered after {a}");
        assert_eq!(two["seen"], json!(["t-ana", "t-gob"]), "{two}");
        // The outline and a token's view write nothing.
        let outline = ask(&main, (192.0, 192.0), Value::Null, false).unwrap();
        assert_eq!(covered(&outline), b, "explored as kept");
        let gob = ask(&main, (192.0, 192.0), json!("t-gob"), false).unwrap();
        assert!(covered(&gob) > b, "the goblin has no memory of the party's");
        // A path that is no board, or outside the folder, is refused.
        let e = call(
            &main,
            "board_solo_sight",
            json!({ "path": "Ana.md", "scene": "cena", "elements": elements((0.0, 0.0)),
                "token": null, "explore": true }),
        )
        .unwrap_err();
        assert_eq!(e["kind"], "not_canvas", "{e}");
        let e = call(
            &main,
            "board_solo_sight",
            json!({ "path": "../x.canvas", "scene": "cena", "elements": elements((0.0, 0.0)),
                "token": null, "explore": true }),
        )
        .unwrap_err();
        assert_eq!(e["kind"], "refused", "{e}");
        // Elements past the bound, refused before anything is read.
        let big = format!("[\"{}\"]", "x".repeat(4 * 1024 * 1024));
        let e = call(
            &main,
            "board_solo_sight",
            json!({ "path": "Cena.canvas", "scene": "cena", "elements": big,
                "token": null, "explore": true }),
        )
        .unwrap_err();
        assert_eq!(e["kind"], "refused", "{e}");
    }
    // Kept beside the folder's index, in the configuration directory.
    let kept: Vec<String> = files_of(config.path())
        .into_iter()
        .map(|(p, _)| p)
        .filter(|p| p.ends_with(".play"))
        .collect();
    assert_eq!(kept.len(), 1, "{kept:?}");
    // A new app on the same configuration: the memory is there.
    let (_app, main) = app_on(config.path(), vault.path());
    let again = ask(&main, (192.0, 192.0), Value::Null, false).unwrap();
    let b = covered(&again);
    assert!(b < all / 8, "kept across a restart: {b} covered");
    // Nothing new in the folder; the board and the note as they were.
    assert_eq!(files_of(vault.path()), before);
    // Forget: what was explored goes; reset after it finds nothing more.
    let forget = json!({ "path": "Cena.canvas", "scene": "cena", "clear": { "kind": "forget" } });
    assert_eq!(call(&main, "board_solo_clear", forget).unwrap(), json!(1));
    let fresh = ask(&main, (192.0, 192.0), Value::Null, false).unwrap();
    assert!(covered(&fresh) > all / 3);
    let ghost = json!({ "path": "Cena.canvas", "scene": "cena",
        "clear": { "kind": "ghost", "token": "t-zq" } });
    assert_eq!(call(&main, "board_solo_clear", ghost).unwrap(), json!(0));
    ask(&main, (1536.0, 800.0), Value::Null, true).unwrap();
    let reset = json!({ "path": "Cena.canvas", "scene": "cena", "clear": { "kind": "reset" } });
    assert_eq!(
        call(&main, "board_solo_clear", reset.clone()).unwrap(),
        json!(1)
    );
    assert_eq!(call(&main, "board_solo_clear", reset).unwrap(), json!(0));
    let after = ask(&main, (192.0, 192.0), Value::Null, false).unwrap();
    assert_eq!(covered(&after), covered(&fresh), "reset: nothing explored");
    assert_eq!(files_of(vault.path()), before);
}

#[test]
fn solo_sight_is_refused_on_a_window_on_a_servers_folder() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _board = note(vault.path(), "Cena.canvas", BOARD);
    let (app, main) = app_on(config.path(), vault.path());
    // The window shows a server's folder now.
    let login = super::tests_remote::a_server_that(true);
    let (remote, _heard, _) =
        tauri::async_runtime::block_on(remote::dial_hello(&login, "f".into())).unwrap();
    lock(&app.state::<App>().remotes).insert("main".to_owned(), remote);
    for (cmd, args) in [
        (
            "board_solo_sight",
            json!({ "path": "Cena.canvas", "scene": "cena", "elements": elements((0.0, 0.0)),
                "token": null, "explore": true }),
        ),
        (
            "board_solo_clear",
            json!({ "path": "Cena.canvas", "scene": "cena", "clear": { "kind": "reset" } }),
        ),
        (
            "board_solo_route",
            json!({ "elements": elements((0.0, 0.0)), "token": "ana", "x": 40.0, "y": 0.0 }),
        ),
    ] {
        let e = call(&main, cmd, args).unwrap_err();
        assert_eq!(e["kind"], "refused", "{cmd}: {e}");
        assert_eq!(
            e["message"], "a table's sight is the server's",
            "{cmd}: {e}"
        );
    }
    // Neither goes to a server, nor over a synced folder's link.
    for cmd in ["board_solo_sight", "board_solo_clear", "board_solo_route"] {
        assert!(!remote::forwards(cmd), "{cmd}");
        assert!(!sync_commands::over_the_link(cmd), "{cmd}");
    }
}
