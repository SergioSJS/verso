// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The merge by block (ADR 0122) held to its cases and its properties
//! (Consequences): the split is its input; edits of different blocks both
//! apply; one block changed on both sides is a callout holding both
//! versions verbatim; nothing is lost and nothing comes twice.

use proptest::prelude::*;

use super::blocks::{Kind, Labels, Origin, Refused, merge, merges_by_block, split};

pub(super) fn labels() -> Labels {
    Labels {
        title: "Both changed this block (2026-11-15 14:32)".to_owned(),
        there: "From the server: Ana, MacBook".to_owned(),
        here: "From this device: iPhone".to_owned(),
        deleted: "deleted on this side".to_owned(),
        kept: "(kept in the properties)".to_owned(),
    }
}

fn note(base: &str, here: &str, there: &str) -> Result<String, Refused> {
    merge(
        Kind::Note,
        base.as_bytes(),
        here.as_bytes(),
        there.as_bytes(),
        &labels(),
    )
    .map(|m| String::from_utf8(m.bytes).unwrap())
}

/// One case: the base, this device's version, the server's, and the
/// result expected (`Err`: the copy, and why).
pub(super) struct Case {
    pub(super) name: &'static str,
    pub(super) kind: Kind,
    pub(super) base: &'static str,
    pub(super) here: &'static str,
    pub(super) there: &'static str,
    pub(super) merged: Result<&'static str, Refused>,
}

