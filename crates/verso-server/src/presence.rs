// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A presence in a shared note — a window's cursor, its name and colour —
//! stamped by the server before it is relayed (threat-model.md, gap 11;
//! the maintainer, 2026-10-12: "temos que ser seguros desde o dia 0").
//! The window sends a Yjs awareness update; the name in it is whatever
//! the sender wrote, so a member could have their cursor wear another
//! member's name. The server reads the update, sets each state's `user`
//! to the sender's account name and a colour that is only a colour, and
//! lets a connection speak only for the Yjs clients it holds: a client id
//! another account already speaks for in the room is dropped, so nobody
//! moves or removes someone else's cursor.
//!
//! The update's form is y-protocols' (`encodeAwarenessUpdate`): a count,
//! then per client its id, its clock and its state as a JSON string, each
//! number a lib0 variable-length unsigned integer. It is read here rather
//! than by `yrs`, whose decoder asserts in a debug build on an id past 53
//! bits — a peer's bytes never reach an assertion.

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json};

/// How many Yjs clients one connection may speak for in a room: a window
/// is one, a few more cover a note opened again in a new document.
pub const CLIENTS_MOST: usize = 8;
/// The colour a presence gets when it sends none that is a colour: the
/// window's first (collab.ts, `COLORS`).
const COLOUR: &str = "#b5651d";

/// Who sends a presence: the connection, its account, the account's name.
pub struct Sender<'a> {
    pub client: &'a str,
    pub account: &'a str,
    pub name: &'a str,
}

/// The Yjs clients spoken for in a room: id → (account, connection).
pub type Claims = HashMap<u64, (String, String)>;

/// One client's entry in an update: its id, clock and state.
struct Entry {
    id: u64,
    clock: u64,
    state: String,
}

fn var(bytes: &[u8], at: &mut usize) -> Result<u64, String> {
    let mut n: u64 = 0;
    let mut shift = 0_u32;
    loop {
        let b = *bytes.get(*at).ok_or("a presence cut short")?;
        *at += 1;
        if shift > 63 || (shift == 63 && b & 0x7e != 0) {
            return Err("a number too large in a presence".to_owned());
        }
        n |= u64::from(b & 0x7f) << shift;
        if b & 0x80 == 0 {
            return Ok(n);
        }
        shift += 7;
    }
}

fn put_var(out: &mut Vec<u8>, mut n: u64) {
    loop {
        let low = u8::try_from(n & 0x7f).unwrap_or(0);
        n >>= 7;
        if n == 0 {
            out.push(low);
            return;
        }
        out.push(low | 0x80);
    }
}

fn decode(bytes: &[u8]) -> Result<Vec<Entry>, String> {
    let mut at = 0;
    let count = var(bytes, &mut at)?;
    let mut entries = Vec::new();
    for _ in 0..count {
        let id = var(bytes, &mut at)?;
        let clock = var(bytes, &mut at)?;
        let len = usize::try_from(var(bytes, &mut at)?).map_err(|e| e.to_string())?;
        let end = at
            .checked_add(len)
            .filter(|e| *e <= bytes.len())
            .ok_or("a presence cut short")?;
        let state = std::str::from_utf8(&bytes[at..end])
            .map_err(|_| "a presence that is not text")?
            .to_owned();
        at = end;
        entries.push(Entry { id, clock, state });
    }
    if at != bytes.len() {
        return Err("bytes after a presence".to_owned());
    }
    Ok(entries)
}

fn encode(entries: &[Entry]) -> Vec<u8> {
    let mut out = Vec::new();
    put_var(&mut out, entries.len() as u64);
    for e in entries {
        put_var(&mut out, e.id);
        put_var(&mut out, e.clock);
        put_var(&mut out, e.state.len() as u64);
        out.extend_from_slice(e.state.as_bytes());
    }
    out
}

