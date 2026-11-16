// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The merge by element of a board (ADR 0122 B7, Q7 a): its cases, its
//! properties, and the cases the browser's copy is held to
//! (`sync-vectors.json`, `vectors.rs`).

use proptest::prelude::*;

use super::blocks::{Kind, Merged, Origin, Refused, merge};
use super::tests_blocks::labels;
use crate::canvas::{Canvas, Json, Str};

fn s(v: &str) -> Json {
    Json::String(Str::new(v))
}

fn n(v: i64) -> Json {
    Json::Number(v.to_string())
}

fn obj(entries: &[(&str, Json)]) -> Json {
    Json::Object(
        entries
            .iter()
            .map(|(k, v)| ((*k).to_owned(), v.clone()))
            .collect(),
    )
}

fn node(id: &str, x: i64, text: &str) -> Json {
    obj(&[
        ("id", s(id)),
        ("type", s("text")),
        ("text", s(text)),
        ("x", n(x)),
        ("y", n(0)),
        ("width", n(250)),
        ("height", n(60)),
    ])
}

fn edge(id: &str, from: &str, to: &str) -> Json {
    obj(&[("id", s(id)), ("fromNode", s(from)), ("toNode", s(to))])
}

/// A board in Obsidian's layout, as Verso writes one.
fn board(nodes: &[Json], edges: &[Json], drawing: Option<&str>) -> String {
    let mut keys = vec![
        ("nodes".to_owned(), Json::Array(nodes.to_vec())),
        ("edges".to_owned(), Json::Array(edges.to_vec())),
    ];
    if let Some(colour) = drawing {
        let line = obj(&[
            ("id", s("d1")),
            ("type", s("line")),
            ("strokeColor", s(colour)),
        ]);
        keys.push((
            "verso".to_owned(),
            obj(&[("version", n(1)), ("drawing", Json::Array(vec![line]))]),
        ));
    }
    Canvas {
        root: Json::Object(keys),
        trailing: String::new(),
    }
    .write()
}

fn stroke(id: &str, colour: &str) -> Json {
    obj(&[
        ("id", s(id)),
        ("type", s("line")),
        ("strokeColor", s(colour)),
    ])
}

/// A board with Verso's `verso` key as given: its `version` and its drawing
/// (none: no `drawing` key).
fn drawn(version: i64, drawing: Option<&[Json]>) -> String {
    let mut inner = vec![("version", n(version))];
    if let Some(d) = drawing {
        inner.push(("drawing", Json::Array(d.to_vec())));
    }
    Canvas {
        root: obj(&[
            ("nodes", Json::Array(vec![node("a", 0, "A")])),
            ("edges", Json::Array(vec![])),
            ("verso", obj(&inner)),
        ]),
        trailing: String::new(),
    }
    .write()
}

/// The drawing cases: base, this device's, the server's.
fn drawing_cases() -> Vec<(String, String, String)> {
    let (d1, d2) = (stroke("d1", "#000"), stroke("d2", "#000"));
    let base = drawn(1, Some(&[d1.clone(), d2.clone()]));
    vec![
        // Different strokes changed, one added on each side.
        (
            base.clone(),
            drawn(
                1,
                Some(&[stroke("d1", "#f00"), d2.clone(), stroke("h", "#111")]),
            ),
            drawn(
                1,
                Some(&[d1.clone(), stroke("d2", "#0f0"), stroke("t", "#222")]),
            ),
        ),
        // The same stroke changed on both sides apart.
        (
            base.clone(),
            drawn(1, Some(&[stroke("d1", "#f00"), d2.clone()])),
            drawn(1, Some(&[stroke("d1", "#00f"), d2.clone()])),
        ),
        // A drawing added on one side only.
        (
            drawn(1, None),
            drawn(1, Some(std::slice::from_ref(&d1))),
            drawn(1, None),
        ),
        (
            drawn(1, None),
            drawn(1, None),
            drawn(1, Some(std::slice::from_ref(&d1))),
        ),
        // `version` changed on one side, a stroke on the other.
        (
            base.clone(),
            drawn(2, Some(&[d1.clone(), d2.clone()])),
            drawn(1, Some(&[d1.clone(), stroke("d2", "#0f0")])),
        ),
        // A stroke deleted here, an unchanged one there; deleted here and
        // changed there.
        (
            base.clone(),
            drawn(1, Some(std::slice::from_ref(&d2))),
            drawn(1, Some(&[d1.clone(), d2.clone(), stroke("t", "#222")])),
        ),
        (
            base.clone(),
            drawn(1, Some(std::slice::from_ref(&d2))),
            drawn(1, Some(&[stroke("d1", "#00f"), d2.clone()])),
        ),
        // `version` changed on both sides, differently.
        (
            base.clone(),
            drawn(2, Some(&[d1.clone(), d2.clone()])),
            drawn(3, Some(&[d1, d2])),
        ),
    ]
}