pub(super) const CASES: &[Case] = &[
    Case {
        name: "two paragraphs, one edited on each side",
        kind: Kind::Note,
        base: "# Nota\n\num\n\ndois\n\ntrês\n",
        here: "# Nota\n\num, daqui\n\ndois\n\ntrês\n",
        there: "# Nota\n\num\n\ndois\n\ntrês, de lá\n",
        merged: Ok("# Nota\n\num, daqui\n\ndois\n\ntrês, de lá\n"),
    },
    Case {
        name: "adjacent list items, one edited on each side",
        kind: Kind::Note,
        base: "- [ ] pão\n- [ ] leite\n- [ ] café\n",
        here: "- [x] pão\n- [ ] leite\n- [ ] café\n",
        there: "- [ ] pão\n- [x] leite\n- [ ] café\n",
        merged: Ok("- [x] pão\n- [x] leite\n- [ ] café\n"),
    },
    Case {
        name: "a paragraph appended here, the last one edited there",
        kind: Kind::Note,
        base: "# A\n\nfim\n",
        here: "# A\n\nfim\n\nmais daqui\n",
        there: "# A\n\nfim, de lá\n",
        merged: Ok("# A\n\nfim, de lá\n\nmais daqui\n"),
    },
    Case {
        name: "both inserted after the same heading: the server's first",
        kind: Kind::Note,
        base: "# A\n\n# B\n",
        here: "# A\n\ndaqui\n\n# B\n",
        there: "# A\n\nde lá\n\n# B\n",
        merged: Ok("# A\n\nde lá\n\ndaqui\n\n# B\n"),
    },
    Case {
        name: "the same edit on both sides, once",
        kind: Kind::Note,
        base: "a\n\nb\n",
        here: "a\n\nB\n",
        there: "a\n\nB\n",
        merged: Ok("a\n\nB\n"),
    },
    Case {
        name: "one paragraph changed on both: a callout with both versions",
        kind: Kind::Note,
        base: "# Plano\n\nfazer\n\nfim\n",
        here: "# Plano\n\nfazer agora\n\nfim\n",
        there: "# Plano\n\nfazer amanhã\nsem falta\n\nfim\n",
        merged: Ok(
            "# Plano\n\n> [!conflict] Both changed this block (2026-11-15 14:32)\n> **From the server: Ana, MacBook**\n>\n> fazer amanhã\n> sem falta\n>\n> **From this device: iPhone**\n>\n> fazer agora\n\nfim\n",
        ),
    },
    Case {
        name: "deleted here, changed there: a callout that says so",
        kind: Kind::Note,
        base: "a\n\nb\n\nc\n",
        here: "a\n\nc\n",
        there: "a\n\nb, de lá\n\nc\n",
        merged: Ok(
            "a\n\n> [!conflict] Both changed this block (2026-11-15 14:32)\n> **From the server: Ana, MacBook**\n>\n> b, de lá\n>\n> **From this device: iPhone**\n>\n> *deleted on this side*\n\nc\n",
        ),
    },
    Case {
        name: "the other edits merged around a conflict",
        kind: Kind::Note,
        base: "um\n\ndois\n\ntrês\n",
        here: "um, daqui\n\ndois A\n\ntrês\n",
        there: "um\n\ndois B\n\ntrês, de lá\n",
        merged: Ok(
            "um, daqui\n\n> [!conflict] Both changed this block (2026-11-15 14:32)\n> **From the server: Ana, MacBook**\n>\n> dois B\n>\n> **From this device: iPhone**\n>\n> dois A\n\ntrês, de lá\n",
        ),
    },
    Case {
        name: "a property changed on each side",
        kind: Kind::Note,
        base: "---\nstatus: a fazer\ntags: [x]\n---\n# N\n",
        here: "---\nstatus: feito\ntags: [x]\n---\n# N\n",
        there: "---\nstatus: a fazer\ntags: [x, y]\n---\n# N\n",
        merged: Ok("---\nstatus: feito\ntags: [x, y]\n---\n# N\n"),
    },
    Case {
        name: "a property added on each side: the server's first",
        kind: Kind::Note,
        base: "---\ntitle: A\n---\ntexto\n",
        here: "---\ntitle: A\n# quando\ndue: 2026-11-20\n---\ntexto\n",
        there: "---\ntitle: A\nowner: \"Ana\"\n---\ntexto\n",
        merged: Ok("---\ntitle: A\nowner: \"Ana\"\n# quando\ndue: 2026-11-20\n---\ntexto\n"),
    },
    Case {
        name: "a property and the body, apart",
        kind: Kind::Note,
        base: "---\nstatus: a\n---\n\num\n\ndois\n",
        here: "---\nstatus: b\n---\n\num\n\ndois\n",
        there: "---\nstatus: a\n---\n\num\n\ndois, de lá\n",
        merged: Ok("---\nstatus: b\n---\n\num\n\ndois, de lá\n"),
    },
    Case {
        name: "one property changed on both: the server's kept, both in a callout",
        kind: Kind::Note,
        base: "---\nstatus: a\nn: 1\n---\n\ntexto\n",
        here: "---\nstatus: b\nn: 1\n---\n\ntexto\n",
        there: "---\nstatus: c\nn: 1\n---\n\ntexto\n",
        merged: Ok(
            "---\nstatus: c\nn: 1\n---\n\n> [!conflict] Both changed this block (2026-11-15 14:32)\n> **From the server: Ana, MacBook** (kept in the properties)\n>\n> ```yaml\n> status: c\n> ```\n>\n> **From this device: iPhone**\n>\n> ```yaml\n> status: b\n> ```\n\ntexto\n",
        ),
    },
    Case {
        name: "a frontmatter that is not a mapping, changed on both: a copy",
        kind: Kind::Note,
        base: "---\n- a\n---\nx\n",
        here: "---\n- b\n---\nx\n",
        there: "---\n- c\n---\nx\n",
        merged: Err(Refused::Frontmatter),
    },
    Case {
        name: "a key twice is not merged by key",
        kind: Kind::Note,
        base: "---\na: 1\na: 2\n---\nx\n",
        here: "---\na: 3\na: 2\n---\nx\n",
        there: "---\na: 1\na: 4\n---\nx\n",
        merged: Err(Refused::Frontmatter),
    },
    Case {
        name: "line ends kept: CRLF on all three",
        kind: Kind::Note,
        base: "a\r\n\r\nb\r\n",
        here: "a!\r\n\r\nb\r\n",
        there: "a\r\n\r\nb?\r\n",
        merged: Ok("a!\r\n\r\nb?\r\n"),
    },
    Case {
        name: "CRLF here, LF there: a copy",
        kind: Kind::Note,
        base: "a\n\nb\n",
        here: "a!\r\n\r\nb\r\n",
        there: "a\n\nb?\n",
        merged: Err(Refused::LineEnds),
    },
    Case {
        name: "a fenced block is one block: blank lines inside it",
        kind: Kind::Note,
        base: "```\num\n\ndois\n```\n\nfim\n",
        here: "```\num\n\ndois!\n```\n\nfim\n",
        there: "```\num\n\ndois\n```\n\nfim!\n",
        merged: Ok("```\num\n\ndois!\n```\n\nfim!\n"),
    },
    Case {
        name: "the last line without a newline, both appended there: on lines of their own",
        kind: Kind::Note,
        base: "a\n\nb\n",
        here: "a\n\nb\n\nc",
        there: "a\n\nb\n\nd",
        merged: Ok("a\n\nb\n\nd\n\nc"),
    },
    Case {
        name: "a moved block against its edit: a callout",
        kind: Kind::Note,
        base: "a\n\nb\n\nc\n",
        here: "b\n\na\n\nc\n",
        there: "a!\n\nb\n\nc\n",
        merged: Ok(
            "> [!conflict] Both changed this block (2026-11-15 14:32)\n> **From the server: Ana, MacBook**\n>\n> a!\n>\n> **From this device: iPhone**\n>\n> *deleted on this side*\n\nb\n\na\n\nc\n",
        ),
    },
    Case {
        name: "a base: one key changed on each side",
        kind: Kind::Base,
        base: "filters:\n  and:\n    - file.hasTag(\"x\")\nviews:\n  - type: table\n    name: Tudo\n",
        here: "filters:\n  and:\n    - file.hasTag(\"y\")\nviews:\n  - type: table\n    name: Tudo\n",
        there: "filters:\n  and:\n    - file.hasTag(\"x\")\nviews:\n  - type: cards\n    name: Tudo\n",
        merged: Ok(
            "filters:\n  and:\n    - file.hasTag(\"y\")\nviews:\n  - type: cards\n    name: Tudo\n",
        ),
    },
    Case {
        name: "a base: a key added on each side, the server's first",
        kind: Kind::Base,
        base: "views:\n  - type: table\n",
        here: "views:\n  - type: table\nformulas:\n  x: 1\n",
        there: "views:\n  - type: table\nproperties:\n  a: {}",
        merged: Ok("views:\n  - type: table\nproperties:\n  a: {}\nformulas:\n  x: 1\n"),
    },
    Case {
        name: "a base: one key changed on both, a copy",
        kind: Kind::Base,
        base: "views:\n  - type: table\n",
        here: "views:\n  - type: cards\n",
        there: "views:\n  - type: list\n",
        merged: Err(Refused::Keys),
    },
];

