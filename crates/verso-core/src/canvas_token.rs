// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player is served of a token (ADR 0121 item 4, Q2 and Q12; step
//! T4). A token is a note's file card marked `"verso": {"token": …}`: drawn
//! round, its size in cells. Its **public face** is what the game master
//! set on it for whoever does not see the note: `name` and `image` (a
//! picture file whose access is its own), both optional; and, when he
//! switched it on (`bar: true`), the coarse state of the note's tracker in
//! four steps (`state`: `unhurt`, `hurt`, `badly`, `down`), never a number.
//!
//! A node's `verso.token` is served **only through this allowlist**
//! ([`PUBLIC_TOKEN_KEYS`], each of its own type), so a key a later step
//! writes there (a light, a vision) is left out until that step says how
//! a player is served it — it fails closed:
//!
//! - `size` a number, `name` and `image` strings, `bar` a boolean;
//! - `label` a boolean: whether the name the viewer already reads is
//!   written inside the token (the maintainer's decision of 2026-11-24,
//!   ADR 0121's revision of that day) — never a name of its own;
//! - `state` one of [`STATES`], and only while `bar` is `true`;
//! - `marks` a list of the states he marked on it, each one of [`MARKS`];
//! - anything else, or a key of the wrong type, left out; a `token` that
//!   is no object is left out whole.
//!
//! Whoever **owns** the token (moves it) is told one thing more: that it
//! carries a light, and whether it is lit ([`TORCH`]) — never its radii,
//! its cone nor its colour. She may light it and put it out (the
//! maintainer, 2026-12-23): her copy's word is laid on the room's light by
//! [`lay_back`], the server judging it as it judges a move.
//!
//! A token of a note the player sees is served as its card, its `verso.token`
//! cut so. A token of a note they do not see is served **only as its public
//! face** ([`face_value`], [`face_node`]): a text node with the token's id,
//! place and size, its face's name as its text, `verso.locked`, and the cut
//! `verso.token` — never the note's path, name, picture or text. With no
//! public face (no name, no image) it is Gone: nothing at all
//! (`board_sight`). Of a key written twice every value counts, as
//! `canvas_secret` reads.

use serde_json::{Map, Value, json};

use crate::canvas::Json;

/// The keys of a node's `verso.token` a player is served.
pub const PUBLIC_TOKEN_KEYS: [&str; 7] =
    ["size", "name", "image", "bar", "state", "label", "marks"];

/// The states the game master marks on a token (`marks`), whoever sees the
/// token sees them: put by hand, never worked out from a number (ADR 0121
/// item 4, built 2026-12-22). The window's list is the same
/// (`tokenState.ts`); a list with any other word in it is left out whole.
pub const MARKS: [&str; 9] = [
    "dead", "prone", "asleep", "stunned", "bound", "afraid", "poisoned", "focus", "marked",
];

/// The keys of a node's `verso.token` the board writes that **no one but the
/// game master is served** (ADR 0121 item 1, the T0 rule: every key the
/// board writes is classed, and one not in [`PUBLIC_TOKEN_KEYS`] is cut):
/// a further token's own hit points (`hp`, item 13's 2026-11-18 note), its
/// sight (`vision`, item 10), the solo party mark (`party`), and which of
/// the note's trackers its bars show (`tracker`: a tracker's key, or
/// `false` for no bar; `tracker2`: a second, small bar; the maintainer's
/// request of 2026-11-18) — the game master's display setting: a player's
/// own token shows her note's first tracker, a public token only the coarse
/// `state` the game master's window writes from the chosen tracker (Q12).
pub const HELD_TOKEN_KEYS: [&str; 5] = ["hp", "vision", "party", "tracker", "tracker2"];

