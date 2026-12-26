// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A note edited apart on two devices, merged by block (ADR 0122, decided
//! 2026-11-15): the base both sides last agreed on, this device's version
//! and the server's, each cut into *merge blocks* by a small line splitter
//! (Q3 b), each side aligned to the base by a diff over the blocks (Myers),
//! and the two sides' changes applied together. A change on one side only
//! takes that side; the same change on both, once; two changes of
//! different blocks, both; two insertions at one place, both — the
//! server's first (Q5). One block changed differently on both sides is
//! merged with the rest all the same: both versions, one after the other,
//! inside a `> [!conflict]` callout in the note, for the person to resolve
//! by editing (Q4 b). The frontmatter and a `.base` file merge per
//! top-level key ([`keys`](super::keys), Q6 a and Q8 b). No IO: the host
//! hands in the three versions and writes the result.
//!
//! `app/ui/src/web/offline/blocks.ts` writes the same rules in TypeScript
//! for the browser's offline copy (Q10 a), held to the same answers by
//! `app/ui/test/sync-vectors.json`.

use std::collections::HashMap;

use super::keys;

/// The largest version merged (item 12): 4 MiB each.
pub const MAX_BYTES: usize = 4 << 20;
/// The most merge blocks in one version (item 12).
pub const MAX_BLOCKS: usize = 50_000;
/// The diff stops past this many edits (item 12): a copy, its reason said.
pub const MAX_EDITS: usize = 10_000;

/// What a file merges as, by its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// A note (`.md`): by block, its frontmatter by key.
    Note,
    /// A base (`.base`, ADR 0053): by top-level key (Q8 b).
    Base,
    /// A board (`.canvas`, ADR 0057): by element id (Q7 a, B7).
    Board,
}

/// Whether a file merges, and as what: a note, a base or a board, in any
/// case of the extension. Every other file changed on both sides stays a
/// copy.
#[must_use]
pub fn merges_by_block(path: &str) -> Option<Kind> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let ends = |ext: &str| {
        name.len() > ext.len()
            && name
                .get(name.len() - ext.len()..)
                .is_some_and(|e| e.eq_ignore_ascii_case(ext))
    };
    if ends(".md") {
        Some(Kind::Note)
    } else if ends(".base") {
        Some(Kind::Base)
    } else if ends(".canvas") {
        Some(Kind::Board)
    } else {
        None
    }
}

/// The words a conflict's callout carries, in the person's language: the
/// host and the browser make them; the merge only places them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Labels {
    /// The callout's title: what happened, and when.
    pub title: String,
    /// The server's version: who made it there.
    pub there: String,
    /// This device's version: which device.
    pub here: String,
    /// Said in place of a version that deleted the block.
    pub deleted: String,
    /// After [`Labels::there`] in a property's conflict: the server's value
    /// is the one the properties keep.
    pub kept: String,
}

/// Where a stretch of the result came from, for "See what was merged".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    /// This device's change.
    Here,
    /// The server's change.
    There,
    /// The same change on both sides.
    Both,
    /// Both versions of one block, in a conflict callout.
    Conflict,
}

/// A stretch of the result, in bytes, that is not the base's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mark {
    pub start: usize,
    pub end: usize,
    pub origin: Origin,
}

/// Three versions merged.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Merged {
    pub bytes: Vec<u8>,
    /// Blocks (or keys) changed by this device's side alone.
    pub here: usize,
    /// Blocks (or keys) changed by the server's side alone.
    pub there: usize,
    /// Blocks changed differently on both sides: each a callout.
    pub conflicts: usize,
    pub marks: Vec<Mark>,
}

