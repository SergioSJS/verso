// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Deleting a folder from a UniVerso (ADR 0123): the folder itself — its
//! name, members, shares, tables, read links, quota and history — not only
//! its files. Its owner deletes it from the window or the app, the admin
//! from the console; both with a fresh proof (ADR 0083 item 6) and the
//! folder's name typed. Deleted, it goes to the **folder trash**: no one
//! reaches it by any door (`Db::folder` no longer finds it), every window,
//! device and read link on it is told `gone: folder, reason:
//! folder_deleted` and let go, and a device that syncs it turns its sync
//! off, keeping its files. Its owner or the admin restores it, as it was,
//! for the server's trash days (`VERSO_TRASH_DAYS`, ADR 0080 item 3; 0 is
//! for ever); then the daily sweep purges it — its directory, its history
//! and its rows — or its owner or the admin does at once (*Delete now*).
//!
//! "This app is a server" deletes nothing of the computer's folders: there
//! a folder stops being served in Settings, and its files stay the
//! person's (ADR 0117 D2).

use axum::Json;
use axum::extract::Path;
use axum::http::StatusCode;
use axum::response::Response;
use serde::Deserialize;
use serde_json::{Value, json};
use verso_service::lock;

use crate::access::{AccessFacts, Action, Asker, Cap, Kind, Target, Verdict, may};
use crate::admin::acts::By;
use crate::auth::Who;
use crate::db::{Db, DeletedFolder, Folder, Role};
use crate::http::{ApiError, ApiResult, Ctx, ok};
use crate::state::Server;

/// Why a connection on a deleted folder was let go, said with `gone:
/// folder`; and the word an opening of one is refused with.
pub const REASON: &str = verso_contract::FOLDER_DELETED;

const DAY: i64 = 24 * 3600;

/// When a folder deleted at `deleted` is purged; none when the server keeps
/// its trash for ever (`VERSO_TRASH_DAYS=0`).
#[must_use]
pub fn purge_at(server: &Server, deleted: i64) -> Option<i64> {
    let days = server.config.trash_days;
    (days > 0).then(|| deleted.saturating_add(i64::from(days) * DAY))
}

/// The refusal of a folder in the trash, to one who had a place in it.
fn deleted_error() -> ApiError {
    ApiError::new(
        StatusCode::NOT_FOUND,
        "folder_deleted",
        format!("{REASON}: this folder was deleted from the server"),
    )
}

/// The refusal an opening of `id` (a folder, or a share of one) meets when
/// its folder is in the trash and `who` had a place in it: said as deleted,
/// so a device turns its sync off and a window says why. A stranger is
/// told nothing (a folder one may not see does not exist, to them).
pub fn refused_opening(server: &Server, who: &Who, id: &str) -> ApiResult<()> {
    let folder = match server.db.deleted_folder(id)? {
        Some(f) => Some(f.id),
        None => match server.db.share(id)? {
            Some(s) if server.db.deleted_folder(&s.folder)?.is_some() => Some(s.folder),
            _ => None,
        },
    };
    match folder {
        Some(f) if server.db.had_place(&f, &who.account.id)? => Err(deleted_error()),
        _ => Ok(()),
    }
}

/// Every connection on folder `id` — windows, shares' windows, devices,
/// read links' pages — told the folder was deleted, out of its rooms and
/// its table, the folder no longer held for it.
pub fn cut(server: &Server, id: &str) {
    let mut gone = Vec::new();
    {
        let mut clients = lock(&server.clients);
        for (client, c) in clients.iter_mut() {
            if c.folder.as_ref().is_some_and(|(f, _)| f == id) {
                c.folder = None;
                c.scope = None;
                c.tx.send(&json!({ "gone": "folder", "reason": REASON }));
                gone.push(client.clone());
            }
        }
    }
    server.left(&gone);
    lock(&server.keys).retain(|_, f| f != id);
}

/// Put folder `id` in the folder trash, by the account `actor`: everyone on
/// it let go ([`cut`], while a server runs), in the audit. False when it is
/// not a live folder.
pub fn delete(
    db: &Db,
    server: Option<&Server>,
    by: &By<'_>,
    actor: &str,
    id: &str,
) -> Result<bool, String> {
    let Some(folder) = db.folder(id)? else {
        return Ok(false);
    };
    if !db.delete_folder(id, actor)? {
        return Ok(false);
    }
    if let Some(s) = server {
        cut(s, id);
    }
    by.audit(db, "folder_deleted", Some(&folder.dir), Some(id));
    crate::log::info(&format!(
        "folder {} deleted from the server, into the folder trash ({actor})",
        folder.dir
    ));
    Ok(true)
}

