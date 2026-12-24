// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The sidecar of an index: `<key>.json` beside `<key>.sqlite` under the
//! configuration directory (`docs/reference/index-decision.md` §2.4,
//! `cli-decision.md` §3.4). The index file is named by a hash of the
//! folder's path, so nothing in the directory says which folder an index
//! belongs to; the sidecar does — the folder's absolute path, when it was
//! last indexed and which schema the index has — so that orphans can be
//! listed and forgotten one day. It says nothing the index does not hold.
//!
//! This is bookkeeping of the configuration directory, so it is this
//! crate's (ADR 0028: `verso-fs` owns the open folder, `verso-index` the
//! index file), and this module is the crate's one exception to the
//! `std::fs` lint (ADR 0029, `crates/verso-core/clippy.toml`): a write to
//! a temporary name, a chmod of it, a rename over the sidecar, a read. The
//! rename means a reader never sees half a file. There is no fsync: losing
//! a sidecar costs an entry in a listing, not a note — the requirements of
//! ADR 0029 are for notes and live in `verso-fs`. The exceptions are a
//! synced folder's state ([`write_sync`]), whose loss costs the sync's
//! base, and the servers signed in to ([`write_servers`]), whose loss costs
//! every sign-in and pairing: flushed, file and directory, as `verso-fs` writes. The directory is the
//! index's, created at 0700, and the sidecar is `0600` like the index file
//! (ADR 0046) — set on the temporary, so the name it takes is never wider.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// What the sidecar records.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sidecar {
    /// The folder, absolute and normalized, as `Workspace::folder` has it.
    /// A path that is not UTF-8 cannot be written and is an error, never
    /// a lossy string.
    pub folder: PathBuf,
    /// Seconds since the Unix epoch of the last `index` run.
    pub indexed_at: i64,
    /// The schema version of the index beside it.
    pub schema: i64,
}

impl Sidecar {
    /// Where the sidecar of the index at `index` is: the same name, `.json`.
    #[must_use]
    pub fn path_for(index: &Path) -> PathBuf {
        index.with_extension("json")
    }

    /// Write beside `index`; a reader sees the old file or the new one.
    pub(crate) fn write(&self, index: &Path) -> std::io::Result<()> {
        let temporary = index.with_extension("json.tmp");
        std::fs::write(&temporary, serde_json::to_vec_pretty(self)?)?;
        private(&temporary)?;
        std::fs::rename(&temporary, Self::path_for(index))
    }

    /// Read the sidecar of the index at `index`; its folder is where it is
    /// now (an update of an iOS app moves it: `installs.rs`).
    pub fn read(index: &Path) -> std::io::Result<Self> {
        let text = std::fs::read_to_string(Self::path_for(index))?;
        let mut read: Self = serde_json::from_str(&text)?;
        read.folder = crate::installs::here(read.folder);
        Ok(read)
    }
}

/// The folders whose indexes live under `config`, most recently indexed
/// first: the sidecars say which folder each index belongs to, so the
/// window can offer them as its recent folders. A sidecar that cannot be
/// read is left out quietly — this is a menu, not an audit; a folder that
/// no longer exists fails at the click, with its ordinary error.
#[must_use]
pub fn known_folders(config: &Path) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(config) else {
        return Vec::new();
    };
    let mut found: Vec<(i64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|e| e != "json") {
            continue;
        }
        let Ok(sidecar) = Sidecar::read(&path) else {
            continue;
        };
        // An index left under the key an earlier version made for the
        // folder (an iOS app's, with the install's name in it) names
        // nothing that key opens.
        if path.file_stem().and_then(|s| s.to_str()) != Some(&crate::key_for(&sidecar.folder)) {
            continue;
        }
        found.push((sidecar.indexed_at, sidecar.folder));
    }
    found.sort_by_key(|(at, _)| std::cmp::Reverse(*at));
    found.dedup_by(|a, b| a.1 == b.1);
    found.into_iter().map(|(_, f)| f).collect()
}