/// Why three versions were not merged: the conflict's copy is made, as
/// before, and the log says this.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// A version over [`MAX_BYTES`].
    TooLarge,
    /// A version over [`MAX_BLOCKS`].
    TooManyBlocks,
    /// The diff stopped past [`MAX_EDITS`].
    TooManyEdits,
    /// A version that is not UTF-8 text.
    NotText,
    /// Mixed line ends in a version, or different ones on two sides.
    LineEnds,
    /// The frontmatter itself is in a conflict, or would not stay one.
    Frontmatter,
    /// A base's key changed differently on both sides: a base has no
    /// place for a callout.
    Keys,
    /// The result did not split into the blocks it was made of.
    Unsplit,
    /// A board's element changed on both sides, or deleted on one and
    /// changed on the other (Q7 a): the whole board is the copy.
    Element,
    /// A board this merge does not read element by element: not JSON, not
    /// in Obsidian's layout (ADR 0057 point 13), an element without its id.
    Board,
}

impl Refused {
    /// The reason as the log and the window name it.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::TooLarge => "too_large",
            Self::TooManyBlocks => "too_many_blocks",
            Self::TooManyEdits => "too_many_edits",
            Self::NotText => "not_text",
            Self::LineEnds => "line_ends",
            Self::Frontmatter => "frontmatter",
            Self::Keys => "same_key",
            Self::Unsplit => "unsplit",
            Self::Element => "same_element",
            Self::Board => "board",
        }
    }
}

// ---- The splitter (Q3 b) ---------------------------------------------------

/// A version cut into merge blocks: their concatenation is the input, byte
/// for byte, whatever the bytes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Split<'a> {
    /// The first block is the frontmatter.
    pub front: bool,
    pub blocks: Vec<&'a [u8]>,
}

/// The lines of `bytes`, each with its line end; the last may have none.
pub(super) fn lines(bytes: &[u8]) -> Vec<&[u8]> {
    let mut out = Vec::new();
    let mut start = 0;
    for (i, b) in bytes.iter().enumerate() {
        if *b == b'\n' {
            out.push(&bytes[start..=i]);
            start = i + 1;
        }
    }
    if start < bytes.len() {
        out.push(&bytes[start..]);
    }
    out
}

/// A line without its line end.
pub(super) fn content(line: &[u8]) -> &[u8] {
    let line = line.strip_suffix(b"\n").unwrap_or(line);
    line.strip_suffix(b"\r").unwrap_or(line)
}

pub(super) fn blank(line: &[u8]) -> bool {
    content(line).iter().all(|b| *b == b' ' || *b == b'\t')
}

/// The line after at most three spaces.
fn indented(line: &[u8]) -> Option<&[u8]> {
    let c = content(line);
    let n = c.iter().take_while(|b| **b == b' ').count();
    (n <= 3).then(|| &c[n..])
}

/// A fence's opening: its character and length.
fn fence_open(line: &[u8]) -> Option<(u8, usize)> {
    let rest = indented(line)?;
    let ch = *rest.first()?;
    if ch != b'`' && ch != b'~' {
        return None;
    }
    let n = rest.iter().take_while(|b| **b == ch).count();
    (n >= 3).then_some((ch, n))
}

fn fence_closes(line: &[u8], (ch, len): (u8, usize)) -> bool {
    let Some(rest) = indented(line) else {
        return false;
    };
    let n = rest.iter().take_while(|b| **b == ch).count();
    n >= len && rest[n..].iter().all(|b| *b == b' ' || *b == b'\t')
}

fn contains(hay: &[u8], needle: &[u8]) -> bool {
    hay.windows(needle.len()).any(|w| w == needle)
}

/// A `$$` or `%%` block's opening: its marker, and whether it closes on
/// the same line.
fn pair_open(line: &[u8]) -> Option<(&'static [u8], bool)> {
    let c = content(line);
    let rest = &c[c.iter().take_while(|b| **b == b' ' || **b == b'\t').count()..];
    for marker in [&b"$$"[..], &b"%%"[..]] {
        if let Some(after) = rest.strip_prefix(marker) {
            return Some((marker, contains(after, marker)));
        }
    }
    None
}

fn heading(line: &[u8]) -> bool {
    let Some(rest) = indented(line) else {
        return false;
    };
    let n = rest.iter().take_while(|b| **b == b'#').count();
    (1..=6).contains(&n) && rest.get(n).is_none_or(|b| *b == b' ' || *b == b'\t')
}

