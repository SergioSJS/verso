// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A note edited apart on two devices, merged here by block (ADR 0122,
//! decided 2026-11-15): the bases kept on this device (B1, Q2 a), the
//! merge on the conflict path after the append-merge (B4, Q1 a: by itself,
//! said in the log), and what the window shows of a merge and undoes (B5,
//! Q9 a). The merge itself is `verso_core::sync::blocks`, pure.

use std::collections::HashSet;

use verso_contract::{SyncMerge, SyncMergePiece, SyncMergeView, SyncMerged};
use verso_core::sync::bases::{Bases, MERGES_KEPT_MS, MergeRecord, MergeSummary};
use verso_core::sync::blocks::{self, Labels, MAX_BYTES, Merged, Origin};

use super::*;

/// Where a folder's bases are kept: one file per synced folder under the
/// configuration directory (`<config>/bases/<key>.sqlite`), never in it.
fn file(config: Option<&Path>, key: &str) -> Option<PathBuf> {
    let dir = match config {
        Some(d) => d.to_path_buf(),
        None => verso_core::config_dir().ok()?,
    };
    Some(dir.join("bases").join(format!("{key}.sqlite")))
}

/// The folder's store of bases; `None`, said in the log, when it cannot be
/// opened — then a conflict is a copy, as before.
pub(crate) fn open(config: Option<&Path>, key: &str) -> Option<Bases> {
    let f = file(config, key)?;
    match Bases::open(&f) {
        Ok(b) => Some(b),
        Err(e) => {
            log::write(
                "WARN",
                "sync",
                &format!("the bases kept for merging could not be opened: {e}"),
            );
            None
        }
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

/// `YYYY-MM-DDTHH:MM:SSZ` of milliseconds.
fn stamp(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|t| t.format("%Y-%m-%dT%H:%M:%SZ").to_string())
        .unwrap_or_default()
}

/// At a pass's end (B1): the bytes of each file that merges by block, as
/// both sides now agree on it, kept by their hash — read when its base
/// moved on this pass (`touched`), or when the file is as its base says
/// and none is kept yet (a device upgraded merges from each file's next
/// pass on); the templates notes were made from since (ADR 0093 item 12);
/// the bases no file names any more dropped, and merges past 30 days
/// forgotten. Nothing here changes what the pass did.
pub(super) fn keep(
    ctx: &Ctx,
    s: &Syncer,
    state: &engine::State,
    local: &Files,
    touched: &HashSet<String>,
) {
    let Some(mut store) = open(ctx.config.as_deref(), &s.key) else {
        return;
    };
    let mergeable = |p: &str| blocks::merges_by_block(p).is_some();
    let made: Vec<(String, String)> = lock(&s.made)
        .iter()
        .map(|(p, h)| (p.clone(), h.clone()))
        .collect();
    let wanted: HashSet<String> = state
        .base
        .iter()
        .chain(state.made.iter())
        .chain(made.iter().map(|(p, h)| (p, h)))
        .filter(|(p, _)| mergeable(p))
        .map(|(_, h)| h.clone())
        .collect();
    for text in std::mem::take(&mut *lock(&s.templates)) {
        let _ = store.put(&sha256(text.as_bytes()), text.as_bytes());
    }
    let kept = store.hashes().unwrap_or_default();
    for (path, hash) in &state.base {
        if !mergeable(path) || kept.contains(hash) {
            continue;
        }
        let listed = local.get(path);
        let as_listed = listed.is_some_and(|f| f.hash == *hash);
        if !(as_listed || touched.contains(path))
            || listed.is_some_and(|f| f.size > MAX_BYTES as u64)
        {
            continue;
        }
        let p = path.clone();
        let Ok(bytes) = ctx
            .service
            .with_key(&s.key, move |ws| Ok(ws.read_with_revision(&p)?.0))
        else {
            continue;
        };
        // Only those bytes: a file changed since its base is no base.
        if bytes.len() <= MAX_BYTES {
            let _ = store.put(hash, &bytes);
        }
    }
    if let Err(e) = store.keep_only(&wanted) {
        log::write(
            "WARN",
            "sync",
            &format!("dropping bases no file names: {e}"),
        );
    }
    let _ = store.forget_merges_before(now_ms() - MERGES_KEPT_MS);
}

/// The words of a conflict's callout, in the person's language: when, who
/// made the server's version as its log said, and this device's name.
fn labels(ctx: &Ctx, s: &Syncer, path: &str) -> Labels {
    let when = chrono::Local::now().format("%Y-%m-%d %H:%M").to_string();
    let (by, device) = lock(&s.authors).get(path).cloned().unwrap_or_default();
    let who: Vec<String> = [by, device].into_iter().flatten().collect();
    let here = (ctx.device)();
    if (ctx.pt)() {
        Labels {
            title: format!(
                "Os dois lados mudaram isto ({when}): fique com o que quiser e apague este quadro"
            ),
            there: if who.is_empty() {
                "No servidor".to_owned()
            } else {
                format!("No servidor — {}", who.join(", "))
            },
            here: format!("Neste aparelho — {here}"),
            deleted: "apagado deste lado".to_owned(),
            kept: "(mantido nas propriedades)".to_owned(),
        }
    } else {
        Labels {
            title: format!(
                "Both sides changed this ({when}): keep what you want and delete this box"
            ),
            there: if who.is_empty() {
                "On the server".to_owned()
            } else {
                format!("On the server — {}", who.join(", "))
            },
            here: format!("On this device — {here}"),
            deleted: "deleted on this side".to_owned(),
            kept: "(kept in the properties)".to_owned(),
        }
    }
}

/// The bytes `hash` names, of a base this device keeps or of a template a
/// note was made from since the last pass.
pub(super) fn kept(ctx: &Ctx, s: &Syncer, hash: &str) -> Option<Vec<u8>> {
    let is_it = |t: &&String| sha256(t.as_bytes()) == hash;
    if let Some(made) = lock(&s.templates).iter().find(is_it) {
        return Some(made.clone().into_bytes());
    }
    open(ctx.config.as_deref(), &s.key)?.get(hash).ok()?
}

/// The three versions merged by block (B4): `base` is the hash both sides
/// last agreed on (or the template's), `mine` this device's file as the
/// pass read it, `theirs` the server's. `Err`: why not — the copy is made,
/// as before, and the log says this reason.
pub(super) fn by_block(
    ctx: &Ctx,
    s: &Syncer,
    path: &str,
    base: &str,
    mine: &[u8],
    theirs: &[u8],
) -> Result<(Merged, Vec<u8>), &'static str> {
    let kind = blocks::merges_by_block(path).ok_or("no_base")?;
    let store = open(ctx.config.as_deref(), &s.key).ok_or("no_base")?;
    let base_bytes = store.get(base).ok().flatten().ok_or("no_base")?;
    let merged = blocks::merge(kind, &base_bytes, mine, theirs, &labels(ctx, s, path))
        .map_err(blocks::Refused::code)?;
    Ok((merged, base_bytes))
}