#[test]
fn the_cases() {
    for c in CASES {
        let got = merge(
            c.kind,
            c.base.as_bytes(),
            c.here.as_bytes(),
            c.there.as_bytes(),
            &labels(),
        )
        .map(|m| String::from_utf8(m.bytes).unwrap());
        assert_eq!(got.as_deref().map_err(|e| *e), c.merged, "{}", c.name);
    }
}

#[test]
fn counts_and_marks() {
    let m = merge(
        Kind::Note,
        b"um\n\ndois\n\ntr\xc3\xaas\n",
        b"um, daqui\n\ndois A\n\ntr\xc3\xaas\n",
        b"um\n\ndois B\n\ntr\xc3\xaas, de l\xc3\xa1\n",
        &labels(),
    )
    .unwrap();
    assert_eq!((m.here, m.there, m.conflicts), (1, 1, 1));
    let origins: Vec<Origin> = m.marks.iter().map(|k| k.origin).collect();
    assert_eq!(origins, [Origin::Here, Origin::Conflict, Origin::There]);
    let here = &m.bytes[m.marks[0].start..m.marks[0].end];
    assert_eq!(here, b"um, daqui\n");
}

#[test]
fn bounds_and_text() {
    let big = "a\n".repeat(super::blocks::MAX_BYTES / 2 + 1);
    assert_eq!(note(&big, "x", "y"), Err(Refused::TooLarge));
    let many = "- a\n".repeat(super::blocks::MAX_BLOCKS + 1);
    assert_eq!(note(&many, "x", "y"), Err(Refused::TooManyBlocks));
    assert_eq!(
        merge(Kind::Note, b"a", b"\xff", b"b", &labels()),
        Err(Refused::NotText)
    );
    assert_eq!(note("a\r\nb\n", "x", "y"), Err(Refused::LineEnds));
    // Past ten thousand edits the diff stops.
    let base: String = (0..12_000).map(|i| format!("- {i}\n")).collect();
    let here: String = (0..12_000).map(|i| format!("- h{i}\n")).collect();
    assert_eq!(note(&base, &here, &base), Err(Refused::TooManyEdits));
}