/// The keys of a node's `verso.token` served **as the board says**, never
/// as written: the token's number among the tokens of its name (`number`,
/// stored on it since the maintainer's decision of 2026-12-06), cut here
/// with the rest and given back by the player's projection as the game
/// master's window shows it — the one stored, or for a token with none the
/// one counted over every token of the board (`token_number`), so everyone
/// at the table reads one number (decided 2026-12-06: a gap is accepted).
pub const BOARD_TOKEN_KEYS: [&str; 1] = ["number"];

/// The keys of a node's `verso.token` served **per viewer**, through their
/// own allowlist: a token's auras (`token_aura`: each by who sees it, the
/// owner's only to its owner, the game master's to no player).
pub const JUDGED_TOKEN_KEYS: [&str; 1] = ["auras"];

/// The key only a token's owner is served, worked out and never read from
/// the file (one written there is served to nobody): whether the light her
/// token carries is lit, one of [`TORCHES`]; absent when it carries none.
pub const TORCH: &str = "torch";

/// The words of [`TORCH`]: put out, and lit.
pub const TORCHES: [&str; 2] = ["out", "lit"];

/// The coarse states of a token's bar a player who does not see its note
/// may be served (ADR 0121 Q12): unhurt, hurt, badly hurt, down.
pub const STATES: [&str; 4] = ["unhurt", "hurt", "badly", "down"];

/// The most characters of a face's name or picture path served.
pub const MAX_FACE: usize = 200;

fn entries(of: &Json) -> &[(String, Json)] {
    match of {
        Json::Object(e) => e,
        _ => &[],
    }
}

fn values<'a>(of: &'a Json, key: &'a str) -> impl Iterator<Item = &'a Json> {
    entries(of)
        .iter()
        .filter(move |(k, _)| k == key)
        .map(|(_, v)| v)
}

/// Whether a token's `marks` are all words of [`MARKS`].
fn marks_ok<'a>(mut said: impl ExactSizeIterator<Item = Option<&'a str>>) -> bool {
    said.len() <= MARKS.len() && said.all(|m| m.is_some_and(|m| MARKS.contains(&m)))
}

/// Whether one value of a token's key is one a player may be served.
fn json_ok(token: &Json, key: &str, v: &Json) -> bool {
    match key {
        "size" => matches!(v, Json::Number(_)),
        "name" | "image" => v.as_str().is_some_and(|s| s.chars().count() <= MAX_FACE),
        "bar" | "label" => matches!(v, Json::Bool(_)),
        "marks" => matches!(v, Json::Array(l) if marks_ok(l.iter().map(Json::as_str))),
        crate::token_aura::KEY => crate::token_aura::json_whole(v),
        "state" => {
            v.as_str().is_some_and(|s| STATES.contains(&s))
                && values(token, "bar").count() > 0
                && values(token, "bar").all(|b| matches!(b, Json::Bool(true)))
        }
        _ => false,
    }
}

/// Whether one `token` value holds anything a player is not served.
fn token_needs_cut(token: &Json) -> bool {
    !matches!(token, Json::Object(_)) || entries(token).iter().any(|(k, v)| !json_ok(token, k, v))
}

/// Whether the node's `verso.token` holds anything a player is not served.
#[must_use]
pub fn needs_cut(node: &Json) -> bool {
    values(node, "verso").any(|v| values(v, "token").any(token_needs_cut))
}

/// The node's `verso.token` cut to what a player is served (the module's
/// allowlist). Nothing else of the node is touched.
pub fn cut(node: &mut Json) {
    let Json::Object(fields) = node else {
        return;
    };
    for (key, verso) in fields.iter_mut() {
        if key != "verso" {
            continue;
        }
        if let Json::Object(inner) = verso {
            inner.retain(|(k, v)| k != "token" || matches!(v, Json::Object(_)));
            for (k, token) in inner.iter_mut() {
                if k != "token" {
                    continue;
                }
                // The auras a reader is served, each by who sees it.
                if let Json::Object(e) = token {
                    for (ak, av) in e.iter_mut() {
                        if ak == crate::token_aura::KEY {
                            crate::token_aura::json_cut(av);
                        }
                    }
                }
                let keep: Vec<bool> = entries(token)
                    .iter()
                    .map(|(k, v)| json_ok(token, k, v))
                    .collect();
                if let Json::Object(e) = token {
                    let mut at = 0;
                    e.retain(|_| {
                        let k = keep[at];
                        at += 1;
                        k
                    });
                }
            }
        }
    }
}