/// `0600`, as the index file (ADR 0046). On a platform that is not Unix,
/// nothing is set — the same as the index.
#[cfg(unix)]
fn private(path: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
}

#[cfg(not(unix))]
fn private(_path: &Path) -> std::io::Result<()> {
    Ok(())
}

/// The folders marked visible to agents, in `<config>/agents.json`
/// (ADR 0054, revised 2026-10-08): read by the all-of-Verso MCP server,
/// which runs without the app. Written as the sidecar is: a temporary, a
/// chmod to `0600`, a rename.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Agents {
    #[serde(default)]
    visible: Vec<String>,
}

/// The keys marked visible: none when the file is missing; `None` when it
/// is there but does not read — the readers then see no folder (fail
/// closed), and a mark is not written over it.
pub(crate) fn read_agents(config: &Path) -> Option<Vec<String>> {
    match std::fs::read_to_string(config.join("agents.json")) {
        Ok(text) => serde_json::from_str::<Agents>(&text)
            .ok()
            .map(|a| a.visible),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Some(Vec::new()),
        Err(_) => None,
    }
}

/// A temporary name of this write's own: two processes writing at once
/// (the app and a server, two servers), or two threads of one, never write
/// into one temporary — one truncating what the other wrote, or renaming
/// it away from under the other's rename.
fn temporary(config: &Path, name: &str) -> std::path::PathBuf {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    config.join(format!("{name}.{}.{n}.tmp", std::process::id()))
}

pub(crate) fn write_agents(config: &Path, visible: &[String]) -> std::io::Result<()> {
    let temporary = temporary(config, "agents.json");
    let agents = Agents {
        visible: visible.to_vec(),
    };
    std::fs::write(&temporary, serde_json::to_vec_pretty(&agents)?)?;
    private(&temporary)?;
    std::fs::rename(&temporary, config.join("agents.json"))
}

/// The servers this app signed in to (ADR 0074 item 8; the maintainer's
/// answer K of 2026-10-09): each one's address, the device's token and the
/// account, in `<config>/servers.json`, `0600` as the index. The token is
/// a session of this device on that server, revocable there.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub(crate) struct Servers {
    #[serde(default)]
    pub(crate) servers: Vec<crate::servers::ServerLogin>,
    /// The computers this app is paired with (ADR 0117, "The Verso app
    /// paired"): the pin of each one's key and where it was found, beside
    /// its sign-in above.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(crate) paired: Vec<crate::servers::Paired>,
    /// This computer's name as the person set it in Settings › Servers
    /// (ADR 0079 item 8, ADR 0074 item 8, decided 2026-10-11); none, the
    /// system's.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) device: Option<String>,
}