#[test]
fn which_files_merge() {
    assert_eq!(merges_by_block("a/Nota.md"), Some(Kind::Note));
    assert_eq!(merges_by_block("Nota.MD"), Some(Kind::Note));
    assert_eq!(merges_by_block("Tudo.base"), Some(Kind::Base));
    assert_eq!(merges_by_block("x/Tudo.BASE"), Some(Kind::Base));
    assert_eq!(merges_by_block("board.canvas"), Some(Kind::Board));
    assert_eq!(merges_by_block("a/Mapa.CANVAS"), Some(Kind::Board));
    assert_eq!(merges_by_block("list.txt"), None);
    assert_eq!(merges_by_block(".md"), None);
    assert_eq!(merges_by_block("base"), None);
}

#[test]
fn the_splitters_blocks() {
    let text = "---\na: 1\n---\n# T\npara\nlazy\n- item\n  more\n  - sub\n\n\n```\nx\n\ny\n```\n$$\nm\n$$\n%% c %%\n> q\n> q2\n\nend";
    let s = split(text.as_bytes());
    assert!(s.front);
    let got: Vec<&str> = s
        .blocks
        .iter()
        .map(|b| std::str::from_utf8(b).unwrap())
        .collect();
    assert_eq!(
        got,
        [
            "---\na: 1\n---\n",
            "# T\n",
            "para\nlazy\n",
            "- item\n  more\n",
            "  - sub\n",
            "\n\n",
            "```\nx\n\ny\n```\n",
            "$$\nm\n$$\n",
            "%% c %%\n",
            "> q\n> q2\n",
            "\n",
            "end",
        ]
    );
}

/// A note of distinct blocks, each after a blank line: headings,
/// paragraphs, list items, a fence.
fn doc(kinds: &[u8]) -> Vec<String> {
    kinds
        .iter()
        .enumerate()
        .map(|(i, k)| match k % 4 {
            0 => format!("# Título {i}\n"),
            1 => format!("Parágrafo {i}\ncom duas linhas\n"),
            2 => format!("- item {i}\n"),
            _ => format!("```\ncódigo {i}\n```\n"),
        })
        .collect()
}

fn joined(blocks: &[String]) -> String {
    blocks.iter().map(|b| format!("{b}\n")).collect()
}

