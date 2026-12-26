// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A folder whose first read waits on the system's permission (ADR 0051,
//! as built 2026-11-20; the maintainer's D1 of 2026-11-19). On a Mac, the
//! first read of a folder under Desktop, Documents, Downloads, iCloud Drive,
//! a cloud provider's folder or another volume blocks until the person
//! answers macOS's prompt; the window showed nothing meanwhile. Beside the
//! opening, that first read is made on its own and timed
//! ([`verso_fs::may_list`]: one entry listed, a moment for an allowed
//! folder however large): no answer after [`WAIT`], and the window is told
//! it waits on macOS (`folder-permission`, [`FolderPermissionState::Waiting`]);
//! refused, and it is told so ([`FolderPermissionState::Refused`]), to say
//! where the permission is given. The path stays on this side (ADR 0026
//! rule 4).

use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::Emitter;
use verso_contract::{ContractError, FolderPermission, FolderPermissionState};
use verso_core::{CoreError, Workspace};
use verso_service::{Opened, Service};

/// How long the first read of a folder may take before the window says it
/// waits on macOS: listing one entry of an allowed folder takes far less,
/// and a prompt is on screen by then.
pub(crate) const WAIT: Duration = Duration::from_millis(1500);

/// Whether reading `folder` may wait on the system's privacy prompt: on a
/// Mac, a folder in or holding one of the places macOS asks about.
pub(crate) fn guarded(folder: &Path) -> bool {
    cfg!(target_os = "macos")
        && std::env::var_os("HOME").is_some_and(|home| asks_first(folder, Path::new(&home)))
}

/// The places macOS asks about before an app reads them (its Files and
/// Folders privacy settings).
fn places(home: &Path) -> [PathBuf; 6] {
    [
        home.join("Desktop"),
        home.join("Documents"),
        home.join("Downloads"),
        home.join("Library/Mobile Documents"),
        home.join("Library/CloudStorage"),
        PathBuf::from("/Volumes"),
    ]
}

/// Whether reading `folder` may ask: it is in one of the [`places`], or
/// holds one (the home folder, the disk's root), so that walking it reads
/// one.
fn asks_first(folder: &Path, home: &Path) -> bool {
    places(home)
        .iter()
        .any(|p| folder.starts_with(p) || p.starts_with(folder))
}

/// Whether looking at `folder` (even its metadata) may make macOS ask for a
/// place `path` is not in: `folder` lies in one of the [`places`] and
/// `path` not in that same one. A folder opened before is looked at only
/// when the person acts on it — a file handed in Documents never makes
/// macOS ask for Downloads, where another folder lies (the test of
/// 2026-11-22). Never on another system.
pub(crate) fn asks_apart(folder: &Path, path: &Path) -> bool {
    cfg!(target_os = "macos")
        && std::env::var_os("HOME").is_some_and(|home| apart(folder, path, Path::new(&home)))
}

/// [`asks_apart`] as a pure function, for tests.
fn apart(folder: &Path, path: &Path, home: &Path) -> bool {
    places(home)
        .iter()
        .find(|p| folder.starts_with(p))
        .is_some_and(|place| !path.starts_with(place))
}

/// The system refused to read: no permission (EPERM, EACCES).
fn refused_by_os(e: &CoreError) -> bool {
    matches!(e, CoreError::Folder(io) if io.kind() == std::io::ErrorKind::PermissionDenied)
}

/// `work` run to its end; when `watch` and it has not ended after `wait`,
/// `tell` is called once, and the work goes on.
pub(crate) async fn watched<T>(
    wait: Duration,
    watch: bool,
    work: impl Future<Output = T>,
    tell: impl FnOnce(),
) -> T {
    tokio::pin!(work);
    if !watch {
        return work.await;
    }
    tokio::select! {
        out = &mut work => return out,
        () = tokio::time::sleep(wait) => {}
    }
    tell();
    work.await
}