fn origin_code(o: Origin) -> &'static str {
    match o {
        Origin::Here => "here",
        Origin::There => "there",
        Origin::Both => "both",
        Origin::Conflict => "conflict",
    }
}

/// The merge's inputs and result kept 30 days (B4, Q9 a), and its counts
/// as the log says them.
pub(super) fn record(
    ctx: &Ctx,
    s: &Syncer,
    path: &str,
    (base, mine, theirs): (&[u8], &[u8], &[u8]),
    m: &Merged,
) -> SyncMerged {
    let n = |x: usize| u32::try_from(x).unwrap_or(u32::MAX);
    let (by, device) = lock(&s.authors).get(path).cloned().unwrap_or_default();
    let who: Vec<String> = [by, device].into_iter().flatten().collect();
    let marks = m
        .marks
        .iter()
        .map(|k| format!("{}:{}:{}", k.start, k.end, origin_code(k.origin)))
        .collect::<Vec<_>>()
        .join(";");
    let id = open(ctx.config.as_deref(), &s.key).and_then(|mut store| {
        store
            .record_merge(&MergeRecord {
                id: 0,
                path: path.to_owned(),
                at: now_ms(),
                here: n(m.here),
                there: n(m.there),
                conflicts: n(m.conflicts),
                who: (!who.is_empty()).then(|| who.join(", ")),
                base: base.to_vec(),
                mine: mine.to_vec(),
                theirs: theirs.to_vec(),
                result: m.bytes.clone(),
                result_hash: sha256(&m.bytes),
                marks,
                undone: None,
            })
            .map_err(|e| log::write("WARN", "sync", &format!("keeping a merge: {e}")))
            .ok()
    });
    SyncMerged {
        id: id.and_then(|i| u32::try_from(i).ok()),
        here: n(m.here),
        there: n(m.there),
        conflicts: n(m.conflicts),
    }
}

/// What the log line adds for a merge or a copy that was not one.
pub(super) fn said(merge: Option<&SyncMerged>, why: Option<&str>) -> String {
    match (merge, why) {
        (Some(m), _) => format!(
            " [by block: {} here, {} there, {} in a conflict callout]",
            m.here, m.there, m.conflicts
        ),
        (None, Some(why)) => format!(" [not merged: {why}]"),
        (None, None) => String::new(),
    }
}

fn summary(m: &MergeSummary) -> SyncMerge {
    SyncMerge {
        id: u32::try_from(m.id).unwrap_or(0),
        path: m.path.clone(),
        at: stamp(m.at),
        here: m.here,
        there: m.there,
        conflicts: m.conflicts,
        by: m.who.clone(),
        undone: m.undone.map(stamp),
    }
}