/// A list item's first line: a bullet (`-`, `*`, `+`) or a number with `.`
/// or `)`, at any depth, then a space or the line's end — a task too.
fn list_item(line: &[u8]) -> bool {
    let c = content(line);
    let rest = &c[c.iter().take_while(|b| **b == b' ' || **b == b'\t').count()..];
    let after = match rest.first() {
        Some(b'-' | b'*' | b'+') => &rest[1..],
        Some(b'0'..=b'9') => {
            let n = rest.iter().take_while(|b| b.is_ascii_digit()).count();
            if n > 9 {
                return false;
            }
            match rest.get(n) {
                Some(b'.' | b')') => &rest[n + 1..],
                _ => return false,
            }
        }
        _ => return false,
    };
    after.first().is_none_or(|b| *b == b' ' || *b == b'\t')
}

/// A line that begins a block of its own, ending the paragraph before it.
fn starts_block(line: &[u8]) -> bool {
    heading(line) || list_item(line) || fence_open(line).is_some() || pair_open(line).is_some()
}

fn delimiter(line: &[u8]) -> bool {
    content(line) == b"---"
}

/// `bytes` cut into merge blocks (ADR 0122 item 4): the frontmatter; a
/// fenced code block, `$$` math or `%%` comment from its opening line to
/// its closing one; a heading line; each list item's own lines (its nested
/// items are the blocks after it); anything else — paragraph, quote,
/// callout, table, HTML — up to the next blank line or the next line that
/// begins a block. A run of blank lines is a block of its own, so that a
/// paragraph appended after the last one leaves that one as it was.
#[must_use]
pub fn split(bytes: &[u8]) -> Split<'_> {
    let lines = lines(bytes);
    let n = lines.len();
    let mut cuts = vec![0usize];
    let mut i = 0;
    let mut front = false;
    if lines.first().is_some_and(|l| delimiter(l))
        && let Some(close) = (1..n).find(|j| delimiter(lines[*j]))
    {
        front = true;
        i = close + 1;
        cuts.push(i);
    }
    while i < n {
        let line = lines[i];
        let mut j = i + 1;
        if blank(line) {
            while j < n && blank(lines[j]) {
                j += 1;
            }
        } else if let Some(fence) = fence_open(line) {
            while j < n && !fence_closes(lines[j], fence) {
                j += 1;
            }
            j = (j + 1).min(n);
        } else if let Some((marker, closed)) = pair_open(line) {
            if !closed {
                while j < n && !contains(content(lines[j]), marker) {
                    j += 1;
                }
                j = (j + 1).min(n);
            }
        } else if !heading(line) {
            while j < n && !blank(lines[j]) && !starts_block(lines[j]) {
                j += 1;
            }
        }
        i = j;
        cuts.push(i);
    }
    // Line indices to byte offsets.
    let mut offsets = Vec::with_capacity(n + 1);
    let mut at = 0;
    offsets.push(0);
    for l in &lines {
        at += l.len();
        offsets.push(at);
    }
    let blocks = cuts
        .windows(2)
        .map(|w| &bytes[offsets[w[0]]..offsets[w[1]]])
        .filter(|b| !b.is_empty())
        .collect();
    Split { front, blocks }
}

// ---- The diff (Myers, linear space) ----------------------------------------

/// The matched pairs of a diff of `a` and `b` — `(i, j)` with `a[i] ==
/// b[j]`, both increasing — or `None` past [`MAX_EDITS`]. The middle-snake
/// bisection of Myers (1986), as diff-match-patch writes it; the browser's
/// copy is the same, step for step, so both align alike.
pub(super) fn matches(a: &[u32], b: &[u32]) -> Option<Vec<(usize, usize)>> {
    let mut out = Vec::new();
    diff(a, 0, b, 0, &mut out)?;
    Some(out)
}