fn is_colour(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// A state with its `user` set by the server: the account's name, the
/// colour sent when it is `#rrggbb`, the window's first otherwise. A
/// state that is not an object, nor `null` (a window gone), is dropped.
fn stamp(state: &str, name: &str) -> Option<String> {
    let mut v: Value = serde_json::from_str(state).ok()?;
    if v.is_null() {
        return Some("null".to_owned());
    }
    let fields = v.as_object_mut()?;
    let colour = fields
        .get("user")
        .and_then(|u| u.get("color"))
        .and_then(Value::as_str)
        .filter(|c| is_colour(c))
        .unwrap_or(COLOUR)
        .to_owned();
    fields.insert(
        "user".to_owned(),
        json!({ "name": name, "color": colour, "colorLight": format!("{colour}33") }),
    );
    Some(v.to_string())
}

/// The update `bytes` from `who`, as the room relays it: each state
/// stamped, the clients another account speaks for dropped, at most
/// [`CLIENTS_MOST`] clients per connection. `present` are the room's
/// connections: a claim of one that left is let go. `Err` when the bytes
/// are not a presence.
pub fn stamped(
    bytes: &[u8],
    who: &Sender,
    claims: &mut Claims,
    present: &HashSet<String>,
) -> Result<Vec<u8>, String> {
    let entries = decode(bytes)?;
    claims.retain(|_, (_, c)| present.contains(c));
    let mut out = Vec::new();
    for e in entries {
        let held = claims.values().filter(|(_, c)| c == who.client).count();
        match claims.get_mut(&e.id) {
            Some((account, _)) if account.as_str() != who.account => continue,
            // Already this connection's.
            Some((_, client)) if client.as_str() == who.client => {}
            // The same person's window again on a new connection: it
            // speaks for its client from now on, within its own bound.
            Some((_, client)) => {
                if held >= CLIENTS_MOST {
                    continue;
                }
                who.client.clone_into(client);
            }
            None => {
                if held >= CLIENTS_MOST {
                    continue;
                }
                claims.insert(e.id, (who.account.to_owned(), who.client.to_owned()));
            }
        }
        if let Some(state) = stamp(&e.state, who.name) {
            out.push(Entry {
                id: e.id,
                clock: e.clock,
                state,
            });
        }
    }
    Ok(encode(&out))
}

/// A presence already stamped, each state kept to its `user` alone — who
/// is there, never where their cursor or selection is: what a reader in a
/// note with secret blocks hears, and what the others hear of it (ADR
/// 0087 item 4). A window gone (`null`) stays gone.
pub fn named_only(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let entries = decode(bytes)?
        .into_iter()
        .filter_map(|e| {
            let v: Value = serde_json::from_str(&e.state).ok()?;
            let state = if v.is_null() {
                "null".to_owned()
            } else {
                json!({ "user": v.get("user")? }).to_string()
            };
            Some(Entry {
                id: e.id,
                clock: e.clock,
                state,
            })
        })
        .collect::<Vec<_>>();
    Ok(encode(&entries))
}

/// The most points one ruler holds (a start, a few waypoints, an end).
pub const RULER_POINTS_MOST: usize = 32;

/// A ruler (ADR 0121 item 3) as it is told: the scene it measures on and
/// its points in board units, nothing else of what the window sent. `None`
/// when it is not of that form, or has no scene or points: fails closed.
fn ruler_of(v: &Value) -> Option<Value> {
    let scene = v
        .get("scene")?
        .as_str()
        .filter(|s| !s.is_empty() && s.len() <= 128)?;
    let points = v.get("points")?.as_array()?;
    if points.is_empty() || points.len() > RULER_POINTS_MOST {
        return None;
    }
    let mut kept = Vec::with_capacity(points.len());
    for p in points {
        let xy = p.as_array().filter(|a| a.len() == 2)?;
        let (x, y) = (xy[0].as_f64()?, xy[1].as_f64()?);
        if !x.is_finite() || !y.is_finite() || x.abs() > 1.0e9 || y.abs() > 1.0e9 {
            return None;
        }
        kept.push(json!([x, y]));
    }
    Some(json!({ "scene": scene, "points": kept }))
}

/// Whether every point of a ruler as [`ruler_of`] tells it passes `seen_at`.
fn ruler_seen(r: &Value, seen_at: &dyn Fn([f64; 2]) -> bool) -> bool {
    r.get("points")
        .and_then(Value::as_array)
        .is_some_and(|points| {
            points.iter().all(|p| {
                match (
                    p.get(0).and_then(Value::as_f64),
                    p.get(1).and_then(Value::as_f64),
                ) {
                    (Some(x), Some(y)) => seen_at([x, y]),
                    _ => false,
                }
            })
        })
}

/// "Bring everyone here" (ADR 0121 item 13, T7b) as it is told: a rectangle in
/// board coordinates (`x`, `y`, width, height) and a number that tells one
/// call from the next, and nothing else of what the window sent — never an
/// element's id, a name or a scene: an id a viewer may not see would be told
/// (N-I11). `None` when it is not of that form: fails closed.
fn bring_of(v: &Value) -> Option<Value> {
    let rect = v.get("rect")?.as_array().filter(|a| a.len() == 4)?;
    let mut kept = Vec::with_capacity(4);
    for (i, n) in rect.iter().enumerate() {
        let n = n.as_f64().filter(|n| n.is_finite() && n.abs() <= 1.0e9)?;
        // The width and the height are a size: positive, and not the world.
        if i >= 2 && !(n > 0.0 && n <= 1.0e8) {
            return None;
        }
        kept.push(json!(n));
    }
    let n = v.get("n")?.as_u64().filter(|n| *n < (1_u64 << 53))?;
    Some(json!({ "rect": kept, "n": n }))
}

/// A ping (ADR 0124: a plain ping everyone at the table sees, the
/// maintainer's "alta prioridade" of 2026-11-19) as it is told: the scene it
/// marks, a point in board units and a number that tells one ping from the
/// next — nothing else of what the window sent. Who pinged is the state's
/// own `user`, stamped by the server. `None` when it is not of that form:
/// fails closed.
fn ping_of(v: &Value) -> Option<Value> {
    let scene = v
        .get("scene")?
        .as_str()
        .filter(|s| !s.is_empty() && s.len() <= 128)?;
    let at = v.get("at")?.as_array().filter(|a| a.len() == 2)?;
    let (x, y) = (at[0].as_f64()?, at[1].as_f64()?);
    if !x.is_finite() || !y.is_finite() || x.abs() > 1.0e9 || y.abs() > 1.0e9 {
        return None;
    }
    let n = v.get("n")?.as_u64().filter(|n| *n < (1_u64 << 53))?;
    Some(json!({ "scene": scene, "at": [x, y], "n": n }))
}

/// The most tokens one person targets at once (ADR 0124's T, built
/// 2026-11-21): more is no target list (fails closed).
pub const TARGETS_MOST: usize = 32;

/// A person's targets (ADR 0124: T marks a token as her target, Foundry's
/// *Select Targets*) as they are told: the ids of the tokens, nothing else
/// of what the window sent. `None` when it is not of that form: fails
/// closed. Who targets is the state's own `user`, stamped by the server.
fn targets_of(v: &Value) -> Option<Vec<Value>> {
    let list = v.as_array().filter(|a| a.len() <= TARGETS_MOST)?;
    let mut kept: Vec<Value> = Vec::with_capacity(list.len());
    for x in list {
        let id = x.as_str().filter(|s| !s.is_empty() && s.len() <= 128)?;
        if !kept.iter().any(|k| k.as_str() == Some(id)) {
            kept.push(json!(id));
        }
    }
    Some(kept)
}

/// A presence already stamped, with its `bring` kept only from the game
/// master (`master`) and only in the form `bring_of` tells: from anyone else
/// it is dropped, so a player cannot move the others' cameras, and whatever
/// else it carried (an element's id) goes with it. A `ping`, anyone's, is
/// kept only in the form `ping_of` tells, and `targets` in `targets_of`'s.
pub fn bring_checked(bytes: &[u8], master: bool) -> Result<Vec<u8>, String> {
    let entries = decode(bytes)?
        .into_iter()
        .map(|mut e| {
            if let Ok(mut v) = serde_json::from_str::<Value>(&e.state)
                && let Some(fields) = v.as_object_mut()
            {
                let mut changed = false;
                if let Some(b) = fields.remove("bring") {
                    if master && let Some(ok) = bring_of(&b) {
                        fields.insert("bring".to_owned(), ok);
                    }
                    changed = true;
                }
                if let Some(p) = fields.remove("ping") {
                    if let Some(ok) = ping_of(&p) {
                        fields.insert("ping".to_owned(), ok);
                    }
                    changed = true;
                }
                if let Some(t) = fields.remove("targets") {
                    if let Some(ok) = targets_of(&t) {
                        fields.insert("targets".to_owned(), Value::Array(ok));
                    }
                    changed = true;
                }
                if changed {
                    e.state = v.to_string();
                }
            }
            e
        })
        .collect::<Vec<_>>();
    Ok(encode(&entries))
}

/// A cursor as it is told: its point in board units and its tool (the
/// pointer or the laser). `None` when it is not of that form: fails closed.
fn pointer_of(v: &Value) -> Option<(f64, f64, &'static str)> {
    let (x, y) = (v.get("x")?.as_f64()?, v.get("y")?.as_f64()?);
    if !x.is_finite() || !y.is_finite() || x.abs() > 1.0e9 || y.abs() > 1.0e9 {
        return None;
    }
    let tool = if v.get("tool").and_then(Value::as_str) == Some("laser") {
        "laser"
    } else {
        "pointer"
    };
    Some((x, y, tool))
}

/// A presence already stamped, as a player in a board's shadow is told it: only
/// the fields a board draws — who (`user`), where the pointer is and which
/// button only where `seen_at` says she sees that point,
/// the `selected` ids and the `targets` `keep` names, a `ping` only when `keep`
/// names the scene it is on, and a `ruler` only when `keep` names its scene
/// and `ruler_at` passes every one of its points (Q14: a ruler is told to an
/// account only while what it shows is something that account sees). The
/// two tests differ for the game master: his cursor obeys the scene's *Show
/// my cursor to players*, his ruler, a deliberate act, does not (the
/// maintainer's decision of 2026-12-06). An allowlist, so that a field a window
/// adds later, with the id of an element in it, is never told (ADR 0113
/// section H). A window gone (`null`) stays gone.
pub fn for_player(
    bytes: &[u8],
    keep: &dyn Fn(&str) -> bool,
    seen_at: &dyn Fn([f64; 2]) -> bool,
    ruler_at: &dyn Fn([f64; 2]) -> bool,
) -> Result<Vec<u8>, String> {
    let entries = decode(bytes)?
        .into_iter()
        .map(|mut e| {
            if let Ok(v) = serde_json::from_str::<Value>(&e.state)
                && let Some(fields) = v.as_object()
            {
                let mut out = serde_json::Map::new();
                if let Some(x) = fields.get("user") {
                    out.insert("user".to_owned(), x.clone());
                }
                // The pointer only where she sees (`seen_at`, the
                // maintainer's decision of 2026-11-20, F2): the game
                // master's cursor in a covered room is never told, nor its
                // button. Its point and its tool alone.
                if let Some(p) = fields.get("pointer").and_then(pointer_of)
                    && seen_at([p.0, p.1])
                {
                    out.insert(
                        "pointer".to_owned(),
                        json!({ "x": p.0, "y": p.1, "tool": p.2 }),
                    );
                    if let Some(b) = fields.get("button") {
                        out.insert("button".to_owned(), b.clone());
                    }
                }
                if let Some(list) = fields.get("selected").and_then(Value::as_array) {
                    let kept: Vec<Value> = list
                        .iter()
                        .filter(|x| x.as_str().is_some_and(keep))
                        .cloned()
                        .collect();
                    out.insert("selected".to_owned(), Value::Array(kept));
                }
                // A ruler only on a scene she sees and only when every one of
                // its points is where she sees (`ruler_at`): one start under
                // the fog or outside her sight, and none of it is told —
                // never a cut line, whose end would say where. The game
                // master's *Show my cursor to players* is not asked: a ruler
                // is a deliberate act, not a cursor (decided 2026-12-06).
                if let Some(r) = fields.get("ruler").and_then(ruler_of)
                    && r.get("scene").and_then(Value::as_str).is_some_and(keep)
                    && ruler_seen(&r, ruler_at)
                {
                    out.insert("ruler".to_owned(), r);
                }
                if let Some(b) = fields.get("bring").and_then(bring_of) {
                    out.insert("bring".to_owned(), b);
                }
                // Targets only on the tokens this account is served (as a
                // selection): the id of a token she does not see — hidden,
                // under the fog, outside her sight — is never told her, and
                // no list at all when none is left (an empty one would say
                // that something is targeted).
                if let Some(list) = fields.get("targets").and_then(targets_of) {
                    let kept: Vec<Value> = list
                        .into_iter()
                        .filter(|x| x.as_str().is_some_and(keep))
                        .collect();
                    if !kept.is_empty() {
                        out.insert("targets".to_owned(), Value::Array(kept));
                    }
                }
                // A ping only where it marks a scene this account sees: a
                // point in it and nothing more, however the spot is covered
                // (the game master's choice to ping there).
                if let Some(p) = fields.get("ping").and_then(ping_of)
                    && p.get("scene").and_then(Value::as_str).is_some_and(keep)
                {
                    out.insert("ping".to_owned(), p);
                }
                e.state = Value::Object(out).to_string();
            }
            e
        })
        .collect::<Vec<_>>();
    Ok(encode(&entries))
}

/// A presence with every clock set to nothing: what it tells of each
/// client, and only that. Two frames alike in it tell a window the same
/// thing, however their clocks moved (`collab_players_quiet.rs`).
pub fn unclocked(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut entries = decode(bytes)?;
    for e in &mut entries {
        e.clock = 0;
    }
    Ok(encode(&entries))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn update(entries: &[(u64, &str)]) -> Vec<u8> {
        encode(
            &entries
                .iter()
                .map(|(id, s)| Entry {
                    id: *id,
                    clock: 1,
                    state: (*s).to_owned(),
                })
                .collect::<Vec<_>>(),
        )
    }

    fn states(bytes: &[u8]) -> Vec<(u64, Value)> {
        decode(bytes)
            .unwrap()
            .into_iter()
            .map(|e| (e.id, serde_json::from_str(&e.state).unwrap()))
            .collect()
    }

    fn present(clients: &[&str]) -> HashSet<String> {
        clients.iter().map(|c| (*c).to_owned()).collect()
    }

    const BIA: Sender<'static> = Sender {
        client: "c-bia",
        account: "bia",
        name: "Bia",
    };

    #[test]
    fn a_presence_wears_its_senders_name_whatever_it_says() {
        let mut claims = Claims::new();
        let sent = update(&[(
            7,
            r##"{"user":{"name":"Ana","color":"#2e7d32","colorLight":"x"},"cursor":{"anchor":3}}"##,
        )]);
        let out = stamped(&sent, &BIA, &mut claims, &present(&["c-bia"])).unwrap();
        let got = states(&out);
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].1["user"]["name"], "Bia");
        assert_eq!(got[0].1["user"]["color"], "#2e7d32");
        assert_eq!(got[0].1["user"]["colorLight"], "#2e7d3233");
        assert_eq!(got[0].1["cursor"]["anchor"], 3);
    }

    #[test]
    fn a_colour_that_is_not_one_is_replaced() {
        let mut claims = Claims::new();
        let sent = update(&[(
            7,
            r#"{"user":{"name":"Bia","color":"red;background:url(x)"}}"#,
        )]);
        let out = stamped(&sent, &BIA, &mut claims, &present(&["c-bia"])).unwrap();
        assert_eq!(states(&out)[0].1["user"]["color"], COLOUR);
    }

    #[test]
    fn another_accounts_client_is_not_spoken_for() {
        let mut claims = Claims::new();
        let ana = Sender {
            client: "c-ana",
            account: "ana",
            name: "Ana",
        };
        let room = present(&["c-ana", "c-bia"]);
        stamped(&update(&[(1, "{}")]), &ana, &mut claims, &room).unwrap();
        // Bia sends a presence, and one as Ana's client, and removes it.
        let out = stamped(
            &update(&[(2, "{}"), (1, r#"{"cursor":null}"#)]),
            &BIA,
            &mut claims,
            &room,
        )
        .unwrap();
        assert_eq!(states(&out).iter().map(|s| s.0).collect::<Vec<_>>(), [2]);
        let out = stamped(&update(&[(1, "null")]), &BIA, &mut claims, &room).unwrap();
        assert!(states(&out).is_empty());
        // Ana gone from the room, her client is free again.
        let out = stamped(
            &update(&[(1, "{}")]),
            &BIA,
            &mut claims,
            &present(&["c-bia"]),
        )
        .unwrap();
        assert_eq!(states(&out).len(), 1);
    }

    #[test]
    fn one_connection_speaks_for_a_few_clients_at_most() {
        let mut claims = Claims::new();
        let many: Vec<(u64, &str)> = (0..20).map(|i| (i, "{}")).collect();
        let out = stamped(&update(&many), &BIA, &mut claims, &present(&["c-bia"])).unwrap();
        assert_eq!(states(&out).len(), CLIENTS_MOST);
    }

    /// Found by the fuzz target `presence` on main (2026-10-14): a window
    /// of the same person on another connection took over the first's
    /// clients past the bound, and one connection spoke for more than
    /// `CLIENTS_MOST`.
    #[test]
    fn taking_over_a_persons_clients_keeps_the_bound() {
        let mut claims = Claims::new();
        let other = Sender {
            client: "c-bia-2",
            ..BIA
        };
        let room = present(&["c-bia", "c-bia-2"]);
        let first: Vec<(u64, &str)> = (0..8).map(|i| (i, "{}")).collect();
        let second: Vec<(u64, &str)> = (100..108).map(|i| (i, "{}")).collect();
        stamped(&update(&first), &BIA, &mut claims, &room).unwrap();
        stamped(&update(&second), &other, &mut claims, &room).unwrap();
        // The second window speaks again for its own, and for the first's.
        let both: Vec<(u64, &str)> = (0..8).chain(100..108).map(|i| (i, "{}")).collect();
        stamped(&update(&both), &other, &mut claims, &room).unwrap();
        let held = claims.values().filter(|(_, c)| c == "c-bia-2").count();
        assert!(held <= CLIENTS_MOST, "{held} clients for one connection");
    }

    #[test]
    fn a_reader_hears_who_is_there_and_never_where() {
        let state =
            r##"{"user":{"name":"Ana","color":"#2e7d32"},"cursor":{"anchor":"x","head":"y"}}"##;
        let bytes = encode(&[
            Entry {
                id: 7,
                clock: 3,
                state: state.to_owned(),
            },
            Entry {
                id: 8,
                clock: 1,
                state: "null".to_owned(),
            },
        ]);
        let named = named_only(&bytes).unwrap();
        let back = decode(&named).unwrap();
        assert_eq!(back.len(), 2);
        let kept: Value = serde_json::from_str(&back[0].state).unwrap();
        assert_eq!(
            kept,
            json!({ "user": { "name": "Ana", "color": "#2e7d32" } })
        );
        assert!(!back[0].state.contains("cursor"));
        assert_eq!(back[1].state, "null");
    }

    fn told(state: &str, seen: &[&str]) -> Value {
        let cut = for_player(
            &update(&[(7, state)]),
            &|id| seen.contains(&id),
            &|_| true,
            &|_| true,
        )
        .unwrap();
        states(&cut).remove(0).1
    }

    /// What a player is told of a cursor where she sees only x < 400.
    fn cursor_told(state: &str) -> Value {
        let cut = for_player(&update(&[(7, state)]), &|_| true, &|p| p[0] < 400.0, &|p| {
            p[0] < 400.0
        })
        .unwrap();
        states(&cut).remove(0).1
    }

    #[test]
    fn a_cursor_where_a_player_does_not_see_is_never_told() {
        let got = cursor_told(
            r#"{"user":{"name":"Mestre"},"pointer":{"x":612.25,"y":300,"tool":"pointer"},"button":"down"}"#,
        );
        assert!(
            got.get("pointer").is_none() && got.get("button").is_none(),
            "{got}"
        );
        assert!(!got.to_string().contains("612.25"));
        // Who is there is still told.
        assert_eq!(got["user"]["name"], "Mestre");
    }

    #[test]
    fn a_cursor_where_she_sees_is_told_as_its_point_and_tool_only() {
        let got = cursor_told(
            r#"{"user":{"name":"Mestre"},"pointer":{"x":112.75,"y":100.5,"tool":"laser","id":"zqcanary"},"button":"up"}"#,
        );
        assert_eq!(
            got["pointer"],
            json!({ "x": 112.75, "y": 100.5, "tool": "laser" })
        );
        assert_eq!(got["button"], "up");
        assert!(!got.to_string().contains("zqcanary"));
    }

    #[test]
    fn a_cursor_that_is_not_one_is_dropped() {
        for bad in [
            r#"{"pointer":{"x":"1","y":2}}"#,
            r#"{"pointer":{"x":1}}"#,
            r#"{"pointer":{"x":1e300,"y":2}}"#,
            r#"{"pointer":[1,2]}"#,
        ] {
            assert!(cursor_told(bad).get("pointer").is_none(), "{bad}");
        }
    }

    const RULER: &str = r#"{"user":{"name":"Ana"},"ruler":{"scene":"cena","points":[[10,20],[60.5,20]],"secret":"zqcanary"}}"#;

    #[test]
    fn a_ruler_on_a_scene_a_player_sees_is_told_with_its_scene_and_points_only() {
        let got = told(RULER, &["cena"]);
        assert_eq!(
            got["ruler"],
            json!({ "scene": "cena", "points": [[10.0, 20.0], [60.5, 20.0]] })
        );
        assert!(!got.to_string().contains("zqcanary"));
    }

    #[test]
    fn a_ruler_on_a_scene_a_player_does_not_see_is_never_told() {
        let got = told(RULER, &["outra"]);
        assert!(got.get("ruler").is_none());
        // Who is there is still told.
        assert_eq!(got["user"]["name"], "Ana");
        let all = got.to_string();
        assert!(!all.contains("cena") && !all.contains("zqcanary"));
    }

    #[test]
    fn a_ruler_that_is_not_one_is_dropped_whatever_is_seen() {
        let seen = ["cena", ""];
        for bad in [
            r#"{"ruler":"cena"}"#,
            r#"{"ruler":{"points":[[1,2]]}}"#,
            r#"{"ruler":{"scene":"","points":[[1,2]]}}"#,
            r#"{"ruler":{"scene":"cena","points":[]}}"#,
            r#"{"ruler":{"scene":"cena","points":[[1]]}}"#,
            r#"{"ruler":{"scene":"cena","points":[["a",2]]}}"#,
            r#"{"ruler":{"scene":"cena","points":[[1e300,2]]}}"#,
            r#"{"ruler":{"scene":["cena"],"points":[[1,2]]}}"#,
        ] {
            assert!(told(bad, &seen).get("ruler").is_none(), "{bad}");
        }
        let many: Vec<String> = (0..=RULER_POINTS_MOST)
            .map(|i| format!("[{i},0]"))
            .collect();
        let long = format!(
            r#"{{"ruler":{{"scene":"cena","points":[{}]}}}}"#,
            many.join(",")
        );
        assert!(told(&long, &seen).get("ruler").is_none());
    }

    #[test]
    fn bytes_that_are_not_a_presence_are_refused() {
        let mut claims = Claims::new();
        let room = present(&["c-bia"]);
        assert!(stamped(&[1], &BIA, &mut claims, &room).is_err());
        assert!(stamped(&[0xff; 12], &BIA, &mut claims, &room).is_err());
        assert!(stamped(&[1, 1, 1, 9, b'{'], &BIA, &mut claims, &room).is_err());
        // An empty one is a presence, relayed empty.
        assert_eq!(stamped(&[0], &BIA, &mut claims, &room).unwrap(), [0]);
        // An id past 53 bits is only a number here.
        let big = update(&[(u64::MAX, "{}")]);
        assert_eq!(
            states(&stamped(&big, &BIA, &mut claims, &room).unwrap())[0].0,
            u64::MAX
        );
    }

    const BRING: &str = r#"{"user":{"name":"Ana"},"bring":{"rect":[10,20,300.5,200],"n":7,"id":"zqcanary","scene":"zqscene"}}"#;

    #[test]
    fn a_bring_is_a_rectangle_and_a_number_and_nothing_else() {
        let got = told(BRING, &[]);
        assert_eq!(
            got["bring"],
            json!({ "rect": [10.0, 20.0, 300.5, 200.0], "n": 7 })
        );
        assert!(!got.to_string().contains("zqcanary") && !got.to_string().contains("zqscene"));
    }

    #[test]
    fn a_bring_that_is_not_one_is_dropped() {
        for bad in [
            r#"{"bring":"here"}"#,
            r#"{"bring":{"rect":[1,2,3],"n":1}}"#,
            r#"{"bring":{"rect":[1,2,0,3],"n":1}}"#,
            r#"{"bring":{"rect":[1,2,-5,3],"n":1}}"#,
            r#"{"bring":{"rect":[1e300,2,3,3],"n":1}}"#,
            r#"{"bring":{"rect":["a",2,3,3],"n":1}}"#,
            r#"{"bring":{"rect":[1,2,3,3]}}"#,
            r#"{"bring":{"rect":[1,2,3,3],"n":-1}}"#,
            r#"{"bring":{"rect":[1,2,3,3],"n":1.5}}"#,
        ] {
            assert!(told(bad, &[]).get("bring").is_none(), "{bad}");
            let cut = bring_checked(&update(&[(7, bad)]), true).unwrap();
            assert!(states(&cut)[0].1.get("bring").is_none(), "{bad}");
        }
    }

    #[test]
    fn only_the_game_masters_bring_is_relayed() {
        let from_master = bring_checked(&update(&[(7, BRING)]), true).unwrap();
        let got = &states(&from_master)[0].1;
        assert_eq!(
            got["bring"],
            json!({ "rect": [10.0, 20.0, 300.5, 200.0], "n": 7 })
        );
        assert_eq!(got["user"]["name"], "Ana");
        let from_player = bring_checked(&update(&[(7, BRING)]), false).unwrap();
        let got = &states(&from_player)[0].1;
        assert!(got.get("bring").is_none(), "{got}");
        assert!(!got.to_string().contains("zqcanary"));
        assert_eq!(got["user"]["name"], "Ana");
    }

    const TARGETS: &str =
        r#"{"user":{"name":"Mestre"},"targets":["t-open","zqhidden","t-open"],"zqextra":1}"#;

    #[test]
    fn targets_are_told_only_on_the_tokens_she_is_served() {
        let got = told(TARGETS, &["t-open"]);
        assert_eq!(got["targets"], json!(["t-open"]));
        assert!(!got.to_string().contains("zqhidden"), "{got}");
        // None of them served: no list at all.
        let got = told(TARGETS, &["outra"]);
        assert!(got.get("targets").is_none(), "{got}");
        assert_eq!(got["user"]["name"], "Mestre");
    }

    #[test]
    fn targets_that_are_not_a_list_of_ids_are_dropped() {
        for bad in [
            r#"{"targets":"t-open"}"#,
            r#"{"targets":[1]}"#,
            r#"{"targets":[""]}"#,
            r#"{"targets":[["t-open"]]}"#,
            r#"{"targets":{"t-open":true}}"#,
        ] {
            assert!(told(bad, &["t-open"]).get("targets").is_none(), "{bad}");
            let cut = bring_checked(&update(&[(7, bad)]), true).unwrap();
            assert!(states(&cut)[0].1.get("targets").is_none(), "{bad}");
        }
        let many: Vec<String> = (0..=TARGETS_MOST).map(|i| format!("\"t{i}\"")).collect();
        let long = format!(r#"{{"targets":[{}]}}"#, many.join(","));
        let cut = bring_checked(&update(&[(7, &long)]), true).unwrap();
        assert!(states(&cut)[0].1.get("targets").is_none());
        // Anyone's targets reach the whole board, each id once.
        let cut = bring_checked(&update(&[(7, TARGETS)]), false).unwrap();
        assert_eq!(states(&cut)[0].1["targets"], json!(["t-open", "zqhidden"]));
    }

    const PING: &str = r#"{"user":{"name":"Ana"},"ping":{"scene":"cena","at":[120.5,-40],"n":3,"id":"zqcanary","name":"zqnote"}}"#;

    #[test]
    fn a_ping_in_a_scene_a_player_sees_is_told_as_its_scene_a_point_and_a_number() {
        let got = told(PING, &["cena"]);
        assert_eq!(
            got["ping"],
            json!({ "scene": "cena", "at": [120.5, -40.0], "n": 3 })
        );
        assert!(!got.to_string().contains("zqcanary") && !got.to_string().contains("zqnote"));
    }

    #[test]
    fn a_ping_in_a_scene_a_player_does_not_see_is_never_told() {
        let got = told(PING, &["outra"]);
        assert!(got.get("ping").is_none(), "{got}");
        assert!(!got.to_string().contains("cena"));
    }

    #[test]
    fn a_ping_that_is_not_one_is_dropped_whatever_is_seen() {
        for bad in [
            r#"{"ping":"cena"}"#,
            r#"{"ping":{"at":[1,2],"n":1}}"#,
            r#"{"ping":{"scene":"","at":[1,2],"n":1}}"#,
            r#"{"ping":{"scene":["cena"],"at":[1,2],"n":1}}"#,
            r#"{"ping":{"scene":"cena","at":[1],"n":1}}"#,
            r#"{"ping":{"scene":"cena","at":["a",2],"n":1}}"#,
            r#"{"ping":{"scene":"cena","at":[1e300,2],"n":1}}"#,
            r#"{"ping":{"scene":"cena","at":[1,2]}}"#,
            r#"{"ping":{"scene":"cena","at":[1,2],"n":-1}}"#,
            r#"{"ping":{"scene":"cena","at":[1,2],"n":1.5}}"#,
        ] {
            assert!(told(bad, &["cena"]).get("ping").is_none(), "{bad}");
            let cut = bring_checked(&update(&[(7, bad)]), false).unwrap();
            assert!(states(&cut)[0].1.get("ping").is_none(), "{bad}");
        }
    }

    #[test]
    fn anyones_ping_is_relayed_to_the_whole_board_as_a_point_only() {
        // A player pings as well as the game master (ADR 0124: a plain ping
        // for everyone), and what she sent past the point is not told.
        for master in [false, true] {
            let cut = bring_checked(&update(&[(7, PING)]), master).unwrap();
            let got = &states(&cut)[0].1;
            assert_eq!(
                got["ping"],
                json!({ "scene": "cena", "at": [120.5, -40.0], "n": 3 })
            );
            assert!(!got.to_string().contains("zqcanary"), "{got}");
        }
    }
}