/// Whether one key of a token read by serde is one a player may be served.
fn value_ok(token: &Map<String, Value>, key: &str, v: &Value) -> bool {
    match key {
        "size" => v.is_number(),
        "name" | "image" => v.as_str().is_some_and(|s| s.chars().count() <= MAX_FACE),
        "bar" | "label" => v.is_boolean(),
        "marks" => v
            .as_array()
            .is_some_and(|l| marks_ok(l.iter().map(Value::as_str))),
        "state" => {
            v.as_str().is_some_and(|s| STATES.contains(&s))
                && token.get("bar") == Some(&Value::Bool(true))
        }
        _ => false,
    }
}

/// The word of [`TORCH`] for a token (its `verso.token`): `None` when it
/// carries no light, or one with no radius the window reads.
fn torch_of(token: &Map<String, Value>) -> Option<&'static str> {
    let light = token.get("light")?.as_object()?;
    let radius = |k: &str| light.get(k).and_then(Value::as_f64).filter(|r| *r >= 0.0);
    if radius("bright")?.max(radius("dim")?) <= 0.0 {
        return None;
    }
    let out = light.get("off") == Some(&Value::Bool(true));
    Some(TORCHES[usize::from(!out)])
}

/// Whether the light a token's node carries is lit; `None`: it carries none.
#[must_use]
pub fn torch_lit(node: &Value) -> Option<bool> {
    torch_of(node.pointer("/verso/token")?.as_object()?).map(|w| w == TORCHES[1])
}

/// The light a token's node carries lit or put out, the rest of it kept; a
/// token that carries none is left as it is.
pub fn set_torch(node: &mut Value, lit: bool) {
    let Some(light) = node
        .pointer_mut("/verso/token/light")
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    if lit {
        light.remove("off");
    } else {
        light.insert("off".to_owned(), Value::Bool(true));
    }
}

/// A token read by serde cut to what a player is served; `owner`: she
/// owns it (its auras' `owner` are hers too, and its [`TORCH`]).
fn cut_token(token: &Map<String, Value>, owner: bool) -> Map<String, Value> {
    let torch = if owner { torch_of(token) } else { None };
    token
        .iter()
        .filter_map(|(k, v)| {
            if k == crate::token_aura::KEY {
                return crate::token_aura::cut(v, owner).map(|a| (k.clone(), a));
            }
            value_ok(token, k, v).then(|| (k.clone(), v.clone()))
        })
        .chain(torch.map(|w| (TORCH.to_owned(), Value::from(w))))
        .collect()
}

/// [`cut`] for a node read by serde (the player's cut, `board_sight`): a
/// key is written once there. For a viewer who does not own the token.
pub fn cut_value(node: &mut Value) {
    cut_value_for(node, false);
}

/// [`cut_value`] for a viewer who may own the token (`owner`: a player who
/// moves it): the auras its owner sees are served her, and [`TORCH`].
pub fn cut_value_for(node: &mut Value, owner: bool) {
    let Some(verso) = node.get_mut("verso").and_then(Value::as_object_mut) else {
        return;
    };
    match verso.get("token") {
        None => {}
        Some(Value::Object(t)) => {
            let cut = cut_token(t, owner);
            verso.insert("token".to_owned(), Value::Object(cut));
        }
        Some(_) => {
            verso.remove("token");
        }
    }
}