/// The servers signed in to: none when the file is missing or does not
/// read. Only for reading: a change goes through [`change_servers`].
pub(crate) fn read_servers(config: &Path) -> Servers {
    std::fs::read_to_string(config.join("servers.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// A list of this device's, read to be changed and written again: none
/// when the file is missing. One that is there and does not read (cut
/// short, edited by hand, written by a newer app) is never written over —
/// that would lose every other sign-in and every paired computer's pin: it
/// is renamed aside to `<name>.unreadable-<nanoseconds>`, whole, as a
/// synced folder's state is ([`read_sync`]), and the change starts from
/// none. Another error of the read is an error: nothing is written.
fn to_change<T: Default + serde::de::DeserializeOwned>(
    config: &Path,
    name: &str,
) -> std::io::Result<T> {
    let file = config.join(name);
    match std::fs::read_to_string(&file) {
        Ok(text) => {
            if let Ok(read) = serde_json::from_str(&text) {
                return Ok(read);
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(T::default()),
        // Not UTF-8: as unreadable as a file cut short.
        Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {}
        Err(e) => return Err(e),
    }
    let since = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    match std::fs::rename(
        &file,
        config.join(format!("{name}.unreadable-{}", since.as_nanos())),
    ) {
        // Set aside by another process meanwhile: nothing of it is lost.
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    sync_dir(config)?;
    Ok(T::default())
}

/// The calendars of other services this device reads (ADR 0127 item 8), in
/// `<config>/calendars.json`, `0600`: names and hosts, never an address.
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub(crate) struct Calendars {
    #[serde(default)]
    pub(crate) calendars: Vec<crate::calendars::Calendar>,
}

/// The calendars read: none when the file is missing or does not read. Only
/// for reading: a change goes through [`change_calendars`].
pub(crate) fn read_calendars(config: &Path) -> Calendars {
    std::fs::read_to_string(config.join("calendars.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// The calendars read, changed and written again, one change at a time in
/// this process, as the sign-ins are ([`change_servers`]).
pub(crate) fn change_calendars<T>(
    config: &Path,
    change: impl FnOnce(&mut Vec<crate::calendars::Calendar>) -> T,
) -> std::io::Result<T> {
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let mut kept: Calendars = to_change(config, "calendars.json")?;
    let out = change(&mut kept.calendars);
    write_durably(config, "calendars.json", &serde_json::to_vec_pretty(&kept)?)?;
    Ok(out)
}

/// Written durably, as a synced folder's state ([`write_sync`]): a file
/// cut short by a power cut would lose every sign-in and pairing.
fn write_servers(config: &Path, servers: &Servers) -> std::io::Result<()> {
    write_durably(config, "servers.json", &serde_json::to_vec_pretty(servers)?)
}

/// The servers signed in to, read, changed by `change` and written again,
/// one change at a time in this process: a synced folder's link
/// remembering a paired computer while a window signs in to a server never
/// reads before the other's write and writes over it (the review of
/// 2026-12-06).
pub(crate) fn change_servers<T>(
    config: &Path,
    change: impl FnOnce(&mut Servers) -> T,
) -> std::io::Result<T> {
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let mut servers: Servers = to_change(config, "servers.json")?;
    let out = change(&mut servers);
    write_servers(config, &servers)?;
    Ok(out)
}

/// The folders the windows showed at the last remembering
/// (`<config>/open-windows.json`, `0600`): none when the file is missing or
/// does not read.
pub(crate) fn read_open_windows(config: &Path) -> Vec<String> {
    #[derive(Deserialize)]
    struct Windows {
        #[serde(default)]
        windows: Vec<String>,
    }
    std::fs::read_to_string(config.join("open-windows.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Windows>(&text).ok())
        .map(|w| w.windows)
        .unwrap_or_default()
}

/// Written as the other files of the configuration directory are: a
/// temporary of this process's own, a chmod to `0600`, a rename.
pub(crate) fn write_open_windows(config: &Path, windows: &[String]) -> std::io::Result<()> {
    let temporary = temporary(config, "open-windows.json");
    let body = serde_json::to_vec_pretty(&serde_json::json!({ "windows": windows }))?;
    std::fs::write(&temporary, body)?;
    private(&temporary)?;
    std::fs::rename(&temporary, config.join("open-windows.json"))
}

/// The files opened without a folder lately (ADR 0114 item 15, Q4):
/// `<config>/recent-files.json`, paths at the edge, read by the host for
/// its File › Open Recent menu and never sent to a window.
pub(crate) fn read_recent_files(config: &Path) -> Vec<PathBuf> {
    #[derive(Deserialize)]
    struct Files {
        #[serde(default)]
        files: Vec<PathBuf>,
    }
    std::fs::read_to_string(config.join("recent-files.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<Files>(&text).ok())
        .map(|f| f.files.into_iter().map(crate::installs::here).collect())
        .unwrap_or_default()
}

pub(crate) fn write_recent_files(config: &Path, files: &[PathBuf]) -> std::io::Result<()> {
    let temporary = temporary(config, "recent-files.json");
    let body = serde_json::to_vec_pretty(&serde_json::json!({ "files": files }))?;
    std::fs::write(&temporary, body)?;
    private(&temporary)?;
    std::fs::rename(&temporary, config.join("recent-files.json"))
}

/// The keys of the folders with a sync state kept here ([`read_sync`]).
pub(crate) fn synced_keys(config: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(config) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let key = name.strip_prefix("sync-")?.strip_suffix(".json")?;
            Some(key.to_owned())
        })
        .collect()
}

/// A synced folder's state (ADR 0079 item 3): `<config>/sync-<key>.json`,
/// `0600` as the index, beside the folder's index and never in the folder.
/// None when the file is missing. One that is there but does not read
/// (empty, cut short, not JSON) is renamed aside to
/// `sync-<key>.json.unreadable-<nanoseconds>` — never deleted — and an off
/// state saying so takes its place, which is what this answers: the
/// folder stops syncing and the window can say why, and turning sync on
/// again is a first sync, which never deletes (item 11). Another error of
/// the read is an error: nothing is written over what could not be read.
pub(crate) fn read_sync(config: &Path, key: &str) -> std::io::Result<Option<crate::sync::State>> {
    let name = format!("sync-{key}.json");
    let file = config.join(&name);
    // Twice at most: another process may set the same file aside between
    // this read and the rename, and its stand-in is then read.
    for _ in 0..2 {
        match std::fs::read_to_string(&file) {
            Ok(text) => {
                if let Ok(state) = serde_json::from_str(&text) {
                    return Ok(Some(state));
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            // Not UTF-8: as unreadable as a file cut short.
            Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {}
            Err(e) => return Err(e),
        }
        let since = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default();
        let aside = format!("{name}.unreadable-{}", since.as_nanos());
        match std::fs::rename(&file, config.join(&aside)) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e),
        }
        let state = crate::sync::State {
            off: true,
            unreadable: Some(crate::sync::Unreadable {
                at: i64::try_from(since.as_secs()).unwrap_or(i64::MAX),
                aside,
            }),
            ..crate::sync::State::default()
        };
        write_sync(config, key, &state)?;
        return Ok(Some(state));
    }
    Ok(None)
}

/// Written durably, unlike the other files here: a state lost or cut short
/// costs the base, and a first sync without it leaves conflict copies and
/// brings deleted files back. A temporary of this process's own, `0600`,
/// its bytes flushed to the disk, renamed over the state, and the
/// directory flushed so that the rename survives a power cut (invariant 9,
/// as `verso-fs` writes a note).
pub(crate) fn write_sync(
    config: &Path,
    key: &str,
    state: &crate::sync::State,
) -> std::io::Result<()> {
    write_durably(
        config,
        &format!("sync-{key}.json"),
        &serde_json::to_vec(state)?,
    )
}

/// `body` as `<config>/<name>`, durably: a temporary of this process's own,
/// `0600`, its bytes flushed to the disk, renamed over the file, and the
/// directory flushed so that the rename survives a power cut (invariant 9).
fn write_durably(config: &Path, name: &str, body: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let temporary = temporary(config, name);
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&temporary)?;
    private(&temporary)?;
    file.write_all(body)?;
    file.sync_all()?;
    drop(file);
    std::fs::rename(&temporary, config.join(name))?;
    sync_dir(config)
}

/// `fsync` of a directory, so the rename just made in it survives a power
/// loss — as `verso-fs` does it (`os::sync_dir`): on Windows a directory
/// opens only with `FILE_FLAG_BACKUP_SEMANTICS`, and takes
/// `FlushFileBuffers` (`sync_all`) only with write access (ADR 0069).
#[cfg(unix)]
fn sync_dir(dir: &Path) -> std::io::Result<()> {
    std::fs::OpenOptions::new().read(true).open(dir)?.sync_all()
}

#[cfg(windows)]
fn sync_dir(dir: &Path) -> std::io::Result<()> {
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    // FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE.
    const SHARE_ALL: u32 = 0x1 | 0x2 | 0x4;
    std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .share_mode(SHARE_ALL)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
        .open(dir)?
        .sync_all()
}

#[cfg(not(any(unix, windows)))]
fn sync_dir(_dir: &Path) -> std::io::Result<()> {
    Ok(())
}

/// The calls agents made, newest last: `<config>/agents.log` (ADR 0054).
/// Each call appends its line in one write, so two processes logging at
/// once both keep theirs (allowed 2026-10-09, the crate's clippy.toml). Past
/// [`AGENT_LOG_TRIM`] bytes the file is cut to its last [`AGENT_LOG_LINES`]
/// lines — a temporary of this process's own, a chmod to `0600`, a rename;
/// a line appended by another process during that rare cut can be lost.
pub(crate) fn append_agent_log(config: &Path, line: &str) -> std::io::Result<()> {
    use std::io::Write;
    let file = config.join("agents.log");
    let mut log = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&file)?;
    private(&file)?;
    log.write_all(format!("{line}\n").as_bytes())?;
    if log.metadata()?.len() <= AGENT_LOG_TRIM {
        return Ok(());
    }
    drop(log);
    // A log that does not read whole is left as it is, never replaced by
    // nothing.
    let Ok(text) = std::fs::read_to_string(&file) else {
        return Ok(());
    };
    let lines: Vec<&str> = text.lines().collect();
    let kept = lines[lines.len().saturating_sub(AGENT_LOG_LINES)..].join("\n") + "\n";
    let temporary = temporary(config, "agents.log");
    std::fs::write(&temporary, kept)?;
    private(&temporary)?;
    std::fs::rename(&temporary, file)
}

/// The size past which `agents.log` is cut back to its last lines: about
/// twice what [`AGENT_LOG_LINES`] lines of at most 300 characters take.
const AGENT_LOG_TRIM: u64 = 1024 * 1024;

/// What `agents.log` holds; empty when there is none.
pub(crate) fn read_agent_log(config: &Path) -> String {
    std::fs::read_to_string(config.join("agents.log")).unwrap_or_default()
}

/// The agents' calls `agents.log` keeps.
const AGENT_LOG_LINES: usize = 2000;

#[cfg(test)]
mod tests {
    use crate::sync::{Loaded, State, load, load_checked, save};

    /// The names in the configuration directory, sorted.
    fn names(dir: &std::path::Path) -> Vec<String> {
        let mut out: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        out.sort();
        out
    }

    fn synced() -> State {
        State {
            server: "https://universo.example".to_owned(),
            folder: "f1".to_owned(),
            base: [("a.md".to_owned(), "h".to_owned())].into(),
            ..State::default()
        }
    }

    #[test]
    fn a_state_saved_reads_back_and_leaves_no_temporary() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(
            load_checked(Some(dir.path()), "k").unwrap(),
            Loaded::Missing
        );
        save(Some(dir.path()), "k", &synced()).unwrap();
        assert_eq!(
            load_checked(Some(dir.path()), "k").unwrap(),
            Loaded::Found(Box::new(synced()))
        );
        assert_eq!(names(dir.path()), vec!["sync-k.json"]);
    }

    /// Cut short by a power cut, empty, or not text at all: unreadable,
    /// not "no state" — kept aside byte for byte, and sync off saying why.
    #[test]
    fn a_state_cut_short_is_unreadable_and_kept_aside() {
        let whole = serde_json::to_vec(&synced()).unwrap();
        for bad in [&whole[..whole.len() / 2], &b""[..], &[0xff, 0xfe, 0][..]] {
            let dir = tempfile::tempdir().unwrap();
            std::fs::write(dir.path().join("sync-k.json"), bad).unwrap();
            let Loaded::Unreadable(u) = load_checked(Some(dir.path()), "k").unwrap() else {
                panic!("an unreadable state read as another");
            };
            assert!(
                u.aside.starts_with("sync-k.json.unreadable-"),
                "{}",
                u.aside
            );
            assert!(u.at > 0);
            let mut kept = Vec::new();
            std::io::Read::read_to_end(
                &mut std::fs::OpenOptions::new()
                    .read(true)
                    .open(dir.path().join(&u.aside))
                    .unwrap(),
                &mut kept,
            )
            .unwrap();
            assert_eq!(kept, bad);
            assert_eq!(
                names(dir.path()),
                vec!["sync-k.json".to_owned(), u.aside.clone()]
            );
            // Asked again, and by the old call: the same answer — off,
            // which the host's "synced" leaves alone — never a first sync.
            assert_eq!(
                load_checked(Some(dir.path()), "k").unwrap(),
                Loaded::Unreadable(u.clone())
            );
            let stand_in = load(Some(dir.path()), "k").unwrap().unwrap();
            assert!(stand_in.off && stand_in.server.is_empty());
            // Turned on again: a state without it, the bad file still kept.
            save(Some(dir.path()), "k", &synced()).unwrap();
            assert_eq!(
                load_checked(Some(dir.path()), "k").unwrap(),
                Loaded::Found(Box::new(synced()))
            );
            assert_eq!(names(dir.path()).len(), 2);
        }
    }

    /// What cannot be read for another reason is an error, and nothing is
    /// written over it.
    #[cfg(unix)]
    #[test]
    fn a_state_that_cannot_be_opened_is_an_error_not_replaced() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        save(Some(dir.path()), "k", &synced()).unwrap();
        let file = dir.path().join("sync-k.json");
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o000)).unwrap();
        // Root reads anything: then there is nothing to show.
        if std::fs::read_to_string(&file).is_ok() {
            return;
        }
        assert!(load_checked(Some(dir.path()), "k").is_err());
        assert_eq!(names(dir.path()), vec!["sync-k.json"]);
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
        assert_eq!(
            load_checked(Some(dir.path()), "k").unwrap(),
            Loaded::Found(Box::new(synced()))
        );
    }

    /// A `servers.json` that does not read (cut short by a power cut, edited
    /// by hand, written by a newer app) is never written over: the next
    /// sign-in sets it aside whole, beside the new one, so every other
    /// sign-in and paired computer's pin is still there to be put back.
    #[test]
    fn a_servers_file_that_does_not_read_is_set_aside_never_overwritten() {
        let config = tempfile::tempdir().unwrap();
        let at = Some(config.path());
        let damaged = br#"{"servers":[{"url":"https://a.casa","token":"zqtoken","email":"a","name":"A"}],"paired":[{"url":"#;
        std::fs::write(config.path().join("servers.json"), damaged).unwrap();
        let login = crate::servers::ServerLogin {
            url: "https://notas.casa".into(),
            token: "t".into(),
            email: "ana@casa.lan".into(),
            name: "Ana".into(),
        };
        crate::servers::keep(at, login.clone()).unwrap();
        assert_eq!(crate::servers::list(at).unwrap(), vec![login]);
        let aside: Vec<_> = std::fs::read_dir(config.path())
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("servers.json.unreadable-")
            })
            .collect();
        assert_eq!(aside.len(), 1, "set aside once");
        assert_eq!(
            std::fs::read_to_string(aside[0].path()).unwrap().as_bytes(),
            damaged
        );
        // No temporary left behind.
        assert!(
            std::fs::read_dir(config.path())
                .unwrap()
                .filter_map(Result::ok)
                .all(|e| !e.file_name().to_string_lossy().ends_with(".tmp"))
        );
    }
    /// The same for the list of calendars: the keychain's addresses would
    /// have no name left.
    #[test]
    fn a_calendars_file_that_does_not_read_is_set_aside_too() {
        let config = tempfile::tempdir().unwrap();
        let at = Some(config.path());
        let one = crate::calendars::Calendar {
            id: "a".into(),
            name: "Agenda".into(),
            host: "calendar.google.com".into(),
        };
        std::fs::write(config.path().join("calendars.json"), "{ cut").unwrap();
        assert_eq!(crate::calendars::list(at).unwrap(), []);
        crate::calendars::keep(at, one.clone()).unwrap();
        assert_eq!(crate::calendars::list(at).unwrap(), [one]);
        let aside = std::fs::read_dir(config.path())
            .unwrap()
            .filter_map(Result::ok)
            .find(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("calendars.json.unreadable-")
            })
            .expect("kept aside");
        assert_eq!(std::fs::read_to_string(aside.path()).unwrap(), "{ cut");
    }
}