proptest! {
    /// Whatever the bytes — CRLF, no final newline, a BOM, binary — the
    /// blocks put back together are the input.
    #[test]
    fn the_split_is_its_input(bytes in proptest::collection::vec(any::<u8>(), 0..400)) {
        prop_assert_eq!(split(&bytes).blocks.concat(), bytes);
    }

    #[test]
    fn the_split_of_text_is_its_input(text in "(\u{feff})?([-#>`$%*0-9. a-z\t]{0,12}(\r?\n)?){0,30}") {
        prop_assert_eq!(split(text.as_bytes()).blocks.concat(), text.as_bytes());
    }

    /// Edits of different blocks, one set on each side: both applied,
    /// nothing else changed — nothing lost, nothing twice.
    #[test]
    fn edits_of_different_blocks_both_apply(
        kinds in proptest::collection::vec(0u8..4, 2..14),
        picks in proptest::collection::vec(0u8..3, 14),
    ) {
        let base = doc(&kinds);
        let (mut here, mut there, mut want) = (base.clone(), base.clone(), base.clone());
        for (i, p) in picks.iter().take(base.len()).enumerate() {
            match p {
                1 => {
                    here[i] = format!("Daqui {i}\n");
                    want[i].clone_from(&here[i]);
                }
                2 => {
                    there[i] = format!("De lá {i}\n");
                    want[i].clone_from(&there[i]);
                }
                _ => {}
            }
        }
        let got = note(&joined(&base), &joined(&here), &joined(&there));
        prop_assert_eq!(got, Ok(joined(&want)));
    }

    /// One block changed differently on both sides: the rest merged, and
    /// both versions, verbatim, in one callout; no line of either side lost.
    #[test]
    fn one_block_changed_on_both_is_a_callout_with_both(
        kinds in proptest::collection::vec(0u8..4, 1..10),
        at in 0usize..10,
    ) {
        let base = doc(&kinds);
        let at = at % base.len();
        let (mut here, mut there) = (base.clone(), base.clone());
        here[at] = format!("Daqui {at}\nsegunda daqui\n");
        there[at] = format!("De lá {at}\n");
        let m = merge(Kind::Note, joined(&base).as_bytes(), joined(&here).as_bytes(), joined(&there).as_bytes(), &labels()).unwrap();
        prop_assert_eq!(m.conflicts, 1);
        let text = String::from_utf8(m.bytes).unwrap();
        let callout = format!(
            "> [!conflict] {}\n> **{}**\n>\n> De lá {at}\n>\n> **{}**\n>\n> Daqui {at}\n> segunda daqui\n",
            labels().title, labels().there, labels().here
        );
        prop_assert!(text.contains(&callout), "{}", text);
        for (i, b) in base.iter().enumerate() {
            if i != at {
                prop_assert_eq!(text.matches(b.as_str()).count(), 1, "{}", text);
            }
        }
    }

    /// No change on one side: the other side's version, exactly.
    #[test]
    fn one_side_unchanged_is_the_other(
        kinds in proptest::collection::vec(0u8..4, 0..10),
        other in proptest::collection::vec(0u8..4, 0..10),
    ) {
        let (b, r) = (joined(&doc(&kinds)), joined(&doc(&other)));
        prop_assert_eq!(note(&b, &b, &r), Ok(r.clone()));
        prop_assert_eq!(note(&b, &r, &b), Ok(r));
    }

    /// Whatever two sides did, the result holds only lines of the three
    /// versions, the joining newline and the callouts' own lines; and every
    /// line either side wrote is in it, plain or quoted.
    #[test]
    fn made_only_of_the_inputs(
        base in "([a-c# -]{0,4}\n){0,12}",
        here in "([a-c# -]{0,4}\n){0,12}",
        there in "([a-c# -]{0,4}\n){0,12}",
    ) {
        let Ok(m) = merge(Kind::Note, base.as_bytes(), here.as_bytes(), there.as_bytes(), &labels()) else {
            return Ok(());
        };
        let text = String::from_utf8(m.bytes).unwrap();
        let ours: Vec<&str> = base.lines().chain(here.lines()).chain(there.lines()).collect();
        for line in text.lines() {
            let plain = ours.contains(&line) || line.is_empty();
            let framing = line.starts_with('>');
            prop_assert!(plain || framing, "{:?} in {:?}", line, text);
        }
        if m.conflicts == 0 {
            prop_assert!(!text.contains("[!conflict]"));
        }
        // A line one side added (none like it in the base) is never lost.
        for line in here.lines().chain(there.lines()) {
            if line.trim().is_empty() || base.lines().any(|b| b == line) {
                continue;
            }
            let kept = text.lines().any(|l| l == line || l == format!("> {line}"));
            prop_assert!(kept, "{:?} lost from {:?}", line, text);
        }
    }
}

