// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A frontmatter, and a `.base` file, merged per top-level key (ADR 0122
//! item 6, Q6 a; Q8 b): a key is a line at column 0 (not `-`, not `#`)
//! with the indented or `- ` lines after it and the comment lines just
//! above it; keys merge by the three-way rule of [`blocks`](super::blocks)
//! — two new keys at one place, the server's first. Only when each of the
//! three versions is a YAML mapping whose keys were found one by one, with
//! no name twice, before and after; never written again from a parse, so
//! quotes, order and spacing stay each person's.
//!
//! A key changed differently on both sides keeps the server's value in the
//! properties, and both values go into a `> [!conflict]` callout just
//! after the frontmatter (chosen in the code: YAML has no place for a
//! callout). A base has no place for one at all: its key in a conflict is
//! a copy.

use super::blocks::{self, Counts, Labels, Merged, Origin, Out, Piece, Refused, merge_units};

/// A YAML text's top-level keys as units, or `None` when it is not one
/// mapping whose keys these lines find (a flow mapping spread over lines,
/// a key twice, a document marker).
pub(super) fn units(yaml: &[u8]) -> Option<Vec<&[u8]>> {
    let text = std::str::from_utf8(yaml).ok()?;
    let ls = blocks::lines(yaml);
    let key_line = |l: &[u8]| {
        let c = blocks::content(l);
        !blocks::blank(l) && !matches!(c.first(), Some(b' ' | b'\t' | b'-' | b'#'))
    };
    let comment = |l: &[u8]| blocks::content(l).first() == Some(&b'#');
    let mut starts = Vec::new();
    let mut names = Vec::new();
    let mut floor = 0;
    for (k, l) in ls.iter().enumerate() {
        let c = blocks::content(l);
        if c.starts_with(b"---") || c.starts_with(b"...") {
            return None;
        }
        if !key_line(l) {
            continue;
        }
        let colon = c.iter().position(|b| *b == b':')?;
        let name = String::from_utf8_lossy(&c[..colon]).trim().to_owned();
        if names.contains(&name) {
            return None;
        }
        names.push(name);
        // The comment lines just above it are its own.
        let mut s = k;
        while s > floor && comment(ls[s - 1]) {
            s -= 1;
        }
        starts.push(s);
        floor = k + 1;
    }
    if verso_dialect::mapping_len(text)? != names.len() {
        return None;
    }
    let mut offsets = vec![0usize];
    for l in &ls {
        offsets.push(offsets.last().copied().unwrap_or(0) + l.len());
    }
    let mut cuts = vec![0];
    cuts.extend(starts.iter().copied().filter(|s| *s > 0));
    cuts.push(ls.len());
    Some(
        cuts.windows(2)
            .map(|w| &yaml[offsets[w[0]]..offsets[w[1]]])
            .filter(|u| !u.is_empty())
            .collect(),
    )
}

/// A frontmatter merged by key: the block, where it came from, the counts,
/// and the callouts that follow it.
pub(super) struct Keyed {
    pub(super) front: Vec<u8>,
    pub(super) origin: Option<Origin>,
    pub(super) counts: Counts,
    pub(super) callouts: Vec<Vec<u8>>,
}

/// The YAML between a frontmatter's delimiters, and its closing line.
fn inner(front: &[u8]) -> Option<(&[u8], &[u8], &[u8])> {
    let ls = blocks::lines(front);
    let open = *ls.first()?;
    let close = *ls.last()?;
    if ls.len() < 2 {
        return None;
    }
    let start = open.len();
    let end = front.len() - close.len();
    Some((open, front.get(start..end)?, close))
}

/// A value fenced as YAML for the callout; an empty one is a deletion.
fn fenced(units: &[&[u8]], eol: &[u8]) -> Vec<u8> {
    let body = units.concat();
    if body.iter().all(u8::is_ascii_whitespace) {
        return Vec::new();
    }
    let mut out = b"```yaml".to_vec();
    out.extend_from_slice(eol);
    out.extend_from_slice(&body);
    if !body.ends_with(b"\n") {
        out.extend_from_slice(eol);
    }
    out.extend_from_slice(b"```");
    out.extend_from_slice(eol);
    out
}

/// Three frontmatter blocks merged by key, or `None` when they are not all
/// mappings found key by key (the frontmatter is then a block like the
/// others).
///
/// # Errors
/// The merged frontmatter would not be such a mapping.
pub(super) fn merge_front(
    base: &[u8],
    here: &[u8],
    there: &[u8],
    eol: &[u8],
    labels: &Labels,
) -> Result<Option<Keyed>, Refused> {
    let (Some((open, ib, cb)), Some((_, ih, ch)), Some((_, it, ct))) =
        (inner(base), inner(here), inner(there))
    else {
        return Ok(None);
    };
    let (Some(ub), Some(uh), Some(ut)) = (units(ib), units(ih), units(it)) else {
        return Ok(None);
    };
    let (pieces, counts) = merge_units(&ub, &uh, &ut)?;
    let mut front = open.to_vec();
    let mut callouts = Vec::new();
    let mut origins = Vec::new();
    for p in pieces {
        match p {
            Piece::Take(us, origin) => {
                origins.push(origin);
                front.extend(us.concat());
            }
            Piece::Conflict(t, h) => {
                origins.push(Some(Origin::Conflict));
                front.extend(t.concat());
                callouts.push(blocks::callout(
                    &fenced(&t, eol),
                    &fenced(&h, eol),
                    labels,
                    true,
                    eol,
                ));
            }
        }
    }
    let close = if ch == cb { ct } else { ch };
    let merged_inner = front.get(open.len()..).unwrap_or_default().to_vec();
    if units(&merged_inner).is_none() {
        return Err(Refused::Frontmatter);
    }
    front.extend_from_slice(close);
    // One origin for the block: the side whose changes it holds.
    let changed: Vec<Origin> = origins.into_iter().flatten().collect();
    let origin = match changed.first() {
        None => None,
        Some(first) if changed.iter().all(|o| o == first) => Some(*first),
        Some(_) => Some(Origin::Both),
    };
    Ok(Some(Keyed {
        front,
        origin,
        counts,
        callouts,
    }))
}

/// Three versions of a base merged by key (Q8 b).
///
/// # Errors
/// [`Refused::Keys`]: a version is not a mapping found key by key, a key
/// changed differently on both sides, or the result would not be one.
pub(super) fn merge_base(
    base: &[u8],
    here: &[u8],
    there: &[u8],
    eol: &[u8],
) -> Result<Merged, Refused> {
    let (Some(ub), Some(uh), Some(ut)) = (units(base), units(here), units(there)) else {
        return Err(Refused::Keys);
    };
    let (pieces, counts) = merge_units(&ub, &uh, &ut)?;
    let mut out = Out::new(eol);
    for p in pieces {
        match p {
            Piece::Take(us, origin) => {
                for u in us {
                    out.push(u, origin);
                }
            }
            Piece::Conflict(..) => return Err(Refused::Keys),
        }
    }
    if units(&out.bytes()).is_none() {
        return Err(Refused::Keys);
    }
    Ok(out.finish(counts))
}