/// Purge folder `id` from the folder trash: its directory under the
/// folders root, its version history, its rows (members, shares, tables,
/// read links, the bin's records) and what the server kept of its size.
/// The directory goes first: one that could not be removed keeps the
/// folder in the trash, to be tried again by the next sweep.
pub fn purge(server: &Server, by: &By<'_>, id: &str) -> Result<(), String> {
    let d = server
        .db
        .deleted_folder(id)?
        .ok_or("not in the folder trash")?;
    cut(server, id);
    if server.local.is_none() {
        verso_fs::server::remove_folder(&server.config.folders_dir, &d.dir)
            .map_err(|e| format!("removing the folder {}: {e}", d.dir))?;
    }
    if let Err(e) = server.history.with(|s| s.forget(id)) {
        crate::log::warn(&format!("folder {}: its history: {e}", d.dir));
    }
    server.db.forget_folder(id)?;
    server.db.forget_folder_settings(id)?;
    by.audit(&server.db, "folder_purged", Some(&d.dir), Some(id));
    crate::log::info(&format!("folder {} purged from the folder trash", d.dir));
    Ok(())
}

/// Purge every folder whose time in the trash is over at `now`. How many.
pub fn sweep(server: &Server, now: i64) -> usize {
    let mut purged = 0;
    for d in server.db.deleted_folders().unwrap_or_default() {
        if purge_at(server, d.deleted).is_some_and(|at| at <= now) {
            match purge(server, &By::default(), &d.id) {
                Ok(()) => purged += 1,
                Err(e) => crate::log::warn(&format!("the folder trash: {e}")),
            }
        }
    }
    purged
}

/// Take folder `id` out of the trash, as it was: its members, shares,
/// tables and read links come back. One whose every owner was removed
/// meanwhile gets `owner` (an account's id) as its owner first — the
/// admin's restore names one. In the audit.
pub fn restore(db: &Db, by: &By<'_>, id: &str, owner: Option<&str>) -> Result<(), ApiError> {
    let d = db.deleted_folder(id)?.ok_or_else(ApiError::not_found)?;
    if db.owners_of(id)?.is_empty() {
        let Some(owner) = owner else {
            return Err(ApiError::bad(
                "no_owner",
                "this folder has no owner any more: name the account that will own it",
            ));
        };
        db.grant(id, owner, Role::Owner)?;
        by.audit(db, "folder_given", Some(owner), Some(id));
    }
    // Its name taken meanwhile cannot be: a name in the trash stays taken.
    db.restore_folder(id)?;
    by.audit(db, "folder_restored", Some(&d.dir), Some(id));
    crate::log::info(&format!("folder {} restored from the folder trash", d.dir));
    Ok(())
}

/// What the deletion of `folder` takes, for the dialog that asks: who loses
/// access, the tables and read links that stop, and how long it can be
/// restored.
pub fn impact(server: &Server, folder: &Folder) -> Result<Value, String> {
    let reach = server.db.folder_reach(&folder.id)?;
    Ok(json!({
        "id": folder.id,
        "name": folder.dir,
        "people": reach.people(),
        "members": reach.members,
        "sharePeople": reach.share_people,
        "tables": reach.tables,
        "readLinks": reach.read_links,
        "days": server.config.trash_days,
    }))
}

/// A folder of the trash as a list shows it.
fn row(server: &Server, d: &DeletedFolder) -> Result<Value, String> {
    let by = match &d.by {
        Some(id) => server.db.account(id)?.map(|a| a.name),
        None => None,
    };
    Ok(json!({
        "id": d.id,
        "name": d.dir,
        "deleted": d.deleted,
        "by": by,
        "purge": purge_at(server, d.deleted),
    }))
}

/// The folders of the trash `who` had a place in, for the list of its
/// folders (`GET /api/folders`, `deleted`): each with whether `who` may
/// restore it or delete it now — its owner, not through a phone. A device
/// whose folder is there turns its sync off, saying the folder was deleted.
pub fn listing(server: &Server, who: &Who) -> Result<Vec<Value>, String> {
    if server.local.is_some() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for (d, role) in server.db.deleted_folders_of(&who.account.id)? {
        if !who.reaches(&d.id).0 {
            continue;
        }
        let mut v = row(server, &d)?;
        v["owner"] = json!(role == Some(Role::Owner) && who.phone.is_none());
        out.push(v);
    }
    Ok(out)
}