fn diff(a: &[u32], ao: usize, b: &[u32], bo: usize, out: &mut Vec<(usize, usize)>) -> Option<()> {
    let p = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    for k in 0..p {
        out.push((ao + k, bo + k));
    }
    let (a, b) = (&a[p..], &b[p..]);
    let s = a
        .iter()
        .rev()
        .zip(b.iter().rev())
        .take_while(|(x, y)| x == y)
        .count();
    let (a, b) = (&a[..a.len() - s], &b[..b.len() - s]);
    let (ao, bo) = (ao + p, bo + p);
    if !a.is_empty()
        && !b.is_empty()
        && let Some((x, y)) = bisect(a, b)?
    {
        diff(&a[..x], ao, &b[..y], bo, out)?;
        diff(&a[x..], ao + x, &b[y..], bo + y, out)?;
    }
    for k in 0..s {
        out.push((ao + a.len() + k, bo + b.len() + k));
    }
    Some(())
}

/// Where the middle snake of `a` and `b` ends: `Some(None)` when they share
/// nothing, `None` past the bound.
fn bisect(a: &[u32], b: &[u32]) -> Option<Option<(usize, usize)>> {
    let (n, m) = (a.len() as isize, b.len() as isize);
    let max_d = (n + m + 1) / 2;
    let offset = max_d;
    let length = (2 * max_d + 2) as usize;
    let mut v1 = vec![-1isize; length];
    let mut v2 = vec![-1isize; length];
    v1[(offset + 1) as usize] = 0;
    v2[(offset + 1) as usize] = 0;
    let delta = n - m;
    let front = delta % 2 != 0;
    let (mut k1start, mut k1end, mut k2start, mut k2end) = (0isize, 0isize, 0isize, 0isize);
    let limit = (MAX_EDITS / 2 + 1) as isize;
    let at = |v: &[isize], i: isize| -> isize {
        if i >= 0 && (i as usize) < v.len() {
            v[i as usize]
        } else {
            -1
        }
    };
    for d in 0..max_d {
        if d > limit {
            return None;
        }
        let mut k1 = -d + k1start;
        while k1 <= d - k1end {
            let k1o = offset + k1;
            let mut x1 = if k1 == -d || (k1 != d && at(&v1, k1o - 1) < at(&v1, k1o + 1)) {
                at(&v1, k1o + 1)
            } else {
                at(&v1, k1o - 1) + 1
            };
            let mut y1 = x1 - k1;
            while x1 < n && y1 < m && a[x1 as usize] == b[y1 as usize] {
                x1 += 1;
                y1 += 1;
            }
            v1[k1o as usize] = x1;
            if x1 > n {
                k1end += 2;
            } else if y1 > m {
                k1start += 2;
            } else if front {
                let k2o = offset + delta - k1;
                let x2 = at(&v2, k2o);
                if x2 != -1 && x1 >= n - x2 {
                    return Some(Some((x1 as usize, y1 as usize)));
                }
            }
            k1 += 2;
        }
        let mut k2 = -d + k2start;
        while k2 <= d - k2end {
            let k2o = offset + k2;
            let mut x2 = if k2 == -d || (k2 != d && at(&v2, k2o - 1) < at(&v2, k2o + 1)) {
                at(&v2, k2o + 1)
            } else {
                at(&v2, k2o - 1) + 1
            };
            let mut y2 = x2 - k2;
            while x2 < n && y2 < m && a[(n - x2 - 1) as usize] == b[(m - y2 - 1) as usize] {
                x2 += 1;
                y2 += 1;
            }
            v2[k2o as usize] = x2;
            if x2 > n {
                k2end += 2;
            } else if y2 > m {
                k2start += 2;
            } else if !front {
                let k1o = offset + delta - k2;
                let x1 = at(&v1, k1o);
                if x1 != -1 {
                    let y1 = offset + x1 - k1o;
                    if x1 >= n - x2 {
                        return Some(Some((x1 as usize, y1 as usize)));
                    }
                }
            }
            k2 += 2;
        }
    }
    Some(None)
}

// ---- The three-way rule (item 5) --------------------------------------------

