// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The paths of a base asked through a share (ADR 0081 item 11). The window
//! has the shared folder as its root: a formula that says where a file lies,
//! a filter that names a folder and a link's text all speak its paths. In
//! the owner's, `file.path` told the receiver the folders above the shared
//! one, and `file.inFolder` of a sub-folder found nothing (2026-12-23). So
//! the facts are given to the evaluation as the window names them, and what
//! the answer points at (rows, files, links, pictures) is given back in the
//! owner's paths, which the server's own fence reads.

use super::{BaseResult, Cell};

/// The folders a query sees (`BaseQuery::within`): the shared one, then the
/// attachments folder shown beside its files under its own name.
#[derive(Clone, Copy)]
pub(crate) struct Place<'a>(pub &'a [String]);

/// What is under `folder` in `path`: `""` for the folder itself.
fn under<'p>(folder: &str, path: &'p str) -> Option<&'p str> {
    if folder.is_empty() || path == folder {
        return Some(if folder.is_empty() { path } else { "" });
    }
    path.strip_prefix(folder)?.strip_prefix('/')
}

fn joined(folder: &str, rest: &str) -> String {
    match (folder.is_empty(), rest.is_empty()) {
        (true, _) => rest.to_owned(),
        (_, true) => folder.to_owned(),
        _ => format!("{folder}/{rest}"),
    }
}

impl Place<'_> {
    /// Whether the window names its files as the folder's owner does.
    pub(crate) fn whole(self) -> bool {
        self.0.first().is_none_or(String::is_empty)
    }

    /// `path` of the owner's folder, as the window names it.
    pub(crate) fn shown(self, path: &str) -> String {
        let Some((root, beside)) = self.0.split_first().filter(|_| !self.whole()) else {
            return path.to_owned();
        };
        if let Some(rest) = under(root, path) {
            return rest.to_owned();
        }
        beside
            .iter()
            .find_map(|b| Some(joined(b.rsplit('/').next()?, under(b, path)?)))
            .unwrap_or_else(|| path.to_owned())
    }

    /// Whether a text of a base begins with one of the folders' own paths.
    pub(crate) fn names(self, text: &str) -> bool {
        self.0.iter().any(|f| under(f, text).is_some())
    }

    /// A text that [`Self::names`] a place, as the window names it: the
    /// shared folder itself is `/`, as `file.folder` says a root file's.
    pub(crate) fn shown_text(self, text: &str) -> String {
        let shown = self.shown(text);
        if shown.is_empty() && !text.ends_with('/') {
            return "/".to_owned();
        }
        shown
    }

    /// `path` as the window names it, in the owner's folder.
    pub(crate) fn real(self, path: &str) -> String {
        let Some((root, beside)) = self.0.split_first().filter(|_| !self.whole()) else {
            return path.to_owned();
        };
        beside
            .iter()
            .find_map(|b| Some(joined(b, under(b.rsplit('/').next()?, path)?)))
            .unwrap_or_else(|| joined(root, path))
    }

    /// The answer with what it points at in the owner's paths; its texts
    /// stay as the window reads them.
    pub(crate) fn restore(self, r: &mut BaseResult) {
        for g in &mut r.groups {
            if let Some(k) = &mut g.key {
                self.cell(k);
            }
            g.summaries.iter_mut().flatten().for_each(|c| self.cell(c));
            for row in &mut g.rows {
                row.path = self.real(&row.path);
                row.cells.iter_mut().for_each(|c| self.cell(c));
            }
        }
    }

    fn cell(self, c: &mut Cell) {
        match c {
            Cell::Link { path: Some(p), .. } | Cell::File(p) => *p = self.real(p),
            Cell::Image(p) if !p.contains("://") && !p.starts_with("data:") => *p = self.real(p),
            Cell::List(items) => items.iter_mut().for_each(|x| self.cell(x)),
            Cell::Object(items) => items.iter_mut().for_each(|(_, x)| self.cell(x)),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_goes_to_the_window_and_back() {
        let within = ["Casa/Mesa".to_owned(), "Casa/Anexos".to_owned()];
        let p = Place(&within);
        assert!(!p.whole());
        for (owner, window) in [
            ("Casa/Mesa", ""),
            ("Casa/Mesa/Fichas/Bardo.md", "Fichas/Bardo.md"),
            ("Casa/Anexos/p.png", "Anexos/p.png"),
            ("Casa/Anexos", "Anexos"),
        ] {
            assert_eq!(p.shown(owner), window);
            assert_eq!(p.real(window), owner);
        }
        // A folder that only begins alike is another.
        assert_eq!(p.real("Anexos 2/p.png"), "Casa/Mesa/Anexos 2/p.png");
    }

    #[test]
    fn the_whole_folder_keeps_its_paths() {
        let beside = vec![String::new(), "Casa/A".to_owned()];
        for within in [Vec::new(), vec![String::new()], beside] {
            let p = Place(&within);
            assert!(p.whole());
            assert_eq!(p.shown("A/b.md"), "A/b.md");
            assert_eq!(p.real("A/b.md"), "A/b.md");
        }
    }
}
