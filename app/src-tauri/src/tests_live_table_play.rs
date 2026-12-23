// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The play commands of a table (`table_play.rs`: doors, pauses, the fog,
//! token vision, initiative …) reach the server from the desktop app, in
//! the maintainer's own setup (2026-11-18): the game master's folder is a
//! folder of this computer synced with a UniVerso server where the table
//! runs — its window's commands go over the sync's link — or a window on a
//! server's folder, whose commands go to the server as they are
//! (`remote::forwards`). None is ever answered by this computer's handler,
//! whose answer is that a table is a server's: every one is forwarded on
//! both paths, allowed by the window's capability and build.rs, and, as the
//! owner of a table made with `campaign_make`, on a board with a scene with
//! vision and a token, answered by the server (done, or its own refusal).

use serde_json::{Value, json};

use super::sync::Link;
use super::sync::live;
use super::tests::{app, call};
use super::tests_live_table::browser;
use super::tests_sync::{Device, Running, device, kept, on, serve};

const WINDOW: &str = "w";
const BOARD: &str = "Cripta.canvas";
/// This computer's answer to a table's command.
const HOSTS: &str = "a table is a server's; a folder of this computer alone has none";

fn cmd(d: &Device, cmd: &str, args: Value) -> Result<Value, Value> {
    tauri::async_runtime::block_on(live::command(&d.ctx, &d.s, WINDOW, cmd, args))
}