/// One side's change of the base: the base's units `b0..b1` replaced by
/// the side's `s0..s1` (an insertion when `b0 == b1`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Hunk {
    b0: usize,
    b1: usize,
    s0: usize,
    s1: usize,
    there: bool,
}

fn hunks(pairs: &[(usize, usize)], nb: usize, ns: usize, there: bool) -> Vec<Hunk> {
    let mut out = Vec::new();
    let (mut pb, mut ps) = (0, 0);
    for &(i, j) in pairs.iter().chain(std::iter::once(&(nb, ns))) {
        if i > pb || j > ps {
            out.push(Hunk {
                b0: pb,
                b1: i,
                s0: ps,
                s1: j,
                there,
            });
        }
        pb = i + 1;
        ps = j + 1;
    }
    out
}

/// What a stretch of the merge is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Piece<'a> {
    /// Units kept as they are, from `origin` (`None`: the base's).
    Take(Vec<&'a [u8]>, Option<Origin>),
    /// One stretch changed differently on both sides: the server's units,
    /// then this device's.
    Conflict(Vec<&'a [u8]>, Vec<&'a [u8]>),
}

/// The counts of a merge of units.
#[derive(Debug, Default, Clone, Copy)]
pub(super) struct Counts {
    pub(super) here: usize,
    pub(super) there: usize,
    pub(super) conflicts: usize,
}

/// Units changed, as the log counts them: those that are not blank lines
/// alone, at least one.
fn counted(units: &[&[u8]], base: &[&[u8]]) -> usize {
    let n = units
        .iter()
        .filter(|u| !lines(u).iter().all(|l| blank(l)))
        .count();
    let n = if n == 0 {
        base.iter()
            .filter(|u| !lines(u).iter().all(|l| blank(l)))
            .count()
    } else {
        n
    };
    n.max(1)
}