#[test]
fn a_drawing_edited_apart_is_merged_by_element() {
    let cases = drawing_cases();
    let (d1, d2) = (stroke("d1", "#000"), stroke("d2", "#000"));
    let (b, h, t) = &cases[0];
    let m = merged(b, h, t).unwrap();
    let want = drawn(
        1,
        Some(&[
            stroke("d1", "#f00"),
            stroke("d2", "#0f0"),
            stroke("t", "#222"),
            stroke("h", "#111"),
        ]),
    );
    assert_eq!(String::from_utf8(m.bytes).unwrap(), want);
    assert_eq!((m.here, m.there), (2, 2));
    // Both contributed inside `verso`: no mark for it.
    assert!(m.marks.is_empty());
    let (b, h, t) = &cases[1];
    assert_eq!(text(merged(b, h, t)), Err(Refused::Element));
    // Added on one side only; and the other way round.
    let (b, h, t) = &cases[2];
    let m = merged(b, h, t).unwrap();
    assert_eq!(String::from_utf8(m.bytes.clone()).unwrap(), *h);
    assert_eq!((m.here, m.there, m.marks.len()), (1, 0, 1));
    assert_eq!(m.marks[0].origin, Origin::Here);
    let (b, h, t) = &cases[3];
    let m = merged(b, h, t).unwrap();
    assert_eq!(String::from_utf8(m.bytes).unwrap(), *t);
    assert_eq!(m.marks[0].origin, Origin::There);
    // `version` here, a stroke there.
    let (b, h, t) = &cases[4];
    let m = merged(b, h, t).unwrap();
    let want = drawn(2, Some(&[d1.clone(), stroke("d2", "#0f0")]));
    assert_eq!(String::from_utf8(m.bytes).unwrap(), want);
    // Deleted here against unchanged there: gone, and what there is new stays.
    let (b, h, t) = &cases[5];
    let m = merged(b, h, t).unwrap();
    let want = drawn(1, Some(&[d2, stroke("t", "#222")]));
    assert_eq!(String::from_utf8(m.bytes).unwrap(), want);
    // Deleted here against changed there: the copy.
    let (b, h, t) = &cases[6];
    assert_eq!(text(merged(b, h, t)), Err(Refused::Element));
    let (b, h, t) = &cases[7];
    assert_eq!(text(merged(b, h, t)), Err(Refused::Element));
}

fn merged(base: &str, here: &str, there: &str) -> Result<Merged, Refused> {
    merge(
        Kind::Board,
        base.as_bytes(),
        here.as_bytes(),
        there.as_bytes(),
        &labels(),
    )
}

fn text(m: Result<Merged, Refused>) -> Result<String, Refused> {
    m.map(|m| String::from_utf8(m.bytes).unwrap_or_default())
}

#[test]
fn edits_of_different_elements_both_apply() {
    let base = board(
        &[node("a", 0, "A"), node("b", 300, "B")],
        &[edge("e", "a", "b")],
        None,
    );
    let here = board(
        &[node("a", 40, "A"), node("b", 300, "B")],
        &[edge("e", "a", "b")],
        None,
    );
    let there = board(
        &[node("a", 0, "A"), node("b", 300, "Bê")],
        &[edge("e", "a", "b")],
        None,
    );
    let m = merged(&base, &here, &there).unwrap();
    let want = board(
        &[node("a", 40, "A"), node("b", 300, "Bê")],
        &[edge("e", "a", "b")],
        None,
    );
    assert_eq!(String::from_utf8(m.bytes.clone()).unwrap(), want);
    assert_eq!((m.here, m.there, m.conflicts), (1, 1, 0));
    // Each mark is the element its side changed, whole.
    let pieces: Vec<(String, Origin)> = m
        .marks
        .iter()
        .map(|k| {
            (
                String::from_utf8(m.bytes[k.start..k.end].to_vec()).unwrap(),
                k.origin,
            )
        })
        .collect();
    assert_eq!(pieces.len(), 2, "{pieces:?}");
    assert!(
        pieces[0].0.contains("\"x\":40") && pieces[0].1 == Origin::Here,
        "{pieces:?}"
    );
    assert!(
        pieces[1].0.contains("Bê") && pieces[1].1 == Origin::There,
        "{pieces:?}"
    );
}

