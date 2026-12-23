// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The calendars of other services this device reads (ADR 0127 item 8):
//! each one's name and where it is, in `<config>/calendars.json`, beside
//! the sign-ins and never in a folder (ADR 0011). Its address is not here:
//! it is a password, and the system's keychain has it.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::{CoreError, config_dir, sidecar};

/// The most characters a calendar's name keeps.
pub const NAME_MOST: usize = 80;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Calendar {
    pub id: String,
    pub name: String,
    /// The host of its address, shown so that a person knows which it is.
    pub host: String,
}

fn dir(config: Option<&Path>) -> Result<PathBuf, CoreError> {
    match config {
        Some(dir) => Ok(dir.to_path_buf()),
        None => config_dir(),
    }
}

/// A name as it is kept: on one line, trimmed, at most [`NAME_MOST`]
/// characters; none when nothing is left.
#[must_use]
pub fn clean_name(name: &str) -> Option<String> {
    let one_line: String = name
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let kept: String = one_line.trim().chars().take(NAME_MOST).collect();
    let kept = kept.trim_end().to_owned();
    (!kept.is_empty()).then_some(kept)
}

/// Every calendar this device reads, in the order they were added.
pub fn list(config: Option<&Path>) -> Result<Vec<Calendar>, CoreError> {
    Ok(sidecar::read_calendars(&dir(config)?).calendars)
}

/// Keep one more.
pub fn keep(config: Option<&Path>, calendar: Calendar) -> Result<(), CoreError> {
    sidecar::change_calendars(&dir(config)?, |all| all.push(calendar)).map_err(CoreError::Sidecar)
}

/// Give one another name; the one it has when `name` has nothing in it.
/// Whether it is there.
pub fn rename(config: Option<&Path>, id: &str, name: &str) -> Result<bool, CoreError> {
    sidecar::change_calendars(&dir(config)?, |all| {
        let Some(one) = all.iter_mut().find(|c| c.id == id) else {
            return false;
        };
        if let Some(name) = clean_name(name) {
            one.name = name;
        }
        true
    })
    .map_err(CoreError::Sidecar)
}

/// Forget one.
pub fn forget(config: Option<&Path>, id: &str) -> Result<(), CoreError> {
    sidecar::change_calendars(&dir(config)?, |all| all.retain(|c| c.id != id))
        .map_err(CoreError::Sidecar)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(id: &str) -> Calendar {
        Calendar {
            id: id.to_owned(),
            name: format!("Agenda {id}"),
            host: "calendar.google.com".to_owned(),
        }
    }

    #[test]
    fn the_calendars_are_kept_in_order_renamed_and_forgotten() {
        let config = tempfile::tempdir().unwrap();
        let at = Some(config.path());
        assert_eq!(list(at).unwrap(), []);
        keep(at, one("a")).unwrap();
        keep(at, one("b")).unwrap();
        assert!(rename(at, "a", "  Família\n da Ana ").unwrap());
        assert!(rename(at, "a", "   ").unwrap(), "no name: as it was");
        assert!(!rename(at, "nenhuma", "x").unwrap());
        let names: Vec<String> = list(at).unwrap().into_iter().map(|c| c.name).collect();
        assert_eq!(names, ["Família  da Ana", "Agenda b"]);
        forget(at, "a").unwrap();
        forget(at, "a").unwrap();
        assert_eq!(list(at).unwrap(), [one("b")]);
        assert_eq!(clean_name(&"x".repeat(200)).unwrap().len(), NAME_MOST);
    }

    /// A file that does not read is set aside whole, never written over:
    /// the keychain's addresses would have no name left.
    #[test]
    fn a_list_that_does_not_read_is_set_aside() {
        let config = tempfile::tempdir().unwrap();
        let file = config.path().join("calendars.json");
        std::fs::write(&file, "{ cut").unwrap();
        assert_eq!(list(Some(config.path())).unwrap(), []);
        keep(Some(config.path()), one("a")).unwrap();
        assert_eq!(list(Some(config.path())).unwrap(), [one("a")]);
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
