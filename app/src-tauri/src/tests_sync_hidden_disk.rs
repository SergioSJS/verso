// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The served folder in the hands of another program, on the server's disk
//! ([`super::tests_sync_hidden`]).

use std::collections::BTreeMap;
use std::io::Write as _;
use std::path::{Path, PathBuf};

use serde_json::json;
use verso_fs::Root;

use super::tests_live_table::Browser;
use super::tests_sync::Running;

fn key_of(r: &Running) -> String {
    let server = r.server.upgrade().unwrap();
    let of = |(k, f): (&String, &String)| (*f == r.folder).then(|| k.clone());
    let key = verso_service::lock(&server.keys).iter().find_map(of);
    key.unwrap()
}

/// The server looks at the folder, as its watcher makes it.
pub(super) fn walked(r: &Running, owner: &Browser) {
    owner.call("reindex", json!({})).unwrap();
    let server = r.server.upgrade().unwrap();
    verso_server::sync::reconcile(&server, &r.folder, &key_of(r), None, &[]).unwrap();
}

/// The bytes the server has of the file at `path`.
pub(super) fn there(r: &Running, path: &str) -> Vec<u8> {
    let server = r.server.upgrade().unwrap();
    let path = path.to_owned();
    let read = server
        .service
        .with_key(&key_of(r), move |ws| Ok(ws.read_file(&path)?));
    read.unwrap()
}

/// The folder, and what each file of it holds: whatever is done to it, by
/// hand or in a window, is told here too.
pub(super) struct Disk {
    at: PathBuf,
    all: BTreeMap<String, Vec<u8>>,
}

impl Disk {
    pub(super) fn of(at: PathBuf, files: &[(String, String)]) -> Self {
        let all = files
            .iter()
            .map(|(p, t)| (p.clone(), t.clone().into_bytes()));
        Self {
            at,
            all: all.collect(),
        }
    }

    fn root(&self) -> Root {
        Root::open(&self.at, Vec::new()).unwrap()
    }

    pub(super) fn files(&self) -> Vec<String> {
        self.all.keys().cloned().collect()
    }

    pub(super) fn read(&self, path: &str) -> Option<Vec<u8>> {
        self.all.get(path).cloned()
    }

    /// Its folder, made when it is not there.
    fn folder_of(&self, path: &str) -> PathBuf {
        let (dir, _) = path.rsplit_once('/').unwrap_or_default();
        let mut made = String::new();
        for one in dir.split('/').filter(|d| !d.is_empty()) {
            made = format!("{made}{one}");
            if !self.at.join(&made).is_dir() {
                let _made = self.root().create_dir(Path::new(&made)).unwrap();
            }
            made.push('/');
        }
        self.at.join(dir)
    }

    pub(super) fn write(&mut self, path: &str, bytes: &[u8]) {
        let mut f = tempfile::NamedTempFile::new_in(self.folder_of(path)).unwrap();
        f.write_all(bytes).unwrap();
        f.persist(self.at.join(path)).unwrap();
        self.all.insert(path.to_owned(), bytes.to_vec());
    }

    /// Into the folder's bin, which has no record of it, or for good.
    pub(super) fn delete(&mut self, path: &str, binned: bool) {
        let mut root = self.root();
        let (kept, _report) = root.trash(Path::new(path)).unwrap();
        if !binned {
            root.purge_trash(&kept).unwrap();
        }
        self.all.remove(path);
    }

    /// A file or a folder.
    pub(super) fn rename(&mut self, from: &str, to: &str) {
        self.folder_of(to);
        let mut root = self.root();
        let _report = root.rename(Path::new(from), Path::new(to)).unwrap();
        let within = format!("{from}/");
        let all = std::mem::take(&mut self.all);
        let name = |path: String| match path.strip_prefix(&within) {
            Some(rest) => format!("{to}/{rest}"),
            None if path == from => to.to_owned(),
            None => path,
        };
        self.all = all.into_iter().map(|(p, b)| (name(p), b)).collect();
    }

    /// The files the bin holds.
    pub(super) fn binned(&self) -> Vec<String> {
        let all = self.root().trash_walk().unwrap();
        let mut all: Vec<String> = all.into_iter().map(|b| b.path).collect();
        all.retain(|p| {
            p.rsplit('/')
                .next()
                .is_some_and(|n| n.contains('.') && !n.starts_with('.'))
        });
        all.sort();
        all
    }

    /// What each file of the bin has.
    pub(super) fn binned_bytes(&self) -> Vec<Vec<u8>> {
        let root = self.root();
        let read = |path: &String| {
            let mut bytes = Vec::new();
            let read = root.trash_read(Path::new(path), |b| bytes.extend_from_slice(b));
            read.unwrap();
            bytes
        };
        self.binned().iter().map(read).collect()
    }

    pub(super) fn take_out(&mut self, kept: &str, to: &str) {
        self.folder_of(to);
        let mut root = self.root();
        let mut bytes = Vec::new();
        let read = root.trash_read(Path::new(kept), |b| bytes.extend_from_slice(b));
        read.unwrap();
        let _report = root
            .restore_from_trash(Path::new(kept), Path::new(to))
            .unwrap();
        self.all.insert(to.to_owned(), bytes);
    }

    /// What a window did: the file at `path` is at another name now, or has
    /// other bytes; none, it is gone.
    pub(super) fn seen(&mut self, path: &str, now: Option<(&str, &[u8])>) {
        let was = self.all.remove(path);
        if let Some((to, bytes)) = now {
            // Of a picture renamed, its own.
            let picture = to.ends_with(".png") || to.ends_with(".webp");
            let bytes = was.filter(|_| picture).unwrap_or_else(|| bytes.to_vec());
            self.all.insert(to.to_owned(), bytes);
        }
    }

    /// A folder a window gave another name, or deleted.
    pub(super) fn seen_all(&mut self, dir: &str, to: Option<&str>) {
        let all = std::mem::take(&mut self.all).into_iter();
        let within = format!("{dir}/");
        let now = |path: String| match (path.strip_prefix(&within), to) {
            (None, _) => Some(path),
            (Some(rest), Some(to)) => Some(format!("{to}/{rest}")),
            (Some(_), None) => None,
        };
        self.all = all.filter_map(|(p, b)| Some((now(p)?, b))).collect();
    }
}