#[test]
fn one_element_changed_apart_on_both_sides_is_the_copy() {
    let base = board(&[node("a", 0, "A")], &[], None);
    let here = board(&[node("a", 10, "A")], &[], None);
    let there = board(&[node("a", 20, "A")], &[], None);
    assert_eq!(text(merged(&base, &here, &there)), Err(Refused::Element));
    // Deleted on one side, changed on the other.
    let gone = board(&[], &[], None);
    assert_eq!(text(merged(&base, &gone, &there)), Err(Refused::Element));
    assert_eq!(text(merged(&base, &here, &gone)), Err(Refused::Element));
    // The same change on both sides: once.
    let m = merged(&base, &here, &here).unwrap();
    assert_eq!(String::from_utf8(m.bytes).unwrap(), here);
    assert_eq!((m.here, m.there), (0, 0));
}

#[test]
fn new_elements_on_both_sides_the_servers_order_then_this_devices() {
    let base = board(&[node("a", 0, "A")], &[], None);
    let here = board(
        &[node("a", 0, "A"), node("h", 1, "daqui")],
        &[edge("eh", "a", "h")],
        None,
    );
    let there = board(&[node("t", 2, "de lá"), node("a", 0, "A")], &[], None);
    let want = board(
        &[
            node("t", 2, "de lá"),
            node("a", 0, "A"),
            node("h", 1, "daqui"),
        ],
        &[edge("eh", "a", "h")],
        None,
    );
    assert_eq!(text(merged(&base, &here, &there)), Ok(want));
    // The same new id on both sides, two different elements: the copy.
    let other = board(&[node("a", 0, "A"), node("h", 9, "outro")], &[], None);
    assert_eq!(text(merged(&base, &here, &other)), Err(Refused::Element));
}

#[test]
fn deletions_on_one_side_go_and_the_drawing_is_one_unit() {
    let base = board(
        &[node("a", 0, "A"), node("b", 1, "B")],
        &[edge("e", "a", "b")],
        Some("#000"),
    );
    let here = board(&[node("a", 0, "A")], &[], Some("#000"));
    let there = board(
        &[node("a", 0, "A"), node("b", 1, "B")],
        &[edge("e", "a", "b")],
        Some("#f00"),
    );
    let want = board(&[node("a", 0, "A")], &[], Some("#f00"));
    let m = merged(&base, &here, &there).unwrap();
    assert_eq!(String::from_utf8(m.bytes).unwrap(), want);
    assert_eq!((m.here, m.there), (2, 1));
    // The drawing changed on both sides: the copy.
    let mine = board(
        &[node("a", 0, "A"), node("b", 1, "B")],
        &[edge("e", "a", "b")],
        Some("#0f0"),
    );
    assert_eq!(text(merged(&base, &mine, &there)), Err(Refused::Element));
}

#[test]
fn a_board_not_read_element_by_element_is_the_copy() {
    let base = board(&[node("a", 0, "A")], &[], None);
    let here = board(&[node("a", 5, "A")], &[], None);
    // Another tool's layout: rewritten only by the person (ADR 0057 point 13).
    let pretty = "{\n  \"nodes\": [],\n  \"edges\": []\n}\n";
    assert_eq!(text(merged(&base, &here, pretty)), Err(Refused::Board));
    assert_eq!(
        text(merged(&base, &here, "não é json")),
        Err(Refused::Board)
    );
    // An element without its id, or an id twice.
    let no_id = board(&[obj(&[("type", s("text"))])], &[], None);
    assert_eq!(text(merged(&base, &here, &no_id)), Err(Refused::Board));
    let twice = board(&[node("a", 0, "A"), node("a", 1, "A")], &[], None);
    assert_eq!(text(merged(&base, &here, &twice)), Err(Refused::Board));
}