/// The three-way merge of three sequences of units (blocks, or keys).
pub(super) fn merge_units<'a>(
    base: &[&'a [u8]],
    here: &[&'a [u8]],
    there: &[&'a [u8]],
) -> Result<(Vec<Piece<'a>>, Counts), Refused> {
    let mut ids: HashMap<&'a [u8], u32> = HashMap::new();
    let mut id = |u: &'a [u8]| {
        let next = u32::try_from(ids.len()).unwrap_or(u32::MAX);
        *ids.entry(u).or_insert(next)
    };
    let bi: Vec<u32> = base.iter().map(|u| id(u)).collect();
    let hi: Vec<u32> = here.iter().map(|u| id(u)).collect();
    let ti: Vec<u32> = there.iter().map(|u| id(u)).collect();
    let mh = matches(&bi, &hi).ok_or(Refused::TooManyEdits)?;
    let mt = matches(&bi, &ti).ok_or(Refused::TooManyEdits)?;
    let mut all = hunks(&mt, base.len(), there.len(), true);
    all.extend(hunks(&mh, base.len(), here.len(), false));
    // The server's first at one place (Q5).
    all.sort_by_key(|h| (h.b0, h.b1, !h.there));
    // Hunks that touch: overlapping changes, or insertions at one place.
    let mut clusters: Vec<(usize, usize, Vec<Hunk>)> = Vec::new();
    for h in all {
        let joins = clusters.last().is_some_and(|(c0, c1, _)| {
            let (c0, c1) = (*c0, *c1);
            if c0 == c1 {
                h.b0 == h.b1 && h.b0 == c0
            } else if h.b0 == h.b1 {
                c0 < h.b0 && h.b0 < c1
            } else {
                h.b0 < c1
            }
        });
        match clusters.last_mut() {
            Some((_, c1, members)) if joins => {
                *c1 = (*c1).max(h.b1);
                members.push(h);
            }
            _ => clusters.push((h.b0, h.b1, vec![h])),
        }
    }
    let side = |h: &Hunk| if h.there { there } else { here };
    let units = |h: &Hunk| side(h)[h.s0..h.s1].to_vec();
    // A side's version of the base's `a..b`, its hunks there applied.
    let version = |members: &[Hunk], of_there: bool, a: usize, b: usize| {
        let mut out = Vec::new();
        let mut pos = a;
        for h in members.iter().filter(|h| h.there == of_there) {
            out.extend_from_slice(&base[pos..h.b0]);
            out.extend(units(h));
            pos = h.b1;
        }
        out.extend_from_slice(&base[pos..b]);
        out
    };
    let mut pieces = Vec::new();
    let mut counts = Counts::default();
    let mut pos = 0;
    for (c0, c1, members) in clusters {
        if c0 > pos {
            pieces.push(Piece::Take(base[pos..c0].to_vec(), None));
        }
        pos = pos.max(c1);
        let one_side = members.iter().all(|h| h.there == members[0].there);
        if one_side {
            for h in &members {
                let u = units(h);
                let n = counted(&u, &base[h.b0..h.b1]);
                if h.there {
                    counts.there += n;
                } else {
                    counts.here += n;
                }
                let origin = if h.there { Origin::There } else { Origin::Here };
                pieces.push(Piece::Take(u, Some(origin)));
            }
            continue;
        }
        let t = version(&members, true, c0, c1);
        let h = version(&members, false, c0, c1);
        if t == h {
            pieces.push(Piece::Take(t, Some(Origin::Both)));
        } else if c0 == c1 {
            // Both inserted at one place (Q5): the server's, then this
            // device's.
            counts.there += counted(&t, &[]);
            counts.here += counted(&h, &[]);
            pieces.push(Piece::Take(t, Some(Origin::There)));
            pieces.push(Piece::Take(h, Some(Origin::Here)));
        } else {
            counts.conflicts += 1;
            pieces.push(Piece::Conflict(t, h));
        }
    }
    if pos < base.len() {
        pieces.push(Piece::Take(base[pos..].to_vec(), None));
    }
    Ok((pieces, counts))
}

// ---- The result -------------------------------------------------------------

/// A version's line end: `None` when it has none, `Err` when mixed.
pub(super) fn line_end(bytes: &[u8]) -> Result<Option<&'static [u8]>, Refused> {
    let lf = bytes.iter().filter(|b| **b == b'\n').count();
    let crlf = bytes.windows(2).filter(|w| w == b"\r\n").count();
    match (lf, crlf) {
        (0, _) => Ok(None),
        (_, 0) => Ok(Some(b"\n")),
        (l, c) if l == c => Ok(Some(b"\r\n")),
        _ => Err(Refused::LineEnds),
    }
}

/// The one line end of the three versions.
pub(super) fn one_line_end(versions: [&[u8]; 3]) -> Result<&'static [u8], Refused> {
    let mut found: Option<&'static [u8]> = None;
    for v in versions {
        if let Some(e) = line_end(v)? {
            if found.is_some_and(|f| f != e) {
                return Err(Refused::LineEnds);
            }
            found = Some(e);
        }
    }
    Ok(found.unwrap_or(b"\n"))
}

/// Builds the result chunk by chunk, so that it can be split again and
/// compared with what was planned.
pub(super) struct Out<'e> {
    pub(super) chunks: Vec<Vec<u8>>,
    pub(super) marks: Vec<(usize, Option<Origin>)>,
    pub(super) eol: &'e [u8],
    /// A blank line is due before the next chunk that is not one.
    pub(super) apart: bool,
}

impl<'e> Out<'e> {
    pub(super) fn new(eol: &'e [u8]) -> Self {
        Self {
            chunks: Vec::new(),
            marks: Vec::new(),
            eol,
            apart: false,
        }
    }

    /// A callout, on its own between blank lines.
    pub(super) fn callout(&mut self, callout: &[u8]) {
        self.blank_line();
        self.push(callout, Some(Origin::Conflict));
        self.apart = true;
    }
}