/// A player's copy of a token's node, `now`, with what she was never served
/// of its `verso.token` laid back from `was`, the room's: when hers is the
/// token as she was served it (as its owner, or as anyone), the room's
/// stands whole — its sight, its own hit points, the auras she does not
/// see. A player changes nothing of a token but its place (the judge's
/// rule) and whether the light it carries is lit (its owner's
/// [`TORCH`], laid on the room's light); a token of hers that differs in
/// anything else is left as it is, for the judge to refuse. The number she
/// was served (`BOARD_TOKEN_KEYS`) is the board's, not hers: whatever her
/// copy says of it, the room's stands.
pub fn lay_back(was: &Value, now: &mut Value) {
    if was.pointer("/verso/token").is_none() {
        return;
    }
    let Some(mut hers) = now.pointer("/verso/token").cloned() else {
        return;
    };
    if let Some(o) = hers.as_object_mut() {
        for k in BOARD_TOKEN_KEYS {
            o.remove(k);
        }
    }
    let served = |of: &Value, owner: bool| {
        let mut cut = of.clone();
        cut_value_for(&mut cut, owner);
        cut.pointer("/verso/token") == Some(&hers)
    };
    // The room's token with its light as her copy says it is.
    let mut whole = was.clone();
    let said = hers.get(TORCH).and_then(Value::as_str);
    if let (Some(lit), Some(is)) = (
        TORCHES.iter().position(|w| Some(*w) == said),
        torch_lit(was),
    ) && is != (lit == 1)
    {
        set_torch(&mut whole, lit == 1);
    }
    if !served(&whole, true) {
        if !served(was, false) {
            return;
        }
        whole.clone_from(was);
    }
    if let (Some(t), Some(w)) = (
        now.pointer_mut("/verso/token"),
        whole.pointer("/verso/token"),
    ) {
        t.clone_from(w);
    }
}

/// Whether a node read by serde is a token: its `verso` holds a `token`.
#[must_use]
pub fn is_token_value(node: &Value) -> bool {
    node.get("verso").and_then(|v| v.get("token")).is_some()
}

/// A token's public face, cut (`None`: the node is no token, or the face
/// is empty — no name and no picture with words in them).
#[must_use]
pub fn face_value(node: &Value) -> Option<Map<String, Value>> {
    let token = node.get("verso")?.get("token")?.as_object()?;
    let cut = cut_token(token, false);
    let said = |k: &str| {
        cut.get(k)
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty())
    };
    (said("name") || said("image")).then_some(cut)
}