/// A random board and a random edit of it, for the properties and the
/// vectors: `seed` picks, `who` names this side's new elements.
fn random_board(next: &mut impl FnMut(usize) -> usize) -> (Vec<Json>, Vec<Json>, Option<String>) {
    let count = 1 + next(5);
    let nodes: Vec<Json> = (0..count)
        .map(|i| {
            node(
                &format!("n{i}"),
                i64::try_from(i * 300).unwrap_or(0),
                &format!("nota {i}"),
            )
        })
        .collect();
    let edges: Vec<Json> = (0..next(3))
        .map(|i| {
            edge(
                &format!("e{i}"),
                &format!("n{}", next(count)),
                &format!("n{}", next(count)),
            )
        })
        .collect();
    let drawing = (next(2) == 0).then(|| "#000".to_owned());
    (nodes, edges, drawing)
}

fn random_edit(
    (mut nodes, mut edges, mut drawing): (Vec<Json>, Vec<Json>, Option<String>),
    who: &str,
    next: &mut impl FnMut(usize) -> usize,
) -> String {
    for k in 0..1 + next(3) {
        match next(6) {
            0 if !nodes.is_empty() => {
                let i = next(nodes.len());
                let id = nodes[i]
                    .get("id")
                    .and_then(Json::as_str)
                    .unwrap_or("x")
                    .to_owned();
                nodes[i] = node(&id, 7, &format!("{who} mudou"));
            }
            1 if !nodes.is_empty() => {
                nodes.remove(next(nodes.len()));
            }
            2 if !edges.is_empty() => {
                edges.remove(next(edges.len()));
            }
            3 if drawing.is_some() => drawing = Some(format!("#{who}")),
            // The same new id on both sides, now and then.
            4 if !nodes
                .iter()
                .any(|x| x.get("id").and_then(Json::as_str) == Some("novo")) =>
            {
                nodes.push(node("novo", 1, &format!("{who} {k}")));
            }
            _ => nodes.push(node(&format!("{who}{k}"), 2, &format!("{who} pôs {k}"))),
        }
    }
    board(&nodes, &edges, drawing.as_deref())
}

proptest! {
    /// One side unchanged: the other side, byte for byte.
    #[test]
    fn one_side_unchanged_gives_the_other(seed in any::<u64>()) {
        let mut x = seed | 1;
        let mut next = move |m: usize| {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            usize::try_from(x % m as u64).unwrap_or(0)
        };
        let b = random_board(&mut next);
        let base = board(&b.0, &b.1, b.2.as_deref());
        let edited = random_edit(b, "aqui", &mut next);
        prop_assert_eq!(text(merged(&base, &base, &edited)), Ok(edited.clone()));
        prop_assert_eq!(text(merged(&base, &edited, &base)), Ok(edited));
    }
}

/// The board cases the browser's `boards.ts` is held to: the cases above
/// and boards edited at random on both sides, with what this merge
/// answers, counts and marks.
pub(super) fn vector_cases() -> Vec<serde_json::Value> {
    use serde_json::json;
    let answer = |base: &str, here: &str, there: &str| match merged(base, here, there) {
        Ok(m) => json!({
            "kind": "board", "base": base, "here": here, "there": there,
            "merged": String::from_utf8_lossy(&m.bytes),
            "counts": [m.here, m.there, m.conflicts],
            "marks": m.marks.iter().map(|x| json!([x.start, x.end, format!("{:?}", x.origin).to_lowercase()])).collect::<Vec<_>>(),
        }),
        Err(why) => {
            json!({"kind": "board", "base": base, "here": here, "there": there, "refused": why.code()})
        }
    };
    let mut x: u64 = 0x5eed_0b07;
    let mut next = move |m: usize| {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        usize::try_from(x % m as u64).unwrap_or(0)
    };
    let mut out = vec![
        answer("{}", "{\"a\":1}", "{\"b\":2}"),
        answer("{\n\t\"nodes\":[]\n}", "não é json", "{}"),
    ];
    for (b, h, t) in drawing_cases() {
        out.push(answer(&b, &h, &t));
    }
    for _ in 0..120 {
        let b = random_board(&mut next);
        let base = board(&b.0, &b.1, b.2.as_deref());
        let here = random_edit(b.clone(), "aqui", &mut next);
        let there = random_edit(b, "lá", &mut next);
        out.push(answer(&base, &here, &there));
    }
    out
}