/// Open a folder for the window `label` with `service`, off the event loop,
/// telling the window when its first read waits on, or was refused by,
/// macOS's privacy settings. `at` is the folder, when known.
pub(crate) async fn open<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    label: &str,
    service: Arc<Service>,
    at: Option<PathBuf>,
    open: impl FnOnce(Option<&Path>) -> Result<Workspace, CoreError> + Send + 'static,
) -> Result<Result<Opened, ContractError>, String> {
    let probe = at
        .filter(|p| guarded(p))
        .map(|p| tauri::async_runtime::spawn_blocking(move || verso_fs::may_list(&p)));
    let watch = probe.is_some();
    let denied = Arc::new(AtomicBool::new(false));
    let seen = Arc::clone(&denied);
    let opener = label.to_owned();
    let work = tauri::async_runtime::spawn_blocking(move || {
        service.open(&opener, move |config| {
            let opened = open(config);
            if opened.as_ref().is_err_and(refused_by_os) {
                seen.store(true, Ordering::Relaxed);
            }
            opened
        })
    });
    let tell = |state| {
        let _ = app.emit(
            "folder-permission",
            FolderPermission {
                window: label.to_owned(),
                state,
            },
        );
    };
    if let Some(probe) = probe {
        let listed = watched(WAIT, true, probe, || {
            crate::log::write(
                "INFO",
                "host",
                "opening a folder waits on macOS's permission (Files and Folders)",
            );
            tell(FolderPermissionState::Waiting);
        })
        .await;
        if matches!(listed, Ok(Err(e)) if e.kind() == std::io::ErrorKind::PermissionDenied) {
            denied.store(true, Ordering::Relaxed);
        }
    }
    let opened = work.await.map_err(|e| e.to_string())?;
    let refused = denied.load(Ordering::Relaxed) || opened.as_ref().is_ok_and(Opened::refused);
    if watch && refused {
        crate::log::write(
            "WARN",
            "host",
            "macOS did not let Verso read the folder being opened (Privacy & Security › Files and Folders)",
        );
        tell(FolderPermissionState::Refused);
    }
    Ok(opened)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_places_macos_asks_about_are_guarded() {
        let home = Path::new("/Users/ana");
        for asks in [
            "/Users/ana/Documents/Campanha",
            "/Users/ana/Documents",
            "/Users/ana/Desktop/notas",
            "/Users/ana/Downloads/x",
            "/Users/ana/Library/Mobile Documents/iCloud~md~obsidian/Documents/Vault",
            "/Users/ana/Library/CloudStorage/GoogleDrive-ana/Notas",
            "/Volumes/Pen/notas",
            // Holding one: walking it reads one.
            "/Users/ana",
            "/",
        ] {
            assert!(asks_first(Path::new(asks), home), "{asks}");
        }
        for free in [
            "/Users/ana/Notas",
            "/Users/ana/Projects/vault",
            "/Users/ana/Documentos-velhos",
            "/tmp/vault",
        ] {
            assert!(!asks_first(Path::new(free), home), "{free}");
        }
    }

    #[test]
    fn only_a_permission_refusal_is_refused_by_the_system() {
        let io = |k| CoreError::Folder(std::io::Error::from(k));
        assert!(refused_by_os(&io(std::io::ErrorKind::PermissionDenied)));
        assert!(!refused_by_os(&io(std::io::ErrorKind::NotFound)));
        assert!(!refused_by_os(&CoreError::UnknownFolder));
    }

    /// A folder in a guarded place is apart from a path in another place
    /// or in none; never from a path in its own.
    #[test]
    fn a_folder_in_a_guarded_place_is_apart_from_a_path_elsewhere() {
        let home = Path::new("/Users/ana");
        let downloads = Path::new("/Users/ana/Downloads/cofre");
        assert!(apart(
            downloads,
            Path::new("/Users/ana/Documents/n.md"),
            home
        ));
        assert!(apart(downloads, Path::new("/Users/ana/notas/n.md"), home));
        assert!(!apart(
            downloads,
            Path::new("/Users/ana/Downloads/outro/n.md"),
            home
        ));
        assert!(!apart(
            downloads,
            Path::new("/Users/ana/Downloads/cofre/n.md"),
            home
        ));
        // A folder in no guarded place is never apart.
        assert!(!apart(
            Path::new("/Users/ana/notas"),
            Path::new("/Users/ana/Downloads/n.md"),
            home
        ));
        assert!(!apart(
            Path::new("/Users/ana"),
            Path::new("/tmp/n.md"),
            home
        ));
    }

    /// The window is told only when the opening outlasts the wait, and only
    /// for a guarded folder; the opening's answer comes back either way.
    #[test]
    fn a_slow_opening_of_a_guarded_folder_is_told_once() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_time()
            .build()
            .unwrap();
        let slow = || async {
            tokio::time::sleep(Duration::from_millis(200)).await;
            7
        };
        let told = AtomicBool::new(false);
        let tell = || assert!(!told.swap(true, Ordering::Relaxed), "told twice");
        let out = rt.block_on(watched(Duration::from_millis(20), true, slow(), tell));
        assert_eq!(out, 7);
        assert!(told.load(Ordering::Relaxed), "a slow opening says it waits");

        let told = AtomicBool::new(false);
        let out = rt.block_on(watched(
            Duration::from_millis(500),
            true,
            async { 8 },
            || {
                told.store(true, Ordering::Relaxed);
            },
        ));
        assert_eq!(out, 8);
        assert!(
            !told.load(Ordering::Relaxed),
            "a quick opening says nothing"
        );

        let out = rt.block_on(watched(Duration::from_millis(20), false, slow(), || {
            told.store(true, Ordering::Relaxed);
        }));
        assert_eq!(out, 7);
        assert!(
            !told.load(Ordering::Relaxed),
            "an unguarded folder says nothing"
        );
    }
}