/* ---------- the owner's routes ---------- */

#[derive(Deserialize)]
pub struct Named {
    /// The folder's name, typed by the person to confirm.
    name: String,
}

fn local_refused() -> ApiError {
    ApiError::forbidden(
        "this computer's folders are not deleted from here: stop serving one in Settings, and its files stay yours",
    )
}

fn typed(body: &Named, dir: &str) -> ApiResult<()> {
    if body.name.trim() == dir {
        Ok(())
    } else {
        Err(ApiError::bad(
            "name_mismatch",
            "type the folder's name, exactly, to delete it",
        ))
    }
}

/// The live folder `id` when `who` may delete it (ADR 0113, `DeleteFolder`):
/// its owner, with a credential that writes, not a phone.
fn owned(ctx: &Ctx, who: &Who, id: &str) -> ApiResult<Folder> {
    if ctx.server.local.is_some() {
        return Err(local_refused());
    }
    let (folder, role) = crate::access::role(&ctx.server, who, id)?;
    let asker = Asker {
        account: who.account.id.clone(),
        role: Some(role),
        cap: if who.reaches(id).1 {
            Cap::Write
        } else {
            Cap::Read
        },
        phone: who.phone.is_some(),
        link: false,
        admin: who.account.admin,
        may_create: who.account.may_create,
        owns_folder: role == Role::Owner,
    };
    match may(
        &AccessFacts::default(),
        &asker,
        Action::DeleteFolder,
        &Target::new("", Kind::Folder),
    ) {
        Verdict::Allow => Ok(folder),
        Verdict::Deny(_) => Err(ApiError::forbidden(
            "only the folder's owner deletes it from the server",
        )),
    }
}

/// Folder `id` of the trash, when `who` is its owner (not a phone).
fn owned_deleted(ctx: &Ctx, who: &Who, id: &str) -> ApiResult<DeletedFolder> {
    if ctx.server.local.is_some() {
        return Err(local_refused());
    }
    let d = ctx
        .server
        .db
        .deleted_folder(id)?
        .ok_or_else(ApiError::not_found)?;
    match ctx.server.db.role_in_deleted(id, &who.account.id)? {
        Some(Role::Owner) if who.phone.is_none() => Ok(d),
        Some(_) => Err(ApiError::forbidden(
            "only the folder's owner restores it or deletes it for good",
        )),
        None => Err(ApiError::not_found()),
    }
}

fn by_of<'a>(ctx: &Ctx, who: &'a Who, address: &'a str) -> By<'a> {
    let _ = ctx;
    By {
        actor: Some(&who.account.id),
        address: Some(address),
    }
}

/// `GET /api/folders/{id}/deletion`: what deleting the folder takes, for
/// its owner's dialog.
pub async fn deletion(ctx: Ctx, Path(id): Path<String>) -> ApiResult<Response> {
    let who = ctx.person()?;
    let folder = owned(&ctx, who, &id)?;
    Ok(ok(impact(&ctx.server, &folder)?))
}

/// `DELETE /api/folders/{id}`: the owner deletes the folder from the
/// server, into the folder trash, its name typed; a fresh proof first.
pub async fn delete_own(
    ctx: Ctx,
    Path(id): Path<String>,
    Json(body): Json<Named>,
) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.person()?;
    ctx.proved()?;
    let folder = owned(&ctx, who, &id)?;
    typed(&body, &folder.dir)?;
    let address = ctx.address();
    let by = by_of(&ctx, who, &address);
    if !delete(&ctx.server.db, Some(&ctx.server), &by, &who.account.id, &id)? {
        return Err(ApiError::not_found());
    }
    Ok(ok(
        json!({ "purge": purge_at(&ctx.server, crate::db::now()) }),
    ))
}

/// `POST /api/folders/{id}/restore`: the owner takes the folder out of the
/// trash, as it was.
pub async fn restore_own(ctx: Ctx, Path(id): Path<String>) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.person()?;
    owned_deleted(&ctx, who, &id)?;
    let address = ctx.address();
    restore(&ctx.server.db, &by_of(&ctx, who, &address), &id, None)?;
    Ok(ok(json!(null)))
}