impl Out<'_> {
    pub(super) fn ends_line(&self) -> bool {
        self.chunks.last().is_none_or(|c| c.ends_with(b"\n"))
    }

    /// A chunk, on a line of its own: a newline is put first when the one
    /// before ends mid-line — two people's last lines glued into one are
    /// neither one's text (as `append::joined`).
    pub(super) fn push(&mut self, chunk: &[u8], origin: Option<Origin>) {
        if chunk.is_empty() {
            return;
        }
        // A callout just placed is set apart from what follows by a blank
        // line, unless what follows is one.
        if std::mem::take(&mut self.apart) && !lines(chunk).iter().all(|l| blank(l)) {
            let eol = self.eol.to_vec();
            self.chunks.push(eol);
            self.marks.push((self.chunks.len() - 1, None));
        }
        if !self.ends_line()
            && let Some(last) = self.chunks.last_mut()
        {
            last.extend_from_slice(self.eol);
        }
        self.chunks.push(chunk.to_vec());
        self.marks.push((self.chunks.len() - 1, origin));
    }

    /// A blank line before what follows, unless there is one already.
    pub(super) fn blank_line(&mut self) {
        let last_blank = self
            .chunks
            .last()
            .and_then(|c| lines(c).last().copied())
            .is_none_or(blank);
        if !last_blank {
            let eol = self.eol.to_vec();
            self.push(&eol, None);
        }
    }

    pub(super) fn bytes(&self) -> Vec<u8> {
        self.chunks.concat()
    }

    pub(super) fn finish(self, counts: Counts) -> Merged {
        let mut at = 0;
        let mut starts = Vec::with_capacity(self.chunks.len());
        for c in &self.chunks {
            starts.push(at);
            at += c.len();
        }
        let mut marks: Vec<Mark> = Vec::new();
        for (i, origin) in self.marks {
            let Some(origin) = origin else {
                continue;
            };
            let (start, end) = (starts[i], starts[i] + self.chunks[i].len());
            match marks.last_mut() {
                Some(m) if m.end == start && m.origin == origin => m.end = end,
                _ => marks.push(Mark { start, end, origin }),
            }
        }
        Merged {
            bytes: self.chunks.concat(),
            here: counts.here,
            there: counts.there,
            conflicts: counts.conflicts,
            marks,
        }
    }
}

/// Every line of `text` quoted (`> `, or `>` for an empty one), its
/// trailing blank lines left out; a version that deleted the block says so.
pub(super) fn quoted(text: &[u8], deleted: &str, eol: &[u8]) -> Vec<u8> {
    let mut ls = lines(text);
    while ls.last().is_some_and(|l| blank(l)) {
        ls.pop();
    }
    let mut out = Vec::new();
    if ls.is_empty() {
        out.extend_from_slice(format!("> *{deleted}*").as_bytes());
        out.extend_from_slice(eol);
        return out;
    }
    for l in ls {
        let c = content(l);
        out.push(b'>');
        if !c.is_empty() {
            out.push(b' ');
            out.extend_from_slice(c);
        }
        out.extend_from_slice(eol);
    }
    out
}

/// The callout of one conflict (Q4 b): a title, then the server's version
/// under who made it, then this device's under its name — each quoted
/// verbatim.
pub(super) fn callout(
    there: &[u8],
    here: &[u8],
    labels: &Labels,
    kept: bool,
    eol: &[u8],
) -> Vec<u8> {
    let one = |s: &str| s.replace(['\r', '\n'], " ");
    let labels = &Labels {
        title: one(&labels.title),
        there: one(&labels.there),
        here: one(&labels.here),
        deleted: one(&labels.deleted),
        kept: one(&labels.kept),
    };
    let mut out = Vec::new();
    let mut line = |s: &str| {
        out.extend_from_slice(s.as_bytes());
        out.extend_from_slice(eol);
    };
    line(&format!("> [!conflict] {}", labels.title));
    if kept {
        line(&format!("> **{}** {}", labels.there, labels.kept));
    } else {
        line(&format!("> **{}**", labels.there));
    }
    line(">");
    out.extend(quoted(there, &labels.deleted, eol));
    out.extend_from_slice(b">");
    out.extend_from_slice(eol);
    out.extend_from_slice(format!("> **{}**", labels.here).as_bytes());
    out.extend_from_slice(eol);
    out.extend_from_slice(b">");
    out.extend_from_slice(eol);
    out.extend(quoted(here, &labels.deleted, eol));
    out
}