/// The commands `table_play.rs` registers in lib.rs, read from it.
fn registered() -> Vec<String> {
    let lib = include_str!("lib.rs");
    let mut out: Vec<String> = lib
        .split("table_play::")
        .skip(1)
        .filter_map(|s| {
            let name: String = s
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect();
            name.starts_with("table_").then_some(name)
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// Arguments each command takes, as the window's bindings send them.
fn args_of(cmd: &str) -> Value {
    let base = json!({ "table": null, "board": BOARD, "scene": "s" });
    let with = |extra: Value| {
        let mut v = base.clone();
        for (k, x) in extra.as_object().unwrap() {
            v[k] = x.clone();
        }
        v
    };
    match cmd {
        "table_dashboard" | "table_session_close" | "table_initiative" => json!({ "table": null }),
        "table_next_set" => json!({ "table": null, "text": "" }),
        "table_session_open" | "table_show" => json!({ "table": null, "path": "Ana.md" }),
        "table_lens" => json!({ "table": null, "account": "zq" }),
        "table_pins" => json!({ "path": BOARD }),
        "table_pin_reveal" => json!({ "path": BOARD, "pin": "zq", "accounts": [] }),
        "table_initiative_edit" => {
            json!({ "table": null, "change": { "kind": "add", "note": null, "board": BOARD, "token": "t-ana" } })
        }
        "table_doors" | "table_pauses" | "table_doors_seen" => {
            json!({ "table": null, "board": BOARD })
        }
        "table_door_turn" => json!({ "table": null, "board": BOARD, "scene": "s", "wall": "d1" }),
        "table_doors_edit" => json!({ "table": null, "board": BOARD,
            "change": { "kind": "set", "scene": "s", "wall": "d1", "open": true, "locked": false } }),
        "table_pause_set" => with(json!({ "paused": true })),
        "table_where" => json!({ "table": null }),
        "table_summon" => with(json!({ "who": null, "rect": [0.0, 0.0, 100.0, 100.0] })),
        "table_fog_tiles_get" => with(json!({ "tiles": [{ "level": 0, "x": 0, "y": 0 }] })),
        "table_fog_tiles_put" => with(
            json!({ "upload": { "hash": "0".repeat(64), "width": 1, "height": 1, "tiles": [], "last": true } }),
        ),
        "table_sight_scope" => with(json!({ "to": "party" })),
        "table_ghost_remove" => with(json!({ "token": "t-ana" })),
        "table_sight_view" => with(json!({ "token": "t-ana" })),
        "table_sight_drag" => {
            with(json!({ "token": "t-ana", "x": 100.0, "y": 100.0, "end": true }))
        }
        "table_sight_route" => with(json!({ "token": "t-ana", "x": 100.0, "y": 100.0 })),
        _ => base,
    }
}

/// Every play command of a table is the server's: forwarded by a window on
/// a server's folder, sent over the sync's link by one on a synced folder,
/// and allowed by the window's capability and build.rs — through the mock
/// window, this computer's own answer (a table is a server's), never "not
/// allowed".
#[test]
fn every_play_command_of_a_table_is_forwarded_and_allowed() {
    let cmds = registered();
    for want in [
        "table_doors",
        "table_doors_edit",
        "table_doors_seen",
        "table_door_turn",
        "table_pauses",
        "table_pause_set",
        "table_here",
        "table_where",
        "table_summon",
        "table_fog_map",
        "table_fog_tiles",
        "table_fog_reset",
        "table_fog_forget",
        "table_sight_view",
        "table_sight_scope",
        "table_sight_route",
        "table_ghost_remove",
        "table_initiative",
    ] {
        assert!(
            cmds.iter().any(|c| c == want),
            "{want} not registered: {cmds:?}"
        );
    }
    let capability = include_str!("../capabilities/default.json");
    let build = include_str!("../build.rs");
    let (_app, webview) = app();
    let mut wrong = Vec::new();
    for c in &cmds {
        if !crate::remote::forwards(c) {
            wrong.push(format!("{c}: not in remote::forwards"));
        }
        if !crate::sync_commands::over_the_link(c) {
            wrong.push(format!("{c}: not over the sync's link"));
        }
        if !capability.contains(&format!("\"allow-{}\"", c.replace('_', "-"))) {
            wrong.push(format!("{c}: not in capabilities/default.json"));
        }
        if !build.contains(&format!("\"{c}\"")) {
            wrong.push(format!("{c}: not in build.rs"));
        }
        let answer = call(&webview, c, args_of(c));
        let said = answer
            .as_ref()
            .err()
            .map(Value::to_string)
            .unwrap_or_default();
        if !said.contains(HOSTS) {
            wrong.push(format!("{c}: the window was answered {answer:?}"));
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

/// The board: a scene with vision, a wall with a door, Ana's token.
fn board() -> String {
    json!({ "nodes": [
        { "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 400,
          "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 40 }, "vision": {},
            "walls": { "version": 1, "segments": [
              { "id": "w1", "line": [400, 0, 400, 180] },
              { "id": "w2", "line": [400, 220, 400, 400] },
              { "id": "d1", "line": [400, 180, 400, 220], "door": {} } ] } } } },
        { "id": "t-ana", "type": "file", "file": "Ana.md", "x": 160, "y": 180, "width": 40, "height": 40,
          "verso": { "token": { "size": 1, "vision": { "range": 18 } } } } ],
      "edges": [] })
    .to_string()
}

/// What the server answered `c`: done, or its own refusal; never this
/// computer's.
fn answered_by_the_server(c: &str, got: &Result<Value, Value>, wrong: &mut Vec<String>) {
    match got {
        Ok(_) => {}
        Err(e) if e.to_string().contains(HOSTS) => {
            wrong.push(format!("{c}: this computer answered {e}"))
        }
        Err(e) if e["kind"] == "refused" || e["kind"] == "not_found" => {}
        Err(e) => wrong.push(format!("{c}: {e}")),
    }
}

/// The play commands the game master's window sends, and those that must
/// be done (not refused) on this board.
const PLAY: &[(&str, bool)] = &[
    ("table_doors", true),
    ("table_doors_edit", true),
    ("table_pauses", true),
    ("table_pause_set", true),
    ("table_here", true),
    ("table_where", true),
    ("table_summon", true),
    ("table_fog_map", false),
    ("table_fog_tiles", false),
    ("table_fog_reset", true),
    ("table_fog_forget", true),
    ("table_sight_view", true),
    ("table_sight_scope", true),
    ("table_ghost_remove", true),
    ("table_initiative", true),
];

fn play_through(name: &str, send: &dyn Fn(&str, Value) -> Result<Value, Value>) {
    let mut wrong = Vec::new();
    for (c, done) in PLAY {
        let got = send(c, args_of(c));
        answered_by_the_server(c, &got, &mut wrong);
        if *done && got.is_err() {
            wrong.push(format!("{c}: refused {got:?}"));
        }
    }
    // The players' sight outlined, no token named.
    let all = send(
        "table_sight_view",
        json!({ "table": null, "board": BOARD, "scene": "s", "token": null }),
    );
    if !all.as_ref().is_ok_and(|v| v["sight"].is_string()) {
        wrong.push(format!("table_sight_view with no token: {all:?}"));
    }
    let one = send("table_sight_view", args_of("table_sight_view"));
    if !one
        .as_ref()
        .is_ok_and(|v| v["sight"].is_string() && v["covered"].is_string())
    {
        wrong.push(format!("table_sight_view of t-ana: {one:?}"));
    }
    assert!(wrong.is_empty(), "{name}: {wrong:#?}");
}

/// The game master's folder is this computer's, synced with the server
/// where the table runs (his own setup): the board made here, synced up;
/// the table made from his window; every play command over the link is
/// the server's to answer.
#[test]
fn a_synced_folders_game_master_plays_the_servers_table_over_the_link() {
    let r: Running = serve(&[]);
    let d = device(&r, &r.owner, &[("Ana.md", "# Ana\n"), (BOARD, &board())]);
    let mut l: Link = kept(&d);
    on(&d, &mut l);
    let made = cmd(&d, "campaign_make", json!({ "root": "" })).unwrap();
    assert_eq!(made["viewer"], "owner", "{made}");
    play_through("over the link", &|c, a| cmd(&d, c, a));
}

/// A desktop window on a server's folder: the same commands, sent to the
/// server as they are (what `remote::forward` sends).
#[test]
fn a_window_on_a_servers_folder_plays_its_table() {
    let r: Running = serve(&[("Ana.md", "# Ana\n"), (BOARD, &board())]);
    let web = browser(&r, &r.owner);
    let walked = web.call("reindex", json!({})).unwrap();
    let _ = walked;
    let made = web.call("campaign_make", json!({ "root": "" })).unwrap();
    assert_eq!(made["viewer"], "owner", "{made}");
    play_through("a server's folder", &|c, a| web.call(c, a));
}