/// `POST /api/folders/{id}/purge`: the owner deletes the folder for good
/// now, its name typed; a fresh proof first.
pub async fn purge_own(
    ctx: Ctx,
    Path(id): Path<String>,
    Json(body): Json<Named>,
) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.person()?;
    ctx.proved()?;
    let d = owned_deleted(&ctx, who, &id)?;
    typed(&body, &d.dir)?;
    let address = ctx.address();
    purge_blocking(
        &ctx,
        by_of(&ctx, who, &address).actor.map(str::to_owned),
        address,
        id,
    )
    .await?;
    Ok(ok(json!(null)))
}

/// [`purge`] off the event loop: a directory's removal walks it.
async fn purge_blocking(
    ctx: &Ctx,
    actor: Option<String>,
    address: String,
    id: String,
) -> ApiResult<()> {
    let s = std::sync::Arc::clone(&ctx.server);
    tokio::task::spawn_blocking(move || {
        let by = By {
            actor: actor.as_deref(),
            address: Some(&address),
        };
        purge(&s, &by, &id)
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(())
}

/* ---------- the admin's routes ---------- */

/// `GET /api/admin/folders/deleted`: every folder of the trash, with its
/// owners.
pub async fn admin_list(ctx: Ctx) -> ApiResult<Response> {
    ctx.admin()?;
    let db = &ctx.server.db;
    let mut out = Vec::new();
    for d in db.deleted_folders()? {
        let mut v = row(&ctx.server, &d)?;
        let mut owners = Vec::new();
        for a in db.owners_of(&d.id)? {
            if let Some(a) = db.account(&a)? {
                owners.push(a.email);
            }
        }
        v["owners"] = json!(owners);
        out.push(v);
    }
    Ok(ok(out))
}

/// `DELETE /api/admin/folders/{id}`: the admin deletes any folder, into the
/// trash, its name typed; a fresh proof first.
pub async fn admin_delete(
    ctx: Ctx,
    Path(id): Path<String>,
    Json(body): Json<Named>,
) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.admin()?;
    ctx.proved()?;
    if ctx.server.local.is_some() {
        return Err(local_refused());
    }
    let folder = ctx.server.db.folder(&id)?.ok_or_else(ApiError::not_found)?;
    typed(&body, &folder.dir)?;
    let address = ctx.address();
    let by = by_of(&ctx, who, &address);
    if !delete(&ctx.server.db, Some(&ctx.server), &by, &who.account.id, &id)? {
        return Err(ApiError::not_found());
    }
    Ok(ok(
        json!({ "purge": purge_at(&ctx.server, crate::db::now()) }),
    ))
}

#[derive(Deserialize)]
pub struct Restore {
    /// The account that will own a folder left with no owner: an id or an
    /// e-mail.
    owner: Option<String>,
}

/// `POST /api/admin/folders/{id}/restore`: the admin takes any folder out
/// of the trash; one left with no owner is given to `owner`, after a fresh
/// proof (it hands a folder over, as adopting one does).
pub async fn admin_restore(
    ctx: Ctx,
    Path(id): Path<String>,
    Json(body): Json<Restore>,
) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.admin()?;
    let db = &ctx.server.db;
    db.deleted_folder(&id)?.ok_or_else(ApiError::not_found)?;
    let owner = if db.owners_of(&id)?.is_empty() {
        ctx.proved()?;
        let named = body
            .owner
            .as_deref()
            .map(str::trim)
            .filter(|o| !o.is_empty());
        match named {
            Some(o) => Some(crate::folders::named(&ctx, o)?.id),
            None => None,
        }
    } else {
        None
    };
    let address = ctx.address();
    restore(db, &by_of(&ctx, who, &address), &id, owner.as_deref())?;
    Ok(ok(json!(null)))
}

/// `POST /api/admin/folders/{id}/purge`: the admin deletes a folder of the
/// trash for good now, its name typed; a fresh proof first.
pub async fn admin_purge(
    ctx: Ctx,
    Path(id): Path<String>,
    Json(body): Json<Named>,
) -> ApiResult<Response> {
    ctx.changes()?;
    let who = ctx.admin()?;
    ctx.proved()?;
    let d = ctx
        .server
        .db
        .deleted_folder(&id)?
        .ok_or_else(ApiError::not_found)?;
    typed(&body, &d.dir)?;
    let address = ctx.address();
    purge_blocking(&ctx, Some(who.account.id.clone()), address, id).await?;
    Ok(ok(json!(null)))
}