/// The non-blank blocks of `bytes`, as the splitter cuts them.
fn solid(bytes: &[u8]) -> Vec<&[u8]> {
    split(bytes)
        .blocks
        .into_iter()
        .filter(|b| !lines(b).iter().all(|l| blank(l)))
        .collect()
}

/// `base`, this device's version (`here`) and the server's (`there`)
/// merged (items 4–6), or why not — then the conflict's copy, as before.
///
/// # Errors
/// The [`Refused`] reason: a bound passed, not text, line ends, the
/// frontmatter or a base's key in a conflict, or a result that did not
/// split as planned.
pub fn merge(
    kind: Kind,
    base: &[u8],
    here: &[u8],
    there: &[u8],
    labels: &Labels,
) -> Result<Merged, Refused> {
    let three = [base, here, there];
    if three.iter().any(|v| v.len() > MAX_BYTES) {
        return Err(Refused::TooLarge);
    }
    if three.iter().any(|v| std::str::from_utf8(v).is_err()) {
        return Err(Refused::NotText);
    }
    let eol = one_line_end(three)?;
    if kind == Kind::Base {
        return keys::merge_base(base, here, there, eol);
    }
    if kind == Kind::Board {
        return super::boards::merge(base, here, there);
    }
    let (sb, sh, st) = (split(base), split(here), split(there));
    if [&sb, &sh, &st].iter().any(|s| s.blocks.len() > MAX_BLOCKS) {
        return Err(Refused::TooManyBlocks);
    }
    let mut out = Out::new(eol);
    let mut counts = Counts::default();
    // The frontmatter by key when all three have one that is a mapping
    // (Q6 a); otherwise it is a block like the others.
    let by_key = sb.front && sh.front && st.front;
    let keyed = if by_key {
        keys::merge_front(sb.blocks[0], sh.blocks[0], st.blocks[0], eol, labels)?
    } else {
        None
    };
    let skip = usize::from(keyed.is_some());
    let mut planned: Vec<Vec<u8>> = Vec::new();
    if let Some(k) = keyed {
        out.push(&k.front, k.origin);
        counts.here += k.counts.here;
        counts.there += k.counts.there;
        counts.conflicts += k.counts.conflicts;
        for c in &k.callouts {
            out.callout(c);
        }
    }
    let (pieces, c) = merge_units(&sb.blocks[skip..], &sh.blocks[skip..], &st.blocks[skip..])?;
    counts.here += c.here;
    counts.there += c.there;
    counts.conflicts += c.conflicts;
    let fronts = [&sb, &sh, &st].iter().any(|s| s.front) && skip == 0;
    for piece in &pieces {
        match piece {
            Piece::Take(units, origin) => {
                // A frontmatter that would land past the note's start.
                if fronts && !out.chunks.is_empty() && units.first().is_some_and(|u| split(u).front)
                {
                    return Err(Refused::Frontmatter);
                }
                for u in units {
                    out.push(u, *origin);
                }
            }
            Piece::Conflict(t, h) => {
                if fronts && out.chunks.is_empty() {
                    return Err(Refused::Frontmatter);
                }
                out.callout(&callout(&t.concat(), &h.concat(), labels, false, eol));
            }
        }
    }
    // The result splits into the blocks it was made of, blank lines aside:
    // nothing glued to its neighbour.
    let bytes = out.bytes();
    for c in &out.chunks {
        planned.extend(solid(c).into_iter().map(<[u8]>::to_vec));
    }
    let resplit: Vec<Vec<u8>> = solid(&bytes).into_iter().map(<[u8]>::to_vec).collect();
    if resplit != planned {
        return Err(Refused::Unsplit);
    }
    Ok(out.finish(counts))
}
