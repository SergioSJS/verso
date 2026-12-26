// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A server's folders from the desktop app, and the folder itself deleted
//! from the server (ADR 0123): the folders the account may open with the
//! ones of its folder trash; what deleting one takes; deleting it, its
//! name typed; restoring it; deleting it for good now. Each asked of the
//! server named by its address, with the device's session — wherever the
//! window is, Settings › Servers included — and a fresh proof given on the
//! same server when it asks for one (`server_prove_at`). The server checks
//! who may; this side only says where. Nothing of this computer is touched:
//! a folder that syncs with the deleted one keeps its files, and its sync
//! turns off when the server says the folder is gone (`sync/task.rs`).

use serde_json::{Value, json};
use verso_contract::{DeletedServerFolder, FolderDeletion, ServerFolder, ServerFolders};

use super::*;
use crate::dns::SendRetrying;
use crate::remote::{answer, login_for};

/// One request of the server at `url`, with the device's token: its answer.
async fn ask<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    url: &str,
    method: &'static str,
    path: String,
    body: Option<Value>,
) -> Result<Value, ContractError> {
    let login = login_for(&app.state::<App>(), url)?;
    tauri::async_runtime::spawn_blocking(move || {
        let client = crate::paired::http_to(&login.url)?;
        let at = format!("{}{path}", login.url);
        let request = match method {
            "POST" => client.post(at),
            "DELETE" => client.delete(at),
            _ => client.get(at),
        }
        .bearer_auth(&login.token);
        let request = match body {
            Some(b) => request.json(&b),
            None => request,
        };
        answer(
            request
                .send_retrying()
                .map_err(|e| reach::unsent(&login.url, &e))?,
        )
    })
    .await
    .map_err(|e| verso_service::failed(e.to_string()))?
}

/// A folder's id as a path segment: its own characters only.
fn segment(id: &str) -> String {
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
        .collect()
}

fn seconds(v: &Value) -> Option<f64> {
    v.as_f64()
}

/// The folders of a server as its list says them.
pub(crate) fn folders_of(body: &Value) -> ServerFolders {
    ServerFolders {
        folders: body["folders"]
            .as_array()
            .map(|list| {
                list.iter()
                    .map(|f| ServerFolder {
                        id: f["id"].as_str().unwrap_or_default().to_owned(),
                        name: f["name"].as_str().unwrap_or_default().to_owned(),
                        role: f["role"].as_str().unwrap_or_default().to_owned(),
                        owner: f["owner"]["name"].as_str().map(str::to_owned),
                        share: f["share"] == true,
                        missing: f["missing"] == true,
                    })
                    .collect()
            })
            .unwrap_or_default(),
        may_create: body["mayCreate"] == true,
        // A server of a release before the folder trash says none.
        deleted: body["deleted"]
            .as_array()
            .map(|list| {
                list.iter()
                    .map(|f| DeletedServerFolder {
                        id: f["id"].as_str().unwrap_or_default().to_owned(),
                        name: f["name"].as_str().unwrap_or_default().to_owned(),
                        deleted: seconds(&f["deleted"]).unwrap_or(0.0),
                        by: f["by"].as_str().map(str::to_owned),
                        purge: seconds(&f["purge"]),
                        owner: f["owner"] == true,
                    })
                    .collect()
            })
            .unwrap_or_default(),
    }
}

/// The folders of a server the account may open, and those of its folder
/// trash it had a place in.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_folders<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
) -> Result<ServerFolders, ContractError> {
    let body = ask(&app, &url, "GET", "/api/folders".to_owned(), None).await?;
    Ok(folders_of(&body))
}

/// What deleting the server's folder `folder` takes, for the dialog that
/// asks: who loses access, the tables and read links that stop, the days
/// it can be restored. Its owner's only.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_folder_deletion<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    folder: String,
) -> Result<FolderDeletion, ContractError> {
    let v = ask(
        &app,
        &url,
        "GET",
        format!("/api/folders/{}/deletion", segment(&folder)),
        None,
    )
    .await?;
    let n = |k: &str| u32::try_from(v[k].as_u64().unwrap_or(0)).unwrap_or(u32::MAX);
    Ok(FolderDeletion {
        id: v["id"].as_str().unwrap_or_default().to_owned(),
        name: v["name"].as_str().unwrap_or_default().to_owned(),
        people: n("people"),
        members: n("members"),
        share_people: n("sharePeople"),
        tables: n("tables"),
        read_links: n("readLinks"),
        days: n("days"),
    })
}

/// Delete the server's folder `folder` from the server, into its folder
/// trash, `name` typed by its owner to confirm. A server that wants a fresh
/// proof answers `prove_first`.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_folder_delete<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    folder: String,
    name: String,
) -> Result<(), ContractError> {
    let body = json!({ "name": name });
    ask(
        &app,
        &url,
        "DELETE",
        format!("/api/folders/{}", segment(&folder)),
        Some(body),
    )
    .await?;
    Ok(())
}

/// Take the server's folder `folder` out of its folder trash, as it was.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_folder_restore<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    folder: String,
) -> Result<(), ContractError> {
    let path = format!("/api/folders/{}/restore", segment(&folder));
    ask(&app, &url, "POST", path, Some(json!({}))).await?;
    Ok(())
}

/// Delete the server's folder `folder` for good now, from its folder trash,
/// `name` typed to confirm.
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_folder_purge<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    folder: String,
    name: String,
) -> Result<(), ContractError> {
    let path = format!("/api/folders/{}/purge", segment(&folder));
    ask(&app, &url, "POST", path, Some(json!({ "name": name }))).await?;
    Ok(())
}

/// A fresh proof on the server at `url`, with the account's password: for
/// an action of Settings › Servers, whose window may be on no folder of
/// that server (`server_prove` proves on the window's own).
#[tauri::command]
#[specta::specta]
pub(crate) async fn server_prove_at<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    password: String,
) -> Result<(), ContractError> {
    let body = json!({ "password": password });
    ask(&app, &url, "POST", "/api/me/prove".to_owned(), Some(body)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_reads_its_folder_trash_and_an_older_server_has_none() {
        let older = folders_of(
            &json!({ "folders": [{ "id": "a", "name": "A", "role": "owner" }], "mayCreate": true }),
        );
        assert_eq!(older.folders.len(), 1);
        assert!(older.deleted.is_empty());
        let now = folders_of(&json!({
            "folders": [],
            "deleted": [{ "id": "b", "name": "B", "deleted": 100, "by": "Ana", "purge": 200, "owner": true },
                        { "id": "c", "name": "C", "deleted": 100, "by": null, "purge": null, "owner": false }],
        }));
        assert_eq!(now.deleted.len(), 2);
        assert_eq!(now.deleted[0].purge, Some(200.0));
        assert!(now.deleted[0].owner);
        assert_eq!(now.deleted[1].by, None);
        assert_eq!(now.deleted[1].purge, None);
    }

    #[test]
    fn a_folder_id_cannot_leave_its_segment() {
        assert_eq!(segment("../admin/x?y=1"), "adminxy1");
        assert_eq!(segment("Ab-9_z"), "Ab-9_z");
    }
}
