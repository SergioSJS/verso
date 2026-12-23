//! An iOS app's folders across its own updates: iOS moves the app's
//! container at each install, the data with it, to a path with another
//! name in it (`…/Application/<install>/Documents/Valdor`; four paths in
//! one day on the maintainer's iPad, ADR 0119 Phase 0). A folder inside is
//! the same folder after the move, so what Verso keeps for a folder — its
//! index, its history, its sync, the window's tabs — is kept under a key
//! that leaves the install's name out, and a path written down before the
//! move is followed into the container of now.
//!
//! Every other host names no installs: a folder's key is its path's, as it
//! always was, and a path stays as it was written.

use std::borrow::Cow;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

/// Where every install of an iOS app keeps its container, and this
/// install's.
static INSTALLS: OnceLock<(PathBuf, PathBuf)> = OnceLock::new();

/// What stands for the install's name in the path a key is made of.
const ANY: &str = "app";

/// Name the directory every install's container is made in and this
/// install's container (the iOS app, at its start, before a folder is
/// opened). Once.
pub fn set_installs(all: PathBuf, this: PathBuf) -> bool {
    INSTALLS.set((all, this)).is_ok()
}

/// The path the key of `folder` is made of: `folder`, without the name of
/// the install it lies in.
pub(crate) fn keyed(folder: &Path) -> Cow<'_, Path> {
    match INSTALLS.get() {
        Some((all, _)) => keyed_in(folder, all),
        None => Cow::Borrowed(folder),
    }
}

/// `path`, written down by this install or an earlier one, where it is
/// now.
pub(crate) fn here(path: PathBuf) -> PathBuf {
    match INSTALLS.get() {
        Some((all, this)) => here_in(path, all, this),
        None => path,
    }
}

/// The part of `path` inside an install's container: `None` for a path
/// outside every one, and for a container itself.
fn inside<'a>(path: &'a Path, all: &Path) -> Option<&'a Path> {
    let mut parts = path.strip_prefix(all).ok()?.components();
    matches!(parts.next(), Some(Component::Normal(_))).then_some(())?;
    let rest = parts.as_path();
    (!rest.as_os_str().is_empty()).then_some(rest)
}

fn keyed_in<'a>(folder: &'a Path, all: &Path) -> Cow<'a, Path> {
    match inside(folder, all) {
        Some(rest) => Cow::Owned(all.join(ANY).join(rest)),
        None => Cow::Borrowed(folder),
    }
}

fn here_in(path: PathBuf, all: &Path, this: &Path) -> PathBuf {
    if path.starts_with(this) {
        return path;
    }
    match inside(&path, all) {
        Some(rest) => this.join(rest),
        None => path,
    }
}

#[cfg(test)]
mod tests {
    use super::{here_in, keyed_in};
    use std::path::{Path, PathBuf};

    const ALL: &str = "/private/var/mobile/Containers/Data/Application";

    fn at(install: &str, rest: &str) -> PathBuf {
        Path::new(ALL).join(install).join(rest)
    }

    /// Seen on the maintainer's iPad on 2026-12-23: after an update a
    /// folder synced with a server was gone from the list, and what synced
    /// it, its history and its tabs were under a key nothing had any more.
    #[test]
    fn a_folder_keeps_its_key_when_an_update_moves_the_app() {
        let all = Path::new(ALL);
        let before = at("161F869E", "Documents/Valdor");
        let after = at("CFDCADCE", "Documents/Valdor");
        assert_eq!(keyed_in(&before, all), keyed_in(&after, all));
        assert_ne!(
            keyed_in(&after, all),
            keyed_in(&at("CFDCADCE", "Documents/Verso"), all)
        );
        assert_eq!(here_in(before, all, &at("CFDCADCE", "")), after);
    }

    #[test]
    fn a_path_outside_every_install_is_left_as_it_is() {
        let all = Path::new(ALL);
        let this = at("CFDCADCE", "");
        for path in [
            "/Users/ana/Notas",
            "/private/var/mobile/Library/Notas",
            ALL,
            "/private/var/mobile/Containers/Data/Application/CFDCADCE",
        ] {
            let path = Path::new(path);
            assert_eq!(keyed_in(path, all), path);
            assert_eq!(here_in(path.to_path_buf(), all, &this), path);
        }
    }
}