/// The cases the browser's copy (`app/ui/src/web/offline/blocks.ts`) is
/// held to, in `sync-vectors.json` (`vectors.rs`): the cases above, and
/// notes edited at random on both sides — headings, paragraphs, list items,
/// a frontmatter, CRLF — with what this merge answers, counts and marks.
pub(super) fn vector_cases() -> Vec<serde_json::Value> {
    use serde_json::json;
    let answer = |kind: Kind, base: &str, here: &str, there: &str| {
        let k = if kind == Kind::Note { "note" } else { "base" };
        match merge(
            kind,
            base.as_bytes(),
            here.as_bytes(),
            there.as_bytes(),
            &labels(),
        ) {
            Ok(m) => json!({
                "kind": k, "base": base, "here": here, "there": there,
                "merged": String::from_utf8_lossy(&m.bytes),
                "counts": [m.here, m.there, m.conflicts],
                "marks": m.marks.iter().map(|x| json!([x.start, x.end, format!("{:?}", x.origin).to_lowercase()])).collect::<Vec<_>>(),
            }),
            Err(why) => {
                json!({"kind": k, "base": base, "here": here, "there": there, "refused": why.code()})
            }
        }
    };
    let mut out: Vec<serde_json::Value> = CASES
        .iter()
        .map(|c| answer(c.kind, c.base, c.here, c.there))
        .collect();
    let mut seed: u64 = 0x5eed_0122;
    let mut next = move |n: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        usize::try_from(seed % n as u64).unwrap_or(0)
    };
    let pieces = [
        "# Título\n",
        "Um parágrafo\n",
        "- item\n",
        "- [ ] tarefa\n",
        "  - dentro\n",
        "\n",
        "> citação\n",
        "```\ncódigo\n```\n",
        "texto sem fim",
        "1. um\n",
    ];
    for i in 0..160 {
        let len = 1 + next(8);
        let mut base: Vec<String> = (0..len)
            .map(|j| {
                let p = pieces[next(pieces.len())];
                if p == "\n" {
                    p.to_owned()
                } else {
                    format!("{}{j}\n\n", p.trim_end_matches('\n'))
                }
            })
            .collect();
        if i % 5 == 0 {
            base.insert(0, "---\nstatus: a\ntags: [x]\n---\n".to_owned());
        }
        let edit = |doc: &mut Vec<String>, who: &str, next: &mut dyn FnMut(usize) -> usize| {
            for _ in 0..1 + next(3) {
                let at = next(doc.len() + 1);
                match next(4) {
                    0 if at < doc.len() => doc[at] = format!("{who} mudou {at}\n\n"),
                    1 if at < doc.len() => {
                        doc.remove(at);
                    }
                    2 if at < doc.len() && doc[at].starts_with("---") => {
                        doc[at] = doc[at].replace("status: a", &format!("status: {who}"));
                    }
                    _ => doc.insert(at, format!("{who} pôs {at}\n\n")),
                }
            }
        };
        let (mut here, mut there) = (base.clone(), base.clone());
        edit(&mut here, "aqui", &mut next);
        edit(&mut there, "lá", &mut next);
        let (mut b, mut h, mut t) = (base.concat(), here.concat(), there.concat());
        if i % 7 == 0 {
            (b, h, t) = (
                b.replace('\n', "\r\n"),
                h.replace('\n', "\r\n"),
                t.replace('\n', "\r\n"),
            );
        }
        out.push(answer(Kind::Note, &b, &h, &t));
    }
    out
}