/// The node a player who does not see the token's note is served of it:
/// the token's id, place and size, its face's name as its text, locked,
/// and its face. Never its file, its colour, nor any other key of it.
#[must_use]
pub fn face_node(node: &Value, face: &Map<String, Value>) -> Value {
    let name = face.get("name").and_then(Value::as_str).unwrap_or_default();
    json!({
        "id": node["id"], "type": "text",
        "x": node["x"], "y": node["y"], "width": node["width"], "height": node["height"],
        "text": name, "verso": { "locked": true, "token": Value::Object(face.clone()) },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::canvas::Canvas;

    const TOKEN: &str = r#"{"nodes":[
        {"id":"t","type":"file","file":"Barão Zq.md","x":10,"y":20,"width":70,"height":70,"color":"zqcolor",
         "verso":{"token":{"size":1,"name":"Vulto","image":"Rostos/vulto.webp","bar":false,"state":"hurt",
            "light":{"zqlight":6},"hp":"zqhp"},"pin":false}}
    ]}"#;

    fn node0(text: &str) -> Json {
        Canvas::parse(text).unwrap().nodes()[0].clone()
    }

    fn written(text: &str, n: Json) -> String {
        let mut c = Canvas::parse(text).unwrap();
        if let Json::Object(e) = &mut c.root
            && let Some((_, Json::Array(nodes))) = e.iter_mut().find(|(k, _)| k == "nodes")
        {
            nodes[0] = n;
        }
        c.write()
    }

    #[test]
    fn the_marks_of_a_token_are_served_and_only_the_words_known() {
        let served = |marks: &str| {
            let token = format!(
                r#"{{"id":"t","verso":{{"token":{{"size":1,"name":"Vulto","marks":{marks}}}}}}}"#
            );
            let mut v: Value = serde_json::from_str(&token).unwrap();
            cut_value(&mut v);
            let face = face_value(&v).unwrap();
            assert_eq!(face.get("marks"), v.pointer("/verso/token/marks"));
            v.pointer("/verso/token/marks").cloned()
        };
        assert_eq!(
            served(r#"["dead","prone"]"#),
            Some(json!(["dead", "prone"]))
        );
        for refused in [
            r#"["dead","zqsegredo"]"#,
            r#""dead""#,
            "[1]",
            r#"["dead","dead","dead","dead","dead","dead","dead","dead","dead","dead"]"#,
        ] {
            assert_eq!(served(refused), None, "{refused}");
        }
    }

    #[test]
    fn a_token_is_cut_to_its_face_by_both_readings() {
        let mut n = node0(TOKEN);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!needs_cut(&n));
        let text = written(TOKEN, n);
        // `state` only while the bar is on: here it is off.
        for gone in ["zqlight", "zqhp", "\"state\"", "light"] {
            assert!(!text.contains(gone), "{gone} served: {text}");
        }
        for kept in ["Vulto", "Rostos/vulto.webp", "\"size\"", "\"bar\""] {
            assert!(text.contains(kept), "{kept} lost: {text}");
        }
        let mut v: Value = serde_json::from_str(TOKEN).unwrap();
        cut_value(&mut v["nodes"][0]);
        let t = v["nodes"][0]["verso"]["token"].as_object().unwrap();
        let mut keys: Vec<&String> = t.keys().collect();
        keys.sort();
        assert_eq!(keys, ["bar", "image", "name", "size"]);
    }

    #[test]
    fn the_coarse_state_is_served_only_with_the_bar_on_and_never_a_number() {
        let on = TOKEN.replace("\"bar\":false", "\"bar\":true");
        let mut v: Value = serde_json::from_str(&on).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert_eq!(v["nodes"][0]["verso"]["token"]["state"], "hurt");
        let mut n = node0(&on);
        cut(&mut n);
        assert!(written(&on, n).contains("\"state\""));
        for odd in ["\"state\":7", "\"state\":\"zq 3/9\""] {
            let t = on.replace("\"state\":\"hurt\"", odd);
            let mut v: Value = serde_json::from_str(&t).unwrap();
            cut_value(&mut v["nodes"][0]);
            assert!(
                v["nodes"][0]["verso"]["token"].get("state").is_none(),
                "{t}"
            );
            let mut n = node0(&t);
            cut(&mut n);
            assert!(!written(&t, n).contains("\"state\""), "{t}");
        }
        // A `bar` written twice, one of them off: no state (fails closed).
        let twice = on.replace("\"bar\":true", "\"bar\":true,\"bar\":false");
        let mut n = node0(&twice);
        cut(&mut n);
        assert!(!written(&twice, n).contains("\"state\""));
    }

    #[test]
    fn the_held_keys_are_classed_apart_and_never_served() {
        for k in HELD_TOKEN_KEYS.iter().chain(&BOARD_TOKEN_KEYS) {
            assert!(!PUBLIC_TOKEN_KEYS.contains(k), "{k} both served and held");
        }
        assert_eq!(BOARD_TOKEN_KEYS, [crate::token_number::KEY]);
        assert!(!HELD_TOKEN_KEYS.contains(&crate::token_number::KEY));
        // The bars' choice (2026-11-18): a tracker's key, no bar, a second bar.
        let chosen = r#"{"nodes":[
            {"id":"t","type":"file","file":"Feiticeira.md","x":0,"y":0,"width":70,"height":70,
             "verso":{"token":{"size":1,"name":"Vulto","bar":true,"state":"hurt",
                "tracker":"zqmana","tracker2":"zqsanidade","hp":{"current":3},"party":true,"vision":{"range":6},"number":7}}}
        ]}"#;
        let none = chosen.replace("\"zqmana\"", "false");
        for text in [chosen, none.as_str()] {
            let mut n = node0(text);
            assert!(needs_cut(&n));
            cut(&mut n);
            assert!(!needs_cut(&n));
            let shown = written(text, n);
            for gone in [
                "zqmana",
                "zqsanidade",
                "\"tracker",
                "\"hp\"",
                "\"party\"",
                "\"vision\"",
                "\"number\"",
            ] {
                assert!(!shown.contains(gone), "{gone} served: {shown}");
            }
            assert!(shown.contains("\"state\":\"hurt\""), "{shown}");
            let mut v: Value = serde_json::from_str(text).unwrap();
            cut_value(&mut v["nodes"][0]);
            let mut keys: Vec<&String> = v["nodes"][0]["verso"]["token"]
                .as_object()
                .unwrap()
                .keys()
                .collect();
            keys.sort();
            assert_eq!(keys, ["bar", "name", "size", "state"]);
            // Nor in the face a player who does not see the note is served.
            let v: Value = serde_json::from_str(text).unwrap();
            let face = face_value(&v["nodes"][0]).unwrap();
            let node = face_node(&v["nodes"][0], &face).to_string();
            assert!(!node.contains("tracker") && !node.contains("zq"), "{node}");
        }
    }

    #[test]
    fn the_name_switch_is_served_as_a_boolean_only() {
        // `label` (2026-11-24): whether the name is written inside the
        // token; served to every player, the face's and the note's alike,
        // and only as a boolean — never a name or anything else in it.
        let on = TOKEN.replace("\"bar\":false", "\"bar\":false,\"label\":true");
        let mut v: Value = serde_json::from_str(&on).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert_eq!(v["nodes"][0]["verso"]["token"]["label"], true);
        let mut n = node0(&on);
        cut(&mut n);
        assert!(written(&on, n).contains("\"label\":true"));
        let face = face_value(&serde_json::from_str::<Value>(&on).unwrap()["nodes"][0]).unwrap();
        assert_eq!(face.get("label"), Some(&Value::Bool(true)));
        for odd in [
            "\"label\":\"zqname\"",
            "\"label\":{\"zq\":1}",
            "\"label\":7",
        ] {
            let t = TOKEN.replace("\"bar\":false", &format!("\"bar\":false,{odd}"));
            let mut v: Value = serde_json::from_str(&t).unwrap();
            cut_value(&mut v["nodes"][0]);
            assert!(
                v["nodes"][0]["verso"]["token"].get("label").is_none(),
                "{t}"
            );
            let mut n = node0(&t);
            assert!(needs_cut(&n));
            cut(&mut n);
            let shown = written(&t, n);
            assert!(!shown.contains("label"), "{shown}");
        }
    }

    const AURAS: &str = r##"{"nodes":[
        {"id":"t","type":"file","file":"Ana.md","x":0,"y":0,"width":70,"height":70,
         "verso":{"token":{"size":1,"name":"Vulto","auras":[
            {"radius":2,"color":"#a11a11","seen":"all"},
            {"radius":3,"color":"#b22b22","seen":"owner"},
            {"radius":4,"color":"#c33c33","seen":"gm"}]}}}
    ]}"##;

    #[test]
    fn a_tokens_auras_are_served_by_who_sees_each_by_both_readings() {
        assert_eq!(JUDGED_TOKEN_KEYS, [crate::token_aura::KEY]);
        for k in JUDGED_TOKEN_KEYS {
            assert!(!PUBLIC_TOKEN_KEYS.contains(&k) && !HELD_TOKEN_KEYS.contains(&k));
        }
        // A reader's projection (read as written): everyone's alone.
        let mut n = node0(AURAS);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!needs_cut(&n));
        let shown = written(AURAS, n);
        assert!(shown.contains("a11a11"), "{shown}");
        assert!(
            !shown.contains("b22b22") && !shown.contains("c33c33"),
            "{shown}"
        );
        // A player's (read by serde): her own token's owner aura too.
        let v: Value = serde_json::from_str(AURAS).unwrap();
        for (owner, kept, gone) in [
            (false, &["a11a11"][..], &["b22b22", "c33c33"][..]),
            (true, &["a11a11", "b22b22"][..], &["c33c33"][..]),
        ] {
            let mut n = v["nodes"][0].clone();
            cut_value_for(&mut n, owner);
            let s = n.to_string();
            for k in kept {
                assert!(s.contains(k), "{k} lost: {s}");
            }
            for g in gone {
                assert!(!s.contains(g), "{g} served: {s}");
            }
        }
        // The public face: everyone's alone.
        let face = face_value(&v["nodes"][0]).unwrap();
        let node = face_node(&v["nodes"][0], &face).to_string();
        assert!(node.contains("a11a11") && !node.contains("b22b22") && !node.contains("c33c33"));
        // Only the game master's: the key is not served at all.
        let gm = AURAS
            .replace("\"all\"", "\"gm\"")
            .replace("\"owner\"", "\"gm\"");
        let mut n = node0(&gm);
        cut(&mut n);
        assert!(!written(&gm, n).contains("auras"));
        let mut v: Value = serde_json::from_str(&gm).unwrap();
        cut_value_for(&mut v["nodes"][0], true);
        assert!(v["nodes"][0]["verso"]["token"].get("auras").is_none());
    }

    #[test]
    fn a_players_copy_of_a_token_takes_back_what_she_was_never_served() {
        let v: Value = serde_json::from_str(AURAS).unwrap();
        let mut was = v["nodes"][0].clone();
        was["verso"]["token"]["vision"] = json!({ "range": 6 });
        for owner in [true, false] {
            let mut hers = was.clone();
            cut_value_for(&mut hers, owner);
            hers["x"] = json!(140);
            lay_back(&was, &mut hers);
            assert_eq!(hers["verso"]["token"], was["verso"]["token"], "{owner}");
            assert_eq!(hers["x"], 140);
        }
        // Served a number (the board's, `token_number`): hers, whatever it
        // says, is the room's.
        for n in [json!(1), json!(7)] {
            let mut hers = was.clone();
            cut_value(&mut hers);
            hers["verso"]["token"]["number"] = n;
            lay_back(&was, &mut hers);
            assert_eq!(hers["verso"]["token"], was["verso"]["token"]);
        }
        // A token she changed is left for the judge to refuse.
        let mut hers = was.clone();
        cut_value(&mut hers);
        hers["verso"]["token"]["size"] = json!(3);
        lay_back(&was, &mut hers);
        assert!(hers["verso"]["token"].get("vision").is_none());
    }

    /// Her own torch (the maintainer, 2026-12-23): she is told it is lit or
    /// out, never what it reaches, and her word on it is the room's light.
    #[test]
    fn a_tokens_owner_is_told_its_torch_and_turns_it() {
        let node = |light: &str| -> Value {
            serde_json::from_str(&format!(
                r##"{{"id":"t","type":"file","file":"Ana.md","x":0,"verso":{{"token":{{"size":1,"vision":{{"range":6}},"light":{light}}}}}}}"##
            ))
            .unwrap()
        };
        let lit = node(r##"{"bright":4,"dim":8,"color":"#d00d00"}"##);
        let out = node(r##"{"bright":4,"dim":8,"color":"#d00d00","off":true}"##);
        for (was, word) in [(&lit, "lit"), (&out, "out")] {
            let mut hers = was.clone();
            cut_value_for(&mut hers, true);
            let t = hers["verso"]["token"].as_object().unwrap();
            assert_eq!(t.get(TORCH), Some(&json!(word)));
            assert!(!hers.to_string().contains("d00d00") && !t.contains_key("light"));
            // Anybody else is told nothing of it, by either reading.
            let mut theirs = was.clone();
            cut_value_for(&mut theirs, false);
            assert!(theirs["verso"]["token"].get(TORCH).is_none());
            for now in ["lit", "out"] {
                let mut turned = hers.clone();
                turned["verso"]["token"][TORCH] = json!(now);
                lay_back(was, &mut turned);
                let want = if now == "lit" { &lit } else { &out };
                assert_eq!(
                    turned["verso"]["token"], want["verso"]["token"],
                    "{word} to {now}"
                );
            }
        }
        // With anything else changed too, or no such word: the judge's.
        for (key, value) in [("size", json!(3)), (TORCH, json!("aceso"))] {
            let mut hers = lit.clone();
            cut_value_for(&mut hers, true);
            hers["verso"]["token"][TORCH] = json!("out");
            hers["verso"]["token"][key] = value;
            lay_back(&lit, &mut hers);
            assert!(hers["verso"]["token"].get("light").is_none(), "{key}");
        }
        // A token that carries no light, or one that reaches nothing, has no
        // torch, and none is made by saying so.
        for none in [node(r#"{"bright":0,"dim":0}"#), node(r#""zq""#)] {
            let mut hers = none.clone();
            cut_value_for(&mut hers, true);
            assert!(hers["verso"]["token"].get(TORCH).is_none());
            hers["verso"]["token"][TORCH] = json!("lit");
            lay_back(&none, &mut hers);
            assert!(hers["verso"]["token"].get("vision").is_none());
        }
        // One written in the file is served to nobody.
        let written = r#"{"nodes":[{"id":"t","type":"file","file":"Ana.md","verso":{"token":{"size":1,"torch":"lit"}}}]}"#;
        let mut n = node0(written);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!needs_cut(&n));
        let mut v: Value = serde_json::from_str(written).unwrap();
        cut_value_for(&mut v["nodes"][0], true);
        assert!(v["nodes"][0]["verso"]["token"].get(TORCH).is_none());
        for l in [&PUBLIC_TOKEN_KEYS[..], &HELD_TOKEN_KEYS[..]] {
            assert!(!l.contains(&TORCH));
        }
    }

    #[test]
    fn the_face_node_holds_nothing_of_the_note() {
        let v: Value = serde_json::from_str(TOKEN).unwrap();
        let n = &v["nodes"][0];
        let face = face_value(n).unwrap();
        let shown = face_node(n, &face).to_string();
        for gone in [
            "Barão", ".md", "zqcolor", "zqlight", "zqhp", "\"file\"", "pin",
        ] {
            assert!(!shown.contains(gone), "{gone} in {shown}");
        }
        assert!(shown.contains("Vulto") && shown.contains("\"locked\":true"));
        // No name and no picture: no face (the token is Gone).
        let bare: Value = serde_json::from_str(
            r#"{"id":"t","verso":{"token":{"size":2,"name":"  ","bar":true}}}"#,
        )
        .unwrap();
        assert!(face_value(&bare).is_none());
        let pictured: Value =
            serde_json::from_str(r#"{"id":"t","verso":{"token":{"image":"a.png"}}}"#).unwrap();
        assert!(face_value(&pictured).is_some());
        // A token that is no object is no face, and is cut whole.
        let odd = r#"{"nodes":[{"id":"t","type":"file","file":"x.md","verso":{"token":"zqodd"}}]}"#;
        let mut n = node0(odd);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!written(odd, n).contains("zqodd"));
        let mut v: Value = serde_json::from_str(odd).unwrap();
        assert!(face_value(&v["nodes"][0]).is_none());
        cut_value(&mut v["nodes"][0]);
        assert!(!v.to_string().contains("zqodd"));
    }
}