fn missing() -> ContractError {
    ContractError {
        kind: ErrorKind::NotFound,
        message: "this merge is no longer kept (merges are kept 30 days)".to_owned(),
    }
}

/// The merges of the folder kept here, newest first (Q9 a).
pub(crate) fn list(config: Option<&Path>, key: &str) -> Vec<SyncMerge> {
    open(config, key)
        .and_then(|b| b.merges().ok())
        .map(|ms| ms.iter().map(summary).collect())
        .unwrap_or_default()
}

/// The note's text now, and whether it is still the merge's result.
fn now_of(service: &Service, key: &str, path: &str) -> Option<(Vec<u8>, String)> {
    let p = path.to_owned();
    service
        .with_key(key, move |ws| Ok(ws.read_with_revision(&p)?))
        .ok()
}

/// "See what was merged": the base, and the result in pieces marked by
/// where they came from.
pub(crate) fn view(
    service: &Service,
    config: Option<&Path>,
    key: &str,
    id: u32,
) -> Result<SyncMergeView, ContractError> {
    let store = open(config, key).ok_or_else(missing)?;
    let r = store
        .merge(i64::from(id))
        .map_err(|e| crate::failed(e.to_string()))?
        .ok_or_else(missing)?;
    let mut pieces = Vec::new();
    let mut at = 0usize;
    let text = |a: usize, b: usize| {
        String::from_utf8_lossy(r.result.get(a..b).unwrap_or_default()).into_owned()
    };
    for mark in r.marks.split(';').filter(|m| !m.is_empty()) {
        let mut parts = mark.split(':');
        let (Some(Ok(start)), Some(Ok(end)), Some(origin)) = (
            parts.next().map(str::parse::<usize>),
            parts.next().map(str::parse::<usize>),
            parts.next(),
        ) else {
            continue;
        };
        if start < at || end < start || end > r.result.len() {
            continue;
        }
        if start > at {
            pieces.push(SyncMergePiece {
                text: text(at, start),
                origin: None,
            });
        }
        pieces.push(SyncMergePiece {
            text: text(start, end),
            origin: Some(origin.to_owned()),
        });
        at = end;
    }
    if at < r.result.len() {
        pieces.push(SyncMergePiece {
            text: text(at, r.result.len()),
            origin: None,
        });
    }
    let current = r.undone.is_none()
        && now_of(service, key, &r.path).is_some_and(|(b, _)| sha256(&b) == r.result_hash);
    let summary = summary(&MergeSummary {
        id: r.id,
        path: r.path.clone(),
        at: r.at,
        here: r.here,
        there: r.there,
        conflicts: r.conflicts,
        who: r.who.clone(),
        undone: r.undone,
    });
    Ok(SyncMergeView {
        merge: summary,
        base: String::from_utf8_lossy(&r.base).into_owned(),
        pieces,
        current,
    })
}

/// "Undo the merge" (Q9 a): the files as they would have been without it
/// — the server's version back under the note's name and this device's as
/// the conflict's copy beside it, both written here and sent by the next
/// pass. Refused when the note changed since the merge: its history (ADR
/// 0091) holds what was. The copy's name.
pub(crate) fn undo(
    service: &Service,
    config: Option<&Path>,
    key: &str,
    id: u32,
    (device, pt): (&str, bool),
) -> Result<String, ContractError> {
    let mut store = open(config, key).ok_or_else(missing)?;
    let r = store
        .merge(i64::from(id))
        .map_err(|e| crate::failed(e.to_string()))?
        .ok_or_else(missing)?;
    if r.undone.is_some() {
        return Err(ContractError {
            kind: ErrorKind::Refused,
            message: "this merge was undone already".to_owned(),
        });
    }
    let changed = || ContractError {
        kind: ErrorKind::Changed,
        message: "the note changed since the merge: undo it from the note's history".to_owned(),
    };
    let (now, revision) = now_of(service, key, &r.path).ok_or_else(changed)?;
    if sha256(&now) != r.result_hash {
        return Err(changed());
    }
    let when = chrono::Local::now().format("%Y-%m-%d %H.%M").to_string();
    let (path, mine, theirs) = (r.path.clone(), r.mine.clone(), r.theirs.clone());
    let (device, copy_of) = (device.to_owned(), path.clone());
    let copy = service.with_key(key, move |ws| {
        let taken: BTreeSet<String> = ws.entries().iter().map(|e| e.path.clone()).collect();
        let copy = engine::conflict_name(&copy_of, &device, &when, pt, &taken);
        ws.write_bytes(&copy, &mine, None)?;
        ws.write_bytes(&path, &theirs, Some(&revision))?;
        Ok(copy)
    })?;
    store
        .mark_undone(i64::from(id), now_ms())
        .map_err(|e| crate::failed(e.to_string()))?;
    log::write(
        "INFO",
        "sync",
        &format!("merge undone: {} ({copy})", r.path),
    );
    Ok(copy)
}
